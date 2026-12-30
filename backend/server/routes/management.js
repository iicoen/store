const express = require("express");
const router = express.Router();

const db = require('../config/database');
const { normalizeEmail, sanitizeEmailInput } = require('../utils/normalizeEmail');
const { isNonEmptyString } = require('../utils/validation');
const { getSettings, saveSettings } = require('../utils/settings');
const { sendAdminLink, consumeAdminLink } = require('../utils/adminLinks');

const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../process.env') });

const SECRET_KEY = process.env.SECRET_KEY;

function createAdminToken(admin) {
  return jwt.sign({ role: "admin", ...admin }, SECRET_KEY, { expiresIn: "1h" });
}

// דפדפן שאושר בקישור מהמייל מקבל אישור ל-30 יום. האישור לבדו לא נותן גישה, צריך גם סיסמה
function isTrustedDevice(deviceToken, email) {
  try {
    const device = jwt.verify(deviceToken, SECRET_KEY);
    return device.purpose === "admin-device" && device.email === email;
  } catch {
    return false;
  }
}

// כניסת מנהל: משתמש שהמייל שלו מוגדר ב-ADMIN_EMAIL.
// בדפדפן חדש צריך גם ללחוץ על קישור שנשלח למייל, וכך רק בעל התיבה יכול להיכנס
router.post("/login", async (req, res) => {
  const email = normalizeEmail(req.body?.email);
  const password = req.body?.password;
  const adminEmail = normalizeEmail(process.env.ADMIN_EMAIL);

  if (!adminEmail || !SECRET_KEY) {
    return res.status(503).json({ error: "Admin login is not configured" });
  }

  if (!email || !isNonEmptyString(password)) {
    return res.status(400).json({ error: "Email and password are required" });
  }

  try {
    const [rows] = await db.promise().query(
      `SELECT users.user_id, users.customer_id, users.password_hash, customers.email
       FROM customers
       JOIN users ON users.customer_id = customers.customer_id
       WHERE LOWER(customers.email) = ?
       LIMIT 1`,
      [email]
    );

    const user = rows[0];
    const isPasswordMatch = user
      ? await bcrypt.compare(password, user.password_hash)
      : false;

    if (!user || !isPasswordMatch || email !== adminEmail) {
      return res.status(401).json({ error: "Invalid credentials" });
    }

    const admin = { user_id: user.user_id, customer_id: user.customer_id, email };

    if (isTrustedDevice(req.body.deviceToken, email)) {
      return res.json({ token: createAdminToken(admin) });
    }

    try {
      await sendAdminLink(admin);
    } catch (error) {
      console.error("Admin link email failed:", error.code || error.message);
      return res.status(503).json({ message: "לא ניתן לשלוח את קישור הכניסה למייל. בדוק את הגדרות המייל בשרת." });
    }
    return res.status(202).json({ message: "נשלח קישור כניסה למייל של המנהל. פתח אותו בדפדפן הזה." });
  } catch (error) {
    console.error("Admin login failed:", error);
    return res.status(500).json({ error: "Admin login failed" });
  }
});

router.post("/verify-link", (req, res) => {
  const admin = consumeAdminLink(req.body?.code);
  if (!admin || admin.email !== normalizeEmail(process.env.ADMIN_EMAIL)) {
    return res.status(400).json({ message: "הקישור לא תקין או שפג תוקפו. היכנס שוב כדי לקבל קישור חדש." });
  }
  return res.json({
    token: createAdminToken(admin),
    deviceToken: jwt.sign({ purpose: "admin-device", email: admin.email }, SECRET_KEY, { expiresIn: "30d" }),
  });
});

const authenticateAdmin = (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (!token) {
      return res.status(403).json({ error: "Token is missing" });
  }

  try {
      const decoded = jwt.verify(token, SECRET_KEY);
      if (decoded.role !== "admin") {
          return res.status(403).json({ error: "Access denied" });
      }
      req.decoded=decoded;
      next();
  } catch (err) {
      return res.status(403).json({ error: "Invalid or expired token" });
  }
};

// יציאת מנהל. הטוקן נמחק בדפדפן, והשרת לא שומר רשימת טוקנים
router.post("/logout", (req, res) => {
  res.json({ message: "Logged out successfully" });
});

// שגיאות מסד נרשמות בשרת. למנהל חוזרת הודעה ברורה בלי פרטים פנימיים
function sendDbError(res, error, message, inUseMessage) {
  if (error.code === "ER_ROW_IS_REFERENCED_2" && inUseMessage) {
    return res.status(409).json({ message: inUseMessage });
  }
  if (error.code === "ER_DUP_ENTRY") {
    return res.status(409).json({ message: "המייל או תעודת הזהות כבר רשומים" });
  }
  console.error(message, error);
  return res.status(500).json({ message });
}

// קבלת רשימת לקוחות
router.get('/customers', authenticateAdmin , async (req, res) => {
  try {    
    const [rows] = await db.promise().query('SELECT * FROM customers');
    res.json(rows);
  } catch (error) {
    sendDbError(res, error, "שגיאה בטעינת הלקוחות");
  }
});

// מנקה את פרטי הלקוח. שדה ריק נשמר כ-NULL, כי מייל ותעודת זהות חייבים להיות ייחודיים
function parseCustomer(body) {
  const clean = (value) => String(value ?? "").trim() || null;
  const firstName = clean(body.first_name);
  const lastName = clean(body.last_name);
  if (!firstName || !lastName) return { error: "חסר שם פרטי או שם משפחה" };

  let email = null;
  if (clean(body.email)) {
    const sanitized = sanitizeEmailInput(body.email);
    if (!sanitized.valid) return { error: "כתובת המייל אינה תקינה" };
    email = sanitized.email;
  }
  return {
    values: [firstName, lastName, clean(body.identity_number), clean(body.address), clean(body.phone), email, clean(body.shipping_address)],
  };
}

// הוספת לקוח חדש
router.post('/customers', authenticateAdmin , async (req, res) => {
  const { error: inputError, values } = parseCustomer(req.body);
  if (inputError) return res.status(400).json({ message: inputError });
  try {
    await db.promise().query(
      `INSERT INTO customers (first_name, last_name, identity_number, address, phone, email, shipping_address) 
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      values
    );
    res.status(201).json({ message: 'Customer added successfully' });
  } catch (error) {
    sendDbError(res, error, "שגיאה בהוספת הלקוח");
  }
});

// עדכון פרטי לקוח
router.put('/customers/:id', authenticateAdmin, async (req, res) => {
  const customerId = req.params.id;
  const { error: inputError, values } = parseCustomer(req.body);
  if (inputError) return res.status(400).json({ message: inputError });
  try {
    // מעדכנים גם את תעודת הזהות בטבלת המשתמשים, כי לא כל מסד בענן תומך בטריגר
    await db.withTransaction(async (connection) => {
      await connection.query(
        `UPDATE customers 
        SET first_name = ?, last_name = ?, identity_number = ?, address = ?, phone = ?, email = ?, shipping_address = ? 
        WHERE customer_id = ?`,
        [...values, customerId]
      );
      await connection.query(
        'UPDATE users SET identity_number = (SELECT identity_number FROM customers WHERE customer_id = ?) WHERE customer_id = ?',
        [customerId, customerId]
      );
    });
    res.json({ message: 'Customer updated successfully' });
  } catch (error) {
    sendDbError(res, error, "שגיאה בעדכון הלקוח");
  }
});

// מחיקת לקוח
router.delete('/customers/:id', authenticateAdmin, async (req, res) => {
  const customerId = req.params.id;
  
  try {
    await db.withTransaction(async (connection) => {
      await connection.query('DELETE FROM cartitems WHERE customer_id = ?', [customerId]);
      await connection.query('DELETE FROM customers WHERE customer_id = ?', [customerId]);
    });
    res.json({ message: 'Customer deleted successfully' });
  } catch (error) {
    sendDbError(res, error, "שגיאה במחיקת הלקוח", "אי אפשר למחוק לקוח שיש לו הזמנות.");
  }
});

//מוצרים

// בודק את פרטי המוצר ומחזיר ערכים מוכנים לשמירה, או הודעת שגיאה
function parseProduct(body) {
  const name = String(body.product_name ?? body.name ?? "").trim();
  const price = Number(body.price);
  const quantity = Number(body.quantity_in_stock ?? body.quantity ?? 0);
  const recommended = Number(body.recommended_quantity ?? 10);
  const imageUrl = String(body.image_url ?? "").trim();

  if (!name) return { error: "חסר שם מוצר" };
  if (body.price === "" || body.price == null || !Number.isFinite(price) || price < 0) return { error: "המחיר אינו תקין" };
  if (!Number.isInteger(quantity) || quantity < 0) return { error: "הכמות במלאי אינה תקינה" };
  if (!Number.isInteger(recommended) || recommended < 0) return { error: "הכמות המומלצת אינה תקינה" };
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) return { error: "קישור לתמונה חייב להתחיל ב-http או https" };
  if (imageUrl.length > 255) return { error: "הקישור לתמונה ארוך מדי" };

  return {
    values: [name, price, body.description || null, quantity, recommended, imageUrl || null, body.category_id || null],
  };
}

router.post("/products", authenticateAdmin, async (req, res) => {
  const { error, values } = parseProduct(req.body);
  if (error) return res.status(400).json({ message: error });

  try {
    await db.promise().query(
      `INSERT INTO products (product_name, price, description, quantity_in_stock, recommended_quantity, image_url, category_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      values
    );
    res.status(201).json({ message: "Product added" });
  } catch (err) {
    sendDbError(res, err, "שגיאה בהוספת המוצר");
  }
});

router.put('/products/:id', authenticateAdmin, async (req, res) => {
  const { error, values } = parseProduct(req.body);
  if (error) return res.status(400).json({ message: error });

  try {
    await db.promise().query(
      `UPDATE products
       SET product_name = ?, price = ?, description = ?, quantity_in_stock = ?, recommended_quantity = ?, image_url = ?, category_id = ?
       WHERE product_id = ?`,
      [...values, req.params.id]
    );
    res.json({ message: 'Product updated successfully' });
  } catch (err) {
    sendDbError(res, err, "שגיאה בעדכון המוצר");
  }
});

// מוצר שנמכר נשאר, כי חשבוניות קיימות מצביעות עליו
router.delete("/products/:id", authenticateAdmin, async (req, res) => {
  const productId = req.params.id;
  try {
    await db.withTransaction(async (connection) => {
      await connection.query("DELETE FROM cartitems WHERE product_id = ?", [productId]);
      await connection.query("DELETE FROM products WHERE product_id = ?", [productId]);
    });
    res.json({ message: "Product deleted" });
  } catch (err) {
    sendDbError(res, err, "שגיאה במחיקת המוצר", "אי אפשר למחוק מוצר שכבר נמכר. אפשר לעדכן את המלאי שלו ל-0.");
  }
});

// הוספת קטגוריה חדשה
router.post('/categories', authenticateAdmin, async (req, res) => {
  const category_name = String(req.body.category_name ?? "").trim();
  if (!category_name) return res.status(400).json({ message: "חסר שם קטגוריה" });
  try {
      await db.promise().query('INSERT INTO categories (category_name) VALUES (?)', [category_name]);
      res.status(201).json({ message: 'קטגוריה נוספה בהצלחה' });
  } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "הקטגוריה כבר קיימת" });
      sendDbError(res, error, "שגיאה בהוספת קטגוריה");
  }
});

// הזמנות

const ORDER_STATUSES = ["Pending", "Paid", "Canceled"];

router.get('/orders', authenticateAdmin, async (req, res) => {
  try {
    const [orders] = await db.promise().query(
      `SELECT i.invoice_id, i.created_at, i.total_amount, i.payment_status,
              c.first_name, c.last_name, c.email, c.phone, c.shipping_address, c.address
       FROM invoices i
       LEFT JOIN customers c ON c.customer_id = i.customer_id
       ORDER BY i.invoice_id DESC`
    );
    res.json(orders);
  } catch (error) {
    sendDbError(res, error, "שגיאה בטעינת ההזמנות");
  }
});

router.get('/orders/:id/items', authenticateAdmin, async (req, res) => {
  try {
    const [items] = await db.promise().query(
      `SELECT ii.item_id, p.product_name, ii.quantity, ii.unit_price
       FROM invoiceitems ii
       JOIN products p ON p.product_id = ii.product_id
       WHERE ii.invoice_id = ?`,
      [req.params.id]
    );
    res.json(items);
  } catch (error) {
    sendDbError(res, error, "שגיאה בטעינת פריטי ההזמנה");
  }
});

// שינוי סטטוס. ביטול מחזיר את הפריטים למלאי, ולכן הוא סופי
router.put('/orders/:id/status', authenticateAdmin, async (req, res) => {
  const { status } = req.body;
  if (!ORDER_STATUSES.includes(status)) {
    return res.status(400).json({ message: "סטטוס לא תקין" });
  }

  try {
    const result = await db.withTransaction(async (connection) => {
      const [rows] = await connection.query(
        "SELECT payment_status FROM invoices WHERE invoice_id = ? FOR UPDATE",
        [req.params.id]
      );
      if (rows.length === 0) return { status: 404, message: "ההזמנה לא נמצאה" };
      const current = rows[0].payment_status;
      if (current === status) return { status: 200, message: "הסטטוס לא השתנה" };
      if (current === "Canceled") return { status: 409, message: "אי אפשר לשנות הזמנה שבוטלה" };

      if (status === "Canceled") {
        await connection.query(
          `UPDATE products p
           JOIN (SELECT product_id, SUM(quantity) AS quantity FROM invoiceitems WHERE invoice_id = ? GROUP BY product_id) sold
             ON sold.product_id = p.product_id
           SET p.quantity_in_stock = p.quantity_in_stock + sold.quantity`,
          [req.params.id]
        );
      }
      await connection.query("UPDATE invoices SET payment_status = ? WHERE invoice_id = ?", [status, req.params.id]);
      return { status: 200, message: "הסטטוס עודכן" };
    });
    res.status(result.status).json({ message: result.message });
  } catch (error) {
    sendDbError(res, error, "שגיאה בעדכון ההזמנה");
  }
});

// דוחות. הזמנות שבוטלו לא נספרות במכירות
router.get('/reports', authenticateAdmin, async (req, res) => {
  try {
    const [[summary], [topProducts], [lowStock]] = await Promise.all([
      db.promise().query(
        `SELECT COUNT(CASE WHEN payment_status <> 'Canceled' THEN 1 END) AS orders_count,
                COALESCE(SUM(CASE WHEN payment_status = 'Paid' THEN total_amount END), 0) AS paid_total,
                COALESCE(SUM(CASE WHEN payment_status = 'Pending' THEN total_amount END), 0) AS pending_total,
                COUNT(CASE WHEN payment_status = 'Canceled' THEN 1 END) AS canceled_count
         FROM invoices`
      ),
      db.promise().query(
        `SELECT p.product_id, p.product_name, SUM(ii.quantity) AS units_sold, SUM(ii.quantity * ii.unit_price) AS sales_total
         FROM invoiceitems ii
         JOIN invoices i ON i.invoice_id = ii.invoice_id
         JOIN products p ON p.product_id = ii.product_id
         WHERE i.payment_status <> 'Canceled'
         GROUP BY p.product_id, p.product_name
         ORDER BY units_sold DESC, p.product_id
         LIMIT 5`
      ),
      db.promise().query(
        `SELECT product_id, product_name, quantity_in_stock, recommended_quantity
         FROM products
         WHERE quantity_in_stock < recommended_quantity
         ORDER BY quantity_in_stock, product_id`
      ),
    ]);
    res.json({ summary: summary[0], topProducts, lowStock });
  } catch (error) {
    sendDbError(res, error, "שגיאה בטעינת הדוחות");
  }
});

router.get('/settings', authenticateAdmin, async (req, res) => {
  try {
    res.json(await getSettings());
  } catch (error) {
    sendDbError(res, error, "שגיאה בטעינת ההגדרות");
  }
});

// השורה "אתר הדגמה", סגירת האתר וקוד הכניסה. מעדכנים רק מה שנשלח
router.put('/settings', authenticateAdmin, async (req, res) => {
  try {
    const { demoBanner, siteLocked, siteCode } = { ...(await getSettings()), ...req.body };
    if (typeof demoBanner !== "boolean" || typeof siteLocked !== "boolean") {
      return res.status(400).json({ message: "ערך ההגדרה אינו תקין" });
    }
    // הקוד נשלח בכותרת של הבקשה, ולכן מותרים בו רק תווים באנגלית
    const isValidCode = typeof siteCode === "string" && /^[A-Za-z0-9-]{6,50}$/.test(siteCode);
    if (!isValidCode && (siteLocked || siteCode !== "")) {
      return res.status(400).json({ message: "קוד הכניסה חייב להכיל לפחות 6 תווים: אותיות באנגלית, ספרות או מקף" });
    }
    await saveSettings({ demoBanner, siteLocked, siteCode });
    res.json({ demoBanner, siteLocked, siteCode });
  } catch (error) {
    sendDbError(res, error, "שגיאה בשמירת ההגדרות");
  }
});

// פונקציית אימות טוקן
router.get('/verify', authenticateAdmin, (req, res) => {
  res.status(200).json({ message: 'Token is valid', admin: req.decoded });
});

module.exports = router;
