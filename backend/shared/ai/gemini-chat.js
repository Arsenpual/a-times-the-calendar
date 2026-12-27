const { db, telegramAuthDoc } = require("../db/firestore-db.js");
const { notifyGlobalQuotaThreshold } = require("../db/quota-alerts.js");

function dispatchQuotaAlert(payload) {
  if (typeof notifyGlobalQuotaThreshold !== "function" || !payload) return;
  Promise.resolve(notifyGlobalQuotaThreshold(payload)).catch(() => {});
}

function positiveIntEnv(rawValue, fallback) {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.floor(parsed);
}

const WINDOW_MS = 15 * 60 * 1000;
const USER_WINDOW_LIMIT = positiveIntEnv(process.env.GEMINI_CHAT_WINDOW_LIMIT, 20);
const USER_DAILY_LIMIT = positiveIntEnv(process.env.GEMINI_CHAT_DAILY_LIMIT, 100);
const GLOBAL_DAILY_LIMIT = positiveIntEnv(process.env.GEMINI_CHAT_GLOBAL_DAILY_LIMIT, 1000);
const DEVELOPER_WINDOW_LIMIT = positiveIntEnv(process.env.GEMINI_CHAT_DEVELOPER_WINDOW_LIMIT, 120);
const DEVELOPER_DAILY_LIMIT = positiveIntEnv(process.env.GEMINI_CHAT_DEVELOPER_DAILY_LIMIT, 1000);
// AI-assisted final drafts are paid by the application, never by a person's
// daily chat allowance. Keep a separate hard cap to protect the owner.
const DRAFT_GLOBAL_DAILY_LIMIT = positiveIntEnv(process.env.GEMINI_DRAFT_GLOBAL_DAILY_LIMIT, 300);
const WEATHER_USER_DAILY_LIMIT = positiveIntEnv(process.env.GOOGLE_WEATHER_USER_DAILY_LIMIT, 40);
const WEATHER_GLOBAL_DAILY_LIMIT = positiveIntEnv(process.env.GOOGLE_WEATHER_GLOBAL_DAILY_LIMIT, 150);

function bangkokDayKey(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function nextBangkokMidnight(now = new Date()) {
  const day = bangkokDayKey(now);
  return new Date(`${day}T00:00:00+07:00`).getTime() + 24 * 60 * 60 * 1000;
}

function waitDetails(status, now = Date.now()) {
  const windowResetAt = (Math.floor(now / WINDOW_MS) + 1) * WINDOW_MS;
  const resetAt = status === "window-limited" ? windowResetAt : nextBangkokMidnight(new Date(now));
  return { status, resetAt, retryAfterSeconds: Math.max(1, Math.ceil((resetAt - now) / 1000)) };
}

function isAllowedUser(userId, env = process.env) {
  // Developer-only on every host. Legacy pilot/local bypass flags no longer
  // grant access to ordinary accounts.
  return isDeveloperUser(userId, env);
}

function isDeveloperUser(userId, env = process.env) {
  const developers = String(env?.GEMINI_CHAT_DEVELOPER_UIDS || "").split(",").map((value) => value.trim()).filter(Boolean);
  return developers.includes(userId);
}
function userLimits(userId, env = process.env) {
  return isDeveloperUser(userId, env)
    ? { window: DEVELOPER_WINDOW_LIMIT, day: DEVELOPER_DAILY_LIMIT }
    : { window: USER_WINDOW_LIMIT, day: USER_DAILY_LIMIT };
}

function enabledGlobally(env = process.env) {
  return String(env?.GEMINI_CHAT_ENABLED ?? "true").trim().toLowerCase() !== "false";
}

function isWeatherEnabled(env = process.env) {
  return String(env?.GOOGLE_WEATHER_ENABLED ?? "true").trim().toLowerCase() !== "false";
}

async function getGeminiChatStatus(userId) {
  if (!isAllowedUser(userId)) return {
    enabled: false, allowed: false, isDeveloper: false,
    globallyEnabled: enabledGlobally(), accessMode: "developer-only"
  };
  const authRef = telegramAuthDoc(userId);
  const now = Date.now();
  const dayKey = bangkokDayKey();
  const windowKey = String(Math.floor(now / WINDOW_MS));
  const limits = userLimits(userId);
  const [day, window, global] = await Promise.all([
    authRef.collection("gemini-usage-days").doc(dayKey).get(),
    authRef.collection("gemini-usage-windows").doc(windowKey).get(),
    db.collection("app-usage").doc(`gemini-chat-${dayKey}`).get()
  ]);
  const enabled = enabledGlobally() && isAllowedUser(userId);
  return {
    enabled, allowed: isAllowedUser(userId), isDeveloper: isDeveloperUser(userId), globallyEnabled: enabledGlobally(), accessMode: "developer-only",
    userWindow: { used: Number(window.data()?.count || 0), limit: limits.window, resetAt: (Math.floor(now / WINDOW_MS) + 1) * WINDOW_MS },
    userDay: { used: Number(day.data()?.count || 0), limit: limits.day, resetAt: nextBangkokMidnight(new Date(now)) },
    globalDay: { used: Number(global.data()?.count || 0), limit: GLOBAL_DAILY_LIMIT }
  };
}

async function claimGeminiChatUsage(userId) {
  if (!enabledGlobally()) return { status: "globally-disabled" };
  if (!isAllowedUser(userId)) return { status: "not-allowed" };
  const now = Date.now();
  const dayKey = bangkokDayKey();
  const windowKey = String(Math.floor(now / WINDOW_MS));
  const limits = userLimits(userId);
  const authRef = telegramAuthDoc(userId);
  const dayRef = authRef.collection("gemini-usage-days").doc(dayKey);
  const windowRef = authRef.collection("gemini-usage-windows").doc(windowKey);
  const globalRef = db.collection("app-usage").doc(`gemini-chat-${dayKey}`);
  let alertPayload = null;
  const result = await db.runTransaction(async (transaction) => {
    const [day, window, global] = await Promise.all([transaction.get(dayRef), transaction.get(windowRef), transaction.get(globalRef)]);
    if (!enabledGlobally()) return { status: "globally-disabled" };
    if (!isAllowedUser(userId)) return { status: "not-allowed" };
    const dayCount = Number(day.data()?.count || 0);
    const windowCount = Number(window.data()?.count || 0);
    const globalCount = Number(global.data()?.count || 0);
    if (windowCount >= limits.window) return waitDetails("window-limited", now);
    if (dayCount >= limits.day) return waitDetails("day-limited", now);
    if (globalCount >= GLOBAL_DAILY_LIMIT) {
      alertPayload = { service: "gemini-chat", used: globalCount, limit: GLOBAL_DAILY_LIMIT, dayKey };
      return waitDetails("global-limited", now);
    }
    const nextGlobalCount = globalCount + 1;
    transaction.set(windowRef, { count: windowCount + 1, windowKey, updatedAt: now, expiresAt: now + WINDOW_MS * 2 }, { merge: true });
    transaction.set(dayRef, { count: dayCount + 1, dayKey, updatedAt: now }, { merge: true });
    transaction.set(globalRef, { count: nextGlobalCount, dayKey, updatedAt: now }, { merge: true });
    alertPayload = { service: "gemini-chat", used: nextGlobalCount, limit: GLOBAL_DAILY_LIMIT, dayKey };
    return { status: "claimed", refs: { windowRef, dayRef, globalRef }, dayKey };
  });
  dispatchQuotaAlert(alertPayload);
  return result;
}

async function releaseGeminiChatUsage(claim) {
  if (claim?.status !== "claimed") return;
  await db.runTransaction(async (transaction) => {
    const [window, day, global] = await Promise.all([transaction.get(claim.refs.windowRef), transaction.get(claim.refs.dayRef), transaction.get(claim.refs.globalRef)]);
    transaction.set(claim.refs.windowRef, { count: Math.max(0, Number(window.data()?.count || 0) - 1), updatedAt: Date.now() }, { merge: true });
    transaction.set(claim.refs.dayRef, { count: Math.max(0, Number(day.data()?.count || 0) - 1), updatedAt: Date.now() }, { merge: true });
    transaction.set(claim.refs.globalRef, { count: Math.max(0, Number(global.data()?.count || 0) - 1), updatedAt: Date.now() }, { merge: true });
  });
}

async function claimGeminiDraftUsage(userId) {
  if (!enabledGlobally()) return { status: "globally-disabled" };
  if (!isAllowedUser(userId)) return { status: "not-allowed" };
  const now = Date.now();
  const dayKey = bangkokDayKey();
  const globalRef = db.collection("app-usage").doc(`gemini-draft-${dayKey}`);
  let alertPayload = null;
  const result = await db.runTransaction(async (transaction) => {
    const global = await transaction.get(globalRef);
    if (!enabledGlobally()) return { status: "globally-disabled" };
    if (!isAllowedUser(userId)) return { status: "not-allowed" };
    const count = Number(global.data()?.count || 0);
    if (count >= DRAFT_GLOBAL_DAILY_LIMIT) {
      alertPayload = { service: "gemini-draft", used: count, limit: DRAFT_GLOBAL_DAILY_LIMIT, dayKey };
      return { status: "global-limited" };
    }
    const nextCount = count + 1;
    transaction.set(globalRef, { count: nextCount, dayKey, updatedAt: now }, { merge: true });
    alertPayload = { service: "gemini-draft", used: nextCount, limit: DRAFT_GLOBAL_DAILY_LIMIT, dayKey };
    return { status: "claimed", refs: { globalRef } };
  });
  dispatchQuotaAlert(alertPayload);
  return result;
}

async function releaseGeminiDraftUsage(claim) {
  if (claim?.status !== "claimed") return;
  await db.runTransaction(async (transaction) => {
    const global = await transaction.get(claim.refs.globalRef);
    transaction.set(claim.refs.globalRef, { count: Math.max(0, Number(global.data()?.count || 0) - 1), updatedAt: Date.now() }, { merge: true });
  });
}

async function claimWeatherUsage(userId, env = process.env) {
  if (!isWeatherEnabled(env)) return { status: "globally-disabled" };
  if (!isDeveloperUser(userId, env)) return { status: "not-allowed" };
  const now = Date.now();
  const dayKey = bangkokDayKey();
  const authRef = telegramAuthDoc(userId);
  const dayRef = authRef.collection("weather-usage-days").doc(dayKey);
  const globalRef = db.collection("app-usage").doc(`google-weather-${dayKey}`);
  const userDailyLimit = positiveIntEnv(env?.GOOGLE_WEATHER_USER_DAILY_LIMIT, WEATHER_USER_DAILY_LIMIT);
  const globalDailyLimit = positiveIntEnv(env?.GOOGLE_WEATHER_GLOBAL_DAILY_LIMIT, WEATHER_GLOBAL_DAILY_LIMIT);
  let alertPayload = null;
  const result = await db.runTransaction(async (transaction) => {
    const [day, global] = await Promise.all([transaction.get(dayRef), transaction.get(globalRef)]);
    if (!isWeatherEnabled(env)) return { status: "globally-disabled" };
    if (!isDeveloperUser(userId, env)) return { status: "not-allowed" };
    const dayCount = Number(day.data()?.count || 0);
    const globalCount = Number(global.data()?.count || 0);
    if (dayCount >= userDailyLimit) return waitDetails("day-limited", now);
    if (globalCount >= globalDailyLimit) {
      alertPayload = { service: "google-weather", used: globalCount, limit: globalDailyLimit, dayKey, env };
      return waitDetails("global-limited", now);
    }
    const nextGlobalCount = globalCount + 1;
    transaction.set(dayRef, { count: dayCount + 1, dayKey, updatedAt: now }, { merge: true });
    transaction.set(globalRef, { count: nextGlobalCount, dayKey, updatedAt: now }, { merge: true });
    alertPayload = { service: "google-weather", used: nextGlobalCount, limit: globalDailyLimit, dayKey, env };
    return { status: "claimed", refs: { dayRef, globalRef }, dayKey };
  });
  dispatchQuotaAlert(alertPayload);
  return result;
}

async function releaseWeatherUsage(claim) {
  if (claim?.status !== "claimed") return;
  await db.runTransaction(async (transaction) => {
    const [day, global] = await Promise.all([transaction.get(claim.refs.dayRef), transaction.get(claim.refs.globalRef)]);
    transaction.set(claim.refs.dayRef, { count: Math.max(0, Number(day.data()?.count || 0) - 1), updatedAt: Date.now() }, { merge: true });
    transaction.set(claim.refs.globalRef, { count: Math.max(0, Number(global.data()?.count || 0) - 1), updatedAt: Date.now() }, { merge: true });
  });
}

module.exports = {
  positiveIntEnv,
  enabledGlobally,
  isWeatherEnabled,
  getGeminiChatStatus,
  claimGeminiChatUsage,
  releaseGeminiChatUsage,
  claimGeminiDraftUsage,
  releaseGeminiDraftUsage,
  claimWeatherUsage,
  releaseWeatherUsage,
  isDeveloperUser,
  userLimits
};
