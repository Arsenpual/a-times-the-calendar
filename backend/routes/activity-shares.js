const crypto = require("crypto");
const express = require("express");
const {
  activitySharesCol,
  sharedActivitiesCol
} = require("../lib/firestore-db.js");
const { isValidFirestoreDocId } = require("../lib/validation.js");

const SHARE_ID_RE = /^[A-Za-z0-9_-]{8,32}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const RECURRENCE_LINE_RE = /^(RRULE:|RDATE[;:]|EXDATE[;:])/i;
const MAX_SUMMARY_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_LOCATION_LENGTH = 300;
const MAX_TIMEZONE_LENGTH = 80;
const MAX_RECURRENCE_LINES = 4;
const MAX_RECURRENCE_LINE_LENGTH = 1000;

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
        recurrence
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
      recurrence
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
  publicColFn = sharedActivitiesCol
} = {}) {
  const router = express.Router();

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

const defaultRouter = createActivitySharesRouter();
defaultRouter.createActivitySharesRouter = createActivitySharesRouter;
defaultRouter.createPublicSharedActivityRouter = createPublicSharedActivityRouter;
defaultRouter.validateAndSanitizeShareInput = validateAndSanitizeShareInput;
defaultRouter.toPublicSharePayload = toPublicSharePayload;

module.exports = defaultRouter;
