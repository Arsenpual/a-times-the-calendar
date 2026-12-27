const rateLimit = require("express-rate-limit");
const { synthesizeMinaSpeech } = require("../../shared/tts/gemini-tts.js");
const {
  hasGoogleCloudTtsConfig,
  synthesizeGoogleCloudSpeech,
} = require("../../shared/tts/google-cloud-tts.js");
const { synthesizeEdgeSpeech } = require("../../shared/tts/edge-tts.js");

function isActivityModeTtsRequest(req) {
  const source = String(req.body?.source || "").trim().toLowerCase();
  if (source === "voice-preview" || source === "chat" || source === "reminder-notification") {
    return false;
  }
  if (source === "activity-notification" || source === "activity") return true;
  const rawText = String(req.body?.text || "").trim();
  return /^activity\//i.test(rawText);
}

/**
 * Registers `POST /tts` on the Cozy Desk router with:
 * - Dedicated rate limit for Activity Mode notifications only (`activityTtsLimiter`)
 * - 4-tier Hybrid TTS cascade:
 *   1. Google Cloud TTS (Chirp 3: HD) with 403/429 cooldown
 *   2. Microsoft Edge Neural TTS (free, zero Billing)
 *   3. Gemini 3.8 Flash-Lite TTS with 429 cooldown
 *   4. Frontend Web Speech API fallback (`fallbackSuggested: true`)
 */
function registerCozyDeskTtsRoute(
  router,
  {
    cozyAiLimiter,
    classifyGeminiError,
    env = process.env,
    activityTtsRateLimitMax = 6,
    activityTtsRateLimitWindowMs = 10 * 60 * 1000,
    synthesizeSpeech = synthesizeMinaSpeech,
    synthesizeCloudSpeech = synthesizeGoogleCloudSpeech,
    synthesizeEdgeFallbackSpeech = synthesizeEdgeSpeech,
  }
) {
  const activityTtsLimiter = rateLimit({
    windowMs: activityTtsRateLimitWindowMs,
    limit: activityTtsRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => `activity-tts:${req.userId || req.ip || "anonymous"}`,
    validate: false,
    skip: (req) => !isActivityModeTtsRequest(req),
    handler: (req, res, _next, options) => {
      const resetAt = req.rateLimit?.resetTime?.getTime?.() || Date.now() + options.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
      res.set("Retry-After", String(retryAfterSeconds));
      res.status(options.statusCode).json({
        code: "ACTIVITY_TTS_RATE_LIMIT_EXCEEDED",
        error: `แจ้งเตือนเสียงของกิจกรรม Activity Mode ถึงโควต้าชั่วคราวแล้ว กรุณารออีกประมาณ ${retryAfterSeconds} วินาที`,
        retryAfterSeconds,
        retryAfterAt: new Date(resetAt).toISOString(),
        fallbackSuggested: true,
      });
    },
  });

  let cloudTtsCooldownUntil = 0;
  let geminiTtsCooldownUntil = 0;

  router.post("/tts", cozyAiLimiter, activityTtsLimiter, async (req, res) => {
    const text = req.body?.text;
    const voice = req.body?.voice;
    const style = req.body?.style;
    const voicePreset = typeof req.body?.voicePreset === "string" ? req.body.voicePreset.trim() : "";

    if (typeof text !== "string" || !text.trim() || text.length > 3500) {
      return res.status(400).json({
        error: "กรุณาระบุข้อความสำหรับอ่านออกเสียง (ไม่เกิน 3500 ตัวอักษร)",
        code: "INVALID_TTS_TEXT",
        fallbackSuggested: true,
      });
    }

    // Tier 1: Google Cloud TTS (Chirp 3: HD)
    const shouldTryCloudTts =
      (synthesizeCloudSpeech !== synthesizeGoogleCloudSpeech || hasGoogleCloudTtsConfig(env)) &&
      Date.now() >= cloudTtsCooldownUntil;
    if (shouldTryCloudTts) {
      try {
        const cloudResult = await synthesizeCloudSpeech({ text, env });
        return res.json({ ok: true, ...cloudResult });
      } catch (cloudErr) {
        const cloudStatus = cloudErr?.status || 503;
        const cloudCode = cloudErr?.code || "CLOUD_TTS_ERROR";
        const isPermissionBlock = cloudStatus === 403 || cloudCode === "PERMISSION_DENIED";
        if (isPermissionBlock) {
          cloudTtsCooldownUntil = Date.now() + 60 * 60 * 1000;
        } else if (cloudStatus === 429) {
          cloudTtsCooldownUntil = Date.now() + 15 * 60 * 1000;
        }
        console.info(
          `[cozy-desk] /tts Tier 1 (Google Cloud TTS) skipped (HTTP ${cloudStatus}${isPermissionBlock ? ", billing/API not active; cooldown 60m" : ""}) -> using fallback tier.`
        );
      }
    }

    // Tier 2: Microsoft Edge Neural TTS (zero-Billing fallback)
    const allowEdgeTts =
      synthesizeEdgeFallbackSpeech !== synthesizeEdgeSpeech ||
      (synthesizeSpeech === synthesizeMinaSpeech && String(env?.EDGE_TTS_ENABLED || "true") !== "false");
    if (allowEdgeTts && typeof synthesizeEdgeFallbackSpeech === "function") {
      try {
        const edgeResult = await synthesizeEdgeFallbackSpeech({ text, voicePreset, env });
        return res.json({ ok: true, ...edgeResult });
      } catch (edgeErr) {
        const edgeStatus = edgeErr?.status || 503;
        console.info(
          `[cozy-desk] /tts Tier 2 (Edge Neural TTS) skipped (HTTP ${edgeStatus}) -> using Gemini TTS fallback.`
        );
      }
    }

    // Tier 3: Gemini 3.8 Flash-Lite TTS (with 429 cooldown guard)
    if (Date.now() < geminiTtsCooldownUntil) {
      const retryAfterSeconds = Math.max(1, Math.ceil((geminiTtsCooldownUntil - Date.now()) / 1000));
      return res.status(429).json({
        error: "โควต้า Gemini TTS เต็มชั่วคราว ระบบสลับใช้เสียงของเบราว์เซอร์แทนให้อัตโนมัติ",
        code: "RESOURCE_EXHAUSTED",
        retryAfterSeconds,
        fallbackSuggested: true,
      });
    }

    try {
      const result = await synthesizeSpeech({ text, voice, style, env });
      return res.json({
        ok: true,
        provider: "gemini-tts",
        ...result,
      });
    } catch (err) {
      const classified = classifyGeminiError(err);
      const status =
        typeof err?.status === "number" && err.status >= 400 && err.status < 600
          ? err.status
          : classified.status || 503;
      const code = err?.code || classified.code || "TTS_ERROR";
      if (status === 429 || code === "RESOURCE_EXHAUSTED") {
        geminiTtsCooldownUntil = Date.now() + 15 * 60 * 1000;
      }
      console.error("[cozy-desk] /tts failed:", {
        status,
        code,
        message: err?.message || String(err),
      });
      return res.status(status).json({
        error: "ไม่สามารถสร้างเสียงจาก TTS ได้ชั่วคราว",
        code,
        fallbackSuggested: true,
      });
    }
  });
}

module.exports = {
  isActivityModeTtsRequest,
  registerCozyDeskTtsRoute,
};
