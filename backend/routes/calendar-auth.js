const express = require("express");
const {
  createAuthorizationUrl: defaultCreateAuthorizationUrl,
  consumeVerifiedState: defaultConsumeVerifiedState,
  exchangeCode: defaultExchangeCode,
  storeRefreshToken: defaultStoreRefreshToken,
  connectionStatus: defaultConnectionStatus,
  disconnectCalendar: defaultDisconnectCalendar
} = require("../lib/calendar-oauth.js");
const {
  storeRefreshToken: defaultStoreCozyRefreshToken
} = require("../lib/cozy-google-oauth.js");

function parseValidFrontendUrl(raw) {
  const value = String(raw || "").trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    const isHttps = url.protocol === "https:";
    const isLocalHttp = url.protocol === "http:" && (url.hostname === "localhost" || url.hostname === "127.0.0.1");
    if (!isHttps && !isLocalHttp) return null;
    return url;
  } catch {
    return null;
  }
}

function sanitizeLogToken(raw, maxLen = 120) {
  return String(raw || "").replace(/[\x00-\x1f\x7f]/g, " ").trim().slice(0, maxLen);
}

function createCalendarAuthHandlers({
  createAuthorizationUrl = defaultCreateAuthorizationUrl,
  consumeVerifiedState = defaultConsumeVerifiedState,
  exchangeCode = defaultExchangeCode,
  storeRefreshToken = defaultStoreRefreshToken,
  storeCozyRefreshToken = defaultStoreCozyRefreshToken,
  connectionStatus = defaultConnectionStatus,
  disconnectCalendar = defaultDisconnectCalendar,
  env = process.env
} = {}) {
  const router = express.Router();

  router.get("/status", async (req, res, next) => {
    try { res.json(await connectionStatus(req.userId)); } catch (error) { next(error); }
  });

  // Frontend เรียก endpoint นี้พร้อม Firebase ID token แล้วนำ URL ที่ได้ไป
  // redirect เอง จึงไม่ต้องยอมรับ bearer token ใน Google callback URL.
  router.post("/authorization-url", async (req, res, next) => {
    try {
      res.json({
        authorizationUrl: await createAuthorizationUrl(req.userId, {
          loginHint: req.userEmail,
          skipAccountSelect: req.body?.skipAccountSelect === true
        })
      });
    } catch (error) { next(error); }
  });

  // Lets a person stop this service from retaining their Calendar refresh
  // token without having to visit a separate Google Account page.
  router.delete("/connection", async (req, res, next) => {
    try { res.json(await disconnectCalendar(req.userId)); } catch (error) { next(error); }
  });

  async function callback(req, res) {
    const baseUrl = parseValidFrontendUrl(env.FRONTEND_URL);
    if (!baseUrl) {
      console.error("[calendar-oauth] callback ล้มเหลว: ไม่พบหรือค่า FRONTEND_URL ไม่ถูกต้อง");
      return res.status(503).json({ error: "ระบบยังไม่ได้ตั้งค่า FRONTEND_URL สำหรับรับผล OAuth" });
    }
    const redirectWithStatus = (connected, isCozy = false) => {
      const target = new URL(baseUrl.toString());
      target.searchParams.set(isCozy ? "cozy-google-connected" : "calendar-connected", connected ? "1" : "0");
      return res.redirect(target.toString());
    };
    let isCozy = false;
    try {
      if (req.query.error) throw new Error(`Google OAuth ถูกยกเลิก: ${sanitizeLogToken(req.query.error)}`);
      const verifiedState = await consumeVerifiedState(req.query.state);
      const { uid, purpose } = verifiedState;
      isCozy = purpose === "cozy";
      if (!req.query.code || typeof req.query.code !== "string") {
        throw new Error("Google OAuth ไม่ได้ส่ง authorization code");
      }
      const tokenResponse = await exchangeCode(req.query.code);
      if (isCozy) {
        await storeCozyRefreshToken(uid, tokenResponse);
        try {
          await storeRefreshToken(uid, tokenResponse);
        } catch {
          // Best-effort sync for Calendar when connecting from Cozy Desk
        }
      } else {
        await storeRefreshToken(uid, tokenResponse);
        try {
          await storeCozyRefreshToken(uid, tokenResponse);
        } catch {
          // Best-effort sync for Cozy Desk when connecting from Calendar
        }
      }
      return redirectWithStatus(true, isCozy);
    } catch (error) {
      console.error("[calendar-oauth] callback ล้มเหลว:", sanitizeLogToken(error.message, 240));
      return redirectWithStatus(false, isCozy);
    }
  }

  router.callback = callback;
  return router;
}

const defaultRouter = createCalendarAuthHandlers();
defaultRouter.createCalendarAuthHandlers = createCalendarAuthHandlers;
defaultRouter.parseValidFrontendUrl = parseValidFrontendUrl;
module.exports = defaultRouter;
