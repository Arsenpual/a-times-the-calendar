const test = require("node:test");
const assert = require("node:assert/strict");
const { Readable } = require("node:stream");
const express = require("express");
const {
  DEFAULT_TTS_MODEL,
  createTtsLruCache,
  insertBilingualSpeechPauses,
  synthesizeMinaSpeech,
} = require("../shared/tts/gemini-tts.js");
const {
  DEFAULT_CLOUD_EN_VOICE,
  DEFAULT_CLOUD_THAI_VOICE,
  buildBilingualCloudSsml,
  synthesizeGoogleCloudSpeech,
} = require("../shared/tts/google-cloud-tts.js");
const {
  DEFAULT_EDGE_EN_VOICE,
  DEFAULT_EDGE_THAI_VOICE,
  MAX_EDGE_SEGMENTS,
  buildSilentMp3PauseBuffer,
  collapseEdgeSegments,
  synthesizeEdgeSpeech,
} = require("../shared/tts/edge-tts.js");
const { createCozyDeskRouter } = require("../features/cozy-desk/cozy-desk.routes.js");

test("synthesizeMinaSpeech calls Gemini 3.8 Flash-Lite TTS and caches repeated text", async () => {
  const calls = [];
  const cache = createTtsLruCache({ maxEntries: 5 });
  const fakeClient = {
    interactions: {
      create: async (payload) => {
        calls.push(payload);
        return {
          output_audio: {
            data: Buffer.from("RIFFfakewav").toString("base64"),
            mime_type: "audio/wav",
          },
        };
      },
    },
  };

  const first = await synthesizeMinaSpeech({
    text: "ถึงเวลาดื่มน้ำแล้วครับ",
    client: fakeClient,
    cache,
  });
  assert.equal(first.cached, false);
  assert.equal(first.model, DEFAULT_TTS_MODEL);
  assert.equal(first.mimeType, "audio/wav");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].model, "gemini-3.8-flash-lite-tts");
  assert.equal(calls[0].response_format.type, "audio");
  assert.equal(calls[0].input[0].content[0].annotations[0].type, "speech_metadata");

  // Second identical request hits LRU cache with zero Gemini calls.
  const second = await synthesizeMinaSpeech({
    text: "ถึงเวลาดื่มน้ำแล้วครับ",
    client: fakeClient,
    cache,
  });
  assert.equal(second.cached, true);
  assert.equal(second.audioBase64, first.audioBase64);
  assert.equal(calls.length, 1);
});

test("insertBilingualSpeechPauses inserts <short pause> on slashes and Thai <-> English boundaries", () => {
  assert.equal(
    insertBilingualSpeechPauses("activity/งาน/ประชุมทีม Weekly Standup"),
    "activity <short pause> งาน <short pause> ประชุมทีม <short pause> Weekly Standup"
  );
  assert.equal(
    insertBilingualSpeechPauses("ถึงเวลาประชุม Weekly Standup แล้วครับ"),
    "ถึงเวลาประชุม <short pause> Weekly Standup <short pause> แล้วครับ"
  );
  assert.equal(insertBilingualSpeechPauses("ถึงเวลาดื่มน้ำแล้วครับ"), "ถึงเวลาดื่มน้ำแล้วครับ");
  assert.equal(insertBilingualSpeechPauses("Weekly Standup"), "Weekly Standup");
});

test("synthesizeMinaSpeech rejects missing GEMINI_API_KEY cleanly with 503", async () => {
  await assert.rejects(
    synthesizeMinaSpeech({
      text: "ทดสอบไม่มีคีย์",
      env: { GEMINI_API_KEY: "" },
      cache: createTtsLruCache(),
    }),
    (err) => err?.status === 503 && err?.code === "MISSING_API_KEY"
  );
});

test("POST /api/cozy-desk/tts returns synthesized WAV and returns fallbackSuggested on error", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = "tts-user-1";
    next();
  });

  let shouldFail = false;
  app.use(
    "/api/cozy-desk",
    createCozyDeskRouter({
      synthesizeSpeech: async ({ text }) => {
        if (shouldFail) {
          const err = new Error("quota exceeded for secret-key-123");
          err.status = 429;
          err.code = "RESOURCE_EXHAUSTED";
          throw err;
        }
        return {
          audioBase64: Buffer.from(`WAV:${text}`).toString("base64"),
          mimeType: "audio/wav",
          model: DEFAULT_TTS_MODEL,
          voice: "Kore",
          cached: false,
        };
      },
    })
  );

  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1. Success path
    const okRes = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "เริ่มประชุมทีม" }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.ok, true);
    assert.equal(okBody.mimeType, "audio/wav");
    assert.ok(okBody.audioBase64);

    // 2. Validation error
    const badRes = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "   " }),
    });
    assert.equal(badRes.status, 400);
    const badBody = await badRes.json();
    assert.equal(badBody.fallbackSuggested, true);

    // 3. Quota error -> safe error with fallbackSuggested: true (no secret leak)
    shouldFail = true;
    const errRes = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "ทดสอบโควต้าเต็ม" }),
    });
    assert.equal(errRes.status, 429);
    const errBody = await errRes.json();
    assert.equal(errBody.fallbackSuggested, true);
    assert.equal(errBody.code, "RESOURCE_EXHAUSTED");
    assert.equal(String(errBody.error).includes("secret-key-123"), false);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("POST /api/cozy-desk/tts enforces dedicated rate limit ONLY for Activity Mode notifications", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = "activity-tts-user";
    next();
  });
  app.use(
    "/api/cozy-desk",
    createCozyDeskRouter({
      activityTtsRateLimitMax: 2,
      activityTtsRateLimitWindowMs: 60_000,
      synthesizeSpeech: async ({ text }) => ({
        audioBase64: Buffer.from(`WAV:${text}`).toString("base64"),
        mimeType: "audio/wav",
        model: DEFAULT_TTS_MODEL,
        voice: "Charon",
        cached: false,
      }),
    })
  );

  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // 1st and 2nd Activity Mode TTS succeed
    for (let i = 1; i <= 2; i += 1) {
      const r = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: `activity/งาน/ประชุม ${i}`, source: "activity-notification" }),
      });
      assert.equal(r.status, 200);
    }

    // 3rd Activity Mode TTS hits dedicated Activity TTS rate limit (429 + fallbackSuggested)
    const blocked = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "activity/งาน/ประชุม 3", source: "activity-notification" }),
    });
    assert.equal(blocked.status, 429);
    const blockedBody = await blocked.json();
    assert.equal(blockedBody.code, "ACTIVITY_TTS_RATE_LIMIT_EXCEEDED");
    assert.equal(blockedBody.fallbackSuggested, true);

    // Reminder TTS and normal chat TTS are NOT blocked by Activity Mode TTS limiter
    const reminderRes = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "reminder/ทำซ้ำเป็นช่วง/ดื่มน้ำ", source: "reminder-notification" }),
    });
    assert.equal(reminderRes.status, 200);

    const chatRes = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "สวัสดีครับ", source: "chat" }),
    });
    assert.equal(chatRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Google Cloud TTS builds bilingual Chirp 3 HD SSML with <break> pauses and caches audio", async () => {
  const ssml = buildBilingualCloudSsml("activity/หมวดงาน/ประชุม Weekly Standup");
  assert.equal(
    ssml,
    `<speak><voice name="${DEFAULT_CLOUD_EN_VOICE}">activity</voice><break time="350ms"/><voice name="${DEFAULT_CLOUD_THAI_VOICE}">หมวดงาน</voice><break time="350ms"/><voice name="${DEFAULT_CLOUD_THAI_VOICE}">ประชุม</voice><break time="350ms"/><voice name="${DEFAULT_CLOUD_EN_VOICE}">Weekly Standup</voice></speak>`
  );

  const calls = [];
  const cache = createTtsLruCache({ maxEntries: 5 });
  const fakeFetch = async (url, init) => {
    calls.push({ url, headers: init.headers, body: JSON.parse(init.body) });
    return {
      ok: true,
      status: 200,
      json: async () => ({ audioContent: Buffer.from("ID3fakemp3").toString("base64") }),
    };
  };

  const first = await synthesizeGoogleCloudSpeech({
    text: "activity/หมวดงาน/ประชุม",
    env: { GOOGLE_CLOUD_TTS_API_KEY: "gcp-test-key" },
    fetchImpl: fakeFetch,
    cache,
  });
  assert.equal(first.cached, false);
  assert.equal(first.provider, "google-cloud-tts");
  assert.equal(first.mimeType, "audio/mpeg");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers["X-Goog-Api-Key"], "gcp-test-key");
  assert.equal(calls[0].body.audioConfig.audioEncoding, "MP3");
  assert.ok(calls[0].body.input.ssml.includes(`<voice name="${DEFAULT_CLOUD_EN_VOICE}">activity</voice>`));

  // Second identical call hits cache with zero network requests.
  const second = await synthesizeGoogleCloudSpeech({
    text: "activity/หมวดงาน/ประชุม",
    env: { GOOGLE_CLOUD_TTS_API_KEY: "gcp-test-key" },
    fetchImpl: fakeFetch,
    cache,
  });
  assert.equal(second.cached, true);
  assert.equal(calls.length, 1);
});

test("POST /api/cozy-desk/tts prioritizes Google Cloud TTS and falls back to Gemini on Cloud error", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = "cloud-tts-user";
    next();
  });

  let failCloud = false;
  app.use(
    "/api/cozy-desk",
    createCozyDeskRouter({
      synthesizeCloudSpeech: async () => {
        if (failCloud) {
          const err = new Error("cloud tts temporarily down");
          err.status = 503;
          throw err;
        }
        return {
          audioBase64: Buffer.from("CLOUDMP3").toString("base64"),
          mimeType: "audio/mpeg",
          provider: "google-cloud-tts",
          model: "chirp3-hd",
          voice: DEFAULT_CLOUD_THAI_VOICE,
          cached: false,
        };
      },
      synthesizeSpeech: async () => ({
        audioBase64: Buffer.from("GEMINIWAV").toString("base64"),
        mimeType: "audio/wav",
        model: DEFAULT_TTS_MODEL,
        voice: "Charon",
        cached: false,
      }),
    })
  );

  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Tier 1: Cloud TTS succeeds
    const r1 = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "สวัสดีครับ" }),
    });
    assert.equal(r1.status, 200);
    const b1 = await r1.json();
    assert.equal(b1.provider, "google-cloud-tts");
    assert.equal(b1.mimeType, "audio/mpeg");

    // Tier 1 fails -> seamlessly falls back to Tier 2 (Gemini TTS)
    failCloud = true;
    const r2 = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "สวัสดีครับ" }),
    });
    assert.equal(r2.status, 200);
    const b2 = await r2.json();
    assert.equal(b2.provider, "gemini-tts");
    assert.equal(b2.mimeType, "audio/wav");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Edge Neural TTS synthesizes bilingual Thai/US-English segments with silent MP3 pauses and caches", async () => {
  const calls = [];
  const cache = createTtsLruCache({ maxEntries: 5 });

  const createClient = () => {
    let selectedVoice = "";
    return {
      setMetadata: async (voice) => {
        selectedVoice = voice;
      },
      toStream: (text, opts) => {
        calls.push({ voice: selectedVoice, text, rate: opts?.rate });
        return {
          audioStream: Readable.from([Buffer.from(`MP3:${selectedVoice}:${text}`)]),
          metadataStream: null,
        };
      },
      close: () => {},
    };
  };

  const first = await synthesizeEdgeSpeech({
    text: "activity/หมวดงาน/ประชุม",
    createClient,
    cache,
    pauseMs: 312,
  });
  assert.equal(first.cached, false);
  assert.equal(first.provider, "edge-tts");
  assert.equal(first.mimeType, "audio/mpeg");
  assert.equal(calls.length, 3);
  assert.equal(calls[0].voice, DEFAULT_EDGE_EN_VOICE);
  assert.equal(calls[0].text, "activity");
  assert.equal(calls[1].voice, DEFAULT_EDGE_THAI_VOICE);
  assert.equal(calls[1].text, "หมวดงาน");
  assert.equal(calls[2].voice, DEFAULT_EDGE_THAI_VOICE);
  assert.equal(calls[2].text, "ประชุม");

  const decoded = Buffer.from(first.audioBase64, "base64");
  const silence = buildSilentMp3PauseBuffer(312);
  assert.ok(decoded.includes(silence), "combined MP3 must include silent pause buffer between segments");

  // Second identical request hits LRU cache with zero Edge calls.
  const second = await synthesizeEdgeSpeech({
    text: "activity/หมวดงาน/ประชุม",
    createClient,
    cache,
    pauseMs: 312,
  });
  assert.equal(second.cached, true);
  assert.equal(calls.length, 3);
});

test("collapseEdgeSegments merges overflow segments beyond MAX_EDGE_SEGMENTS into one th-TH segment", () => {
  // 16 alternating Thai/English segments (> 12)
  const many = Array.from({ length: 8 }, (_, i) => `ไทย${i + 1} English${i + 1}`).join(" ");
  const collapsed = collapseEdgeSegments(many, MAX_EDGE_SEGMENTS);
  assert.equal(collapsed.length, MAX_EDGE_SEGMENTS);
  const last = collapsed[MAX_EDGE_SEGMENTS - 1];
  assert.equal(last.lang, "th-TH");
  assert.ok(last.text.includes("English6"));
  assert.ok(last.text.includes("ไทย8"));
  assert.ok(last.text.includes("English8"));
});

test("POST /api/cozy-desk/tts falls back to Edge TTS on Cloud 403 and applies Cloud cooldown", async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.userId = "edge-fallback-user";
    next();
  });

  let cloudAttempts = 0;
  let edgeAttempts = 0;
  app.use(
    "/api/cozy-desk",
    createCozyDeskRouter({
      synthesizeCloudSpeech: async () => {
        cloudAttempts += 1;
        const err = new Error("Permission denied on the service.");
        err.status = 403;
        err.code = "PERMISSION_DENIED";
        throw err;
      },
      synthesizeEdgeFallbackSpeech: async () => {
        edgeAttempts += 1;
        return {
          audioBase64: Buffer.from("EDGEMP3").toString("base64"),
          mimeType: "audio/mpeg",
          provider: "edge-tts",
          model: "edge-neural",
          voice: DEFAULT_EDGE_THAI_VOICE,
          cached: false,
        };
      },
    })
  );

  const server = await new Promise((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    const r1 = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "สวัสดีครับ" }),
    });
    assert.equal(r1.status, 200);
    const b1 = await r1.json();
    assert.equal(b1.provider, "edge-tts");
    assert.equal(cloudAttempts, 1);
    assert.equal(edgeAttempts, 1);

    // 2nd request skips Cloud TTS immediately during 403 cooldown and goes straight to Edge TTS.
    const r2 = await fetch(`${baseUrl}/api/cozy-desk/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "ข้อความที่สอง" }),
    });
    assert.equal(r2.status, 200);
    const b2 = await r2.json();
    assert.equal(b2.provider, "edge-tts");
    assert.equal(cloudAttempts, 1, "Cloud TTS must stay in cooldown after 403");
    assert.equal(edgeAttempts, 2);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
