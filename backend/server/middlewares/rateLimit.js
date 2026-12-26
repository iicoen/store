const { rateLimit } = require("express-rate-limit");

// מגביל ניחוש סיסמאות והצפה: עד 20 בקשות מאותה כתובת בכל 15 דקות.
// כניסה מוצלחת לא נספרת.
function createAuthLimiter() {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: Number(process.env.AUTH_RATE_LIMIT) || 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    message: { message: "יותר מדי ניסיונות. נסה שוב בעוד 15 דקות.", error: "Too many attempts" },
  });
}

module.exports = { createAuthLimiter };
