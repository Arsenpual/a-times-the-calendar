const express = require("express");
const {
  categoriesCol: defaultCategoriesCol,
  activityCategoriesCol: defaultActivityCategoriesCol,
  activityTagsCol: defaultActivityTagsCol,
  activitySheetsCol: defaultActivitySheetsCol,
  activityBuffersCol: defaultActivityBuffersCol,
  lockedActivitiesCol: defaultLockedActivitiesCol
} = require("../../shared/db/firestore-db.js");
const {
  getFreshAccessToken: defaultGetFreshAccessToken
} = require("../calendar/calendar-oauth.js");
const { isValidFirestoreDocId, normalizeActivityId, isActivityLocked, isPlainObject } = require("../../shared/security/validation.js");

function normalizeId(activityId) {
  return normalizeActivityId(activityId);
}

// Tag เดียวต้องไม่ว่างเปล่าและไม่ยาวเกินไป (กันพิมพ์มั่ว/วางข้อความยาวทั้งก้อน
// มาเป็น "1 tag" โดยไม่ตั้งใจ) — trim ให้แล้วก่อนเช็คความยาว ค่าจำกัดกว้าง
// พอสำหรับ free-text tag ทั่วไปแต่ไม่กว้างจนกลายเป็นช่องโน้ตที่สอง
const TAG_MAX_LENGTH = 40;
const TAGS_MAX_COUNT = 20;
const SHEETS_MAX_COUNT = 10;
const BUFFER_MAX_MINUTES = 999 * 1440 + 23 * 60 + 59;
const SHEET_URL_MAX_LENGTH = 2048;
const SHEET_TITLE_MAX_LENGTH = 120;
const SHEET_TITLE_FETCH_TIMEOUT_MS = 4000;
const SHEET_TITLE_MAX_BYTES = 65536;
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const SCHEME_PREFIX_RE = /^[a-z][a-z0-9+.-]*:/i;
const BARE_DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?:[/?#].*)?$/i;
const GENERIC_SHEET_TITLES = new Set([
  "google sheets",
  "google ชีต",
  "google sheets: sign-in",
  "google drive",
  "sign in - google accounts",
  "ลงชื่อเข้าใช้ - บัญชี google",
  "youtube",
  "tiktok"
]);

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

function decodeHtmlEntities(text) {
  return String(text || "")
    .replace(/&#(\d+);/g, (_m, code) => {
      const num = Number(code);
      return Number.isFinite(num) && num >= 32 && num <= 0x10ffff ? String.fromCodePoint(num) : "";
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const num = parseInt(hex, 16);
      return Number.isFinite(num) && num >= 32 && num <= 0x10ffff ? String.fromCodePoint(num) : "";
    })
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function cleanResolvedSheetTitle(rawTitle) {
  if (typeof rawTitle !== "string") return null;
  const decoded = decodeHtmlEntities(rawTitle)
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\s*[-–—|]\s*(Google Sheets|Google ชีต|YouTube)\s*$/i, "")
    .trim();
  if (!decoded || CONTROL_CHAR_RE.test(decoded)) return null;
  if (GENERIC_SHEET_TITLES.has(decoded.toLowerCase())) return null;
  return decoded.slice(0, SHEET_TITLE_MAX_LENGTH);
}

function extractSpreadsheetId(url) {
  const match = String(url || "").match(/\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
  return match?.[1] || null;
}

function extractGoogleSheetTitleFromHtml(html) {
  if (typeof html !== "string" || !html) return null;
  const ogMatch = html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i);
  if (ogMatch?.[1]) {
    const cleaned = cleanResolvedSheetTitle(ogMatch[1]);
    if (cleaned) return cleaned;
  }
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    const cleaned = cleanResolvedSheetTitle(titleMatch[1]);
    if (cleaned) return cleaned;
  }
  return null;
}

async function fetchSheetHtmlWithSafeRedirects(startUrl, allowedValidator = normalizeStrictGoogleSheetUrl, maxHops = 3) {
  let currentUrl = allowedValidator(startUrl);
  if (!currentUrl) return null;
  for (let hop = 0; hop <= maxHops; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SHEET_TITLE_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; TimesCalendar/1.0)",
          "Accept": "text/html,application/xhtml+xml",
          "Accept-Language": "th,en;q=0.9"
        }
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return null;
        let nextUrl;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return null;
        }
        const safeNext = allowedValidator(nextUrl);
        if (!safeNext) return null;
        currentUrl = safeNext;
        continue;
      }

      if (!response.ok) return null;
      const reader = response.body?.getReader?.();
      if (!reader) {
        const text = await response.text();
        return text.slice(0, SHEET_TITLE_MAX_BYTES);
      }
      const chunks = [];
      let total = 0;
      while (total < SHEET_TITLE_MAX_BYTES) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value));
        total += value.byteLength;
      }
      reader.cancel().catch(() => {});
      return Buffer.concat(chunks).toString("utf8").slice(0, SHEET_TITLE_MAX_BYTES);
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

async function fetchDriveSpreadsheetName(spreadsheetId, accessToken) {
  if (!spreadsheetId || !accessToken) return { title: null, permissionError: false };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHEET_TITLE_FETCH_TIMEOUT_MS);
  try {
    const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=name&supportsAllDrives=true`;
    const response = await fetch(driveUrl, {
      method: "GET",
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json"
      }
    });
    if (response.status === 401 || response.status === 403) {
      return { title: null, permissionError: true };
    }
    if (!response.ok) return { title: null, permissionError: false };
    const data = await response.json();
    const cleaned = cleanResolvedSheetTitle(data?.name);
    return { title: cleaned || null, permissionError: false };
  } catch {
    return { title: null, permissionError: false };
  } finally {
    clearTimeout(timer);
  }
}

async function resolveYouTubeTitle(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHEET_TITLE_FETCH_TIMEOUT_MS);
  try {
    const oembedUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(url)}&format=json`;
    const response = await fetch(oembedUrl, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (response.ok) {
      const data = await response.json();
      const cleaned = cleanResolvedSheetTitle(data?.title);
      if (cleaned) return { title: cleaned, needsDrivePermission: false };
    }
  } catch {
    // Fallback to safe HTML metadata below
  } finally {
    clearTimeout(timer);
  }

  const html = await fetchSheetHtmlWithSafeRedirects(url, normalizeYouTubeUrl);
  const htmlTitle = extractGoogleSheetTitleFromHtml(html);
  return { title: htmlTitle || null, needsDrivePermission: false };
}

async function resolveTikTokTitle(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SHEET_TITLE_FETCH_TIMEOUT_MS);
  try {
    const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`;
    const response = await fetch(oembedUrl, {
      method: "GET",
      signal: controller.signal,
      headers: { Accept: "application/json" }
    });
    if (response.ok) {
      const data = await response.json();
      const cleaned = cleanResolvedSheetTitle(data?.title);
      if (cleaned) return { title: cleaned, needsDrivePermission: false };
    }
  } catch {
    // Ignore transient network errors and let the user type their own title
  } finally {
    clearTimeout(timer);
  }
  return { title: null, needsDrivePermission: false };
}

async function defaultResolveGoogleSheetTitle(url, { userId, getFreshAccessToken = defaultGetFreshAccessToken } = {}) {
  if (normalizeYouTubeUrl(url)) {
    return resolveYouTubeTitle(url);
  }
  if (normalizeTikTokOEmbedUrl(url)) {
    return resolveTikTokTitle(url);
  }
  if (!normalizeStrictGoogleSheetUrl(url)) {
    // Do not perform outbound server fetches to arbitrary domains (SSRF defense)
    return { title: null, needsDrivePermission: false };
  }

  const spreadsheetId = extractSpreadsheetId(url);
  let needsDrivePermission = false;

  if (spreadsheetId && userId && typeof getFreshAccessToken === "function") {
    try {
      const accessToken = await getFreshAccessToken(userId);
      const driveResult = await fetchDriveSpreadsheetName(spreadsheetId, accessToken);
      if (driveResult.title) {
        return { title: driveResult.title, needsDrivePermission: false };
      }
      if (driveResult.permissionError) {
        needsDrivePermission = true;
      }
    } catch {
      needsDrivePermission = true;
    }
  } else if (spreadsheetId) {
    needsDrivePermission = true;
  }

  const html = await fetchSheetHtmlWithSafeRedirects(url, normalizeStrictGoogleSheetUrl);
  const directTitle = extractGoogleSheetTitleFromHtml(html);
  if (directTitle) return { title: directTitle, needsDrivePermission: false };

  if (spreadsheetId) {
    const htmlViewUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/htmlview`;
    if (htmlViewUrl !== url) {
      const htmlView = await fetchSheetHtmlWithSafeRedirects(htmlViewUrl, normalizeStrictGoogleSheetUrl);
      const htmlViewTitle = extractGoogleSheetTitleFromHtml(htmlView);
      if (htmlViewTitle) return { title: htmlViewTitle, needsDrivePermission: false };
    }
  }

  return { title: null, needsDrivePermission };
}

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
  if (!trimmed || trimmed.length > SHEET_URL_MAX_LENGTH || CONTROL_CHAR_RE.test(trimmed) || /\s/.test(trimmed)) {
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

function normalizeGoogleSheetUrl(rawUrl) {
  return normalizeAttachmentUrl(rawUrl);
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

function sanitizeSheets(rawSheets) {
  if (!Array.isArray(rawSheets)) return null;
  const cleaned = [];
  const seen = new Set();
  for (const item of rawSheets) {
    if (!isPlainObject(item)) return null;
    const url = normalizeAttachmentUrl(item.url);
    if (!url) return null;
    const rawTitle = item.title === undefined || item.title === null ? "" : item.title;
    if (typeof rawTitle !== "string" || CONTROL_CHAR_RE.test(rawTitle)) return null;
    const defaultTitle = defaultAttachmentTitleForUrl(url);
    const title = rawTitle.trim().slice(0, SHEET_TITLE_MAX_LENGTH) || defaultTitle;
    if (seen.has(url)) continue;
    seen.add(url);
    cleaned.push({ url, title });
  }
  if (cleaned.length > SHEETS_MAX_COUNT) return null;
  return cleaned;
}

function sanitizeTags(rawTags) {
  if (!Array.isArray(rawTags)) return null;
  const cleaned = [];
  const seen = new Set();
  for (const t of rawTags) {
    if (typeof t !== "string") return null;
    const trimmed = t.trim();
    if (!trimmed || trimmed.length > TAG_MAX_LENGTH) return null;
    // กันซ้ำแบบไม่สนตัวพิมพ์เล็ก-ใหญ่ ("Work" กับ "work" ถือเป็น tag เดียวกัน)
    // เก็บรูปแบบตัวพิมพ์ที่ผู้ใช้พิมพ์ครั้งแรกไว้ (ไม่บังคับ lowercase ทั้งหมด)
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed);
  }
  if (cleaned.length > TAGS_MAX_COUNT) return null;
  return cleaned;
}

function createActivityCategoriesRouter({
  categoriesCol = defaultCategoriesCol,
  activityCategoriesCol = defaultActivityCategoriesCol,
  activityTagsCol = defaultActivityTagsCol,
  activitySheetsCol = defaultActivitySheetsCol,
  activityBuffersCol = defaultActivityBuffersCol,
  lockedActivitiesCol = defaultLockedActivitiesCol,
  getFreshAccessToken = defaultGetFreshAccessToken,
  resolveGoogleSheetTitle = defaultResolveGoogleSheetTitle
} = {}) {
  const router = express.Router();

  // GET /api/activities/categories — ดึง mapping ทั้งหมด { [activityId]: categoryId }
  router.get("/categories", async (req, res, next) => {
    try {
      const snapshot = await activityCategoriesCol(req.userId).get();
      const mapping = {};
      snapshot.docs.forEach((doc) => {
        mapping[doc.id] = doc.data().categoryId;
      });
      res.json(mapping);
    } catch (err) {
      next(err);
    }
  });

  // GET /api/activities/:activityId/category — ดูว่ากิจกรรมนี้ผูกกับหมวดหมู่ไหน
  router.get("/:activityId/category", async (req, res, next) => {
    try {
      const id = normalizeId(req.params.activityId);
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }
      const doc = await activityCategoriesCol(req.userId).doc(id).get();
      const categoryId = doc.exists ? doc.data().categoryId : null;
      res.json({ activityId: id, categoryId });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/activities/:activityId/category — ผูก/เปลี่ยนหมวดหมู่ของกิจกรรม { categoryId }
  router.put("/:activityId/category", async (req, res, next) => {
    try {
      const { categoryId } = req.body || {};
      const id = normalizeId(req.params.activityId);
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }

      if (categoryId !== null && !isValidFirestoreDocId(categoryId)) {
        return res.status(400).json({ error: "categoryId ต้องเป็น null หรือรหัสหมวดหมู่ที่ถูกต้อง" });
      }

      if (await isActivityLocked(req.userId, id, lockedActivitiesCol)) {
        return res.status(423).json({
          code: "ACTIVITY_LOCKED",
          error: "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนเปลี่ยนหมวดหมู่"
        });
      }

      if (categoryId !== null) {
        const categoryDoc = await categoriesCol(req.userId).doc(categoryId).get();
        if (!categoryDoc.exists) {
          return res.status(400).json({ error: "ไม่พบหมวดหมู่ที่ระบุ" });
        }
        await activityCategoriesCol(req.userId).doc(id).set({ categoryId });
      } else {
        await activityCategoriesCol(req.userId).doc(id).delete();
      }

      res.json({ activityId: id, categoryId });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/activities/tags — ดึง mapping ทั้งหมด { [activityId]: string[] }
  router.get("/tags", async (req, res, next) => {
    try {
      const snapshot = await activityTagsCol(req.userId).get();
      const mapping = {};
      snapshot.docs.forEach((doc) => {
        mapping[doc.id] = doc.data().tags || [];
      });
      res.json(mapping);
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/activities/:activityId/tags — แทนที่ tag ทั้งชุดของกิจกรรมนี้ { tags: string[] }
  router.put("/:activityId/tags", async (req, res, next) => {
    try {
      const id = normalizeId(req.params.activityId);
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }
      if (await isActivityLocked(req.userId, id, lockedActivitiesCol)) {
        return res.status(423).json({
          code: "ACTIVITY_LOCKED",
          error: "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข tag"
        });
      }
      const tags = sanitizeTags(req.body?.tags);

      if (tags === null) {
        return res.status(400).json({
          error: `tags ต้องเป็น array ของ string ไม่ว่างเปล่า แต่ละอันยาวไม่เกิน ${TAG_MAX_LENGTH} ตัวอักษร และมีได้ไม่เกิน ${TAGS_MAX_COUNT} tag`
        });
      }

      if (tags.length === 0) {
        await activityTagsCol(req.userId).doc(id).delete();
      } else {
        await activityTagsCol(req.userId).doc(id).set({ tags });
      }

      res.json({ activityId: id, tags });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/activities/sheets — ดึง mapping ไฟล์แนบ Google Sheet ทั้งหมด { [activityId]: Array<{ url, title }> }
  router.get("/sheets", async (req, res, next) => {
    try {
      const snapshot = await activitySheetsCol(req.userId).get();
      const mapping = {};
      snapshot.docs.forEach((doc) => {
        const sheets = sanitizeSheets(doc.data()?.sheets);
        if (sheets && sheets.length > 0) {
          mapping[doc.id] = sheets;
        }
      });
      res.json(mapping);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/activities/sheets/resolve-title — ดึงชื่อลิ้งค์อัตโนมัติ (เฉพาะโดเมนที่รองรับ: Google Sheet, YouTube, TikTok)
  router.post("/sheets/resolve-title", async (req, res, next) => {
    try {
      const normalizedUrl = normalizeAttachmentUrl(req.body?.url);
      if (!normalizedUrl) {
        return res.status(400).json({ error: "ลิงก์ไม่ถูกต้อง (กรุณาวาง URL เว็บไซต์ที่ขึ้นต้นด้วย https:// หรือ http://)" });
      }
      const result = await resolveGoogleSheetTitle(normalizedUrl, {
        userId: req.userId,
        getFreshAccessToken
      });
      const resolvedTitle = typeof result === "string" ? result : (result?.title || null);
      const needsDrivePermission = typeof result === "object" && result !== null
        ? Boolean(result.needsDrivePermission)
        : false;
      res.json({
        url: normalizedUrl,
        title: resolvedTitle,
        resolved: Boolean(resolvedTitle),
        needsDrivePermission: resolvedTitle ? false : needsDrivePermission
      });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/activities/:activityId/sheets — แทนที่รายการลิ้งค์แนบเฉพาะกิจกรรม/ครั้งนี้ { sheets: Array<{ url, title? }> }
  router.put("/:activityId/sheets", async (req, res, next) => {
    try {
      // Keep the exact instance id (including _YYYYMMDDTHHMMSSZ) so recurring
      // occurrences store links strictly for that single occurrence.
      const id = typeof req.params.activityId === "string" ? req.params.activityId.trim() : "";
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }
      if (await isActivityLocked(req.userId, id, lockedActivitiesCol)) {
        return res.status(423).json({
          code: "ACTIVITY_LOCKED",
          error: "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขลิ้งค์แนบ"
        });
      }
      const sheets = sanitizeSheets(req.body?.sheets);
      if (sheets === null) {
        return res.status(400).json({
          error: `กรุณาระบุลิงก์เว็บไซต์ให้ถูกต้อง (สูงสุด ${SHEETS_MAX_COUNT} ลิ้งค์)`
        });
      }

      if (sheets.length === 0) {
        await activitySheetsCol(req.userId).doc(id).delete();
      } else {
        await activitySheetsCol(req.userId).doc(id).set({ sheets });
      }

      res.json({ activityId: id, sheets });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/activities/buffers — ดึง mapping ทั้งหมด { [activityId]: { beforeMinutes, afterMinutes, ... } }
  router.get("/buffers", async (req, res, next) => {
    try {
      const snapshot = await activityBuffersCol(req.userId).get();
      const mapping = {};
      snapshot.docs.forEach((doc) => {
        const data = doc.data() || {};
        const beforeMinutes = Number.isInteger(data.beforeMinutes) && data.beforeMinutes > 0
          ? Math.min(BUFFER_MAX_MINUTES, data.beforeMinutes)
          : 0;
        const afterMinutes = Number.isInteger(data.afterMinutes) && data.afterMinutes > 0
          ? Math.min(BUFFER_MAX_MINUTES, data.afterMinutes)
          : 0;
        if (beforeMinutes > 0 || afterMinutes > 0) {
          const entry = { beforeMinutes, afterMinutes };
          if (typeof data.activityTitle === "string" && data.activityTitle.trim()) {
            entry.activityTitle = data.activityTitle.trim().slice(0, 200);
          }
          if (typeof data.activityStart === "string" && data.activityStart) {
            entry.activityStart = data.activityStart;
          }
          if (typeof data.activityEnd === "string" && data.activityEnd) {
            entry.activityEnd = data.activityEnd;
          }
          mapping[doc.id] = entry;
        }
      });
      res.json(mapping);
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/activities/:activityId/buffer — ตั้งหรือล้าง buffer ของกิจกรรม { beforeMinutes, afterMinutes, ... }
  router.put("/:activityId/buffer", async (req, res, next) => {
    try {
      if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: "ข้อมูล buffer ไม่ถูกต้อง" });
      }
      const id = normalizeId(req.params.activityId);
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }
      if (await isActivityLocked(req.userId, id, lockedActivitiesCol)) {
        return res.status(423).json({ error: "กิจกรรมนี้ถูกล็อกไว้ ปลดล็อกก่อนแก้ไข" });
      }

      const rawBefore = req.body.beforeMinutes === undefined ? 0 : Number(req.body.beforeMinutes);
      const rawAfter = req.body.afterMinutes === undefined ? 0 : Number(req.body.afterMinutes);
      if (
        !Number.isInteger(rawBefore) || rawBefore < 0 || rawBefore > BUFFER_MAX_MINUTES ||
        !Number.isInteger(rawAfter) || rawAfter < 0 || rawAfter > BUFFER_MAX_MINUTES
      ) {
        return res.status(400).json({
          error: `เวลา buffer ต้องเป็นจำนวนเต็มตั้งแต่ 0 ถึง ${BUFFER_MAX_MINUTES} นาที`
        });
      }

      const payload = {
        beforeMinutes: rawBefore,
        afterMinutes: rawAfter
      };
      if (typeof req.body.activityTitle === "string" && req.body.activityTitle.trim()) {
        payload.activityTitle = req.body.activityTitle.trim().slice(0, 200);
      }
      if (typeof req.body.activityStart === "string" && !Number.isNaN(Date.parse(req.body.activityStart))) {
        payload.activityStart = req.body.activityStart;
      }
      if (typeof req.body.activityEnd === "string" && !Number.isNaN(Date.parse(req.body.activityEnd))) {
        payload.activityEnd = req.body.activityEnd;
      }

      if (rawBefore === 0 && rawAfter === 0) {
        await activityBuffersCol(req.userId).doc(id).delete();
      } else {
        await activityBuffersCol(req.userId).doc(id).set(payload);
      }

      res.json({ activityId: id, ...payload });
    } catch (err) {
      next(err);
    }
  });

  // GET /api/activities/locks — ดึงสถานะ lock ทั้งหมด { [activityId]: true }
  router.get("/locks", async (req, res, next) => {
    try {
      const snapshot = await lockedActivitiesCol(req.userId).get();
      const locks = {};
      snapshot.docs.forEach((doc) => {
        if (doc.data()?.locked !== false) locks[doc.id] = true;
      });
      res.json(locks);
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/activities/:activityId/lock — ตั้ง/ปลด lock ของกิจกรรม { locked: boolean }
  router.put("/:activityId/lock", async (req, res, next) => {
    try {
      const { locked } = req.body || {};
      const id = normalizeId(req.params.activityId);
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }
      if (typeof locked !== "boolean") {
        return res.status(400).json({ error: "locked ต้องเป็น boolean" });
      }

      if (locked) {
        await lockedActivitiesCol(req.userId).doc(id).set({ locked: true });
      } else {
        await lockedActivitiesCol(req.userId).doc(id).delete();
      }

      res.json({ activityId: id, locked });
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const defaultRouter = createActivityCategoriesRouter();
defaultRouter.createActivityCategoriesRouter = createActivityCategoriesRouter;
defaultRouter.extractGoogleSheetTitleFromHtml = extractGoogleSheetTitleFromHtml;
defaultRouter.resolveGoogleSheetTitle = defaultResolveGoogleSheetTitle;
module.exports = defaultRouter;
