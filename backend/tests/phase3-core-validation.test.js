const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const express = require("express");
const { FieldValue } = require("firebase-admin/firestore");

const {
  isValidFirestoreDocId,
  normalizeActivityId,
  commitBatchInChunks
} = require("../lib/validation.js");
const calendarRouter = require("../routes/calendar.js");
const { createCalendarRouter, assertRepeatOccurrenceLimit, isValidCalendarEventId } = calendarRouter;
const { findGoogleWeatherLocation } = require("../lib/google-weather.js");
const { createAiWeatherPlanRouter } = require("../routes/ai-weather-plan.js");
const { createWeatherController } = require("../lib/telegram-weather.js");
const { createTelegramWebhookHandlers } = require("../lib/telegram-webhook.js");
const { PRODUCT_QUESTION_NODES, productQuestionResponse, productQuestionKeyboard } = require("../lib/telegram-product-questions.js");
const { normalizeObservationCorrections } = require("../skills/activity-creation/preferences.js");
const assistantPreferencesRouter = require("../routes/assistant-preferences.js");
const { createAssistantPreferencesRouter } = assistantPreferencesRouter;
const { createActivityCategoriesRouter } = require("../routes/activity-categories.js");
const { createCategoriesRouter } = require("../routes/categories.js");
const { createReminderGroupsRouter } = require("../routes/reminder-groups.js");
const remindersRouter = require("../routes/reminders.js");
const { sanitizeReminderFields } = remindersRouter;
const { createActivityArchiveRouter, sanitizeArchiveItem } = require("../routes/activity-archive.js");
const { createFcmTokensRouter } = require("../routes/fcm-tokens.js");
const { createSummaryRouter } = require("../routes/summary.js");
const { createCozyDeskRouter } = require("../routes/cozy-desk.js");

/**
 * Sends a raw HTTP request WITHOUT WHATWG URL path normalization so `%2E%2E`,
 * `%2E`, and `a%2Fb` actually reach Express route params (matching curl --path-as-is).
 */
function rawRequest(baseUrl, rawPath, { method = "GET", body } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(baseUrl);
    const payload = body !== undefined ? JSON.stringify(body) : null;
    const req = http.request(
      {
        hostname: url.hostname,
        port: Number(url.port),
        path: rawPath,
        method,
        headers: payload
          ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(payload) }
          : {}
      },
      (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => { data += chunk; });
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            text: data,
            json: () => JSON.parse(data || "{}")
          });
        });
      }
    );
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

async function withServer(router, fn, { mountPath = "/", userId = "user-1" } = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    if (userId !== null) req.userId = userId;
    next();
  });
  app.use(mountPath, router);
  app.use((err, _req, res, _next) => {
    const status = Number.isInteger(err.status) ? err.status : 500;
    res.status(status).json({ error: err.message });
  });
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

function makeMemoryCollection(initialEntries = []) {
  const store = new Map(initialEntries.map(([id, data]) => [id, { ...data }]));
  return {
    store,
    doc(id) {
      return {
        id,
        async get() {
          const data = store.get(id);
          return { id, exists: data !== undefined, data: () => (data ? { ...data } : undefined) };
        },
        async set(data, opts) {
          if (opts?.merge && store.has(id)) {
            store.set(id, { ...store.get(id), ...data });
          } else {
            store.set(id, { ...data });
          }
        },
        async update(data) {
          if (!store.has(id)) throw new Error("NOT_FOUND");
          store.set(id, { ...store.get(id), ...data });
        },
        async delete() {
          store.delete(id);
        }
      };
    },
    limit() {
      return this;
    },
    orderBy() {
      return this;
    },
    where(field, op, value) {
      assert.equal(op, "==");
      return {
        async get() {
          const docs = [];
          for (const [id, data] of store.entries()) {
            if (data[field] === value) {
              docs.push({
                id,
                ref: { id, __store: store },
                data: () => ({ ...data })
              });
            }
          }
          return { docs };
        }
      };
    },
    async get() {
      const docs = [];
      for (const [id, data] of store.entries()) {
        docs.push({ id, ref: { id, __store: store }, data: () => ({ ...data }) });
      }
      return { docs };
    }
  };
}

function makeBatchDb(trackedBatches = []) {
  return {
    async getAll(...refs) {
      return Promise.all(refs.map((ref) => ref.get()));
    },
    batch() {
      const ops = [];
      return {
        delete(ref) { ops.push({ type: "delete", ref }); },
        update(ref, data) { ops.push({ type: "update", ref, data }); },
        set(ref, data, options) { ops.push({ type: "set", ref, data, options }); },
        async commit() {
          trackedBatches.push(ops);
          for (const op of ops) {
            if (op.type === "delete") {
              if (typeof op.ref.delete === "function") await op.ref.delete();
              else op.ref.__store?.delete(op.ref.id);
            } else if (op.type === "update") {
              if (typeof op.ref.update === "function") await op.ref.update(op.data);
              else if (op.ref.__store?.has(op.ref.id)) {
                op.ref.__store.set(op.ref.id, { ...op.ref.__store.get(op.ref.id), ...op.data });
              }
            } else if (op.type === "set") {
              if (typeof op.ref.set === "function") await op.ref.set(op.data, op.options);
              else op.ref.__store?.set(op.ref.id, { ...op.data });
            }
          }
        }
      };
    }
  };
}

// =========================================================================
// 1. SEC-08: Calendar RRULE CPU DoS prevention
// =========================================================================
test("SEC-08: malicious RRULE (INTERVAL=999999;UNTIL=99991231;BYDAY=XX) fails with 400 in < 10ms", async () => {
  const maliciousEvent = {
    summary: "DoS event",
    start: { dateTime: "2026-01-01T09:00:00Z" },
    end: { dateTime: "2026-01-01T10:00:00Z" },
    recurrence: ["RRULE:FREQ=WEEKLY;INTERVAL=999999;UNTIL=99991231;BYDAY=XX"]
  };
  const started = performance.now();
  assert.throws(() => assertRepeatOccurrenceLimit(maliciousEvent), (err) => err.status === 400);
  const elapsedMs = performance.now() - started;
  assert.ok(elapsedMs < 10, `expected < 10ms, took ${elapsedMs.toFixed(2)}ms`);

  let fetchCalled = false;
  const router = createCalendarRouter({
    getFreshAccessToken: async () => "token",
    lockedActivitiesCol: () => makeMemoryCollection(),
    fetchImpl: async () => {
      fetchCalled = true;
      return new Response("{}", { status: 200 });
    }
  });
  await withServer(router, async (baseUrl) => {
    const t0 = performance.now();
    const res = await fetch(`${baseUrl}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(maliciousEvent)
    });
    const ms = performance.now() - t0;
    assert.equal(res.status, 400);
    assert.equal(fetchCalled, false);
    assert.ok(ms < 100, `HTTP route took too long: ${ms.toFixed(2)}ms`);
  });
});

test("SEC-08: RRULE rejects invalid BYDAY, >5y span, lowercase bypass, duplicate RRULE, and RDATE; allows valid RRULE+EXDATE", () => {
  const base = {
    start: { dateTime: "2026-01-01T09:00:00Z" },
    end: { dateTime: "2026-01-01T10:00:00Z" }
  };
  assert.throws(() => assertRepeatOccurrenceLimit({ ...base, recurrence: ["RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=20260601;BYDAY=XX"] }), (e) => e.status === 400);
  assert.throws(() => assertRepeatOccurrenceLimit({ ...base, recurrence: ["RRULE:FREQ=WEEKLY;INTERVAL=1;UNTIL=20350101;BYDAY=MO"] }), (e) => e.status === 400);
  assert.throws(() => assertRepeatOccurrenceLimit({ ...base, recurrence: ["rrule:freq=daily;count=99"] }), (e) => e.status === 400);
  assert.throws(() => assertRepeatOccurrenceLimit({ ...base, recurrence: ["RRULE:FREQ=DAILY;COUNT=2", "rrule:FREQ=DAILY;COUNT=2"] }), (e) => e.status === 400);
  assert.throws(() => assertRepeatOccurrenceLimit({ ...base, recurrence: ["RRULE:FREQ=DAILY;COUNT=2", "RDATE:20260110T090000Z"] }), (e) => e.status === 400);

  // Valid RRULE with preserved EXDATE passes cleanly
  assert.doesNotThrow(() =>
    assertRepeatOccurrenceLimit({
      ...base,
      recurrence: [
        "RRULE:FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE;COUNT=6",
        "EXDATE;TZID=Asia/Bangkok:20260107T090000"
      ]
    })
  );
});

// =========================================================================
// 2. SEC-20: Outbound path traversal & query/body allowlist
// =========================================================================
test("SEC-20: Calendar rejects dot/slash eventIds, allowlists query params & body fields", async () => {
  assert.equal(isValidCalendarEventId(".."), false);
  assert.equal(isValidCalendarEventId("."), false);
  assert.equal(isValidCalendarEventId("abc/def"), false);
  assert.equal(isValidCalendarEventId("abc_20260801T040000Z"), true);

  const outboundCalls = [];
  const router = createCalendarRouter({
    getFreshAccessToken: async () => "token",
    lockedActivitiesCol: () => makeMemoryCollection(),
    fetchImpl: async (url, opts) => {
      outboundCalls.push({ url, opts });
      return new Response(JSON.stringify({ id: "ok" }), { status: 200 });
    }
  });

  await withServer(router, async (baseUrl) => {
    for (const bad of ["%2E%2E", "%2E", "a%2Fb"]) {
      const r1 = await rawRequest(baseUrl, `/events/${bad}`);
      assert.equal(r1.status, 400);
      const r2 = await rawRequest(baseUrl, `/events/${bad}/instances`);
      assert.equal(r2.status, 400);
      const r3 = await rawRequest(baseUrl, `/events/${bad}`, { method: "DELETE" });
      assert.equal(r3.status, 400);
    }
    assert.equal(outboundCalls.length, 0);

    // Query allowlisting & maxResults clamp
    const listRes = await fetch(`${baseUrl}/events?timeMin=2026-01-01T00:00:00Z&fields=secret&key=bad&maxResults=9999`);
    assert.equal(listRes.status, 200);
    const listUrl = new URL(outboundCalls[0].url);
    assert.equal(listUrl.searchParams.get("timeMin"), "2026-01-01T00:00:00Z");
    assert.equal(listUrl.searchParams.get("maxResults"), "250");
    assert.equal(listUrl.searchParams.has("fields"), false);
    assert.equal(listUrl.searchParams.has("key"), false);

    // Body field allowlisting strips unapproved keys like attendees
    const createRes = await fetch(`${baseUrl}/events`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        summary: "Study",
        start: { dateTime: "2026-05-01T09:00:00Z" },
        end: { dateTime: "2026-05-01T10:00:00Z" },
        attendees: [{ email: "victim@example.com" }]
      })
    });
    assert.equal(createRes.status, 201);
    const sentBody = JSON.parse(outboundCalls[1].opts.body);
    assert.equal(sentBody.summary, "Study");
    assert.equal(sentBody.attendees, undefined);
  });
});

test("SEC-20: Google Weather rejects dot-segment path traversal addresses before calling network", async () => {
  for (const badAddress of ["..", ".", "../foo", "foo/..", "foo\\..\\bar", "bad\nline"]) {
    await assert.rejects(() => findGoogleWeatherLocation(badAddress), /รูปแบบชื่อสถานที่ไม่ถูกต้อง/);
  }
});

// =========================================================================
// 3. SEC-12: Prototype-key allowlist bypass & nested delete fix
// =========================================================================
test("SEC-12: prototype keys (toString, constructor, __proto__) rejected on assistant-preferences, ai-weather-plan, Telegram product & weather", async () => {
  // 3a. preferences helper
  for (const protoKey of ["toString", "constructor", "__proto__", "valueOf"]) {
    assert.throws(
      () => normalizeObservationCorrections([{ key: protoKey, value: "18:30" }]),
      (err) => err.status === 400
    );
  }
  assert.equal(({}).homeworkDefaultStart, undefined);

  // 3b. assistant-preferences router (prototype keys -> 400, nested FieldValue.delete on DELETE)
  const prefWrites = [];
  const prefRouter = createAssistantPreferencesRouter({
    assistantPreferencesDoc: () => ({
      async get() { return { data: () => ({}) }; },
      async set(data, opts) { prefWrites.push({ data, opts }); }
    })
  });
  await withServer(prefRouter, async (baseUrl) => {
    for (const protoKey of ["toString", "constructor", "__proto__"]) {
      const putRes = await fetch(`${baseUrl}/${protoKey}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ value: "18:30", enabled: true })
      });
      assert.equal(putRes.status, 400);

      const delCandRes = await fetch(`${baseUrl}/candidates/${protoKey}`, { method: "DELETE" });
      assert.equal(delCandRes.status, 400);

      const delValRes = await fetch(`${baseUrl}/${protoKey}`, { method: "DELETE" });
      assert.equal(delValRes.status, 400);

      const obsRes = await fetch(`${baseUrl}/observations`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ corrections: [{ key: protoKey, value: "18:30" }] })
      });
      assert.equal(obsRes.status, 400);
    }
    assert.equal(prefWrites.length, 0);

    // Valid DELETE uses nested object map, NOT dotted top-level keys
    const delCandOk = await fetch(`${baseUrl}/candidates/homeworkDefaultStart`, { method: "DELETE" });
    assert.equal(delCandOk.status, 200);
    assert.ok(prefWrites[0].data.candidateCorrections?.homeworkDefaultStart);
    assert.equal(Object.hasOwn(prefWrites[0].data, "candidateCorrections.homeworkDefaultStart"), false);

    const delValOk = await fetch(`${baseUrl}/homeworkDefaultStart`, { method: "DELETE" });
    assert.equal(delValOk.status, 200);
    assert.ok(prefWrites[1].data.values?.homeworkDefaultStart);
    assert.equal(Object.hasOwn(prefWrites[1].data, "values.homeworkDefaultStart"), false);
  });

  // 3c. ai-weather-plan router
  let weatherClaimCalled = false;
  const weatherRouter = createAiWeatherPlanRouter({
    claimWeatherUsage: async () => {
      weatherClaimCalled = true;
      return { status: "claimed" };
    },
    find: async () => { throw new Error("should not be called"); },
    lookup: async () => { throw new Error("should not be called"); }
  });
  await withServer(weatherRouter, async (baseUrl) => {
    for (const protoKey of ["toString", "constructor", "__proto__"]) {
      const res = await fetch(`${baseUrl}/weather-plan`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ location: "Bangkok", activity: protoKey, day: "today", durationHours: 1 })
      });
      assert.equal(res.status, 400);
    }
    assert.equal(weatherClaimCalled, false);
  });

  // 3d. Telegram product: callback & productQuestionResponse
  let editCalled = false;
  const handlers = createTelegramWebhookHandlers({
    PRODUCT_QUESTION_NODES,
    productQuestionResponse,
    productQuestionKeyboard,
    answerTelegramCallback: async () => {},
    editTelegramMessage: async () => { editCalled = true; },
    telegramChatOwnerDoc: () => ({ get: async () => ({ data: () => null }) }),
    saveChatMessage: async () => {}
  });
  for (const protoKey of ["toString", "constructor", "__proto__"]) {
    await handlers.handleProductQuestionCallback({
      id: "cb-1",
      data: `product:${protoKey}`,
      message: { message_id: 1, chat: { id: 100, type: "private" } }
    });
    // Direct helper also falls back safely to times node instead of returning Object.prototype[key]
    const fallback = productQuestionResponse(protoKey);
    assert.equal(fallback.node, PRODUCT_QUESTION_NODES.times);
  }
  assert.equal(editCalled, false);

  // 3e. Telegram weather controller ignores prototype keys
  let lookupCalled = false;
  const controller = createWeatherController({
    authDoc: () => ({ get: async () => ({ data: () => ({}) }) }),
    claimUsage: async () => ({ status: "claimed" }),
    releaseUsage: async () => {},
    claimWeatherUsage: async () => ({ status: "claimed" }),
    generate: async () => ({}),
    aiText: () => "",
    quotaText: () => "",
    find: async () => ({ name: "BKK", latitude: 13.75, longitude: 100.5 }),
    lookup: async () => { lookupCalled = true; return {}; }
  });
  for (const action of ["mode:toString", "mode:__proto__", "activity:constructor", "activity:toString"]) {
    const handled = await controller.handle({
      chatId: 99,
      userId: "u1",
      privateChat: true,
      action,
      reply: async () => ({ message_id: 1 })
    });
    assert.equal(handled, true);
  }
  assert.equal(lookupCalled, false);
});

// =========================================================================
// 4. SEC-13: Shared Firestore doc-ID validation across routes
// =========================================================================
test("SEC-13: isValidFirestoreDocId and all routes reject /, ., .., and __reserved__ with 400", async () => {
  for (const bad of ["", "   ", ".", "..", "a/b", "users/victim", "__name__", "__proto__", "bad\x00id", "x".repeat(501)]) {
    assert.equal(isValidFirestoreDocId(bad), false, `should reject ${JSON.stringify(bad)}`);
  }
  for (const good of ["evt123", "evt123_20260801T040000Z", "draft:1700000000", "sleep_2026-04-01_abc"]) {
    assert.equal(isValidFirestoreDocId(good), true, `should accept ${good}`);
  }
  assert.equal(normalizeActivityId("abc_20260801T040000Z"), "abc");

  const badUrlIds = ["%2E%2E", "%2E", "a%2Fb", "__reserved__"];

  // 4a. activity-categories
  const actCatRouter = createActivityCategoriesRouter({
    categoriesCol: () => makeMemoryCollection(),
    activityCategoriesCol: () => makeMemoryCollection(),
    activityTagsCol: () => makeMemoryCollection(),
    lockedActivitiesCol: () => makeMemoryCollection()
  });
  await withServer(actCatRouter, async (baseUrl) => {
    for (const bad of badUrlIds) {
      assert.equal((await rawRequest(baseUrl, `/${bad}/category`)).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad}/category`, { method: "PUT", body: { categoryId: null } })).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad}/tags`, { method: "PUT", body: { tags: [] } })).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad}/lock`, { method: "PUT", body: { locked: true } })).status, 400);
    }
    // Invalid categoryId in body
    const badCatBody = await rawRequest(baseUrl, `/valid-evt/category`, {
      method: "PUT",
      body: { categoryId: "../other" }
    });
    assert.equal(badCatBody.status, 400);
  });

  // 4b. categories (bad IDs + empty PUT)
  const catRouter = createCategoriesRouter({
    db: makeBatchDb(),
    categoriesCol: () => makeMemoryCollection(),
    activityCategoriesCol: () => makeMemoryCollection(),
    lockedActivitiesCol: () => makeMemoryCollection(),
    ensureDefaultCategoriesForUser: async () => {}
  });
  await withServer(catRouter, async (baseUrl) => {
    for (const bad of badUrlIds) {
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "PUT", body: { name: "Work" } })).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "DELETE" })).status, 400);
    }
    assert.equal((await rawRequest(baseUrl, `/valid-id`, { method: "PUT", body: {} })).status, 400);
  });

  // 4c. reminder-groups (bad IDs + empty PUT)
  const grpRouter = createReminderGroupsRouter({
    db: makeBatchDb(),
    reminderGroupsCol: () => makeMemoryCollection(),
    remindersCol: () => makeMemoryCollection()
  });
  await withServer(grpRouter, async (baseUrl) => {
    for (const bad of badUrlIds) {
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "PUT", body: { name: "G" } })).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "DELETE" })).status, 400);
    }
    assert.equal((await rawRequest(baseUrl, `/valid-id`, { method: "PUT", body: {} })).status, 400);
  });

  // 4d. reminders (bad reminderId)
  await withServer(remindersRouter, async (baseUrl) => {
    for (const bad of badUrlIds) {
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "PUT", body: { type: "weekly", title: "Test" } })).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "DELETE" })).status, 400);
    }
  });

  // 4e. activity-archive (bad archiveId & invalid color/fields)
  const archiveRouter = createActivityArchiveRouter({ activityArchiveCol: () => makeMemoryCollection() });
  await withServer(archiveRouter, async (baseUrl) => {
    for (const bad of badUrlIds) {
      const decoded = decodeURIComponent(bad);
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "PUT", body: { archiveId: decoded, title: "T" } })).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad}`, { method: "DELETE" })).status, 400);
    }
    assert.equal(sanitizeArchiveItem({ archiveId: "a1", title: "Valid", color: "javascript:alert(1)" }), null);
    assert.equal(sanitizeArchiveItem({ archiveId: "a1", title: "Valid", archivedAt: "not-a-date" }), null);
    assert.ok(sanitizeArchiveItem({ archiveId: "a1", title: "Valid", color: "#1557B0", archivedAt: "2026-05-01T10:00:00.000Z" }));
  });

  // 4f. fcm-tokens (bad token IDs & 20-token cap)
  const fcmStore = makeMemoryCollection();
  const fcmRouter = createFcmTokensRouter({ fcmTokensCol: () => fcmStore, maxTokensPerUser: 20 });
  await withServer(fcmRouter, async (baseUrl) => {
    for (const bad of ["..", ".", "__reserved__"]) {
      assert.equal((await rawRequest(baseUrl, `/`, { method: "POST", body: { token: bad } })).status, 400);
      assert.equal((await rawRequest(baseUrl, `/${bad.replace(/\./g, "%2E")}`, { method: "DELETE" })).status, 400);
    }
    for (let i = 0; i < 20; i += 1) {
      const res = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: `tok-${i}` }) });
      assert.equal(res.status, 201);
    }
    // Re-posting an existing token is still allowed (upsert)
    assert.equal((await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: "tok-0" }) })).status, 201);
    // 21st distinct token rejected with 400
    const overflowRes = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: "tok-20" }) });
    assert.equal(overflowRes.status, 400);
    assert.equal((await overflowRes.json()).code, "FCM_TOKEN_LIMIT_EXCEEDED");
  });

  // 4g. summary (invalid activity IDs & non-string start never cause 500)
  const summaryRouter = createSummaryRouter({
    db: makeBatchDb(),
    categoriesCol: () => makeMemoryCollection(),
    activityCategoriesCol: () => makeMemoryCollection()
  });
  await withServer(summaryRouter, async (baseUrl) => {
    for (const badActivities of [
      [{ id: "../evil", start: "2026-05-01T09:00:00Z", end: "2026-05-01T10:00:00Z" }],
      [{ id: "a/b", start: "2026-05-01T09:00:00Z", end: "2026-05-01T10:00:00Z" }],
      [{ id: 12345, start: "2026-05-01T09:00:00Z" }],
      [{ id: "ok-1" }] // missing start
    ]) {
      const wRes = await fetch(`${baseUrl}/week`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ activities: badActivities }) });
      assert.equal(wRes.status, 400);
      const dRes = await fetch(`${baseUrl}/day`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: "2026-05-01", activities: badActivities }) });
      assert.equal(dRes.status, 400);
    }
  });

  // 4h. cozy-desk sleep logs doc-ID validation + GET /sleep/logs rate limiter
  const sleepStore = makeMemoryCollection();
  const cozyRouter = createCozyDeskRouter({
    sleepLogsCol: () => sleepStore,
    env: { RENDER: "true" },
    sleepReadRateLimitMax: 2
  });
  await withServer(cozyRouter, async (baseUrl) => {
    for (const bad of ["..", ".", "a/b", "__reserved__"]) {
      const postRes = await rawRequest(baseUrl, `/sleep/logs`, {
        method: "POST",
        body: { record: { id: bad, date: "2026-05-01" } }
      });
      assert.equal(postRes.status, 400);
      const encodedBad = encodeURIComponent(bad).replace(/\./g, "%2E");
      const delRes = await rawRequest(baseUrl, `/sleep/logs/${encodedBad}`, { method: "DELETE" });
      assert.equal(delRes.status, 400);
    }
    assert.equal((await fetch(`${baseUrl}/sleep/logs`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/sleep/logs`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/sleep/logs`)).status, 429);
  });
});

// =========================================================================
// 5. SEC-15 & SEC-19: Server-side Activity Lock + Batch Chunking + Reminders bounds
// =========================================================================
test("SEC-15: locked activities cannot be patched/deleted via Calendar, re-categorized/re-tagged, or indirectly unlinked by category delete", async () => {
  const lockedCol = makeMemoryCollection([["evt-locked", { locked: true }]]);
  const categoriesStore = makeMemoryCollection([["cat-1", { name: "Deep Work", color: "#1557B0" }]]);
  const actCatStore = makeMemoryCollection([["evt-locked", { categoryId: "cat-1" }]]);
  const actTagStore = makeMemoryCollection();

  let googleCalled = false;
  const calRouter = createCalendarRouter({
    getFreshAccessToken: async () => "token",
    lockedActivitiesCol: () => lockedCol,
    fetchImpl: async () => {
      googleCalled = true;
      return new Response("{}", { status: 200 });
    }
  });
  await withServer(calRouter, async (baseUrl) => {
    // Base ID & recurring occurrence ID are both blocked
    for (const targetId of ["evt-locked", "evt-locked_20260801T040000Z"]) {
      const patchRes = await fetch(`${baseUrl}/events/${targetId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ summary: "Tampered" })
      });
      assert.equal(patchRes.status, 423);
      assert.equal((await patchRes.json()).code, "ACTIVITY_LOCKED");

      const delRes = await fetch(`${baseUrl}/events/${targetId}`, { method: "DELETE" });
      assert.equal(delRes.status, 423);
      assert.equal((await delRes.json()).code, "ACTIVITY_LOCKED");
    }
    assert.equal(googleCalled, false);
  });

  const actCatRouter = createActivityCategoriesRouter({
    categoriesCol: () => categoriesStore,
    activityCategoriesCol: () => actCatStore,
    activityTagsCol: () => actTagStore,
    lockedActivitiesCol: () => lockedCol
  });
  await withServer(actCatRouter, async (baseUrl) => {
    const catPut = await fetch(`${baseUrl}/evt-locked/category`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ categoryId: null })
    });
    assert.equal(catPut.status, 423);
    assert.equal((await catPut.json()).code, "ACTIVITY_LOCKED");

    const tagsPut = await fetch(`${baseUrl}/evt-locked/tags`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags: ["hacked"] })
    });
    assert.equal(tagsPut.status, 423);

    // Unlocking itself still succeeds
    const unlockRes = await fetch(`${baseUrl}/evt-locked/lock`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locked: false })
    });
    assert.equal(unlockRes.status, 200);
    assert.equal(lockedCol.store.has("evt-locked"), false);
  });

  // Re-lock and test DELETE /api/categories/:id rejects 423
  lockedCol.store.set("evt-locked", { locked: true });
  const catRouter = createCategoriesRouter({
    db: makeBatchDb(),
    categoriesCol: () => categoriesStore,
    activityCategoriesCol: () => actCatStore,
    lockedActivitiesCol: () => lockedCol,
    ensureDefaultCategoriesForUser: async () => {}
  });
  await withServer(catRouter, async (baseUrl) => {
    const delRes = await fetch(`${baseUrl}/cat-1`, { method: "DELETE" });
    assert.equal(delRes.status, 423);
    assert.equal((await delRes.json()).code, "ACTIVITY_LOCKED");
    assert.equal(categoriesStore.store.has("cat-1"), true);
    assert.equal(actCatStore.store.has("evt-locked"), true);
  });
});

test("SEC-19: batch chunking splits > 450 operations across multiple commits and reminders rejects invalid field types", async () => {
  const committedBatches = [];
  const db = makeBatchDb(committedBatches);
  const linkedEntries = Array.from({ length: 500 }, (_, i) => [`act-${i}`, { categoryId: "cat-big" }]);
  const categoriesStore = makeMemoryCollection([["cat-big", { name: "Big", color: "#1557B0" }]]);
  const actCatStore = makeMemoryCollection(linkedEntries);
  const catRouter = createCategoriesRouter({
    db,
    categoriesCol: () => categoriesStore,
    activityCategoriesCol: () => actCatStore,
    lockedActivitiesCol: () => makeMemoryCollection(),
    ensureDefaultCategoriesForUser: async () => {}
  });
  await withServer(catRouter, async (baseUrl) => {
    const delRes = await fetch(`${baseUrl}/cat-big`, { method: "DELETE" });
    assert.equal(delRes.status, 204);
    assert.equal(committedBatches.length, 2); // 450 + 51 = 501 ops
    assert.equal(committedBatches[0].length, 450);
    assert.equal(committedBatches[1].length, 51);
    assert.equal(categoriesStore.store.size, 0);
    assert.equal(actCatStore.store.size, 0);
  });

  // commitBatchInChunks unit check
  const batches2 = [];
  const count = await commitBatchInChunks(
    makeBatchDb(batches2),
    Array.from({ length: 10 }, () => ({ type: "delete", ref: { delete: async () => {} } })),
    4
  );
  assert.equal(count, 3);
  assert.deepEqual(batches2.map((b) => b.length), [4, 4, 2]);

  // Reminders field bounds
  assert.ok(sanitizeReminderFields({ type: "weekly", title: "Drink water", enabled: true, time: "09:30", windowStart: "08:00", windowEnd: "21:00", amount: 2, durationMs: 60000 }));
  assert.ok(sanitizeReminderFields({ type: "interval", title: "Drink water", enabled: true, amount: 30, unit: "minutes", windowStart: "08:00", windowEnd: "18:00" }));
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", enabled: "yes" }), null);
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", windowStart: "25:99" }), null);
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", time: "bad" }), null);
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", amount: -1 }), null);
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", amount: Infinity }), null);
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", durationMs: 99999999999 }), null);
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", groupId: "../evil" }), null);
  assert.equal(sanitizeReminderFields({ type: "weekly", title: "Bad", activityId: "a/b" }), null);
});

// =========================================================================
// 6. SEC-11: Telegram linking private-chat enforcement, atomic consume & relink cleanup
// =========================================================================
test("SEC-11: Telegram /start <token> rejects group chats, consumes atomically, and cleans old owner/chat/priority-news on relink", async () => {
  const prevSecret = process.env.TELEGRAM_WEBHOOK_SECRET;
  process.env.TELEGRAM_WEBHOOK_SECRET = "phase3-webhook-secret";

  try {
    const links = new Map([["tok-relink", { userId: "user-b", expiresAt: Date.now() + 60_000 }]]);
    const chatOwners = new Map([
      ["100", { userId: "user-a", updatedAt: 1 }],
      ["200", { userId: "user-b", updatedAt: 1 }]
    ]);
    const auths = new Map([
      ["user-a", { chatId: "100", chatOwnerIndexedFor: "100", connectedAt: "2026-01-01T00:00:00Z" }],
      ["user-b", { chatId: "200", chatOwnerIndexedFor: "200", connectedAt: "2026-01-01T00:00:00Z" }]
    ]);
    const priorityNews = new Map([
      ["user-a", { userId: "user-a", chatId: "100", topic: "AI" }],
      ["user-b", { userId: "user-b", chatId: "200", topic: "Tech" }]
    ]);

    const makeRef = (map, key) => ({
      __map: map,
      __key: String(key),
      async get() {
        const val = map.get(String(key));
        return { exists: val !== undefined, data: () => (val ? { ...val } : undefined) };
      }
    });

    const db = {
      async runTransaction(fn) {
        let wrote = false;
        const tx = {
          async get(ref) {
            if (wrote) throw new Error("Firestore transactions require all reads before writes");
            return ref.get();
          },
          set(ref, data, opts) {
            wrote = true;
            const prev = opts?.merge && ref.__map.has(ref.__key) ? { ...ref.__map.get(ref.__key) } : {};
            const next = { ...prev };
            for (const [k, v] of Object.entries(data)) {
              if (v === FieldValue.delete() || v?.constructor?.name === "DeleteTransform") {
                delete next[k];
              } else {
                next[k] = v;
              }
            }
            ref.__map.set(ref.__key, next);
          },
          delete(ref) {
            wrote = true;
            ref.__map.delete(ref.__key);
          }
        };
        return fn(tx);
      }
    };

    const sentReplies = [];
    const handlers = createTelegramWebhookHandlers({
      db,
      FieldValue,
      priorityNewsSubscriptionDoc: (uid) => makeRef(priorityNews, uid),
      telegramLinkDoc: (token) => makeRef(links, token),
      telegramChatOwnerDoc: (chatId) => makeRef(chatOwners, chatId),
      telegramAuthDoc: (uid) => makeRef(auths, uid),
      isAnnouncementAdmin: (chatId) => String(chatId) === "100",
      announcementDoc: () => makeRef(new Map(), "main"),
      normalizeAnnouncementConfig: (d) => d,
      formatAnnouncementPanel: () => "panel",
      announcementInlineKeyboard: () => ({}),
      answerTelegramCallback: async (_id, text) => { sentReplies.push({ kind: "cb", text }); },
      editTelegramMessage: async () => { sentReplies.push({ kind: "edit" }); },
      sendTelegram: async (chatId, text) => { sentReplies.push({ kind: "send", chatId, text }); },
      sendChatReply: async (uid, chatId, text) => { sentReplies.push({ kind: "chatReply", uid, chatId, text }); },
      saveChatMessage: async () => {},
      pendingAnnouncementMessageEdits: new Map(),
      pendingTelegramNewsInputs: new Map(),
      weatherController: { handle: async () => false },
      PRODUCT_QUESTION_NODES,
      productQuestionResponse,
      productQuestionKeyboard,
      productNodeForText: () => "times",
      answerTimesQuestion: () => null,
      isTelegramFreeAiAllowed: () => false,
      CUSTOM_COMMAND_KEYBOARD: {}
    });

    const invokeWebhook = async (body) => {
      let statusCode = 200;
      const req = {
        body,
        get: (name) => (name.toLowerCase() === "x-telegram-bot-api-secret-token" ? "phase3-webhook-secret" : undefined)
      };
      const res = {
        sendStatus(code) { statusCode = code; return this; }
      };
      await handlers.telegramWebhook(req, res, (err) => { throw err; });
      return statusCode;
    };

    // 1) Group chat linking MUST be rejected without consuming token
    assert.equal(await invokeWebhook({
      message: { message_id: 1, chat: { id: -999, type: "group" }, from: { id: 100 }, text: "/start tok-relink" }
    }), 200);
    assert.equal(links.has("tok-relink"), true, "group chat must not consume token");
    assert.equal(chatOwners.has("-999"), false, "group chat must not become owner");

    // 2) Group chat /announce and announce:* callback MUST be rejected even if chatId matches admin
    sentReplies.length = 0;
    await invokeWebhook({
      message: { message_id: 2, chat: { id: 100, type: "group" }, from: { id: 100 }, text: "/announce" }
    });
    assert.ok(sentReplies.some((r) => /แชทส่วนตัว/.test(r.text || "")));

    sentReplies.length = 0;
    await handlers.handleAnnouncementCallback({
      id: "cb-admin-group",
      data: "announce:toggle",
      from: { id: 100 },
      message: { message_id: 3, chat: { id: 100, type: "group" } }
    });
    assert.equal(sentReplies.some((r) => r.kind === "edit"), false, "group announce callback must not edit panel");

    // 3) Private chat relink: user-b links chat 100 (previously owned by user-a; user-b previously had chat 200)
    sentReplies.length = 0;
    assert.equal(await invokeWebhook({
      message: { message_id: 4, chat: { id: 100, type: "private" }, from: { id: 100 }, text: "/start tok-relink" }
    }), 200);

    // Token consumed atomically
    assert.equal(links.has("tok-relink"), false);
    // New mapping points chat 100 -> user-b
    assert.equal(chatOwners.get("100")?.userId, "user-b");
    assert.equal(auths.get("user-b")?.chatId, "100");
    assert.equal(auths.get("user-b")?.chatOwnerIndexedFor, "100");
    // Previous owner (user-a) cleanly unlinked & priority news deleted
    assert.equal(auths.get("user-a")?.chatId, undefined);
    assert.equal(auths.get("user-a")?.chatOwnerIndexedFor, undefined);
    assert.equal(priorityNews.has("user-a"), false);
    // User-b's old chat (200) removed from chatOwners & priority news moved to chat 100
    assert.equal(chatOwners.has("200"), false);
    assert.equal(priorityNews.get("user-b")?.chatId, "100");

    // 4) Replaying the same token does nothing
    sentReplies.length = 0;
    await invokeWebhook({
      message: { message_id: 5, chat: { id: 300, type: "private" }, from: { id: 300 }, text: "/start tok-relink" }
    });
    assert.equal(chatOwners.has("300"), false);
    assert.equal(sentReplies.length, 0);
  } finally {
    if (prevSecret === undefined) delete process.env.TELEGRAM_WEBHOOK_SECRET;
    else process.env.TELEGRAM_WEBHOOK_SECRET = prevSecret;
  }
});
