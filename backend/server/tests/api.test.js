// בדיקות של ה-API מול מסד נתונים. הן מוחקות נתונים!
// לכן הן רצות רק מול מסד ששמו מסתיים ב-_test, ואחרת מדלגות.
const test = require("node:test");
const assert = require("node:assert/strict");

const testDb = process.env.TEST_DB_NAME || "";
const enabled = testDb.endsWith("_test");

test("API", { skip: enabled ? false : "הגדר TEST_DB_NAME למסד ששמו מסתיים ב-_test" }, async (t) => {
  process.env.DB_NAME = testDb;
  process.env.SECRET_KEY = "test-secret";
  process.env.ADMIN_EMAIL = "admin@example.com";
  process.env.AUTH_RATE_LIMIT = "1000";
  process.env.EMAIL_USER = "";
  process.env.EMAIL_PASS = "";
  process.env.MAIL_URL = "";
  process.env.MAIL_KEY = "";

  const db = require("../config/database");
  const app = require("../server");
  const [[{ name }]] = await db.promise().query("SELECT DATABASE() AS name");
  assert.equal(name, testDb);

  for (const table of ["cartitems", "invoiceitems", "invoices", "passwordresets", "users", "customers", "products", "categories", "settings"]) {
    await db.promise().query(`DELETE FROM ${table}`);
  }
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}`;
  t.after(() => {
    server.close();
    server.closeAllConnections();
    db.end();
  });

  const call = async (method, path, { token, body } = {}) => {
    const response = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const register = (email, identity_number) =>
    call("POST", "/register", { body: { first_name: "בדיקה", last_name: "לקוח", identity_number, email, password: "Test1234" } });
  const login = async (identifier) => (await call("POST", "/login", { body: { identifier, password: "Test1234" } })).body.token;
  const stockOf = async (id) => (await call("GET", "/api/products")).body.find((p) => p.product_id === id).quantity_in_stock;

  assert.equal((await register("a@example.com", "111111118")).status, 201);
  assert.equal((await register("b@example.com", "222222226")).status, 201);
  assert.equal((await register("admin@example.com", "333333334")).status, 201);
  const a = await login("a@example.com");
  const b = await login("222222226");

  // המיילים לא נשלחים באמת בבדיקות, אלא נשמרים כאן
  const mails = [];
  require("../utils/mailer").sendMail = async (mail) => mails.push(mail);
  const adminLogin = (deviceToken) =>
    call("POST", "/api/admin/login", { body: { email: "admin@example.com", password: "Test1234", deviceToken } });
  let admin;

  await t.test("כניסת מנהל דורשת קישור מהמייל בדפדפן חדש", async () => {
    const first = await adminLogin();
    assert.equal(first.status, 202);
    assert.equal(first.body.token, undefined);
    assert.equal(mails.length, 1);
    assert.equal(mails[0].to, "admin@example.com");
    assert.equal((await adminLogin("not-a-token")).status, 202);
    assert.equal(mails.length, 1); // לא שולחים שוב באותה דקה

    const code = /admin-verify\/([0-9a-f]{64})/.exec(mails[0].html)[1];
    assert.equal((await call("POST", "/api/admin/verify-link", { body: { code: "wrong" } })).status, 400);
    const verified = await call("POST", "/api/admin/verify-link", { body: { code } });
    assert.equal(verified.status, 200);
    admin = verified.body.token;
    assert.equal((await call("GET", "/api/admin/orders", { token: admin })).status, 200);
    assert.equal((await call("POST", "/api/admin/verify-link", { body: { code } })).status, 400);

    const { deviceToken } = verified.body;
    assert.ok((await adminLogin(deviceToken)).body.token);
    assert.equal((await call("GET", "/api/admin/orders", { token: deviceToken })).status, 403);
    assert.equal(
      (await call("POST", "/api/admin/login", { body: { email: "admin@example.com", password: "wrong", deviceToken } })).status,
      401
    );
    assert.equal(
      (await call("POST", "/api/admin/login", { body: { email: "a@example.com", password: "Test1234", deviceToken } })).status,
      401
    );
  });

  await t.test("בקשות בלי סיסמה לא מפילות את השרת", async () => {
    assert.equal((await call("POST", "/login", { body: { identifier: "a@example.com" } })).status, 400);
    assert.equal((await call("POST", "/login", { body: { identifier: "a@example.com", password: 5 } })).status, 400);
    assert.equal((await call("POST", "/register", { body: { email: "x@example.com" } })).status, 400);
    assert.equal((await call("POST", "/api/reset-password/abc", { body: {} })).status, 400);
    assert.equal((await call("POST", "/api/admin/login", { body: { email: "admin@example.com" } })).status, 400);
    assert.equal((await call("GET", "/api/products")).status, 200);
  });

  await t.test("הרשמה כפולה נדחית", async () => {
    assert.equal((await register("a@example.com", "999999998")).status, 409);
    assert.equal((await register("z@example.com", "111111118")).status, 409);
    assert.equal((await register("z@example.com", "111111111")).status, 400);
    assert.equal((await register("z@example.com", "3")).status, 400);
  });

  let productId;
  await t.test("מנהל: קטגוריה ומוצר עם תמונה וכמות מומלצת", async () => {
    assert.equal((await call("POST", "/api/admin/categories", { token: a, body: { category_name: "ספרים" } })).status, 403);
    assert.equal((await call("POST", "/api/admin/categories", { token: admin, body: { category_name: "ספרים" } })).status, 201);
    assert.equal((await call("POST", "/api/admin/categories", { token: admin, body: { category_name: "ספרים" } })).status, 409);
    const product = { name: "ספר", price: "19.90", quantity: "50", image_url: "https://example.com/a.png", recommended_quantity: 60 };
    assert.equal((await call("POST", "/api/admin/products", { token: admin, body: product })).status, 201);
    assert.equal((await call("POST", "/api/admin/products", { token: admin, body: { ...product, price: "-1" } })).status, 400);
    const saved = (await call("GET", "/api/products")).body[0];
    productId = saved.product_id;
    assert.equal(saved.image_url, product.image_url);
    assert.equal(saved.recommended_quantity, 60);
  });

  await t.test("כמות לא תקינה נדחית", async () => {
    for (const quantity of [-5, 0, 1.5, "abc", undefined]) {
      assert.equal((await call("POST", "/updateCart", { token: a, body: { product_id: productId, quantity } })).status, 400);
      assert.equal((await call("PUT", "/api/updateCartItem", { token: a, body: { product_id: productId, quantity } })).status, 400);
    }
  });

  await t.test("אי אפשר להכניס לסל יותר ממה שיש במלאי", async () => {
    const add = (quantity) => call("POST", "/updateCart", { token: a, body: { product_id: productId, quantity } });
    assert.equal((await add(51)).body.available, 50);
    assert.equal((await add(30)).status, 200);
    assert.equal((await add(21)).status, 409);
    assert.equal((await call("PUT", "/api/updateCartItem", { token: a, body: { product_id: productId, quantity: 51 } })).status, 409);
    assert.equal((await call("POST", "/updateCart", { token: a, body: { product_id: 999999, quantity: 1 } })).status, 404);
    await call("DELETE", "/api/clearCart", { token: a });
  });

  let invoiceId;
  await t.test("הזמנה: סכום, מלאי וריקון הסל", async () => {
    await call("POST", "/updateCart", { token: a, body: { product_id: productId, quantity: 3 } });
    const order = await call("POST", "/api/checkout", { token: a });
    assert.equal(order.body.success, true);
    invoiceId = order.body.invoiceId;
    assert.equal(order.body.emailSent, true);
    const invoiceMail = mails.at(-1);
    assert.equal(invoiceMail.to, "a@example.com");
    assert.equal(invoiceMail.attachments[0].filename, `invoice_${invoiceId}.pdf`);
    assert.equal(invoiceMail.attachments[0].content.subarray(0, 5).toString(), "%PDF-");
    const { invoices } = (await call("GET", "/api/invoices", { token: a })).body;
    assert.equal(invoices[0].total_amount, "59.70");
    assert.equal(await stockOf(productId), 47);
    assert.equal((await call("GET", "/api/cart", { token: a })).body.cartItems.length, 0);
    assert.equal((await call("POST", "/api/checkout", { token: a })).status, 400);
  });

  await t.test("לקוח רואה רק חשבוניות שלו", async () => {
    assert.equal((await call("GET", `/api/invoice/${invoiceId}/items`, { token: a })).status, 200);
    assert.equal((await call("GET", `/api/invoice/${invoiceId}/items`, { token: b })).status, 404);
    assert.equal((await call("GET", "/api/cart", { token: admin })).status, 403);
  });

  await t.test("הזמנות במקביל לא מפריעות זו לזו", async () => {
    // כמות שגדולה מהמלאי נכנסת ישירות למסד, כמו כשהמלאי יורד אחרי שהמוצר כבר בסל
    await db.promise().query(
      "INSERT INTO cartitems (customer_id, product_id, quantity) SELECT customer_id, ?, 9999 FROM customers WHERE email = 'b@example.com'",
      [productId]
    );
    for (let i = 0; i < 10; i++) {
      await call("POST", "/updateCart", { token: a, body: { product_id: productId, quantity: 1 } });
      const [ok, fail] = await Promise.all([
        call("POST", "/api/checkout", { token: a }),
        call("POST", "/api/checkout", { token: b }),
      ]);
      assert.equal(ok.status, 200);
      assert.equal(fail.status, 409);
      const { invoices } = (await call("GET", "/api/invoices", { token: a })).body;
      assert.ok(invoices.some((invoice) => invoice.invoice_id === ok.body.invoiceId));
    }
    assert.equal(await stockOf(productId), 37);
  });

  await t.test("שני לקוחות לא קונים את אותו פריט אחרון", async () => {
    await db.promise().query("UPDATE products SET quantity_in_stock = 1 WHERE product_id = ?", [productId]);
    await call("PUT", "/api/updateCartItem", { token: b, body: { product_id: productId, quantity: 1 } });
    await call("POST", "/updateCart", { token: a, body: { product_id: productId, quantity: 1 } });
    const results = await Promise.all([a, b].map((token) => call("POST", "/api/checkout", { token })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await stockOf(productId), 0);
  });

  await t.test("מנהל: ביטול הזמנה מחזיר מלאי פעם אחת", async () => {
    const url = `/api/admin/orders/${invoiceId}/status`;
    assert.equal((await call("PUT", url, { token: a, body: { status: "Paid" } })).status, 403);
    assert.equal((await call("PUT", url, { token: admin, body: { status: "Paid" } })).status, 200);
    assert.equal((await call("PUT", url, { token: admin, body: { status: "Canceled" } })).status, 200);
    assert.equal((await call("PUT", url, { token: admin, body: { status: "Canceled" } })).status, 200);
    assert.equal((await call("PUT", url, { token: admin, body: { status: "Paid" } })).status, 409);
    assert.equal(await stockOf(productId), 3);
  });

  await t.test("מנהל: דוחות לא סופרים הזמנות שבוטלו", async () => {
    const { summary, topProducts, lowStock } = (await call("GET", "/api/admin/reports", { token: admin })).body;
    assert.equal(summary.orders_count, 11);
    assert.equal(summary.canceled_count, 1);
    assert.equal(Number(topProducts[0].units_sold), 11);
    assert.equal(lowStock.length, 1);
  });

  await t.test("מנהל: מחיקה של מוצר או לקוח שיש להם הזמנות נחסמת בהודעה ברורה", async () => {
    const product = await call("DELETE", `/api/admin/products/${productId}`, { token: admin });
    assert.equal(product.status, 409);
    assert.match(product.body.message, /שכבר נמכר/);
    const customer = (await call("GET", "/api/admin/customers", { token: admin })).body.find((c) => c.email === "a@example.com");
    assert.equal((await call("DELETE", `/api/admin/customers/${customer.customer_id}`, { token: admin })).status, 409);
  });

  await t.test("שינוי תעודת זהות של לקוח מתעדכן גם בטבלת המשתמשים", async () => {
    const [[customer]] = await db.promise().query("SELECT * FROM customers WHERE email = 'b@example.com'");
    const updated = await call("PUT", `/api/admin/customers/${customer.customer_id}`, { token: admin, body: { ...customer, identity_number: "444444442" } });
    assert.equal(updated.status, 200);
    const [[user]] = await db.promise().query("SELECT identity_number FROM users WHERE customer_id = ?", [customer.customer_id]);
    assert.equal(String(user.identity_number), "444444442");
    assert.ok(await login("444444442"));
    await call("PUT", `/api/admin/customers/${customer.customer_id}`, { token: admin, body: customer });
  });

  await t.test("לקוח שהמנהל הוסיף יכול לקבוע סיסמה בקישור האיפוס", async () => {
    const customer = { first_name: "חדש", last_name: "לקוח", email: "new@example.com", identity_number: "" };
    assert.equal((await call("POST", "/api/admin/customers", { token: admin, body: customer })).status, 201);
    await db.promise().query("INSERT INTO passwordresets (email, token) VALUES ('new@example.com', 'tok')");
    assert.equal((await call("POST", "/api/reset-password/tok", { body: { password: "Test1234" } })).status, 200);
    assert.equal((await call("POST", "/api/reset-password/tok", { body: { password: "Test1234" } })).status, 400);
    assert.ok(await login("new@example.com"));
  });

  await t.test("איפוס סיסמה: הקישור מהמייל עובד", async () => {
    assert.equal((await call("POST", "/api/forgot-password", { body: { email: "b@example.com" } })).status, 200);
    const mail = mails.at(-1);
    assert.equal(mail.to, "b@example.com");
    const token = /reset-password\/([0-9a-f]{64})/.exec(mail.html)[1];
    assert.match(mail.text, new RegExp(token));
    assert.equal((await call("POST", `/api/reset-password/${token}`, { body: { password: "New12345" } })).status, 200);
    assert.equal((await call("POST", "/login", { body: { identifier: "b@example.com", password: "New12345" } })).status, 200);
  });

  await t.test("איפוס סיסמה: עד 5 בקשות בשעה, ורק הקישור האחרון תקף", async () => {
    const email = "a@example.com";
    const sentBefore = mails.length;
    const request = async () => assert.equal((await call("POST", "/api/forgot-password", { body: { email } })).status, 200);
    const age = (minutes) =>
      db.promise().query("UPDATE passwordresets SET created_at = created_at - INTERVAL ? MINUTE WHERE email = ?", [minutes, email]);

    await request();
    await request(); // באותה דקה לא נשלח שוב
    assert.equal(mails.length, sentBefore + 1);
    for (let i = 0; i < 5; i++) {
      await age(2);
      await request();
    }
    assert.equal(mails.length, sentBefore + 5);

    const tokens = mails.slice(sentBefore).map((mail) => /reset-password\/([0-9a-f]{64})/.exec(mail.html)[1]);
    const reset = async (token) => (await call("POST", `/api/reset-password/${token}`, { body: { password: "Test1234" } })).status;
    assert.equal(await reset(tokens[3]), 400);
    await age(60); // אחרי שעה הקישור פג, ואפשר לבקש שוב
    assert.equal(await reset(tokens[4]), 400);
    await request();
    assert.equal(mails.length, sentBefore + 6);
    const last = /reset-password\/([0-9a-f]{64})/.exec(mails.at(-1).html)[1];
    assert.equal(await reset(last), 200);
    assert.equal(await reset(last), 400);
  });

  await t.test("שורת אתר הדגמה: מוצגת כברירת מחדל, ורק מנהל משנה אותה", async () => {
    const shown = async () => (await call("GET", "/api/settings")).body.demoBanner;
    const change = async (token, demoBanner) => (await call("PUT", "/api/admin/settings", { token, body: { demoBanner } })).status;

    assert.equal(await shown(), true);
    assert.equal(await change(undefined, false), 403);
    assert.equal(await change(a, false), 403);
    assert.equal(await change(admin, "off"), 400);
    assert.equal(await shown(), true);
    assert.equal(await change(admin, false), 200);
    assert.equal(await shown(), false);
    assert.equal(await change(admin, true), 200);
    assert.equal(await shown(), true);

    // מסד שהוקם לפני שנוספה הטבלה
    await db.promise().query("DROP TABLE settings");
    assert.equal(await shown(), true);
    assert.equal(await change(admin, false), 200);
    assert.equal(await shown(), false);
  });

  await t.test("אתר סגור: רק עם קוד כניסה, וניהול פתוח תמיד", async () => {
    const save = async (token, body) => (await call("PUT", "/api/admin/settings", { token, body })).status;
    const visit = async (path, siteCode) =>
      (await fetch(base + path, { headers: siteCode ? { "X-Site-Code": siteCode } : {} })).status;

    assert.equal(await visit("/api/site-access"), 200);
    assert.equal(await save(admin, { siteLocked: true }), 400); // בלי קוד אי אפשר לסגור
    assert.equal(await save(admin, { siteLocked: true, siteCode: "קוד-בעברית" }), 400);
    assert.equal(await save(a, { siteLocked: true, siteCode: "guest-2026" }), 403);
    assert.equal(await save(admin, { siteLocked: true, siteCode: "guest-2026" }), 200);

    assert.equal(await visit("/api/products"), 423);
    assert.equal(await visit("/api/products", "wrong-code"), 423);
    assert.equal(await visit("/api/products", "guest-2026"), 200);
    assert.equal((await register("c@example.com", "123456782")).status, 423);
    assert.equal((await call("POST", "/login", { body: { identifier: "a@example.com", password: "Test1234" } })).status, 423);

    // הקוד הפשוט לא נותן גישה לניהול, והמנהל לא צריך אותו
    assert.equal(await visit("/api/admin/settings", "guest-2026"), 403);
    assert.equal((await call("GET", "/api/admin/settings", { token: admin })).body.siteCode, "guest-2026");
    assert.deepEqual((await call("GET", "/api/settings")).body, { demoBanner: false });

    assert.equal(await save(admin, { siteLocked: false }), 200);
    assert.equal(await visit("/api/products"), 200);
    assert.equal((await call("GET", "/api/admin/settings", { token: admin })).body.siteCode, "guest-2026");
  });

  await t.test("תוקף כרטיס", async () => {
    const pay = (expiryDate) =>
      call("POST", "/api/validatePayment", { token: a, body: { creditCardNumber: "1234123412341234", cardOwnerId: "111111118", expiryDate } });
    assert.equal((await pay("12/99")).status, 200);
    for (const bad of ["00/99", "13/99", "01/20", "", undefined]) assert.equal((await pay(bad)).status, 400);
  });
});
