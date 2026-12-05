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
  if (host.includes(":")) return true;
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

function normalizeStrictGoogleSheetUrl(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:") return null;
  if (parsed.hostname.toLowerCase() !== "docs.google.com") return null;
  if (!parsed.pathname.startsWith("/spreadsheets/")) return null;
  return parsed.toString();
}

function normalizeYouTubeUrl(rawUrl) {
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

function normalizeTikTokOEmbedUrl(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  if (!parsed || parsed.protocol !== "https:") return null;
  const host = parsed.hostname.toLowerCase();
  if (!TIKTOK_OEMBED_HOSTS.has(host)) return null;
  if ((parsed.pathname || "/").length <= 1) return null;
  return parsed.toString();
}

function normalizeAttachmentUrl(rawUrl) {
  const parsed = parseSafeWebUrl(rawUrl);
  return parsed ? parsed.toString() : null;
}

function hostMatches(host, domain) {
  return host === domain || host.endsWith(`.${domain}`);
}

function defaultAttachmentTitleForUrl(url) {
  const parsed = parseSafeWebUrl(url);
  if (!parsed) return "ลิ้งค์";
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname || "/";
  if (host === "docs.google.com" && path.startsWith("/spreadsheets/")) return "Google Sheet";
  if (YOUTUBE_HOSTS.has(host)) return "YouTube";
  if (hostMatches(host, "facebook.com") || hostMatches(host, "fb.com") || hostMatches(host, "fb.watch") || hostMatches(host, "messenger.com")) {
    return "Facebook";
  }
  if (hostMatches(host, "tiktok.com")) return "TikTok";
  if (hostMatches(host, "instagram.com") || hostMatches(host, "instagr.am")) return "Instagram";
  if (hostMatches(host, "x.com") || hostMatches(host, "twitter.com")) return "X";
  if (hostMatches(host, "line.me") || hostMatches(host, "lin.ee")) return "LINE";
  if (host === "drive.google.com") return "Google Drive";
  if (host === "docs.google.com" && path.startsWith("/document/")) return "Google Docs";
  if (host === "docs.google.com" && path.startsWith("/presentation/")) return "Google Slides";
  if (host === "docs.google.com" && path.startsWith("/forms/")) return "Google Forms";
  return host.replace(/^www\./, "") || "ลิ้งค์";
}

module.exports = {
  LINK_URL_MAX_LENGTH,
  LINK_TITLE_MAX_LENGTH,
  CONTROL_CHAR_RE,
  YOUTUBE_HOSTS,
  TIKTOK_OEMBED_HOSTS,
  isBlockedAttachmentHost,
  parseSafeWebUrl,
  normalizeStrictGoogleSheetUrl,
  normalizeYouTubeUrl,
  normalizeTikTokOEmbedUrl,
  normalizeAttachmentUrl,
  defaultAttachmentTitleForUrl
};
