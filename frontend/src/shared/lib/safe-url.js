const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const TELEGRAM_URL_RE = /^(?:tg:\/\/|https:\/\/t\.me\/)/i;

/**
 * Returns true only for well-formed https:// URLs without control characters.
 */
export function isSafeHttpsUrl(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function sanitizeHttpsUrl(value) {
  return isSafeHttpsUrl(value) ? value.trim() : undefined;
}

/**
 * Returns true only for safe Telegram deep links (`tg://...`) or `https://t.me/...`.
 */
export function isSafeTelegramUrl(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return false;
  if (!TELEGRAM_URL_RE.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "tg:") return true;
    return parsed.protocol === "https:" && parsed.hostname.toLowerCase() === "t.me";
  } catch {
    return false;
  }
}
