function normalizeEmail(value) {
  return String(value ?? "")
    .normalize("NFKC")
    .replace(/[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF\u00A0]/g, "")
    .trim()
    .toLowerCase();
}

module.exports = { normalizeEmail };
