// שולח את המיילים של החנות (גרסה 1). רץ בחשבון Google של בעל החנות, עם הרשאת שליחה בלבד.
// הוא לא יכול לקרוא את התיבה. בלי המפתח הנכון הוא לא שולח דבר.

var SENDER = "החנות שלנו";

// להריץ פעם אחת. יוצר מפתח ומציג אותו ביומן, כדי להעתיק להגדרות השרת.
function setup() {
  var p = PropertiesService.getScriptProperties();
  if (!p.getProperty("MAIL_KEY")) p.setProperty("MAIL_KEY", (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ""));
  console.log("MAIL_KEY: " + p.getProperty("MAIL_KEY"));
  console.log("נשארו היום: " + MailApp.getRemainingDailyQuota() + " מיילים");
}

function doPost(e) {
  var out = { ok: false };
  try {
    var key = PropertiesService.getScriptProperties().getProperty("MAIL_KEY"), d = JSON.parse(e.postData.contents);
    // נמען אחד בלבד, כדי שמפתח שנחשף לא ישמש לדיוור
    var one = typeof d.to === "string" && /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(d.to);
    if (key && d.key === key && one && String(d.subject).length < 200 && String(d.text).length < 3000) {
      var m = { to: d.to, subject: String(d.subject), body: String(d.text), name: SENDER };
      if (typeof d.html === "string" && d.html.length < 20000) m.htmlBody = d.html;
      if (d.pdf) {
        // קובץ מצורף: רק חשבונית PDF, עד כ-1MB
        if (!/^invoice_\d+\.pdf$/.test(d.pdf.name) || String(d.pdf.data).length > 1400000) throw new Error("bad file");
        m.attachments = [Utilities.newBlob(Utilities.base64Decode(d.pdf.data), "application/pdf", d.pdf.name)];
      }
      MailApp.sendEmail(m);
      out.ok = true;
    }
  } catch (err) {
    console.error(err.message);
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}
