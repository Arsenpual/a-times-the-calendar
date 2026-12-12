const express = require("express");
const { randomUUID } = require("crypto");
const { db, reminderModeDoc, remindersCol, reminderGroupsCol } = require("../lib/firestore-db.js");
const { isValidFirestoreDocId } = require("../lib/validation.js");

const router = express.Router();
const HHMM_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const MAX_DURATION_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_AMOUNT = 100_000;

/**
 * เบื้องต้น sync แค่ "วันและเวลา" ของ reminder เข้า Firebase ก่อน — คือ
 * ฟิลด์ที่นิยาม "เมื่อไหร่ควรเตือน" (ตั้งครั้งเดียวตอนสร้าง/แก้ไขผ่านฟอร์ม)
 * ไม่รวม runtime state ที่เปลี่ยนทุกวินาที/ทุกครั้งที่ trigger เช่น
 * startedAt (นาฬิกา countdown/stopwatch ที่กำลังนับ), accumulatedMs,
 * currentIndex (routine), lastTriggeredAt — ฟิลด์เหล่านี้ยัง
 * อยู่ใน localStorage ฝั่ง frontend เหมือนเดิม ไม่ส่งขึ้น backend ในเฟสนี้
 * เพื่อไม่ให้เขียน Firestore ถี่เกินจำเป็น (เช่น stopwatch ที่ tick ทุกวินาที)
 *
 * migration plan v2 เฟส 3 เพิ่ม groupId เข้ามาเป็น schedule field ตัวที่
 * 17 — ผูก reminder เข้ากับกลุ่ม/โปรเจกต์ (reminderGroupsCol) แบบ
 * one-to-one เหมือน category↔activity ฝั่งปฏิทิน
 *
 * ALLOWED_FIELDS ด้านล่างคือ allow-list ของฟิลด์ที่ยอมรับ — ฟิลด์ไหนไม่อยู่
 * ในนี้จะถูกตัดทิ้งเงียบๆ ตอน sanitize (ไม่ error) เพื่อกันไม่ให้ client
 * ส่ง runtime field มาปนโดยไม่ตั้งใจ (เช่น ส่ง object reminder ทั้งก้อนมาตรงๆ)
 */
const ALLOWED_FIELDS = [
  "type",
  "title",
  "enabled",
  "amount",
  "unit",
  "windowStart",
  "windowEnd",
  "days",
  "time",
  "times",
  "atMs",
  "afterAmount",
  "afterUnit",
  // Config for view-only Countdown/Stopwatch derived from the main event.
  "eventAnchorCountdownMinutes",
  "eventAnchorStopwatchMinutes",
  "eventAnchorCountdownTitle",
  "eventAnchorStopwatchTitle",
  "eventAnchorStartedAt",
  "eventAnchorPrimaryDueAt",
  "eventAnchorNotificationPhase",
  "durationMs",
  "lineColor",
  "eventName",
  "steps",
  // migration plan v2 เฟส 3 — groupId ผูก reminder เข้ากับ reminderGroups
  // (one-to-one, ดู firestore-db.js's reminderGroupsCol comment) เป็น
  // schedule field ธรรมดาตัวหนึ่ง sync ขึ้น backend เหมือนฟิลด์อื่นทั้งหมด
  // — โครงสร้าง (null หรือ string) ตรวจใน sanitizeReminderFields ด้านล่าง
  // ส่วนว่า id ที่ส่งมามีกลุ่มนั้นอยู่จริงไหม ต้องเช็คแบบ async กับ
  // Firestore จึงย้ายไปเช็คใน route handler โดยตรง (เหมือน categoryId ใน
  // routes/activity-categories.js ทำ) ไม่ใช่ในฟังก์ชัน sync นี้
  "groupId",
  "activityId",
  // เฟส 5: Cloud Scheduler ต้อง query reminder ที่ถึงกำหนดได้โดยไม่พึ่ง
  // localStorage ของ browser จึง mirror due-date นี้เป็นข้อยกเว้น
  "nextDueAt",
  // คู่กับ nextDueAt: บอกว่าเวลานี้เกิดจาก Snooze ของผู้ใช้ ไม่ใช่รอบ
  // weekly ปกติ จึงต้องคงอยู่ข้าม refresh และการ merge จาก cloud
  "snoozedUntil",
  // ห้องใน Cozy Desk ที่มีสมุดบันทึกแจ้งเตือน reminder นี้ (null = ไม่ระบุห้อง)
  "cozyRoom",
  // เก็บข้ามอุปกรณ์เฉพาะสถานะการทำครบของ checklist/routine
  "completedAt",
  "completionCount"
];

const COZY_REMINDER_ROOM_IDS = [
  "bedroom",
  "living",
  "office",
  "kitchen",
  "bathroom",
  "entryway",
  "garage",
  "gym"
];

const REMINDER_TYPES = [
  "interval",
  "weekly",
  "event-anchored",
  "routine",
  "once-at",
  "countdown",
  "stopwatch"
];

// เดิม sanitizeReminderFields() ผ่าน allow-list แค่ "ชื่อ key" (ดูใน loop
// ด้านล่าง) โดยไม่เช็คโครงสร้าง/ขนาดของค่าเลย — "days" กับ "steps" เป็น
// array ที่รับ element อะไรก็ได้ ขนาดเท่าไหร่ก็ได้ (จำกัดแค่ด้วย Firestore
// document size limit จริงๆ ที่ ~1MiB) เปิดช่องให้ user คนหนึ่งยัด array
// ใหญ่ๆ ซ้ำๆ หลาย reminder เพื่อกิน Firestore storage/cost โดยไม่ได้ตั้งใจ
// หรือเจตนาร้ายก็ได้ — เพดานด้านล่างกันเฉพาะกรณีสุดโต่งนี้ ไม่ใช่ validation
// ทางธุรกิจแบบเต็มรูป (ยังไม่เช็ค field ย่อยภายใน step object แต่ละอัน)
const MAX_DAYS = 7; // ไม่มีทางเกิน 7 วันต่อสัปดาห์อยู่แล้วโดยธรรมชาติ
const MAX_WEEKLY_TIMES = 12;
const MAX_STEPS = 50; // routine หนึ่งชุดไม่ควรมีมากกว่านี้ในทางปฏิบัติ
const MAX_STEP_JSON_LENGTH = 20000; // กันแต่ละ step object ใหญ่ผิดปกติ (เช่น title ยาวเป็นหมื่นตัวอักษร)
const MAX_STEP_TEXT_LENGTH = 500; // รูปแบบ checklist ปัจจุบันของ frontend คือ string[]
const MAX_STRING_FIELD_LENGTH = 200; // เพดานความยาวสำหรับ string field ทั่วไป (title, eventName, unit, lineColor, afterUnit)

function isValidStringField(value, maxLength = MAX_STRING_FIELD_LENGTH) {
  return typeof value === "string" && value.length <= maxLength;
}

/** ตรวจ "days" — วันใน JavaScript Date.getDay() คือจำนวนเต็ม 0 (อาทิตย์)
 * ถึง 6 (เสาร์), ไม่เกิน 7 รายการ และห้ามซ้ำ */
function isValidDays(days) {
  if (!Array.isArray(days) || days.length > MAX_DAYS) return false;
  return days.every((day) => Number.isInteger(day) && day >= 0 && day <= 6) && new Set(days).size === days.length;
}

function isValidWeeklyTimes(times) {
  return Array.isArray(times) && times.length > 0 && times.length <= MAX_WEEKLY_TIMES &&
    times.every((time) => typeof time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(time)) &&
    new Set(times).size === times.length;
}

/**
 * ตรวจ "steps" — UI ปัจจุบันส่ง checklist เป็น string[]; รองรับ object
 * ไว้ด้วยสำหรับข้อมูลเวอร์ชันเก่าหรือโครงสร้างในอนาคต. ไม่เกิน MAX_STEPS
 * รายการ และจำกัดขนาดของแต่ละรายการเพื่อกัน document ใหญ่ผิดปกติ.
 */
function isValidSteps(steps) {
  if (!Array.isArray(steps) || steps.length > MAX_STEPS) return false;
  return steps.every((step) => {
    if (typeof step === "string") return step.trim().length > 0 && step.length <= MAX_STEP_TEXT_LENGTH;
    if (typeof step !== "object" || step === null || Array.isArray(step)) return false;
    try {
      return JSON.stringify(step).length <= MAX_STEP_JSON_LENGTH;
    } catch {
      return false; // circular reference หรือ serialize ไม่ได้ — ปฏิเสธ
    }
  });
}

function sanitizeReminderFields(body) {
  if (!body || typeof body !== "object") return null;
  if (typeof body.type !== "string" || !REMINDER_TYPES.includes(body.type)) return null;
  if (!isValidStringField(body.title) || body.title.trim().length === 0) return null;

  // ฟิลด์ string ทั่วไปอื่นๆ ที่ frontend อาจส่งมา — เช็คเพดานความยาวก่อนรับ
  const STRING_FIELDS = ["unit", "afterUnit", "lineColor", "eventName", "eventAnchorCountdownTitle", "eventAnchorStopwatchTitle"];
  for (const key of STRING_FIELDS) {
    // Event-session titles are optional, therefore null means "use the
    // generated title" rather than a malformed reminder.
    if (body[key] !== undefined && body[key] !== null && !isValidStringField(body[key])) return null;
  }

  if (body.days !== undefined && !isValidDays(body.days)) return null;
  if (body.times !== undefined && !isValidWeeklyTimes(body.times)) return null;
  if (body.steps !== undefined && !isValidSteps(body.steps)) return null;
  if (body.enabled !== undefined && typeof body.enabled !== "boolean") return null;

  for (const key of ["windowStart", "windowEnd", "time"]) {
    if (body[key] !== undefined && body[key] !== null && body[key] !== "" &&
      (typeof body[key] !== "string" || !HHMM_TIME_RE.test(body[key]))) return null;
  }

  for (const key of ["amount", "afterAmount"]) {
    if (body[key] !== undefined && body[key] !== null &&
      (typeof body[key] !== "number" || !Number.isFinite(body[key]) || body[key] < 0 || body[key] > MAX_AMOUNT)) return null;
  }

  if (body.atMs !== undefined && body.atMs !== null &&
    (typeof body.atMs !== "number" || !Number.isFinite(body.atMs) || body.atMs < 0)) return null;

  if (body.durationMs !== undefined && body.durationMs !== null &&
    (typeof body.durationMs !== "number" || !Number.isFinite(body.durationMs) || body.durationMs < 0 || body.durationMs > MAX_DURATION_MS)) return null;

  // null = reminder นี้ไม่มี due-date ที่ scheduler ต้องตรวจ (routine,
  // stopwatch หรือ event-anchored ที่ยังไม่ trigger); ตัวเลขต้องเป็น
  // timestamp ที่ finite เท่านั้น เพื่อกัน NaN/Infinity เข้า Firestore.
  if (body.nextDueAt !== undefined && body.nextDueAt !== null &&
    (typeof body.nextDueAt !== "number" || !Number.isFinite(body.nextDueAt))) return null;

  if (body.snoozedUntil !== undefined && body.snoozedUntil !== null &&
    (typeof body.snoozedUntil !== "number" || !Number.isFinite(body.snoozedUntil))) return null;

  for (const key of ["eventAnchorCountdownMinutes", "eventAnchorStopwatchMinutes"]) {
    if (body[key] !== undefined && body[key] !== null &&
      (!Number.isInteger(body[key]) || body[key] < 1 || body[key] > 1440)) return null;
  }
  const hasEventAnchorSession = (
    (body.eventAnchorCountdownMinutes !== null && body.eventAnchorCountdownMinutes !== undefined) ||
    (body.eventAnchorStopwatchMinutes !== null && body.eventAnchorStopwatchMinutes !== undefined)
  );
  if (hasEventAnchorSession && !["weekly", "once-at"].includes(body.type)) return null;
  if (body.eventAnchorStartedAt !== undefined && body.eventAnchorStartedAt !== null &&
    (typeof body.eventAnchorStartedAt !== "number" || !Number.isFinite(body.eventAnchorStartedAt))) return null;
  if (body.eventAnchorPrimaryDueAt !== undefined && body.eventAnchorPrimaryDueAt !== null &&
    (typeof body.eventAnchorPrimaryDueAt !== "number" || !Number.isFinite(body.eventAnchorPrimaryDueAt))) return null;
  if (body.eventAnchorNotificationPhase !== undefined && body.eventAnchorNotificationPhase !== null &&
    !["countdown", "main", "stopwatch"].includes(body.eventAnchorNotificationPhase)) return null;

  // ไม่ขยาย runtime state ของ reminder ประเภทอื่นขึ้น Firestore ในรอบนี้.
  if (body.completedAt !== undefined && body.type !== "routine") return null;
  if (body.completionCount !== undefined && body.type !== "routine") return null;
  if (body.completedAt !== undefined && body.completedAt !== null &&
    (typeof body.completedAt !== "number" || !Number.isFinite(body.completedAt))) return null;
  if (body.completionCount !== undefined &&
    (!Number.isInteger(body.completionCount) || body.completionCount < 0)) return null;

  // groupId ต้องเป็น null หรือ Firestore doc ID ที่ถูกต้อง
  if (
    body.groupId !== undefined &&
    body.groupId !== null &&
    !isValidFirestoreDocId(body.groupId)
  ) {
    return null;
  }

  if (
    body.activityId !== undefined &&
    body.activityId !== null &&
    !isValidFirestoreDocId(body.activityId)
  ) {
    return null;
  }

  if (
    body.cozyRoom !== undefined &&
    body.cozyRoom !== null &&
    (typeof body.cozyRoom !== "string" || !COZY_REMINDER_ROOM_IDS.includes(body.cozyRoom))
  ) {
    return null;
  }

  const cleaned = {};
  for (const key of ALLOWED_FIELDS) {
    if (body[key] !== undefined) cleaned[key] = body[key];
  }
  return cleaned;
}

// GET /api/reminders — รายการ reminder ทั้งหมด (เฉพาะฟิลด์วัน/เวลา) ของ
// user ที่ login อยู่ — รูปแบบ response เดียวกับ /api/activities/categories
// คือ object แบนราบ { [reminderId]: {...fields} } ไม่ใช่ array เพราะ
// frontend ใช้ id เป็น key อยู่แล้วในการ merge เข้ากับ localStorage state
router.get("/", async (req, res, next) => {
  try {
    const snapshot = await remindersCol(req.userId).get();
    const reminders = {};
    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      if (!REMINDER_TYPES.includes(data?.type)) return;
      reminders[doc.id] = data;
    });
    res.json(reminders);
  } catch (err) {
    next(err);
  }
});

// Lightweight cross-device sync. Each poll reads only the reminder-mode
// metadata document. The full collection is read only after a mutation has
// changed syncRevision, which keeps an always-on Raspberry Pi from consuming
// one read per reminder every minute.
router.get("/sync", async (req, res, next) => {
  try {
    const modeSnapshot = await reminderModeDoc(req.userId).get();
    const revision = modeSnapshot.data()?.syncRevision || "initial";
    if (req.query.revision === revision) return res.status(304).end();

    const snapshot = await remindersCol(req.userId).get();
    const reminders = {};
    snapshot.docs.forEach((doc) => {
      const data = doc.data();
      if (!REMINDER_TYPES.includes(data?.type)) return;
      reminders[doc.id] = data;
    });
    res.json({ revision, reminders });
  } catch (err) {
    next(err);
  }
});

// PUT /api/reminders/:reminderId — สร้างหรืออัปเดต schedule fields ของ
// reminder หนึ่งตัว (upsert เดียว ไม่แยก POST/PUT เพราะ reminder id เป็น
// client-generated อยู่แล้ว เหมือน activity id ของ Google Calendar — ไม่มี
// concept "ยังไม่มี id" ที่ต้องให้ backend generate ให้)
router.put("/:reminderId", async (req, res, next) => {
  try {
    const { reminderId } = req.params;
    if (!isValidFirestoreDocId(reminderId)) {
      return res.status(400).json({ error: "reminderId ไม่ถูกต้อง" });
    }
    const cleaned = sanitizeReminderFields(req.body);
    if (!cleaned) {
      return res.status(400).json({
        error: "ข้อมูล Reminder ไม่ถูกต้อง กรุณาระบุประเภทและ title ที่ไม่ว่างเปล่า"
      });
    }

    // ถ้าส่ง groupId มาเป็น string (ไม่ใช่ null) ต้องมีกลุ่มนั้นอยู่จริงก่อน
    // ยอมบันทึก — เหมือน categoryId ใน routes/activity-categories.js ทุก
    // ประการ กัน reminder ผูกกับ groupId ที่ไม่มีอยู่จริง (เช่น กลุ่มถูกลบ
    // ไปแล้วจากอุปกรณ์อื่นพอดี แต่ client เครื่องนี้ยังไม่รู้)
    if (cleaned.groupId) {
      const groupDoc = await reminderGroupsCol(req.userId).doc(cleaned.groupId).get();
      if (!groupDoc.exists) {
        return res.status(400).json({ error: "ไม่พบกลุ่มที่ระบุ" });
      }
    }

    const saved = { ...cleaned, updatedAt: Date.now() };
    const batch = db.batch();
    batch.set(remindersCol(req.userId).doc(reminderId), saved);
    batch.set(reminderModeDoc(req.userId), { syncRevision: randomUUID() }, { merge: true });
    await batch.commit();
    res.json({ id: reminderId, ...saved });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/reminders/:reminderId
router.delete("/:reminderId", async (req, res, next) => {
  try {
    const { reminderId } = req.params;
    if (!isValidFirestoreDocId(reminderId)) {
      return res.status(400).json({ error: "reminderId ไม่ถูกต้อง" });
    }
    const batch = db.batch();
    batch.delete(remindersCol(req.userId).doc(reminderId));
    batch.set(reminderModeDoc(req.userId), { syncRevision: randomUUID() }, { merge: true });
    await batch.commit();
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

module.exports = router;
module.exports.sanitizeReminderFields = sanitizeReminderFields;
