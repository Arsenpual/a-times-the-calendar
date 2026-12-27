const crypto = require("crypto");
const {
  db: defaultDb,
  calendarAuthDoc: defaultCalendarAuthDoc,
  calendarOAuthStateDoc: defaultCalendarOAuthStateDoc
} = require("../../shared/db/firestore-db.js");

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
// Event access keeps the existing Activity Mode create/edit capability. The
// calendar-list scope lets the read-only AI branch discover the calendars the
// person has chosen to show, without requesting the broader `calendar` scope.
// The read-only drive.metadata scope lets Activity Mode resolve file names of
// attached Google Sheets without reading or modifying file contents.
const CALENDAR_SCOPE = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/youtube",
].join(" ");
const STATE_TTL_MS = 10 * 60 * 1000;
const ACCESS_TOKEN_SAFETY_MARGIN_MS = 60 * 1000;
const MAX_ACCESS_TOKEN_CACHE_ENTRIES = 1000;
const NONCE_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

class CalendarReauthRequiredError extends Error {
  constructor() {
    super("สิทธิ์ Google Calendar ใช้งานไม่ได้แล้ว กรุณาเชื่อมต่อใหม่");
    this.code = "CALENDAR_REAUTH_REQUIRED";
  }
}

function createCalendarOAuthService({
  db = defaultDb,
  calendarAuthDoc = defaultCalendarAuthDoc,
  calendarOAuthStateDoc = defaultCalendarOAuthStateDoc,
  fetchImpl = fetch,
  env = process.env,
  nowFn = () => Date.now()
} = {}) {
  const accessTokenCache = new Map();

  function requiredEnv(name) {
    const value = typeof env[name] === "string" ? env[name].trim() : "";
    if (!value) throw new Error(`ไม่พบ ${name} ใน environment ของ backend`);
    return value;
  }

  function getEncryptionKey() {
    const value = requiredEnv("CALENDAR_TOKEN_ENCRYPTION_KEY");
    const key = Buffer.from(value, "base64");
    if (key.length !== 32) throw new Error("CALENDAR_TOKEN_ENCRYPTION_KEY ต้องเป็น base64 ของ key 32 bytes");
    return key;
  }

  function encrypt(plainText) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return { ciphertext: ciphertext.toString("base64"), iv: iv.toString("base64"), tag: tag.toString("base64") };
  }

  function decrypt(record) {
    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), Buffer.from(record.iv, "base64"));
    decipher.setAuthTag(Buffer.from(record.tag, "base64"));
    return Buffer.concat([decipher.update(Buffer.from(record.ciphertext, "base64")), decipher.final()]).toString("utf8");
  }

  function readCachedAccessToken(userId) {
    const key = String(userId);
    const entry = accessTokenCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= nowFn()) {
      accessTokenCache.delete(key);
      return null;
    }
    return entry.accessToken;
  }

  function writeCachedAccessToken(userId, accessToken, expiresInSeconds) {
    if (!accessToken) return;
    const ttlMs = Math.max(0, (Number(expiresInSeconds) || 3600) * 1000 - ACCESS_TOKEN_SAFETY_MARGIN_MS);
    if (ttlMs <= 0) return;
    const now = nowFn();
    if (accessTokenCache.size >= MAX_ACCESS_TOKEN_CACHE_ENTRIES) {
      for (const [k, v] of accessTokenCache) {
        if (v.expiresAt <= now) accessTokenCache.delete(k);
      }
      if (accessTokenCache.size >= MAX_ACCESS_TOKEN_CACHE_ENTRIES) {
        const oldestKey = accessTokenCache.keys().next().value;
        if (oldestKey !== undefined) accessTokenCache.delete(oldestKey);
      }
    }
    accessTokenCache.set(String(userId), { accessToken, expiresAt: now + ttlMs });
  }

  function clearAccessTokenCache(userId) {
    if (userId === undefined) {
      accessTokenCache.clear();
      return;
    }
    accessTokenCache.delete(String(userId));
  }

  function signState(payload) {
    const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
    const signature = crypto.createHmac("sha256", requiredEnv("GOOGLE_OAUTH_STATE_SECRET")).update(body).digest("base64url");
    return `${body}.${signature}`;
  }

  function verifyState(state) {
    const parts = String(state || "").split(".");
    if (parts.length !== 2) throw new Error("OAuth state ไม่ถูกต้อง");
    const [body, signature] = parts;
    if (!body || !signature) throw new Error("OAuth state ไม่ถูกต้อง");
    const expected = crypto.createHmac("sha256", requiredEnv("GOOGLE_OAUTH_STATE_SECRET")).update(body).digest("base64url");
    // Compare UTF-8 byte lengths (not UTF-16 string.length) before timingSafeEqual
    // so multi-byte UTF-8 input never throws RangeError.
    const signatureBuf = Buffer.from(signature, "utf8");
    const expectedBuf = Buffer.from(expected, "utf8");
    if (signatureBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(signatureBuf, expectedBuf)) {
      throw new Error("OAuth state ไม่ถูกต้อง");
    }
    let payload;
    try {
      payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    } catch {
      throw new Error("OAuth state ไม่ถูกต้อง");
    }
    if (!payload || typeof payload !== "object") throw new Error("OAuth state ไม่ถูกต้อง");
    if (typeof payload.uid !== "string" || !payload.uid) throw new Error("OAuth state ไม่ถูกต้อง");
    if (typeof payload.nonce !== "string" || !NONCE_PATTERN.test(payload.nonce)) throw new Error("OAuth state ไม่ถูกต้อง");
    if (!Number.isFinite(payload.exp) || nowFn() > payload.exp) throw new Error("OAuth state หมดอายุ");
    return payload;
  }

  async function consumeVerifiedState(state) {
    const payload = verifyState(state);
    const ref = calendarOAuthStateDoc(payload.nonce);
    const now = nowFn();
    await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      if (!snap.exists) {
        throw new Error("OAuth state ถูกใช้งานไปแล้วหรือไม่ถูกต้อง");
      }
      const record = snap.data() || {};
      transaction.delete(ref);
      if (String(record.uid || "") !== String(payload.uid) || !Number.isFinite(record.exp) || now > record.exp) {
        throw new Error("OAuth state หมดอายุหรือไม่ถูกต้อง");
      }
    });
    return payload;
  }

  function isConfigured() {
    try {
      requiredEnv("GOOGLE_OAUTH_CLIENT_ID");
      requiredEnv("GOOGLE_OAUTH_CLIENT_SECRET");
      requiredEnv("GOOGLE_OAUTH_REDIRECT_URI");
      requiredEnv("GOOGLE_OAUTH_STATE_SECRET");
      getEncryptionKey();
      return true;
    } catch {
      return false;
    }
  }

  async function createAuthorizationUrl(userId, { loginHint = "", skipAccountSelect = false, purpose } = {}) {
    const redirectUri = requiredEnv("GOOGLE_OAUTH_REDIRECT_URI");
    const nonce = crypto.randomUUID();
    const exp = nowFn() + STATE_TTL_MS;
    await calendarOAuthStateDoc(nonce).set({
      uid: String(userId),
      ...(purpose ? { purpose: String(purpose) } : {}),
      exp,
      createdAt: nowFn()
    });
    const state = signState({
      uid: userId,
      ...(purpose ? { purpose: String(purpose) } : {}),
      exp,
      nonce
    });
    const normalizedHint = String(loginHint || "").trim();
    const promptValue = skipAccountSelect && normalizedHint ? "consent" : "select_account consent";
    const params = new URLSearchParams({
      client_id: requiredEnv("GOOGLE_OAUTH_CLIENT_ID"),
      redirect_uri: redirectUri,
      response_type: "code",
      scope: CALENDAR_SCOPE,
      access_type: "offline",
      prompt: promptValue,
      include_granted_scopes: "true",
      state
    });
    if (normalizedHint) {
      params.set("login_hint", normalizedHint);
    }
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }

  async function createLoginTicket({ uid, customToken = null, googleIdToken = null }) {
    const ticket = crypto.randomUUID();
    const exp = nowFn() + 2 * 60 * 1000;
    await calendarOAuthStateDoc(ticket).set({
      uid: "__ticket__",
      purpose: "login_ticket",
      targetUid: String(uid),
      customToken: customToken ? String(customToken) : null,
      googleIdToken: googleIdToken ? String(googleIdToken) : null,
      exp,
      createdAt: nowFn()
    });
    return ticket;
  }

  async function consumeLoginTicket(ticket) {
    const cleanTicket = String(ticket || "").trim();
    if (!NONCE_PATTERN.test(cleanTicket)) {
      throw new Error("Login ticket ไม่ถูกต้อง");
    }
    const ref = calendarOAuthStateDoc(cleanTicket);
    const now = nowFn();
    let result = null;
    await db.runTransaction(async (transaction) => {
      const snap = await transaction.get(ref);
      if (!snap.exists) {
        throw new Error("Login ticket ถูกใช้งานไปแล้วหรือหมดอายุ");
      }
      const record = snap.data() || {};
      transaction.delete(ref);
      if (record.purpose !== "login_ticket" || !Number.isFinite(record.exp) || now > record.exp) {
        throw new Error("Login ticket หมดอายุหรือไม่ถูกต้อง");
      }
      result = {
        uid: record.targetUid || null,
        customToken: record.customToken || null,
        googleIdToken: record.googleIdToken || null
      };
    });
    return result;
  }

  async function exchangeCode(code) {
    const response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: requiredEnv("GOOGLE_OAUTH_CLIENT_ID"),
        client_secret: requiredEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
        redirect_uri: requiredEnv("GOOGLE_OAUTH_REDIRECT_URI"),
        grant_type: "authorization_code"
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`Google OAuth แลก code ไม่สำเร็จ: ${data.error || response.status}`);
    return data;
  }

  async function storeRefreshToken(userId, tokenResponse) {
    const ref = calendarAuthDoc(userId);
    const previous = await ref.get();
    const refreshToken = tokenResponse.refresh_token || previous.data()?.refreshToken;
    if (!refreshToken) throw new Error("Google ไม่ส่ง refresh token กลับมา — กรุณาอนุญาตสิทธิ์อีกครั้ง");
    const encrypted = tokenResponse.refresh_token ? encrypt(refreshToken) : previous.data().refreshToken;
    await ref.set({
      refreshToken: encrypted,
      connectedAt: new Date(nowFn()).toISOString(),
      status: "connected",
      scope: tokenResponse.scope || CALENDAR_SCOPE,
      tokenType: tokenResponse.token_type || "Bearer",
      updatedAt: new Date(nowFn()).toISOString()
    }, { merge: true });
    clearAccessTokenCache(userId);
    if (tokenResponse.access_token) {
      writeCachedAccessToken(userId, tokenResponse.access_token, tokenResponse.expires_in);
    }
  }

  async function getFreshAccessToken(userId, { bypassCache = false } = {}) {
    if (!bypassCache) {
      const cached = readCachedAccessToken(userId);
      if (cached) return cached;
    }

    const ref = calendarAuthDoc(userId);
    const snapshot = await ref.get();
    const record = snapshot.data();
    if (!record?.refreshToken || record.status !== "connected") {
      clearAccessTokenCache(userId);
      throw new CalendarReauthRequiredError();
    }

    let refreshToken;
    try { refreshToken = decrypt(record.refreshToken); } catch {
      clearAccessTokenCache(userId);
      throw new CalendarReauthRequiredError();
    }
    const response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: requiredEnv("GOOGLE_OAUTH_CLIENT_ID"),
        client_secret: requiredEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
        refresh_token: refreshToken,
        grant_type: "refresh_token"
      })
    });
    let data = {};
    try { data = await response.json(); } catch { data = {}; }
    if (!response.ok || !data.access_token) {
      clearAccessTokenCache(userId);
      const oauthError = String(data?.error || "").toLowerCase();
      const isPermanentRevocation =
        oauthError === "invalid_grant" ||
        oauthError === "unauthorized_client" ||
        (response.status === 400 && !oauthError);
      if (isPermanentRevocation) {
        await ref.set({ status: "needs_reauth", updatedAt: new Date(nowFn()).toISOString() }, { merge: true });
        throw new CalendarReauthRequiredError();
      }
      throw new Error(`Google Calendar token refresh failed (${response.status}${oauthError ? `: ${oauthError}` : ""})`);
    }
    writeCachedAccessToken(userId, data.access_token, data.expires_in);
    return data.access_token;
  }

  async function connectionStatus(userId) {
    const data = (await calendarAuthDoc(userId).get()).data();
    return { connected: data?.status === "connected", needsReauth: data?.status === "needs_reauth" };
  }

  /**
   * Removes the server-held credential for this user's Calendar connection.
   *
   * Google revocation is attempted first, but local deletion deliberately does
   * not depend on that network call succeeding: once the person disconnects,
   * this service must not retain a credential that can access their Calendar.
   */
  async function disconnectCalendar(userId) {
    clearAccessTokenCache(userId);
    const ref = calendarAuthDoc(userId);
    const record = (await ref.get()).data();

    if (record?.refreshToken) {
      try {
        const refreshToken = decrypt(record.refreshToken);
        const response = await fetchImpl(GOOGLE_REVOKE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: refreshToken })
        });
        if (!response.ok) {
          console.warn(`[calendar-oauth] Google token revocation returned ${response.status}; deleting the local credential anyway`);
        }
      } catch (error) {
        // A damaged/expired record cannot be revoked remotely, but it still
        // must be deleted locally. Never include token material in logs.
        console.warn("[calendar-oauth] Google token revocation could not be completed; deleting the local credential anyway:", error.message);
      }
    }

    await ref.delete();
    return { disconnected: true };
  }

  return {
    isConfigured,
    signState,
    createAuthorizationUrl,
    createLoginTicket,
    consumeLoginTicket,
    verifyState,
    consumeVerifiedState,
    exchangeCode,
    storeRefreshToken,
    getFreshAccessToken,
    clearAccessTokenCache,
    connectionStatus,
    disconnectCalendar,
    CalendarReauthRequiredError
  };
}

const defaultService = createCalendarOAuthService();

module.exports = {
  ...defaultService,
  createCalendarOAuthService,
  CalendarReauthRequiredError
};
