const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const http = require("node:http");

const { createCozyDeskRouter } = require("../routes/cozy-desk.js");
const { createAiWeatherPlanRouter } = require("../routes/ai-weather-plan.js");
const { formatSleepLogsContext } = require("../lib/cozy-desk-sleep.js");
const { formatGoogleTasksContext } = require("../lib/cozy-desk-prompts.js");
const { buildSdkConfigFromBody, DEFAULT_MAX_OUTPUT_TOKENS, HARD_MAX_OUTPUT_TOKENS } = require("../lib/gemini-api.js");
const { positiveIntEnv, claimWeatherUsage } = require("../lib/gemini-chat.js");
const { createWeatherController } = require("../lib/telegram-weather.js");
const { findGoogleWeatherLocation, lookupGoogleWeather, clearGoogleWeatherCaches } = require("../lib/google-weather.js");

async function withExpress(setupApp, run) {
  const app = express();
  setupApp(app);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Phase 2 / SEC-02: /characters/quota-config is blocked on public hosts and GEMINI_CHAT_ENABLED=false stops all Cozy Desk AI", async () => {
  let geminiCalls = 0;
  const publicHeaders = {
    "Content-Type": "application/json",
    "x-test-user": "public-user",
    "x-forwarded-host": "times-the-calendar.web.app",
    "x-forwarded-for": "203.0.113.10",
  };

  // 1. Public host cannot self-reset or raise quota via /characters/quota-config
  await withExpress(
    (app) => {
      app.use(express.json({ limit: "256kb" }));
      app.use((req, _res, next) => { req.userId = req.headers["x-test-user"] || "user-1"; next(); });
      app.use(
        "/api/cozy-desk",
        createCozyDeskRouter({
          env: { GEMINI_API_KEY: "test-key", GEMINI_CHAT_DEVELOPER_UIDS: "dev-uid" },
          generateContent: async () => { geminiCalls += 1; return {}; },
        })
      );
    },
    async (baseUrl) => {
      const resetRes = await fetch(`${baseUrl}/api/cozy-desk/characters/quota-config`, {
        method: "POST",
        headers: publicHeaders,
        body: JSON.stringify({ dailyLimit: 1_000_000, resetUsage: true }),
      });
      assert.equal(resetRes.status, 403);
      assert.equal((await resetRes.json()).code, "LOCAL_DEV_ONLY");

      // Non-developer on public host is blocked from Sleep AI routes (DEVELOPER_ONLY)
      for (const [path, body] of [
        ["/sleep/extract", { imageBase64: "A".repeat(200), mimeType: "image/jpeg" }],
        ["/sleep/analyze", { targetRecord: { date: "2026-12-01" } }],
      ]) {
        const res = await fetch(`${baseUrl}/api/cozy-desk${path}`, {
          method: "POST",
          headers: publicHeaders,
          body: JSON.stringify(body),
        });
        assert.equal(res.status, 403, `expected 403 on ${path}`);
        assert.equal((await res.json()).code, "DEVELOPER_ONLY");
      }

      // Mina AI routes are strictly localhost-only on public hosts (even for developer UIDs)
      const publicDevHeaders = { ...publicHeaders, "x-test-user": "dev-uid" };
      for (const headers of [publicHeaders, publicDevHeaders]) {
        for (const [path, body] of [
          ["/assistant/chat", { messages: [{ role: "user", content: "hello" }] }],
          ["/assistant/execute-task", { assistantId: "mina", title: "work" }],
        ]) {
          const res = await fetch(`${baseUrl}/api/cozy-desk${path}`, {
            method: "POST",
            headers,
            body: JSON.stringify(body),
          });
          assert.equal(res.status, 403, `expected 403 MINA_LOCALHOST_ONLY on ${path}`);
          assert.equal((await res.json()).code, "MINA_LOCALHOST_ONLY");
        }
      }
      assert.equal(geminiCalls, 0);
    }
  );

  // 2. Kill switch GEMINI_CHAT_ENABLED=false blocks all Cozy Desk AI even on localhost
  await withExpress(
    (app) => {
      app.use(express.json({ limit: "256kb" }));
      app.use((req, _res, next) => { req.userId = "dev-uid"; next(); });
      app.use(
        "/api/cozy-desk",
        createCozyDeskRouter({
          env: { GEMINI_API_KEY: "test-key", GEMINI_CHAT_ENABLED: "false", GEMINI_CHAT_DEVELOPER_UIDS: "dev-uid" },
          generateContent: async () => { geminiCalls += 1; return {}; },
        })
      );
    },
    async (baseUrl) => {
      for (const [path, body] of [
        ["/sleep/extract", { imageBase64: "A".repeat(200), mimeType: "image/jpeg" }],
        ["/sleep/analyze", { targetRecord: { date: "2026-12-01" } }],
        ["/assistant/chat", { messages: [{ role: "user", content: "hello" }] }],
        ["/assistant/execute-task", { assistantId: "mina", title: "work" }],
      ]) {
        const res = await fetch(`${baseUrl}/api/cozy-desk${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        assert.equal(res.status, 503, `expected 503 kill-switch on ${path}`);
        assert.equal((await res.json()).code, "AI_GLOBALLY_DISABLED");
      }
      assert.equal(geminiCalls, 0);
    }
  );
});

test("Phase 2 / SEC-03 & SEC-10: Prompt stuffing capped, maxOutputTokens always enforced, and TIMEOUT skips fallback retry", async () => {
  // 1. formatSleepLogsContext caps to 14 sanitized records (no multi-MB raw text)
  const hugeLogs = Array.from({ length: 100 }, (_, i) => ({
    date: "2026-11-01",
    dateLabel: "X".repeat(50_000),
    bedtime: "Y".repeat(50_000),
    wakeTime: "Z".repeat(50_000),
    sleepScore: 80 + (i % 10),
    stages: { deep: { minutes: 90, durationText: "D".repeat(50_000) } },
  }));
  const sleepContext = formatSleepLogsContext(hugeLogs);
  assert.ok(sleepContext.includes("ทั้งหมด 14 วัน"), "must cap sleep logs to 14");
  assert.ok(sleepContext.length < 10_000, `expected compact sleep context, got ${sleepContext.length} chars`);

  // 2. formatGoogleTasksContext truncates errorDetail to <= 200 chars
  const tasksContext = formatGoogleTasksContext({ status: "unavailable", errorDetail: "E".repeat(50_000) }, "2026-12-01");
  assert.ok(tasksContext.length < 600, `expected bounded errorDetail, got ${tasksContext.length} chars`);

  // 3. buildSdkConfigFromBody always sets maxOutputTokens and clamps excessive values
  assert.equal(buildSdkConfigFromBody({}).maxOutputTokens, DEFAULT_MAX_OUTPUT_TOKENS);
  assert.equal(buildSdkConfigFromBody({ generationConfig: { maxOutputTokens: 999_999 } }).maxOutputTokens, HARD_MAX_OUTPUT_TOKENS);
  assert.equal(buildSdkConfigFromBody({ generationConfig: { maxOutputTokens: 512 } }).maxOutputTokens, 512);

  // 4. positiveIntEnv never fails open to NaN
  assert.equal(positiveIntEnv("not-a-number", 1000), 1000);
  assert.equal(positiveIntEnv("", 1000), 1000);
  assert.equal(positiveIntEnv("-5", 1000), 1000);
  assert.equal(positiveIntEnv("0", 1000), 1000);
  assert.equal(positiveIntEnv("250", 1000), 250);

  // 5. TIMEOUT does NOT launch a second fallback Gemini call, and Cozy Desk calls pass maxOutputTokens
  let attempts = 0;
  let capturedConfig = null;
  await withExpress(
    (app) => {
      app.use(express.json({ limit: "256kb" }));
      app.use((req, _res, next) => { req.userId = "dev-uid"; next(); });
      app.use(
        "/api/cozy-desk",
        createCozyDeskRouter({
          env: { GEMINI_API_KEY: "test-key" },
          generateContent: async (body) => {
            attempts += 1;
            capturedConfig = body.generationConfig;
            const err = new Error("timeout exceeded");
            err.status = 504;
            throw err;
          },
        })
      );
    },
    async (baseUrl) => {
      const res = await fetch(`${baseUrl}/api/cozy-desk/assistant/execute-task`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ assistantId: "mina", title: "Test timeout" }),
      });
      assert.equal(res.status, 504);
      assert.equal(attempts, 1, "TIMEOUT must never trigger a duplicate fallback Gemini call");
      assert.equal(capturedConfig?.maxOutputTokens, 2048);
    }
  );
});

test("Phase 2 / SEC-04: Google Weather API enforces Option A dev-only/kill-switch/quota and caches Telegram UI button clicks", async () => {
  // 1. claimWeatherUsage honors GOOGLE_WEATHER_ENABLED=false and developer-only gate
  assert.deepEqual(await claimWeatherUsage("anyone", { GOOGLE_WEATHER_ENABLED: "false", GEMINI_CHAT_DEVELOPER_UIDS: "anyone" }), {
    status: "globally-disabled",
  });
  assert.deepEqual(await claimWeatherUsage("ordinary-user", { GOOGLE_WEATHER_ENABLED: "true", GEMINI_CHAT_DEVELOPER_UIDS: "dev-uid" }), {
    status: "not-allowed",
  });

  // 2. POST /api/ai/weather-plan blocks non-developer / disabled / over-quota BEFORE calling Google
  let googleCalls = 0;
  for (const [claimStatus, expectedHttp] of [
    ["not-allowed", 403],
    ["globally-disabled", 503],
    ["global-limited", 429],
  ]) {
    await withExpress(
      (app) => {
        app.use(express.json());
        app.use((req, _res, next) => { req.userId = "ordinary-user"; next(); });
        app.use(
          createAiWeatherPlanRouter({
            claimWeatherUsage: async () => ({ status: claimStatus, retryAfterSeconds: 60 }),
            find: async () => { googleCalls += 1; return { name: "x", latitude: 13.7, longitude: 100.5 }; },
            lookup: async () => { googleCalls += 1; return {}; },
          })
        );
      },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/weather-plan`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ location: "กรุงเทพฯ", activity: "outdoor", day: "today", durationHours: 1 }),
        });
        assert.equal(res.status, expectedHttp);
      }
    );
  }
  assert.equal(googleCalls, 0, "blocked weather requests must never call Google Geocoding/Weather");

  // 3. Telegram Weather controller caches across 5 inline UI button taps (1 lookup, 1 quota claim)
  let tgFindCalls = 0;
  let tgLookupCalls = 0;
  let tgWeatherClaims = 0;
  const sampleWeather = {
    location: { name: "เชียงใหม่", latitude: 18.8, longitude: 99 },
    retrievedAt: "2026-10-12T16:00:00Z",
    current: { currentTime: "2026-10-12T16:00:00Z", timeZone: { id: "Asia/Bangkok" }, temperature: { degrees: 28 }, relativeHumidity: 50 },
    daily: [],
    hourly: [
      { interval: { startTime: "2026-10-12T16:00:00Z" }, temperature: { degrees: 28 }, precipitation: { probability: { percent: 0 } } },
    ],
  };
  const controller = createWeatherController({
    authDoc: () => ({ get: async () => ({ data: () => ({}) }), set: async () => {} }),
    claimUsage: async () => ({ status: "not-allowed" }),
    releaseUsage: async () => {},
    claimWeatherUsage: async () => { tgWeatherClaims += 1; return { status: "claimed" }; },
    generate: async () => ({ text: "" }),
    aiText: (p) => p.text,
    quotaText: (s) => s,
    find: async (q) => { tgFindCalls += 1; return { name: q, latitude: 18.8, longitude: 99 }; },
    lookup: async () => { tgLookupCalls += 1; return sampleWeather; },
  });
  const ctx = { userId: "dev-uid", chatId: 42, privateChat: true, reply: async () => ({ message_id: 1 }) };
  await controller.handle({ ...ctx, text: "/weather เชียงใหม่" });
  await controller.handle({ ...ctx, action: "mode:today" });
  await controller.handle({ ...ctx, action: "mode:tomorrow" });
  await controller.handle({ ...ctx, action: "activity:exercise" });
  await controller.handle({ ...ctx, action: "duration:2" });
  await controller.handle({ ...ctx, action: "view:details" });
  assert.equal(tgFindCalls, 1, "5 UI button taps must reuse cached geocode");
  assert.equal(tgLookupCalls, 1, "5 UI button taps must reuse cached weather forecast");
  assert.equal(tgWeatherClaims, 1, "5 UI button taps must spend only 1 weather quota");

  // Explicit refresh bypasses cache and claims 1 more
  await controller.handle({ ...ctx, action: "refresh" });
  assert.equal(tgLookupCalls, 2);
  assert.equal(tgWeatherClaims, 2);

  // 4. Non-developer on Telegram Weather triggers 0 Google API calls
  let blockedCalls = 0;
  const blockedReplies = [];
  const blockedController = createWeatherController({
    authDoc: () => ({ get: async () => ({ data: () => ({}) }), set: async () => {} }),
    claimUsage: async () => ({ status: "not-allowed" }),
    releaseUsage: async () => {},
    claimWeatherUsage: async () => ({ status: "not-allowed" }),
    generate: async () => ({ text: "" }),
    aiText: (p) => p.text,
    quotaText: (s) => s,
    find: async () => { blockedCalls += 1; return { name: "x", latitude: 13.7, longitude: 100.5 }; },
    lookup: async () => { blockedCalls += 1; return sampleWeather; },
  });
  await blockedController.handle({
    userId: "ordinary-user",
    chatId: 99,
    privateChat: true,
    text: "/weather กรุงเทพฯ",
    reply: async (t) => { blockedReplies.push(t); return { message_id: 1 }; },
  });
  assert.equal(blockedCalls, 0);
  assert.match(blockedReplies[0], /เฉพาะนักพัฒนา/);

  // 5. google-weather.js in-memory TTL cache prevents duplicate upstream fetches
  clearGoogleWeatherCaches();
  const originalFetch = global.fetch;
  const originalKey = process.env.GOOGLE_WEATHER_API_KEY;
  process.env.GOOGLE_WEATHER_API_KEY = "cache-test-key";
  let upstreamFetches = 0;
  try {
    global.fetch = async (url) => {
      upstreamFetches += 1;
      const u = String(url);
      if (u.includes("geocode")) {
        return { ok: true, json: async () => ({ results: [{ formattedAddress: "Bangkok", location: { latitude: 13.75, longitude: 100.5 } }] }) };
      }
      return { ok: true, json: async () => ({ forecastDays: [], forecastHours: [] }) };
    };
    const loc1 = await findGoogleWeatherLocation("Bangkok");
    const loc2 = await findGoogleWeatherLocation("bangkok");
    assert.deepEqual(loc1, loc2);
    assert.equal(upstreamFetches, 1, "geocode cache must serve second call without fetch");
    await lookupGoogleWeather(loc1, { days: 3, hours: 24 });
    const fetchesAfterFirstLookup = upstreamFetches;
    await lookupGoogleWeather(loc1, { days: 3, hours: 24 });
    assert.equal(upstreamFetches, fetchesAfterFirstLookup, "weather cache must serve repeat call without fetch");
  } finally {
    clearGoogleWeatherCaches();
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.GOOGLE_WEATHER_API_KEY;
    else process.env.GOOGLE_WEATHER_API_KEY = originalKey;
  }
});
