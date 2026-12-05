export const MAX_ACTIVITY_SHEETS = 10;
const LINK_URL_MAX_LENGTH = 2048;
const LINK_TITLE_MAX_LENGTH = 120;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const SCHEME_PREFIX_RE = /^[a-z][a-z0-9+.-]*:/i;
const BARE_DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[/?#].*)?$/i;

const YOUTUBE_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "music.youtube.com",
  "youtu.be",
  "www.youtu.be"
]);

const TIKTOK_OEMBED_HOSTS = new Set([
  "tiktok.com",
  "www.tiktok.com",
  "m.tiktok.com"
]);

function isBlockedAttachmentHost(rawHostname) {
  if (typeof rawHostname !== "string") return true;
  const host = rawHostname.trim().toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!host || host.length > 253) return true;
  if (host.includes(":")) return true; // Reject IPv6 literals (::1, fe80::, fc00::, etc.)
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".lan") ||
    host.endsWith(".home") ||
    host.endsWith(".arpa")
  ) {
    return true;
  }
  const labels = host.split(".");
  if (labels.length < 2) return true;
  const tld = labels[labels.length - 1];
  // Require an alphabetic or punycode TLD (blocks all raw IPv4 literals including 127.0.0.1, 169.254.169.254, 10.x, 192.168.x)
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(tld)) return true;
  return labels.some((label) => !label || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label));
}

function parseSafeWebUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > LINK_URL_MAX_LENGTH || CONTROL_CHAR_RE.test(trimmed) || /\s/.test(trimmed)) {
    return null;
  }

  let candidate = trimmed;
  if (!SCHEME_PREFIX_RE.test(trimmed)) {
    if (!BARE_DOMAIN_RE.test(trimmed)) return null;
    candidate = `https://${trimmed}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  if (isBlockedAttachmentHost(parsed.hostname)) return null;
  return parsed;
}

export function normalizeStrictGoogleSheetUrl(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:") return null;
  if (parsed.hostname.toLowerCase() !== "docs.google.com") return null;
  if (!parsed.pathname.startsWith("/spreadsheets/")) return null;
  return parsed.toString();
}

export function normalizeYouTubeUrl(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_HOSTS.has(host)) return null;
  const pathname = parsed.pathname || "/";
  if (host === "youtu.be" || host === "www.youtu.be") {
    if (pathname.length <= 1) return null;
  } else if (pathname === "/" && !parsed.searchParams.get("v")) {
    return null;
  }
  return parsed.toString();
}

export function normalizeTikTokOEmbedUrl(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (!TIKTOK_OEMBED_HOSTS.has(host)) return null;
  if ((parsed.pathname || "/").length <= 1) return null;
  return parsed.toString();
}

export function normalizeAttachmentUrl(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  return parsed ? parsed.toString() : null;
}

// Backward-compatible export used across ActivityModal, ActivitySheetField, DayViewSheetPopover, and tests
export function normalizeGoogleSheetUrl(rawUrl) {
  return normalizeAttachmentUrl(rawUrl);
}

function hostMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

export function detectAttachmentLinkType(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  if (!parsed) return null;
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname || "/";

  if (host === "docs.google.com" && path.startsWith("/spreadsheets/")) return "sheet";
  if (YOUTUBE_HOSTS.has(host)) return "youtube";
  if (hostMatches(host, "facebook.com") || hostMatches(host, "fb.com") || hostMatches(host, "fb.watch") || hostMatches(host, "messenger.com")) {
    return "facebook";
  }
  if (hostMatches(host, "tiktok.com")) return "tiktok";
  if (hostMatches(host, "instagram.com") || hostMatches(host, "instagr.am")) return "instagram";
  if (hostMatches(host, "x.com") || hostMatches(host, "twitter.com")) return "x";
  if (hostMatches(host, "line.me") || hostMatches(host, "lin.ee")) return "line";
  if (
    (host === "docs.google.com" && (path.startsWith("/document/") || path.startsWith("/presentation/") || path.startsWith("/forms/"))) ||
    host === "drive.google.com"
  ) {
    return "google-doc";
  }
  return "web";
}

export function supportsAutoTitleResolve(rawUrl) {
  return Boolean(
    normalizeStrictGoogleSheetUrl(rawUrl) ||
    normalizeYouTubeUrl(rawUrl) ||
    normalizeTikTokOEmbedUrl(rawUrl)
  );
}

export function attachmentLinkServiceLabel(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  if (!parsed) return "ลิ้งค์";
  const type = detectAttachmentLinkType(rawUrl);
  switch (type) {
    case "sheet":
      return "Google Sheet";
    case "youtube":
      return "YouTube";
    case "facebook":
      return "Facebook";
    case "tiktok":
      return "TikTok";
    case "instagram":
      return "Instagram";
    case "x":
      return "X";
    case "line":
      return "LINE";
    case "google-doc": {
      const host = parsed.hostname.toLowerCase();
      if (host === "drive.google.com") return "Google Drive";
      if (parsed.pathname.startsWith("/presentation/")) return "Google Slides";
      if (parsed.pathname.startsWith("/forms/")) return "Google Forms";
      return "Google Docs";
    }
    default: {
      return parsed.hostname.toLowerCase().replace(/^www\./, "") || "ลิ้งค์";
    }
  }
}

export function defaultAttachmentLinkTitle(rawUrl) {
  return attachmentLinkServiceLabel(rawUrl);
}

export function extractSpreadsheetId(rawUrl) {
  const normalized = normalizeStrictGoogleSheetUrl(rawUrl);
  if (!normalized) return null;
  const match = normalized.match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
  return match?.[1] || null;
}

export function normalizeGoogleSheetItem(rawItem) {
  if (!rawItem || typeof rawItem !== "object") return null;
  const url = normalizeAttachmentUrl(rawItem.url);
  if (!url) return null;
  const rawTitle = typeof rawItem.title === "string" ? rawItem.title : "";
  const title = rawTitle.replace(CONTROL_CHAR_RE, "").trim().slice(0, LINK_TITLE_MAX_LENGTH)
    || defaultAttachmentLinkTitle(url);
  return { url, title };
}

export function extractCalendarSheetAttachments(source) {
  const rawAttachments = Array.isArray(source?.attachments) ? source.attachments : [];
  const results = [];
  const seen = new Set();
  for (const attachment of rawAttachments) {
    const url = normalizeAttachmentUrl(attachment?.fileUrl || attachment?.url);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const rawTitle = typeof attachment?.title === "string" ? attachment.title : "";
    const title = rawTitle.replace(CONTROL_CHAR_RE, "").trim().slice(0, LINK_TITLE_MAX_LENGTH)
      || defaultAttachmentLinkTitle(url);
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
