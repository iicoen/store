const express = require("express");
const mysql = require("mysql2");
const app = express();
const port = 3001;
const cors = require("cors");

// לצורך פונקצית אימות

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "process.env") });
// require('dotenv').config();

const jwt = require("jsonwebtoken");
const SECRET_KEY = process.env.SECRET_KEY;
// const bcrypt = require("bcryptjs");
const bcrypt = require("bcrypt");
const { log } = require("console");

// require('dotenv').config();

// לצורך תשלומים
const router = express.Router();
const paypal = require("@paypal/checkout-server-sdk");
const nodemailer = require("nodemailer");

// מאשר לכל הדומיינים
app.use(cors());
app.use(express.json());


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
const { authDebug, maskEmail, maskIdentity } = require("./utils/authDebug");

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
  const normalizedEmail = String(email ?? "").trim().toLowerCase();
  const normalizedIdentity = String(identity_number ?? "").trim();

  try {
    const checkUserQuery = "SELECT identity_number, email FROM customers WHERE identity_number = ? OR LOWER(email) = ?";
    db.query(checkUserQuery, [normalizedIdentity, normalizedEmail], async (err, results) => {
      if (err) {
        return res.status(500).json({ error: "Database error" });
      }

      authDebug("register:customer-lookup", { identity: maskIdentity(normalizedIdentity), email: maskEmail(normalizedEmail), rows: results.length });
      if (results.some((row) => String(row.identity_number) === normalizedIdentity)) {
        return res.status(409).json({ message: "תעודת הזהות כבר רשומה" });
      }
      if (results.some((row) => String(row.email).trim().toLowerCase() === normalizedEmail)) {
        return res.status(409).json({ message: "המייל כבר רשום" });
      }

      // הצפנת הסיסמה
      const saltRounds = 10; // מספר הסבבים בהצפנה
      const passwordHash = await bcrypt.hash(password, saltRounds);

      // הוספת המשתמש לטבלת הלקוחות
      const insertCustomerQuery = `INSERT INTO customers (first_name, last_name, identity_number, address, phone, email, shipping_address) VALUES (?, ?, ?, ?, ?, ?, ?)`;
      db.query(
        insertCustomerQuery,
        [
          first_name,
          last_name,
          normalizedIdentity,
          address,
          phone,
          normalizedEmail,
          shipping_address,
        ],
        (err, customerResult) => {
          if (err?.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ message: "המייל או תעודת הזהות כבר רשומים" });
          }
          if (err) {
            return res.status(500).json({ error: "Database error" });
          }

          // הוספת המשתמש לטבלת המשתמשים עם הסיסמה המוצפנת
          const insertUserQuery = `INSERT INTO users (customer_id, identity_number, password_hash) VALUES (?, ?, ?)`;
          db.query(
            insertUserQuery,
            [customerResult.insertId, normalizedIdentity, passwordHash],
            (err, userResult) => {
              authDebug("register:user-insert", { customer_id: customerResult.insertId, user_id: userResult?.insertId, error: err?.code });
              if (err) {
                return res.status(500).json({ error: "Database error" });
              }

              res.status(201).json({ message: "User registered successfully" });
            }
          );
        }
      );
    });
  } catch (error) {
    res.status(500).json({ error: "Server error" });
  }
});

app.post("/login", async (req, res) => {
  const identifier = String(req.body.identifier ?? req.body.identity_number ?? "").trim();
  const { password } = req.body;
  const isEmail = identifier.includes("@");
  const normalizedIdentifier = isEmail ? identifier.toLowerCase() : identifier;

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
    db.query(userQuery, [normalizedIdentifier], async (err, results) => {
      authDebug("login:user-lookup", { rows: results?.length ?? 0, error: err?.code });
      if (err) return res.status(500).json({ error: "שגיאת מסד נתונים" });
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
    });
  } catch (error) {
    res.status(500).json({ error: "שגיאת שרת" });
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

app.post("/updateCart", authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;
    const { product_id, quantity } = req.body;
    // זה יעבוד טוב גם בלי התוספת הזאת כי הדאטה בייס מוגדר עם מפחות נכונים שלא יכול להוסיף לעגלה מוצר שלא קיים במוצרים
    // if(!(await  db.query(`SELECT EXISTS(SELECT 1 FROM products WHERE product_id = product_id)`))[0].exists)
    if (
      !(
        await db
          .promise()
          .query(
            "SELECT EXISTS(SELECT 1 FROM products WHERE product_id = ?) AS `exists`",
            [product_id]
          )
      )[0][0].exists
    ) {
      return res
        .status(500)
        .json({
          valid: false,
          error: "The product is no longer in stock.",
          code: "OUT_OF_STOCK",
        });
    }

    const upsertCartItemQuery = `INSERT INTO cartitems (customer_id, product_id, quantity) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity), updated_at = CURRENT_TIMESTAMP`;

    db.query(
      upsertCartItemQuery,
      [userId, product_id, quantity],
      (error, results) => {
        if (error) {
          console.error("Query Error:", error);
          return res
            .status(500)
            .json({ valid: false, error: "Database error" });
        }
        res.status(200).json({ valid: true });
      }
    );
  } catch (queryError) {
    console.error("Query Error:", queryError);
    res.status(500).json({ valid: false, error: "Internal server error" });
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
      res.status(500).send(error);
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
app.put(`/api/updateCartItem`, authenticateToken, (req, res) => {
  try {
    const userId = req.user.userId;
    const { product_id, quantity } = req.body;
    const query = `UPDATE cartitems SET quantity = ? WHERE customer_id = ? AND product_id = ?`;
    db.query(query, [quantity, userId, product_id], (error, results) => {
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

// PayPal configuration
const payPalClient = new paypal.core.PayPalHttpClient(
  new paypal.core.SandboxEnvironment("PAYPAL_CLIENT_ID", "PAYPAL_SECRET")
);

// Route: Handle Checkout
router.post("/checkout", async (req, res) => {
  const { cartItems, paymentMethod } = req.body;

  try {
    if (paymentMethod === "paypal") {
      // Create PayPal order
      const request = new paypal.orders.OrdersCreateRequest();
      request.requestBody({
        intent: "CAPTURE",
        purchase_units: [
          {
            amount: {
              currency_code: "USD",
              value: calculateTotal(cartItems),
            },
          },
        ],
      });

      const order = await payPalClient.execute(request);
      return res.json({ success: true, orderId: order.result.id });
    } else {
      // Handle other payment methods
      sendInvoice(cartItems, "customer@example.com"); // Replace with dynamic email
      res.json({ success: true, message: "הזמנה בוצעה בהצלחה!" });
    }
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "שגיאה בעיבוד התשלום" });
  }
});

// לצורך תשלומים
// Function to calculate total
function calculateTotal(cartItems) {
  return cartItems
    .reduce((total, item) => total + item.price * item.quantity, 0)
    .toFixed(2);
}

// Function to send an invoice email
function sendInvoice(cartItems, email) {
  const transporter = nodemailer.createTransport({
    service: "Gmail",
    auth: {
      user: "your-email@gmail.com",
      pass: "your-email-password",
    },
  });

  const emailBody = `
      <h2>חשבונית רכישה</h2>
      <p>תודה על ההזמנה!</p>
      <ul>
          ${cartItems
            .map((item) => `<li>${item.name} - ${item.quantity} יחידות</li>`)
            .join("")}
      </ul>
      <p>סכום כולל: ${calculateTotal(cartItems)} USD</p>
  `;

  transporter.sendMail({
    from: "your-email@gmail.com",
    to: email,
    subject: "חשבונית הזמנה",
    html: emailBody,
  });
}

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
    JOIN products p ON ii.product_id = p.product_id
    WHERE ii.invoice_id = ?
  `;

  db.query(query, [invoiceId], (error, items) => {
    if (error) {
      console.error("Error fetching invoice items:", error);
      return res.status(500).json({ error: "Database error" });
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

// // מפתח סודי לחתימה
//כמובן לגזור לפרוסס ENV ולהחליף סיסמה אם משתשמשים בזה
// const ACCESS_TOKEN_SECRET = "yourAccessTokenSecret";
// const REFRESH_TOKEN_SECRET = "yourRefreshTokenSecret";

// // זמן תוקף
// const ACCESS_TOKEN_EXPIRATION = "15m"; // 15 דקות
// const REFRESH_TOKEN_EXPIRATION = "7d"; // 7 ימים

// // פונקציה ליצירת Access Token
// const generateAccessToken = (user) => {
//   return jwt.sign({ id: user.id, username: user.username }, ACCESS_TOKEN_SECRET, {
//     expiresIn: ACCESS_TOKEN_EXPIRATION,
//   });
// };

// // פונקציה ליצירת Refresh Token
// const generateRefreshToken = (user) => {
//   return jwt.sign({ id: user.id, username: user.username }, REFRESH_TOKEN_SECRET, {
//     expiresIn: REFRESH_TOKEN_EXPIRATION,
//   });
// };

// const refreshTokens = new Map(); // מפה לשמירת Refresh Tokens

// app.post("/api/login", (req, res) => {
//   const { username, password } = req.body;

//   // דוגמה לבדיקה מול בסיס הנתונים
//   const user = findUserInDatabase(username, password);
//   if (!user) {
//     return res.status(401).json({ message: "Invalid credentials" });
//   }

//   // יצירת הטוקנים
//   const accessToken = generateAccessToken(user);
//   const refreshToken = generateRefreshToken(user);

//   // שמירת Refresh Token במפה (או בבסיס נתונים)
//   refreshTokens.set(user.id, refreshToken);

//   // שליחת טוקנים ללקוח
//   res.json({
//     accessToken,
//     refreshToken, // אפשר גם לשלוח את זה כ-Cookie מאובטח
//   });
// });

// app.post("/api/refresh-token", (req, res) => {
//   const refreshToken = req.body.refreshToken;

//   if (!refreshToken) {
//     return res.status(401).json({ message: "Refresh Token is required" });
//   }

//   // בדיקה אם ה-Refresh Token חוקי ושמור אצלנו
//   jwt.verify(refreshToken, REFRESH_TOKEN_SECRET, (err, payload) => {
//     if (err || !refreshTokens.get(payload.id)) {
//       return res.status(403).json({ message: "Invalid Refresh Token" });
//     }

//     // יצירת Access Token חדש
//     const user = { id: payload.id, username: payload.username };
//     const newAccessToken = generateAccessToken(user);

//     res.json({ newAccessToken });
//   });
// });

// const authenticateAccessToken = (req, res, next) => {
//   const token = req.headers["authorization"]?.split(" ")[1];

//   if (!token) {
//     return res.status(401).json({ message: "Access Token is required" });
//   }

//   jwt.verify(token, ACCESS_TOKEN_SECRET, (err, payload) => {
//     if (err) {
//       return res.status(403).json({ message: "Invalid or expired Access Token" });
//     }

//     req.user = payload; // לשימוש במידע המשתמש
//     next();
//   });
// };

// הפעלת השרת
app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
