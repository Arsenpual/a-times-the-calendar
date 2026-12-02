export const MAX_ACTIVITY_SHEETS = 10;
const SHEET_URL_MAX_LENGTH = 2048;
const SHEET_TITLE_MAX_LENGTH = 120;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

export function normalizeGoogleSheetUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > SHEET_URL_MAX_LENGTH || CONTROL_CHAR_RE.test(trimmed)) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : /^docs\.google\.com\/spreadsheets\//i.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;

  let parsed;
  try {
    parsed = new URL(withProtocol);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:") return null;
  if (parsed.hostname.toLowerCase() !== "docs.google.com") return null;
  if (!parsed.pathname.startsWith("/spreadsheets/")) return null;
  return parsed.toString();
}

export function extractSpreadsheetId(rawUrl) {
  const normalized = normalizeGoogleSheetUrl(rawUrl);
  if (!normalized) return null;
  const match = normalized.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
  return match?.[1] || null;
}

export function normalizeGoogleSheetItem(rawItem) {
  if (!rawItem || typeof rawItem !== "object") return null;
  const url = normalizeGoogleSheetUrl(rawItem.url);
  if (!url) return null;
  const rawTitle = typeof rawItem.title === "string" ? rawItem.title : "";
  const title = rawTitle.replace(CONTROL_CHAR_RE, "").trim().slice(0, SHEET_TITLE_MAX_LENGTH) || "Google Sheet";
  return { url, title };
}

export function extractCalendarSheetAttachments(source) {
  const rawAttachments = Array.isArray(source?.attachments) ? source.attachments : [];
  const results = [];
  const seen = new Set();
  for (const attachment of rawAttachments) {
    const url = normalizeGoogleSheetUrl(attachment?.fileUrl || attachment?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const rawTitle = typeof attachment?.title === "string" ? attachment.title : "";
    const title = rawTitle.replace(CONTROL_CHAR_RE, "").trim().slice(0, SHEET_TITLE_MAX_LENGTH) || "Google Sheet";
    results.push({ url, title, readOnly: true });
  }
  return results;
}

export function mergeActivitySheets(savedSheets = [], source = null) {
  const merged = [];
  const seen = new Set();

  for (const raw of Array.isArray(savedSheets) ? savedSheets : []) {
    const normalized = normalizeGoogleSheetItem(raw);
    if (!normalized || seen.has(normalized.url)) continue;
    seen.add(normalized.url);
    merged.push({ ...normalized, readOnly: false });
  }

  for (const calSheet of extractCalendarSheetAttachments(source)) {
    if (seen.has(calSheet.url)) continue;
    seen.add(calSheet.url);
    merged.push(calSheet);
  }

  return merged;
}
