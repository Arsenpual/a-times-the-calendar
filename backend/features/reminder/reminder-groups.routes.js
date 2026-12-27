const express = require("express");
const { randomUUID } = require("crypto");
const {
  db: defaultDb,
  reminderGroupsCol: defaultReminderGroupsCol,
  remindersCol: defaultRemindersCol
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

function createReminderGroupsRouter({
  db = defaultDb,
  reminderGroupsCol = defaultReminderGroupsCol,
  remindersCol = defaultRemindersCol
} = {}) {
  const router = express.Router();

  // GET /api/reminder-groups — รายการกลุ่มทั้งหมดของ user ที่ login อยู่
  router.get("/", async (req, res, next) => {
    try {
      const snapshot = await reminderGroupsCol(req.userId).get();
      const groups = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      res.json(groups);
    } catch (err) {
      next(err);
    }
  });

  // POST /api/reminder-groups — สร้างกลุ่มใหม่ { name, color }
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
      await reminderGroupsCol(req.userId).doc(id).set({ name: trimmedName, color });
      res.status(201).json({ id, name: trimmedName, color });
    } catch (err) {
      next(err);
    }
  });

  // PUT /api/reminder-groups/:id — แก้ไขชื่อ/สีกลุ่ม
  router.put("/:id", async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกลุ่มไม่ถูกต้อง" });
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

      const docRef = reminderGroupsCol(req.userId).doc(id);
      const doc = await docRef.get();
      if (!doc.exists) {
        return res.status(404).json({ error: "ไม่พบกลุ่มนี้" });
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

  // DELETE /api/reminder-groups/:id — ลบกลุ่มและล้าง groupId บน reminder ที่ผูกไว้
  router.delete("/:id", async (req, res, next) => {
    try {
      const { id } = req.params;
      if (!isValidFirestoreDocId(id)) {
        return res.status(400).json({ error: "รหัสกลุ่มไม่ถูกต้อง" });
      }
      const docRef = reminderGroupsCol(req.userId).doc(id);
      const doc = await docRef.get();
      if (!doc.exists) {
        return res.status(404).json({ error: "ไม่พบกลุ่มนี้" });
      }

      const linkedSnapshot = await remindersCol(req.userId).where("groupId", "==", id).get();
      const ops = [
        { type: "delete", ref: docRef },
        ...linkedSnapshot.docs.map((linkedDoc) => ({ type: "update", ref: linkedDoc.ref, data: { groupId: null } }))
      ];
      await commitBatchInChunks(db, ops);

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const defaultRouter = createReminderGroupsRouter();
defaultRouter.createReminderGroupsRouter = createReminderGroupsRouter;
module.exports = defaultRouter;
