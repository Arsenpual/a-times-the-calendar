const express = require("express");
const { fcmTokensCol: defaultFcmTokensCol } = require("../../shared/db/firestore-db.js");
const { isValidFirestoreDocId } = require("../../shared/security/validation.js");

const MAX_TOKEN_LENGTH = 500;
const MAX_USER_AGENT_LENGTH = 300;
const MAX_TOKENS_PER_USER = 20;

function isValidToken(token) {
  return typeof token === "string" && token.trim().length > 0 && token.length <= MAX_TOKEN_LENGTH;
}

function tokenDocId(token) {
  return encodeURIComponent(token);
}

function isValidTokenDocId(token) {
  if (!isValidToken(token)) return false;
  return isValidFirestoreDocId(tokenDocId(token), 1500);
}

function createFcmTokensRouter({
  fcmTokensCol = defaultFcmTokensCol,
  maxTokensPerUser = MAX_TOKENS_PER_USER
} = {}) {
  const router = express.Router();

  // POST /api/fcm-tokens — ลงทะเบียน FCM token ของอุปกรณ์/เบราว์เซอร์นี้
  router.post("/", async (req, res, next) => {
    try {
      const { token, userAgent } = req.body || {};
      if (!isValidTokenDocId(token)) {
        return res.status(400).json({ error: `token ไม่ถูกต้อง หรือยาวเกิน ${MAX_TOKEN_LENGTH} ตัวอักษร` });
      }
      if (userAgent !== undefined && (typeof userAgent !== "string" || userAgent.length > MAX_USER_AGENT_LENGTH)) {
        return res.status(400).json({ error: `userAgent ต้องเป็น string ยาวไม่เกิน ${MAX_USER_AGENT_LENGTH} ตัวอักษร` });
      }

      const col = fcmTokensCol(req.userId);
      const docId = tokenDocId(token);
      const existingSnap = await col.get();
      const alreadyRegistered = existingSnap.docs.some((doc) => doc.id === docId);
      if (!alreadyRegistered && existingSnap.docs.length >= maxTokensPerUser) {
        return res.status(400).json({
          code: "FCM_TOKEN_LIMIT_EXCEEDED",
          error: `จำนวนอุปกรณ์ที่ลงทะเบียนแจ้งเตือนครบตามกำหนดสูงสุดแล้ว (${maxTokensPerUser} อุปกรณ์)`
        });
      }

      await col.doc(docId).set({
        token,
        userAgent: userAgent || null,
        updatedAt: Date.now()
      });

      res.status(201).json({ token });
    } catch (err) {
      next(err);
    }
  });

  // DELETE /api/fcm-tokens/:token — เลิกลงทะเบียน token นี้
  router.delete("/:token", async (req, res, next) => {
    try {
      if (!isValidTokenDocId(req.params.token)) {
        return res.status(400).json({ error: "token ไม่ถูกต้อง" });
      }
      await fcmTokensCol(req.userId).doc(tokenDocId(req.params.token)).delete();
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  });

  // GET /api/fcm-tokens — ดู token ทั้งหมดที่ลงทะเบียนไว้ของ user นี้
  router.get("/", async (req, res, next) => {
    try {
      const snapshot = await fcmTokensCol(req.userId).get();
      const tokens = snapshot.docs.map((doc) => doc.data());
      res.json(tokens);
    } catch (err) {
      next(err);
    }
  });

  return router;
}

const defaultRouter = createFcmTokensRouter();
defaultRouter.createFcmTokensRouter = createFcmTokensRouter;
defaultRouter.MAX_TOKENS_PER_USER = MAX_TOKENS_PER_USER;
module.exports = defaultRouter;
