// בדיקות שלא צריכות מסד נתונים
const test = require("node:test");
const assert = require("node:assert/strict");
const { isValidNewPassword, parseQuantity } = require("../utils/validation");
const { sanitizeEmailInput } = require("../utils/normalizeEmail");
const { isValidIsraeliId } = require("../middlewares/isValidIsraeliId");

test("כמות: רק מספר שלם וחיובי", () => {
  assert.equal(parseQuantity(3), 3);
  assert.equal(parseQuantity("4"), 4);
  for (const bad of [-5, 0, 1.5, "", "abc", null, undefined, NaN, true, [2], 1e9]) {
    assert.equal(parseQuantity(bad), null, String(bad));
  }
});

test("סיסמה: מחרוזת של 6 תווים לפחות", () => {
  assert.equal(isValidNewPassword("123456"), true);
  for (const bad of ["12345", "", undefined, null, 123456, {}]) {
    assert.equal(isValidNewPassword(bad), false);
  }
});

test("מייל: ניקוי תווים נסתרים ואותיות גדולות", () => {
  assert.equal(sanitizeEmailInput("\u200F User@Example.com ").email, "user@example.com");
  assert.equal(sanitizeEmailInput("not-an-email").valid, false);
  assert.equal(sanitizeEmailInput(undefined).valid, false);
});

test("תעודת זהות: ספרת ביקורת", () => {
  assert.equal(isValidIsraeliId("111111118"), true);
  assert.equal(isValidIsraeliId("111111111"), false);
});
