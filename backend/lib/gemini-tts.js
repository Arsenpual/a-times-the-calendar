const crypto = require("node:crypto");
const { GoogleGenAI } = require("@google/genai");

function resolveTtsApiKey(env = process.env) {
  const key = String(env?.GEMINI_API_KEY || "").trim();
  if (!key || key === "MY_GEMINI_API_KEY") {
    const error = new Error("ยังไม่ได้ตั้งค่า GEMINI_API_KEY ใน environment ของ backend");
    error.status = 503;
    error.code = "MISSING_API_KEY";
    throw error;
  }
  return key;
}

const DEFAULT_TTS_MODEL = "gemini-3.8-flash-lite-tts";
const DEFAULT_TTS_VOICE = "Charon";
const DEFAULT_TTS_STYLE =
  "speaking slowly, clearly, and calmly; always pronounce English words such as activity or reminder with a clear natural American English (US) accent, pause cleanly whenever switching languages, and pronounce Thai category names and titles in a natural Thai male voice without blending accents";
const MAX_TTS_TEXT_CHARS = 3000;
const MAX_CACHE_ENTRIES = 60;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const TTS_REQUEST_TIMEOUT_MS = 18_000;
const INTERACTIONS_ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";

const ALLOWED_TTS_VOICES = new Set([
  "Kore",
  "Aoede",
  "Leda",
  "Zephyr",
  "Puck",
  "Charon",
  "Fenrir",
  "Orus",
  "Sulafat",
]);

function createTtsLruCache({ maxEntries = MAX_CACHE_ENTRIES, ttlMs = CACHE_TTL_MS } = {}) {
  const store = new Map();

  const get = (key, nowMs = Date.now()) => {
    const entry = store.get(key);
    if (!entry) return null;
    if (nowMs - entry.storedAt > ttlMs) {
      store.delete(key);
      return null;
    }
    // Refresh recency order.
    store.delete(key);
    store.set(key, entry);
    return entry.value;
  };

  const set = (key, value, nowMs = Date.now()) => {
    if (store.has(key)) store.delete(key);
    store.set(key, { value, storedAt: nowMs });
    while (store.size > maxEntries) {
      const oldestKey = store.keys().next().value;
      store.delete(oldestKey);
    }
  };

  const clear = () => store.clear();
  const size = () => store.size;

  return { get, set, clear, size };
}

const sharedTtsCache = createTtsLruCache();

function sanitizeTtsInput(rawText, maxChars = MAX_TTS_TEXT_CHARS) {
  if (typeof rawText !== "string") return "";
  const cleaned = rawText
    .replace(/```[\s\S]*?```/g, " โค้ดตัวอย่าง ")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[*_`~#>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.length > maxChars ? cleaned.slice(0, maxChars).trim() : cleaned;
}

/**
 * Insert Gemini 3.8 TTS `<short pause>` tags at path slashes (`activity/หมวดหมู่/ชื่อ`)
 * and Thai <-> English script transitions so accent switches never bleed together.
 */
function insertBilingualSpeechPauses(text) {
  const clean = String(text || "").trim();
  if (!clean) return "";
  let out = clean
    // Convert notification path separators (e.g. activity/หมวดหมู่/ชื่อ) into explicit pauses.
    .replace(/\s*\/+\s*/g, " <short pause> ");

  if (/[\u0E00-\u0E7F]/.test(out) && /[A-Za-z]/.test(out)) {
    out = out
      .replace(/([\u0E00-\u0E7F])\s*([A-Za-z])/g, "$1 <short pause> $2")
      .replace(/([A-Za-z0-9])\s*([\u0E00-\u0E7F])/g, "$1 <short pause> $2");
  }

  return out
    .replace(/(?:<short pause>\s*){2,}/g, "<short pause> ")
    .replace(/^(?:<short pause>\s*)+|(?:\s*<short pause>)+$/g, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function normalizeTtsVoice(rawVoice) {
  const candidate = String(rawVoice || "").trim();
  if (ALLOWED_TTS_VOICES.has(candidate)) return candidate;
  return DEFAULT_TTS_VOICE;
}

function buildCacheKey({ model, voice, style, text }) {
  return crypto
    .createHash("sha256")
    .update(`${model}|${voice}|${style}|${text}`)
    .digest("hex");
}

function extractAudioBase64FromInteraction(interaction) {
  if (!interaction || typeof interaction !== "object") return null;
  if (typeof interaction.output_audio?.data === "string" && interaction.output_audio.data) {
    return {
      audioBase64: interaction.output_audio.data,
      mimeType: interaction.output_audio.mime_type || "audio/wav",
    };
  }
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (step?.type !== "model_output") continue;
    const contents = Array.isArray(step.content) ? step.content : [];
    for (let j = contents.length - 1; j >= 0; j -= 1) {
      const part = contents[j];
      if (part?.type === "audio" && typeof part.data === "string" && part.data) {
        return {
          audioBase64: part.data,
          mimeType: part.mime_type || "audio/wav",
        };
      }
    }
  }
  const outputs = Array.isArray(interaction.outputs) ? interaction.outputs : [];
  for (let i = outputs.length - 1; i >= 0; i -= 1) {
    const out = outputs[i];
    if (out?.type === "audio" && typeof out.data === "string" && out.data) {
      return {
        audioBase64: out.data,
        mimeType: out.mime_type || "audio/wav",
      };
    }
  }
  return null;
}

/**
 * Synthesize Mina speech using Gemini 3.8 Flash-Lite TTS (Interactions API v1beta)
 * with in-memory LRU caching for repeated reminders/notifications.
 */
async function synthesizeMinaSpeech({
  text,
  voice = DEFAULT_TTS_VOICE,
  style = DEFAULT_TTS_STYLE,
  model = DEFAULT_TTS_MODEL,
  env = process.env,
  client = null,
  fetchImpl = typeof fetch === "function" ? fetch : null,
  cache = sharedTtsCache,
} = {}) {
  const cleanText = sanitizeTtsInput(text);
  if (!cleanText) {
    const err = new Error("กรุณาระบุข้อความสำหรับอ่านออกเสียง");
    err.status = 400;
    err.code = "INVALID_TTS_TEXT";
    throw err;
  }

  const resolvedVoice = normalizeTtsVoice(voice);
  const resolvedStyle = String(style || DEFAULT_TTS_STYLE).trim().slice(0, 200) || DEFAULT_TTS_STYLE;
  const resolvedModel = String(env?.GEMINI_TTS_MODEL || model || DEFAULT_TTS_MODEL).trim();
  const cacheKey = buildCacheKey({
    model: resolvedModel,
    voice: resolvedVoice,
    style: resolvedStyle,
    text: cleanText,
  });

  const cached = cache?.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      cached: true,
    };
  }

  const spokenTranscript = insertBilingualSpeechPauses(cleanText);
  const requestPayload = {
    model: resolvedModel,
    input: [
      {
        type: "user_input",
        content: [
          {
            type: "text",
            text: spokenTranscript,
            annotations: [
              {
                type: "speech_metadata",
                style: resolvedStyle,
              },
            ],
          },
        ],
      },
    ],
    response_format: { type: "audio" },
    generation_config: {
      speech_config: [{ voice: resolvedVoice }],
    },
  };

  let interaction = null;
  const apiKey = client ? null : resolveTtsApiKey(env);
  const sdkClient =
    client ||
    new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: "v1beta",
        headers: { "User-Agent": "aistudio-build" },
      },
    });

  if (typeof sdkClient?.interactions?.create === "function") {
    interaction = await sdkClient.interactions.create(requestPayload);
  } else if (typeof fetchImpl === "function") {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TTS_REQUEST_TIMEOUT_MS);
    try {
      const response = await fetchImpl(INTERACTIONS_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(requestPayload),
        signal: controller.signal,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(payload?.error?.message || `Gemini TTS failed (${response.status})`);
        err.status = response.status;
        err.code = payload?.error?.status || (response.status === 429 ? "RESOURCE_EXHAUSTED" : "TTS_ERROR");
        throw err;
      }
      interaction = payload;
    } finally {
      clearTimeout(timer);
    }
  } else {
    const err = new Error("ไม่พบตัวเชื่อมต่อ Gemini TTS");
    err.status = 503;
    err.code = "TTS_UNAVAILABLE";
    throw err;
  }

  const extracted = extractAudioBase64FromInteraction(interaction);
  if (!extracted) {
    const err = new Error("Gemini TTS ไม่ได้ส่งข้อมูลเสียงกลับมา");
    err.status = 502;
    err.code = "EMPTY_TTS_AUDIO";
    throw err;
  }

  const result = {
    audioBase64: extracted.audioBase64,
    mimeType: extracted.mimeType,
    model: resolvedModel,
    voice: resolvedVoice,
  };
  cache?.set(cacheKey, result);
  return {
    ...result,
    cached: false,
  };
}

module.exports = {
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_VOICE,
  DEFAULT_TTS_STYLE,
  MAX_TTS_TEXT_CHARS,
  createTtsLruCache,
  sanitizeTtsInput,
  insertBilingualSpeechPauses,
  normalizeTtsVoice,
  extractAudioBase64FromInteraction,
  synthesizeMinaSpeech,
};
