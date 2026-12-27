const crypto = require("crypto");
const {
  db: defaultDb,
  cozyGoogleAuthDoc: defaultCozyGoogleAuthDoc,
  calendarOAuthStateDoc: defaultCalendarOAuthStateDoc,
} = require("../../shared/db/firestore-db.js");

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const GOOGLE_USERINFO_URL = "https://www.googleapis.com/oauth2/v2/userinfo";

const COZY_GOOGLE_SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/youtube",
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/gmail.readonly",
].join(" ");

const STATE_TTL_MS = 10 * 60 * 1000;
const ACCESS_TOKEN_SAFETY_MARGIN_MS = 60 * 1000;
const MAX_ACCESS_TOKEN_CACHE_ENTRIES = 1000;
const NONCE_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

function createCozyGoogleOAuthService({
  db = defaultDb,
  cozyGoogleAuthDoc = defaultCozyGoogleAuthDoc,
  calendarOAuthStateDoc = defaultCalendarOAuthStateDoc,
  fetchImpl = fetch,
  env = process.env,
  nowFn = () => Date.now(),
} = {}) {
  const accessTokenCache = new Map();

  function requiredEnv(name) {
    const value = typeof env[name] === "string" ? env[name].trim() : "";
    if (!value) throw new Error(`ไม่พบ ${name} ใน environment ของ backend`);
    return value;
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

  function getEncryptionKey() {
    const value = requiredEnv("CALENDAR_TOKEN_ENCRYPTION_KEY");
    const key = Buffer.from(value, "base64");
    if (key.length !== 32) {
      throw new Error("CALENDAR_TOKEN_ENCRYPTION_KEY ต้องเป็น base64 ของ key 32 bytes");
    }
    return key;
  }

  function encrypt(plainText) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
    const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      ciphertext: ciphertext.toString("base64"),
      iv: iv.toString("base64"),
      tag: tag.toString("base64"),
    };
  }

  function decrypt(record) {
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getEncryptionKey(),
      Buffer.from(record.iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(record.tag, "base64"));
    return Buffer.concat([
      decipher.update(Buffer.from(record.ciphertext, "base64")),
      decipher.final(),
    ]).toString("utf8");
  }

  function readCachedAccessToken(userId) {
    const key = String(userId);
    const entry = accessTokenCache.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= nowFn()) {
      accessTokenCache.delete(key);
      return null;
    }
    return entry;
  }

  function writeCachedAccessToken(userId, accessToken, expiresInSeconds) {
    if (!accessToken) return;
    const ttlMs = Math.max(
      0,
      (Number(expiresInSeconds) || 3600) * 1000 - ACCESS_TOKEN_SAFETY_MARGIN_MS
    );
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
    accessTokenCache.set(String(userId), {
      accessToken,
      expiresAt: now + ttlMs,
    });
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
    const signature = crypto
      .createHmac("sha256", requiredEnv("GOOGLE_OAUTH_STATE_SECRET"))
      .update(body)
      .digest("base64url");
    return `${body}.${signature}`;
  }

  async function createAuthorizationUrl(userId, { loginHint = "" } = {}) {
    const redirectUri = requiredEnv("GOOGLE_OAUTH_REDIRECT_URI");
    const nonce = crypto.randomUUID();
    const exp = nowFn() + STATE_TTL_MS;
    await calendarOAuthStateDoc(nonce).set({
      uid: String(userId),
      purpose: "cozy",
      exp,
      createdAt: nowFn(),
    });
    const state = signState({ uid: String(userId), purpose: "cozy", exp, nonce });
    const params = new URLSearchParams({
      client_id: requiredEnv("GOOGLE_OAUTH_CLIENT_ID"),
      redirect_uri: redirectUri,
      response_type: "code",
      scope: COZY_GOOGLE_SCOPES,
      access_type: "offline",
      prompt: "select_account consent",
      include_granted_scopes: "true",
      state,
    });
    const normalizedHint = String(loginHint || "").trim();
    if (normalizedHint) {
      params.set("login_hint", normalizedHint);
    }
    return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
  }

  async function fetchGoogleProfile(accessToken) {
    if (!accessToken) return {};
    try {
      const res = await fetchImpl(GOOGLE_USERINFO_URL, {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) return {};
      const data = await res.json();
      return {
        email: typeof data.email === "string" ? data.email : null,
        displayName: typeof data.name === "string" ? data.name : null,
        photoURL: typeof data.picture === "string" ? data.picture : null,
      };
    } catch {
      return {};
    }
  }

  async function storeRefreshToken(userId, tokenResponse) {
    const ref = cozyGoogleAuthDoc(userId);
    const previous = await ref.get();
    const refreshToken = tokenResponse.refresh_token || previous.data()?.refreshToken;
    if (!refreshToken) {
      throw new Error("Google ไม่ส่ง refresh token กลับมา — กรุณาอนุญาตสิทธิ์อีกครั้ง");
    }
    const encrypted = tokenResponse.refresh_token
      ? encrypt(refreshToken)
      : previous.data().refreshToken;
    const profile = await fetchGoogleProfile(tokenResponse.access_token);
    await ref.set(
      {
        refreshToken: encrypted,
        connectedAt: new Date(nowFn()).toISOString(),
        status: "connected",
        scope: tokenResponse.scope || COZY_GOOGLE_SCOPES,
        tokenType: tokenResponse.token_type || "Bearer",
        email: profile.email ?? previous.data()?.email ?? null,
        displayName: profile.displayName ?? previous.data()?.displayName ?? null,
        photoURL: profile.photoURL ?? previous.data()?.photoURL ?? null,
        updatedAt: new Date(nowFn()).toISOString(),
      },
      { merge: true }
    );
    clearAccessTokenCache(userId);
    if (tokenResponse.access_token) {
      writeCachedAccessToken(userId, tokenResponse.access_token, tokenResponse.expires_in);
    }
  }

  async function getFreshAccessTokenResult(userId, { bypassCache = false } = {}) {
    const ref = cozyGoogleAuthDoc(userId);
    const snapshot = await ref.get();
    const record = snapshot.data();

    if (!record?.refreshToken || record.status !== "connected") {
      clearAccessTokenCache(userId);
      return {
        connected: false,
        needsReauth: record?.status === "needs_reauth",
        accessToken: null,
        expiresInSeconds: 0,
        email: record?.email ?? null,
        displayName: record?.displayName ?? null,
        photoURL: record?.photoURL ?? null,
      };
    }

    if (!bypassCache) {
      const cached = readCachedAccessToken(userId);
      if (cached) {
        return {
          connected: true,
          needsReauth: false,
          accessToken: cached.accessToken,
          expiresInSeconds: Math.max(60, Math.floor((cached.expiresAt - nowFn()) / 1000)),
          scope: record.scope ?? null,
          email: record.email ?? null,
          displayName: record.displayName ?? null,
          photoURL: record.photoURL ?? null,
        };
      }
    }

    let refreshToken;
    try {
      refreshToken = decrypt(record.refreshToken);
    } catch {
      clearAccessTokenCache(userId);
      return {
        connected: false,
        needsReauth: true,
        accessToken: null,
        expiresInSeconds: 0,
        email: record.email ?? null,
        displayName: record.displayName ?? null,
        photoURL: record.photoURL ?? null,
      };
    }

    const response = await fetchImpl(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: requiredEnv("GOOGLE_OAUTH_CLIENT_ID"),
        client_secret: requiredEnv("GOOGLE_OAUTH_CLIENT_SECRET"),
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
    });
    const data = await response.json();
    if (!response.ok || !data.access_token) {
      clearAccessTokenCache(userId);
      await ref.set(
        { status: "needs_reauth", updatedAt: new Date(nowFn()).toISOString() },
        { merge: true }
      );
      return {
        connected: false,
        needsReauth: true,
        accessToken: null,
        expiresInSeconds: 0,
        email: record.email ?? null,
        displayName: record.displayName ?? null,
        photoURL: record.photoURL ?? null,
      };
    }

    const grantedScope =
      typeof data.scope === "string" && data.scope.trim() ? data.scope.trim() : record.scope ?? null;
    if (grantedScope && grantedScope !== record.scope) {
      await ref.set(
        { scope: grantedScope, updatedAt: new Date(nowFn()).toISOString() },
        { merge: true }
      );
    }

    writeCachedAccessToken(userId, data.access_token, data.expires_in);
    return {
      connected: true,
      needsReauth: false,
      accessToken: data.access_token,
      expiresInSeconds: Number(data.expires_in) || 3600,
      scope: grantedScope,
      email: record.email ?? null,
      displayName: record.displayName ?? null,
      photoURL: record.photoURL ?? null,
    };
  }

  async function connectionStatus(userId) {
    const data = (await cozyGoogleAuthDoc(userId).get()).data();
    return {
      configured: isConfigured(),
      connected: data?.status === "connected",
      needsReauth: data?.status === "needs_reauth",
      email: data?.email ?? null,
      displayName: data?.displayName ?? null,
      photoURL: data?.photoURL ?? null,
    };
  }

  async function disconnectCozyGoogle(userId) {
    const ref = cozyGoogleAuthDoc(userId);
    const snapshot = await ref.get();
    const record = snapshot.data();
    if (record?.refreshToken) {
      try {
        const token = decrypt(record.refreshToken);
        await fetchImpl(GOOGLE_REVOKE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }),
        });
      } catch {
        // Best effort revoke
      }
    }
    await ref.delete();
    clearAccessTokenCache(userId);
    return { connected: false, needsReauth: false };
  }

  return {
    isConfigured,
    createAuthorizationUrl,
    storeRefreshToken,
    getFreshAccessTokenResult,
    connectionStatus,
    disconnectCozyGoogle,
    clearAccessTokenCache,
  };
}

const defaultService = createCozyGoogleOAuthService();
module.exports = {
  ...defaultService,
  createCozyGoogleOAuthService,
  COZY_GOOGLE_SCOPES,
};
