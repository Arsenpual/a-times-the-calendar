const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const cors = require("cors");

const {
  isOriginAllowed,
  createCorsOptions,
  isLocalhostRequest,
  createSecurityHeadersMiddleware,
  isFirestoreQuotaError,
  resolveTelegramWebhookBaseUrl,
  resolveListenPort,
  createCentralErrorHandler
} = require("../shared/security/server-security.js");
const { createTelegramWebhookHandlers } = require("../features/telegram/telegram-webhook.js");
const {
  searchGoogleNews,
  parseGoogleNewsRss,
  readBoundedResponseText,
  MAX_GOOGLE_NEWS_XML_BYTES
} = require("../features/telegram/google-news.js");

async function withApp(configureApp, fn) {
  const app = express();
  app.disable("x-powered-by");
  configureApp(app);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  try {
    return await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Phase 5 / SEC-17: production CORS rejects attacker.run.app, evilaistudio.google.com, webcontainer, and localhost; allows explicit FRONTEND_URL", async () => {
  const prodEnv = {
    NODE_ENV: "production",
    RENDER: "true",
    FRONTEND_URL: "https://timesapp.online/app/",
    FRONTEND_CORS_ORIGINS: "https://arsenpual.github.io"
  };

  assert.equal(isOriginAllowed("https://timesapp.online", prodEnv), true);
  assert.equal(isOriginAllowed("https://arsenpual.github.io", prodEnv), true);

  for (const evil of [
    "https://attacker.run.app",
    "https://evilaistudio.google.com",
    "https://aistudio.google.com",
    "https://evil.webcontainer.io",
    "https://evil.googleusercontent.com",
    "http://localhost:5173"
  ]) {
    assert.equal(isOriginAllowed(evil, prodEnv), false, `prod must reject ${evil}`);
  }

  // Even in local dev, missing-anchor spoof evilaistudio.google.com must be rejected
  const devEnv = { NODE_ENV: "development" };
  assert.equal(isOriginAllowed("https://evilaistudio.google.com", devEnv), false);
  assert.equal(isOriginAllowed("https://aistudio.google.com", devEnv), true);
  assert.equal(isOriginAllowed("http://localhost:5173", devEnv), true);

  await withApp((app) => {
    app.use(cors(createCorsOptions(prodEnv)));
    app.get("/ping", (_req, res) => res.json({ ok: true }));
  }, async (baseUrl) => {
    const allowedRes = await fetch(`${baseUrl}/ping`, { headers: { Origin: "https://timesapp.online" } });
    assert.equal(allowedRes.headers.get("access-control-allow-origin"), "https://timesapp.online");

    const blockedRunApp = await fetch(`${baseUrl}/ping`, { headers: { Origin: "https://attacker.run.app" } });
    assert.equal(blockedRunApp.headers.get("access-control-allow-origin"), null);

    const blockedEvilStudio = await fetch(`${baseUrl}/ping`, { headers: { Origin: "https://evilaistudio.google.com" } });
    assert.equal(blockedEvilStudio.headers.get("access-control-allow-origin"), null);
  });
});

test("Phase 5 / SEC-17: security headers omit X-Powered-By and enforce nosniff, DENY, Referrer-Policy, COOP popup-safe, and HSTS", async () => {
  const prodEnv = { NODE_ENV: "production", RENDER: "true" };
  await withApp((app) => {
    app.use(createSecurityHeadersMiddleware(prodEnv));
    app.get("/health", (_req, res) => res.json({ ok: true }));
  }, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-powered-by"), null);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.equal(res.headers.get("cross-origin-opener-policy"), "same-origin-allow-popups");
    assert.equal(
      res.headers.get("permissions-policy"),
      "camera=(), microphone=(), geolocation=(self), payment=()"
    );
    assert.match(res.headers.get("strict-transport-security") || "", /max-age=31536000/);
  });
});

test("Phase 5 / SEC-17: isLocalhostRequest refuses production/hosted env and external X-Forwarded-For", () => {
  const localReq = {
    hostname: "localhost",
    headers: { host: "localhost:4000" },
    socket: { remoteAddress: "127.0.0.1" }
  };
  assert.equal(isLocalhostRequest(localReq, { NODE_ENV: "development" }), true);
  assert.equal(isLocalhostRequest(localReq, { NODE_ENV: "production" }), false);
  assert.equal(isLocalhostRequest(localReq, { RENDER: "true" }), false);
  assert.equal(isLocalhostRequest(localReq, { K_SERVICE: "svc" }), false);
  assert.equal(
    isLocalhostRequest(
      { ...localReq, headers: { ...localReq.headers, "x-forwarded-for": "203.0.113.10" } },
      { NODE_ENV: "development" }
    ),
    false
  );
  assert.equal(
    isLocalhostRequest(
      { ...localReq, headers: { ...localReq.headers, "x-forwarded-host": "timesapp.online" } },
      { NODE_ENV: "development" }
    ),
    false
  );
});

test("Phase 5 / SEC-17 & SEC-18: non-Firestore 'Quota exceeded' error does not trip circuit breaker; 5xx masks raw err.message", async () => {
  // Upstream non-Firestore errors MUST NOT match
  const calendarErr = Object.assign(new Error("Google Calendar API error (403): Quota exceeded"), { status: 403, service: "google-calendar" });
  const genericQuotaErr = new Error("Quota exceeded for user");
  const geminiQuotaErr = Object.assign(new Error("RESOURCE_EXHAUSTED: generativelanguage.googleapis.com"), { code: "RESOURCE_EXHAUSTED" });
  assert.equal(isFirestoreQuotaError(calendarErr), false);
  assert.equal(isFirestoreQuotaError(genericQuotaErr), false);
  assert.equal(isFirestoreQuotaError(geminiQuotaErr), false);

  // Genuine Firestore gRPC code 8 error DOES match
  const firestoreGrpcErr = Object.assign(new Error("8 RESOURCE_EXHAUSTED: Quota exceeded."), { code: 8, details: "Quota exceeded." });
  assert.equal(isFirestoreQuotaError(firestoreGrpcErr), true);

  let circuitTripped = 0;
  await withApp((app) => {
    app.get("/upstream-quota", (_req, _res, next) => next(new Error("Quota exceeded in upstream service /internal/secret/path")));
    app.get("/client-400", (_req, _res, next) => next(Object.assign(new Error("ข้อมูลไม่ถูกต้อง"), { status: 400 })));
    app.get("/firestore-quota", (_req, _res, next) => next(firestoreGrpcErr));
    app.use(createCentralErrorHandler({
      logger: { error() {} },
      onFirestoreQuotaExhausted(_err, _req, res) {
        circuitTripped += 1;
        return res.status(503).json({ code: "FIRESTORE_QUOTA_EXHAUSTED" });
      }
    }));
  }, async (baseUrl) => {
    // 1) Non-Firestore "Quota exceeded" -> 500 generic message, circuit NOT tripped, raw message NOT leaked
    const r1 = await fetch(`${baseUrl}/upstream-quota`);
    assert.equal(r1.status, 500);
    const b1 = await r1.json();
    assert.equal(circuitTripped, 0);
    assert.equal(b1.error.includes("/internal/secret/path"), false);
    assert.equal(b1.error.includes("Quota exceeded"), false);

    // 2) Client 400 still returns safe validation message
    const r2 = await fetch(`${baseUrl}/client-400`);
    assert.equal(r2.status, 400);
    assert.equal((await r2.json()).error, "ข้อมูลไม่ถูกต้อง");

    // 3) Real Firestore gRPC 8 error trips circuit breaker
    const r3 = await fetch(`${baseUrl}/firestore-quota`);
    assert.equal(r3.status, 503);
    assert.equal(circuitTripped, 1);
  });
});

test("Phase 5 / SEC-18: local dev without TELEGRAM_WEBHOOK_BASE_URL or RENDER_EXTERNAL_URL never triggers setWebhook", () => {
  assert.equal(resolveTelegramWebhookBaseUrl({}), null);
  assert.equal(resolveTelegramWebhookBaseUrl({ TELEGRAM_WEBHOOK_BASE_URL: "   " }), null);
  assert.equal(
    resolveTelegramWebhookBaseUrl({ RENDER_EXTERNAL_URL: "https://my-service.onrender.com" }),
    "https://my-service.onrender.com"
  );
  assert.equal(
    resolveTelegramWebhookBaseUrl({
      TELEGRAM_WEBHOOK_BASE_URL: "https://custom.example.com",
      RENDER_EXTERNAL_URL: "https://my-service.onrender.com"
    }),
    "https://custom.example.com"
  );

  // Confirm hardcoded Render fallback URL is gone from backend/index.js
  const indexSrc = fs.readFileSync(path.resolve(__dirname, "../index.js"), "utf8");
  assert.equal(indexSrc.includes("https://times-the-calendar-backend.onrender.com"), false);
});

test("Phase 5 / SEC-18: /myid omits internal env var and Render; functions/index.js omits reminder.title from logs", async () => {
  const prevSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  process.env.TELEGRAM_WEBHOOK_SECRET = "phase5-test-secret";
  const replies = [];
  try {
    const handlers = createTelegramWebhookHandlers({
      telegramChatOwnerDoc: () => ({ get: async () => ({ data: () => null }) }),
      sendTelegram: async (_chatId, text) => { replies.push(text); },
      weatherController: { handle: async () => false },
      pendingTelegramNewsInputs: new Map(),
      pendingAnnouncementMessageEdits: new Map(),
      PRODUCT_QUESTION_NODES: {},
      productNodeForText: () => "times",
      answerTimesQuestion: () => null,
      isTelegramFreeAiAllowed: () => false
    });
    await handlers.telegramWebhook(
      {
        body: { message: { message_id: 1, chat: { id: 12345, type: "private" }, text: "/myid" } },
        get: (h) => (h.toLowerCase() === "x-telegram-bot-api-secret-token" ? "phase5-test-secret" : undefined)
      },
      { sendStatus() { return this; } },
      (err) => { throw err; }
    );
    assert.equal(replies.length, 1);
    assert.match(replies[0], /12345/);
    assert.equal(replies[0].includes("TELEGRAM_ANNOUNCEMENT_ADMIN_CHAT_IDS"), false);
    assert.equal(replies[0].includes("Render"), false);
  } finally {
    if (prevSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
    else process.env.TELEGRAM_WEBHOOK_SECRET = prevSecret;
  }

  // Verify functions/index.js does not log reminder.title
  const functionsSrc = fs.readFileSync(path.resolve(__dirname, "../../functions/index.js"), "utf8");
  assert.equal(functionsSrc.includes('ส่ง push "${reminder.title}"'), false);
  assert.match(functionsSrc, /ส่ง push reminder \$\{ref\.id\}/);
});

test("Phase 5 / SEC-18: Google News XML parser disables entity expansion and enforces 1 MiB response cap", async () => {
  // 1) Entity expansion MUST be disabled (processEntities: false)
  const entityXml = `<?xml version="1.0"?>
<!DOCTYPE rss [<!ENTITY bomb "EXPANDED_SECRET_ENTITY">]>
<rss><channel><item>
  <title>&bomb; Headline</title>
  <link>https://news.google.com/articles/1</link>
  <pubDate>Mon, 01 Dec 2026 00:00:00 GMT</pubDate>
</item></channel></rss>`;
  const items = parseGoogleNewsRss(entityXml, 5);
  assert.equal(items.length, 1);
  assert.equal(items[0].title.includes("EXPANDED_SECRET_ENTITY"), false);

  // 2) Oversized Content-Length header rejected immediately
  const bigHeaderRes = new Response("<rss/>", {
    status: 200,
    headers: { "content-length": String(MAX_GOOGLE_NEWS_XML_BYTES + 1) }
  });
  await assert.rejects(() => readBoundedResponseText(bigHeaderRes), /ขนาดใหญ่เกินกำหนด/);

  // 3) Oversized streaming body without Content-Length rejected cleanly
  const chunk = new Uint8Array(64 * 1024).fill(65); // 64 KiB of 'A'
  let emitted = 0;
  const stream = new ReadableStream({
    pull(controller) {
      if (emitted > 20) {
        controller.close();
        return;
      }
      emitted += 1;
      controller.enqueue(chunk);
    }
  });
  const bigStreamRes = new Response(stream, { status: 200 });
  await assert.rejects(
    () => searchGoogleNews("AI", { fetchImpl: async () => bigStreamRes }),
    /ขนาดใหญ่เกินกำหนด/
  );
});

test("Deploy readiness: resolveListenPort honors Cloud Run PORT=8080 while avoiding AI Studio nginx collision", () => {
  // Cloud Run / standalone deploy sets PORT=8080 without NGINX_PORT
  assert.equal(resolveListenPort({ PORT: "8080", K_SERVICE: "my-cloud-run-svc" }), 8080);
  // Render deploy sets custom PORT
  assert.equal(resolveListenPort({ PORT: "10000", RENDER: "true" }), 10000);
  // AI Studio dev preview has NGINX_PORT=8080 colliding with PORT=8080 -> falls back to DEFAULT_APP_PORT (3000)
  assert.equal(resolveListenPort({ PORT: "8080", NGINX_PORT: "8080", DEFAULT_APP_PORT: "3000" }), 3000);
  // Explicit APP_PORT always wins
  assert.equal(resolveListenPort({ APP_PORT: "3000", PORT: "8080" }), 3000);
  // Default fallback
  assert.equal(resolveListenPort({}), 3000);
});
