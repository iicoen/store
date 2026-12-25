const express = require("express");
const nodemailer = require("nodemailer");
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
      "SELECT * FROM passwordresets WHERE token = ? AND created_at >= (NOW() - INTERVAL 60 MINUTE)",
      [token]
    );
    authDebug("reset:token-lookup", { rows: resetEntry[0].length });
    if (resetEntry[0].length === 0) return res.status(400).json({ message: "Invalid or expired token" });
    const email = normalizeEmail(resetEntry[0][0].email);


       // הצפנת הסיסמה
       const saltRounds = 10; // מספר הסבבים בהצפנה
       const hashedPassword = await bcrypt.hash(password, saltRounds);

    const [rows] = await db.promise().query("SELECT identity_number FROM customers WHERE LOWER(TRIM(email)) = ?", [email]);
    authDebug("reset:customer-lookup", { email: maskEmail(email), rows: rows.length });
    if (rows.length === 0) {
      return res.status(400).json({ message: "No customer found with this email" });
    }
    const identity_number = rows[0].identity_number;  

    const [updateResult] = await db.promise().query("UPDATE users SET password_hash = ? WHERE identity_number = ?", [hashedPassword, identity_number]);
    authDebug("reset:user-update", { identity: maskIdentity(identity_number), affectedRows: updateResult.affectedRows, changedRows: updateResult.changedRows });
    if (updateResult.affectedRows === 0) {
      return res.status(400).json({ message: "No user found for password reset" });
    }


    await db.promise().query("DELETE FROM passwordresets WHERE LOWER(email) = ?", [email]);

    res.json({ message: "Password updated successfully" });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Error resetting password" });
  }
});



module.exports = router;
