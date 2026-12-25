const { domainToUnicode } = require("url");

const INVISIBLE_FORMAT_CHARS =
  /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u0000-\u001F\u007F-\u009F\u00A0]/g;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function hasInvalidPunycodeLabel(domain) {
  return domain.split(".").some((label) => {
    if (!label.startsWith("xn--")) return false;
    const unicodeLabel = domainToUnicode(label);
    return !unicodeLabel || unicodeLabel.startsWith("xn--");
  });
}

function sanitizeEmailInput(rawEmail) {
  if (typeof rawEmail !== "string") {
    return { valid: false, email: "", reason: "INVALID_TYPE" };
  }

  const cleaned = rawEmail
    .normalize("NFKC")
    .replace(INVISIBLE_FORMAT_CHARS, "")
    .trim()
    .toLowerCase();

  if (!EMAIL_REGEX.test(cleaned)) {
    return { valid: false, email: cleaned, reason: "INVALID_FORMAT" };
  }

  const domain = cleaned.slice(cleaned.lastIndexOf("@") + 1);
  if (hasInvalidPunycodeLabel(domain)) {
    return { valid: false, email: cleaned, reason: "INVALID_DOMAIN" };
  }

  return { valid: true, email: cleaned, reason: null };
}

function normalizeEmail(value) {
  return sanitizeEmailInput(value).email;
}

module.exports = { normalizeEmail, sanitizeEmailInput };
