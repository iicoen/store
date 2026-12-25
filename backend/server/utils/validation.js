// בדיקות קלט משותפות. השרת לא סומך על הטופס: אפשר לשלוח אליו בקשה גם בלי האתר.

const MIN_PASSWORD_LENGTH = 6;
const MAX_CART_QUANTITY = 10000;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

// bcrypt זורק שגיאה אם הסיסמה אינה מחרוזת
function isValidNewPassword(value) {
  return typeof value === "string" && value.length >= MIN_PASSWORD_LENGTH;
}

// כמות בעגלה: מספר שלם וחיובי בלבד. מחזיר null אם הערך לא תקין
function parseQuantity(value) {
  if (typeof value !== "number" && !isNonEmptyString(value)) return null;
  const quantity = Number(value);
  return Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_CART_QUANTITY ? quantity : null;
}

module.exports = { MIN_PASSWORD_LENGTH, isNonEmptyString, isValidNewPassword, parseQuantity };
