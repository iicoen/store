const express = require("express");
const bcrypt = require("bcrypt");

const db = require('../config/database');
const { authDebug, maskEmail, maskIdentity } = require('../utils/authDebug');
const { normalizeEmail } = require('../utils/normalizeEmail');
const { MIN_PASSWORD_LENGTH, isValidNewPassword } = require('../utils/validation');

const router = express.Router();



router.post("/:token", async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  if (!isValidNewPassword(password)) {
    return res.status(400).json({ message: `הסיסמה חייבת להכיל לפחות ${MIN_PASSWORD_LENGTH} תווים` });
  }

  try {
    const resetEntry = await db.promise().query(
      // קישור חדש יותר לאותו מייל מבטל את הקודמים
      `SELECT * FROM passwordresets p
       WHERE p.token = ? AND p.created_at >= (NOW() - INTERVAL 60 MINUTE)
         AND NOT EXISTS (SELECT 1 FROM passwordresets newer WHERE newer.email = p.email AND newer.id > p.id)`,
      [token]
    );
    authDebug("reset:token-lookup", { rows: resetEntry[0].length });
    if (resetEntry[0].length === 0) return res.status(400).json({ message: "Invalid or expired token" });
    const email = normalizeEmail(resetEntry[0][0].email);


       // הצפנת הסיסמה
       const saltRounds = 10; // מספר הסבבים בהצפנה
       const hashedPassword = await bcrypt.hash(password, saltRounds);

    const [rows] = await db.promise().query("SELECT customer_id, identity_number FROM customers WHERE LOWER(TRIM(email)) = ?", [email]);
    authDebug("reset:customer-lookup", { email: maskEmail(email), rows: rows.length });
    if (rows.length === 0) {
      return res.status(400).json({ message: "No customer found with this email" });
    }
    const { customer_id, identity_number } = rows[0];

    const [updateResult] = await db.promise().query("UPDATE users SET password_hash = ? WHERE customer_id = ?", [hashedPassword, customer_id]);
    authDebug("reset:user-update", { identity: maskIdentity(identity_number), affectedRows: updateResult.affectedRows, changedRows: updateResult.changedRows });
    if (updateResult.affectedRows === 0) {
      // לקוח שהמנהל הוסיף עדיין אין לו משתמש. הקישור הגיע למייל שלו, ולכן אפשר ליצור אותו עכשיו
      await db.promise().query(
        "INSERT INTO users (customer_id, identity_number, password_hash) VALUES (?, ?, ?)",
        [customer_id, identity_number, hashedPassword]
      );
    }


    await db.promise().query("DELETE FROM passwordresets WHERE LOWER(email) = ?", [email]);

    res.json({ message: "Password updated successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error resetting password" });
  }
});



module.exports = router;
