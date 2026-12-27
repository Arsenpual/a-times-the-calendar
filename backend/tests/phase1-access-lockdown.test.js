const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const {
  createTelegramWebhookHandlers,
  isValidWebhookSecret,
} = require("../features/telegram/telegram-webhook.js");
const {
  isHostedOrProductionEnv,
  isSandboxFallbackAllowed,
  resolveFallbackAuth,
  assertProductionFirebaseConfigured,
} = require("../shared/db/firestore-db.js");

function makeRes() {
  return {
    statusCode: null,
    body: null,
    sendStatus(code) {
      this.statusCode = code;
      return this;
    },
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

test("Phase 1 / SEC-06: Telegram webhook fails closed when secret is unset, empty, or wrong", async () => {
  assert.deepEqual(isValidWebhookSecret(undefined, undefined), { configured: false, valid: false });
  assert.deepEqual(isValidWebhookSecret("", ""), { configured: false, valid: false });
  assert.deepEqual(isValidWebhookSecret("   ", "   "), { configured: false, valid: false });
  assert.deepEqual(isValidWebhookSecret(undefined, "real-secret"), { configured: true, valid: false });
  assert.deepEqual(isValidWebhookSecret("wrong", "real-secret"), { configured: true, valid: false });
  assert.deepEqual(isValidWebhookSecret("🔥wrong-utf8", "real-secret"), { configured: true, valid: false });
  assert.deepEqual(isValidWebhookSecret("real-secret", "real-secret"), { configured: true, valid: true });

  const handlers = createTelegramWebhookHandlers({
    telegramChatOwnerDoc: () => ({ get: async () => ({ data: () => null }) }),
  });

  const originalSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  try {
    // 1. Unset secret + omitted header must NOT bypass (undefined !== undefined bug)
    delete process.env.TELEGRAM_WEBHOOK_SECRET;
    const resUnset = makeRes();
    await handlers.telegramWebhook(
      { get: () => undefined, body: {} },
      resUnset,
      (err) => { throw err; }
    );
    assert.equal(resUnset.statusCode, 503);

    // 2. Empty secret + empty header must NOT bypass
    process.env.TELEGRAM_WEBHOOK_SECRET = "";
    const resEmpty = makeRes();
    await handlers.telegramWebhook(
      { get: () => "", body: {} },
      resEmpty,
      (err) => { throw err; }
    );
    assert.equal(resEmpty.statusCode, 503);

    // 3. Configured secret + wrong header -> 401
    process.env.TELEGRAM_WEBHOOK_SECRET = "my-webhook-secret-123";
    const resWrong = makeRes();
    await handlers.telegramWebhook(
      { get: () => "wrong-secret", body: {} },
      resWrong,
      (err) => { throw err; }
    );
    assert.equal(resWrong.statusCode, 401);

    // 4. Configured secret + exact header -> 200 (empty update safely no-ops)
    const resOk = makeRes();
    await handlers.telegramWebhook(
      { get: () => "my-webhook-secret-123", body: {} },
      resOk,
      (err) => { throw err; }
    );
    assert.equal(resOk.statusCode, 200);
  } finally {
    if (originalSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
    else process.env.TELEGRAM_WEBHOOK_SECRET = originalSecret;
  }
});

test("Phase 1 / SEC-01: GET /api/telegram/status never overwrites another user's telegram-chat-owners mapping", async () => {
  const source = fs.readFileSync(require.resolve("../features/telegram/telegram.routes.js"), "utf8");
  const start = source.indexOf('router.get("/status",');
  const end = source.indexOf('router.get("/messages",', start);
  assert.ok(start > 0 && end > start, "located /status handler");

  const owners = new Map([["999001", { userId: "victim-uid" }]]);
  const authDocs = new Map([
    ["attacker-uid", { chatId: "999001" }],
    ["legacy-uid", { chatId: "888002" }],
  ]);

  let statusRoute;
  vm.runInNewContext(source.slice(start, end), {
    router: { get: (_, handler) => { statusRoute = handler; } },
    telegramAuthDoc: (uid) => ({
      id: `auth:${uid}`,
      get: async () => ({ exists: authDocs.has(uid), data: () => authDocs.get(uid) }),
    }),
    telegramChatOwnerDoc: (chatId) => ({
      id: `owner:${chatId}`,
      get: async () => ({ exists: owners.has(String(chatId)), data: () => owners.get(String(chatId)) }),
    }),
    db: {
      runTransaction: async (fn) => {
        const tx = {
          get: (ref) => ref.get(),
          set: (ref, data) => {
            if (ref.id.startsWith("owner:")) {
              const chatId = ref.id.slice("owner:".length);
              owners.set(chatId, { ...(owners.get(chatId) || {}), ...data });
            } else if (ref.id.startsWith("auth:")) {
              const uid = ref.id.slice("auth:".length);
              authDocs.set(uid, { ...(authDocs.get(uid) || {}), ...data });
            }
          },
        };
        return fn(tx);
      },
    },
    process: { env: { TELEGRAM_BOT_USERNAME: "times_bot" } },
    console: { warn() {} },
  });

  // Case 1: Attacker attempts to claim victim's chatId via legacy repair
  const resAttacker = makeRes();
  await statusRoute({ userId: "attacker-uid" }, resAttacker, (err) => { throw err; });
  assert.equal(owners.get("999001")?.userId, "victim-uid", "victim chat ownership must remain intact");
  assert.equal(authDocs.get("attacker-uid")?.chatOwnerIndexedFor, undefined);
  assert.equal(resAttacker.body.connected, false);

  // Case 2: Legitimate unindexed legacy owner is repaired cleanly
  const resLegacy = makeRes();
  await statusRoute({ userId: "legacy-uid" }, resLegacy, (err) => { throw err; });
  assert.equal(owners.get("888002")?.userId, "legacy-uid");
  assert.equal(authDocs.get("legacy-uid")?.chatOwnerIndexedFor, "888002");
  assert.equal(resLegacy.body.connected, true);
});

test("Phase 1 / SEC-05: Backend auth fails closed in production and by default without explicit local opt-in", async () => {
  const forgedUnsignedJwt = [
    Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url"),
    Buffer.from(JSON.stringify({ uid: "developer-admin-uid" })).toString("base64url"),
    "forgedsig",
  ].join(".");

  // Hosted / production always fails closed even if ALLOW_IN_MEMORY_SANDBOX=true
  assert.equal(isHostedOrProductionEnv({ NODE_ENV: "production" }), true);
  assert.equal(isHostedOrProductionEnv({ RENDER: "true" }), true);
  assert.equal(isHostedOrProductionEnv({ K_SERVICE: "svc" }), true);
  assert.equal(isSandboxFallbackAllowed({ NODE_ENV: "production", ALLOW_IN_MEMORY_SANDBOX: "true" }), false);
  assert.equal(isSandboxFallbackAllowed({ RENDER: "true", ALLOW_IN_MEMORY_SANDBOX: "true" }), false);

  const prodFallback = resolveFallbackAuth({ NODE_ENV: "production", ALLOW_IN_MEMORY_SANDBOX: "true" });
  assert.equal(prodFallback.isFailClosed, true);
  await assert.rejects(() => prodFallback.verifyIdToken("sandbox-preview-token"), /not configured/i);
  await assert.rejects(() => prodFallback.verifyIdToken(forgedUnsignedJwt), /not configured/i);

  // Default local env without ALLOW_IN_MEMORY_SANDBOX=true also fails closed
  const defaultLocalFallback = resolveFallbackAuth({});
  assert.equal(defaultLocalFallback.isFailClosed, true);
  await assert.rejects(() => defaultLocalFallback.verifyIdToken("sandbox-preview-token"), /not configured/i);
  await assert.rejects(() => defaultLocalFallback.verifyIdToken(forgedUnsignedJwt), /not configured/i);

  // Startup guard throws in production/hosted when Firebase Admin is unconfigured
  assert.throws(() => assertProductionFirebaseConfigured({ NODE_ENV: "production" }, false), /FATAL/);
  assert.throws(() => assertProductionFirebaseConfigured({ RENDER: "true" }, false), /FATAL/);
  assert.doesNotThrow(() => assertProductionFirebaseConfigured({ NODE_ENV: "production" }, true));
  assert.doesNotThrow(() => assertProductionFirebaseConfigured({ NODE_ENV: "development" }, false));

  // Explicit non-prod local opt-in works only locally
  assert.equal(isSandboxFallbackAllowed({ NODE_ENV: "development", ALLOW_IN_MEMORY_SANDBOX: "true" }), true);
  const optedInLocal = resolveFallbackAuth({ NODE_ENV: "development", ALLOW_IN_MEMORY_SANDBOX: "true" });
  assert.equal(optedInLocal.isInMemoryFallback, true);
  assert.deepEqual(await optedInLocal.verifyIdToken("sandbox-preview-token"), { uid: "sandbox-preview-user" });
});
