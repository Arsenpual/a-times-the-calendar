const { isHostedOrProductionEnv } = require("../db/firestore-db.js");

const DEV_CORS_PATTERNS = [
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i,
  /^https:\/\/([a-z0-9-]+\.)+googleusercontent\.com$/i,
  /^https:\/\/([a-z0-9-]+\.)+webcontainer\.io$/i,
  /^https:\/\/([a-z0-9-]+\.)+run\.app$/i,
  /^https:\/\/aistudio\.google\.com$/i
];

function toOrigin(url) {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}

function parseOrigins(value) {
  return String(value || "")
    .split(",")
    .map((entry) => toOrigin(entry.trim()))
    .filter(Boolean);
}

function buildAllowedOrigins(env = process.env) {
  const isProd = isHostedOrProductionEnv(env);
  const explicit = [
    ...parseOrigins(env.APP_URL),
    ...parseOrigins(env.FRONTEND_URL),
    ...parseOrigins(env.FRONTEND_CORS_ORIGINS)
  ];
  const devDefaults = isProd ? [] : ["http://localhost:5173", "http://localhost:3000"];
  return [...new Set([...devDefaults, ...explicit])];
}

function isOriginAllowed(origin, env = process.env) {
  if (!origin) return true;
  const normalized = toOrigin(origin);
  if (!normalized || normalized !== origin) return false;
  const allowedOrigins = buildAllowedOrigins(env);
  if (allowedOrigins.includes(normalized)) return true;
  if (isHostedOrProductionEnv(env)) {
    return false;
  }
  return DEV_CORS_PATTERNS.some((pattern) => pattern.test(normalized));
}

function createCorsOptions(env = process.env) {
  return {
    origin(origin, callback) {
      return callback(null, isOriginAllowed(origin, env));
    },
    credentials: false
  };
}

function isLoopbackAddress(rawIp) {
  const ip = String(rawIp || "").trim().toLowerCase();
  return ip === "127.0.0.1" || ip === "::1" || ip === "::ffff:127.0.0.1";
}

function isLocalhostHost(rawHost) {
  const host = String(rawHost || "")
    .trim()
    .toLowerCase()
    .replace(/^\[([^\]]+)\](:\d+)?$/, "$1")
    .split(":")[0];
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function isLocalhostRequest(req, env = process.env) {
  if (isHostedOrProductionEnv(env) || env.FIREBASE_CONFIG) return false;
  const rawHost = req.headers?.["x-forwarded-host"] || req.hostname || req.headers?.host || "";
  if (!isLocalhostHost(rawHost)) return false;
  const forwardedFor = req.headers?.["x-forwarded-for"];
  if (forwardedFor) {
    const ips = String(forwardedFor).split(",").map((s) => s.trim()).filter(Boolean);
    if (ips.length === 0 || !ips.every(isLoopbackAddress)) return false;
  }
  const remoteIp = req.socket?.remoteAddress || req.ip || "";
  return isLoopbackAddress(remoteIp);
}

/**
 * Helmet-equivalent HTTP security headers middleware without external runtime risk.
 * Uses COOP `same-origin-allow-popups` so Firebase Auth signInWithPopup continues to work.
 */
function createSecurityHeadersMiddleware(env = process.env) {
  return function securityHeaders(req, res, next) {
    res.removeHeader("X-Powered-By");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
    res.setHeader("X-Permitted-Cross-Domain-Policies", "none");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(self), payment=()");
    const forwardedProto = String(req.headers?.["x-forwarded-proto"] || "").split(",")[0].trim().toLowerCase();
    if (req.secure || forwardedProto === "https" || isHostedOrProductionEnv(env)) {
      res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
    }
    next();
  };
}

/**
 * Identifies genuine Firestore gRPC RESOURCE_EXHAUSTED errors while ignoring
 * unrelated upstream HTTP errors (Google Calendar, Gemini, Weather, Telegram)
 * that may happen to contain the phrase "Quota exceeded".
 */
function isFirestoreQuotaError(err) {
  if (!err || typeof err !== "object") return false;
  if (Number.isInteger(err.status) && err.status >= 400 && err.status < 600) return false;
  if (err.service && err.service !== "firestore") return false;

  const isGrpcCode8 = err.code === 8 || err.code === "8";
  const isResourceExhaustedCode = err.code === "RESOURCE_EXHAUSTED";
  if (!isGrpcCode8 && !isResourceExhaustedCode) return false;

  const diagnosticText = `${err.details || ""}\n${err.message || ""}\n${err.stack || ""}`;
  if (/Google Calendar API|generativelanguage|Gemini|Google Weather|Google Geocoding|Telegram/i.test(diagnosticText)) {
    return false;
  }

  if (isGrpcCode8) return true;
  return Boolean(
    err.metadata ||
    typeof err.details === "string" ||
    /@google-cloud\/firestore|firestore\.googleapis\.com|firestore/i.test(diagnosticText)
  );
}

/**
 * Only returns a webhook base URL when explicitly configured via env vars.
 * Never falls back to a hardcoded production URL so local dev startups cannot
 * overwrite the production Telegram webhook.
 */
function resolveTelegramWebhookBaseUrl(env = process.env) {
  const configured = String(env.TELEGRAM_WEBHOOK_BASE_URL || env.RENDER_EXTERNAL_URL || "").trim();
  return configured || null;
}

function createCentralErrorHandler({
  onFirestoreQuotaExhausted,
  logger = console
} = {}) {
  return function centralErrorHandler(err, req, res, _next) {
    if (err?.code === "CALENDAR_REAUTH_REQUIRED") {
      return res.status(428).json({ code: err.code, error: err.message });
    }
    if (isFirestoreQuotaError(err)) {
      if (typeof onFirestoreQuotaExhausted === "function") {
        return onFirestoreQuotaExhausted(err, req, res);
      }
      return res.status(503).json({
        code: "FIRESTORE_QUOTA_EXHAUSTED",
        error: "บริการข้อมูลถูกจำกัดชั่วคราว ระบบจะลองเชื่อมต่อใหม่หลังพักคำขอ"
      });
    }
    logger.error("[times-the-calendar backend] unhandled error:", err);
    const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) {
      return res.status(status).json({ error: "เกิดข้อผิดพลาดภายในเซิร์ฟเวอร์ กรุณาลองใหม่ภายหลัง" });
    }
    return res.status(status).json({ error: err?.message || "คำขอไม่ถูกต้อง" });
  };
}

function resolveListenPort(env = process.env) {
  const appPort = Number(env.APP_PORT);
  if (Number.isInteger(appPort) && appPort > 0) {
    return appPort;
  }
  const hasNginxPortCollision =
    Boolean(env.NGINX_PORT) &&
    String(env.PORT || "").trim() === String(env.NGINX_PORT).trim();
  const envPort = Number(env.PORT);
  if (Number.isInteger(envPort) && envPort > 0 && !hasNginxPortCollision) {
    return envPort;
  }
  const defaultPort = Number(env.DEFAULT_APP_PORT);
  if (Number.isInteger(defaultPort) && defaultPort > 0) {
    return defaultPort;
  }
  return 3000;
}

module.exports = {
  toOrigin,
  parseOrigins,
  buildAllowedOrigins,
  isOriginAllowed,
  createCorsOptions,
  isLocalhostRequest,
  createSecurityHeadersMiddleware,
  isFirestoreQuotaError,
  resolveTelegramWebhookBaseUrl,
  resolveListenPort,
  createCentralErrorHandler
};
