import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_VOICE_PRESET_ID,
  MINA_VOICE_OPTIONS,
  createMinaVoiceController,
  pickNewActivityRoomNotification,
  pickPreferredThaiVoice,
  pickPreferredUsEnglishVoice,
  resolveAvailableVoicePresetId,
  sanitizeTextForSpeech,
  segmentBilingualSpeech,
} from "./mina-voice-tts.js";

test("sanitizeTextForSpeech strips markdown, links, code blocks, and emojis cleanly", () => {
  const input = `
### สรุปวันนี้ 🎯
- **ประชุมทีม** เวลา 10:00 ดูที่ [ปฏิทิน](https://calendar.google.com)
- ลิงก์เปล่า https://example.com/secret
\`\`\`js
console.log("hidden");
\`\`\`
`;
  const result = sanitizeTextForSpeech(input);
  assert.ok(result.includes("สรุปวันนี้"));
  assert.ok(result.includes("ประชุมทีม เวลา 10:00 ดูที่ ปฏิทิน"));
  assert.ok(result.includes("โค้ดตัวอย่าง"));
  assert.equal(result.includes("https://"), false);
  assert.equal(result.includes("```"), false);
  assert.equal(result.includes("**"), false);
  assert.equal(result.includes("🎯"), false);
});

test("sanitizeTextForSpeech caps long speech at maxChars", () => {
  const longText = "ทดสอบข้อความยาวมาก ".repeat(50);
  const result = sanitizeTextForSpeech(longText, { maxChars: 120 });
  assert.ok(result.length <= 120);
  assert.ok(result.length > 0);
});

test("pickPreferredThaiVoice prioritizes Thai male voices (Niwat) over female/non-Thai voices", () => {
  const voices = [
    { name: "Google US English", lang: "en-US" },
    { name: "Microsoft Premwadee Online (Natural) - Thai", lang: "th-TH" },
    { name: "Microsoft Niwat Online (Natural) - Thai", lang: "th-TH" },
  ];
  const picked = pickPreferredThaiVoice(voices);
  assert.equal(picked?.name, "Microsoft Niwat Online (Natural) - Thai");
  assert.equal(pickPreferredThaiVoice([{ name: "English", lang: "en-US" }]), null);
});

test("createMinaVoiceController speaks, tracks state, and stops immediately on stop()", () => {
  const spoken = [];
  let cancelCount = 0;
  const stateHistory = [];

  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = "";
      this.voice = null;
      this.onend = null;
      this.onerror = null;
    }
  }

  const fakeSynth = {
    getVoices: () => [{ name: "Google ไทย", lang: "th-TH" }],
    speak: (utterance) => {
      spoken.push(utterance);
    },
    cancel: () => {
      cancelCount += 1;
    },
  };

  const controller = createMinaVoiceController({
    speechSynthesisImpl: fakeSynth,
    UtteranceCtor: FakeUtterance,
    onStateChange: (state) => stateHistory.push(state),
  });

  assert.equal(controller.isSupported(), true);
  assert.equal(controller.speak("**สวัสดีครับ** พร้อมลุยงาน!", { id: "msg-1" }), true);
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].text, "สวัสดีครับ พร้อมลุยงาน!");
  assert.equal(spoken[0].lang, "th-TH");
  assert.equal(controller.getState().isSpeaking, true);
  assert.equal(controller.getState().activeId, "msg-1");

  // Stopping immediately cancels speechSynthesis and resets state.
  controller.stop();
  assert.ok(cancelCount >= 1);
  assert.equal(controller.getState().isSpeaking, false);
  assert.equal(controller.getState().activeId, null);

  // Utterance completion resets state cleanly.
  controller.speak("ข้อความที่สอง", { id: "msg-2" });
  spoken[1].onend();
  assert.equal(controller.getState().isSpeaking, false);
  assert.ok(stateHistory.length >= 3);
});

test("pickNewActivityRoomNotification detects fresh Activity/Reminder notifications and deduplicates mirrors", () => {
  const mountedAtMs = 1_700_000_000_000;
  const seenIds = new Set();
  const seenTextTimestamps = new Map();

  // Historical notifications (before joining, older than 60s, or missing timestamp) are strictly ignored.
  const oldOnly = pickNewActivityRoomNotification({
    telegramMessages: [
      { id: "old-1", kind: "notification", direction: "outgoing", text: "แจ้งเตือนเก่า", createdAt: mountedAtMs - 1_000 },
      { id: "no-ts", kind: "notification", direction: "outgoing", text: "ไม่มีเวลา" },
      { id: "chat-1", kind: "chat", direction: "incoming", text: "คุยทั่วไป", createdAt: mountedAtMs + 5_000 },
    ],
    reminderDueNotifications: [],
    seenIds,
    seenTextTimestamps,
    mountedAtMs,
    nowMs: mountedAtMs + 5_000,
  });
  assert.equal(oldOnly, null);

  // Fresh local reminder notification triggers once.
  const firstHit = pickNewActivityRoomNotification({
    telegramMessages: [],
    reminderDueNotifications: [
      { id: "rem-1", text: "ถึงเวลา: ดื่มน้ำ", createdAt: mountedAtMs + 10_000 },
    ],
    seenIds,
    seenTextTimestamps,
    mountedAtMs,
    nowMs: mountedAtMs + 10_000,
  });
  assert.equal(firstHit?.id, "rem-1");
  assert.equal(firstHit?.text, "ถึงเวลา: ดื่มน้ำ");

  // Mirrored Telegram copy of the exact same reminder within 2 minutes is deduplicated.
  const mirroredDup = pickNewActivityRoomNotification({
    telegramMessages: [
      { id: "tg-rem-1", kind: "notification", direction: "outgoing", text: "ถึงเวลา: ดื่มน้ำ", createdAt: mountedAtMs + 12_000 },
    ],
    reminderDueNotifications: [
      { id: "rem-1", text: "ถึงเวลา: ดื่มน้ำ", createdAt: mountedAtMs + 10_000 },
    ],
    seenIds,
    seenTextTimestamps,
    mountedAtMs,
    nowMs: mountedAtMs + 12_000,
  });
  assert.equal(mirroredDup, null);

  // Fresh Activity Mode notification triggers properly.
  const activityHit = pickNewActivityRoomNotification({
    telegramMessages: [
      { id: "tg-act-1", kind: "notification", direction: "outgoing", text: "อีก 10 นาที: ประชุมทีม", createdAt: mountedAtMs + 20_000 },
    ],
    reminderDueNotifications: [],
    seenIds,
    seenTextTimestamps,
    mountedAtMs,
    nowMs: mountedAtMs + 20_000,
  });
  assert.equal(activityHit?.id, "tg-act-1");
  assert.equal(activityHit?.text, "อีก 10 นาที: ประชุมทีม");
});

test("Hybrid TTS plays Gemini WAV audio first and falls back to Web Speech (rate 0.33) on error", async () => {
  const playedSources = [];
  const spokenFallback = [];

  class FakeAudio {
    constructor(src) {
      this.src = src;
      this.onended = null;
      this.onerror = null;
      this.currentTime = 0;
    }
    play() {
      playedSources.push(this.src);
      return Promise.resolve();
    }
    pause() {}
  }

  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.rate = 1;
      this.lang = "";
      this.onend = null;
      this.onerror = null;
    }
  }

  const fakeSynth = {
    getVoices: () => [{ name: "Google ไทย", lang: "th-TH" }],
    speak: (u) => spokenFallback.push(u),
    cancel: () => {},
  };

  // 1. Primary Gemini TTS succeeds -> plays WAV via Audio without touching Web Speech
  let failRemote = false;
  const controller = createMinaVoiceController({
    speechSynthesisImpl: fakeSynth,
    UtteranceCtor: FakeUtterance,
    AudioCtor: FakeAudio,
    URLImpl: null,
    synthesizeSpeech: async () => {
      if (failRemote) throw new Error("429 quota");
      return { audioBase64: "UklGRg==", mimeType: "audio/wav" };
    },
  });

  controller.speak("สวัสดีจาก Gemini", { id: "g-1" });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(playedSources.length, 1);
  assert.ok(playedSources[0].startsWith("data:audio/wav;base64,"));
  assert.equal(spokenFallback.length, 0);
  assert.equal(controller.getState().provider, "gemini-tts");

  // 2. Gemini TTS fails -> automatically falls back to Web Speech with rate 0.33
  failRemote = true;
  controller.speak("ข้อความสำรอง", { id: "g-2" });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(spokenFallback.length, 1);
  assert.equal(spokenFallback[0].text, "ข้อความสำรอง");
  assert.equal(spokenFallback[0].rate, 0.33);
  assert.equal(controller.getState().provider, "web-speech");

  // 3. stop() cancels in-flight Gemini request so stale audio never plays
  failRemote = false;
  let resolveSlow;
  const slowController = createMinaVoiceController({
    speechSynthesisImpl: fakeSynth,
    UtteranceCtor: FakeUtterance,
    AudioCtor: FakeAudio,
    URLImpl: null,
    synthesizeSpeech: () => new Promise((r) => { resolveSlow = r; }),
  });
  slowController.speak("ข้อความช้า", { id: "g-3" });
  await Promise.resolve();
  slowController.stop();
  resolveSlow({ audioBase64: "UklGRg==", mimeType: "audio/wav" });
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(playedSources.length, 1, "cancelled request must never play audio");
});

test("segmentBilingualSpeech splits activity/ paths and Thai/English runs with pauses", async () => {
  const activitySegments = segmentBilingualSpeech("activity/หมวดงาน/ประชุม Weekly Standup");
  assert.deepEqual(activitySegments, [
    { lang: "en-US", text: "activity" },
    { lang: "th-TH", text: "หมวดงาน" },
    { lang: "th-TH", text: "ประชุม" },
    { lang: "en-US", text: "Weekly Standup" },
  ]);

  const segments = segmentBilingualSpeech("ถึงเวลาประชุม Weekly Standup แล้วครับ");
  assert.deepEqual(segments, [
    { lang: "th-TH", text: "ถึงเวลาประชุม" },
    { lang: "en-US", text: "Weekly Standup" },
    { lang: "th-TH", text: "แล้วครับ" },
  ]);

  const usVoice = pickPreferredUsEnglishVoice([
    { name: "Microsoft Niwat Online (Natural) - Thai", lang: "th-TH" },
    { name: "Microsoft Aria Online (Natural) - English (United States)", lang: "en-US" },
    { name: "Microsoft Guy Online (Natural) - English (United States)", lang: "en-US" },
  ]);
  assert.equal(usVoice?.name, "Microsoft Guy Online (Natural) - English (United States)");

  const spoken = [];
  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = "";
      this.voice = null;
      this.rate = 1;
      this.onend = null;
      this.onerror = null;
    }
  }
  const fakeSynth = {
    getVoices: () => [
      { name: "Microsoft Niwat Online (Natural) - Thai", lang: "th-TH" },
      { name: "Microsoft Guy Online (Natural) - English (United States)", lang: "en-US" },
    ],
    speak: (u) => {
      spoken.push(u);
    },
    cancel: () => {},
  };

  const controller = createMinaVoiceController({
    speechSynthesisImpl: fakeSynth,
    UtteranceCtor: FakeUtterance,
  });

  controller.speak("activity/หมวดงาน/ประชุม", { id: "bi-1" });
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, "en-US");
  assert.equal(spoken[0].text, "activity");
  assert.equal(spoken[0].voice?.name, "Microsoft Guy Online (Natural) - English (United States)");

  // Trigger end of English "activity" -> pauses -> switches to Thai male voice for category name.
  spoken[0].onend();
  assert.equal(spoken.length, 1, "must pause before switching accent");
  await new Promise((r) => setTimeout(r, 360));
  assert.equal(spoken.length, 2);
  assert.equal(spoken[1].lang, "th-TH");
  assert.equal(spoken[1].text, "หมวดงาน");
  assert.equal(spoken[1].voice?.name, "Microsoft Niwat Online (Natural) - Thai");

  spoken[1].onend();
  await new Promise((r) => setTimeout(r, 360));
  assert.equal(spoken.length, 3);
  assert.equal(spoken[2].lang, "th-TH");
  assert.equal(spoken[2].text, "ประชุม");

  spoken[2].onend();
  assert.equal(controller.getState().isSpeaking, false);
});

test("resolveAvailableVoicePresetId allows active presets and rejects muted/unavailable presets", () => {
  assert.equal(resolveAvailableVoicePresetId("niwat-andrew"), "niwat-andrew");
  assert.equal(resolveAvailableVoicePresetId("web-speech"), "web-speech");
  assert.equal(resolveAvailableVoicePresetId("premwadee-aria"), DEFAULT_VOICE_PRESET_ID);
  assert.equal(resolveAvailableVoicePresetId("cloud-chirp3-achird"), DEFAULT_VOICE_PRESET_ID);
  assert.equal(resolveAvailableVoicePresetId("gemini-charon"), DEFAULT_VOICE_PRESET_ID);
  assert.equal(resolveAvailableVoicePresetId("unknown"), DEFAULT_VOICE_PRESET_ID);
  assert.ok(MINA_VOICE_OPTIONS.some((o) => !o.available), "unavailable options must stay muted");
});
