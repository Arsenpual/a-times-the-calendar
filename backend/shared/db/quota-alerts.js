const { db: defaultDb } = require("./firestore-db.js");
const { telegramFetch: defaultTelegramFetch } = require("../http/telegram-fetch.js");

const BOT_API = "https://api.telegram.org";
const MAX_SENT_CACHE_SIZE = 500;
const SERVICE_LABELS = Object.freeze({
  "gemini-chat": "Gemini AI (Global Daily)",
  "gemini-draft": "Gemini Activity Draft (Global Daily)",
  "google-weather": "Google Weather API (Global Daily)"
});

function resolveQuotaAlertThreshold(used, limit) {
  if (!Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0 || used <= 0) {
    return null;
  }
  if (used >= limit) return 100;
  if ((used / limit) * 100 >= 80) return 80;
  return null;
}

function formatQuotaAlertMessage({ service, level, used, limit, dayKey }) {
  const label = Object.hasOwn(SERVICE_LABELS, service) ? SERVICE_LABELS[service] : String(service);
  const percent = Math.min(100, Math.round((used / limit) * 100));
  if (level >= 100) {
    return (
      `🚨 แจ้งเตือนโควต้ารายวันเต็ม 100%\n` +
      `บริการ: ${label}\n` +
      `ใช้งานครบ: ${used}/${limit} (${percent}%) ประจำวันที่ ${dayKey}\n` +
      `ระบบปฏิเสธคำขอถัดไปอัตโนมัติจนกว่าจะรีเซ็ตเที่ยงคืนเวลาไทย`
    );
  }
  return (
    `⚠️ แจ้งเตือนโควต้ารายวันแตะ ${level}%\n` +
    `บริการ: ${label}\n` +
    `ใช้งานแล้ว: ${used}/${limit} (${percent}%) ประจำวันที่ ${dayKey}\n` +
    `ตรวจสอบการใช้งานหรือปิดชั่วคราวผ่าน kill switch ใน environment ได้หากพบความผิดปกติ`
  );
}

function getAdminChatIds(env = process.env) {
  return String(env?.TELEGRAM_ANNOUNCEMENT_ADMIN_CHAT_IDS || "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
}

function createQuotaAlertNotifier({
  db = defaultDb,
  fetchImpl = defaultTelegramFetch,
  env = process.env,
  logger = console
} = {}) {
  const sentKeys = new Set();

  function rememberKey(key) {
    if (sentKeys.size >= MAX_SENT_CACHE_SIZE) {
      sentKeys.clear();
    }
    sentKeys.add(key);
  }

  async function notifyGlobalQuotaThreshold({ service, used, limit, dayKey, env: callEnv } = {}) {
    const activeEnv = callEnv || env;
    const level = resolveQuotaAlertThreshold(Number(used), Number(limit));
    if (!level || !service || !dayKey) {
      return { sent: false, reason: "below-threshold" };
    }

    const botToken = String(activeEnv?.TELEGRAM_BOT_TOKEN || "").trim();
    const adminChatIds = getAdminChatIds(activeEnv);
    if (!botToken || adminChatIds.length === 0) {
      return { sent: false, reason: "not-configured", level };
    }

    const cacheKey = `${dayKey}:${service}:${level}`;
    if (sentKeys.has(cacheKey)) {
      return { sent: false, reason: "already-sent-memory", level };
    }

    const alertRef = db.collection("app-usage").doc(`quota-alert-${service}-${dayKey}-${level}`);
    let claimed = false;
    try {
      claimed = await db.runTransaction(async (transaction) => {
        const snap = await transaction.get(alertRef);
        if (snap?.exists) return false;
        transaction.set(alertRef, {
          service,
          dayKey,
          level,
          used: Number(used),
          limit: Number(limit),
          sentAt: Date.now()
        });
        return true;
      });
    } catch (error) {
      logger.error("[quota-alerts] failed to claim alert dedup doc:", error?.message || error);
      return { sent: false, reason: "dedup-error", level };
    }

    rememberKey(cacheKey);
    if (!claimed) {
      return { sent: false, reason: "already-sent-firestore", level };
    }

    const text = formatQuotaAlertMessage({
      service,
      level,
      used: Number(used),
      limit: Number(limit),
      dayKey
    });

    let delivered = 0;
    await Promise.allSettled(
      adminChatIds.map(async (chatId) => {
        try {
          const response = await fetchImpl(`${BOT_API}/bot${botToken}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chatId, text })
          });
          if (response?.ok) delivered += 1;
        } catch (error) {
          logger.error(`[quota-alerts] failed to send Telegram alert to admin:`, error?.message || error);
        }
      })
    );

    return { sent: delivered > 0, delivered, level };
  }

  return {
    notifyGlobalQuotaThreshold,
    clearSentCache: () => sentKeys.clear()
  };
}

const defaultNotifier = createQuotaAlertNotifier();

module.exports = {
  resolveQuotaAlertThreshold,
  formatQuotaAlertMessage,
  createQuotaAlertNotifier,
  notifyGlobalQuotaThreshold: defaultNotifier.notifyGlobalQuotaThreshold
};
