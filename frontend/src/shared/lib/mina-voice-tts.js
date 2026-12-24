/**
 * Mina Voice TTS engine (Phase 2 of Shared Room architecture).
 *
 * Uses the browser Web Speech API (`window.speechSynthesis`) with Thai voice
 * prioritization and markdown-to-speech sanitization. Designed behind a tiny
 * controller interface so Gemini TTS / Live Audio can be swapped in later
 * without changing Room Session or UI callers.
 */

const DEFAULT_MAX_SPEECH_CHARS = 3000;

export const DEFAULT_VOICE_PRESET_ID = "niwat-guy";

export const MINA_VOICE_OPTIONS = Object.freeze([
  Object.freeze({
    id: "niwat-guy",
    label: "ผู้ชาย · Niwat + Guy (US)",
    description: "Edge Neural · ภาษาไทยผู้ชาย + อังกฤษอเมริกันผู้ชาย",
    provider: "edge-tts",
    available: true,
    statusNote: "พร้อมใช้งาน · ฟรี",
  }),
  Object.freeze({
    id: "niwat-andrew",
    label: "ผู้ชายโทนอุ่น · Niwat + Andrew (US)",
    description: "Edge Neural · ภาษาไทยผู้ชาย + อังกฤษอเมริกันโทนอุ่น",
    provider: "edge-tts",
    available: true,
    statusNote: "พร้อมใช้งาน · ฟรี",
  }),
  Object.freeze({
    id: "premwadee-aria",
    label: "ผู้หญิง · Premwadee + Aria (US)",
    description: "Edge Neural · ภาษาไทยผู้หญิง + อังกฤษอเมริกันผู้หญิง",
    provider: "edge-tts",
    available: false,
    statusNote: "เสียงไทย Premwadee ไม่เสถียรบน Edge",
  }),
  Object.freeze({
    id: "web-speech",
    label: "เสียงเบราว์เซอร์ (Web Speech)",
    description: "ใช้เสียงในเครื่องโดยตรง · ใช้งานออฟไลน์ได้",
    provider: "web-speech",
    available: true,
    statusNote: "พร้อมใช้งาน",
  }),
  Object.freeze({
    id: "cloud-chirp3-achird",
    label: "Google Cloud Chirp 3: HD · Achird (ชาย)",
    description: "เสียงสตูดิโอ ไทย + อังกฤษ (US) คนเดียวกัน",
    provider: "google-cloud-tts",
    available: false,
    statusNote: "รอผูก Billing Account",
  }),
  Object.freeze({
    id: "cloud-chirp3-achernar",
    label: "Google Cloud Chirp 3: HD · Achernar (หญิง)",
    description: "เสียงสตูดิโอ ไทย + อังกฤษ (US) คนเดียวกัน",
    provider: "google-cloud-tts",
    available: false,
    statusNote: "รอผูก Billing Account",
  }),
  Object.freeze({
    id: "gemini-charon",
    label: "Gemini 3.8 Flash-Lite TTS · Charon (ชาย)",
    description: "เสียง AI จาก Gemini API",
    provider: "gemini-tts",
    available: false,
    statusNote: "จำกัด Free Tier 10 ครั้ง/วัน",
  }),
]);

export function resolveAvailableVoicePresetId(rawId) {
  const clean = String(rawId || "").trim();
  const found = MINA_VOICE_OPTIONS.find((opt) => opt.id === clean && opt.available);
  return found ? found.id : DEFAULT_VOICE_PRESET_ID;
}

/**
 * Convert markdown / chat text into concise, natural spoken text.
 */
export function sanitizeTextForSpeech(rawText, { maxChars = DEFAULT_MAX_SPEECH_CHARS } = {}) {
  if (typeof rawText !== "string") return "";
  let text = rawText
    // Replace fenced code blocks with a brief spoken cue.
    .replace(/```[\s\S]*?```/g, " โค้ดตัวอย่าง ")
    // Replace markdown links [label](url) with their visible label.
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, "$1")
    // Strip bare URLs.
    .replace(/https?:\/\/\S+/gi, "")
    // Strip markdown headings, blockquotes, bullets, emphasis, and inline code.
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/[*_`~]/g, "")
    // Replace pipes from markdown tables with pauses.
    .replace(/\|+/g, " ")
    // Remove decorative symbols/emojis that sound awkward when read aloud.
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "")
    // Collapse newlines and repeated spaces into natural pauses.
    .replace(/\r?\n+/g, " ")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (!text) return "";
  if (Number.isFinite(maxChars) && maxChars > 0 && text.length > maxChars) {
    const sliced = text.slice(0, maxChars);
    const lastSpace = sliced.lastIndexOf(" ");
    text = (lastSpace > maxChars * 0.65 ? sliced.slice(0, lastSpace) : sliced).trim();
  }
  return text;
}

const THAI_CHAR_RE = /[\u0E00-\u0E7F]/;
const LATIN_WORD_RE = /[A-Za-z][A-Za-z0-9'’._-]*(?:\s+[A-Za-z][A-Za-z0-9'’._-]*)*/g;

/**
 * Split mixed Thai + English text (and slash-separated notification paths like
 * `activity/หมวดหมู่/ชื่อกิจกรรม`) into ordered language segments so each run
 * is spoken with its own accent (en-US vs th-TH) and a crisp pause on every switch.
 */
export function segmentBilingualSpeech(text) {
  const clean = String(text || "").trim();
  if (!clean) return [];

  const pathParts = clean.split(/\s*\/+\s*/).map((p) => p.trim()).filter(Boolean);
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
      if (before) {
        segments.push({ lang: "th-TH", text: before });
      }
      const englishRun = match[0].trim();
      if (englishRun) {
        segments.push({ lang: "en-US", text: englishRun });
      }
      lastIndex = match.index + match[0].length;
    }
    const tail = part.slice(lastIndex).trim();
    if (tail) {
      segments.push({ lang: "th-TH", text: tail });
    }
  }

  return segments.length > 0 ? segments : [{ lang: "th-TH", text: clean }];
}

/**
 * Pick the best available Thai voice from `speechSynthesis.getVoices()`,
 * matching the requested gender ("male" | "female").
 */
export function pickPreferredThaiVoice(voices = [], { gender = "male" } = {}) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const thaiVoices = voices.filter((voice) => /^th([-_]|$)/i.test(String(voice?.lang || "")));
  if (thaiVoices.length === 0) return null;

  if (gender === "female") {
    const femaleVoice = thaiVoices.find((voice) =>
      /premwadee|achernar|kanya|narisa|female|หญิง/i.test(String(voice?.name || ""))
    );
    if (femaleVoice) return femaleVoice;
  } else {
    const maleVoice = thaiVoices.find((voice) =>
      /niwat|pattara|achird|male|ชาย/i.test(String(voice?.name || ""))
    );
    if (maleVoice) return maleVoice;
  }

  const preferred = thaiVoices.find((voice) =>
    /google|microsoft/i.test(String(voice?.name || ""))
  );
  return preferred || thaiVoices[0];
}

/**
 * Pick the best available American English (en-US) voice from `speechSynthesis.getVoices()`,
 * matching the requested gender ("male" | "female").
 */
export function pickPreferredUsEnglishVoice(voices = [], { gender = "male" } = {}) {
  if (!Array.isArray(voices) || voices.length === 0) return null;
  const usVoices = voices.filter((voice) => /^en[-_]US$/i.test(String(voice?.lang || "")));
  const pool =
    usVoices.length > 0
      ? usVoices
      : voices.filter((voice) => /^en([-_]|$)/i.test(String(voice?.lang || "")));
  if (pool.length === 0) return null;

  if (gender === "female") {
    const femaleVoice = pool.find((voice) =>
      /aria|jenny|zira|samantha|ava|emma|female/i.test(String(voice?.name || ""))
    );
    if (femaleVoice) return femaleVoice;
  } else {
    const maleVoice = pool.find((voice) =>
      /guy|andrew|christopher|eric|brian|david|mark|daniel|male/i.test(String(voice?.name || ""))
    );
    if (maleVoice) return maleVoice;
  }

  const preferred = pool.find((voice) => /google|microsoft/i.test(String(voice?.name || "")));
  return preferred || pool[0];
}

function decodeBase64ToUint8Array(base64) {
  if (typeof atob === "function") {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(base64, "base64"));
  }
  return null;
}

/**
 * Create a Hybrid TTS controller:
 * 1. Primary: Gemini 3.8 Flash-Lite TTS via `synthesizeSpeech` (plays clean WAV via <audio>).
 * 2. Fallback: Browser Web Speech API (`window.speechSynthesis`, preserving user's `rate = 0.33`).
 */
export function createMinaVoiceController({
  speechSynthesisImpl = typeof window !== "undefined" ? window.speechSynthesis : null,
  UtteranceCtor = typeof window !== "undefined" ? window.SpeechSynthesisUtterance : null,
  synthesizeSpeech = null,
  AudioCtor = typeof window !== "undefined" ? window.Audio : null,
  URLImpl = typeof window !== "undefined" ? window.URL : null,
  onStateChange = null,
} = {}) {
  let isSpeaking = false;
  let activeId = null;
  let provider = null;
  let requestSeq = 0;
  let activeAbortController = null;
  let activeAudio = null;
  let activeObjectUrl = null;
  let activeSegmentTimer = null;

  const isWebSpeechSupported = () => Boolean(speechSynthesisImpl && typeof UtteranceCtor === "function");
  const isRemoteTtsSupported = () =>
    typeof synthesizeSpeech === "function" && typeof AudioCtor === "function";
  const isSupported = () => isRemoteTtsSupported() || isWebSpeechSupported();

  const getState = () => ({
    supported: isSupported(),
    isSpeaking,
    activeId,
    provider,
  });

  const emitState = () => {
    if (typeof onStateChange === "function") {
      try {
        onStateChange(getState());
      } catch {
        // Ignore subscriber errors.
      }
    }
  };

  const cleanupAudioElement = () => {
    if (activeAudio) {
      try {
        activeAudio.onended = null;
        activeAudio.onerror = null;
        activeAudio.pause?.();
        activeAudio.currentTime = 0;
      } catch {
        // Ignore audio cleanup errors.
      }
      activeAudio = null;
    }
    if (activeObjectUrl && URLImpl && typeof URLImpl.revokeObjectURL === "function") {
      try {
        URLImpl.revokeObjectURL(activeObjectUrl);
      } catch {
        // Ignore URL revoke errors.
      }
    }
    activeObjectUrl = null;
  };

  const stop = () => {
    requestSeq += 1;
    if (activeSegmentTimer) {
      clearTimeout(activeSegmentTimer);
      activeSegmentTimer = null;
    }
    if (activeAbortController) {
      try {
        activeAbortController.abort();
      } catch {
        // Ignore abort errors.
      }
      activeAbortController = null;
    }
    cleanupAudioElement();

    const wasActive = isSpeaking || activeId !== null;
    isSpeaking = false;
    activeId = null;
    provider = null;
    if (speechSynthesisImpl && typeof speechSynthesisImpl.cancel === "function") {
      try {
        speechSynthesisImpl.cancel();
      } catch {
        // Ignore speechSynthesis cancellation errors.
      }
    }
    if (wasActive) emitState();
  };

  const speakWithWebSpeech = (
    spokenText,
    { id, voicePreset = "", rate, englishRate = 0.85, segmentPauseMs = 320, pitch, lang, seq }
  ) => {
    if (!isWebSpeechSupported()) {
      if (seq === requestSeq) {
        isSpeaking = false;
        activeId = null;
        provider = null;
        emitState();
      }
      return false;
    }

    const segments = segmentBilingualSpeech(spokenText);
    if (segments.length === 0) return false;

    const preferredGender = /premwadee|aria|female|achernar/i.test(String(voicePreset || ""))
      ? "female"
      : "male";
    const voices =
      typeof speechSynthesisImpl.getVoices === "function"
        ? speechSynthesisImpl.getVoices()
        : [];
    const thaiVoice = pickPreferredThaiVoice(voices, { gender: preferredGender });
    const usVoice = pickPreferredUsEnglishVoice(voices, { gender: preferredGender });

    isSpeaking = true;
    activeId = id;
    provider = "web-speech";
    emitState();

    const speakSegmentAt = (index) => {
      if (seq !== requestSeq) return;
      const segment = segments[index];
      if (!segment) {
        isSpeaking = false;
        activeId = null;
        provider = null;
        emitState();
        return;
      }

      try {
        const utterance = new UtteranceCtor(segment.text);
        const isEnglish = segment.lang === "en-US";
        utterance.lang = isEnglish ? "en-US" : lang || "th-TH";
        utterance.rate = isEnglish ? englishRate : rate;
        utterance.pitch = pitch;

        const chosenVoice = isEnglish ? usVoice : thaiVoice;
        if (chosenVoice) utterance.voice = chosenVoice;

        const advance = () => {
          if (seq !== requestSeq) return;
          const nextIndex = index + 1;
          if (nextIndex >= segments.length) {
            isSpeaking = false;
            activeId = null;
            provider = null;
            emitState();
            return;
          }
          if (segmentPauseMs > 0) {
            activeSegmentTimer = setTimeout(() => {
              activeSegmentTimer = null;
              speakSegmentAt(nextIndex);
            }, segmentPauseMs);
          } else {
            speakSegmentAt(nextIndex);
          }
        };

        utterance.onend = advance;
        utterance.onerror = () => {
          if (seq === requestSeq && activeId === id) {
            isSpeaking = false;
            activeId = null;
            provider = null;
            emitState();
          }
        };

        speechSynthesisImpl.speak(utterance);
      } catch {
        if (seq === requestSeq) {
          isSpeaking = false;
          activeId = null;
          provider = null;
          emitState();
        }
      }
    };

    speakSegmentAt(0);
    return true;
  };

  const speak = (
    rawText,
    { id = null, source = "chat", voicePreset = "", interrupt = true, rate = 0.33, pitch = 1.0, lang = "th-TH" } = {}
  ) => {
    if (!isSupported()) return false;
    const spokenText = sanitizeTextForSpeech(rawText);
    if (!spokenText) return false;

    if (interrupt && (isSpeaking || activeId !== null || activeAbortController || activeAudio)) {
      stop();
    }

    requestSeq += 1;
    const mySeq = requestSeq;

    if (isRemoteTtsSupported()) {
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      activeAbortController = controller;
      isSpeaking = true;
      activeId = id;
      provider = "gemini-tts";
      emitState();

      Promise.resolve()
        .then(() => synthesizeSpeech(spokenText, { signal: controller?.signal, source, voicePreset }))
        .then((res) => {
          if (mySeq !== requestSeq) return;
          activeAbortController = null;
          if (!res || !res.audioBase64) {
            speakWithWebSpeech(spokenText, { id, voicePreset, rate, pitch, lang, seq: mySeq });
            return;
          }

          let audioSrc = "";
          if (URLImpl && typeof URLImpl.createObjectURL === "function" && typeof Blob === "function") {
            const bytes = decodeBase64ToUint8Array(res.audioBase64);
            if (!bytes) {
              speakWithWebSpeech(spokenText, { id, voicePreset, rate, pitch, lang, seq: mySeq });
              return;
            }
            const blob = new Blob([bytes], { type: res.mimeType || "audio/wav" });
            activeObjectUrl = URLImpl.createObjectURL(blob);
            audioSrc = activeObjectUrl;
          } else {
            audioSrc = `data:${res.mimeType || "audio/wav"};base64,${res.audioBase64}`;
          }

          const audio = new AudioCtor(audioSrc);
          activeAudio = audio;
          audio.onended = () => {
            if (mySeq !== requestSeq) return;
            cleanupAudioElement();
            isSpeaking = false;
            activeId = null;
            provider = null;
            emitState();
          };
          audio.onerror = () => {
            if (mySeq !== requestSeq) return;
            cleanupAudioElement();
            speakWithWebSpeech(spokenText, { id, voicePreset, rate, pitch, lang, seq: mySeq });
          };

          const playResult = audio.play?.();
          if (playResult && typeof playResult.catch === "function") {
            playResult.catch(() => {
              if (mySeq !== requestSeq) return;
              cleanupAudioElement();
              speakWithWebSpeech(spokenText, { id, voicePreset, rate, pitch, lang, seq: mySeq });
            });
          }
        })
        .catch(() => {
          if (mySeq !== requestSeq) return;
          activeAbortController = null;
          cleanupAudioElement();
          speakWithWebSpeech(spokenText, { id, voicePreset, rate, pitch, lang, seq: mySeq });
        });

      return true;
    }

    return speakWithWebSpeech(spokenText, { id, voicePreset, rate, pitch, lang, seq: mySeq });
  };

  return {
    isSupported,
    getState,
    speak,
    stop,
  };
}

const NOTIF_DEDUPE_WINDOW_MS = 2 * 60 * 1000;
const NOTIF_CURRENT_MAX_AGE_MS = 60 * 1000;

/**
 * Pick the newest unseen CURRENT Activity/Reminder notification from Telegram mirror
 * and local due-reminder feeds. Strictly ignores historical/past notifications
 * (created before entering the room, older than 60s, or missing a valid timestamp).
 */
export function pickNewActivityRoomNotification({
  telegramMessages = [],
  reminderDueNotifications = [],
  seenIds = new Set(),
  seenTextTimestamps = new Map(),
  mountedAtMs = 0,
  nowMs = Date.now(),
} = {}) {
  const candidates = [];

  for (const item of reminderDueNotifications || []) {
    const text = String(item?.text || "").trim();
    const createdAt = item?.createdAt;
    if (!item?.id || !text || typeof createdAt !== "number" || !Number.isFinite(createdAt)) continue;
    candidates.push({
      id: String(item.id),
      text,
      createdAt,
      source: "reminder",
    });
  }

  for (const msg of telegramMessages || []) {
    if (msg?.kind !== "notification" || msg?.direction === "incoming") continue;
    const text = String(msg?.text || "").trim();
    const createdAt = msg?.createdAt;
    if (!msg?.id || !text || typeof createdAt !== "number" || !Number.isFinite(createdAt)) continue;
    candidates.push({
      id: String(msg.id),
      text,
      createdAt,
      source: "telegram-notification",
    });
  }

  candidates.sort((a, b) => a.createdAt - b.createdAt);

  let latest = null;
  for (const candidate of candidates) {
    if (seenIds.has(candidate.id)) continue;
    seenIds.add(candidate.id);

    // Strictly reject historical notifications from before entering the room or older than 60s.
    if (mountedAtMs > 0 && candidate.createdAt < mountedAtMs) {
      continue;
    }
    if (nowMs - candidate.createdAt > NOTIF_CURRENT_MAX_AGE_MS) {
      continue;
    }

    const prevSpokenAt = seenTextTimestamps.get(candidate.text);
    if (
      typeof prevSpokenAt === "number" &&
      Math.abs(candidate.createdAt - prevSpokenAt) < NOTIF_DEDUPE_WINDOW_MS
    ) {
      continue;
    }

    seenTextTimestamps.set(candidate.text, candidate.createdAt);
    latest = candidate;
  }

  return latest;
}

