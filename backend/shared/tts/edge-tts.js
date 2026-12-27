const crypto = require("node:crypto");
const { MsEdgeTTS, OUTPUT_FORMAT } = require("msedge-tts");
const { createTtsLruCache } = require("./gemini-tts.js");
const { segmentCloudTtsText } = require("./google-cloud-tts.js");

const DEFAULT_EDGE_THAI_VOICE = "th-TH-NiwatNeural";
const DEFAULT_EDGE_EN_VOICE = "en-US-GuyNeural";
const DEFAULT_EDGE_THAI_RATE = "-15%";
const DEFAULT_EDGE_EN_RATE = "-8%";
const EDGE_SEGMENT_TIMEOUT_MS = 20_000;
const MAX_EDGE_SEGMENTS = 12;

/**
 * Keep up to `maxSegments` segments for Edge TTS:
 * - If total segments <= maxSegments, preserve every bilingual segment as-is.
 * - If total segments > maxSegments, keep the first (maxSegments - 1) bilingual
 *   segments and merge ALL remaining segments into one `th-TH` segment so the
 *   entire message is read to the end in Thai without truncation.
 */
function collapseEdgeSegments(rawText, maxSegments = MAX_EDGE_SEGMENTS) {
  const all = segmentCloudTtsText(rawText);
  if (all.length <= maxSegments || maxSegments < 2) return all;
  const head = all.slice(0, maxSegments - 1);
  const tailText = all
    .slice(maxSegments - 1)
    .map((seg) => seg.text)
    .filter(Boolean)
    .join(" ")
    .trim();
  if (!tailText) return head;
  return [...head, { lang: "th-TH", text: tailText }];
}

const EDGE_VOICE_PRESETS = Object.freeze({
  "niwat-guy": Object.freeze({
    id: "niwat-guy",
    thaiVoice: "th-TH-NiwatNeural",
    englishVoice: "en-US-GuyNeural",
  }),
  "niwat-andrew": Object.freeze({
    id: "niwat-andrew",
    thaiVoice: "th-TH-NiwatNeural",
    englishVoice: "en-US-AndrewNeural",
  }),
  "premwadee-aria": Object.freeze({
    id: "premwadee-aria",
    thaiVoice: "th-TH-PremwadeeNeural",
    englishVoice: "en-US-AriaNeural",
  }),
});

function resolveEdgeVoicePreset(presetId, env = process.env) {
  const cleanId = String(presetId || "").trim().toLowerCase();
  if (cleanId && EDGE_VOICE_PRESETS[cleanId]) {
    return EDGE_VOICE_PRESETS[cleanId];
  }
  return {
    id: "niwat-guy",
    thaiVoice: String(env?.EDGE_TTS_THAI_VOICE || DEFAULT_EDGE_THAI_VOICE).trim(),
    englishVoice: String(env?.EDGE_TTS_EN_VOICE || DEFAULT_EDGE_EN_VOICE).trim(),
  };
}

const sharedEdgeTtsCache = createTtsLruCache({ maxEntries: 80 });

// MPEG-2 Layer 3, 24kHz, 48kbps, Mono silent frame (144 bytes = 24ms).
// Matches OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3 cleanly.
const SILENT_MP3_FRAME_24KHZ_48K = (() => {
  const frame = Buffer.alloc(144, 0);
  frame[0] = 0xff;
  frame[1] = 0xf3;
  frame[2] = 0x64;
  frame[3] = 0xc4;
  return frame;
})();

function buildSilentMp3PauseBuffer(pauseMs = 312) {
  const frameCount = Math.max(1, Math.min(40, Math.round((Number(pauseMs) || 312) / 24)));
  return Buffer.concat(Array.from({ length: frameCount }, () => SILENT_MP3_FRAME_24KHZ_48K));
}

function collectAudioStream(audioStream, timeoutMs = EDGE_SEGMENT_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      audioStream?.destroy?.();
      const err = new Error("Edge TTS timed out");
      err.status = 504;
      err.code = "EDGE_TTS_TIMEOUT";
      reject(err);
    }, timeoutMs);

    const finish = (fn, arg) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn(arg);
    };

    audioStream.on("data", (chunk) => {
      if (Buffer.isBuffer(chunk)) chunks.push(chunk);
      else if (chunk) chunks.push(Buffer.from(chunk));
    });
    audioStream.on("end", () => finish(resolve, Buffer.concat(chunks)));
    audioStream.on("close", () => {
      if (!settled && chunks.length > 0) finish(resolve, Buffer.concat(chunks));
    });
    audioStream.on("error", (err) => finish(reject, err));
  });
}

function escapeEdgeSsmlText(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function voiceSupportsEdgeProsody(voice) {
  // Microsoft's th-TH-PremwadeeNeural closes the WebSocket when a <prosody> wrapper is sent.
  return !/PremwadeeNeural/i.test(String(voice || ""));
}

async function runEdgeStreamOnClient({ client, text, voice, options }) {
  await client.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const escapedText = escapeEdgeSsmlText(text);
  const { audioStream } = options
    ? client.toStream(escapedText, options)
    : client.toStream(escapedText);
  return await collectAudioStream(audioStream);
}

/**
 * Synthesize bilingual Thai + American English (US) male/female neural speech via
 * Microsoft Edge TTS, reusing one WebSocket per voice and inserting a clean
 * ~312ms silent MP3 pause at every `/` and language switch.
 * Requires zero API keys and zero Billing Accounts.
 */
async function synthesizeEdgeSpeech({
  text,
  voicePreset = "",
  env = process.env,
  createClient = () => new MsEdgeTTS(),
  cache = sharedEdgeTtsCache,
  pauseMs = 312,
} = {}) {
  const segments = collapseEdgeSegments(text, MAX_EDGE_SEGMENTS);
  if (segments.length === 0) {
    const err = new Error("กรุณาระบุข้อความสำหรับอ่านออกเสียง");
    err.status = 400;
    err.code = "INVALID_TTS_TEXT";
    throw err;
  }

  const preset = resolveEdgeVoicePreset(voicePreset, env);
  const thaiVoice = preset.thaiVoice;
  const englishVoice = preset.englishVoice;
  const thaiRate = String(env?.EDGE_TTS_THAI_RATE || DEFAULT_EDGE_THAI_RATE).trim();
  const englishRate = String(env?.EDGE_TTS_EN_RATE || DEFAULT_EDGE_EN_RATE).trim();

  const cacheKey = crypto
    .createHash("sha256")
    .update(`edge-tts|${thaiVoice}|${englishVoice}|${thaiRate}|${englishRate}|${JSON.stringify(segments)}`)
    .digest("hex");

  const cached = cache?.get(cacheKey);
  if (cached) {
    return {
      ...cached,
      cached: true,
    };
  }

  const silenceBuffer = buildSilentMp3PauseBuffer(pauseMs);
  const combinedParts = [];
  const sharedClient = createClient();

  try {
    for (let i = 0; i < segments.length; i += 1) {
      const seg = segments[i];
      const isEnglish = seg.lang === "en-US";
      const voice = isEnglish ? englishVoice : thaiVoice;
      const rate = isEnglish ? englishRate : thaiRate;
      const options =
        rate && voiceSupportsEdgeProsody(voice)
          ? { rate, volume: "+0%" }
          : undefined;

      let segBuffer;
      try {
        segBuffer = await runEdgeStreamOnClient({
          client: sharedClient,
          text: seg.text,
          voice,
          options,
        });
      } catch {
        // Brief backoff + 1 fresh retry without prosody if Microsoft transiently closes the socket.
        await new Promise((r) => setTimeout(r, 250));
        const retryClient = createClient();
        try {
          segBuffer = await runEdgeStreamOnClient({
            client: retryClient,
            text: seg.text,
            voice,
            options: undefined,
          });
        } finally {
          try {
            retryClient.close?.();
          } catch {
            // Ignore close errors.
          }
        }
      }

      if (segBuffer.length > 0) {
        if (combinedParts.length > 0) {
          combinedParts.push(silenceBuffer);
        }
        combinedParts.push(segBuffer);
      }
    }
  } finally {
    try {
      sharedClient.close?.();
    } catch {
      // Ignore WebSocket close cleanup errors.
    }
  }

  if (combinedParts.length === 0) {
    const err = new Error("Edge TTS ไม่ได้ส่งข้อมูลเสียงกลับมา");
    err.status = 502;
    err.code = "EMPTY_EDGE_TTS_AUDIO";
    throw err;
  }

  const finalBuffer = Buffer.concat(combinedParts);
  const result = {
    audioBase64: finalBuffer.toString("base64"),
    mimeType: "audio/mpeg",
    provider: "edge-tts",
    model: "edge-neural",
    voice: thaiVoice,
  };
  cache?.set(cacheKey, result);
  return {
    ...result,
    cached: false,
  };
}

module.exports = {
  DEFAULT_EDGE_THAI_VOICE,
  DEFAULT_EDGE_EN_VOICE,
  DEFAULT_EDGE_THAI_RATE,
  DEFAULT_EDGE_EN_RATE,
  MAX_EDGE_SEGMENTS,
  EDGE_VOICE_PRESETS,
  resolveEdgeVoicePreset,
  collapseEdgeSegments,
  buildSilentMp3PauseBuffer,
  synthesizeEdgeSpeech,
};
