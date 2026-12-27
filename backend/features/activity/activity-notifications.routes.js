const express = require("express");
const { db, activityNotificationsCol } = require("../../shared/db/firestore-db.js");
const { isValidFirestoreDocId } = require("../../shared/security/validation.js");

const router = express.Router();
const MAX_TITLE_LENGTH = 300;
const MAX_BATCH_DELETE_IDS = 100;

function isValidActivityId(value) {
  return isValidFirestoreDocId(value);
}

function validPayload(body) {
  if (!body || typeof body !== "object") return null;
  if (!isValidActivityId(body.activityId)) return null;
  if (typeof body.title !== "string" || !body.title.trim() || body.title.length > MAX_TITLE_LENGTH) return null;
  if (!Number.isFinite(body.startAt)) return null;
  if (body.endAt !== undefined && body.endAt !== null && !Number.isFinite(body.endAt)) return null;
  if (body.categoryName !== undefined && body.categoryName !== null && (typeof body.categoryName !== "string" || body.categoryName.length > 120)) {
    return null;
  }
  const categoryName = typeof body.categoryName === "string" ? body.categoryName.trim() : "";
  return {
    activityId: body.activityId,
    title: body.title.trim(),
    ...(categoryName ? { categoryName } : { categoryName: null }),
    startAt: body.startAt,
    endAt: body.endAt ?? null
  };
}

// POST /api/activity-notifications/batch-delete — ลบ mirror แจ้งเตือนหลายรายการ
// ในคำขอเดียว (ใช้ตอนลบกิจกรรมทำซ้ำทั้งชุดเพื่อลดจำนวน mutation request).
router.post("/batch-delete", async (req, res, next) => {
  try {
    const rawIds = req.body?.activityIds;
    if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > MAX_BATCH_DELETE_IDS) {
      return res.status(400).json({ error: `activityIds ต้องเป็นรายการความยาว 1 ถึง ${MAX_BATCH_DELETE_IDS} รายการ` });
    }
    const uniqueIds = [];
    const seen = new Set();
    for (const id of rawIds) {
      if (!isValidActivityId(id)) {
        return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
      }
      if (!seen.has(id)) {
        seen.add(id);
        uniqueIds.push(id);
      }
    }
    const col = activityNotificationsCol(req.userId);
    const batch = db.batch();
    for (const id of uniqueIds) {
      batch.delete(col.doc(id));
    }
    await batch.commit();
    res.json({ deleted: uniqueIds.length });
  } catch (error) {
    next(error);
  }
});

// PUT /api/activity-notifications/:activityId — upsert mirror หลัง Google
// Calendar save สำเร็จเท่านั้น; past activity จะไม่ถูก arm ให้แจ้งย้อนหลัง.
router.put("/:activityId", async (req, res, next) => {
  try {
    const payload = validPayload(req.body);
    if (!payload || payload.activityId !== req.params.activityId) {
      return res.status(400).json({ error: "ข้อมูลแจ้งเตือนกิจกรรมไม่ถูกต้อง" });
    }
    const enabled = payload.startAt > Date.now();
    const data = {
      ...payload,
      type: "activity-notification",
      enabled,
      nextDueAt: enabled ? payload.startAt : null,
      updatedAt: Date.now()
    };
    await activityNotificationsCol(req.userId).doc(payload.activityId).set(data, { merge: true });
    res.json({ id: payload.activityId, ...data });
  } catch (error) {
    next(error);
  }
});

router.delete("/:activityId", async (req, res, next) => {
  try {
    if (!isValidActivityId(req.params.activityId)) {
      return res.status(400).json({ error: "รหัสกิจกรรมไม่ถูกต้อง" });
    }
    await activityNotificationsCol(req.userId).doc(req.params.activityId).delete();
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

module.exports = router;
