const { rateLimit } = require("express-rate-limit");
const { getSettings } = require("../utils/settings");

const LOCKED = 423;

// מגביל ניחוש של קוד הכניסה. רק תשובות של "האתר סגור" נספרות
const guessLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== LOCKED,
  message: { message: "יותר מדי ניסיונות. נסה שוב בעוד 15 דקות." },
});

// פתוח גם כשהאתר סגור: הגדרות התצוגה, וממשק הניהול שמוגן בכניסת מנהל משלו
const isAlwaysOpen = (path) => path === "/api/settings" || path.startsWith("/api/admin/");

// כשהמנהל סגר את האתר, כל בקשה אחרת חייבת לכלול את קוד הכניסה
async function requireSiteCode(req, res, next) {
  if (isAlwaysOpen(req.path)) return next();
  try {
    const { siteLocked, siteCode } = await getSettings();
    if (!siteLocked) return next();
    return guessLimiter(req, res, () => {
      if (req.get("X-Site-Code") === siteCode) return next();
      return res.status(LOCKED).json({ message: "האתר סגור. צריך קוד כניסה" });
    });
  } catch (error) {
    console.error("Checking site access failed:", error.code);
    return res.status(500).json({ message: "שגיאת שרת" });
  }
}

module.exports = { requireSiteCode };
