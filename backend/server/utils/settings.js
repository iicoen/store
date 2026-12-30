const db = require("../config/database");

const DEMO_BANNER = "demo_banner";

// השורה "אתר הדגמה" מופיעה תמיד, אלא אם המנהל כיבה אותה
async function isDemoBannerOn() {
  try {
    const [rows] = await db.promise().query("SELECT setting_value FROM settings WHERE setting_name = ?", [DEMO_BANNER]);
    return rows[0]?.setting_value !== "off";
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE") return true; // מסד ישן, לפני שנוספה הטבלה
    throw error;
  }
}

async function setDemoBanner(isOn) {
  // במסד שהוקם לפני שנוספה הטבלה היא נוצרת כאן, בלי לגעת בנתונים אחרים
  await db.promise().query(
    `CREATE TABLE IF NOT EXISTS settings (
      setting_name varchar(50) NOT NULL,
      setting_value varchar(255) NOT NULL,
      PRIMARY KEY (setting_name)
    )`
  );
  await db.promise().query("REPLACE INTO settings (setting_name, setting_value) VALUES (?, ?)", [DEMO_BANNER, isOn ? "on" : "off"]);
}

module.exports = { isDemoBannerOn, setDemoBanner };
