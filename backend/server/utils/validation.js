// בדיקות קלט משותפות. השרת לא סומך על הטופס: אפשר לשלוח אליו בקשה גם בלי האתר.

const MIN_PASSWORD_LENGTH = 6;

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}

// bcrypt זורק שגיאה אם הסיסמה אינה מחרוזת
function isValidNewPassword(value) {
  return typeof value === "string" && value.length >= MIN_PASSWORD_LENGTH;
}

module.exports = { MIN_PASSWORD_LENGTH, isNonEmptyString, isValidNewPassword };
