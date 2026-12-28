const crypto = require("crypto");
const express = require("express");
const {
  activitySharesCol,
  sharedActivitiesCol
} = require("../../shared/db/firestore-db.js");
const { isValidFirestoreDocId } = require("../../shared/security/validation.js");
const {
  LINK_TITLE_MAX_LENGTH,
  normalizeAttachmentUrl,
  defaultAttachmentTitleForUrl
} = require("./attachment-links.js");
const { renderShareCardPng } = require("./share-card-renderer.js");
const { resolveGoogleSheetTitle: defaultResolvePublicTitle } = require("./activity-categories.routes.js");

const SHARE_ID_RE = /^[A-Za-z0-9_-]{8,32}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECURRENCE_LINE_RE = /^(RRULE:|RDATE[;:]|EXDATE[;:])/i;
const MAX_SUMMARY_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_LOCATION_LENGTH = 300;
const MAX_TIMEZONE_LENGTH = 80;
const MAX_RECURRENCE_LINES = 4;
const MAX_RECURRENCE_LINE_LENGTH = 1000;
const MAX_SHARE_LINKS = 10;
const MAX_CATEGORY_NAME_LENGTH = 60;
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeShareCategory(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = normalizeCleanString(raw.name, MAX_CATEGORY_NAME_LENGTH);
  if (!name) return null;
  const rawColor = typeof raw.color === "string" ? raw.color.trim() : "";
  const color = HEX_COLOR_RE.test(rawColor) ? rawColor : "#2f5bd8";
  return { name, color };
}

function sanitizeShareLinks(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const rawUrl = typeof item === "string" ? item : item?.url;
    const url = normalizeAttachmentUrl(rawUrl);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const rawTitle = typeof item === "object" && typeof item?.title === "string" ? item.title.trim() : "";
    const title = (rawTitle || defaultAttachmentTitleForUrl(url)).slice(0, LINK_TITLE_MAX_LENGTH);
    out.push({ url, title });
    if (out.length >= MAX_SHARE_LINKS) break;
  }
  return out;
}

function sanitizeRecurrenceLines(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const line of raw) {
    if (typeof line !== "string") continue;
    const trimmed = line.trim();
    if (!trimmed || trimmed.length > MAX_RECURRENCE_LINE_LENGTH) continue;
    if (!RECURRENCE_LINE_RE.test(trimmed)) continue;
    if (/[\r\n]/.test(trimmed)) continue;
    out.push(trimmed);
    if (out.length >= MAX_RECURRENCE_LINES) break;
  }
  return out;
}

function generateShareId() {
  return crypto.randomBytes(9).toString("base64url");
}

function generateRevokeToken() {
  return crypto.randomBytes(24).toString("base64url");
}

function hashRevokeToken(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function verifyRevokeToken(providedToken, expectedHash) {
  if (typeof providedToken !== "string" || !providedToken || typeof expectedHash !== "string" || !expectedHash) {
    return false;
  }
  const actualBuf = Buffer.from(hashRevokeToken(providedToken), "utf8");
  const expectedBuf = Buffer.from(expectedHash, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function normalizeCleanString(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function isValidIsoDateTime(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed);
}

function isValidTimeZone(tz) {
  if (typeof tz !== "string" || !tz.trim() || tz.length > MAX_TIMEZONE_LENGTH) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

function validateAndSanitizeShareInput(body) {
  if (!body || typeof body !== "object") {
    return { error: "ข้อมูลกิจกรรมไม่ถูกต้อง" };
  }

  const summary = normalizeCleanString(body.summary, MAX_SUMMARY_LENGTH);
  if (!summary) {
    return { error: "กรุณาระบุชื่อกิจกรรมก่อนแชร์" };
  }

  const description = normalizeCleanString(body.description, MAX_DESCRIPTION_LENGTH);
  const location = normalizeCleanString(body.location, MAX_LOCATION_LENGTH);
  const isAllDay = Boolean(body.isAllDay);
  const rawTz = typeof body.timeZone === "string" ? body.timeZone.trim() : "";
  const timeZone = rawTz && isValidTimeZone(rawTz) ? rawTz : "Asia/Bangkok";
  const recurrence = sanitizeRecurrenceLines(body.recurrence);
  const links = sanitizeShareLinks(Array.isArray(body.links) ? body.links : body.sheets);
  const category = sanitizeShareCategory(body.category);

  let activityId = null;
  if (body.activityId !== undefined && body.activityId !== null && String(body.activityId).trim() !== "") {
    const cleanId = String(body.activityId).trim();
    if (!isValidFirestoreDocId(cleanId, 200)) {
      return { error: "รหัสกิจกรรมไม่ถูกต้อง" };
    }
    activityId = cleanId;
  }

  if (isAllDay) {
    const startDate = typeof body.startDate === "string" ? body.startDate.trim() : "";
    const endDate = typeof body.endDate === "string" ? body.endDate.trim() : "";
    if (!ISO_DATE_RE.test(startDate)) {
      return { error: "รูปแบบวันที่เริ่มต้นไม่ถูกต้อง" };
    }
    if (endDate && !ISO_DATE_RE.test(endDate)) {
      return { error: "รูปแบบวันที่สิ้นสุดไม่ถูกต้อง" };
    }
    if (endDate && endDate < startDate) {
      return { error: "วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่มต้น" };
    }
    return {
      data: {
        activityId,
        summary,
        description,
        location,
        isAllDay: true,
        startDate,
        endDate: endDate || null,
        startDateTime: null,
        endDateTime: null,
        timeZone,
        recurrence,
        links,
        category
      }
    };
  }

  const startDateTime = typeof body.startDateTime === "string" ? body.startDateTime.trim() : "";
  const endDateTime = typeof body.endDateTime === "string" ? body.endDateTime.trim() : "";
  if (!isValidIsoDateTime(startDateTime) || !isValidIsoDateTime(endDateTime)) {
    return { error: "รูปแบบวันและเวลาของกิจกรรมไม่ถูกต้อง" };
  }
  if (Date.parse(endDateTime) <= Date.parse(startDateTime)) {
    return { error: "เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่มต้น" };
  }

  return {
    data: {
      activityId,
      summary,
      description,
      location,
      isAllDay: false,
      startDate: null,
      endDate: null,
      startDateTime: new Date(startDateTime).toISOString(),
      endDateTime: new Date(endDateTime).toISOString(),
      timeZone,
      recurrence,
      links,
      category
    }
  };
}

function toPublicSharePayload(docData) {
  if (!docData || typeof docData !== "object") return null;
  return {
    shareId: docData.shareId,
    summary: docData.summary || "",
    description: docData.description || "",
    location: docData.location || "",
    isAllDay: Boolean(docData.isAllDay),
    startDate: docData.startDate || null,
    endDate: docData.endDate || null,
    startDateTime: docData.startDateTime || null,
    endDateTime: docData.endDateTime || null,
    timeZone: docData.timeZone || "Asia/Bangkok",
    recurrence: Array.isArray(docData.recurrence) ? docData.recurrence : [],
    links: sanitizeShareLinks(Array.isArray(docData.links) ? docData.links : docData.sheets),
    category: sanitizeShareCategory(docData.category),
    createdAt: docData.createdAt || null
  };
}

function createActivitySharesRouter({
  sharesColFn = activitySharesCol,
  publicColFn = sharedActivitiesCol
} = {}) {
  const router = express.Router();

  // Check if an activity already has an active share link for this owner
  router.get("/by-activity/:activityId", async (req, res, next) => {
    try {
      const activityId = String(req.params.activityId || "").trim();
      if (!isValidFirestoreDocId(activityId, 200)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }
      const mapSnap = await sharesColFn(req.userId).doc(activityId).get();
      if (!mapSnap.exists) {
        return res.json({ shared: false, shareId: null, share: null });
      }
      const shareId = mapSnap.data()?.shareId;
      if (!shareId || !SHARE_ID_RE.test(shareId)) {
        return res.json({ shared: false, shareId: null, share: null });
      }
      const shareSnap = await publicColFn().doc(shareId).get();
      if (!shareSnap.exists || shareSnap.data()?.ownerId !== req.userId) {
        return res.json({ shared: false, shareId: null, share: null });
      }
      return res.json({
        shared: true,
        shareId,
        share: toPublicSharePayload(shareSnap.data())
      });
    } catch (err) {
      return next(err);
    }
  });

  // Create or update a shareable public link for an activity
  router.post("/", async (req, res, next) => {
    try {
      const { data, error } = validateAndSanitizeShareInput(req.body);
      if (error) {
        return res.status(400).json({ error });
      }

      const nowIso = new Date().toISOString();
      let shareId = null;
      let createdAt = nowIso;

      if (data.activityId) {
        const existingMapSnap = await sharesColFn(req.userId).doc(data.activityId).get();
        const existingShareId = existingMapSnap.exists ? existingMapSnap.data()?.shareId : null;
        if (existingShareId && SHARE_ID_RE.test(existingShareId)) {
          const existingShareSnap = await publicColFn().doc(existingShareId).get();
          if (existingShareSnap.exists && existingShareSnap.data()?.ownerId === req.userId) {
            shareId = existingShareId;
            createdAt = existingShareSnap.data()?.createdAt || nowIso;
          }
        }
      }

      if (!shareId) {
        shareId = generateShareId();
      }

      const docPayload = {
        shareId,
        ownerId: req.userId,
        activityId: data.activityId,
        summary: data.summary,
        description: data.description,
        location: data.location,
        isAllDay: data.isAllDay,
        startDate: data.startDate,
        endDate: data.endDate,
        startDateTime: data.startDateTime,
        endDateTime: data.endDateTime,
        timeZone: data.timeZone,
        recurrence: data.recurrence,
        links: data.links,
        category: data.category,
        createdAt,
        updatedAt: nowIso
      };

      await publicColFn().doc(shareId).set(docPayload);

      if (data.activityId) {
        await sharesColFn(req.userId).doc(data.activityId).set({
          shareId,
          updatedAt: nowIso
        });
      }

      return res.status(200).json({
        ok: true,
        shareId,
        share: toPublicSharePayload(docPayload)
      });
    } catch (err) {
      return next(err);
    }
  });

  // Revoke (delete) a share link owned by the current user
  router.delete("/:shareId", async (req, res, next) => {
    try {
      const shareId = String(req.params.shareId || "").trim();
      if (!SHARE_ID_RE.test(shareId)) {
        return res.status(400).json({ error: "รหัสลิงก์แชร์ไม่ถูกต้อง" });
      }
      const shareRef = publicColFn().doc(shareId);
      const shareSnap = await shareRef.get();
      if (!shareSnap.exists) {
        return res.status(404).json({ error: "ไม่พบลิงก์แชร์นี้หรือถูกยกเลิกไปแล้ว" });
      }
      const shareData = shareSnap.data();
      if (shareData?.ownerId !== req.userId) {
        return res.status(403).json({ error: "ไม่มีสิทธิ์ยกเลิกลิงก์แชร์นี้" });
      }

      await shareRef.delete();
      if (shareData.activityId && isValidFirestoreDocId(shareData.activityId, 200)) {
        await sharesColFn(req.userId).doc(shareData.activityId).delete().catch(() => {});
      }

      return res.json({ ok: true, revoked: true, shareId });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

function createPublicSharedActivityRouter({
  publicColFn = sharedActivitiesCol,
  mutationMiddleware = null,
  resolvePublicTitle = defaultResolvePublicTitle
} = {}) {
  const router = express.Router();
  const guardMutation = typeof mutationMiddleware === "function"
    ? mutationMiddleware
    : (_req, _res, next) => next();

  // Public rate-limited link title resolver for Guest Mode (YouTube / TikTok / public Google Sheets).
  router.post("/resolve-title", guardMutation, async (req, res, next) => {
    try {
      const normalizedUrl = normalizeAttachmentUrl(req.body?.url);
      if (!normalizedUrl) {
        return res.status(400).json({ error: "ลิงก์ไม่ถูกต้อง" });
      }
      const result = await resolvePublicTitle(normalizedUrl, {
        userId: null,
        getFreshAccessToken: null
      });
      const resolvedTitle = typeof result === "string" ? result : (result?.title || null);
      res.json({
        url: normalizedUrl,
        title: resolvedTitle,
        resolved: Boolean(resolvedTitle),
        needsDrivePermission: false
      });
    } catch (err) {
      return next(err);
    }
  });

  // Create or update a guest share link without requiring Firebase Auth.
  // Returns a one-time revokeToken whose SHA-256 hash is stored so the creator
  // can update or revoke the link from the same browser.
  router.post("/", guardMutation, async (req, res, next) => {
    try {
      const { data, error } = validateAndSanitizeShareInput(req.body);
      if (error) {
        return res.status(400).json({ error });
      }

      const nowIso = new Date().toISOString();
      const requestedShareId = typeof req.body?.shareId === "string" ? req.body.shareId.trim() : "";
      const providedToken = String(req.get("x-share-revoke-token") || "").trim();

      let shareId = null;
      let createdAt = nowIso;
      let revokeToken = null;
      let revokeTokenHash = null;

      if (requestedShareId && SHARE_ID_RE.test(requestedShareId) && providedToken) {
        const existingSnap = await publicColFn().doc(requestedShareId).get();
        if (existingSnap.exists) {
          const existingData = existingSnap.data();
          if (
            existingData?.ownerId === null &&
            verifyRevokeToken(providedToken, existingData?.revokeTokenHash)
          ) {
            shareId = requestedShareId;
            createdAt = existingData.createdAt || nowIso;
            revokeToken = providedToken;
            revokeTokenHash = existingData.revokeTokenHash;
          }
        }
      }

      if (!shareId) {
        shareId = generateShareId();
        revokeToken = generateRevokeToken();
        revokeTokenHash = hashRevokeToken(revokeToken);
      }

      const docPayload = {
        shareId,
        ownerId: null,
        isGuestShare: true,
        revokeTokenHash,
        activityId: null,
        summary: data.summary,
        description: data.description,
        location: data.location,
        isAllDay: data.isAllDay,
        startDate: data.startDate,
        endDate: data.endDate,
        startDateTime: data.startDateTime,
        endDateTime: data.endDateTime,
        timeZone: data.timeZone,
        recurrence: data.recurrence,
        links: data.links,
        category: data.category,
        createdAt,
        updatedAt: nowIso
      };

      await publicColFn().doc(shareId).set(docPayload);

      res.set("Cache-Control", "no-store");
      return res.status(200).json({
        ok: true,
        shareId,
        revokeToken,
        share: toPublicSharePayload(docPayload)
      });
    } catch (err) {
      return next(err);
    }
  });

  // Revoke a guest-created share link using its matching x-share-revoke-token header.
  router.delete("/:shareId", guardMutation, async (req, res, next) => {
    try {
      const shareId = String(req.params.shareId || "").trim();
      if (!SHARE_ID_RE.test(shareId)) {
        return res.status(400).json({ error: "รหัสลิงก์แชร์ไม่ถูกต้อง" });
      }
      const providedToken = String(req.get("x-share-revoke-token") || "").trim();
      const shareRef = publicColFn().doc(shareId);
      const shareSnap = await shareRef.get();
      if (!shareSnap.exists) {
        return res.status(404).json({ error: "ไม่พบลิงก์แชร์นี้หรือถูกยกเลิกไปแล้ว" });
      }
      const shareData = shareSnap.data();
      if (shareData?.ownerId !== null || !verifyRevokeToken(providedToken, shareData?.revokeTokenHash)) {
        return res.status(403).json({ error: "ไม่มีสิทธิ์ยกเลิกลิงก์แชร์นี้" });
      }
      await shareRef.delete();
      return res.json({ ok: true, revoked: true, shareId });
    } catch (err) {
      return next(err);
    }
  });

  router.get("/:shareId", async (req, res, next) => {
    try {
      const shareId = String(req.params.shareId || "").trim();
      if (!SHARE_ID_RE.test(shareId)) {
        return res.status(404).json({ error: "ไม่พบกิจกรรมที่แชร์นี้ หรือลิงก์อาจถูกยกเลิกแล้ว" });
      }
      const snap = await publicColFn().doc(shareId).get();
      if (!snap.exists) {
        return res.status(404).json({ error: "ไม่พบกิจกรรมที่แชร์นี้ หรือลิงก์อาจถูกยกเลิกแล้ว" });
      }
      res.set("Cache-Control", "no-store");
      return res.json({
        ok: true,
        share: toPublicSharePayload(snap.data())
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

const SOCIAL_CRAWLER_UA_RE =
  /facebookexternalhit|facebot|meta-externalagent|facebookcatalog|line\/|twitterbot|discordbot|slackbot|telegrambot|whatsapp|linkedinbot|pinterest|kakaotalk|viber|skypeuripreview|embedly|applebot|bingbot|googlebot/i;

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSocialCrawler(userAgent) {
  return typeof userAgent === "string" && SOCIAL_CRAWLER_UA_RE.test(userAgent);
}

function formatThaiIsoDate(isoDate) {
  if (!ISO_DATE_RE.test(String(isoDate || ""))) return "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC"
  }).format(dt);
}

function formatSharePreviewDescription(share) {
  if (!share || typeof share !== "object") {
    return "เปิดดูกิจกรรมที่แชร์บน T.i.M.E.S. หรือบันทึกลง Google Calendar ได้ทันที";
  }
  const parts = [];
  const tz = isValidTimeZone(share.timeZone) ? share.timeZone : "Asia/Bangkok";

  if (share.isAllDay) {
    const startLabel = formatThaiIsoDate(share.startDate);
    if (startLabel) {
      parts.push(`📅 ${startLabel} · ทั้งวัน`);
    }
  } else if (share.startDateTime && share.endDateTime) {
    const startDt = new Date(share.startDateTime);
    const endDt = new Date(share.endDateTime);
    if (!Number.isNaN(startDt.getTime()) && !Number.isNaN(endDt.getTime())) {
      const dateStr = new Intl.DateTimeFormat("th-TH", {
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: tz
      }).format(startDt);
      const timeFmt = new Intl.DateTimeFormat("th-TH", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: tz
      });
      parts.push(`📅 ${dateStr} · ${timeFmt.format(startDt)}–${timeFmt.format(endDt)}`);
    }
  }

  if (share.category?.name) {
    parts.push(`🏷️ ${share.category.name}`);
  }
  if (Array.isArray(share.recurrence) && share.recurrence.length > 0) {
    parts.push("🔁 ทำซ้ำ");
  }
  if (share.location) {
    parts.push(`📍 ${share.location}`);
  }
  if (Array.isArray(share.links) && share.links.length > 0) {
    parts.push(`🔗 ${share.links.length} ลิงก์แนบ`);
  }
  if (share.description) {
    const compactDesc = share.description.replace(/\s+/g, " ").trim();
    if (compactDesc) {
      parts.push(compactDesc.length > 110 ? `${compactDesc.slice(0, 107)}...` : compactDesc);
    }
  }

  const joined = parts.join(" · ").trim();
  if (!joined) {
    return "เปิดดูกิจกรรมที่แชร์บน T.i.M.E.S. หรือบันทึกลง Google Calendar ได้ทันที";
  }
  return joined.length > 260 ? `${joined.slice(0, 257)}...` : joined;
}

function buildShareOgHtml({ title, description, shareUrl, appUrl, imageUrl }) {
  const safeTitle = escapeHtml(title);
  const safeDesc = escapeHtml(description);
  const safeShareUrl = escapeHtml(shareUrl);
  const safeAppUrl = escapeHtml(appUrl);
  const safeImageUrl = escapeHtml(imageUrl);

  return `<!doctype html>
<html lang="th">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    <meta property="og:site_name" content="T.i.M.E.S." />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:url" content="${safeShareUrl}" />
    <meta property="og:image" content="${safeImageUrl}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${safeTitle}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${safeImageUrl}" />
  </head>
  <body>
    <p><a href="${safeAppUrl}">เปิดกิจกรรมใน T.i.M.E.S.</a></p>
  </body>
</html>`;
}

function createSharePreviewPageRouter({
  publicColFn = sharedActivitiesCol,
  frontendOrigin = process.env.PUBLIC_APP_URL || process.env.FRONTEND_URL || "https://timesapp.online",
  ogImageUrl = null
} = {}) {
  const router = express.Router();
  const cleanFrontendOrigin = String(frontendOrigin || "https://timesapp.online").replace(/\/+$/, "");
  const resolvedOgImage = ogImageUrl || `${cleanFrontendOrigin}/logo/times-social.png`;

  router.get("/:shareId/og.png", async (req, res, next) => {
    try {
      const shareId = String(req.params.shareId || "").trim();
      if (!SHARE_ID_RE.test(shareId)) {
        return res.status(404).end();
      }
      const snap = await publicColFn().doc(shareId).get();
      if (!snap.exists) {
        return res.status(404).end();
      }
      const docData = snap.data();
      const share = {
        ...toPublicSharePayload(docData),
        updatedAt: docData?.updatedAt || docData?.createdAt || null
      };
      const pngBuffer = renderShareCardPng(share);
      res
        .status(200)
        .set("Content-Type", "image/png")
        .set("Cache-Control", "public, max-age=300");
      return res.send(pngBuffer);
    } catch (err) {
      return next(err);
    }
  });

  router.get("/:shareId", async (req, res, next) => {
    try {
      const shareId = String(req.params.shareId || "").trim();
      const appUrl = SHARE_ID_RE.test(shareId)
        ? `${cleanFrontendOrigin}/?share=${encodeURIComponent(shareId)}`
        : cleanFrontendOrigin;

      const forcePreview = req.query?.preview === "1";
      const crawler = forcePreview || isSocialCrawler(req.get("user-agent"));

      if (!crawler) {
        res.set("Cache-Control", "no-store");
        return res.redirect(302, appUrl);
      }

      const proto = req.get("x-forwarded-proto") || req.protocol || "https";
      const host = req.get("host");
      const shareUrl = host
        ? `${proto}://${host}/share/${encodeURIComponent(shareId)}`
        : appUrl;

      if (!SHARE_ID_RE.test(shareId)) {
        res.status(404).set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "no-store");
        return res.send(buildShareOgHtml({
          title: "ไม่พบกิจกรรมที่แชร์ — T.i.M.E.S.",
          description: "ลิงก์กิจกรรมนี้อาจไม่ถูกต้องหรือถูกเจ้าของยกเลิกแล้ว",
          shareUrl,
          appUrl,
          imageUrl: resolvedOgImage
        }));
      }

      const snap = await publicColFn().doc(shareId).get();
      if (!snap.exists) {
        res.status(404).set("Content-Type", "text/html; charset=utf-8").set("Cache-Control", "no-store");
        return res.send(buildShareOgHtml({
          title: "ไม่พบกิจกรรมที่แชร์ — T.i.M.E.S.",
          description: "ลิงก์กิจกรรมนี้อาจถูกเจ้าของยกเลิกแล้ว",
          shareUrl,
          appUrl,
          imageUrl: resolvedOgImage
        }));
      }

      const docData = snap.data();
      const share = toPublicSharePayload(docData);
      const title = share.summary ? `${share.summary} — T.i.M.E.S.` : "กิจกรรมที่แชร์ — T.i.M.E.S.";
      const description = formatSharePreviewDescription(share);
      const versionTag = docData?.updatedAt || docData?.createdAt || "";
      const dynamicOgImage = host
        ? `${proto}://${host}/share/${encodeURIComponent(shareId)}/og.png${versionTag ? `?v=${encodeURIComponent(versionTag)}` : ""}`
        : resolvedOgImage;

      res
        .status(200)
        .set("Content-Type", "text/html; charset=utf-8")
        .set("Cache-Control", "public, max-age=60");
      return res.send(buildShareOgHtml({
        title,
        description,
        shareUrl,
        appUrl,
        imageUrl: dynamicOgImage
      }));
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

const defaultRouter = createActivitySharesRouter();
defaultRouter.createActivitySharesRouter = createActivitySharesRouter;
defaultRouter.createPublicSharedActivityRouter = createPublicSharedActivityRouter;
defaultRouter.createSharePreviewPageRouter = createSharePreviewPageRouter;
defaultRouter.formatSharePreviewDescription = formatSharePreviewDescription;
defaultRouter.isSocialCrawler = isSocialCrawler;
defaultRouter.validateAndSanitizeShareInput = validateAndSanitizeShareInput;
defaultRouter.toPublicSharePayload = toPublicSharePayload;

module.exports = defaultRouter;
