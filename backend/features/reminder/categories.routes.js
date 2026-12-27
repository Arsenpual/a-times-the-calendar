const express = require("express");
const { randomUUID } = require("crypto");
const {
  db: defaultDb,
  categoriesCol: defaultCategoriesCol,
  activityCategoriesCol: defaultActivityCategoriesCol,
  lockedActivitiesCol: defaultLockedActivitiesCol,
  ensureDefaultCategoriesForUser: defaultEnsureDefaultCategoriesForUser
} = require("../../shared/db/firestore-db.js");
const { isValidFirestoreDocId, commitBatchInChunks } = require("../../shared/security/validation.js");

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function isValidColor(color) {
  return typeof color === "string" && HEX_COLOR_RE.test(color);
}

const NAME_MAX_LENGTH = 60;

function isValidName(name) {
  return typeof name === "string" && name.trim().length > 0 && name.length <= NAME_MAX_LENGTH;
}

async function hasAnyLockedActivity(db, userId, activityIds, lockedActivitiesCol) {
  if (!activityIds.length) return false;
  const col = lockedActivitiesCol(userId);
  for (let i = 0; i < activityIds.length; i += 100) {
    const chunk = activityIds.slice(i, i + 100);
    const refs = chunk.map((activityId) => col.doc(activityId));
    const docs = typeof db.getAll === "function"
      ? await db.getAll(...refs)
      : await Promise.all(refs.map((ref) => ref.get()));
    if (docs.some((doc) => doc?.exists && doc.data()?.locked !== false)) {
      return true;
    }
  }
  return false;
}

function createCategoriesRouter({
  db = defaultDb,
  categoriesCol = defaultCategoriesCol,
  activityCategoriesCol = defaultActivityCategoriesCol,
  lockedActivitiesCol = defaultLockedActivitiesCol,
  ensureDefaultCategoriesForUser = defaultEnsureDefaultCategoriesForUser
} = {}) {
  const router = express.Router();

  // GET /api/categories — list all life areas ของ user ที่ login อยู่
  router.get("/", async (req, res, next) => {
    try {
      await ensureDefaultCategoriesForUser(req.userId);
      const snapshot = await categoriesCol(req.userId).get();
      const categories = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      res.json(categories);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/categories — create a new life area { name, color }
  router.post("/", async (req, res, next) => {
    try {
      const { name, color } = req.body || {};
      if (!isValidName(name)) {
        return res.status(400).json({ error: `name ต้องเป็น string ไม่ว่างเปล่า ยาวไม่เกิน ${NAME_MAX_LENGTH} ตัวอักษร` });
      }
      if (!isValidColor(color)) {
        return res.status(400).json({ error: "color ต้องเป็น hex สี 6 หลัก เช่น #1557B0" });
      }
      const id = randomUUID();
      const trimmedName = name.trim();
      await categoriesCol(req.userId).doc(id).set({ name: trimmedName, color });
      res.status(201).json({ id, name: trimmedName, color });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/categories/:id — update a life area's name/color
  router.put("/:id", async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสหมวดหมู่ไม่ถูกต้อง" });
      }
      const { name, color } = req.body || {};
      if (name === undefined && color === undefined) {
        return res.status(400).json({ error: "ต้องระบุ name หรือ color อย่างน้อย 1 ฟิลด์" });
      }
      if (name !== undefined && !isValidName(name)) {
        return res.status(400).json({ error: `name ต้องเป็น string ไม่ว่างเปล่า ยาวไม่เกิน ${NAME_MAX_LENGTH} ตัวอักษร` });
      }
      if (color !== undefined && !isValidColor(color)) {
        return res.status(400).json({ error: "color ต้องเป็น hex สี 6 หลัก เช่น #1557B0" });
      }

      const docRef = categoriesCol(req.userId).doc(id);
      const doc = await docRef.get();
      if (!doc.exists) {
        return res.status(404).json({ error: "ไม่พบหมวดหมู่นี้" });
      }

      const updates = {};
      if (name !== undefined) updates.name = name.trim();
      if (color !== undefined) updates.color = color;
      await docRef.update(updates);

      const updated = await docRef.get();
      res.json({ id, ...updated.data() });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/categories/:id — remove a life area
  router.delete("/:id", async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสหมวดหมู่ไม่ถูกต้อง" });
      }
      const docRef = categoriesCol(req.userId).doc(id);
      const doc = await docRef.get();
      if (!doc.exists) {
        return res.status(404).json({ error: "ไม่พบหมวดหมู่นี้" });
      }

      const linkedSnapshot = await activityCategoriesCol(req.userId).where("categoryId", "==", id).get();
      const linkedIds = linkedSnapshot.docs.map((linkedDoc) => linkedDoc.id);
      if (await hasAnyLockedActivity(db, req.userId, linkedIds, lockedActivitiesCol)) {
        return res.status(423).json({
          code: "ACTIVITY_LOCKED",
          error: "ไม่สามารถลบหมวดหมู่นี้ได้ เนื่องจากมีกิจกรรมที่ถูกล็อกไว้ผูกอยู่ — ปลดล็อกกิจกรรมก่อนลบหมวดหมู่"
        });
      }

      const ops = [
        { type: "delete", ref: docRef },
        ...linkedSnapshot.docs.map((linkedDoc) => ({ type: "delete", ref: linkedDoc.ref }))
      ];
      await commitBatchInChunks(db, ops);

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const defaultRouter = createCategoriesRouter();
defaultRouter.createCategoriesRouter = createCategoriesRouter;
module.exports = defaultRouter;
