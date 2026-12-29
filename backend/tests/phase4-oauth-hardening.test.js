const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {
  CALENDAR_SCOPE,
  createCalendarOAuthService,
  CalendarReauthRequiredError
} = require("../features/calendar/calendar-oauth.js");
const { COZY_GOOGLE_SCOPES } = require("../features/cozy-desk/cozy-google-oauth.js");
const { createCozyDeskRouter } = require("../features/cozy-desk/cozy-desk.routes.js");
const { createCalendarAuthHandlers, parseValidFrontendUrl } = require("../features/calendar/calendar-auth.routes.js");

function makeTestEnv() {
  return {
    GOOGLE_OAUTH_CLIENT_ID: "test-client-id",
    GOOGLE_OAUTH_CLIENT_SECRET: "test-client-secret",
    GOOGLE_OAUTH_REDIRECT_URI: "https://api.example.com/oauth/google/calendar/callback",
    GOOGLE_OAUTH_STATE_SECRET: crypto.randomBytes(32).toString("base64url"),
    CALENDAR_TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString("base64"),
    FRONTEND_URL: "https://timesapp.online/"
  };
}

function makeOAuthStores() {
  const authDocs = new Map();
  const stateDocs = new Map();

  const makeRef = (map, key) => ({
    __map: map,
    __key: String(key),
    async get() {
      const data = map.get(String(key));
      return { exists: data !== undefined, data: () => (data ? { ...data } : undefined) };
    },
    async set(data, opts) {
      if (opts?.merge && map.has(String(key))) {
        map.set(String(key), { ...map.get(String(key)), ...data });
      } else {
        map.set(String(key), { ...data });
      }
    },
    async delete() {
      map.delete(String(key));
    }
  });

  const db = {
    async runTransaction(fn) {
      const tx = {
        async get(ref) { return ref.get(); },
        delete(ref) { ref.__map.delete(ref.__key); },
        set(ref, data, opts) { return ref.set(data, opts); }
      };
      return fn(tx);
    }
  };

  return {
    authDocs,
    stateDocs,
    db,
    calendarAuthDoc: (uid) => makeRef(authDocs, uid),
    calendarOAuthStateDoc: (nonce) => makeRef(stateDocs, nonce)
  };
}

test("Phase 4 / SEC-14: OAuth state nonce is single-use and rejects replay on second attempt", async () => {
  const env = makeTestEnv();
  const stores = makeOAuthStores();
  const service = createCalendarOAuthService({
    db: stores.db,
    calendarAuthDoc: stores.calendarAuthDoc,
    calendarOAuthStateDoc: stores.calendarOAuthStateDoc,
    env
  });

  const authUrl = await service.createAuthorizationUrl("user-alpha");
  const parsed = new URL(authUrl);
  const state = parsed.searchParams.get("state");
  assert.ok(state);
  assert.equal(stores.stateDocs.size, 1);

  // First consumption succeeds and deletes the nonce from Firestore
  const payload = await service.consumeVerifiedState(state);
  assert.equal(payload.uid, "user-alpha");
  assert.equal(stores.stateDocs.size, 0);

  // Replaying the exact same state a second time MUST fail
  await assert.rejects(
    () => service.consumeVerifiedState(state),
    /ถูกใช้งานไปแล้วหรือไม่ถูกต้อง/
  );
});

test("Phase 4 / SEC-14: verifyState compares UTF-8 Buffer length and never throws RangeError on multi-byte signatures", async () => {
  const env = makeTestEnv();
  const stores = makeOAuthStores();
  const service = createCalendarOAuthService({
    db: stores.db,
    calendarAuthDoc: stores.calendarAuthDoc,
    calendarOAuthStateDoc: stores.calendarOAuthStateDoc,
    env
  });

  const authUrl = await service.createAuthorizationUrl("user-utf8");
  const validState = new URL(authUrl).searchParams.get("state");
  const [body, validSig] = validState.split(".");

  // Construct a multi-byte UTF-8 signature with the EXACT SAME UTF-16 string.length
  const multiByteSignature = "ก".repeat(validSig.length);
  assert.equal(multiByteSignature.length, validSig.length);
  assert.notEqual(
    Buffer.byteLength(multiByteSignature, "utf8"),
    Buffer.byteLength(validSig, "utf8")
  );

  // Must throw clean validation Error, NOT RangeError from timingSafeEqual
  assert.throws(
    () => service.verifyState(`${body}.${multiByteSignature}`),
    (err) => !(err instanceof RangeError) && /OAuth state ไม่ถูกต้อง/.test(err.message)
  );
});

test("Phase 4 / SEC-14: calendar OAuth callback validates FRONTEND_URL, consumes single-use state, and blocks replay", async () => {
  const env = makeTestEnv();
  const stores = makeOAuthStores();
  const service = createCalendarOAuthService({
    db: stores.db,
    calendarAuthDoc: stores.calendarAuthDoc,
    calendarOAuthStateDoc: stores.calendarOAuthStateDoc,
    env
  });

  // 1) Missing or unsafe FRONTEND_URL returns 503 instead of redirecting to "undefined?..."
  assert.equal(parseValidFrontendUrl(""), null);
  assert.equal(parseValidFrontendUrl("javascript:alert(1)"), null);
  assert.equal(parseValidFrontendUrl("http://evil.example.com"), null);
  assert.ok(parseValidFrontendUrl("https://timesapp.online/"));
  assert.ok(parseValidFrontendUrl("http://localhost:5173/"));

  const missingUrlRouter = createCalendarAuthHandlers({
    createAuthorizationUrl: service.createAuthorizationUrl,
    consumeVerifiedState: service.consumeVerifiedState,
    env: { ...env, FRONTEND_URL: "" }
  });
  let status503;
  let json503;
  await missingUrlRouter.callback(
    { query: { code: "c", state: "s" } },
    {
      status(code) { status503 = code; return this; },
      json(body) { json503 = body; return this; },
      redirect() { throw new Error("must not redirect when FRONTEND_URL is unset"); }
    }
  );
  assert.equal(status503, 503);
  assert.ok(json503.error);

  // 2) Valid callback succeeds once; replaying the callback with the same state fails without calling exchangeCode again
  let exchangeCalls = 0;
  const authRouter = createCalendarAuthHandlers({
    createAuthorizationUrl: service.createAuthorizationUrl,
    consumeVerifiedState: service.consumeVerifiedState,
    exchangeCode: async (code) => {
      exchangeCalls += 1;
      return { refresh_token: `rt-${code}`, access_token: `at-${code}`, expires_in: 3600 };
    },
    storeRefreshToken: service.storeRefreshToken,
    env
  });

  const authUrl = await service.createAuthorizationUrl("user-cb");
  const state = new URL(authUrl).searchParams.get("state");

  const redirects = [];
  const makeRes = () => ({
    redirect(target) { redirects.push(target); }
  });

  await authRouter.callback({ query: { code: "code-1", state } }, makeRes());
  assert.equal(exchangeCalls, 1);
  assert.equal(redirects[0], "https://timesapp.online/?calendar-connected=1");

  await authRouter.callback({ query: { code: "code-1", state } }, makeRes());
  assert.equal(exchangeCalls, 1, "replayed callback must not call exchangeCode again");
  assert.equal(redirects[1], "https://timesapp.online/?calendar-connected=0");
});

test("Phase 4 / SEC-14: getFreshAccessToken caches by expires_in, refreshes after expiry, and clears on disconnect", async () => {
  const env = makeTestEnv();
  const stores = makeOAuthStores();
  let fakeNow = 1_700_000_000_000;
  let refreshCalls = 0;
  let revokeCalls = 0;

  const service = createCalendarOAuthService({
    db: stores.db,
    calendarAuthDoc: stores.calendarAuthDoc,
    calendarOAuthStateDoc: stores.calendarOAuthStateDoc,
    env,
    nowFn: () => fakeNow,
    fetchImpl: async (url) => {
      if (String(url).includes("/revoke")) {
        revokeCalls += 1;
        return new Response("", { status: 200 });
      }
      refreshCalls += 1;
      return new Response(
        JSON.stringify({ access_token: `access-${refreshCalls}`, expires_in: 3600 }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
  });

  await service.storeRefreshToken("user-cache", { refresh_token: "rt-secret" });

  // 5 consecutive calls within TTL invoke Google OAuth refresh only ONCE
  for (let i = 0; i < 5; i += 1) {
    const token = await service.getFreshAccessToken("user-cache");
    assert.equal(token, "access-1");
  }
  assert.equal(refreshCalls, 1);

  // Advance past (3600s - 60s safety margin) -> triggers 1 fresh refresh
  fakeNow += 3550 * 1000;
  const refreshed = await service.getFreshAccessToken("user-cache");
  assert.equal(refreshed, "access-2");
  assert.equal(refreshCalls, 2);

  // Disconnecting immediately clears cached access token and deletes stored refresh token
  await service.disconnectCalendar("user-cache");
  assert.equal(revokeCalls, 1);
  await assert.rejects(
    () => service.getFreshAccessToken("user-cache"),
    (err) => err instanceof CalendarReauthRequiredError
  );
});

test("Phase 4 / SEC-14: backend/index.js applies oauthCallbackLimiter to /oauth/google/calendar/callback", () => {
  const indexSource = fs.readFileSync(path.resolve(__dirname, "../index.js"), "utf8");
  assert.match(indexSource, /const oauthCallbackLimiter = rateLimit\(/);
  assert.match(indexSource, /app\.get\("\/oauth\/google\/calendar\/callback",\s*oauthCallbackLimiter,\s*calendarAuthRouter\.callback\)/);
});

test("Calendar OAuth authorization URL prompts account selection and includes login_hint when provided", async () => {
  const stores = makeOAuthStores();
  const service = createCalendarOAuthService({
    db: stores.db,
    calendarAuthDoc: stores.calendarAuthDoc,
    calendarOAuthStateDoc: stores.calendarOAuthStateDoc,
    env: makeTestEnv()
  });

  const authUrl = await service.createAuthorizationUrl("user-b", { loginHint: "account-b@example.com" });
  const parsed = new URL(authUrl);
  assert.equal(parsed.searchParams.get("prompt"), "select_account consent");
  assert.equal(parsed.searchParams.get("login_hint"), "account-b@example.com");

  const authUrlWithoutHint = await service.createAuthorizationUrl("user-c");
  const parsedNoHint = new URL(authUrlWithoutHint);
  assert.equal(parsedNoHint.searchParams.get("prompt"), "select_account consent");
  assert.equal(parsedNoHint.searchParams.get("login_hint"), null);
});

test("Google OAuth Verification Plan: production calendar OAuth requests only calendar.events and locks Cozy Desk to localhost", async () => {
  const calendarScopes = CALENDAR_SCOPE.split(/\s+/).filter(Boolean);
  assert.deepEqual(calendarScopes, [
    "https://www.googleapis.com/auth/calendar.events"
  ]);

  const cozyScopes = COZY_GOOGLE_SCOPES.split(/\s+/).filter(Boolean);
  assert.deepEqual(cozyScopes, [
    "openid",
    "email",
    "profile",
    "https://www.googleapis.com/auth/youtube.readonly",
    "https://www.googleapis.com/auth/tasks"
  ]);

  for (const scope of [...calendarScopes, ...cozyScopes]) {
    assert.equal(/gmail/i.test(scope), false, `must not request restricted Gmail scope: ${scope}`);
    assert.equal(/\/auth\/drive(?:$|\.)/i.test(scope), false, `must not bundle Drive scope in base OAuth: ${scope}`);
    assert.notEqual(scope, "https://www.googleapis.com/auth/youtube", "must use youtube.readonly instead of full youtube write scope");
  }

  // Unified 1-step login must stay disabled so initial sign-in only authenticates identity
  const env = makeTestEnv();
  const stores = makeOAuthStores();
  const service = createCalendarOAuthService({
    db: stores.db,
    calendarAuthDoc: stores.calendarAuthDoc,
    calendarOAuthStateDoc: stores.calendarOAuthStateDoc,
    env
  });
  let calendarStored = 0;
  let cozyStored = 0;
  const authRouter = createCalendarAuthHandlers({
    isConfigured: () => true,
    isFirebaseAdminConfigured: true,
    createAuthorizationUrl: service.createAuthorizationUrl,
    consumeVerifiedState: service.consumeVerifiedState,
    exchangeCode: async () => ({ refresh_token: "rt-1", access_token: "at-1", expires_in: 3600 }),
    storeRefreshToken: async () => { calendarStored += 1; },
    storeCozyRefreshToken: async () => { cozyStored += 1; },
    env
  });

  let startPayload = null;
  await authRouter.startUnifiedLogin({}, { json(body) { startPayload = body; } });
  assert.deepEqual(startPayload, { configured: false });

  // Calendar callback stores ONLY calendar refresh token; Cozy callback stores ONLY cozy refresh token on local dev
  const calUrl = await service.createAuthorizationUrl("uid-1");
  await authRouter.callback(
    { query: { code: "c1", state: new URL(calUrl).searchParams.get("state") } },
    { redirect() {} }
  );
  assert.equal(calendarStored, 1);
  assert.equal(cozyStored, 0);

  const cozyUrl = await service.createAuthorizationUrl("uid-1", { purpose: "cozy" });
  await authRouter.callback(
    { query: { code: "c2", state: new URL(cozyUrl).searchParams.get("state") } },
    { redirect() {} }
  );
  assert.equal(calendarStored, 1);
  assert.equal(cozyStored, 1);

  // On Render production, Cozy OAuth callback and /api/cozy-desk/google-auth/* must be blocked
  const prodAuthRouter = createCalendarAuthHandlers({
    isConfigured: () => true,
    isFirebaseAdminConfigured: true,
    createAuthorizationUrl: service.createAuthorizationUrl,
    consumeVerifiedState: service.consumeVerifiedState,
    exchangeCode: async () => ({ refresh_token: "rt-prod", access_token: "at-prod", expires_in: 3600 }),
    storeRefreshToken: async () => { calendarStored += 1; },
    storeCozyRefreshToken: async () => { cozyStored += 1; },
    env: { ...env, RENDER: "true" }
  });
  const prodCozyUrl = await service.createAuthorizationUrl("uid-prod", { purpose: "cozy" });
  let prodRedirect = "";
  await prodAuthRouter.callback(
    { query: { code: "c3", state: new URL(prodCozyUrl).searchParams.get("state") } },
    { redirect(url) { prodRedirect = url; } }
  );
  assert.equal(cozyStored, 1, "must not store Cozy OAuth token on Render production");
  assert.equal(prodRedirect, "https://timesapp.online/?cozy-google-connected=0");

  const express = require("express");
  const app = express();
  app.use((req, _res, next) => { req.userId = "uid-prod"; next(); });
  app.use("/api/cozy-desk", createCozyDeskRouter({ env: { RENDER: "true" } }));
  const srv = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const res = await fetch(`http://127.0.0.1:${srv.address().port}/api/cozy-desk/google-auth/status`);
    assert.equal(res.status, 403);
    assert.equal((await res.json()).code, "LOCAL_DEV_ONLY");
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});
