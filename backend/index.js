const fs = require("fs");
const path = require("path");
require("./shared/config/load-env.js");
const express = require("express");
const cors = require("cors");
const rateLimit = require("express-rate-limit");

const { requireAuth } = require("./shared/middleware/require-auth.js");
const categoriesRouter = require("./features/reminder/categories.routes.js");
const activityCategoriesRouter = require("./features/activity/activity-categories.routes.js");
const summaryRouter = require("./features/activity/summary.routes.js");
const remindersRouter = require("./features/reminder/reminders.routes.js");
const reminderGroupsRouter = require("./features/reminder/reminder-groups.routes.js");
const activityArchiveRouter = require("./features/activity/activity-archive.routes.js");
const linkVaultRouter = require("./features/activity/link-vault.routes.js");
const fcmTokensRouter = require("./features/push/fcm-tokens.routes.js");
const activityNotificationsRouter = require("./features/activity/activity-notifications.routes.js");
const activitySharesRouter = require("./features/activity/activity-shares.routes.js");
const calendarAuthRouter = require("./features/calendar/calendar-auth.routes.js");
const calendarRouter = require("./features/calendar/calendar.routes.js");
const telegramRouter = require("./features/telegram/telegram.routes.js");
const { telegramFetch } = require("./shared/http/telegram-fetch.js");
const announcementRouter = require("./features/announcements/announcement.routes.js");
const cozyDeskRouter = require("./features/cozy-desk/cozy-desk.routes.js");
const { firestoreQuotaExhaustedPayload } = require("./shared/db/firestore-quota.js");
const { startStartupTask } = require("./shared/config/startup-task.js");
const {
  auth,
  isFirebaseAdminConfigured,
  isHostedOrProductionEnv,
  assertProductionFirebaseConfigured
} = require("./shared/db/firestore-db.js");
const {
  createCorsOptions,
  isLocalhostRequest,
  createSecurityHeadersMiddleware,
  resolveTelegramWebhookBaseUrl,
  resolveListenPort,
  createCentralErrorHandler
} = require("./shared/security/server-security.js");

const app = express();
app.disable("x-powered-by");
const PORT = resolveListenPort(process.env);
// Render วาง Express ไว้หลัง reverse proxy และส่ง X-Forwarded-For มาให้.
// ระบุจำนวน proxy ที่เชื่อถือได้ก่อนสร้าง rate limiter เพื่อไม่ให้
// express-rate-limit ปฏิเสธ request ปกติจาก public site.
app.set("trust proxy", 1);

app.use(createSecurityHeadersMiddleware(process.env));
app.use(cors(createCorsOptions(process.env)));
const isCozyDeskBackendEnabled =
  !isHostedOrProductionEnv(process.env) || process.env.ENABLE_COZY_DESK === "1";
const defaultJsonParser = express.json({ limit: "256kb" });
const sleepUploadJsonParser = express.json({ limit: "6mb" });
app.use((req, res, next) => {
  if (isCozyDeskBackendEnabled && req.method === "POST" && req.path === "/api/cozy-desk/sleep/extract") {
    return sleepUploadJsonParser(req, res, next);
  }
  return defaultJsonParser(req, res, next);
});

// จำกัดจำนวน request ต่อ IP ต่อ 15 นาที — เดิมไม่มี rate limiting เลยสัก
// จุดเดียว (ระบุไว้เป็นงานค้างใน overview.md) ทำให้ user ที่ login ถูกต้อง
// แล้ว (ผ่าน requireAuth) ยิง POST /api/categories, PUT /api/reminders/:id
// ฯลฯ ซ้ำไม่จำกัดจำนวนได้ — ไม่ใช่ช่องทางข้อมูล user อื่นรั่ว (Firestore
// rules + userId scoping ป้องกันอยู่แล้ว) แต่เป็นช่องทาง self-DoS/เพิ่ม
// ค่าใช้จ่าย Firestore โดยไม่ตั้งใจหรือเจตนาร้ายก็ได้ ตั้งไว้กว้างพอสำหรับ
// การใช้งานปกติ (ไม่บล็อกคนใช้จริง) แต่กันการยิงรัวๆ ผิดปกติ — ยังไม่ใช่
// rate limit แบบ per-user (ต้องรู้ userId ก่อนซึ่งมาจาก requireAuth ที่ทำงาน
// หลัง middleware นี้) แค่เป็นเกราะชั้นแรกระดับ IP ก่อน route ใดๆ ทั้งหมด
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600, // ~40 req/นาที ต่อ IP — เกินพอสำหรับการใช้งานปกติของแอปนี้
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "เรียก API ถี่เกินไป กรุณาลองใหม่อีกครั้งภายหลัง" }
});
app.use("/api", apiLimiter);

app.get("/api/health", (req, res) => {
  res.json({ ok: true });
});

// Once Firestore reports a depleted daily quota, sending every open browser
// tab back into Firestore cannot succeed and only floods Render logs. Keep a
// short in-memory circuit open, serve the same structured 503 directly, then
// probe Firestore again at most once every five minutes. The frontend still
// retries after the short cooldown; resource exhaustion need not be daily.
const FIRESTORE_QUOTA_PROBE_INTERVAL_MS = 5 * 60 * 1000;
let firestoreQuotaCircuit = null;

function sendFirestoreQuotaUnavailable(res, quota) {
  const retryAfterSeconds = Math.max(1, Math.ceil(((firestoreQuotaCircuit?.probeAfter || Date.now() + FIRESTORE_QUOTA_PROBE_INTERVAL_MS) - Date.now()) / 1000));
  res.set("Retry-After", String(retryAfterSeconds));
  return res.status(503).json({
    code: "FIRESTORE_QUOTA_EXHAUSTED",
    error: "บริการข้อมูลถูกจำกัดชั่วคราว ระบบจะลองเชื่อมต่อใหม่หลังพักคำขอ",
    retryAfterSeconds,
    quota
  });
}

app.use((req, res, next) => {
  if (!firestoreQuotaCircuit) return next();
  if (Date.now() >= firestoreQuotaCircuit.probeAfter) {
    firestoreQuotaCircuit = null;
    return next();
  }
  return sendFirestoreQuotaUnavailable(res, firestoreQuotaCircuit.quota);
});

// Phase 2: ทุก route ที่แตะข้อมูล user (categories/activities/summary) ต้อง
// ผ่าน requireAuth ก่อนเสมอ — isLocalhostRequest นำเข้าจาก lib/server-security.js
// และปฏิเสธการข้าม rate limit เสมอเมื่อรันบน production/hosted หรือมี proxy header ภายนอก
const mutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId || req.ip || "anonymous",
  validate: false,
  skip: (req) => isLocalhostRequest(req) || req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS",
  handler: (req, res, _next, options) => {
    const resetAt = req.rateLimit?.resetTime?.getTime?.() || Date.now() + options.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
    res.set("Retry-After", String(retryAfterSeconds));
    res.status(options.statusCode).json({
      code: "RATE_LIMIT_EXCEEDED",
      error: "ส่งคำขอแก้ไขข้อมูลถี่เกินไป กรุณารอสักครู่แล้วลองใหม่",
      retryAfterSeconds,
      retryAfterAt: new Date(resetAt).toISOString()
    });
  }
});

const telegramActionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 45,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => req.userId || req.ip || "anonymous",
  validate: false,
  skip: (req) => isLocalhostRequest(req) || req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS" || req.path === "/messages/read",
  handler: (req, res, _next, options) => {
    const resetAt = req.rateLimit?.resetTime?.getTime?.() || Date.now() + options.windowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - Date.now()) / 1000));
    res.set("Retry-After", String(retryAfterSeconds));
    res.status(options.statusCode).json({
      code: "RATE_LIMIT_EXCEEDED",
      error: "ส่งคำสั่ง Telegram ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่",
      retryAfterSeconds,
      retryAfterAt: new Date(resetAt).toISOString()
    });
  }
});

const telegramWebhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isLocalhostRequest(req),
  message: { error: "Telegram webhook rate limit exceeded" }
});

const sharedActivityPublicLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isLocalhostRequest(req),
  message: { error: "เปิดดูลิงก์แชร์กิจกรรมถี่เกินไป กรุณารอสักครู่แล้วลองใหม่" }
});

const guestShareMutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isLocalhostRequest(req),
  message: { error: "สร้างหรือยกเลิกลิงก์แชร์ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่" }
});

// ลิงก์แชร์กิจกรรมแบบสาธารณะ (เพื่อนไม่ต้องล็อกอิน — เปิดอ่านเฉพาะฟิลด์สาธารณะที่เจ้าของเลือกแชร์ + รองรับ Guest สร้าง/ยกเลิกลิงก์แชร์)
app.use(
  "/api/shared-activities",
  sharedActivityPublicLimiter,
  activitySharesRouter.createPublicSharedActivityRouter({ mutationMiddleware: guestShareMutationLimiter })
);
// หน้าแชร์พร้อม Dynamic Open Graph tags สำหรับ Facebook/LINE/Discord crawler (คนจริง redirect เข้าหน้าเว็บทันที)
app.use("/share", sharedActivityPublicLimiter, activitySharesRouter.createSharePreviewPageRouter());

app.use("/api/categories", requireAuth, mutationLimiter, categoriesRouter);
app.use("/api/activities", requireAuth, mutationLimiter, activityCategoriesRouter);
// POST /api/summary/week และ /api/summary/day เป็น endpoint อ่านอย่างเดียว (ใช้ POST เพื่อส่ง list กิจกรรม)
// จึงไม่ควรหักโควต้าร่วมกับ mutationLimiter ของการแก้ไขข้อมูลจริง (ยังคงอยู่ใต้ apiLimiter + requireAuth)
app.use("/api/summary", requireAuth, summaryRouter);
app.use("/api/reminders", requireAuth, mutationLimiter, remindersRouter);
// migration plan v2 เฟส 3 — Groups/Projects ของ reminder mode แยก route
// ต่างหากจาก /api/reminders เอง (แม้จะเก็บ groupId เป็น field บน reminder
// document ก็ตาม) เพราะ CRUD ของ "กลุ่ม" (สร้าง/แก้ไข/ลบกลุ่ม) เป็นคนละ
// resource กับ CRUD ของ reminder เอง — ตรงกับที่ categories.js แยกจาก
// activity-categories.js ฝั่งปฏิทินเช่นกัน
app.use("/api/reminder-groups", requireAuth, mutationLimiter, reminderGroupsRouter);
app.use("/api/activity-archive", requireAuth, mutationLimiter, activityArchiveRouter);
app.use("/api/link-vault", requireAuth, mutationLimiter, linkVaultRouter);
app.use("/api/activity-notifications", requireAuth, mutationLimiter, activityNotificationsRouter);
app.use("/api/activity-shares", requireAuth, mutationLimiter, activitySharesRouter);
app.use("/api/fcm-tokens", requireAuth, mutationLimiter, fcmTokensRouter);
app.use("/api/calendar-auth", requireAuth, mutationLimiter, calendarAuthRouter);
app.use("/api/calendar", requireAuth, mutationLimiter, calendarRouter);
app.use("/api/announcement", requireAuth, announcementRouter);
if (isCozyDeskBackendEnabled) {
  app.use("/api/cozy-desk", requireAuth, cozyDeskRouter);
}
// Weather forecasting (/weather) and news (/news) are Telegram-only features.
// Telegram ไม่มี Firebase token; ยืนยันด้วย secret header ที่ setWebhook
// กำหนดไว้แทน จึงต้องประกาศก่อน 404 handler.
app.post("/api/telegram/webhook", telegramWebhookLimiter, telegramRouter.webhook);
app.use("/api/telegram", requireAuth, telegramActionLimiter, telegramRouter);
const oauthCallbackLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => isLocalhostRequest(req),
  message: { error: "เรียก OAuth callback ถี่เกินไป กรุณาลองใหม่ภายหลัง" }
});

// OAuth callback มาจาก Google จึงไม่มี Firebase Authorization header;
// state ที่ลงลายเซ็นและ single-use nonce ผูก callback กลับเข้ากับ uid อย่างปลอดภัยแทน.
app.get("/oauth/google/calendar/callback", oauthCallbackLimiter, calendarAuthRouter.callback);
app.post("/oauth/google/login/start", oauthCallbackLimiter, calendarAuthRouter.startUnifiedLogin);
app.post("/oauth/google/login/exchange", oauthCallbackLimiter, calendarAuthRouter.exchangeLoginTicket);

app.use("/api", (req, res) => {
  res.status(404).json({ error: "ไม่พบ endpoint นี้" });
});

const frontendDistDir = path.resolve(__dirname, "../frontend/dist");
const frontendIndexHtml = path.join(frontendDistDir, "index.html");
if (fs.existsSync(frontendIndexHtml)) {
  app.use(express.static(frontendDistDir, {
    setHeaders(res, filePath) {
      if (filePath === frontendIndexHtml) {
        res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
      }
    }
  }));
  app.get("*", (req, res, next) => {
    if (
      req.path.startsWith("/api/") ||
      req.path.startsWith("/oauth/") ||
      req.path.startsWith("/assets/") ||
      /\.(?:js|mjs|cjs|css|map|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json)$/i.test(req.path)
    ) {
      res.setHeader("Cache-Control", "no-store");
      return next();
    }
    res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
    return res.sendFile(frontendIndexHtml);
  });
}

app.use((req, res) => {
  res.status(404).json({ error: "ไม่พบ endpoint นี้" });
});

// error handler กลาง — แยก Firestore gRPC RESOURCE_EXHAUSTED ออกจาก upstream error อื่น
// และไม่สะท้อน err.message ดิบสำหรับ 5xx กลับไปยัง client
app.use(
  createCentralErrorHandler({
    onFirestoreQuotaExhausted(_err, _req, res) {
      const quota = firestoreQuotaExhaustedPayload();
      if (!firestoreQuotaCircuit) {
        console.warn(`[times-the-calendar backend] Firestore quota exhausted; pause Firestore requests until probe at ${new Date(Date.now() + FIRESTORE_QUOTA_PROBE_INTERVAL_MS).toISOString()}`);
      }
      firestoreQuotaCircuit = {
        quota,
        probeAfter: Date.now() + FIRESTORE_QUOTA_PROBE_INTERVAL_MS
      };
      return sendFirestoreQuotaUnavailable(res, quota);
    }
  })
);

// Phase 2: ตัด ensureDefaultCategories() ตอน startup ออก — ของเดิม (Phase
// 0-1) seed หมวดเริ่มต้นให้ collection กลางระดับ root ครั้งเดียวตอน server
// เริ่มทำงาน แต่ตอนนี้แต่ละ user มี categories subcollection เป็นของตัวเอง
// ใต้ users/{userId}/... จึงไม่มี "collection กลาง" ให้ seed ล่วงหน้าได้อีก
// ต่อไป — seed เกิดขึ้นต่อ user แบบ lazy เมื่อเรียก GET /api/categories
// เท่านั้น เพื่อไม่เพิ่ม Firestore read ให้ทุก authenticated endpoint
const hasFrontendBundle = fs.existsSync(frontendIndexHtml);
if (!isFirebaseAdminConfigured) {
  if (hasFrontendBundle && auth?.isFailClosed) {
    console.warn(
      "[times-the-calendar backend] Firebase Admin credentials are not configured — serving static frontend with fail-closed API authentication."
    );
  } else {
    assertProductionFirebaseConfigured();
  }
}

app.listen(PORT, "0.0.0.0", () => {
  console.log(`times-the-calendar backend รันที่ http://0.0.0.0:${PORT}`);
  if (isFirebaseAdminConfigured && process.env.TELEGRAM_BOT_TOKEN) {
    const webhookBaseUrl = resolveTelegramWebhookBaseUrl(process.env);
    if (!webhookBaseUrl) {
      console.log("[telegram] ข้ามการตั้ง webhook (ไม่ได้ตั้งค่า TELEGRAM_WEBHOOK_BASE_URL หรือ RENDER_EXTERNAL_URL)");
    } else {
      startStartupTask("ตั้ง webhook", async () => {
        if (!await telegramRouter.registerWebhook(webhookBaseUrl)) return;
        // These tasks own their retries; cleanup cannot restart webhook setup.
        startStartupTask("ตั้ง Bot Command Menu", async () => {
          await telegramRouter.registerBotCommands();
          console.log("[telegram] ตั้ง Bot Command Menu สำเร็จ");
        });
        startStartupTask("ล้างเมนู Telegram เก่า", () => telegramRouter.cleanupLegacyBotCommands());
      });
    }
    telegramRouter.startPriorityNewsWatcher();
  }
  // The former standalone AI bot is retired. If its token remains configured
  // during migration, stop Telegram from delivering updates to the removed
  // endpoint. This does not delete its chat history or pending updates.
  if (isFirebaseAdminConfigured && process.env.TELEGRAM_AI_BOT_TOKEN) {
    telegramFetch(`https://api.telegram.org/bot${process.env.TELEGRAM_AI_BOT_TOKEN}/deleteWebhook`, { method: "POST" })
      .then(async (response) => {
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.ok) throw new Error(result.description || String(response.status));
        console.log("[telegram-ai] ปิด webhook ของบอต AI แยกแล้ว");
      })
      .catch((error) => console.error("[telegram-ai] ปิด webhook ของบอต AI แยกไม่สำเร็จ:", error.message));
  }
});
