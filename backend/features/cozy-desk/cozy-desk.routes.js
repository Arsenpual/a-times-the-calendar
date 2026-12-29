const express = require("express");
const rateLimit = require("express-rate-limit");
const {
  MAX_DAILY_TOKEN_LIMIT,
  PRIMARY_MODEL,
  FALLBACK_MODEL,
  getNextMidnightMs,
  getUserState,
  ensureQuotaWindowFresh,
  hasValidGeminiApiKey,
  summarizeTaskLabel,
  beginCharacterTask,
  endCharacterTask,
  recordCharacterError,
  recordTokenUsage,
  estimateFallbackTokens,
  checkCharacterAllowance,
  buildCharacterStatusMap,
} = require("./cozy-desk-state.js");
const {
  DEFAULT_MODEL,
  normalizeGeminiModel,
} = require("../../shared/ai/gemini-api.js");
const {
  enabledGlobally,
  isDeveloperUser,
  claimGeminiChatUsage,
  releaseGeminiChatUsage,
} = require("../../shared/ai/gemini-chat.js");
const {
  toFiniteNumberOrNull,
  toCleanStringOrNull,
  countStandardHuaweiFields,
  buildRawSleepInfographic,
  sanitizeSleepRecord,
  SLEEP_DATE_DETECT_RESPONSE_SCHEMA,
  SLEEP_EXTRACT_RESPONSE_SCHEMA,
  SLEEP_ANALYZE_RESPONSE_SCHEMA,
  formatSleepLogsContext,
  buildDeterministicSleepSummary,
} = require("./cozy-desk-sleep.js");
const {
  classifyGeminiError,
  resolveRealtimeClockContext,
  formatRealtimeClockPromptBlock,
  buildMinaSystemInstruction,
} = require("../ai/ai-prompts.js");
const { isValidFirestoreDocId } = require("../../shared/security/validation.js");
const { answerTimesQuestion, matchTimesQuestion } = require("../ai/times-knowledge.js");
const { MINA_TOOL_DECLARATIONS, createMinaToolExecutor } = require("../ai/mina-tools.js");
const { redactSensitiveOutput, isValidIsoDate } = require("../ai/mina-tool-security.js");
const {
  buildDailyVisualOverview,
  renderDailyOverviewSvg,
} = require("../activity/python-visual-renderer.js");
const { synthesizeMinaSpeech } = require("../../shared/tts/gemini-tts.js");
const { synthesizeGoogleCloudSpeech } = require("../../shared/tts/google-cloud-tts.js");
const { synthesizeEdgeSpeech } = require("../../shared/tts/edge-tts.js");
const { registerCozyDeskTtsRoute } = require("../ai/ai-tts.routes.js");
const { registerCozySleepRoutes } = require("./cozy-desk-sleep.routes.js");
const { registerCozyAssistantRoutes } = require("../ai/ai-assistant.routes.js");

const MAX_SLEEP_IMAGE_BASE64_LENGTH = 5_500_000; // ~4 MB decoded image max
const MID_TIER_SLEEP_MODEL = "gemini-3.6-flash";
const MINA_DOMAIN_OVERRIDE_PATTERN =
  /google\s*tasks?|pinboard|กระดานโน้ต|งานค้าง|มอบหมาย|สั่งให้(?:มีน่า|ผู้ช่วย)|zettascale|การนอน|นอนหลับ|sleep\s*log|sleep\s*score|huawei\s*health|วันนี้|พรุ่งนี้|เมื่อวาน|สัปดาห์นี้|สัปดาห์หน้า|เดือนนี้|ว่างกี่โมง|เวลาว่าง|เช็กตาราง|ดูตาราง|ดูกิจกรรม|มีกิจกรรม|มีนัด|มีประชุม|(?:มี|ดู|เช็ก)\s*reminder|ของฉัน|ของผม|หน้านี้|หน้าจอนี้|ล็อกไว้|ชนกัน|แน่นไหม/i;

function matchMinaProductKnowledge(text, matchKnowledgeFn) {
  const cleanText = String(text || "").trim();
  if (!cleanText || typeof matchKnowledgeFn !== "function") return null;
  const matched = matchKnowledgeFn(cleanText);
  if (!matched || !matched.answer) return null;
  const isExactReviewedQuestion =
    Boolean(matched.question) &&
    matched.question.toLowerCase().replace(/\?$/, "") === cleanText.toLowerCase().replace(/\?$/, "");
  if (!isExactReviewedQuestion && MINA_DOMAIN_OVERRIDE_PATTERN.test(cleanText)) {
    return null;
  }
  return matched;
}

function shouldSkipFallbackRetry(err) {
  const classified = classifyGeminiError(err);
  return (
    classified.code === "RESOURCE_EXHAUSTED" ||
    classified.code === "API_KEY_INVALID" ||
    classified.code === "PERMISSION_DENIED" ||
    classified.code === "LOCATION_NOT_SUPPORTED" ||
    classified.code === "TIMEOUT"
  );
}

function createCozyDeskRouter({
  generateContent,
  sleepLogsCol = (...args) => require("../../shared/db/firestore-db.js").cozySleepLogsCol(...args),
  assistantPrivateNotesCol = (...args) =>
    require("../../shared/db/firestore-db.js").cozyAssistantPrivateNotesCol(...args),
  cozyGoogleOAuth = require("./cozy-google-oauth.js"),
  createToolExecutor = createMinaToolExecutor,
  renderVisualSvg = renderDailyOverviewSvg,
  synthesizeSpeech = synthesizeMinaSpeech,
  synthesizeCloudSpeech = synthesizeGoogleCloudSpeech,
  synthesizeEdgeFallbackSpeech = synthesizeEdgeSpeech,
  claimGlobalAiUsage,
  matchKnowledge = matchTimesQuestion,
  env = process.env,
  aiRateLimitMax = 25,
  aiRateLimitWindowMs = 15 * 60 * 1000,
  activityTtsRateLimitMax = 6,
  activityTtsRateLimitWindowMs = 10 * 60 * 1000,
  mutationRateLimitMax = 60,
  mutationRateLimitWindowMs = 15 * 60 * 1000,
  sleepReadRateLimitMax = 60,
  sleepReadRateLimitWindowMs = 15 * 60 * 1000,
} = {}) {
  const hasCustomGenerateContent = typeof generateContent === "function";
  const resolvedGenerateContent = hasCustomGenerateContent
    ? generateContent
    : (...args) => require("../../shared/ai/gemini-api.js").generateContent(...args);
  const router = express.Router();

  const isLoopbackAddress = (addr) => {
    const clean = String(addr || "").trim().toLowerCase();
    return clean === "127.0.0.1" || clean === "::1" || clean === "::ffff:127.0.0.1";
  };

  const AI_STUDIO_HOST_RE = /^ais-(?:dev|pre)-([a-z0-9-]+\.[a-z0-9-]+\.run\.app)$/i;
  const AI_STUDIO_SERVICE_RE = /^ais-(?:dev|pre)-[a-z0-9-]+$/i;

  const normalizeHost = (rawHost) =>
    String(rawHost || "")
      .trim()
      .toLowerCase()
      .replace(/^\[([^\]]+)\](:\d+)?$/, "$1")
      .split(":")[0];

  const isLocalhostHost = (rawHost) => {
    const host = normalizeHost(rawHost);
    return host === "localhost" || host === "127.0.0.1" || host === "::1";
  };

  const getAiStudioHostSuffix = (rawHost) => {
    const host = normalizeHost(rawHost);
    const match = host.match(AI_STUDIO_HOST_RE);
    return match ? match[1] : null;
  };

  const isLocalDevRequest = (req) => {
    if (env.RENDER || env.K_SERVICE || env.FIREBASE_CONFIG) return false;
    const rawHost = req.headers?.["x-forwarded-host"] || req.hostname || req.headers?.host || "";
    if (!isLocalhostHost(rawHost)) return false;
    const forwardedFor = req.headers?.["x-forwarded-for"];
    if (forwardedFor) {
      const ips = String(forwardedFor).split(",").map((s) => s.trim()).filter(Boolean);
      if (ips.length === 0 || !ips.every(isLoopbackAddress)) return false;
    }
    const remoteIp = req.socket?.remoteAddress || req.ip || "";
    return isLoopbackAddress(remoteIp);
  };

  const isAiStudioPreviewRequest = (req) => {
    if (env.RENDER || env.FIREBASE_CONFIG) return false;
    const serviceName = String(env.K_SERVICE || "").trim().toLowerCase();
    let appUrlHost = "";
    try {
      appUrlHost = env.APP_URL ? new URL(env.APP_URL).hostname.toLowerCase() : "";
    } catch {
      appUrlHost = "";
    }
    const appUrlSuffix = getAiStudioHostSuffix(appUrlHost);
    const isAiStudioRuntime = AI_STUDIO_SERVICE_RE.test(serviceName) || Boolean(appUrlSuffix);
    if (!isAiStudioRuntime) return false;

    const rawHost = req.headers?.["x-forwarded-host"] || req.hostname || req.headers?.host || "";
    if (isLocalhostHost(rawHost)) return true;
    const reqSuffix = getAiStudioHostSuffix(rawHost);
    if (!reqSuffix) return false;
    if (appUrlSuffix && reqSuffix !== appUrlSuffix) return false;
    return true;
  };

  const isMinaAllowedRequest = (req) => isLocalDevRequest(req) || isAiStudioPreviewRequest(req);

  const rejectOnProductionHost = (_req, res, next) => {
    if (env.RENDER || env.FIREBASE_CONFIG) {
      return res.status(403).json({
        code: "LOCAL_DEV_ONLY",
        error: "โหมด Cozy Desk เปิดให้ใช้งานเฉพาะบน localhost เท่านั้นครับ",
      });
    }
    return next();
  };

  const requireLocalDevOnly = (req, res, next) => {
    if (isLocalDevRequest(req)) return next();
    return res.status(403).json({
      code: "LOCAL_DEV_ONLY",
      error: "ฟีเจอร์ตั้งค่าโควต้าเปิดให้ใช้งานเฉพาะนักพัฒนาบน localhost เท่านั้นครับ",
    });
  };

  const requireMinaLocalhostOnly = (req, res, next) => {
    if (!enabledGlobally(env)) {
      return res.status(503).json({
        code: "AI_GLOBALLY_DISABLED",
        error: "ผู้ช่วย AI ถูกปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ",
      });
    }
    if (isMinaAllowedRequest(req)) return next();
    return res.status(403).json({
      code: "MINA_LOCALHOST_ONLY",
      error: "ผู้ช่วย AI MR. Zettascale เปิดให้ใช้งานเฉพาะบน localhost และสภาพแวดล้อมทดสอบนี้เท่านั้นครับ",
    });
  };

  // Option A (Phase 2 Financial Shield):
  // - Global kill switch GEMINI_CHAT_ENABLED=false stops every Cozy Desk AI call everywhere.
  // - On public/hosted origins (non-localhost), Cozy Desk Gemini endpoints are strictly
  //   developer-only (GEMINI_CHAT_DEVELOPER_UIDS) and backed by Firestore transactional quota.
  const requireCozyAiAccess = async (req, res, next) => {
    if (!enabledGlobally(env)) {
      return res.status(503).json({
        code: "AI_GLOBALLY_DISABLED",
        error: "ผู้ช่วย AI ถูกปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ",
      });
    }
    if (isLocalDevRequest(req)) {
      return next();
    }
    if (!isDeveloperUser(req.userId, env)) {
      return res.status(403).json({
        code: "DEVELOPER_ONLY",
        error: "ฟีเจอร์ AI ใน Cozy Desk เปิดให้ใช้งานเฉพาะนักพัฒนาที่ได้รับอนุญาตเท่านั้นครับ",
      });
    }
    if (typeof claimGlobalAiUsage === "function" || !hasCustomGenerateContent) {
      const claimFn = typeof claimGlobalAiUsage === "function" ? claimGlobalAiUsage : claimGeminiChatUsage;
      try {
        const claim = await claimFn(req.userId);
        if (claim?.status !== "claimed") {
          const status =
            claim?.status === "globally-disabled"
              ? 503
              : claim?.status === "not-allowed"
                ? 403
                : 429;
          if (claim?.retryAfterSeconds) {
            res.set("Retry-After", String(claim.retryAfterSeconds));
          }
          return res.status(status).json({
            code: claim?.status === "globally-disabled" ? "AI_GLOBALLY_DISABLED" : "QUOTA_EXHAUSTED",
            error:
              status === 503
                ? "ผู้ช่วย AI ถูกปิดใช้งานชั่วคราวโดยผู้ดูแลระบบ"
                : status === 403
                  ? "ฟีเจอร์ AI ใน Cozy Desk เปิดให้ใช้งานเฉพาะนักพัฒนาที่ได้รับอนุญาตเท่านั้นครับ"
                  : "ใช้ AI ครบโควต้าชั่วคราวแล้ว กรุณาลองใหม่ภายหลัง",
            ...(claim?.retryAfterSeconds ? { retryAfterSeconds: claim.retryAfterSeconds } : {}),
          });
        }
        req.cozyAiClaim = claim;
      } catch (err) {
        return next(err);
      }
    }
    return next();
  };

  const isLocalhostRequest = (req) => {
    if (hasCustomGenerateContent) return false;
    return isLocalDevRequest(req);
  };

  const cozyAiLimiter = rateLimit({
    windowMs: aiRateLimitWindowMs,
    limit: aiRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.userId || req.ip || "anonymous",
    validate: false,
    skip: isLocalhostRequest,
    handler: (req, res, _next, options) => {
      const resetAt = req.rateLimit?.resetTime?.getTime?.() || Date.now() + options.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
      res.set("Retry-After", String(retryAfterSeconds));
      res.status(options.statusCode).json({
        code: "RATE_LIMIT_EXCEEDED",
        error: `ส่งคำสั่งถึงผู้ช่วย AI ถี่เกินไป กรุณารออีกประมาณ ${retryAfterSeconds} วินาทีแล้วลองใหม่ครับ`,
        retryAfterSeconds,
        retryAfterAt: new Date(resetAt).toISOString(),
      });
    },
  });

  const cozyMutationLimiter = rateLimit({
    windowMs: mutationRateLimitWindowMs,
    limit: mutationRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.userId || req.ip || "anonymous",
    validate: false,
    skip: isLocalhostRequest,
    handler: (req, res, _next, options) => {
      const resetAt = req.rateLimit?.resetTime?.getTime?.() || Date.now() + options.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
      res.set("Retry-After", String(retryAfterSeconds));
      res.status(options.statusCode).json({
        code: "RATE_LIMIT_EXCEEDED",
        error: "ส่งคำขอแก้ไขข้อมูลถี่เกินไป กรุณารอสักครู่แล้วลองใหม่ครับ",
        retryAfterSeconds,
      });
    },
  });

  const cozySleepReadLimiter = rateLimit({
    windowMs: sleepReadRateLimitWindowMs,
    limit: sleepReadRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.userId || req.ip || "anonymous",
    validate: false,
    skip: isLocalhostRequest,
    handler: (req, res, _next, options) => {
      const resetAt = req.rateLimit?.resetTime?.getTime?.() || Date.now() + options.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
      res.set("Retry-After", String(retryAfterSeconds));
      res.status(options.statusCode).json({
        code: "RATE_LIMIT_EXCEEDED",
        error: "เรียกอ่านคลังข้อมูลการนอนถี่เกินไป กรุณารอสักครู่แล้วลองใหม่ครับ",
        retryAfterSeconds,
      });
    },
  });

  router.use("/google-auth", rejectOnProductionHost, requireLocalDevOnly);

  registerCozySleepRoutes(router, {
    sleepLogsCol,
    cozySleepReadLimiter,
    cozyMutationLimiter,
    cozyAiLimiter,
    requireCozyAiAccess,
    resolvedGenerateContent,
    hasCustomGenerateContent,
    shouldSkipFallbackRetry,
    env,
  });

  registerCozyAssistantRoutes(router, {
    assistantPrivateNotesCol,
    sleepLogsCol,
    cozyGoogleOAuth,
    cozySleepReadLimiter,
    cozyMutationLimiter,
    cozyAiLimiter,
    requireMinaLocalhostOnly,
    resolvedGenerateContent,
    createToolExecutor,
    renderVisualSvg,
    matchKnowledge,
    matchMinaProductKnowledge,
    shouldSkipFallbackRetry,
    env,
  });

  router.get("/characters/status", (req, res) => {
    res.json({
      ok: true,
      minaAvailable: isMinaAllowedRequest(req),
      characters: buildCharacterStatusMap(req.userId, env),
      updatedAt: Date.now(),
    });
  });

  router.post("/characters/quota-config", requireLocalDevOnly, cozyMutationLimiter, (req, res) => {
    ensureQuotaWindowFresh(req.userId);
    const { quotaState, characterRuntime } = getUserState(req.userId);
    const body = req.body ?? {};
    if (typeof body.dailyLimit === "number" && Number.isFinite(body.dailyLimit)) {
      quotaState.tokensLimit = Math.max(10_000, Math.min(MAX_DAILY_TOKEN_LIMIT, Math.round(body.dailyLimit)));
    }
    if (body.resetUsage) {
      quotaState.tokensUsed = 0;
      quotaState.resetAt = getNextMidnightMs();
      for (const c of Object.values(characterRuntime)) {
        if (c.lastErrorCode === "RESOURCE_EXHAUSTED" || c.lastErrorCode === "QUOTA_EXHAUSTED") {
          c.lastErrorReason = null;
          c.lastErrorCode = null;
          c.lastErrorUntil = 0;
        }
      }
    }
    res.json({
      ok: true,
      characters: buildCharacterStatusMap(req.userId, env),
      updatedAt: Date.now(),
    });
  });

  router.get("/youtube/oembed", async (req, res) => {
    const rawId = typeof req.query.videoId === "string" ? req.query.videoId.trim() : "";
    if (!/^[a-zA-Z0-9_-]{11}$/.test(rawId)) {
      return res.status(400).json({ error: "Invalid YouTube video ID" });
    }
    try {
      const targetUrl = `https://www.youtube.com/oembed?url=${encodeURIComponent(
        `https://www.youtube.com/watch?v=${rawId}`
      )}&format=json`;
      const upstream = await fetch(targetUrl, { signal: AbortSignal.timeout(5000) });
      if (!upstream.ok) {
        return res.status(404).json({ error: "Video metadata unavailable" });
      }
      const data = await upstream.json();
      res.json({
        title: typeof data.title === "string" ? data.title : `YouTube Video (${rawId})`,
        channel: typeof data.author_name === "string" ? data.author_name : "YouTube",
      });
    } catch {
      res.status(502).json({ error: "Failed to fetch YouTube metadata" });
    }
  });

  router.get("/google-auth/status", async (req, res) => {
    try {
      const status = await cozyGoogleOAuth.connectionStatus(req.userId);
      res.json(status);
    } catch (err) {
      console.error("[cozy-desk] Failed to get Google auth status:", err);
      res.json({ configured: false, connected: false, needsReauth: false });
    }
  });

  router.post("/google-auth/authorization-url", async (req, res) => {
    try {
      if (!cozyGoogleOAuth.isConfigured()) {
        return res.status(503).json({
          error: "ระบบยังไม่ได้ตั้งค่า Google OAuth Client สำหรับเชื่อมต่อถาวร",
          configured: false,
        });
      }
      const authorizationUrl = await cozyGoogleOAuth.createAuthorizationUrl(req.userId, {
        loginHint: req.userEmail || "",
      });
      res.json({ authorizationUrl });
    } catch (err) {
      console.error("[cozy-desk] Failed to create Cozy Google OAuth URL:", err);
      res.status(500).json({ error: "ไม่สามารถสร้างลิงก์เชื่อมต่อบัญชี Google ได้" });
    }
  });

  router.get("/google-auth/access-token", async (req, res) => {
    try {
      if (!cozyGoogleOAuth.isConfigured()) {
        return res.json({ configured: false, connected: false, accessToken: null });
      }
      const bypassCache = req.query.refresh === "1";
      const result = await cozyGoogleOAuth.getFreshAccessTokenResult(req.userId, { bypassCache });
      res.json({ configured: true, ...result });
    } catch (err) {
      console.error("[cozy-desk] Failed to refresh Cozy Google access token:", err);
      res.status(500).json({
        configured: cozyGoogleOAuth.isConfigured(),
        connected: false,
        needsReauth: false,
        accessToken: null,
      });
    }
  });

  router.delete("/google-auth/connection", async (req, res) => {
    try {
      const result = await cozyGoogleOAuth.disconnectCozyGoogle(req.userId);
      res.json(result);
    } catch (err) {
      console.error("[cozy-desk] Failed to disconnect Cozy Google OAuth:", err);
      res.status(500).json({ error: "ไม่สามารถตัดการเชื่อมต่อบัญชี Google ได้" });
    }
  });

  router.get("/visual-overview/daily", cozySleepReadLimiter, async (req, res) => {
    try {
      const requestedDate = typeof req.query?.date === "string" ? req.query.date.trim() : "";
      const targetDate = isValidIsoDate(requestedDate)
        ? requestedDate
        : new Date().toISOString().slice(0, 10);
      const toolExecutor = createToolExecutor({
        userId: req.userId,
        localDate: targetDate,
        cozyGoogleOAuth,
        getSleepLogsCol: sleepLogsCol,
      });
      const visual = await buildDailyVisualOverview({
        toolExecutor,
        date: targetDate,
        env,
        renderSvg: renderVisualSvg,
      });
      return res.json(visual);
    } catch (err) {
      console.error("[cozy-desk] /visual-overview/daily failed:", err?.message || err);
      return res.status(503).json({
        error: "ไม่สามารถสร้างภาพรวมประจำวันได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง",
      });
    }
  });

  router.post("/product-knowledge", (req, res) => {
    const text = req.body?.text;
    if (typeof text !== "string" || !text.trim() || text.length > 1200) {
      return res.status(400).json({ error: "กรุณาระบุคำถามไม่เกิน 1200 ตัวอักษร" });
    }
    const reply = answerTimesQuestion(text);
    return res.json({
      reply: reply || "ผมยังไม่มีข้อมูลยืนยันเกี่ยวกับส่วนนั้นใน T.i.M.E.S. ครับ",
      ready: false,
      draft: null,
      source: "knowledge",
      found: Boolean(reply),
    });
  });

  registerCozyDeskTtsRoute(router, {
    cozyAiLimiter,
    classifyGeminiError,
    env,
    activityTtsRateLimitMax,
    activityTtsRateLimitWindowMs,
    synthesizeSpeech,
    synthesizeCloudSpeech,
    synthesizeEdgeFallbackSpeech,
  });

  return router;
}

const router = createCozyDeskRouter();
module.exports = router;
module.exports.createCozyDeskRouter = createCozyDeskRouter;
module.exports.sanitizeSleepRecord = sanitizeSleepRecord;
