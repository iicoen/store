const enabled = process.env.AUTH_DEBUG === "true";

function maskIdentity(value) {
  const text = String(value ?? "");
  if (!text) return "(empty)";
  if (text.length <= 4) return "*".repeat(text.length);
  return `${"*".repeat(text.length - 4)}${text.slice(-4)}`;
}

function maskEmail(value) {
  const text = String(value ?? "");
  const [name, domain] = text.split("@");
  if (!name || !domain) return "(invalid email)";
  return `${name.slice(0, 1)}***@${domain}`;
}

function authDebug(event, details = {}) {
  if (!enabled) return;
  console.log(`[auth:${event}]`, details);
}

module.exports = { authDebug, maskEmail, maskIdentity };
