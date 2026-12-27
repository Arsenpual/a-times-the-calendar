const express = require("express");
const {
  auth: defaultAdminAuth,
  isFirebaseAdminConfigured: defaultIsFirebaseAdminConfigured,
} = require("../../shared/db/firestore-db.js");
const {
  isConfigured: defaultIsConfigured,
  createAuthorizationUrl: defaultCreateAuthorizationUrl,
  createLoginTicket: defaultCreateLoginTicket,
  consumeLoginTicket: defaultConsumeLoginTicket,
  consumeVerifiedState: defaultConsumeVerifiedState,
  exchangeCode: defaultExchangeCode,
  storeRefreshToken: defaultStoreRefreshToken,
  connectionStatus: defaultConnectionStatus,
  disconnectCalendar: defaultDisconnectCalendar
} = require("./calendar-oauth.js");
const {
  storeRefreshToken: defaultStoreCozyRefreshToken
} = require("../cozy-desk/cozy-google-oauth.js");

const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";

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
  isConfigured = defaultIsConfigured,
  createAuthorizationUrl = defaultCreateAuthorizationUrl,
  createLoginTicket = defaultCreateLoginTicket,
  consumeLoginTicket = defaultConsumeLoginTicket,
  consumeVerifiedState = defaultConsumeVerifiedState,
  exchangeCode = defaultExchangeCode,
  storeRefreshToken = defaultStoreRefreshToken,
  storeCozyRefreshToken = defaultStoreCozyRefreshToken,
  connectionStatus = defaultConnectionStatus,
  disconnectCalendar = defaultDisconnectCalendar,
  adminAuth = defaultAdminAuth,
  isFirebaseAdminConfigured = defaultIsFirebaseAdminConfigured,
  fetchImpl = fetch,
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

  async function startUnifiedLogin(req, res) {
    try {
      if (!isConfigured() || !isFirebaseAdminConfigured) {
        return res.json({ configured: false });
      }
      const authorizationUrl = await createAuthorizationUrl("__pending__", {
        purpose: "unified_login"
      });
      return res.json({ configured: true, authorizationUrl });
    } catch (error) {
      console.error("[calendar-oauth] startUnifiedLogin ล้มเหลว:", sanitizeLogToken(error.message, 240));
      return res.json({ configured: false });
    }
  }

  async function exchangeLoginTicket(req, res) {
    try {
      const ticket = req.body?.ticket;
      if (!ticket || typeof ticket !== "string") {
        return res.status(400).json({ error: "ไม่พบ login ticket" });
      }
      const result = await consumeLoginTicket(ticket);
      return res.json(result);
    } catch (error) {
      return res.status(400).json({ error: sanitizeLogToken(error.message, 160) || "ไม่สามารถยืนยันการเข้าสู่ระบบได้" });
    }
  }

  async function resolveFirebaseUidFromTokenResponse(tokenResponse) {
    if (!tokenResponse?.access_token) {
      throw new Error("Google OAuth ไม่ได้ส่ง access_token");
    }
    const profileRes = await fetchImpl(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokenResponse.access_token}` },
      signal: AbortSignal.timeout(8000)
    });
    if (!profileRes.ok) {
      throw new Error(`ไม่สามารถอ่านโปรไฟล์ Google ได้ (${profileRes.status})`);
    }
    const profile = await profileRes.json();
    const email = typeof profile.email === "string" ? profile.email.trim() : "";
    if (!email || profile.verified_email === false) {
      throw new Error("บัญชี Google นี้ยังไม่ได้ยืนยันอีเมล");
    }
    let userRecord;
    try {
      userRecord = await adminAuth.getUserByEmail(email);
    } catch (err) {
      if (err?.code !== "auth/user-not-found") {
        throw err;
      }
      userRecord = await adminAuth.createUser({
        email,
        emailVerified: true,
        ...(typeof profile.name === "string" && profile.name.trim() ? { displayName: profile.name.trim() } : {}),
        ...(typeof profile.picture === "string" && profile.picture.trim() ? { photoURL: profile.picture.trim() } : {})
      });
    }
    return userRecord.uid;
  }

  async function callback(req, res) {
    const baseUrl = parseValidFrontendUrl(env.FRONTEND_URL);
    if (!baseUrl) {
      console.error("[calendar-oauth] callback ล้มเหลว: ไม่พบหรือค่า FRONTEND_URL ไม่ถูกต้อง");
      return res.status(503).json({ error: "ระบบยังไม่ได้ตั้งค่า FRONTEND_URL สำหรับรับผล OAuth" });
    }
    const redirectWithStatus = (connected, purpose = null, loginTicket = null) => {
      const target = new URL(baseUrl.toString());
      if (purpose === "unified_login") {
        if (connected && loginTicket) {
          target.searchParams.set("login-ticket", loginTicket);
        } else {
          target.searchParams.set("login-error", "1");
        }
      } else {
        target.searchParams.set(purpose === "cozy" ? "cozy-google-connected" : "calendar-connected", connected ? "1" : "0");
      }
      return res.redirect(target.toString());
    };
    let purpose = null;
    try {
      if (req.query.error) throw new Error(`Google OAuth ถูกยกเลิก: ${sanitizeLogToken(req.query.error)}`);
      const verifiedState = await consumeVerifiedState(req.query.state);
      purpose = verifiedState.purpose || null;
      if (!req.query.code || typeof req.query.code !== "string") {
        throw new Error("Google OAuth ไม่ได้ส่ง authorization code");
      }
      const tokenResponse = await exchangeCode(req.query.code);
      if (purpose === "unified_login") {
        const resolvedUid = await resolveFirebaseUidFromTokenResponse(tokenResponse);
        await storeRefreshToken(resolvedUid, tokenResponse);
        try {
          await storeCozyRefreshToken(resolvedUid, tokenResponse);
        } catch {
          // Best-effort sync for Cozy Desk
        }
        let customToken = null;
        try {
          customToken = await adminAuth.createCustomToken(resolvedUid);
        } catch (err) {
          console.warn("[calendar-oauth] createCustomToken unavailable, falling back to googleIdToken:", sanitizeLogToken(err?.message, 120));
        }
        const ticket = await createLoginTicket({
          uid: resolvedUid,
          customToken,
          googleIdToken: tokenResponse.id_token || null
        });
        return redirectWithStatus(true, purpose, ticket);
      }

      const { uid } = verifiedState;
      if (purpose === "cozy") {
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
      return redirectWithStatus(true, purpose);
    } catch (error) {
      console.error("[calendar-oauth] callback ล้มเหลว:", sanitizeLogToken(error.message, 240));
      return redirectWithStatus(false, purpose);
    }
  }

  router.callback = callback;
  router.startUnifiedLogin = startUnifiedLogin;
  router.exchangeLoginTicket = exchangeLoginTicket;
  return router;
}

const defaultRouter = createCalendarAuthHandlers();
defaultRouter.createCalendarAuthHandlers = createCalendarAuthHandlers;
defaultRouter.parseValidFrontendUrl = parseValidFrontendUrl;
module.exports = defaultRouter;
