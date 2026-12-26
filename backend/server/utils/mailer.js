const nodemailer = require("nodemailer");

async function sendMail(message) {
  if (!process.env.EMAIL_USER || !process.env.EMAIL_PASS) {
    const error = new Error("Email is not configured");
    error.code = "EMAIL_NOT_CONFIGURED";
    throw error;
  }
  const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  });
  return transporter.sendMail({ from: process.env.EMAIL_USER, ...message });
}

module.exports = { sendMail };
