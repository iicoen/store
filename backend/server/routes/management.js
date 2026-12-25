const express = require("express");
const router = express.Router();

const db = require('../config/database');
const { normalizeEmail } = require('../utils/normalizeEmail');
const { isNonEmptyString } = require('../utils/validation');

const jwt = require("jsonwebtoken");
const bcrypt = require("bcrypt");

const path = require('path');
const { log } = require("console");
require('dotenv').config({ path: path.join(__dirname, '../process.env') });

const SECRET_KEY = process.env.SECRET_KEY;

// const adminTokens = new Set(); // לשמירת הטוקנים של מנהלים מחוברים
// const pool = require('./db'); // חיבור למסד הנתונים

// כניסת מנהל: משתמש רגיל שהמייל שלו מוגדר כמנהל ב-ADMIN_EMAIL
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

    const token = jwt.sign(
      {
        role: "admin",
        user_id: user.user_id,
        customer_id: user.customer_id,
        email: user.email,
      },
      SECRET_KEY,
      { expiresIn: "1h" }
    );

    return res.json({ token });
  } catch (error) {
    console.error("Admin login failed:", error);
    return res.status(500).json({ error: "Admin login failed" });
  }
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



// מחיקת טוקן של מנהל
router.post("/logout", (req, res) => {
  const token = req.headers.authorization?.split(" ")[1];
  if (token) {
    // adminTokens.delete(token);
  }
  res.json({ message: "Logged out successfully" });
});



// קבלת רשימת לקוחות
router.get('/customers', authenticateAdmin , async (req, res) => {
  try {    
    const [rows] = await db.promise().query('SELECT * FROM customers');
    res.json(rows);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching customers', error });
  }
});

// הוספת לקוח חדש
router.post('/customers', authenticateAdmin , async (req, res) => {
  const { first_name, last_name, identity_number, address, phone, email, shipping_address } = req.body;
  try {
    await db.promise().query(
      `INSERT INTO customers (first_name, last_name, identity_number, address, phone, email, shipping_address) 
      VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [first_name, last_name, identity_number, address, phone, normalizeEmail(email), shipping_address]
    );
    res.status(201).json({ message: 'Customer added successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error adding customer', error });
  }
});

// עדכון פרטי לקוח
router.put('/customers/:id', authenticateAdmin, async (req, res) => {
  const customerId = req.params.id;
  const { first_name, last_name, identity_number, address, phone, email, shipping_address } = req.body;
  try {
    await db.promise().query(
      `UPDATE customers 
      SET first_name = ?, last_name = ?, identity_number = ?, address = ?, phone = ?, email = ?, shipping_address = ? 
      WHERE customer_id = ?`,
      [first_name, last_name, identity_number, address, phone, email, shipping_address, customerId]
    );
    res.json({ message: 'Customer updated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error updating customer', error });
  }
});

// מחיקת לקוח
router.delete('/customers/:id', authenticateAdmin, async (req, res) => {
  const customerId = req.params.id;
  
  try {
    await db.promise().query('DELETE FROM customers WHERE customer_id = ?', [customerId]);
    
    res.json({ message: 'Customer deleted successfully' });
  } catch (error) {
    console.log(error);

    res.status(500).json({ message: 'Error deleting customer', error });
  }
});


//מוצרים

router.post("/products",authenticateAdmin, (req, res) => {
  const { name, price, description, quantity, category_id} = req.body;
  const sql = "INSERT INTO products (product_name, price, description, quantity_in_stock, category_id) VALUES (?, ?, ?, ?,?)";
  db.query(sql, [name, price, description, quantity, category_id], (error, results) => {
      if (error) {
          res.status(500).send(error);
      } else {
          res.status(201).send("Product added");
      }
  });
});

router.put('/products/:id', authenticateAdmin, async (req, res) => {
  const productId = req.params.id;
  const { product_name, price, description, quantity_in_stock, category_id} = req.body;

  try {
    const sql ="UPDATE products SET product_name = ?, price = ?, description = ?, quantity_in_stock = ?, category_id = ? WHERE product_id = ?";
    await db.promise().query(sql, [product_name, price, description, quantity_in_stock, category_id, productId]);
    res.json({ message: 'Product updated successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error updating Product', error });
  }
});


router.delete("/products/:id", authenticateAdmin, (req, res) => {
  const productId = req.params.id;
  db.query("DELETE FROM products WHERE product_id = ?", [productId], (error) => {
      if (error) {
          res.status(500).send(error);
      } else {
          res.send("Product deleted");
      }
  });
});


// הוספת קטגוריה חדשה
router.post('/categories', authenticateAdmin, async (req, res) => {
  const { category_name } = req.body;
  try {
      await db.promise().query('INSERT INTO categories (category_name) VALUES (?)', [category_name]);
      res.status(201).json({ message: 'קטגוריה נוספה בהצלחה' });
  } catch (error) {
      res.status(500).json({ error: 'שגיאה בהוספת קטגוריה' });
  }
});



// פונקציית אימות טוקן
router.get('/verify', authenticateAdmin, (req, res) => {
  // const authHeader = req.headers['authorization'];
  // const token = authHeader && authHeader.split(' ')[1]; // קבלת הטוקן מהכותרת

  // if (!token) {
  //   return res.status(401).json({ message: 'Token is missing' });
  // }

  // try {
  //   const decoded = jwt.verify(token, SECRET_KEY); // אימות הטוקן
    res.status(200).json({ message: 'Token is valid', admin: req.decoded }); // תגובה למקרה שהטוקן תקין
  // } catch (error) {
  //   console.error('Token verification failed:', error.message);
  //   res.status(403).json({ message: 'Invalid token' }); // שגיאה אם הטוקן לא תקין
  // }

});

module.exports = router;
