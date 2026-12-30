const crypto = require("crypto");
const mailer = require("./mailer");

// קישורי כניסה למנהל. הם נשמרים בזיכרון השרת, ולכן הפעלה מחדש מבטלת קישורים פתוחים
const LINK_LIFETIME = 15 * 60 * 1000; // 15 דקות
const RESEND_DELAY = 60 * 1000; // לא שולחים שוב באותה דקה

const links = new Map(); // קוד הקישור -> פרטי המנהל וזמן השליחה

function removeExpired() {
  for (const [code, link] of links) {
    if (Date.now() - link.sentAt > LINK_LIFETIME) links.delete(code);
  }
}

async function sendAdminLink(admin) {
  removeExpired();
  if ([...links.values()].some((link) => Date.now() - link.sentAt < RESEND_DELAY)) return;

  const code = crypto.randomBytes(32).toString("hex");
  links.set(code, { admin, sentAt: Date.now() });
  const url = `${process.env.FRONTEND_URL || "http://localhost:3000"}/admin-verify/${code}`;

  try {
    await mailer.sendMail({
      to: admin.email,
      subject: "אישור כניסת מנהל",
      text: `לאישור כניסת מנהל פתח את הקישור: ${url}\nהקישור תקף ל-15 דקות ולשימוש אחד. אם לא ביקשת להיכנס, אל תפתח אותו ואפס את הסיסמה שלך.`,
      html: `<div dir="rtl" style="font-family: Arial, sans-serif; text-align: right;">
        <h2>אישור כניסת מנהל</h2>
        <p>התקבלה בקשה להיכנס לממשק הניהול של החנות.</p>
        <p><a href="${url}" style="display: inline-block; background-color: #007BFF; color: #fff; text-decoration: none; padding: 10px 20px; border-radius: 5px;">אישור הכניסה</a></p>
        <p>הקישור תקף ל-15 דקות ולשימוש אחד. אם לא ביקשת להיכנס, אל תלחץ עליו ואפס את הסיסמה שלך.</p>
      </div>`,
    });
  } catch (error) {
    links.delete(code);
    throw error;
  }
}

// מחזיר את המנהל אם הקישור תקף, ומוחק אותו כדי שלא יהיה אפשר להשתמש בו שוב
function consumeAdminLink(code) {
  removeExpired();
  const link = links.get(code);
  links.delete(code);
  return link ? link.admin : null;
}

module.exports = { sendAdminLink, consumeAdminLink };
