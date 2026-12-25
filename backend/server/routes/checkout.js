const express = require("express");
const router = express.Router();
const fs = require("fs");
const path = require("path");
const nodemailer = require("nodemailer");
const PDFDocument = require("pdfkit");
const moment = require("moment");
const { authenticateToken } = require("../middlewares/auth");
const { isValidIsraeliId } = require("../middlewares/isValidIsraeliId");
const { writeHebrew } = require("../utils/hebrewPdf");
const db = require("../config/database");

function resolveInvoiceFontPath() {
  const candidates = [
    process.env.INVOICE_FONT_PATH,
    path.join(__dirname, "../assets/fonts/Rubik-Regular.ttf"),
    path.join(__dirname, "../fonts/Rubik-Italic-VariableFont_wght.ttf"),
    path.join(process.cwd(), "fonts/Rubik-Italic-VariableFont_wght.ttf"),
    path.join(process.cwd(), "backend/server/fonts/Rubik-Italic-VariableFont_wght.ttf"),
  ].filter(Boolean);
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

async function createInvoicePdf({ invoiceId, items, totalAmount }) {
  const fontPath = resolveInvoiceFontPath();
  if (!fontPath) {
    const error = new Error("Invoice font not found");
    error.code = "INVOICE_FONT_NOT_FOUND";
    throw error;
  }

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument();
    const chunks = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("hebrew", fontPath);
    doc.font("hebrew").fontSize(20);
    writeHebrew(doc, "חשבונית מס", { align: "center" });
    doc.moveDown();
    doc.fontSize(12);
    writeHebrew(doc, `מספר חשבונית: ${invoiceId}`);
    writeHebrew(doc, `תאריך: ${moment().format("DD/MM/YYYY HH:mm")}`);
    doc.moveDown();
    doc.fontSize(14);
    writeHebrew(doc, "מוצרים", { align: "center" });
    doc.moveDown();

    doc.fontSize(12);
    items.forEach((item, index) => {
      const price = Number(item.price);
      const lineTotal = (price * item.quantity).toFixed(2);
      writeHebrew(doc, `${index + 1}. ${item.product_name} - ${item.quantity} יחידות, ${price.toFixed(2)} ש"ח ליחידה, סה"כ ${lineTotal} ש"ח`);
    });

    doc.moveDown();
    doc.fontSize(16);
    writeHebrew(doc, `סך הכל לתשלום: ${Number(totalAmount).toFixed(2)} ש"ח`);
    doc.end();
  });
}

async function sendInvoiceEmail({ invoiceId, items, totalAmount, customerEmail }) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    const error = new Error("Email is not configured");
    error.code = "EMAIL_NOT_CONFIGURED";
    throw error;
  }

  const pdfBuffer = await createInvoicePdf({ invoiceId, items, totalAmount });
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });

  await transporter.sendMail({
    from: process.env.EMAIL_USER,
    to: customerEmail,
    subject: `חשבונית מס #${invoiceId}`,
    html: `<div dir="rtl" style="font-family: Arial, sans-serif; text-align: right;">
      <h1>חשבונית מס</h1>
      <p>שלום,</p>
      <p>מצורפת חשבונית מס עבור הרכישה שלך.</p>
      <p><strong>מספר חשבונית:</strong> ${invoiceId}</p>
      <p>סך הכל לתשלום: <strong>${Number(totalAmount).toFixed(2)} ש"ח</strong></p>
      <p>תודה על הקנייה!</p>
    </div>`,
    attachments: [{ filename: `invoice_${invoiceId}.pdf`, content: pdfBuffer }],
  });
}

// שגיאה שהלקוח צריך לראות (סל ריק, חסר במלאי) ולא תקלה בשרת
class CheckoutError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// שומר את ההזמנה: חשבונית, פריטים, הורדת מלאי וריקון הסל, הכול בטרנזקציה אחת
async function saveOrder(connection, customerId) {
  // FOR UPDATE נועל את השורות, כדי ששני לקוחות לא יקנו את אותו פריט אחרון
  const [items] = await connection.query(
    `SELECT cartitems.product_id, cartitems.quantity, products.product_name, products.price, products.quantity_in_stock
     FROM cartitems
     JOIN products ON products.product_id = cartitems.product_id
     WHERE cartitems.customer_id = ?
     ORDER BY cartitems.product_id
     FOR UPDATE`,
    [customerId]
  );

  if (items.length === 0) {
    throw new CheckoutError(400, "העגלה ריקה");
  }
  // הגנה נוספת, למקרה שכמות לא תקינה כבר שמורה בעגלה
  if (items.some((item) => item.quantity < 1)) {
    throw new CheckoutError(400, "יש בסל כמות לא תקינה. עדכן את הסל ונסה שוב.");
  }
  const outOfStock = items.find((item) => item.quantity > item.quantity_in_stock);
  if (outOfStock) {
    throw new CheckoutError(409, `אין מספיק מלאי עבור ${outOfStock.product_name}`);
  }

  // המחיר נלקח מהמסד ולא מהדפדפן. החישוב באגורות מונע שגיאות עיגול
  const totalAmount = items.reduce((sum, item) => sum + Math.round(Number(item.price) * 100) * item.quantity, 0) / 100;
  const [invoiceResult] = await connection.query(
    "INSERT INTO invoices (customer_id, total_amount, payment_status) VALUES (?, ?, 'Pending')",
    [customerId, totalAmount]
  );
  const invoiceId = invoiceResult.insertId;

  for (const item of items) {
    await connection.query(
      "INSERT INTO invoiceitems (invoice_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)",
      [invoiceId, item.product_id, item.quantity, item.price]
    );
    await connection.query(
      "UPDATE products SET quantity_in_stock = quantity_in_stock - ? WHERE product_id = ?",
      [item.quantity, item.product_id]
    );
  }

  await connection.query("DELETE FROM cartitems WHERE customer_id = ?", [customerId]);
  return { invoiceId, items, totalAmount };
}

// אם שתי הזמנות ננעלו זו על זו, המסד מבטל אחת מהן ואפשר פשוט לנסות שוב
async function saveOrderWithRetry(customerId, attemptsLeft = 3) {
  try {
    return await db.withTransaction((connection) => saveOrder(connection, customerId));
  } catch (error) {
    if (error.code === "ER_LOCK_DEADLOCK" && attemptsLeft > 1) {
      return saveOrderWithRetry(customerId, attemptsLeft - 1);
    }
    throw error;
  }
}

router.post("/checkout", authenticateToken, async (req, res) => {
  let order;
  try {
    order = await saveOrderWithRetry(req.user.userId);
  } catch (error) {
    if (error instanceof CheckoutError) {
      return res.status(error.status).json({ success: false, message: error.message });
    }
    console.error("Checkout failed:", error);
    return res.status(500).json({ success: false, message: "ההזמנה נכשלה ולא נשמרה" });
  }

  // המייל נשלח אחרי השמירה, ולכן תקלה במייל לא מבטלת את ההזמנה
  let emailWarning = null;
  try {
    await sendInvoiceEmail({ ...order, customerEmail: req.user.email });
  } catch (emailError) {
    emailWarning = emailError.code || "INVOICE_EMAIL_FAILED";
    console.error("Invoice email failed:", emailWarning, emailError.message);
  }

  const emailSent = emailWarning === null;
  return res.json({
    success: true,
    invoiceId: order.invoiceId,
    emailSent,
    ...(emailWarning ? { warning: emailWarning } : {}),
    message: emailSent
      ? "הזמנה בוצעה בהצלחה!"
      : "ההזמנה נשמרה, אך שליחת חשבונית במייל נכשלה",
  });
});

// בדיקת פורמט בלבד. זה תשלום הדגמה: הכרטיס לא נשמר ולא מחויב
router.post("/validatePayment", authenticateToken, (req, res) => {
  const creditCardNumber = String(req.body.creditCardNumber ?? "");
  const cardOwnerId = String(req.body.cardOwnerId ?? "");
  const expiry = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(String(req.body.expiryDate ?? ""));

  if (!/^[0-9]{9}$/.test(cardOwnerId) || !isValidIsraeliId(cardOwnerId)) {
    return res.status(400).json({ success: false, message: "תעודת הזהות אינה תקינה" });
  }

  const now = new Date();
  const currentMonths = (now.getFullYear() % 100) * 12 + now.getMonth() + 1;
  const isValidExpiry = expiry !== null && Number(expiry[2]) * 12 + Number(expiry[1]) >= currentMonths;
  if (!/^[0-9]{16}$/.test(creditCardNumber) || !isValidExpiry) {
    return res.status(400).json({ success: false, message: "פרטי התשלום אינם תקינים" });
  }
  return res.status(200).json({ success: true, message: "פרטי התשלום תקינים" });
});

module.exports = router;
module.exports.createInvoicePdf = createInvoicePdf;
