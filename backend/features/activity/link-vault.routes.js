const express = require("express");
const { activityLinkVaultCol: defaultActivityLinkVaultCol } = require("../../shared/db/firestore-db.js");
const { isValidFirestoreDocId, isPlainObject } = require("../../shared/security/validation.js");
const {
  LINK_TITLE_MAX_LENGTH,
  CONTROL_CHAR_RE,
  normalizeAttachmentUrl,
  defaultAttachmentTitleForUrl
} = require("./attachment-links.js");

const MAX_NOTE_LENGTH = 240;
const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 40;
const MAX_DATE_STRING_LENGTH = 64;

function sanitizeLinkVaultItem(body) {
  if (!isPlainObject(body) || !isValidFirestoreDocId(body.linkId)) return null;
  const url = normalizeAttachmentUrl(body.url);
  if (!url) return null;

  const rawTitle = body.title === undefined || body.title === null ? "" : body.title;
  if (typeof rawTitle !== "string" || CONTROL_CHAR_RE.test(rawTitle)) return null;
  const title = rawTitle.trim().slice(0, LINK_TITLE_MAX_LENGTH) || defaultAttachmentTitleForUrl(url);

  const rawNote = body.note === undefined || body.note === null ? "" : body.note;
  if (typeof rawNote !== "string" || CONTROL_CHAR_RE.test(rawNote) || rawNote.length > MAX_NOTE_LENGTH) return null;
  const note = rawNote.trim();

  let tags = [];
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || body.tags.length > MAX_TAGS) return null;
    const seen = new Set();
    for (const rawTag of body.tags) {
      if (typeof rawTag !== "string" || CONTROL_CHAR_RE.test(rawTag)) return null;
      const trimmed = rawTag.trim();
      if (!trimmed || trimmed.length > MAX_TAG_LENGTH) continue;
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      tags.push(trimmed);
    }
  }

  if (
    body.createdAt !== undefined &&
    (typeof body.createdAt !== "string" || body.createdAt.length > MAX_DATE_STRING_LENGTH || Number.isNaN(Date.parse(body.createdAt)))
  ) {
    return null;
  }

  return {
    linkId: body.linkId,
    url,
    title,
    note,
    tags,
    createdAt: typeof body.createdAt === "string" ? body.createdAt : new Date().toISOString()
  };
}

function createLinkVaultRouter({ activityLinkVaultCol = defaultActivityLinkVaultCol } = {}) {
  const router = express.Router();

  router.get("/", async (req, res, next) => {
    try {
      const snapshot = await activityLinkVaultCol(req.userId).orderBy("createdAt", "desc").get();
      const items = [];
      for (const doc of snapshot.docs) {
        const clean = sanitizeLinkVaultItem(doc.data());
        if (clean) items.push(clean);
      }
      res.json(items);
    } catch (error) {
      next(error);
    }
  });

  router.put("/:linkId", async (req, res, next) => {
    try {
      if (!isValidFirestoreDocId(req.params.linkId)) {
        return res.status(400).json({ error: "linkId ไม่ถูกต้อง" });
      }
      if (req.params.linkId !== req.body?.linkId) {
        return res.status(400).json({ error: "linkId ไม่ตรงกับ path" });
      }
      const item = sanitizeLinkVaultItem(req.body);
      if (!item) {
        return res.status(400).json({ error: "ข้อมูลลิ้งค์ไม่ถูกต้อง (กรุณาวาง URL เว็บไซต์ที่ขึ้นต้นด้วย https:// หรือ http://)" });
      }
      await activityLinkVaultCol(req.userId).doc(item.linkId).set(item);
      res.json(item);
    } catch (error) {
      next(error);
    }
  });

  router.delete("/:linkId", async (req, res, next) => {
    try {
      if (!isValidFirestoreDocId(req.params.linkId)) {
        return res.status(400).json({ error: "linkId ไม่ถูกต้อง" });
      }
      await activityLinkVaultCol(req.userId).doc(req.params.linkId).delete();
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  });

  return router;
}

const defaultRouter = createLinkVaultRouter();
defaultRouter.createLinkVaultRouter = createLinkVaultRouter;
defaultRouter.sanitizeLinkVaultItem = sanitizeLinkVaultItem;
module.exports = defaultRouter;
