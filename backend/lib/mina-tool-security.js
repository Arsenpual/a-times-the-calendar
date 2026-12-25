const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const SECRET_ENV_NAME_RE =
  /(?:API_KEY|SECRET|TOKEN|PASSWORD|PRIVATE_KEY|ENCRYPTION_KEY|CREDENTIALS|SERVICE_ACCOUNT)/i;

const PUBLIC_ENV_ALLOWLIST = new Set([
  "VITE_FIREBASE_API_KEY",
  "VITE_FIREBASE_VAPID_KEY",
  "FIREBASE_PROJECT_ID",
  "FRONTEND_URL",
  "GOOGLE_OAUTH_REDIRECT_URI",
  "TELEGRAM_WEBHOOK_BASE_URL",
]);

const SECRET_PATTERNS = [
  /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g,
  /\bAIza[0-9A-Za-z\-_]{20,}\b/g,
  /\bGOCSPX-[0-9A-Za-z\-_]{12,}\b/g,
  /\bya29\.[0-9A-Za-z\-_.]{20,}\b/g,
  /\b1\/\/[0-9A-Za-z\-_]{20,}\b/g,
  /\bBearer\s+[A-Za-z0-9\-._~+/=]{16,}\b/gi,
  /\beyJ[A-Za-z0-9\-_]{10,}\.eyJ[A-Za-z0-9\-_]{10,}\.[A-Za-z0-9\-_]{10,}\b/g,
  /\b\d{8,12}:[A-Za-z0-9_-]{30,}\b/g,
];

const INTERNAL_PATH_PATTERNS = [
  /[A-Za-z]:\\(?:Users|Windows|Program Files|app|srv|var|home|opt)[^\s"'`<>|)\]]+/gi,
  /(?:^|[\s(`"'])\/(?:Users|home|app|var|etc|srv|opt|usr\/src)\/[^\s"'`<>|)\]]+/g,
  /^\s*at\s+[^\r\n]+\((?:file:\/\/|\/|[A-Za-z]:\\)[^\r\n]+\)\s*$/gm,
];

function collectRuntimeSecrets(env = process.env) {
  if (!env || typeof env !== "object") return [];
  const secrets = [];
  for (const [key, rawVal] of Object.entries(env)) {
    if (PUBLIC_ENV_ALLOWLIST.has(key)) continue;
    if (!SECRET_ENV_NAME_RE.test(key)) continue;
    if (typeof rawVal !== "string") continue;
    const trimmed = rawVal.trim();
    if (trimmed.length >= 8) {
      secrets.push(trimmed);
    }
  }
  // Longest first so shorter substrings do not partially mask longer secrets
  secrets.sort((a, b) => b.length - a.length);
  return secrets;
}

/**
 * Post-processing firewall applied to every AI reply before streaming to the client.
 * Strips literal runtime env secrets, common API/OAuth/JWT/private-key patterns,
 * and internal server file paths or stack traces.
 */
function redactSensitiveOutput(text, env = process.env) {
  if (typeof text !== "string" || !text) return "";
  let out = text;

  const runtimeSecrets = collectRuntimeSecrets(env);
  for (const secret of runtimeSecrets) {
    if (out.includes(secret)) {
      out = out.split(secret).join("[REDACTED]");
    }
  }

  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, "[REDACTED]");
  }

  for (const pattern of INTERNAL_PATH_PATTERNS) {
    out = out.replace(pattern, (match) => {
      const leadingWs = match.match(/^[\s(`"']+/)?.[0] || "";
      return `${leadingWs}[REDACTED_PATH]`;
    });
  }

  return out;
}

function truncateSafeText(value, maxLen = 200) {
  if (typeof value !== "string") return "";
  const cleaned = value
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(0, maxLen - 1)).trimEnd()}…`;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || !ISO_DATE_RE.test(value.trim())) return false;
  const [y, m, d] = value.trim().split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function addDaysIso(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function diffDaysIso(startIso, endIso) {
  const [sy, sm, sd] = startIso.split("-").map(Number);
  const [ey, em, ed] = endIso.split("-").map(Number);
  const startMs = Date.UTC(sy, sm - 1, sd);
  const endMs = Date.UTC(ey, em - 1, ed);
  return Math.round((endMs - startMs) / 86_400_000);
}

function clampDateRange(rawStart, rawEnd, fallbackDate, maxDays = 31) {
  const safeFallback = isValidIsoDate(fallbackDate)
    ? fallbackDate.trim()
    : new Date().toISOString().slice(0, 10);
  const startDate = isValidIsoDate(rawStart) ? rawStart.trim() : safeFallback;
  let endDate = isValidIsoDate(rawEnd) ? rawEnd.trim() : startDate;

  if (diffDaysIso(startDate, endDate) < 0) {
    endDate = startDate;
  }
  if (diffDaysIso(startDate, endDate) > maxDays - 1) {
    endDate = addDaysIso(startDate, maxDays - 1);
  }
  return { startDate, endDate };
}

function sanitizeToolError(err, fallbackMessage = "ไม่สามารถดึงข้อมูลได้ชั่วคราว") {
  const code = String(err?.code || "").toUpperCase();
  const status = Number(err?.status);
  if (code === "CALENDAR_REAUTH_REQUIRED" || code === "TASKS_REAUTH_REQUIRED" || status === 401 || status === 403 || status === 428) {
    return {
      status: "not_connected",
      message: "ยังไม่ได้เชื่อมต่อหรือสิทธิ์เข้าถึงหมดอายุ กรุณาเชื่อมต่อบัญชี Google ใหม่อีกครั้ง",
    };
  }
  if (err?.name === "TimeoutError" || err?.name === "AbortError" || status === 504) {
    return {
      status: "timeout",
      message: "การดึงข้อมูลใช้เวลานานเกินกำหนด กรุณาลองใหม่อีกครั้ง",
    };
  }
  return {
    status: "unavailable",
    message: fallbackMessage,
  };
}

function capSerializedPayload(payload, maxBytes = 12_000) {
  const raw = JSON.stringify(payload);
  if (Buffer.byteLength(raw, "utf8") <= maxBytes) {
    return payload;
  }
  // Trim array items gracefully if response exceeds budget
  const copy = { ...payload, truncated: true };
  for (const key of ["events", "reminders", "tasks", "sleepLogs", "freeSlots", "playlists", "tracks", "likedSongs", "addedSongs", "files", "songs"]) {
    if (Array.isArray(copy[key]) && copy[key].length > 5) {
      let arr = copy[key].slice();
      while (arr.length > 5 && Buffer.byteLength(JSON.stringify({ ...copy, [key]: arr }), "utf8") > maxBytes) {
        arr = arr.slice(0, Math.max(5, Math.floor(arr.length * 0.75)));
      }
      copy[key] = arr;
    }
  }
  return copy;
}

module.exports = {
  redactSensitiveOutput,
  truncateSafeText,
  isValidIsoDate,
  addDaysIso,
  diffDaysIso,
  clampDateRange,
  sanitizeToolError,
  capSerializedPayload,
};
