/**
 * Removes credentials and tokens from data before it is logged.
 *
 * Error logs hold request and response bodies (errorLogger.logApiError), and
 * those bodies can contain a login password, a new password, an auth or
 * refresh token, or an API key. Every such field is replaced with
 * "[REDACTED]" before the data reaches the console, logcat or an error
 * reporting service.
 *
 * Accepts plain objects, arrays, JSON strings (axios keeps a sent body as a
 * JSON string in error.config.data) and FormData. Returns a redacted copy and
 * never changes the input.
 */

export const REDACTED = '[REDACTED]';

// Field names that hold secrets, matched case-insensitively anywhere in the
// key: "password", "new_password", "confirmPassword", "access_token",
// "refreshToken", "id_token", "Authorization", "api_key", "client_secret", ...
const SENSITIVE_KEY = /pass(word)?|pwd|secret|token|authori[sz]ation|api[_-]?key|credential|otp|cvc|cvv|card[_-]?number/i;

const MAX_DEPTH = 8;

const isFormData = (value) =>
  typeof FormData !== 'undefined' && value instanceof FormData;

function redactValue(value, depth) {
  if (value === null || value === undefined) return value;
  if (depth > MAX_DEPTH) return '[Truncated]';

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        return JSON.stringify(redactValue(JSON.parse(trimmed), depth + 1));
      } catch {
        // Not JSON: fall through to the inline patterns below.
      }
    }
    return value
      .replace(/Bearer\s+[A-Za-z0-9\-_.~+/=]+/g, `Bearer ${REDACTED}`)
      .replace(
        /("?(?:password|new_password|current_password|token|access_token|refresh_token|api_key)"?\s*[:=]\s*)("[^"]*"|[^\s,&}]+)/gi,
        `$1${REDACTED}`
      );
  }

  // Multipart bodies (photos, try-on uploads) are never logged field by field.
  if (isFormData(value)) return '[FormData]';

  if (Array.isArray(value)) return value.map((item) => redactValue(item, depth + 1));

  if (typeof value === 'object') {
    const out = {};
    for (const [key, item] of Object.entries(value)) {
      out[key] = SENSITIVE_KEY.test(key) ? REDACTED : redactValue(item, depth + 1);
    }
    return out;
  }

  return value;
}

export function redactSensitive(value) {
  return redactValue(value, 0);
}

export default redactSensitive;
