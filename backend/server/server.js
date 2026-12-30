const express = require("express");
const app = express();
const cors = require("cors");
const { createAuthLimiter } = require("./middlewares/rateLimit");
const { requireSiteCode } = require("./middlewares/siteAccess");

// לצורך פונקצית אימות

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "process.env") });
const port = process.env.PORT || 3001; // אחרי טעינת הקובץ, כדי ש-PORT שכתוב בו ישפיע

const jwt = require("jsonwebtoken");
const SECRET_KEY = process.env.SECRET_KEY;
const bcrypt = require("bcrypt");

// מאשר לכל הדומיינים
app.use(cors({
  origin: process.env.CORS_ORIGIN ? process.env.CORS_ORIGIN.split(",").map((origin) => origin.trim()) : true,
}));
app.use(express.json());

// בענן השרת יושב מאחורי proxy, וצריך להגדיר TRUST_PROXY=1 כדי לזהות את כתובת הלקוח
if (process.env.TRUST_PROXY) app.set("trust proxy", Number(process.env.TRUST_PROXY));

app.use(requireSiteCode);
app.use(["/login", "/api/admin/login", "/api/admin/verify-link"], createAuthLimiter());
app.use("/register", createAuthLimiter());
app.use(["/api/forgot-password", "/api/reset-password"], createAuthLimiter());

const checkoutRouter = require("./routes/checkout");
const managementRouter = require("./routes/management");
const forgot_password = require("./routes/forgot_password");

app.use("/api", checkoutRouter);
app.use("/api/admin", managementRouter);
app.use("/api/forgot-password", forgot_password);
app.use("/api/reset-password", require("./routes/resetPassword"));

// חיבור למסד הנתונים

const db = require("./config/database");

const { authenticateToken } = require("./middlewares/auth");
const { isValidIsraeliId } = require("./middlewares/isValidIsraeliId");
const { authDebug, maskEmail, maskIdentity } = require("./utils/authDebug");
const { normalizeEmail, sanitizeEmailInput } = require("./utils/normalizeEmail");
const { getSettings } = require("./utils/settings");
const { MIN_PASSWORD_LENGTH, isNonEmptyString, isValidNewPassword, parseQuantity } = require("./utils/validation");

// הגדרות שהאתר מציג לכולם, בלי כניסה
app.get("/api/settings", async (req, res) => {
  try {
    const { demoBanner } = await getSettings(); // קוד הכניסה לא נשלח למבקרים
    res.json({ demoBanner });
  } catch (error) {
    console.error("Loading settings failed:", error.code);
    res.status(500).json({ message: "שגיאה בטעינת ההגדרות" });
  }
});

// האתר בודק כאן אם הקוד נכון. כשהאתר סגור והקוד שגוי, הבקשה נעצרת ב-requireSiteCode
app.get("/api/site-access", (req, res) => res.json({ open: true }));

app.post("/register", async (req, res) => {
  const {
    first_name,
    last_name,
    identity_number,
    address,
    phone,
    email,
    shipping_address,
    password,
  } = req.body;
  const sanitizedEmail = sanitizeEmailInput(email);
  const normalizedEmail = sanitizedEmail.email;
  const normalizedIdentity = String(identity_number ?? "").trim();

  if (!isNonEmptyString(first_name) || !isNonEmptyString(last_name) || !normalizedIdentity) {
    return res.status(400).json({ message: "לא מילאת את כל שדות החובה" });
  }
  if (!sanitizedEmail.valid) {
    return res.status(400).json({ message: "כתובת המייל אינה תקינה" });
  }
  if (!/^\d{9}$/.test(normalizedIdentity) || !isValidIsraeliId(normalizedIdentity)) {
    return res.status(400).json({ message: "תעודת הזהות אינה תקינה. יש להזין 9 ספרות" });
  }
  if (!isValidNewPassword(password)) {
    return res.status(400).json({ message: `הסיסמה חייבת להכיל לפחות ${MIN_PASSWORD_LENGTH} תווים` });
  }

  try {
    const [existing] = await db.promise().query(
      "SELECT identity_number, email FROM customers WHERE identity_number = ? OR LOWER(email) = ?",
      [normalizedIdentity, normalizedEmail]
    );
    authDebug("register:customer-lookup", { identity: maskIdentity(normalizedIdentity), email: maskEmail(normalizedEmail), rows: existing.length });

    if (existing.some((row) => String(row.identity_number) === normalizedIdentity)) {
      return res.status(409).json({ message: "תעודת הזהות כבר רשומה" });
    }
    if (existing.length > 0) {
      return res.status(409).json({ message: "המייל כבר רשום" });
    }

    // הצפנת הסיסמה
    const saltRounds = 10; // מספר הסבבים בהצפנה
    const passwordHash = await bcrypt.hash(password, saltRounds);

    // הוספת המשתמש לטבלת הלקוחות
    // שתי ההוספות בטרנזקציה, כדי שלא יישאר לקוח בלי משתמש
    await db.withTransaction(async (connection) => {
      const [customerResult] = await connection.query(
        `INSERT INTO customers (first_name, last_name, identity_number, address, phone, email, shipping_address) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [first_name, last_name, normalizedIdentity, address, phone, normalizedEmail, shipping_address]
      );

      // הוספת המשתמש לטבלת המשתמשים עם הסיסמה המוצפנת
      const [userResult] = await connection.query(
        `INSERT INTO users (customer_id, identity_number, password_hash) VALUES (?, ?, ?)`,
        [customerResult.insertId, normalizedIdentity, passwordHash]
      );
      authDebug("register:user-insert", { customer_id: customerResult.insertId, user_id: userResult.insertId });
    });

    return res.status(201).json({ message: "User registered successfully" });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ message: "המייל או תעודת הזהות כבר רשומים" });
    }
    console.error("Register failed:", error);
    return res.status(500).json({ message: "שגיאת שרת" });
  }
});

app.post("/login", async (req, res) => {
  const rawIdentifier = String(req.body.identifier ?? req.body.identity_number ?? "");
  const identifier = rawIdentifier.normalize("NFKC").replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u0000-\u001F\u007F-\u009F\u00A0]/g, "").trim();
  const { password } = req.body;

  // בלי הבדיקה הזו bcrypt.compare מקבל undefined וזורק שגיאה שמפילה את השרת
  if (!identifier || !isNonEmptyString(password)) {
    return res.status(400).json({ message: "יש להזין מייל או תעודת זהות וסיסמה" });
  }

  const isEmail = identifier.includes("@");
  const normalizedIdentifier = isEmail ? normalizeEmail(identifier) : identifier;

  try {
    const userQuery = `
      SELECT users.user_id, users.customer_id, users.identity_number, users.password_hash,
             customers.email, customers.first_name, customers.last_name
      FROM customers
      JOIN users ON users.customer_id = customers.customer_id
      WHERE ${isEmail ? "LOWER(customers.email) = ?" : "customers.identity_number = ?"}
      LIMIT 1`;
    authDebug("login:request", {
      identifier_type: isEmail ? "email" : "identity",
      identifier: isEmail ? maskEmail(normalizedIdentifier) : maskIdentity(normalizedIdentifier),
      identifier_length: normalizedIdentifier.length,
      has_password: Boolean(password),
    });
    const [results] = await db.promise().query(userQuery, [normalizedIdentifier]);
    authDebug("login:user-lookup", { rows: results.length });
    if (results.length === 0) {
      return res.status(400).json({ message: "מייל, תעודת זהות או סיסמה שגויים" });
    }

    const user = results[0];
    authDebug("login:user-found", { user_id: user.user_id, customer_id: user.customer_id, hash_length: user.password_hash?.length, hash_prefix: user.password_hash?.slice(0, 4) });
    const isPasswordMatch = await bcrypt.compare(password, user.password_hash);
    authDebug("login:bcrypt", { match: isPasswordMatch });
    if (!isPasswordMatch) {
      return res.status(400).json({ message: "מייל, תעודת זהות או סיסמה שגויים" });
    }

    const customerData = {
      userId: user.customer_id,
      identity: user.identity_number,
      email: user.email,
      full_name: `${user.first_name} ${user.last_name}`,
    };
    const token = jwt.sign(customerData, SECRET_KEY, { expiresIn: "1h" });
    res.status(200).json({ message: "התחברות הצליחה", token });
  } catch (error) {
    console.error("Login failed:", error);
    res.status(500).json({ message: "שגיאת שרת" });
  }
});

app.post("/verify-token", authenticateToken, async (req, res) => {
  try {
    // שים לב שהתהליך הזה מיותר אחרי ששידרגתי את הטוקן אפשר לשלוף את זה בצד שרת מהטוקן
    const fullNameQuery = `SELECT CONCAT(first_name, ' ', last_name) AS full_name FROM customers WHERE identity_number = ?;`;
    const [results] = await db
      .promise()
      .query(fullNameQuery, [req.user.identity]); // מחכים לתוצאה של השאילתא
    const fullName = results.length > 0 ? results[0].full_name : null; // מחלצים את השם המלא // מדפיסים את השם המלא //
    res.status(200).json({ valid: true, userName: fullName }); // מחזירים את השם המלא
  } catch (queryError) {
    console.error("Query Error:", queryError);
    res.status(500).json({ valid: false, error: "Database query failed" });
  }
});

// תשובה אחידה כשמבקשים יותר ממה שיש במלאי
const insufficientStock = (res, available) =>
  res.status(409).json({ valid: false, error: "Insufficient stock", code: "INSUFFICIENT_STOCK", available });

// הוספת מוצר לעגלה. אם הוא כבר בעגלה, הכמות מצטברת
app.post("/updateCart", authenticateToken, async (req, res) => {
  const userId = req.user.userId;
  const { product_id } = req.body;
  const quantity = parseQuantity(req.body.quantity);
  if (quantity === null) {
    return res.status(400).json({ valid: false, error: "Invalid quantity", code: "INVALID_QUANTITY" });
  }

  try {
    const [[product]] = await db.promise().query(
      `SELECT p.quantity_in_stock, COALESCE(ci.quantity, 0) AS in_cart
       FROM products p
       LEFT JOIN cartitems ci ON ci.product_id = p.product_id AND ci.customer_id = ?
       WHERE p.product_id = ?`,
      [userId, product_id]
    );
    if (!product) {
      return res.status(404).json({ valid: false, error: "Product not found", code: "OUT_OF_STOCK" });
    }
    if (product.in_cart + quantity > product.quantity_in_stock) {
      return insufficientStock(res, product.quantity_in_stock);
    }

    await db.promise().query(
      `INSERT INTO cartitems (customer_id, product_id, quantity) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity), updated_at = CURRENT_TIMESTAMP`,
      [userId, product_id, quantity]
    );
    return res.status(200).json({ valid: true });
  } catch (error) {
    console.error("Query Error:", error);
    return res.status(500).json({ valid: false, error: "Database error" });
  }
});

// מסלול להחזרת פרטי העגלה עבור המשתמש
app.get("/api/cart", authenticateToken, (req, res) => {
  try {
    const userId = req.user.userId;
    const getcartitemsQuery = `SELECT p.product_id, p.product_name, p.price, ci.quantity FROM cartitems ci JOIN products p ON ci.product_id = p.product_id WHERE ci.customer_id = ?`;
    db.query(getcartitemsQuery, [userId], (error, results) => {
      if (error) {
        console.error("Query Error:", error);
        return res.status(500).json({ valid: false, error: "Database error" });
      }
      res.status(200).json({ valid: true, cartItems: results });
    });
  } catch (queryError) {
    console.error("Query Error:", queryError);
    res.status(500).json({ valid: false, error: "Internal server error" });
  }
});

//שאיבת כל המוצרים לכאורה אין תור בהרשאה
//אם יש צורך בהרשאה לחשוב אם יש הבדל בין מנהל ללקוח
app.get("/api/products", (req, res) => {
  db.query("SELECT * FROM products", (error, results) => {
    if (error) {
      console.error("Query Error:", error);
      res.status(500).json({ error: "Database error" });
    } else {
      res.json(results);
    }
  });
});

// שליפת כל הקטגוריות
app.get("/api/categories", async (req, res) => {
  try {
    const [categories] = await db.promise().query("SELECT * FROM categories");
    res.json(categories);
  } catch (error) {
    res.status(500).json({ error: "שגיאה בשליפת קטגוריות" });
  }
});

// עדכון כמות בתוך העגלה
app.put(`/api/updateCartItem`, authenticateToken, async (req, res) => {
  const { product_id } = req.body;
  const quantity = parseQuantity(req.body.quantity);
  if (quantity === null) {
    return res.status(400).json({ valid: false, error: "Invalid quantity", code: "INVALID_QUANTITY" });
  }

  try {
    const [[product]] = await db.promise().query("SELECT quantity_in_stock FROM products WHERE product_id = ?", [product_id]);
    if (!product) {
      return res.status(404).json({ valid: false, error: "Product not found", code: "OUT_OF_STOCK" });
    }
    if (quantity > product.quantity_in_stock) {
      return insufficientStock(res, product.quantity_in_stock);
    }
    await db.promise().query("UPDATE cartitems SET quantity = ? WHERE customer_id = ? AND product_id = ?", [
      quantity,
      req.user.userId,
      product_id,
    ]);
    return res.status(200).json({ valid: true });
  } catch (error) {
    console.error("Query Error:", error);
    return res.status(500).json({ valid: false, error: "Database error" });
  }
});

// מחיקת מוצר מתוך העגלה
app.delete(`/api/removeCartItem`, authenticateToken, (req, res) => {
  try {
    const userId = req.user.userId;
    const productId = req.query.productId;
    const query = `DELETE FROM cartitems WHERE customer_id = ? AND product_id = ?`;

    db.query(query, [userId, productId], (error, results) => {
      if (error) {
        console.error("Query Error:", error);
        return res.status(500).json({ valid: false, error: "Database error" });
      }
      res.status(200).json({ valid: true });
    });
  } catch (queryError) {
    console.error("Query Error:", queryError);
    res.status(500).json({ valid: false, error: "Internal server error" });
  }
});

// מסלול לשליפת החשבוניות של המשתמש
app.get("/api/invoices", authenticateToken, (req, res) => {
  const userId = req.user.userId; // מזהה המשתמש מהטוקן
  const query = `SELECT i.invoice_id, i.created_at, i.total_amount, i.payment_status FROM invoices i WHERE i.customer_id = ? ORDER BY i.created_at DESC`;

  db.query(query, [userId], (error, invoices) => {
    if (error) {
      console.error("Error fetching invoices:", error);
      return res.status(500).json({ error: "Database error" });
    }
    res.status(200).json({ invoices });
  });
});

// מסלול לשליפת פרטי חשבונית מסוימת
app.get("/api/invoice/:invoiceId/items", authenticateToken, (req, res) => {
  const { invoiceId } = req.params;
  const query = `
    SELECT p.product_name, ii.quantity, ii.unit_price
    FROM invoiceitems ii
    JOIN invoices i ON i.invoice_id = ii.invoice_id
    JOIN products p ON ii.product_id = p.product_id
    WHERE ii.invoice_id = ? AND i.customer_id = ?
  `;

  db.query(query, [invoiceId, req.user.userId], (error, items) => {
    if (error) {
      console.error("Error fetching invoice items:", error);
      return res.status(500).json({ error: "Database error" });
    }
    // חשבונית שלא קיימת וחשבונית של לקוח אחר מקבלות אותה תשובה
    if (items.length === 0) {
      return res.status(404).json({ error: "Invoice not found" });
    }
    res.status(200).json({ items });
  });
});

app.delete("/api/clearCart", authenticateToken, async (req, res) => {
  const userId = req.user.userId;

  try {
    await db
      .promise()
      .query("DELETE FROM cartitems WHERE customer_id = ?", [userId]);
    res.status(200).json({ message: "Cart cleared successfully" });
  } catch (err) {
    console.error("Error clearing cart:", err);
    res.status(500).json({ message: "Failed to clear cart" });
  }
});

// בקשה משובשת (למשל JSON לא תקין) מחזירה שגיאה מסודרת בלי פרטים פנימיים
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status >= 400 && error.status < 500 ? error.status : 500;
  if (status === 500) console.error("Unhandled error:", error);
  return res.status(status).json({ message: status === 500 ? "שגיאת שרת" : "הבקשה אינה תקינה" });
});

// הפעלת השרת
if (!SECRET_KEY) {
  console.error("SECRET_KEY is missing. Set it in process.env before starting the server.");
  process.exit(1);
}

// בבדיקות האוטומטיות טוענים את app בלי לפתוח את הפורט
if (require.main === module) {
  app.listen(port, () => {
    console.log(`Server running on http://localhost:${port}`);
    db.promise()
      .query("SELECT 1")
      .then(() => console.log("Connected to database"))
      .catch((error) => console.error("Database connection failed:", error.code || error.message));
  });
}

module.exports = app;
