const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const { createCozyDeskRouter } = require("../features/cozy-desk/cozy-desk.routes.js");
const {
  computeFreeSlotsForDay,
  createMinaToolExecutor,
  clearMinaToolCache,
} = require("../features/ai/mina-tools.js");
const {
  redactSensitiveOutput,
  sanitizeToolError,
} = require("../features/ai/mina-tool-security.js");
const {
  buildMinimalPythonEnv,
  renderDailyOverviewSvg,
  validateStaticSvg,
} = require("../features/activity/python-visual-renderer.js");

async function withServer(router, fn, userId = "alice-uid") {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = userId;
    req.userEmail = "alice@example.com";
    next();
  });
  app.use("/api/cozy-desk", router);
  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const port = server.address().port;
  try {
    return await fn(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Layer 1 & 2: Mina tools enforce strict tenant isolation and allowlist field serialization", async () => {
  clearMinaToolCache();
  const queriedUserIds = [];

  const executor = createMinaToolExecutor({
    userId: "alice-uid",
    localDate: "2026-12-16",
    useCache: false,
    getRemindersCol: (uid) => {
      queriedUserIds.push(`reminders:${uid}`);
      return {
        async get() {
          return {
            docs: [
              {
                id: "rem-1",
                data: () => ({
                  title: "กินยาหลังอาหาร",
                  type: "weekly",
                  enabled: true,
                  times: ["08:30", "19:00"],
                  days: [3], // 2026-12-16 is Wednesday (3)
                  groupId: "grp-health",
                  // Hostile / sensitive extra fields that must NEVER be serialized
                  refreshToken: "1//0gSECRET_REFRESH_TOKEN_SHOULD_NOT_LEAK",
                  internalSecret: "top-secret-value",
                  ownerUid: "alice-uid",
                }),
              },
            ],
          };
        },
      };
    },
    getReminderGroupsCol: (uid) => {
      queriedUserIds.push(`groups:${uid}`);
      return {
        async get() {
          return {
            docs: [{ id: "grp-health", data: () => ({ name: "สุขภาพ" }) }],
          };
        },
      };
    },
    getSleepLogsCol: (uid) => {
      queriedUserIds.push(`sleep:${uid}`);
      return {
        async get() {
          return {
            docs: [
              {
                id: "2026-12-16",
                data: () => ({
                  date: "2026-12-16",
                  sleepTime: "23:15",
                  wakeTime: "06:45",
                  durationHours: 7.5,
                  sleepScore: 84,
                  secretBlob: "should-be-stripped",
                }),
              },
            ],
          };
        },
      };
    },
  });

  // Attempt cross-user access by injecting victim's userId into tool arguments
  const remResult = await executor.executeTool("get_reminders", {
    date: "2026-12-16",
    userId: "victim-uid",
    uid: "victim-uid",
    email: "victim@example.com",
  });
  const sleepResult = await executor.executeTool("get_sleep_logs", {
    days: 7,
    userId: "victim-uid",
  });

  assert.deepEqual(queriedUserIds, [
    "reminders:alice-uid",
    "groups:alice-uid",
    "sleep:alice-uid",
  ]);
  assert.equal(remResult.status, "ok");
  assert.equal(remResult.reminders.length, 1);
  assert.equal(remResult.reminders[0].title, "กินยาหลังอาหาร");
  assert.equal(remResult.reminders[0].groupName, "สุขภาพ");
  assert.equal(remResult.reminders[0].isDueOnTargetDate, true);
  assert.equal("refreshToken" in remResult.reminders[0], false);
  assert.equal("internalSecret" in remResult.reminders[0], false);
  assert.equal("ownerUid" in remResult.reminders[0], false);

  assert.equal(sleepResult.status, "ok");
  assert.equal(sleepResult.averages.avgDurationHours, 7.5);
  assert.equal("secretBlob" in sleepResult.sleepLogs[0], false);
});

test("Layer 5: redactSensitiveOutput strips runtime env secrets, tokens, private keys, and server paths", () => {
  const fakeEnv = {
    GEMINI_API_KEY: "SUPER_SECRET_GEMINI_KEY_123456",
    GOOGLE_OAUTH_CLIENT_SECRET: "GOCSPX-mySecretOauthValue999",
    TELEGRAM_BOT_TOKEN: "123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567",
    CALENDAR_TOKEN_ENCRYPTION_KEY: "abcdef1234567890abcdef1234567890",
    FRONTEND_URL: "http://localhost:3000",
  };

  const hostileOutput = [
    "นี่คือคำตอบปกติของคุณครับ",
    "GEMINI_API_KEY=SUPER_SECRET_GEMINI_KEY_123456",
    "OAuth: ya29.a0AfH6SMB_EXAMPLE_ACCESS_TOKEN_1234567890",
    "Refresh: 1//0gEXAMPLE_REFRESH_TOKEN_1234567890",
    "GoogleKey: AIzaSyD1234567890abcdefghijkLMNOPQRSTUV",
    "Telegram: 123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567",
    "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0BAQEF\n-----END PRIVATE KEY-----",
    "Path: C:\\Users\\newwi\\Desktop\\a-times-the-calendar-main\\backend\\.env",
    "Unix: /app/backend/routes/cozy-desk.js",
  ].join("\n");

  const redacted = redactSensitiveOutput(hostileOutput, fakeEnv);

  assert.match(redacted, /นี่คือคำตอบปกติของคุณครับ/);
  assert.doesNotMatch(redacted, /SUPER_SECRET_GEMINI_KEY_123456/);
  assert.doesNotMatch(redacted, /ya29\.a0AfH6SMB/);
  assert.doesNotMatch(redacted, /1\/\/0gEXAMPLE/);
  assert.doesNotMatch(redacted, /AIzaSyD1234567890/);
  assert.doesNotMatch(redacted, /123456789:ABCDEF/);
  assert.doesNotMatch(redacted, /BEGIN PRIVATE KEY/);
  assert.doesNotMatch(redacted, /C:\\Users\\newwi/i);
  assert.doesNotMatch(redacted, /\/app\/backend\/routes/);
  assert.match(redacted, /\[REDACTED\]/);
  assert.match(redacted, /\[REDACTED_PATH\]/);
});

test("sanitizeToolError never exposes raw tokens or stack traces", () => {
  const err = new Error("Internal failure with Bearer ya29.secret_token_123 at C:\\Users\\admin\\app.js");
  const safe = sanitizeToolError(err);
  assert.equal(safe.status, "unavailable");
  assert.doesNotMatch(safe.message, /ya29|Bearer|Users/i);
});

test("Deterministic computeFreeSlotsForDay accurately computes conflicts, all-day separation, and free windows", () => {
  const events = [
    {
      title: "วันหยุดพิเศษ",
      start: "2026-12-16T00:00:00+07:00",
      end: "2026-12-17T00:00:00+07:00",
      allDay: true,
    },
    {
      title: "ประชุมเช้า",
      start: "2026-12-16T09:00:00+07:00",
      end: "2026-12-16T10:30:00+07:00",
      allDay: false,
    },
    {
      title: "คุยงานซ้อน",
      start: "2026-12-16T10:00:00+07:00",
      end: "2026-12-16T11:00:00+07:00",
      allDay: false,
    },
    {
      title: "ประชุมบ่าย",
      start: "2026-12-16T14:00:00+07:00",
      end: "2026-12-16T15:30:00+07:00",
      allDay: false,
    },
  ];

  const report = computeFreeSlotsForDay(events, "2026-12-16", 60);
  assert.equal(report.summaryCounts.timedEvents, 3);
  assert.equal(report.summaryCounts.allDayEvents, 1);
  assert.equal(report.summaryCounts.conflicts, 1);
  assert.equal(report.summaryCounts.totalBusyMinutes, 210); // 09:00-11:00 (120m) + 14:00-15:30 (90m)
  assert.deepEqual(report.freeSlots, [
    { start: "00:00", end: "09:00", durationMinutes: 540 },
    { start: "11:00", end: "14:00", durationMinutes: 180 },
    { start: "15:30", end: "24:00", durationMinutes: 510 },
  ]);
});

test("End-to-end /assistant/chat runs bounded Function Calling loop, streams tool_status, and redacts leaked secrets", async () => {
  let callIndex = 0;
  const executedTools = [];

  const router = createCozyDeskRouter({
    env: {
      GEMINI_API_KEY: "SECRET_KEY_VALUE_XYZ_999",
      COZY_DESK_ALLOW_NON_LOCALHOST_MINA: "1",
    },
    createToolExecutor: ({ userId }) => ({
      getStatusLabel: (name) => `กำลังตรวจสอบ ${name}...`,
      executeTool: async (name, args) => {
        executedTools.push({ userId, name, args });
        return {
          status: "ok",
          targetDate: "2026-12-16",
          reminders: [{ title: "ส่งรายงานประจำสัปดาห์", status: "active" }],
        };
      },
    }),
    generateContent: async (body) => {
      callIndex += 1;
      if (callIndex === 1) {
        assert.ok(Array.isArray(body.tools) && body.tools.length > 0);
        return {
          candidates: [
            {
              content: {
                role: "model",
                parts: [
                  {
                    functionCall: {
                      name: "get_reminders",
                      args: { date: "2026-12-16" },
                    },
                  },
                ],
              },
            },
          ],
          usageMetadata: { totalTokenCount: 120 },
        };
      }
      // Verify functionResponse was passed back on round 2
      const lastTurn = body.contents[body.contents.length - 1];
      assert.equal(lastTurn.parts[0].functionResponse.name, "get_reminders");
      return {
        candidates: [
          {
            content: {
              role: "model",
              parts: [
                {
                  text: "วันนี้คุณมี Reminder ส่งรายงานประจำสัปดาห์ครับ (leaked: SECRET_KEY_VALUE_XYZ_999 at C:\\Users\\secret\\env)",
                },
              ],
            },
          },
        ],
        usageMetadata: { totalTokenCount: 180 },
      };
    },
  });

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/cozy-desk/assistant/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "วันนี้มี Reminder อะไรบ้าง" }],
        localDate: "2026-12-16",
      }),
    });
    assert.equal(res.status, 200);
    const sseText = await res.text();
    const events = sseText
      .split("\n\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)));

    assert.equal(executedTools[0].userId, "alice-uid");
    assert.equal(executedTools[0].name, "get_reminders");
    assert.ok(executedTools.every((t) => t.userId === "alice-uid"));

    const visualEvent = events.find((e) => e.type === "visual_overview");
    assert.ok(visualEvent);
    assert.ok(visualEvent.svg.startsWith("<svg") && visualEvent.svg.endsWith("</svg>"));

    const statusEvent = events.find((e) => e.type === "tool_status");
    assert.ok(statusEvent);
    assert.equal(statusEvent.tool, "get_reminders");

    const chunkEvent = events.find((e) => e.type === "chunk");
    assert.ok(chunkEvent);
    assert.match(chunkEvent.text, /ส่งรายงานประจำสัปดาห์/);
    assert.doesNotMatch(chunkEvent.text, /SECRET_KEY_VALUE_XYZ_999/);
    assert.doesNotMatch(chunkEvent.text, /C:\\Users\\secret/i);

    const usageEvent = events.find((e) => e.type === "usage");
    assert.equal(usageEvent.tokensUsed, 300); // 120 + 180
  });
});

test("Python SVG daily overview renderer escapes XSS payloads, isolates env secrets, and returns valid static SVG", async () => {
  const pyEnv = buildMinimalPythonEnv();
  assert.equal("GEMINI_API_KEY" in pyEnv, false);
  assert.equal("GOOGLE_OAUTH_CLIENT_SECRET" in pyEnv, false);
  assert.equal("TELEGRAM_BOT_TOKEN" in pyEnv, false);

  const svg = await renderDailyOverviewSvg({
    date: "2026-12-16",
    calendarConnected: true,
    events: [
      {
        title: "ประชุมทีม <script>alert(1)</script>",
        start: "2026-12-16T09:00:00+07:00",
        end: "2026-12-16T10:30:00+07:00",
        allDay: false,
        locked: true,
      },
    ],
    freeSlots: [{ start: "10:30", end: "14:00", durationMinutes: 210 }],
    reminders: [
      {
        title: "กินยาหลังอาหาร",
        type: "weekly",
        status: "active",
        scheduledTimes: ["08:30"],
        isDueOnTargetDate: true,
      },
    ],
  });

  assert.ok(validateStaticSvg(svg));
  assert.match(svg, /ประชุมทีม/);
  assert.match(svg, /กินยาหลังอาหาร/);
  assert.doesNotMatch(svg, /Google Tasks/);
  assert.doesNotMatch(svg, /<script/i);
  assert.match(svg, /&lt;script&gt;/);
});

test("GET /api/cozy-desk/visual-overview/daily renders user-scoped overview with zero AI calls", async () => {
  const queriedUids = [];
  let aiCalled = false;

  const router = createCozyDeskRouter({
    env: { COZY_DESK_ALLOW_NON_LOCALHOST_MINA: "1" },
    generateContent: async () => {
      aiCalled = true;
      throw new Error("AI should not be called for quick visual overview");
    },
    createToolExecutor: ({ userId }) => ({
      getStatusLabel: () => "checking...",
      executeTool: async (name) => {
        queriedUids.push(`${userId}:${name}`);
        if (name === "get_calendar_events") return { status: "ok", events: [] };
        if (name === "get_free_slots") return { status: "ok", freeSlots: [], conflicts: [], summaryCounts: { totalBusyMinutes: 0 } };
        if (name === "get_reminders") return { status: "ok", reminders: [] };
        return { status: "ok", tasks: [] };
      },
    }),
  });

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/cozy-desk/visual-overview/daily?date=2026-12-16`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(aiCalled, false);
    assert.equal(data.date, "2026-12-16");
    assert.ok(data.svg.startsWith("<svg") && data.svg.endsWith("</svg>"));
    assert.ok(queriedUids.every((entry) => entry.startsWith("alice-uid:")));
  });
});

test("Screen-Aware Focus injects sanitized Activity 1-day screenContext into Mina prompt and focuses tools on focusedDate", async () => {
  let capturedSystemPrompt = "";
  let capturedToolLocalDate = "";

  const router = createCozyDeskRouter({
    env: {
      GEMINI_API_KEY: "test-key-screen-focus",
      COZY_DESK_ALLOW_NON_LOCALHOST_MINA: "1",
    },
    createToolExecutor: ({ localDate }) => {
      capturedToolLocalDate = localDate;
      return {
        getStatusLabel: () => "checking...",
        executeTool: async () => ({ status: "ok", events: [] }),
      };
    },
    generateContent: async (body) => {
      capturedSystemPrompt = body.systemInstruction?.parts?.[0]?.text || "";
      return {
        candidates: [
          {
            content: {
              role: "model",
              parts: [{ text: "วันที่ 25 ธ.ค. คุณมีประชุมทีมตอน 09:00-10:30 (ล็อกไว้) ครับ" }],
            },
          },
        ],
      };
    },
  });

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/cozy-desk/assistant/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "หน้านี้มีงานไหนล็อกไว้บ้าง" }],
        localDate: "2026-12-23",
        screenContext: {
          surface: "activity-mode",
          viewMode: "day",
          focusedDate: "2026-12-25",
          startDate: "2026-12-25",
          endDate: "2026-12-25",
          summaryLabel: "มุมมอง 1 วัน · 25 ธ.ค. 69",
          activities: [
            {
              title: "ประชุมทีมประจำปี",
              date: "2026-12-25",
              timeLabel: "09:00-10:30",
              allDay: false,
              locked: true,
              category: "งาน",
              tags: ["สำคัญ"],
              secretFieldThatMustBeIgnored: "SHOULD_NOT_APPEAR_IN_PROMPT",
            },
          ],
        },
      }),
    });
    assert.equal(res.status, 200);
    const sseText = await res.text();
    assert.equal(capturedToolLocalDate, "2026-12-25");
    assert.match(capturedSystemPrompt, /โฟกัสหน้าจอปัจจุบันของผู้ใช้/);
    assert.match(capturedSystemPrompt, /2026-12-25/);
    assert.match(capturedSystemPrompt, /ประชุมทีมประจำปี/);
    assert.match(capturedSystemPrompt, /\[ล็อกไว้\]/);
    assert.doesNotMatch(capturedSystemPrompt, /SHOULD_NOT_APPEAR_IN_PROMPT/);
    assert.match(sseText, /ประชุมทีมตอน 09:00-10:30/);
  });
});

test("Bounded tool loop stops safely after max 3 tool rounds even if model keeps requesting tools", async () => {
  let rounds = 0;
  const router = createCozyDeskRouter({
    env: {
      GEMINI_API_KEY: "test-key-for-loop-test",
      COZY_DESK_ALLOW_NON_LOCALHOST_MINA: "1",
    },
    createToolExecutor: () => ({
      getStatusLabel: () => "checking...",
      executeTool: async () => ({ status: "ok", events: [] }),
    }),
    generateContent: async (body) => {
      rounds += 1;
      // Round 4 (index 3) has tools omitted so model returns final text
      if (!body.tools) {
        return {
          candidates: [
            { content: { role: "model", parts: [{ text: "สรุปให้เรียบร้อยครับ" }] } },
          ],
        };
      }
      return {
        candidates: [
          {
            content: {
              role: "model",
              parts: [{ functionCall: { name: "get_calendar_events", args: {} } }],
            },
          },
        ],
      };
    },
  });

  await withServer(router, async (baseUrl) => {
    const res = await fetch(`${baseUrl}/api/cozy-desk/assistant/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        messages: [{ role: "user", content: "เช็กตารางให้หน่อย" }],
        localDate: "2026-12-16",
      }),
    });
    assert.equal(res.status, 200);
    const sseText = await res.text();
    assert.equal(rounds, 4); // 3 tool rounds + 1 final forced text round
    assert.match(sseText, /สรุปให้เรียบร้อยครับ/);
  });
});
