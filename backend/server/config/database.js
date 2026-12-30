const mysql = require("mysql2");
const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '../process.env') });

// MySQL 8 מצפין את סיסמת המסד במפתח שהשרת שלו שולח. מאשרים לקבל את המפתח
// רק כשהמסד באותו מחשב, כי ברשת מישהו באמצע יכול להחליף אותו.
// DB_PRIVATE_NETWORK=true מיועד לענן שבו השרת והמסד מחוברים ברשת פרטית מוצפנת.
const isLocalDatabase = ["localhost", "127.0.0.1", "::1"].includes(process.env.DB_HOST || "localhost");
const isPrivateNetwork = process.env.DB_PRIVATE_NETWORK === "true";

// מסד שמגיעים אליו דרך האינטרנט: חיבור מוצפן עם בדיקת תעודה.
// DB_SSL=true משתמש ברשימת הגופים המוכרים, ו-DB_SSL_CA מוסיף תעודה של ספק המסד.
const sslCa = process.env.DB_SSL_CA?.replace(/\\n/g, "\n");
let ssl;
if (sslCa) ssl = { minVersion: "TLSv1.2", ca: sslCa };
else if (process.env.DB_SSL === "true") ssl = { minVersion: "TLSv1.2", verifyIdentity: true };

// Pool: מאגר חיבורים. כל בקשה מקבלת חיבור פנוי, ולכן לקוחות לא מפריעים זה לזה.
// כשחיבור נופל, ה-Pool פותח חדש במקומו.
const connectionLimit = Number(process.env.DB_CONNECTION_LIMIT) || 10; // מספר החיבורים המקסימלי

const db = mysql.createPool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT) || 3306,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ...(ssl ? { ssl } : {}),
  allowPublicKeyRetrieval: isLocalDatabase || isPrivateNetwork,
  waitForConnections: true,
  connectionLimit,
  // מסד בענן מנתק חיבור שלא היה בשימוש כמה דקות. השרת סוגר אותו קודם, אחרי 4 דקות,
  // כדי שהבקשה הבאה לא תקבל חיבור מת. הסגירה פועלת רק כש-maxIdle קטן מ-connectionLimit
  maxIdle: connectionLimit - 1,
  idleTimeout: 4 * 60 * 1000,
  connectTimeout: 30 * 1000, // מסד חינמי שנרדם צריך זמן להתעורר
  queueLimit: 0, // כמה בקשות יכולות להמתין לחיבור (0 = ללא מגבלה)
});

// כמה שאילתות שחייבות להצליח יחד: או שכולן נשמרות, או שאף אחת לא.
// הטרנזקציה תופסת חיבור אחד משלה עד הסוף.
async function withTransaction(work) {
  const connection = await db.promise().getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try { await connection.rollback(); } catch (_) {}
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = db;
module.exports.withTransaction = withTransaction;
