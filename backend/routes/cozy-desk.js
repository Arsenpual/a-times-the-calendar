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
} = require("../lib/cozy-desk-state.js");
const {
  DEFAULT_MODEL,
  normalizeGeminiModel,
} = require("../lib/gemini-api.js");
const {
  enabledGlobally,
  isDeveloperUser,
  claimGeminiChatUsage,
  releaseGeminiChatUsage,
} = require("../lib/gemini-chat.js");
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
} = require("../lib/cozy-desk-sleep.js");
const {
  classifyGeminiError,
  resolveRealtimeClockContext,
  formatRealtimeClockPromptBlock,
  buildMinaSystemInstruction,
} = require("../lib/cozy-desk-prompts.js");
const { isValidFirestoreDocId } = require("../lib/validation.js");
const { answerTimesQuestion, matchTimesQuestion } = require("../lib/times-knowledge.js");
const { MINA_TOOL_DECLARATIONS, createMinaToolExecutor } = require("../lib/mina-tools.js");
const { redactSensitiveOutput, isValidIsoDate } = require("../lib/mina-tool-security.js");
const {
  buildDailyVisualOverview,
  renderDailyOverviewSvg,
} = require("../lib/python-visual-renderer.js");
const { synthesizeMinaSpeech } = require("../lib/gemini-tts.js");
const {
  hasGoogleCloudTtsConfig,
  synthesizeGoogleCloudSpeech,
} = require("../lib/google-cloud-tts.js");
const { synthesizeEdgeSpeech } = require("../lib/edge-tts.js");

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
  sleepLogsCol = (...args) => require("../lib/firestore-db.js").cozySleepLogsCol(...args),
  assistantPrivateNotesCol = (...args) =>
    require("../lib/firestore-db.js").cozyAssistantPrivateNotesCol(...args),
  cozyGoogleOAuth = require("../lib/cozy-google-oauth.js"),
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
    : (...args) => require("../lib/gemini-api.js").generateContent(...args);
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
      error: "ผู้ช่วย AI MR. Zettascale refacter เปิดให้ใช้งานเฉพาะบน localhost และสภาพแวดล้อมทดสอบนี้เท่านั้นครับ",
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

  const isActivityModeTtsRequest = (req) => {
    const source = String(req.body?.source || "").trim().toLowerCase();
    if (source === "voice-preview" || source === "chat" || source === "reminder-notification") {
      return false;
    }
    if (source === "activity-notification" || source === "activity") return true;
    const rawText = String(req.body?.text || "").trim();
    return /^activity\//i.test(rawText);
  };

  // Dedicated TTS rate limiter scoped strictly to Activity Mode notifications.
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

  async function readSleepLogs(userId) {
    const col = sleepLogsCol(userId);
    const query = typeof col.limit === "function" ? col.limit(180) : col;
    const snap = await query.get();
    return snap.docs
      .map((doc) => sanitizeSleepRecord({ ...doc.data(), id: doc.id }))
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  }

  router.get("/sleep/logs", cozySleepReadLimiter, async (req, res) => {
    try {
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to read sleep logs:", err);
      res.status(500).json({ error: "ไม่สามารถอ่านคลังข้อมูลการนอนได้" });
    }
  });

  router.post("/sleep/logs", cozyMutationLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.record || typeof body.record !== "object") {
        return res.status(400).json({ error: "ข้อมูลการนอนไม่ถูกต้อง" });
      }
      if (body.record.id !== undefined && body.record.id !== null && !isValidFirestoreDocId(String(body.record.id).trim(), 100)) {
        return res.status(400).json({ error: "รหัสบันทึกการนอนไม่ถูกต้อง" });
      }
      const cleanRecord = sanitizeSleepRecord(body.record);
      await sleepLogsCol(req.userId).doc(cleanRecord.id).set(cleanRecord, { merge: true });
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, record: cleanRecord, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to save sleep log:", err);
      res.status(500).json({ error: "ไม่สามารถบันทึกไฟล์ข้อมูลการนอนได้" });
    }
  });

  router.post("/sleep/logs/batch", cozyMutationLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!Array.isArray(body.records) || body.records.length === 0) {
        return res.status(400).json({ error: "ไม่พบรายการข้อมูลการนอนที่ต้องการนำเข้า" });
      }
      const rawRecords = body.records
        .filter((r) => r && typeof r === "object")
        .slice(0, 31);
      for (const r of rawRecords) {
        if (r.id !== undefined && r.id !== null && !isValidFirestoreDocId(String(r.id).trim(), 100)) {
          return res.status(400).json({ error: "รหัสบันทึกการนอนไม่ถูกต้อง" });
        }
      }
      const validRecords = rawRecords.map((r) => sanitizeSleepRecord(r));

      if (validRecords.length === 0) {
        return res.status(400).json({ error: "ข้อมูลการนอนไม่ถูกต้อง" });
      }

      const col = sleepLogsCol(req.userId);
      await Promise.all(
        validRecords.map((rec) => col.doc(rec.id).set(rec, { merge: true }))
      );
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, importedCount: validRecords.length, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to batch save sleep logs:", err);
      res.status(500).json({ error: "ไม่สามารถนำเข้าชุดข้อมูลการนอนได้" });
    }
  });

  router.delete("/sleep/logs/:id", cozyMutationLimiter, async (req, res) => {
    try {
      const targetId = String(req.params.id || "").trim();
      if (!isValidFirestoreDocId(targetId, 100)) {
        return res.status(400).json({ error: "รหัสบันทึกการนอนไม่ถูกต้อง" });
      }
      await sleepLogsCol(req.userId).doc(targetId).delete();
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to delete sleep log:", err);
      res.status(500).json({ error: "ไม่สามารถลบบันทึกการนอนได้" });
    }
  });

  const ALLOWED_PRIVATE_NOTE_CATEGORIES = new Set(["profile", "preference", "work", "general"]);

  function sanitizeAssistantPrivateNote(raw) {
    const nowIso = new Date().toISOString();
    const rawId = typeof raw?.id === "string" ? raw.id.trim() : "";
    const id =
      rawId && isValidFirestoreDocId(rawId, 100)
        ? rawId
        : `pnote_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const title = String(raw?.title ?? "").trim().slice(0, 120);
    const content = String(raw?.content ?? "").trim().slice(0, 4000);
    const rawCat = typeof raw?.category === "string" ? raw.category.trim() : "general";
    const category = ALLOWED_PRIVATE_NOTE_CATEGORIES.has(rawCat) ? rawCat : "general";
    const pinned = Boolean(raw?.pinned);
    const includeInAiContext = Boolean(raw?.includeInAiContext);
    const createdAt =
      typeof raw?.createdAt === "string" && raw.createdAt.trim()
        ? raw.createdAt.trim().slice(0, 64)
        : nowIso;
    const updatedAt =
      typeof raw?.updatedAt === "string" && raw.updatedAt.trim()
        ? raw.updatedAt.trim().slice(0, 64)
        : nowIso;
    return {
      id,
      title: title || "บันทึกไม่มีชื่อ",
      content,
      category,
      pinned,
      includeInAiContext,
      createdAt,
      updatedAt,
    };
  }

  function sortPrivateNotes(notes) {
    return [...notes].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
  }

  async function readAssistantPrivateNotes(userId) {
    const col = assistantPrivateNotesCol(userId);
    const query = typeof col.limit === "function" ? col.limit(100) : col;
    const snap = await query.get();
    return sortPrivateNotes(
      snap.docs.map((doc) => sanitizeAssistantPrivateNote({ ...doc.data(), id: doc.id }))
    );
  }

  router.get("/assistant/private-notes", cozySleepReadLimiter, async (req, res) => {
    try {
      const notes = await readAssistantPrivateNotes(req.userId);
      res.json({ ok: true, notes });
    } catch (err) {
      console.error("[cozy-desk] Failed to read assistant private notes:", err);
      res.status(500).json({ error: "ไม่สามารถอ่านสมุดบันทึกส่วนตัวได้" });
    }
  });

  router.post("/assistant/private-notes", cozyMutationLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.note || typeof body.note !== "object") {
        return res.status(400).json({ error: "ข้อมูลบันทึกส่วนตัวไม่ถูกต้อง" });
      }
      if (
        body.note.id !== undefined &&
        body.note.id !== null &&
        String(body.note.id).trim() !== "" &&
        !isValidFirestoreDocId(String(body.note.id).trim(), 100)
      ) {
        return res.status(400).json({ error: "รหัสบันทึกส่วนตัวไม่ถูกต้อง" });
      }
      const rawTitle = String(body.note.title ?? "").trim();
      const rawContent = String(body.note.content ?? "").trim();
      if (!rawTitle && !rawContent) {
        return res.status(400).json({ error: "กรุณากรอกหัวข้อหรือเนื้อหาบันทึกก่อนบันทึกครับ" });
      }
      const cleanNote = sanitizeAssistantPrivateNote({
        ...body.note,
        updatedAt: new Date().toISOString(),
      });
      await assistantPrivateNotesCol(req.userId).doc(cleanNote.id).set(cleanNote, { merge: true });
      const notes = await readAssistantPrivateNotes(req.userId);
      res.json({ ok: true, note: cleanNote, notes });
    } catch (err) {
      console.error("[cozy-desk] Failed to save assistant private note:", err);
      res.status(500).json({ error: "ไม่สามารถบันทึกข้อมูลลงสมุดบันทึกส่วนตัวได้" });
    }
  });

  router.delete("/assistant/private-notes/:id", cozyMutationLimiter, async (req, res) => {
    try {
      const targetId = String(req.params.id || "").trim();
      if (!isValidFirestoreDocId(targetId, 100)) {
        return res.status(400).json({ error: "รหัสบันทึกส่วนตัวไม่ถูกต้อง" });
      }
      await assistantPrivateNotesCol(req.userId).doc(targetId).delete();
      const notes = await readAssistantPrivateNotes(req.userId);
      res.json({ ok: true, notes });
    } catch (err) {
      console.error("[cozy-desk] Failed to delete assistant private note:", err);
      res.status(500).json({ error: "ไม่สามารถลบบันทึกส่วนตัวได้" });
    }
  });

  router.post("/sleep/extract", requireCozyAiAccess, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
    const mimeType = typeof body.mimeType === "string" ? body.mimeType.trim() : "image/jpeg";
    const defaultDate =
      typeof body.defaultDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.defaultDate.trim())
        ? body.defaultDate.trim()
        : new Date().toISOString().slice(0, 10);
    const forceRescan = body.forceRescan === true;
    const existingDatesSet = new Set(
      (Array.isArray(body.existingDates) ? body.existingDates : [])
        .filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()))
        .slice(0, 400)
        .map((d) => d.trim())
    );

    const allowedMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!imageBase64 || imageBase64.length < 100 || !allowedMimes.has(mimeType)) {
      return res.status(400).json({ error: "กรุณาอัปโหลดไฟล์รูปภาพ (.jpg, .png หรือ .webp) ที่ชัดเจนครับ" });
    }
    if (imageBase64.length > MAX_SLEEP_IMAGE_BASE64_LENGTH) {
      return res.status(413).json({
        code: "PAYLOAD_TOO_LARGE",
        error: "ไฟล์รูปภาพมีขนาดใหญ่เกินกำหนด (สูงสุด ~4 MB) กรุณาย่อขนาดภาพก่อนอัปโหลดครับ",
      });
    }

    const allowance = checkCharacterAllowance(req.userId, "mina", env);
    if (!allowance.allowed) {
      if (allowance.retryAfterSeconds) {
        res.set("Retry-After", String(allowance.retryAfterSeconds));
      }
      return res.status(allowance.status).json({
        error: allowance.message,
        code: allowance.code,
        retryAfterSeconds: allowance.retryAfterSeconds,
      });
    }

    const extractPrompt = [
      "You are a Sleep Screenshot Structured JSON Extractor using HUAWEI HEALTH as the strict CANONICAL STANDARD.",
      "This screenshot may come from Huawei Health (Thai or English — primary reference layout) OR any other health app (Apple Health, Samsung Health, Garmin Connect, Fitbit, Oura, WHOOP, Zepp, Mi Fitness, Sleep Cycle, etc.).",
      `Reference local date: ${defaultDate}. If the screenshot shows only day/month without a year (e.g. 'จ. 23 พ.ย.' or 'Nov 23'), infer the year from this reference date. Format date as YYYY-MM-DD (use the wake-up / report date shown). Put the original date header text in dateLabel.`,
      "",
      "HUAWEI HEALTH CANONICAL STANDARD — PERFECT EXTRACTION RULES:",
      "1. First decide isSleepScreenshot (true if the image displays sleep data; false if it is an unrelated photo/document).",
      "2. Identify sourceApp accurately (e.g. 'Huawei Health', 'Apple Health', 'Samsung Health', 'Garmin Connect', 'Fitbit', 'Oura', 'WHOOP', 'Zepp', or 'Health App' if unclear) and detectedLanguage ('th', 'en', 'zh', 'ja', etc.).",
      "3. IMPORTANT LAYOUT RULES FOR HUAWEI HEALTH:",
      "   - Card order is DYNAMIC: when any metric is abnormal (e.g. 'ความต่อเนื่องของการนอนหลับลึก 67 คะแนน ต่ำ'), Huawei Health moves that card to the TOP-LEFT position ahead of 'การนอนกลางคืน'. ALWAYS match each metric by its heading label, NEVER by card position.",
      "   - ZERO (0) IS A REAL EXTRACTED VALUE: e.g. 'จำนวนครั้งที่ตื่นนอน 0 ครั้ง ปกติ' MUST be returned as awakeCount: 0 (NEVER -1). Use -1 ONLY when a field does not appear anywhere in the image.",
      "   - Same-day / daytime sleep windows are valid: e.g. '11/23 เวลานอน 11:02 น.' to '11/23 ตื่นนอน 18:06 น.' -> bedtime: '11:02', wakeTime: '18:06'.",
      "   - Preserve exact printed status words such as 'ปกติ', 'ต่ำ', 'สูง' (or 'Normal', 'Low', 'High').",
      "   - Ignore historical bars in the mini trend bar chart next to the score; read today's values from the summary header, donut legend, and the 7 metric cards.",
      "4. Extract ONLY the fields that exist in the Huawei Health canonical standard below. Use -1 for any ABSENT numeric field and \"\" for any ABSENT text field. NEVER guess, interpolate from unlabeled bars, or fill Huawei default reference ranges when not printed in the image:",
      "   - Header: date (YYYY-MM-DD), dateLabel (original header text e.g. 'จ. 23 พ.ย.').",
      "   - Sleep Window (24-hour HH:mm, convert AM/PM cleanly): bedtime (Huawei: 'เวลานอน 11:02 น.' -> '11:02'), wakeTime (Huawei: 'ตื่นนอน 18:06 น.' -> '18:06').",
      "   - Score Card (ONLY if printed in the image): sleepScore (e.g. 84), starRating (count exact stars out of 5 including half-stars, e.g. 4.5; return -1 if no stars are displayed). DO NOT extract 'ดีกว่า X% ของผู้ใช้' percentile comparisons.",
      "   - 3 Canonical Sleep Stages (combine duration from donut/list + percentage/status/reference from stage cards):",
      "     * Deep sleep (Huawei: 'นอนหลับสนิท'): deepMinutes, deepText, deepPercent, deepStatus, deepReference (ONLY if printed, e.g. 'ข้อมูลอ้างอิง: 20–60%').",
      "     * Light sleep (Huawei donut: 'นอนน้อย' AND Huawei card: 'นอนหลับตื้น'; Apple Health: 'Core'): lightMinutes, lightText, lightPercent, lightStatus, lightReference (ONLY if printed, e.g. 'ข้อมูลอ้างอิง: <55%').",
      "     * REM sleep (Huawei: 'นอนหลับ REM' / 'ช่วงการหลับแบบ REM'): remMinutes, remText, remPercent, remStatus, remReference (ONLY if printed, e.g. 'ข้อมูลอ้างอิง: 10–30%').",
      "   - 3 Canonical Huawei Health Sub-Metrics (ONLY if printed in the image):",
      "     * Deep sleep continuity (Huawei: 'ความต่อเนื่องของการนอนหลับลึก'): deepSleepContinuityScore, deepSleepContinuityStatus (e.g. 'ต่ำ' or 'ปกติ'), deepSleepContinuityReference (e.g. 'ข้อมูลอ้างอิง: 70–100 คะแนน').",
      "     * Awakenings count (Huawei: 'จำนวนครั้งที่ตื่นนอน'): awakeCount (integer count including 0), awakeStatus, awakeReference (e.g. 'ข้อมูลอ้างอิง: 0–1 ครั้ง').",
      "     * Breathing quality score (Huawei: 'คุณภาพการหายใจ'): breathingQualityScore, breathingQualityStatus, breathingQualityReference (e.g. 'ข้อมูลอ้างอิง: 70–100 คะแนน').",
      "5. STRICT NON-HUAWEI EXCLUSION RULE:",
      "   - If another app shows metrics that do NOT exist in Huawei Health (such as HRV, SpO2 / Blood Oxygen, Heart Rate / BPM, Respiratory Rate brpm, Skin Temperature, Awake Duration in minutes, Sleep Efficiency %, Sleep Latency, Time in Bed, Body Battery, Recovery/Readiness Score, Snoring, etc.), DO NOT extract them into any field.",
      "   - Instead, record their section/metric names in `skippedSections` (e.g. 'HRV (นอกมาตรฐาน Huawei Health)', 'SpO2 (นอกมาตรฐาน Huawei Health)', 'ระยะเวลาตื่น (นอกมาตรฐาน Huawei Health)').",
      "   - Always exclude and list in `skippedSections`: account usernames/IDs (e.g. K96380T), 'ดีกว่า X% ของผู้ใช้' user-percentile comparisons, redundant total sleep duration summary (derived from bedtime–wakeTime), prose advice/recommendations ('การวิเคราะห์และคำแนะนำ'), historical mini comparison bar chart, previous-day stress score, meditation/relaxation tips, ads, and unlabeled hypnogram timeline charts.",
      "6. List the canonical Huawei Health sections successfully found with explicit numbers in `scannableSections`.",
    ].join("\n");

    const parseGeminiJsonPayload = (payload) => {
      const rawText = (
        payload?.text ||
        payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ||
        ""
      )
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      if (!rawText) {
        throw new Error("โมเดลส่งข้อมูลกลับมาว่างเปล่า");
      }
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("โครงสร้าง JSON ที่สกัดได้ไม่ถูกต้อง");
      }
      return { parsed, rawText };
    };

    beginCharacterTask(
      req.userId,
      "mina",
      existingDatesSet.size > 0 && !forceRescan
        ? "ตรวจวันที่และสแกนข้อมูลการนอนมาตรฐาน Huawei Health"
        : "สแกนและสกัดข้อมูลการนอนมาตรฐาน Huawei Health"
    );

    const wantsStream =
      body.stream === true ||
      String(req.headers?.accept || "").toLowerCase().includes("text/event-stream");
    let sseStarted = false;
    const ensureSseStarted = () => {
      if (!wantsStream || sseStarted) return;
      sseStarted = true;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof res.flushHeaders === "function") {
        res.flushHeaders();
      }
    };
    const emitProgress = (stage, message) => {
      if (!wantsStream || res.writableEnded) return;
      ensureSseStarted();
      res.write(`data: ${JSON.stringify({ type: "status", stage, message })}\n\n`);
    };
    const sendResult = (payloadObj) => {
      if (wantsStream) {
        ensureSseStarted();
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: "result", ...payloadObj })}\n\n`);
          res.end();
        }
        return;
      }
      res.json(payloadObj);
    };
    const sendError = (statusCode, payloadObj, retryAfterSeconds) => {
      if (wantsStream && sseStarted) {
        if (!res.writableEnded) {
          res.write(
            `data: ${JSON.stringify({
              type: "error",
              status: statusCode,
              ...payloadObj,
              ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
            })}\n\n`
          );
          res.end();
        }
        return;
      }
      if (retryAfterSeconds) {
        res.set("Retry-After", String(retryAfterSeconds));
      }
      res.status(statusCode).json({
        ...payloadObj,
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      });
    };

    try {
      // Cost-first model chain for sleep screenshot extraction:
      // 1. Cheapest model first (gemini-3.1-flash-lite)
      // 2. Mid-tier Flash fallback (gemini-3.6-flash)
      // 3. Strongest model last (configured GEMINI_MODEL / gemini-4-hydrogen)
      const configuredStrongModel = normalizeGeminiModel(env.GEMINI_MODEL || PRIMARY_MODEL);
      const sleepModelChain = Array.from(
        new Set([FALLBACK_MODEL, MID_TIER_SLEEP_MODEL, configuredStrongModel, DEFAULT_MODEL])
      );
      const unavailableModels = new Set();

      // Step 1: Fast lightweight date pre-scan when we already have known dates
      // so screenshots for an already-scanned date skip full heavy extraction.
      if (existingDatesSet.size > 0 && !forceRescan) {
        const dateCheckModel = sleepModelChain[0];
        emitProgress("date_prescan", `กำลังสแกนหาวันที่ในภาพก่อน (${dateCheckModel})...`);
        const dateCheckPrompt = [
          "You are a fast date detector for sleep tracking screenshots (Huawei Health or other health apps).",
          `Reference local date: ${defaultDate}. If the screenshot shows only day/month without a year (e.g. 'จ. 23 พ.ย.', '11/23', 'Nov 23'), infer the year from this reference date.`,
          "Read ONLY:",
          "1. isSleepScreenshot: true if this image shows sleep data/statistics, false if it is an unrelated photo/document.",
          "2. date: the report / wake-up date in strict YYYY-MM-DD format (or \"\" if no date is visible).",
          "3. dateLabel: the exact date text printed in the header (e.g. 'จ. 23 พ.ย.').",
        ].join("\n");

        try {
          const datePayload = await resolvedGenerateContent(
            {
              contents: [
                {
                  role: "user",
                  parts: [
                    { inlineData: { mimeType, data: imageBase64 } },
                    { text: dateCheckPrompt },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: "application/json",
                responseSchema: SLEEP_DATE_DETECT_RESPONSE_SCHEMA,
                maxOutputTokens: 256,
              },
              thinkingLevel: "LOW",
            },
            { env: { ...env, GEMINI_MODEL: dateCheckModel }, model: dateCheckModel }
          );
          const { parsed: dateParsed, rawText: dateRawText } = parseGeminiJsonPayload(datePayload);
          const dateCheckTokens =
            datePayload?.usageMetadata?.totalTokenCount ??
            estimateFallbackTokens(dateCheckPrompt.length + 600, dateRawText.length);
          recordTokenUsage(req.userId, dateCheckTokens);

          if (dateParsed.isSleepScreenshot === false) {
            return sendError(422, {
              code: "NOT_A_SLEEP_IMAGE",
              error:
                "ไม่พบข้อมูลสถิติการนอนที่ตรงตามมาตรฐาน Huawei Health ในภาพนี้ กรุณาอัปโหลดภาพหน้าจอสรุปการนอนที่มีตัวเลขชัดเจนครับ",
            });
          }

          const detectedDate =
            typeof dateParsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateParsed.date.trim())
              ? dateParsed.date.trim()
              : null;

          if (detectedDate && existingDatesSet.has(detectedDate)) {
            return sendResult({
              ok: true,
              skippedDuplicate: true,
              duplicateDate: detectedDate,
              dateLabel: toCleanStringOrNull(dateParsed.dateLabel, 60) ?? detectedDate,
              model: dateCheckModel,
            });
          }
        } catch (dateErr) {
          const dateClassified = classifyGeminiError(dateErr);
          if (
            dateClassified.code === "API_KEY_INVALID" ||
            dateClassified.code === "PERMISSION_DENIED" ||
            dateClassified.code === "LOCATION_NOT_SUPPORTED"
          ) {
            throw dateErr;
          }
          if (
            dateClassified.code === "RESOURCE_EXHAUSTED" ||
            dateClassified.code === "SERVICE_UNAVAILABLE"
          ) {
            unavailableModels.add(dateCheckModel);
          }
          console.warn(
            "[cozy-desk] /sleep/extract date pre-scan failed, proceeding to full extraction:",
            dateErr?.message || dateErr
          );
          emitProgress(
            "date_prescan_fallback",
            "ข้ามขั้นตรวจวันที่ล่วงหน้า กำลังสลับไปสแกนข้อมูลการนอนเต็มรูปแบบ..."
          );
        }
      }

      const fallbackPrompt = [
        extractPrompt,
        "",
        "Return ONLY a valid JSON object (no markdown fences) with keys:",
        "isSleepScreenshot (boolean), detectedLanguage, confidence ('high'|'medium'|'low'), scannableSections (string[]), skippedSections (string[]), date (YYYY-MM-DD), dateLabel, sourceApp, sleepScore, starRating, bedtime (HH:mm), wakeTime (HH:mm), deepMinutes, deepText, deepPercent, deepStatus, deepReference, lightMinutes, lightText, lightPercent, lightStatus, lightReference, remMinutes, remText, remPercent, remStatus, remReference, deepSleepContinuityScore, deepSleepContinuityStatus, deepSleepContinuityReference, awakeCount, awakeStatus, awakeReference, breathingQualityScore, breathingQualityStatus, breathingQualityReference.",
      ].join("\n");

      const candidateModels = sleepModelChain.filter((m) => !unavailableModels.has(m));
      if (candidateModels.length === 0) {
        candidateModels.push(sleepModelChain[sleepModelChain.length - 1]);
      }

      let payload;
      let parsed;
      let rawText;
      let usedModel = candidateModels[0];
      let primaryTokensRecorded = false;
      let lastAttemptErr = null;

      for (let idx = 0; idx < candidateModels.length; idx += 1) {
        const targetModel = candidateModels[idx];
        const isFirstAttempt = idx === 0;
        usedModel = targetModel;

        if (isFirstAttempt) {
          emitProgress(
            "extract_primary",
            `กำลังสแกนและสกัดข้อมูลการนอนด้วยโมเดลประหยัด (${targetModel})...`
          );
        } else {
          const prevModel = candidateModels[idx - 1];
          const prevClassified = lastAttemptErr ? classifyGeminiError(lastAttemptErr) : null;
          const stageKey = idx === 1 ? "extract_fallback" : "extract_tertiary";
          const reasonBusy =
            prevClassified?.code === "SERVICE_UNAVAILABLE" ||
            prevClassified?.code === "RESOURCE_EXHAUSTED";
          emitProgress(
            stageKey,
            reasonBusy
              ? `โมเดล ${prevModel} หนาแน่น กำลังสลับไปใช้โมเดลสำรอง (${targetModel})...`
              : `กำลังสลับไปใช้โมเดลสำรอง (${targetModel}) เพื่อสกัดข้อมูลใหม่...`
          );
          if (prevClassified?.code === "SERVICE_UNAVAILABLE" && !hasCustomGenerateContent) {
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        }

        try {
          payload = await resolvedGenerateContent(
            {
              contents: [
                {
                  role: "user",
                  parts: [
                    { inlineData: { mimeType, data: imageBase64 } },
                    { text: isFirstAttempt ? extractPrompt : fallbackPrompt },
                  ],
                },
              ],
              generationConfig: isFirstAttempt
                ? {
                    responseMimeType: "application/json",
                    responseSchema: SLEEP_EXTRACT_RESPONSE_SCHEMA,
                    maxOutputTokens: 2048,
                  }
                : {
                    responseMimeType: "application/json",
                    maxOutputTokens: 2048,
                  },
              thinkingLevel: "LOW",
            },
            { env: { ...env, GEMINI_MODEL: targetModel }, model: targetModel }
          );
          if (payload?.usageMetadata?.totalTokenCount) {
            recordTokenUsage(req.userId, payload.usageMetadata.totalTokenCount);
            primaryTokensRecorded = true;
          } else {
            primaryTokensRecorded = false;
          }
          ({ parsed, rawText } = parseGeminiJsonPayload(payload));
          lastAttemptErr = null;
          break;
        } catch (attemptErr) {
          lastAttemptErr = attemptErr;
          const attemptClassified = classifyGeminiError(attemptErr);
          const isFatalError =
            attemptClassified.code === "API_KEY_INVALID" ||
            attemptClassified.code === "PERMISSION_DENIED" ||
            attemptClassified.code === "LOCATION_NOT_SUPPORTED" ||
            attemptClassified.code === "TIMEOUT";
          if (isFatalError || idx === candidateModels.length - 1) {
            throw attemptErr;
          }
          console.warn(
            `[cozy-desk] /sleep/extract attempt (${targetModel}) failed, retrying with next model (${candidateModels[idx + 1]}):`,
            attemptErr?.message || attemptErr
          );
        }
      }

      emitProgress(
        "sanitizing",
        `AI อ่านภาพเสร็จแล้ว (${usedModel}) กำลังจัดโครงสร้างข้อมูลมาตรฐาน Huawei Health...`
      );

      const numOrNull = (v) => {
        const n = toFiniteNumberOrNull(v);
        return n !== null && n >= 0 ? n : null;
      };
      const extractedDate =
        typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
          ? parsed.date.trim()
          : defaultDate;

      const sourceApp = toCleanStringOrNull(parsed.sourceApp, 80) ?? "Health App";

      const baseExtracted = {
        id: `sleep_${extractedDate}`,
        date: extractedDate,
        dateLabel: toCleanStringOrNull(parsed.dateLabel, 60) ?? extractedDate,
        sourceApp,
        userLabel: null,
        sleepScore: numOrNull(parsed.sleepScore),
        bedtime: toCleanStringOrNull(parsed.bedtime, 20),
        wakeTime: toCleanStringOrNull(parsed.wakeTime, 20),
        stages: {
          deep: {
            minutes: numOrNull(parsed.deepMinutes),
            durationText: toCleanStringOrNull(parsed.deepText, 80),
            percent: numOrNull(parsed.deepPercent),
            status: toCleanStringOrNull(parsed.deepStatus, 40),
            referenceRange: toCleanStringOrNull(parsed.deepReference, 60),
          },
          light: {
            minutes: numOrNull(parsed.lightMinutes),
            durationText: toCleanStringOrNull(parsed.lightText, 80),
            percent: numOrNull(parsed.lightPercent),
            status: toCleanStringOrNull(parsed.lightStatus, 40),
            referenceRange: toCleanStringOrNull(parsed.lightReference, 60),
          },
          rem: {
            minutes: numOrNull(parsed.remMinutes),
            durationText: toCleanStringOrNull(parsed.remText, 80),
            percent: numOrNull(parsed.remPercent),
            status: toCleanStringOrNull(parsed.remStatus, 40),
            referenceRange: toCleanStringOrNull(parsed.remReference, 60),
          },
        },
        deepSleepContinuityScore: numOrNull(parsed.deepSleepContinuityScore),
        deepSleepContinuityStatus: toCleanStringOrNull(parsed.deepSleepContinuityStatus, 40),
        deepSleepContinuityReference: toCleanStringOrNull(parsed.deepSleepContinuityReference, 60),
        awakeCount: numOrNull(parsed.awakeCount),
        awakeStatus: toCleanStringOrNull(parsed.awakeStatus, 40),
        awakeReference: toCleanStringOrNull(parsed.awakeReference, 60),
        breathingQualityScore: numOrNull(parsed.breathingQualityScore),
        breathingQualityStatus: toCleanStringOrNull(parsed.breathingQualityStatus, 40),
        breathingQualityReference: toCleanStringOrNull(parsed.breathingQualityReference, 60),
        previousDayStressScore: null,
        appInsights: [],
        appRecommendation: null,
        scanSummary: {
          isSleepScreenshot: parsed.isSleepScreenshot !== false,
          detectedApp: sourceApp,
          detectedLanguage: toCleanStringOrNull(parsed.detectedLanguage, 24) ?? "unknown",
          scannableSections: Array.isArray(parsed.scannableSections) ? parsed.scannableSections : [],
          skippedSections: Array.isArray(parsed.skippedSections) ? parsed.skippedSections : [],
          confidence: toCleanStringOrNull(parsed.confidence, 20),
        },
      };

      if (!primaryTokensRecorded) {
        const usedTokens =
          payload?.usageMetadata?.totalTokenCount ??
          estimateFallbackTokens(extractPrompt.length + 1200, rawText.length);
        recordTokenUsage(req.userId, usedTokens);
      }

      const standardFieldsFound = countStandardHuaweiFields(baseExtracted);
      if (parsed.isSleepScreenshot === false && standardFieldsFound === 0) {
        return sendError(422, {
          code: "NOT_A_SLEEP_IMAGE",
          error:
            "ไม่พบข้อมูลสถิติการนอนที่ตรงตามมาตรฐาน Huawei Health ในภาพนี้ กรุณาอัปโหลดภาพหน้าจอสรุปการนอนที่มีตัวเลขชัดเจนครับ",
        });
      }

      const starHint = numOrNull(parsed.starRating);
      baseExtracted.rawInfographic = buildRawSleepInfographic(baseExtracted, starHint);

      const record = sanitizeSleepRecord(baseExtracted, defaultDate);

      sendResult({ ok: true, record, model: usedModel });
    } catch (err) {
      console.error("[cozy-desk] /sleep/extract failed:", err);
      if (req.cozyAiClaim?.refs && typeof releaseGeminiChatUsage === "function") {
        releaseGeminiChatUsage(req.cozyAiClaim).catch(() => {});
      }
      const classified = classifyGeminiError(err);
      const cooldownSeconds = recordCharacterError(
        req.userId,
        "mina",
        classified.code,
        classified.message,
        {
          retryAfterSeconds: err?.retryAfterSeconds,
          quotaWindow: err?.quotaWindow,
        }
      );
      const retryAfterSeconds =
        classified.status === 429
          ? (typeof err?.retryAfterSeconds === "number" && err.retryAfterSeconds > 0
              ? err.retryAfterSeconds
              : cooldownSeconds)
          : undefined;
      const detail = err instanceof Error ? err.message.slice(0, 220) : undefined;
      sendError(
        classified.status,
        {
          error: classified.message,
          code: classified.code,
          detail,
        },
        retryAfterSeconds
      );
    } finally {
      endCharacterTask(req.userId, "mina");
    }
  });

  router.post("/sleep/analyze", requireCozyAiAccess, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    if (!body.targetRecord || typeof body.targetRecord !== "object") {
      return res.status(400).json({ error: "กรุณาเลือกข้อมูลการนอนที่ต้องการวิเคราะห์" });
    }

    const allowance = checkCharacterAllowance(req.userId, "mina", env);
    if (!allowance.allowed) {
      if (allowance.retryAfterSeconds) {
        res.set("Retry-After", String(allowance.retryAfterSeconds));
      }
      return res.status(allowance.status).json({
        error: allowance.message,
        code: allowance.code,
        retryAfterSeconds: allowance.retryAfterSeconds,
      });
    }

    const target = sanitizeSleepRecord(body.targetRecord);
    const history = Array.isArray(body.historyRecords)
      ? body.historyRecords
          .slice(0, 14)
          .map((r) => sanitizeSleepRecord(r))
          .filter((r) => r.id !== target.id)
      : [];

    const analyzePrompt = [
      "คุณคือผู้เชี่ยวชาญด้านเวชศาสตร์การนอนหลับและโค้ชสุขภาพประจำบ้าน Cozy Desk ที่อบอุ่นและวิเคราะห์เชิงลึกจากข้อมูลจริง",
      "จงวิเคราะห์ข้อมูลการนอนมาตรฐาน Huawei Health ในรูปแบบ JSON ด้านล่างเป็นภาษาไทยที่อ่านง่าย ตรงจุด และอ้างอิงเฉพาะตัวเลขที่มีจริง (ค่าที่เป็น null คือไม่มีข้อมูลในภาพ ห้ามเดา):",
      JSON.stringify({ ...target, aiAnalysis: undefined }, null, 2),
      history.length > 0
        ? `\nประวัติการนอนวันอื่นๆ ย้อนหลัง (${history.length} วัน):\n${JSON.stringify(history, null, 2)}`
        : "",
    ].join("\n");

    beginCharacterTask(req.userId, "mina", "วิเคราะห์ข้อมูลการนอน");

    try {
      const parseAnalyzePayload = (resp) => {
        const text = (
          resp?.text ||
          resp?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ||
          ""
        )
          .trim()
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        if (!text) throw new Error("โมเดลส่งผลวิเคราะห์กลับมาว่างเปล่า");
        return { parsed: JSON.parse(text), rawText: text };
      };

      let payload;
      let parsed;
      let rawText;
      const primaryModel = normalizeGeminiModel(env.GEMINI_MODEL || PRIMARY_MODEL);
      let usedModel = primaryModel;
      let analyzeTokensRecorded = false;
      try {
        payload = await resolvedGenerateContent(
          {
            contents: [{ role: "user", parts: [{ text: analyzePrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: SLEEP_ANALYZE_RESPONSE_SCHEMA,
              maxOutputTokens: 1500,
            },
            thinkingLevel: "LOW",
          },
          { env, model: primaryModel }
        );
        if (payload?.usageMetadata?.totalTokenCount) {
          recordTokenUsage(req.userId, payload.usageMetadata.totalTokenCount);
          analyzeTokensRecorded = true;
        }
        ({ parsed, rawText } = parseAnalyzePayload(payload));
      } catch (primaryErr) {
        if (shouldSkipFallbackRetry(primaryErr)) {
          throw primaryErr;
        }
        const fallbackModel =
          primaryModel === FALLBACK_MODEL ? DEFAULT_MODEL : FALLBACK_MODEL;
        usedModel = fallbackModel;
        payload = await resolvedGenerateContent(
          {
            contents: [{ role: "user", parts: [{ text: analyzePrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              maxOutputTokens: 1500,
            },
            thinkingLevel: "LOW",
          },
          { env: { ...env, GEMINI_MODEL: fallbackModel }, model: fallbackModel }
        );
        analyzeTokensRecorded = false;
        ({ parsed, rawText } = parseAnalyzePayload(payload));
      }

      const analysis = {
        summary: toCleanStringOrNull(parsed.summary, 1200) ?? "วิเคราะห์ข้อมูลการนอนเรียบร้อยแล้ว",
        strengths: Array.isArray(parsed.strengths)
          ? parsed.strengths.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        concerns: Array.isArray(parsed.concerns)
          ? parsed.concerns.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        circadianNote: toCleanStringOrNull(parsed.circadianNote, 500) ?? "",
        actionableTips: Array.isArray(parsed.actionableTips)
          ? parsed.actionableTips.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        analyzedAt: new Date().toISOString(),
        model: usedModel,
      };
      if (!analyzeTokensRecorded) {
        const usedTokens =
          payload?.usageMetadata?.totalTokenCount ??
          estimateFallbackTokens(analyzePrompt.length, rawText.length);
        recordTokenUsage(req.userId, usedTokens);
      }
      res.json({ ok: true, analysis });
    } catch (err) {
      console.error("[cozy-desk] /sleep/analyze failed:", err);
      const classified = classifyGeminiError(err);
      recordCharacterError(req.userId, "mina", classified.code, classified.message);
      const detail = err instanceof Error ? err.message.slice(0, 220) : undefined;
      res.status(classified.status).json({ error: classified.message, code: classified.code, detail });
    } finally {
      endCharacterTask(req.userId, "mina");
    }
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

  function sanitizeIncomingMessages(rawMessages) {
    const filtered = (Array.isArray(rawMessages) ? rawMessages : [])
      .filter(
        (m) =>
          Boolean(m) &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-20);

    const sanitized = [];
    for (const m of filtered) {
      const role = m.role === "assistant" ? "model" : "user";
      const text = m.content.trim().slice(0, 6000);
      const prev = sanitized[sanitized.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text = `${prev.parts[0].text}\n\n${text}`.slice(0, 8000);
      } else {
        sanitized.push({ role, parts: [{ text }] });
      }
    }
    return sanitized;
  }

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

  router.post("/assistant/chat", requireMinaLocalhostOnly, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    const mode = body.mode === "brainstorm" || body.mode === "draft" ? body.mode : "qa";
    const clockContext = resolveRealtimeClockContext(
      {
        localDate: body.localDate,
        localTime: body.localTime,
        localTimeSeconds: body.localTimeSeconds,
        timeZone: body.timeZone,
        utcOffsetMinutes: body.utcOffsetMinutes,
      },
      body.localDate
    );
    const timeOfDay =
      body.timeOfDay === "morning" || body.timeOfDay === "afternoon" || body.timeOfDay === "evening"
        ? body.timeOfDay
        : clockContext.realTimeOfDay;
    const localDate = clockContext.localDate;
    const sanitizedMessages = sanitizeIncomingMessages(body.messages);

    if (sanitizedMessages.length === 0 || sanitizedMessages[sanitizedMessages.length - 1].role !== "user") {
      return res.status(400).json({ error: "กรุณาพิมพ์ข้อความก่อนส่งให้ผู้ช่วย AI ครับ" });
    }

    const latestPrompt = sanitizedMessages[sanitizedMessages.length - 1].parts[0].text;

    // Shared MR.Zettascale keyword detection: answer T.i.M.E.S. product questions
    // deterministically before enforcing Gemini quota or calling Gemini.
    const knowledgeMatch = matchMinaProductKnowledge(latestPrompt, matchKnowledge);
    if (knowledgeMatch) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();
      res.write(
        `data: ${JSON.stringify({
          type: "meta",
          source: "knowledge",
          ...(knowledgeMatch.question ? { matchedQuestion: knowledgeMatch.question } : {}),
        })}\n\n`
      );
      res.write(`data: ${JSON.stringify({ type: "chunk", text: knowledgeMatch.answer })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "usage", tokensUsed: 0 })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
      return res.end();
    }

    const allowance = checkCharacterAllowance(req.userId, "mina", env);
    if (!allowance.allowed) {
      if (allowance.retryAfterSeconds) {
        res.set("Retry-After", String(allowance.retryAfterSeconds));
      }
      return res.status(allowance.status).json({
        error: allowance.message,
        code: allowance.code,
        retryAfterSeconds: allowance.retryAfterSeconds,
      });
    }

    beginCharacterTask(req.userId, "mina", summarizeTaskLabel(latestPrompt, "ตอบคำถามช่วยงาน"));

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    try {
      const focusedScreenDate = isValidIsoDate(body.screenContext?.focusedDate)
        ? body.screenContext.focusedDate.trim()
        : localDate;
      const systemInstruction = buildMinaSystemInstruction(
        mode,
        timeOfDay,
        localDate,
        body.tasksContext,
        body.sleepLogsContext,
        body.screenContext,
        clockContext,
        body.privateNotesContext
      );

      const rawGoogleTokenHeader = req.get?.("x-google-access-token");
      const fallbackGoogleAccessToken =
        typeof rawGoogleTokenHeader === "string" && rawGoogleTokenHeader.trim()
          ? rawGoogleTokenHeader.trim()
          : null;

      const toolExecutor = createToolExecutor({
        userId: req.userId,
        localDate: focusedScreenDate,
        cozyGoogleOAuth,
        fallbackGoogleAccessToken,
        getSleepLogsCol: sleepLogsCol,
      });

      const MAX_TOOL_ROUNDS = 3;
      const MAX_TOOL_CALLS = 6;
      const conversationContents = sanitizedMessages.map((m) => ({
        role: m.role,
        parts: m.parts.map((p) => ({ ...p })),
      }));

      let totalToolCalls = 0;
      let totalTokensFromApi = 0;
      let hasApiTokenCount = false;
      let emittedText = "";
      const collectedToolResults = {};
      let visualTargetDate = focusedScreenDate;
      let shouldAttachDailyVisual = false;
      const VISUAL_TRIGGER_TOOLS = new Set([
        "get_calendar_events",
        "get_free_slots",
        "get_reminders",
      ]);

      for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
        const allowToolsThisRound = round < MAX_TOOL_ROUNDS && totalToolCalls < MAX_TOOL_CALLS;
        const payload = await resolvedGenerateContent(
          {
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: conversationContents,
            ...(allowToolsThisRound
              ? { tools: [{ functionDeclarations: MINA_TOOL_DECLARATIONS }] }
              : {}),
            generationConfig: { maxOutputTokens: 2048 },
            thinkingLevel: "LOW",
          },
          { env }
        );

        if (typeof payload?.usageMetadata?.totalTokenCount === "number") {
          totalTokensFromApi += payload.usageMetadata.totalTokenCount;
          hasApiTokenCount = true;
        }

        const parts = payload?.candidates?.[0]?.content?.parts || [];
        const functionCalls = [];
        for (const part of parts) {
          if (part?.functionCall && typeof part.functionCall.name === "string") {
            functionCalls.push(part.functionCall);
          }
        }
        if (functionCalls.length === 0 && Array.isArray(payload?.functionCalls)) {
          for (const fc of payload.functionCalls) {
            if (fc && typeof fc.name === "string") {
              functionCalls.push(fc);
            }
          }
        }

        if (functionCalls.length > 0 && allowToolsThisRound) {
          const callsToRun = functionCalls.slice(0, MAX_TOOL_CALLS - totalToolCalls);
          const modelParts = parts.length > 0
            ? parts
            : callsToRun.map((fc) => ({ functionCall: { name: fc.name, args: fc.args || {} } }));
          conversationContents.push({ role: "model", parts: modelParts });

          const responseParts = [];
          for (const fc of callsToRun) {
            totalToolCalls += 1;
            const statusLabel = toolExecutor.getStatusLabel(fc.name);
            res.write(
              `data: ${JSON.stringify({ type: "tool_status", tool: fc.name, label: statusLabel })}\n\n`
            );
            const rawResult = await toolExecutor.executeTool(fc.name, fc.args || {});
            let resultForModel = rawResult;
            if (rawResult && typeof rawResult === "object" && rawResult._speakerAction) {
              const { _speakerAction, ...cleanResult } = rawResult;
              resultForModel = cleanResult;
              res.write(
                `data: ${JSON.stringify({ type: "music_action", action: _speakerAction })}\n\n`
              );
            }
            if (VISUAL_TRIGGER_TOOLS.has(fc.name)) {
              shouldAttachDailyVisual = true;
              collectedToolResults[fc.name] = resultForModel;
              const argDate = fc.args?.date || fc.args?.startDate;
              if (isValidIsoDate(argDate)) {
                visualTargetDate = argDate;
              }
            }
            responseParts.push({
              functionResponse: {
                name: fc.name,
                response: { result: resultForModel },
              },
            });
          }
          conversationContents.push({ role: "user", parts: responseParts });
          continue;
        }

        for (const part of parts) {
          if (typeof part.text === "string" && !part.thought) {
            emittedText += part.text;
          }
        }
        break;
      }

      // Layer 5 Security: always redact any leaked secrets or internal paths before SSE output
      const safeOutput = redactSensitiveOutput(emittedText, env);

      if (safeOutput.trim()) {
        res.write(`data: ${JSON.stringify({ type: "chunk", text: safeOutput })}\n\n`);
      }

      // Attach a Python-rendered static SVG daily overview for the user whenever schedule/reminder/task tools ran
      if (shouldAttachDailyVisual) {
        try {
          const visual = await buildDailyVisualOverview({
            toolExecutor,
            date: visualTargetDate,
            collectedResults: collectedToolResults,
            env,
            renderSvg: renderVisualSvg,
          });
          res.write(
            `data: ${JSON.stringify({
              type: "visual_overview",
              date: visual.date,
              title: visual.title,
              svg: visual.svg,
            })}\n\n`
          );
        } catch (visualErr) {
          console.warn("[cozy-desk] Python visual overview skipped:", visualErr?.message || visualErr);
        }
      }

      const inputChars =
        systemInstruction.length + sanitizedMessages.reduce((acc, m) => acc + m.parts[0].text.length, 0);
      const usedTokens = hasApiTokenCount
        ? totalTokensFromApi
        : estimateFallbackTokens(inputChars, safeOutput.length);
      recordTokenUsage(req.userId, usedTokens);

      res.write(`data: ${JSON.stringify({ type: "usage", tokensUsed: usedTokens })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordCharacterError(req.userId, "mina", classified.code, classified.message);
      res.write(`data: ${JSON.stringify({ type: "error", error: classified.message })}\n\n`);
    } finally {
      endCharacterTask(req.userId, "mina");
      res.end();
    }
  });

  const rejectUnsupportedTaskAssistants = (req, res, next) => {
    const requested = req.body?.assistantId;
    if (requested && requested !== "mina") {
      return res.status(400).json({
        code: "ASSISTANT_DELEGATION_DISABLED",
        error: "รองรับการสั่งงานผ่าน Google Tasks เฉพาะ MR. Zettascale refacter เท่านั้นครับ",
      });
    }
    return next();
  };

  router.post("/assistant/execute-task", rejectUnsupportedTaskAssistants, requireMinaLocalhostOnly, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    const assistantId = "mina";
    const rawTitle = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
    if (!rawTitle) {
      return res.status(400).json({ error: "กรุณาระบุชื่องานที่ต้องการให้ผู้ช่วย AI ทำครับ" });
    }

    const isSleepSummaryTask = body.taskType === "sleep_summary" || body.taskType === "sleep_analysis";
    const hasDeterministicSleepFallback =
      isSleepSummaryTask && Array.isArray(body.sleepLogsContext) && body.sleepLogsContext.length > 0;

    const allowance = checkCharacterAllowance(req.userId, assistantId, env);
    if (!allowance.allowed && !hasDeterministicSleepFallback) {
      if (allowance.retryAfterSeconds) {
        res.set("Retry-After", String(allowance.retryAfterSeconds));
      }
      return res.status(allowance.status).json({
        error: allowance.message,
        code: allowance.code,
        retryAfterSeconds: allowance.retryAfterSeconds,
      });
    }

    const rawNotes = typeof body.notes === "string" ? body.notes.trim().slice(0, 3000) : "";
    const dueDate = typeof body.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim()) ? body.dueDate.trim() : "";
    const scheduledTime = typeof body.scheduledTime === "string" && /^\d{2}:\d{2}$/.test(body.scheduledTime.trim()) ? body.scheduledTime.trim() : "";
    const taskClockContext = resolveRealtimeClockContext(
      {
        localDate: body.localDate,
        localTime: body.localTime,
        localTimeSeconds: body.localTimeSeconds,
        timeZone: body.timeZone,
        utcOffsetMinutes: body.utcOffsetMinutes,
      },
      body.localDate
    );
    const refineInstruction = typeof body.refineInstruction === "string" ? body.refineInstruction.trim().slice(0, 600) : "";
    const previousSummary = typeof body.previousSummary === "string" ? body.previousSummary.trim().slice(0, 2000) : "";

    const personaHeader =
      'คุณคือ "MR. Zettascale refacter" ผู้ช่วย AI ประจำห้องทำงานในบ้าน Cozy Desk — เวลาคุยปกติให้ใช้คำว่า "ผม" และ "คุณ" เพื่อเลี่ยงการพูดชื่อเต็มที่ยาว แต่หากถูกถามชื่อให้ตอบ "MR. Zettascale refacter" ตามปกติ';

    const sleepContextBlock =
      Array.isArray(body.sleepLogsContext) && body.sleepLogsContext.length > 0
        ? formatSleepLogsContext(body.sleepLogsContext)
        : "";

    const systemInstruction = [
      personaHeader,
      formatRealtimeClockPromptBlock(taskClockContext),
      isSleepSummaryTask
        ? [
            "ผู้ใช้ส่งข้อมูลบันทึกการนอนประจำวัน (.json) ทั้งหมดที่เก็บสะสมไว้มาให้คุณสรุปภาพรวมและส่งงานทางแชท",
            "กฎเหล็ก — ห้ามมีข้อมูลที่ไม่เกี่ยวข้องกับการนอนเด็ดขาด:",
            "- ห้ามกล่าวถึงความเครียด (แม้แต่คำว่า 'ค่าความเครียด: ไม่พบข้อมูล' ก็ห้ามใส่), ชื่อแอป (เช่น Huawei Health), ชื่อบัญชี, น้ำตาลในเลือด, อินซูลิน หรือบทวิเคราะห์/คำแนะนำสุขภาพ",
            "- ใช้เทมเพลต Markdown ต่อไปนี้ในการตอบเสมอ:",
            "สวัสดีครับคุณ ผมจัดเตรียมสรุปภาพรวมข้อมูลการนอนมาให้แล้วครับ ...",
            "---",
            "### 📊 ภาพรวมสถิติการนอนทั้งหมด",
            "* **จำนวนวันที่บันทึก:** ... วัน",
            "* **ช่วงวันที่:** ...",
            "* **คะแนนการนอน (Sleep Score):** ค่าเฉลี่ย / ต่ำสุด / สูงสุด",
            "* **ระยะเวลานอนรวม:** ค่าเฉลี่ย / ต่ำสุด / สูงสุด",
            "* **ช่วงเวลาเข้านอน – ตื่นนอน (โดยรวม):** ...",
            "* **สัดส่วนและระยะเวลาเฉลี่ยของคุณภาพการนอน:** หลับลึก (Deep Sleep), หลับตื้น (Light Sleep), REM Sleep",
            "* **ค่าตัวชี้วัดเสริม (ภาพรวม):** ความต่อเนื่องในการหลับลึก, คะแนนการหายใจ, จำนวนครั้งที่ตื่น",
            "---",
            "### 📅 รายการสรุปรายวัน",
            "**1. วัน...ที่ ...** (คะแนนการนอน, ระยะเวลานอน, ช่วงเวลาเข้านอน–ตื่นนอน, โครงสร้างการนอน 3 ระยะ, ตัวชี้วัดอื่น ๆ: ต่อเนื่องหลับลึก | คะแนนหายใจ | ตื่น ... ครั้ง)",
          ].join("\n")
        : 'ผู้ใช้ได้มอบหมายงานนี้เพื่อให้คุณลงมือทำและเขียน "สรุปผลงาน"',
      "- ตอบเป็นภาษาไทยที่สุภาพ กระชับ ชัดเจน อ่านง่าย และนำไปใช้ต่อได้จริงทันที",
      isSleepSummaryTask
        ? "- ความยาวไม่เกิน 3,400 ตัวอักษร และยึดตามตัวเลขจริงที่บันทึกไว้เท่านั้น"
        : "- ความยาวกระชับพอดีอ่าน (ประมาณ 4–14 บรรทัด หรือไม่เกิน 1,800 ตัวอักษร)",
      sleepContextBlock,
    ]
      .filter(Boolean)
      .join("\n\n");

    const userPrompt = [
      `ชื่องาน (Task): ${rawTitle}`,
      dueDate ? `กำหนดวันที่: ${dueDate}${scheduledTime ? ` เวลา ${scheduledTime} น.` : ""}` : "",
      rawNotes ? `คำสั่งและรายละเอียดจากผู้ใช้:\n${rawNotes}` : "",
      refineInstruction && previousSummary
        ? `ผลงานเดิม:\n${previousSummary}\n\nคำสั่งปรับแก้:\n${refineInstruction}`
        : refineInstruction
          ? `คำสั่งเพิ่มเติม:\n${refineInstruction}`
          : "",
    ]
      .filter(Boolean)
      .join("\n");

    beginCharacterTask(req.userId, assistantId, summarizeTaskLabel(rawTitle, "ทำงานตาม Task"));

    try {
      let payload = null;
      let fallbackSummary = null;
      if (!allowance.allowed && hasDeterministicSleepFallback) {
        fallbackSummary = buildDeterministicSleepSummary(body.sleepLogsContext);
      } else {
        try {
          payload = await resolvedGenerateContent(
            {
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents: [{ role: "user", parts: [{ text: userPrompt }] }],
              generationConfig: { maxOutputTokens: 2048 },
              thinkingLevel: "LOW",
            },
            { env }
          );
        } catch (primaryErr) {
          if (shouldSkipFallbackRetry(primaryErr)) {
            if (hasDeterministicSleepFallback) {
              fallbackSummary = buildDeterministicSleepSummary(body.sleepLogsContext);
            } else {
              throw primaryErr;
            }
          } else {
            console.warn(
              "[cozy-desk] /assistant/execute-task primary attempt failed, retrying with fallback model:",
              primaryErr?.message || primaryErr
            );
            const currentModel = normalizeGeminiModel(env.GEMINI_MODEL || PRIMARY_MODEL);
            const fallbackModel =
              currentModel === FALLBACK_MODEL ? DEFAULT_MODEL : FALLBACK_MODEL;
            try {
              payload = await resolvedGenerateContent(
                {
                  systemInstruction: { parts: [{ text: systemInstruction }] },
                  contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                  generationConfig: { maxOutputTokens: 2048 },
                  thinkingLevel: "LOW",
                },
                { env: { ...env, GEMINI_MODEL: fallbackModel }, model: fallbackModel }
              );
            } catch (secondaryErr) {
              if (hasDeterministicSleepFallback) {
                console.warn(
                  "[cozy-desk] /assistant/execute-task using deterministic sleep summary fallback:",
                  secondaryErr?.message || secondaryErr
                );
                fallbackSummary = buildDeterministicSleepSummary(body.sleepLogsContext);
              } else {
                throw secondaryErr;
              }
            }
          }
        }
      }
      const text =
        fallbackSummary ??
        (payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "").trim();
      const summary = (text || "ดำเนินการตามรายการนี้เรียบร้อยแล้ว กรุณาตรวจสอบรายละเอียดได้เลยครับ").slice(
        0,
        isSleepSummaryTask ? 3600 : 2400
      );
      const usedTokens =
        fallbackSummary != null
          ? 0
          : payload?.usageMetadata?.totalTokenCount ??
            estimateFallbackTokens(systemInstruction.length + userPrompt.length, summary.length);
      if (usedTokens > 0) {
        recordTokenUsage(req.userId, usedTokens);
      }

      res.json({
        assistantId,
        summary,
        tokensUsed: usedTokens,
        completedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error("[cozy-desk] /assistant/execute-task failed:", err);
      const classified = classifyGeminiError(err);
      const detail = err instanceof Error ? err.message.slice(0, 220) : undefined;
      recordCharacterError(req.userId, assistantId, classified.code, classified.message);
      res.status(classified.status).json({ error: classified.message, code: classified.code, detail });
    } finally {
      endCharacterTask(req.userId, assistantId);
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

  // Track cooldowns so failing paid/quota-exhausted providers are skipped cleanly
  // instead of adding latency and error spam on every request.
  let cloudTtsCooldownUntil = 0;
  let geminiTtsCooldownUntil = 0;

  // Hybrid 4-tier TTS endpoint:
  //   1. Google Cloud TTS (Chirp 3: HD bilingual Thai + US English male + SSML pauses) when configured & Billing active
  //   2. Microsoft Edge Neural TTS (th-TH-NiwatNeural + en-US-GuyNeural + 312ms pause — free, zero Billing)
  //   3. Gemini 3.8 Flash-Lite TTS (with 429 cooldown guard)
  //   4. Frontend Web Speech API fallback (via `fallbackSuggested: true`)
  // Activity Mode notifications have a dedicated per-user rate limit (`activityTtsLimiter`).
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

    // Tier 1: Google Cloud TTS (Chirp 3: HD, 1M chars/month free tier once Billing is linked)
    const shouldTryCloudTts =
      (synthesizeCloudSpeech !== synthesizeGoogleCloudSpeech || hasGoogleCloudTtsConfig(env)) &&
      Date.now() >= cloudTtsCooldownUntil;
    if (shouldTryCloudTts) {
      try {
        const cloudResult = await synthesizeCloudSpeech({ text, env });
        return res.json({
          ok: true,
          ...cloudResult,
        });
      } catch (cloudErr) {
        const cloudStatus = cloudErr?.status || 503;
        const cloudCode = cloudErr?.code || "CLOUD_TTS_ERROR";
        const isPermissionBlock = cloudStatus === 403 || cloudCode === "PERMISSION_DENIED";
        if (isPermissionBlock) {
          // Pause Cloud TTS retries for 60 minutes while Billing/permissions are not yet active.
          cloudTtsCooldownUntil = Date.now() + 60 * 60 * 1000;
        } else if (cloudStatus === 429) {
          cloudTtsCooldownUntil = Date.now() + 15 * 60 * 1000;
        }
        console.info(
          `[cozy-desk] /tts Tier 1 (Google Cloud TTS) skipped (HTTP ${cloudStatus}${isPermissionBlock ? ", billing/API not active; cooldown 60m" : ""}) -> using fallback tier.`
        );
      }
    }

    // Tier 2: Microsoft Edge Neural TTS (Zero-Billing fallback with th-TH-NiwatNeural + en-US-GuyNeural)
    const allowEdgeTts =
      synthesizeEdgeFallbackSpeech !== synthesizeEdgeSpeech ||
      (synthesizeSpeech === synthesizeMinaSpeech && String(env?.EDGE_TTS_ENABLED || "true") !== "false");
    if (allowEdgeTts && typeof synthesizeEdgeFallbackSpeech === "function") {
      try {
        const edgeResult = await synthesizeEdgeFallbackSpeech({ text, voicePreset, env });
        return res.json({
          ok: true,
          ...edgeResult,
        });
      } catch (edgeErr) {
        const edgeStatus = edgeErr?.status || 503;
        console.info(
          `[cozy-desk] /tts Tier 2 (Edge Neural TTS) skipped (HTTP ${edgeStatus}) -> using Gemini TTS fallback.`
        );
      }
    }

    // Tier 3: Gemini 3.8 Flash-Lite TTS (skip while in 429 cooldown)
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
        // Cooldown for 15 minutes to avoid spamming 429 on Free Tier daily limit.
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

  return router;
}

const router = createCozyDeskRouter();
module.exports = router;
module.exports.createCozyDeskRouter = createCozyDeskRouter;
module.exports.sanitizeSleepRecord = sanitizeSleepRecord;
