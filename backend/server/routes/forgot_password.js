const express = require("express");
const crypto = require("crypto");
const db = require("../config/database");
const { authDebug, maskEmail } = require("../utils/authDebug");
const { sanitizeEmailInput } = require("../utils/normalizeEmail");
const mailer = require("../utils/mailer");

const router = express.Router();

// השם מגיע מההרשמה, ולכן לא מכניסים אותו למייל כ-HTML
const escapeHtml = (text) =>
  text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const GENERIC_MESSAGE = "אם קיים חשבון עם כתובת זו, נשלח אליה קישור לאיפוס סיסמה. בדוק גם בתיקיית הספאם.";

router.post("/", async (req, res) => {
  const sanitized = sanitizeEmailInput(req.body.email);
  const email = sanitized.email;
  let token = null;

  if (!sanitized.valid) {
    authDebug("forgot:invalid-email", { email: maskEmail(email), reason: sanitized.reason });
    return res.json({ message: GENERIC_MESSAGE });
  }

  try {
    const [rows] = await db.promise().query(
      "SELECT first_name, last_name, email FROM customers WHERE LOWER(email) = ? LIMIT 1",
      [email]
    );
    authDebug("forgot:customer-lookup", { email: maskEmail(email), rows: rows.length });

    if (rows.length === 0) {
      return res.json({ message: GENERIC_MESSAGE });
    }

    const [recent] = await db.promise().query(
      `SELECT COUNT(*) AS recent_count, MAX(created_at) AS latest
       FROM passwordresets
       WHERE LOWER(email) = ? AND created_at >= (NOW() - INTERVAL 1 HOUR)`,
      [email]
    );
    const latestAgeSeconds = recent[0].latest
      ? (Date.now() - new Date(recent[0].latest).getTime()) / 1000
      : Infinity;
    if (recent[0].recent_count >= 5 || latestAgeSeconds < 60) {
      authDebug("forgot:rate-limited", { email: maskEmail(email), recent_count: recent[0].recent_count });
      return res.json({ message: GENERIC_MESSAGE });
    }

    const name = `${rows[0].first_name} ${rows[0].last_name}`;
    // בקשות מהשעה האחרונה נשארות, כדי לספור אותן. רק הקישור האחרון תקף (resetPassword.js)
    await db.promise().query(
      "DELETE FROM passwordresets WHERE LOWER(email) = ? AND created_at < (NOW() - INTERVAL 1 HOUR)",
      [email]
    );
    token = crypto.randomBytes(32).toString("hex");
    const resetLink = `${process.env.FRONTEND_URL || "http://localhost:3000"}/reset-password/${token}`;
    const [insertResult] = await db.promise().query(
      "INSERT INTO passwordresets (email, token) VALUES (?, ?)",
      [email, token]
    );
    authDebug("forgot:token-insert", { affectedRows: insertResult.affectedRows, insertId: insertResult.insertId });

    await mailer.sendMail({
      to: email,
      subject: "Password Reset",
      text: `לאיפוס הסיסמה פתח את הקישור: ${resetLink}\nהקישור תקף ל-60 דקות. אם לא ביקשת לאפס את הסיסמה, התעלם ממייל זה.`,
      html: `<div style="font-family: Arial, sans-serif; direction: rtl; text-align: right; background-color: #f9f9f9; padding: 20px; border: 1px solid #ddd; border-radius: 5px;">
        <h2 style="color: #333;">איפוס סיסמה</h2>
        <p style="font-size: 16px; color: #555;">שלום ${escapeHtml(name)},</p>
        <p style="font-size: 16px; color: #555;">לחץ על הקישור הבא כדי לאפס את הסיסמה שלך:</p>
        <a href="${resetLink}" style="display: inline-block; background-color: #007BFF; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 5px; font-size: 16px;">אפס סיסמה</a>
        <p style="font-size: 14px; color: #aaa; margin-top: 20px;">הקישור תקף ל־60 דקות. אם לא ביקשת לאפס את הסיסמה שלך, התעלם ממייל זה.</p>
      </div>`,
    });

    authDebug("forgot:email-accepted", { email: maskEmail(email) });
    return res.json({ message: GENERIC_MESSAGE });
  } catch (error) {
    console.error("Forgot password email failed:", {
      code: error.code,
      responseCode: error.responseCode,
      command: error.command,
    });
    authDebug("forgot:email-failed", {
      email: maskEmail(email),
      code: error.code,
      responseCode: error.responseCode,
    });
    if (token) {
      try {
        await db.promise().query("DELETE FROM passwordresets WHERE token = ?", [token]);
      } catch (_) {}
    }
    return res.status(500).json({ message: "שגיאה: לא ניתן לשלוח מייל לאיפוס סיסמה" });
  }
});

module.exports = router;
