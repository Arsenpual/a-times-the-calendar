const express = require("express");
const { activityArchiveCol: defaultActivityArchiveCol } = require("../../shared/db/firestore-db.js");
const { isValidFirestoreDocId, isPlainObject } = require("../../shared/security/validation.js");

const MAX_TITLE_LENGTH = 300;
const MAX_TAGS = 30;
const MAX_TAG_LENGTH = 80;
const MAX_CALENDAR_ID_LENGTH = 200;
const MAX_DATE_STRING_LENGTH = 64;
const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

function sanitizeArchiveItem(body) {
  if (!isPlainObject(body) || !isValidFirestoreDocId(body.archiveId)) return null;
  if (typeof body.title !== "string" || !body.title.trim() || body.title.length > MAX_TITLE_LENGTH) return null;
  if (body.calendarId !== null && body.calendarId !== undefined && (typeof body.calendarId !== "string" || body.calendarId.length > MAX_CALENDAR_ID_LENGTH)) return null;
  if (body.start !== null && body.start !== undefined && (typeof body.start !== "string" || body.start.length > MAX_DATE_STRING_LENGTH)) return null;
  if (body.end !== null && body.end !== undefined && (typeof body.end !== "string" || body.end.length > MAX_DATE_STRING_LENGTH)) return null;
  if (body.categoryId !== null && body.categoryId !== undefined && (body.categoryId !== "" && !isValidFirestoreDocId(body.categoryId, 200))) return null;
  if (body.tags !== undefined && (!Array.isArray(body.tags) || body.tags.length > MAX_TAGS || !body.tags.every((tag) => typeof tag === "string" && tag.length <= MAX_TAG_LENGTH))) return null;
  if (body.color !== undefined && body.color !== null && (typeof body.color !== "string" || !HEX_COLOR_RE.test(body.color))) return null;
  if (body.archivedAt !== undefined && (typeof body.archivedAt !== "string" || body.archivedAt.length > MAX_DATE_STRING_LENGTH || Number.isNaN(Date.parse(body.archivedAt)))) return null;
  if (body.isDraft !== undefined && typeof body.isDraft !== "boolean") return null;
  return {
    archiveId: body.archiveId,
    calendarId: body.calendarId || null,
    title: body.title.trim(),
    start: body.start || null,
    end: body.end || null,
    categoryId: body.categoryId || null,
    tags: body.tags || [],
    color: typeof body.color === "string" ? body.color : "#5f6368",
    isDraft: Boolean(body.isDraft),
    archivedAt: typeof body.archivedAt === "string" ? body.archivedAt : new Date().toISOString(),
    durationUnit: body.durationUnit === "day" ? "day" : "hour"
  };
}

function createActivityArchiveRouter({ activityArchiveCol = defaultActivityArchiveCol } = {}) {
  const router = express.Router();

  router.get("/", async (req, res, next) => {
    try {
      const snapshot = await activityArchiveCol(req.userId).orderBy("archivedAt", "desc").get();
      res.json(snapshot.docs.map((doc) => doc.data()));
    } catch (error) { next(error); }
  });

  router.put("/:archiveId", async (req, res, next) => {
    try {
      if (!isValidFirestoreDocId(req.params.archiveId)) {
        return res.status(400).json({ error: "archiveId ไม่ถูกต้อง" });
      }
      if (req.params.archiveId !== req.body?.archiveId) return res.status(400).json({ error: "archiveId ไม่ตรงกับ path" });
      const item = sanitizeArchiveItem(req.body);
      if (!item) return res.status(400).json({ error: "ข้อมูลคลังกิจกรรมไม่ถูกต้อง" });
      await activityArchiveCol(req.userId).doc(item.archiveId).set(item);
      res.json(item);
    } catch (error) { next(error); }
  });

  router.delete("/:archiveId", async (req, res, next) => {
    try {
      if (!isValidFirestoreDocId(req.params.archiveId)) return res.status(400).json({ error: "archiveId ไม่ถูกต้อง" });
      await activityArchiveCol(req.userId).doc(req.params.archiveId).delete();
      res.status(204).send();
    } catch (error) { next(error); }
  });

  return router;
}

const defaultRouter = createActivityArchiveRouter();
defaultRouter.createActivityArchiveRouter = createActivityArchiveRouter;
defaultRouter.sanitizeArchiveItem = sanitizeArchiveItem;
module.exports = defaultRouter;
