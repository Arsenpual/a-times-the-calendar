const crypto = require("node:crypto");
const { createTtsLruCache, sanitizeTtsInput } = require("./gemini-tts.js");

const GOOGLE_CLOUD_TTS_ENDPOINT = "https://texttospeech.googleapis.com/v1/text:synthesize";
const DEFAULT_CLOUD_THAI_VOICE = "th-TH-Chirp3-HD-Achird";
const DEFAULT_CLOUD_EN_VOICE = "en-US-Chirp3-HD-Achird";
const DEFAULT_CLOUD_SPEAKING_RATE = 0.88;
const DEFAULT_SWITCH_PAUSE_MS = 350;
const CLOUD_TTS_TIMEOUT_MS = 15_000;

const THAI_CHAR_RE = /[\u0E00-\u0E7F]/;
const LATIN_WORD_RE = /[A-Za-z][A-Za-z0-9'’._-]*(?:\s+[A-Za-z][A-Za-z0-9'’._-]*)*/g;

const sharedCloudTtsCache = createTtsLruCache({ maxEntries: 80 });

function escapeSsmlText(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Split mixed Thai + English text (and slash-separated notification paths like
 * `activity/หมวดหมู่/ชื่อกิจกรรม`) into ordered language runs.
 */
function segmentCloudTtsText(rawText) {
  const clean = sanitizeTtsInput(rawText);
  if (!clean) return [];

  const pathParts = clean
    .split(/\s*\/+\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  const segments = [];

  for (const part of pathParts) {
    if (!THAI_CHAR_RE.test(part)) {
      segments.push({ lang: /[A-Za-z]/.test(part) ? "en-US" : "th-TH", text: part });
      continue;
    }

    let lastIndex = 0;
    LATIN_WORD_RE.lastIndex = 0;
    let match;
    while ((match = LATIN_WORD_RE.exec(part)) !== null) {
      const before = part.slice(lastIndex, match.index).trim();
      if (before) segments.push({ lang: "th-TH", text: before });
      const englishRun = match[0].trim();
      if (englishRun) segments.push({ lang: "en-US", text: englishRun });
      lastIndex = match.index + match[0].length;
    }
    const tail = part.slice(lastIndex).trim();
    if (tail) segments.push({ lang: "th-TH", text: tail });
  }

  return segments.length > 0 ? segments : [{ lang: "th-TH", text: clean }];
}

/**
 * Build bilingual SSML using Chirp 3: HD male voices (`th-TH-Chirp3-HD-Achird` +
 * `en-US-Chirp3-HD-Achird`) with an explicit `<break>` pause between every
 * slash boundary and language switch so accents never bleed together.
 */
function buildBilingualCloudSsml(
  rawText,
  {
    thaiVoice = DEFAULT_CLOUD_THAI_VOICE,
    englishVoice = DEFAULT_CLOUD_EN_VOICE,
    pauseMs = DEFAULT_SWITCH_PAUSE_MS,
  } = {}
) {
  const segments = segmentCloudTtsText(rawText);
  if (segments.length === 0) return "";

  const breakTag = `<break time="${Math.max(100, Math.min(2000, Number(pauseMs) || DEFAULT_SWITCH_PAUSE_MS))}ms"/>`;
  const body = segments
    .map((seg) => {
      const voiceName = seg.lang === "en-US" ? englishVoice : thaiVoice;
      return `<voice name="${escapeSsmlText(voiceName)}">${escapeSsmlText(seg.text)}</voice>`;
    })
    .join(breakTag);

  return `<speak>${body}</speak>`;
}

function resolveCloudTtsApiKey(env = process.env) {
  const key = String(env?.GOOGLE_CLOUD_TTS_API_KEY || "").trim();
  return key || null;
}

function hasGoogleCloudTtsConfig(env = process.env) {
  return Boolean(resolveCloudTtsApiKey(env));
}

function parseSpeakingRate(rawRate) {
  const num = Number(rawRate);
  if (!Number.isFinite(num)) return DEFAULT_CLOUD_SPEAKING_RATE;
  return Math.max(0.25, Math.min(2.0, num));
}

/**
 * Synthesize speech via Google Cloud Text-to-Speech REST API (`v1/text:synthesize`)
 * using Chirp 3: HD bilingual male voices + SSML pauses + LRU cache.
 */
async function synthesizeGoogleCloudSpeech({
  text,
  env = process.env,
  fetchImpl = typeof fetch === "function" ? fetch : null,
  cache = sharedCloudTtsCache,
} = {}) {
  const apiKey = resolveCloudTtsApiKey(env);
  if (!apiKey) {
    const err = new Error("ยังไม่ได้ตั้งค่า GOOGLE_CLOUD_TTS_API_KEY");
    err.status = 503;
    err.code = "CLOUD_TTS_NOT_CONFIGURED";
    throw err;
  }

  const thaiVoice = String(env?.GOOGLE_CLOUD_TTS_THAI_VOICE || DEFAULT_CLOUD_THAI_VOICE).trim();
  const englishVoice = String(env?.GOOGLE_CLOUD_TTS_EN_VOICE || DEFAULT_CLOUD_EN_VOICE).trim();
  const speakingRate = parseSpeakingRate(env?.GOOGLE_CLOUD_TTS_SPEAKING_RATE);
  const ssml = buildBilingualCloudSsml(text, { thaiVoice, englishVoice });
  if (!ssml) {
    const err = new Error("กรุณาระบุข้อความสำหรับอ่านออกเสียง");
    err.status = 400;
    err.code = "INVALID_TTS_TEXT";
    throw err;
  }

  const cacheKey = crypto
    .createHash("sha256")
    .update(`gcp-tts|${thaiVoice}|${englishVoice}|${speakingRate}|${ssml}`)
    .digest("hex");

  const cached = cache?.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      cached: true,
    };
  }

  if (typeof fetchImpl !== "function") {
    const err = new Error("ไม่พบ fetch สำหรับเรียก Google Cloud TTS");
    err.status = 503;
    err.code = "CLOUD_TTS_UNAVAILABLE";
    throw err;
  }

  const requestBody = {
    input: { ssml },
    voice: {
      languageCode: "th-TH",
      name: thaiVoice,
    },
    audioConfig: {
      audioEncoding: "MP3",
      speakingRate,
    },
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CLOUD_TTS_TIMEOUT_MS);
  let response;
  let payload;
  try {
    response = await fetchImpl(GOOGLE_CLOUD_TTS_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: controller.signal,
    });
    payload = await response.json().catch(() => ({}));
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const err = new Error(payload?.error?.message || `Google Cloud TTS failed (${response.status})`);
    err.status = response.status;
    err.code = payload?.error?.status || (response.status === 429 ? "RESOURCE_EXHAUSTED" : "CLOUD_TTS_ERROR");
    throw err;
  }

  const audioBase64 = typeof payload?.audioContent === "string" ? payload.audioContent.trim() : "";
  if (!audioBase64) {
    const err = new Error("Google Cloud TTS ไม่ได้ส่งข้อมูลเสียงกลับมา");
    err.status = 502;
    err.code = "EMPTY_CLOUD_TTS_AUDIO";
    throw err;
  }

  const result = {
    audioBase64,
    mimeType: "audio/mpeg",
    provider: "google-cloud-tts",
    model: "chirp3-hd",
    voice: thaiVoice,
  };
  cache?.set(cacheKey, result);
  return {
    ...result,
    cached: false,
  };
}

module.exports = {
  GOOGLE_CLOUD_TTS_ENDPOINT,
  DEFAULT_CLOUD_THAI_VOICE,
  DEFAULT_CLOUD_EN_VOICE,
  DEFAULT_CLOUD_SPEAKING_RATE,
  segmentCloudTtsText,
  buildBilingualCloudSsml,
  hasGoogleCloudTtsConfig,
  synthesizeGoogleCloudSpeech,
};
