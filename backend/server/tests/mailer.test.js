// שליחה דרך הסקריפט של Google. הסקריפט האמיתי רץ כאן מול שירותי Google מדומים, ושום מייל לא נשלח
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const vm = require("node:vm");
const { sendMail } = require("../utils/mailer");

const KEY = "k".repeat(40);

function loadScript(sent) {
  const context = vm.createContext({
    console: { log() {}, error() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => KEY }) },
    MailApp: { sendEmail: (mail) => sent.push(mail) },
    Utilities: {
      base64Decode: (data) => Buffer.from(data, "base64"),
      newBlob: (bytes, type, name) => ({ bytes, type, name }),
    },
    ContentService: {
      MimeType: { JSON: "json" },
      createTextOutput: (text) => ({ setMimeType: () => text }),
    },
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, "../../mail-script/Code.gs"), "utf8"), context);
  return context.doPost;
}

test("מייל דרך הסקריפט של Google", async (t) => {
  const sent = [];
  const doPost = loadScript(sent);
  let answer = "";
  // Google עונה להפניה לכתובת אחרת, ומשם קוראים את התשובה
  const server = http.createServer((req, res) => {
    if (req.method === "GET") return res.end(answer);
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      answer = doPost({ postData: { contents: body } });
      res.writeHead(302, { Location: "/answer" }).end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const saved = { MAIL_URL: process.env.MAIL_URL, MAIL_KEY: process.env.MAIL_KEY };
  process.env.MAIL_URL = `http://127.0.0.1:${server.address().port}/exec`;
  process.env.MAIL_KEY = KEY;
  t.after(() => {
    server.close();
    server.closeAllConnections();
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  });
  const mail = { to: "a@example.com", subject: "נושא", text: "טקסט", html: "<p>שלום</p>" };

  await sendMail(mail);
  assert.equal(sent[0].to, "a@example.com");
  assert.equal(sent[0].htmlBody, "<p>שלום</p>");
  assert.equal(sent[0].attachments, undefined);

  const pdf = Buffer.from("%PDF-1.3 test");
  await sendMail({ ...mail, attachments: [{ filename: "invoice_7.pdf", content: pdf }] });
  assert.deepEqual(sent[1].attachments[0].bytes, pdf);
  assert.equal(sent[1].attachments[0].name, "invoice_7.pdf");

  const rejected = { code: "MAIL_SCRIPT_REJECTED" };
  await assert.rejects(sendMail({ ...mail, to: "a@example.com,b@example.com" }), rejected);
  await assert.rejects(sendMail({ ...mail, attachments: [{ filename: "virus.exe", content: pdf }] }), rejected);
  process.env.MAIL_KEY = "wrong";
  await assert.rejects(sendMail(mail), rejected);
  assert.equal(sent.length, 2);

  process.env.MAIL_KEY = KEY;
  process.env.MAIL_URL = "http://127.0.0.1:1/exec";
  await assert.rejects(sendMail(mail), { code: "MAIL_SCRIPT_UNAVAILABLE" });
});
