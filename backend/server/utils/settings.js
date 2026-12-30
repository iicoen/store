const db = require("../config/database");

// הגדרות האתר נשמרות בטבלת settings. הגדרה שלא נשמרה מקבלת ערך ברירת מחדל:
// השורה "אתר הדגמה" מוצגת, והאתר פתוח בלי קוד
async function getSettings() {
  let rows = [];
  try {
    [rows] = await db.promise().query("SELECT setting_name, setting_value FROM settings");
  } catch (error) {
    if (error.code !== "ER_NO_SUCH_TABLE") throw error; // מסד ישן, לפני שנוספה הטבלה
  }
  const saved = Object.fromEntries(rows.map((row) => [row.setting_name, row.setting_value]));
  return {
    demoBanner: saved.demo_banner !== "off",
    siteLocked: saved.site_locked === "on",
    siteCode: saved.site_code || "",
  };
}

async function saveSettings({ demoBanner, siteLocked, siteCode }) {
  // במסד שהוקם לפני שנוספה הטבלה היא נוצרת כאן, בלי לגעת בנתונים אחרים
  await db.promise().query(
    `CREATE TABLE IF NOT EXISTS settings (
      setting_name varchar(50) NOT NULL,
      setting_value varchar(255) NOT NULL,
      PRIMARY KEY (setting_name)
    )`
  );
  await db.promise().query("REPLACE INTO settings (setting_name, setting_value) VALUES ?", [
    [
      ["demo_banner", demoBanner ? "on" : "off"],
      ["site_locked", siteLocked ? "on" : "off"],
      ["site_code", siteCode],
    ],
  ]);
}

module.exports = { getSettings, saveSettings };
