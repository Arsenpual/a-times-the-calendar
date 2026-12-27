const crypto = require("crypto");
const { FieldValue } = require("firebase-admin/firestore");
const {
  db,
  telegramAuthDoc,
  telegramLinkDoc,
  telegramMessagesCol,
  telegramChatOwnerDoc,
  announcementDoc,
} = require("../../shared/db/firestore-db.js");
const { normalizeAnnouncementConfig } = require("../announcements/announcement-config.js");
const { answerTimesQuestion } = require("../ai/times-knowledge.js");
const { searchGoogleNews, getGoogleNewsTopStories } = require("./google-news.js");
const { createTelegramWebhookHandlers } = require("./telegram-webhook.js");
const {
  PRODUCT_QUESTION_NODES,
  productQuestionKeyboard,
  productQuestionResponse,
  productNodeForText,
  isAnnouncementAdmin,
  formatAnnouncementPanel,
  announcementInlineKeyboard,
} = require("./telegram-product-questions.js");
const {
  normalizeTelegramNewsTopics,
  telegramNewsTopicList,
  telegramNewsControllerText,
  telegramNewsControllerKeyboard,
  telegramNewsTopicsText,
  telegramNewsTopicsKeyboard,
  telegramNewsPriorityText,
  telegramNewsPriorityKeyboard,
  telegramNewsRemoveTopicsKeyboard,
  googleNewsArticleKeyboard,
  telegramNewsResultLimit,
} = require("./telegram-news-controller.js");

const DAILY_NOTIFICATION_LIMIT = 720;
const LINK_TTL_MS = 10 * 60 * 1000;
const MAX_ANNOUNCEMENT_LENGTH = 500;
const ANNOUNCEMENT_EDIT_TTL_MS = 10 * 60 * 1000;

function bangkokDayKey(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(now);
}

/**
 * Claims a one-time Telegram delivery across every open client. Browser-side
 * Set/refs only prevent repeats inside one tab; Pi + laptop need Firestore's
 * transaction to decide which device wins the same scheduled occurrence.
 */
async function claimDelivery(userId, notificationKey, notificationKind, title) {
  const hasKey = typeof notificationKey === "string" && notificationKey.length > 0 && notificationKey.length <= 500;
  const deliveryId = hasKey ? crypto.createHash("sha256").update(notificationKey).digest("base64url") : null;
  const authRef = telegramAuthDoc(userId);
  const deliveryRef = deliveryId ? authRef.collection("deliveries").doc(deliveryId) : null;
  const dayKey = bangkokDayKey();
  const limitRef = authRef.collection("notification-limits").doc(dayKey);
  return db.runTransaction(async (transaction) => {
    const [existing, limit] = await Promise.all([
      deliveryRef ? transaction.get(deliveryRef) : Promise.resolve(null),
      transaction.get(limitRef)
    ]);
    if (existing?.exists) return { status: "deduplicated" };
    const count = Number(limit.data()?.count || 0);
    if (count >= DAILY_NOTIFICATION_LIMIT) return { status: "limited", dayKey, count };
    if (deliveryRef) transaction.set(deliveryRef, {
      notificationKey, notificationKind, title: String(title || "").slice(0, 500),
      createdAt: new Date().toISOString(), dayKey
    });
    transaction.set(limitRef, {
      count: count + 1, limit: DAILY_NOTIFICATION_LIMIT, dayKey,
      updatedAt: new Date().toISOString()
    }, { merge: true });
    return { status: "claimed", deliveryRef, limitRef, dayKey, remaining: DAILY_NOTIFICATION_LIMIT - count - 1 };
  });
}

async function releaseDeliveryClaim(claim) {
  if (!claim || claim.status !== "claimed") return;
  await db.runTransaction(async (transaction) => {
    const limit = await transaction.get(claim.limitRef);
    const count = Number(limit.data()?.count || 0);
    if (claim.deliveryRef) transaction.delete(claim.deliveryRef);
    transaction.set(claim.limitRef, { count: Math.max(0, count - 1), updatedAt: new Date().toISOString() }, { merge: true });
  });
}

function registerTelegramDeliveryRoutes(router, { requiredEnv, sendTelegram, saveChatMessage, sendChatReply }) {
// Clears only the app-owned mirror used by MR.Zettascale. Telegram's native
// conversation remains intact: a bot cannot safely erase a person's complete
// chat history on another client, while this mirror is explicitly disposable.
router.delete("/messages", async (req, res, next) => {
  try {
    const collection = telegramMessagesCol(req.userId);
    let removed = 0;
    while (true) {
      const snapshot = await collection.limit(400).get();
      if (snapshot.empty) break;
      const batch = db.batch();
      snapshot.docs.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
      removed += snapshot.size;
    }
    await telegramAuthDoc(req.userId).set({ unreadCount: 0, chatClearedAt: Date.now(), chatRevision: crypto.randomUUID() }, { merge: true });
    res.json({ ok: true, removed });
  } catch (error) { next(error); }
});

router.post("/connect", async (req, res, next) => {
  try {
    const username = requiredEnv("TELEGRAM_BOT_USERNAME").replace(/^@/, "");
    const token = crypto.randomBytes(24).toString("base64url");
    await telegramLinkDoc(token).set({ userId: req.userId, expiresAt: Date.now() + LINK_TTL_MS, createdAt: new Date().toISOString() });
    res.json({
      connectUrl: `https://t.me/${username}?start=${token}`,
      appConnectUrl: `tg://resolve?domain=${username}&start=${token}`,
      expiresAt: Date.now() + LINK_TTL_MS
    });
  } catch (error) { next(error); }
});

router.post("/test", async (req, res, next) => {
  try {
    const data = (await telegramAuthDoc(req.userId).get()).data();
    if (!data?.chatId) return res.status(409).json({ error: "ยังไม่ได้เชื่อม Telegram" });
    await sendChatReply(
      req.userId,
      data.chatId,
      "✅ MR.Zettascale เชื่อมต่อกับ T.i.M.E.S. สำเร็จแล้ว",
      {},
      { kind: "notification" }
    );
    res.json({ ok: true });
  } catch (error) { next(error); }
});

router.post("/notify", async (req, res, next) => {
  let deliveryClaim = null;
  try {
    const title = String(req.body?.title || "Reminder").slice(0, 500);
    const notificationKind = ["activity", "interval"].includes(req.body?.notificationKind)
      ? req.body.notificationKind
      : "reminder";
    const normalizedActivityTitle = title.trim().replace(/^🔔\s*ถึงเวลาของกิจกรรม:\s*/u, "").replace(/^activity\/+/i, "") || "Activity";
    const normalizedReminderTitle = title.trim().replace(/^reminder\/+/i, "") || "Reminder";
    const notificationText = notificationKind === "activity"
      ? `activity/${normalizedActivityTitle}`
      : `reminder/${normalizedReminderTitle}`;
    // Telegram is an optional delivery channel. A local development setup
    // commonly omits its production-only bot secret, which must not turn an
    // otherwise successful Activity/Reminder action into a backend error.
    if (!process.env.TELEGRAM_BOT_TOKEN) return res.json({ sent: false, unavailable: true, notificationText });
    const data = (await telegramAuthDoc(req.userId).get()).data();
    if (!data?.chatId) return res.json({ sent: false, notificationText });
    deliveryClaim = await claimDelivery(
      req.userId,
      req.body?.notificationKey,
      notificationKind,
      notificationKind === "activity" ? normalizedActivityTitle : normalizedReminderTitle
    );
    if (deliveryClaim.status === "deduplicated") return res.json({ sent: false, deduplicated: true, notificationText });
    if (deliveryClaim.status === "limited") {
      return res.json({ sent: false, rateLimited: true, limit: DAILY_NOTIFICATION_LIMIT, remaining: 0, dayKey: deliveryClaim.dayKey, notificationText });
    }
    const sentMessage = await sendTelegram(data.chatId, notificationText);
    // Mirror successful deliveries into the web chat. This makes
    // MR.Zettascale the single readable notification history instead of
    // showing only commands that originated from Telegram itself.
    await saveChatMessage(req.userId, {
      direction: "outgoing",
      text: notificationText,
      telegramMessageId: sentMessage?.message_id,
      kind: "notification"
    });
    res.json({ sent: true, notificationText, limit: DAILY_NOTIFICATION_LIMIT, remaining: deliveryClaim.remaining, dayKey: deliveryClaim.dayKey });
  } catch (error) {
    // Allow a later retry if Telegram itself failed after this process won
    // the claim. Do not leave a permanent "sent" marker for a failed send.
    await releaseDeliveryClaim(deliveryClaim).catch(() => {});
    next(error);
  }
});
}

function createWebhookDispatcher(deps) {
  const {
    priorityNewsSubscriptionDoc,
    answerTelegramCallback,
    editTelegramMessage,
    sendTelegram,
    pendingAnnouncementMessageEdits,
    saveChatMessage,
    sendChatReply,
    clearRememberedNewsPanel,
    telegramNewsConfig,
    telegramNewsTopics,
    saveTelegramNewsConfig,
    saveTelegramNewsTopics,
    closePreviousNewsPanel,
    rememberNewsPanel,
    syncPriorityNewsSubscription,
    checkPriorityNewsSubscription,
    pendingTelegramNewsInputs,
    TELEGRAM_NEWS_INPUT_TTL_MS,
    TELEGRAM_NEWS_PERIODS,
    TELEGRAM_NEWS_MAX_REPORT_ITEMS,
    TELEGRAM_NEWS_ALL_TOPICS_ITEMS_PER_TOPIC,
    TELEGRAM_NEWS_TOPIC_LIMIT,
    summarizeTelegramNewsTopic,
    formatGoogleNewsBrief,
    sendTelegramNewsDigest,
    weatherController,
    handleAiCommandCallback,
    COMMAND_HELP_TEXT,
    CUSTOM_COMMAND_KEYBOARD,
    AI_COMMAND_COLLECTION_KEYBOARD,
    runTelegramFreeAiCommand,
    isTelegramFreeAiAllowed,
    answerTelegramFreeAi,
    sendTelegramFreeAiReply,
  } = deps;

let _webhookHandlers = null;
function getWebhookHandlers() {
  if (!_webhookHandlers) {
    _webhookHandlers = createTelegramWebhookHandlers({
      db,
      FieldValue,
      priorityNewsSubscriptionDoc,
      announcementDoc,
      normalizeAnnouncementConfig,
      formatAnnouncementPanel,
      announcementInlineKeyboard,
      isAnnouncementAdmin,
      answerTelegramCallback,
      editTelegramMessage,
      sendTelegram,
      pendingAnnouncementMessageEdits,
      ANNOUNCEMENT_EDIT_TTL_MS,
      MAX_ANNOUNCEMENT_LENGTH,
      PRODUCT_QUESTION_NODES,
      productQuestionResponse,
      productQuestionKeyboard,
      productNodeForText,
      answerTimesQuestion,
      telegramChatOwnerDoc,
      telegramAuthDoc,
      telegramLinkDoc,
      saveChatMessage,
      sendChatReply,
      clearRememberedNewsPanel,
      telegramNewsConfig,
      telegramNewsTopics,
      saveTelegramNewsConfig,
      saveTelegramNewsTopics,
      closePreviousNewsPanel,
      rememberNewsPanel,
      telegramNewsTopicList,
      telegramNewsControllerText,
      telegramNewsControllerKeyboard,
      telegramNewsPriorityText,
      telegramNewsPriorityKeyboard,
      telegramNewsTopicsText,
      telegramNewsTopicsKeyboard,
      telegramNewsRemoveTopicsKeyboard,
      syncPriorityNewsSubscription,
      checkPriorityNewsSubscription,
      pendingTelegramNewsInputs,
      TELEGRAM_NEWS_INPUT_TTL_MS,
      TELEGRAM_NEWS_PERIODS,
      TELEGRAM_NEWS_MAX_REPORT_ITEMS,
      TELEGRAM_NEWS_ALL_TOPICS_ITEMS_PER_TOPIC,
      TELEGRAM_NEWS_TOPIC_LIMIT,
      normalizeTelegramNewsTopics,
      getGoogleNewsTopStories,
      searchGoogleNews,
      telegramNewsResultLimit,
      summarizeTelegramNewsTopic,
      formatGoogleNewsBrief,
      googleNewsArticleKeyboard,
      sendTelegramNewsDigest,
      weatherController,
      handleAiCommandCallback,
      COMMAND_HELP_TEXT,
      CUSTOM_COMMAND_KEYBOARD,
      AI_COMMAND_COLLECTION_KEYBOARD,
      runTelegramFreeAiCommand,
      isTelegramFreeAiAllowed,
      answerTelegramFreeAi,
      sendTelegramFreeAiReply,
    });
  }
  return _webhookHandlers;
}

const webhook = async function telegramWebhook(req, res, next) {
  return getWebhookHandlers().telegramWebhook(req, res, next);
};

  return { getWebhookHandlers, webhook };
}

module.exports = {
  bangkokDayKey,
  claimDelivery,
  releaseDeliveryClaim,
  registerTelegramDeliveryRoutes,
  createWebhookDispatcher,
};
