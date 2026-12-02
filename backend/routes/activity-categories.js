const express = require("express");
const {
  categoriesCol: defaultCategoriesCol,
  activityCategoriesCol: defaultActivityCategoriesCol,
  activityTagsCol: defaultActivityTagsCol,
  lockedActivitiesCol: defaultLockedActivitiesCol
} = require("../lib/firestore-db.js");
const { isValidFirestoreDocId, normalizeActivityId, isActivityLocked } = require("../lib/validation.js");

function normalizeId(activityId) {
  return normalizeActivityId(activityId);
}

// Tag เดียวต้องไม่ว่างเปล่าและไม่ยาวเกินไป (กันพิมพ์มั่ว/วางข้อความยาวทั้งก้อน
// มาเป็น "1 tag" โดยไม่ตั้งใจ) — trim ให้แล้วก่อนเช็คความยาว ค่าจำกัดกว้าง
// พอสำหรับ free-text tag ทั่วไปแต่ไม่กว้างจนกลายเป็นช่องโน้ตที่สอง
const TAG_MAX_LENGTH = 40;
const TAGS_MAX_COUNT = 20;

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
  lockedActivitiesCol = defaultLockedActivitiesCol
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
module.exports = defaultRouter;
