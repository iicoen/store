const nodemailer = require("nodemailer");

function mailError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

// שולח דרך סקריפט בחשבון Google (backend/mail-script). הפנייה היא ב-HTTPS,
// ולכן היא עובדת גם בענן שחוסם SMTP
async function sendWithScript({ to, subject, text, html, attachments = [] }) {
  const [file] = attachments;
  let result;
  try {
    const response = await fetch(process.env.MAIL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        key: process.env.MAIL_KEY,
        to,
        subject,
        text: text || subject,
        html,
        ...(file ? { pdf: { name: file.filename, data: file.content.toString("base64") } } : {}),
      }),
      signal: AbortSignal.timeout(20000),
    });
    result = await response.json();
  } catch (error) {
    throw mailError("MAIL_SCRIPT_UNAVAILABLE", `Mail script request failed: ${error.name}`);
  }
  // הסקריפט מחזיר קוד 200 גם בכישלון, ולכן בודקים את ok
  if (result?.ok !== true) throw mailError("MAIL_SCRIPT_REJECTED", "Mail script did not send the email");
}

// אם הוגדר סקריפט משתמשים בו. אחרת שולחים ישירות דרך Gmail
async function sendMail(message) {
  if (process.env.MAIL_URL && process.env.MAIL_KEY) return sendWithScript(message);

  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    throw mailError("EMAIL_NOT_CONFIGURED", "Email is not configured");
  }
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });
  return transporter.sendMail({ from: process.env.EMAIL_USER, ...message });
}

module.exports = { sendMail };
