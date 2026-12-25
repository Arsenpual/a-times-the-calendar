const { normalizeAnnouncementConfig } = require("./announcement-config.js");
const { answerTimesQuestion } = require("./times-knowledge.js");

const GENERAL_QUESTION_BUTTONS = Object.freeze([
  ["times", "T.i.M.E.S. คืออะไร?"],
  ["features", "T.i.M.E.S. มีฟีเจอร์อะไรบ้าง?"],
  ["cozy-desk", "Cozy Desk คืออะไรและทำอะไรได้บ้าง?"],
  ["assistant", "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?"],
  ["connection", "การเชื่อมต่อ, Telegram และการซิงก์"]
]);

const PRODUCT_QUESTION_NODES = Object.freeze({
  times: {
    question: "times คืออะไร",
    buttons: [
      ["activity-reminder", "Activity, Reminder และ Cozy Desk ต่างกันอย่างไร"],
      ["features", "ดูฟีเจอร์ทั้งหมด"],
      ["shortcuts", "คีย์ลัดและโหมดเต็มจอใช้อย่างไร?"]
    ]
  },
  features: {
    question: "times มีฟีเจอร์",
    buttons: [
      ["activity", "Activity Mode"],
      ["reminder", "Reminder Mode"],
      ["cozy-desk", "Cozy Desk & ภารกิจประจำวัน"],
      ["connection", "การเชื่อมต่อและการซิงก์"]
    ]
  },
  "general-questions": {
    question: "",
    buttons: GENERAL_QUESTION_BUTTONS
  },
  purpose: {
    question: "times คืออะไร",
    buttons: [
      ["activity-reminder", "Activity, Reminder และ Cozy Desk ต่างกันอย่างไร"],
      ["features", "ดูฟีเจอร์ทั้งหมด"],
      ["assistant", "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?"]
    ]
  },
  "activity-reminder": {
    question: "Activity Mode, Reminder Mode และ Cozy Desk ต่างกันอย่างไร?",
    buttons: [
      ["activity", "ดู Activity Mode"],
      ["reminder", "ดู Reminder Mode"],
      ["cozy-desk", "ดู Cozy Desk"],
      ["times", "← กลับภาพรวม T.i.M.E.S."]
    ]
  },
  activity: {
    question: "activity mode คืออะไร",
    buttons: [
      ["week-spine", "Week Spine และ Cycle"],
      ["category-tag", "Category และ Tag"],
      ["shortcuts", "คีย์ลัดและโหมดเต็มจอ"],
      ["features", "← ฟีเจอร์ทั้งหมด"]
    ]
  },
  reminder: {
    question: "reminder มีประเภท",
    buttons: [
      ["notifications", "การแจ้งเตือนและโควต้า"],
      ["cozy-quests", "สมุดแจ้งเตือนใน Cozy Desk"],
      ["features", "← ฟีเจอร์ทั้งหมด"]
    ]
  },
  "cozy-desk": {
    question: "Cozy Desk คืออะไรและทำอะไรได้บ้าง?",
    buttons: [
      ["cozy-realtime", "บรรยากาศตามเวลาจริงและกล้อง"],
      ["cozy-quests", "ภารกิจประจำวันและสิ่งของในบ้าน"],
      ["shortcuts", "คีย์ลัดและโหมดเต็มจอ"],
      ["features", "← ฟีเจอร์ทั้งหมด"]
    ]
  },
  "cozy-realtime": {
    question: "บรรยากาศตามเวลาจริงและกล้องใน Cozy Desk ทำงานอย่างไร?",
    buttons: [
      ["cozy-quests", "ภารกิจประจำวันใน Cozy Desk"],
      ["cozy-desk", "← กลับ Cozy Desk"]
    ]
  },
  "cozy-quests": {
    question: "ภารกิจประจำวันใน Cozy Desk มีอะไรบ้าง?",
    buttons: [
      ["cozy-realtime", "บรรยากาศตามเวลาจริงและกล้อง"],
      ["cozy-desk", "← กลับ Cozy Desk"]
    ]
  },
  shortcuts: {
    question: "คีย์ลัดและโหมดเต็มจอใช้อย่างไร?",
    buttons: [
      ["cozy-desk", "ดู Cozy Desk"],
      ["activity", "ดู Activity Mode"],
      ["times", "← กลับภาพรวม T.i.M.E.S."]
    ]
  },
  connection: {
    question: "ฟีเจอร์การเชื่อมต่อและการตั้งค่า",
    buttons: [
      ["calendar", "Google Calendar"],
      ["telegram", "Telegram แจ้งเตือน & 2 ทาง"],
      ["sync", "ข้อมูลซิงก์อย่างไร"]
    ]
  },
  calendar: {
    question: "google calendar",
    buttons: [["sync", "ข้อมูลซิงก์อย่างไร"], ["connection", "← การเชื่อมต่อทั้งหมด"], ["features", "ฟีเจอร์ทั้งหมด"]]
  },
  telegram: {
    question: "Telegram เชื่อมต่อและรับส่ง 2 ทางอย่างไร?",
    buttons: [["notifications", "การแจ้งเตือนและโควต้า"], ["connection", "← การเชื่อมต่อทั้งหมด"], ["reminder", "ดู Reminder Mode"]]
  },
  sync: {
    question: "ข้อมูลซิงก์ข้ามอุปกรณ์",
    buttons: [["calendar", "Google Calendar"], ["telegram", "Telegram"], ["connection", "← การเชื่อมต่อทั้งหมด"]]
  },
  assistant: {
    question: "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?",
    buttons: [
      ["ai-clock", "ผู้ช่วย AI รู้เวลาปัจจุบันไหม?"],
      ["cozy-desk", "ดู Cozy Desk"],
      ["times", "← กลับภาพรวม T.i.M.E.S."]
    ]
  },
  "ai-clock": {
    question: "ผู้ช่วย AI รู้เวลาปัจจุบันไหม?",
    buttons: [
      ["assistant", "← กลับผู้ช่วย AI"],
      ["cozy-realtime", "บรรยากาศตามเวลาจริงใน Cozy Desk"]
    ]
  },
  "week-spine": {
    question: "week spine และ cycle คือ",
    buttons: [["activity", "← Activity Mode"], ["category-tag", "Category และ Tag"], ["features", "ฟีเจอร์ทั้งหมด"]]
  },
  "category-tag": {
    question: "category กับ tag",
    buttons: [["activity", "← Activity Mode"], ["week-spine", "Week Spine และ Cycle"], ["features", "ฟีเจอร์ทั้งหมด"]]
  },
  notifications: {
    question: "โควต้าการแจ้งเตือน",
    buttons: [["telegram", "Telegram แจ้งเตือน"], ["reminder", "← Reminder Mode"]]
  }
});

function productQuestionKeyboard(node) {
  return {
    inline_keyboard: node.buttons.map(([id, label]) => [{ text: label, callback_data: `product:${id}` }])
  };
}

function productQuestionResponse(nodeId) {
  const node = typeof nodeId === "string" && Object.hasOwn(PRODUCT_QUESTION_NODES, nodeId)
    ? PRODUCT_QUESTION_NODES[nodeId]
    : PRODUCT_QUESTION_NODES.times;
  return {
    node,
    text: nodeId === "general-questions"
      ? "เลือกหัวข้อคำถามทั่วไปที่ต้องการได้เลยครับ"
      : answerTimesQuestion(node.question) || "ผมยังไม่มีข้อมูลยืนยันเกี่ยวกับส่วนนั้นใน T.i.M.E.S. ครับ"
  };
}

function productNodeForText(text) {
  const normalized = String(text || "").toLowerCase();
  if (/cozy desk|บ้านจำลอง|รดน้ำต้นไม้|บันทึกการนอน|sleep quest/.test(normalized)) return "cozy-desk";
  if (/เต็มจอ|fullscreen|คีย์ลัด|ปุ่มลัด/.test(normalized)) return "shortcuts";
  if (/ฟีเจอร์|ทำอะไรได้บ้าง|ความสามารถ/.test(normalized)) return "features";
  if (/activity|กิจกรรม|week spine|cycle/.test(normalized)) return "activity";
  if (/reminder|countdown|stopwatch/.test(normalized)) return "reminder";
  if (/google|calendar|ปฏิทิน/.test(normalized)) return "calendar";
  if (/telegram|แจ้งเตือน|notification|noti/.test(normalized)) return "telegram";
  if (/sync|ซิงก์|firestore|firebase/.test(normalized)) return "sync";
  if (/zettascale|ผู้ช่วย|\bai\b/.test(normalized)) return "assistant";
  return "times";
}

function announcementAdminChatIds() {
  return new Set(
    String(process.env.TELEGRAM_ANNOUNCEMENT_ADMIN_CHAT_IDS || "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean)
  );
}

function isAnnouncementAdmin(chatId) {
  // Fail closed: until an admin chat ID is configured, no Telegram account
  // can mutate the announcement (including the first account that links).
  return announcementAdminChatIds().has(String(chatId));
}

function announcementConfigSummary(config) {
  return "⚙️ การตั้งค่า announcement-ticker\n" +
    `สถานะ: ${config.enabled ? "เปิด" : "ปิด"}\n` +
    `แสดงซ้ำทุก: ${config.repeatIntervalMinutes} นาที\n` +
    `ค้างข้อความ: ${config.holdDurationSeconds} วินาที\n` +
    `ความเร็วเลื่อน: ${config.scrollSpeedPxPerSecond} px/s\n` +
    `เอฟเฟกต์ scramble: ${config.scrambleEnabled ? "เปิด" : "ปิด"}`;
}

function formatAnnouncementPanel(data = {}) {
  const config = normalizeAnnouncementConfig(data);
  const message = typeof data.message === "string" && data.message.trim()
    ? data.message.trim()
    : "ยังไม่มีข้อความประกาศ";
  return "📣 ตั้งค่า announcement-ticker\n\n" +
    `ข้อความ: ${message.slice(0, 180)}${message.length > 180 ? "…" : ""}\n\n` +
    announcementConfigSummary(config) + "\n\nเลือกปุ่มด้านล่างเพื่อปรับค่า";
}

function announcementInlineKeyboard(config) {
  const active = config.enabled ? "🟢 เปิดอยู่" : "⚫ ปิดอยู่";
  const scramble = config.scrambleEnabled ? "✨ เปิด" : "○ ปิด";
  return {
    inline_keyboard: [
      [{ text: `Ticker: ${active}`, callback_data: "announce:toggle" }],
      [
        { text: "− รอบ", callback_data: "announce:interval:-" },
        { text: `${config.repeatIntervalMinutes} นาที`, callback_data: "announce:status" },
        { text: "+ รอบ", callback_data: "announce:interval:+" }
      ],
      [
        { text: "− ค้าง", callback_data: "announce:hold:-" },
        { text: `${config.holdDurationSeconds} วิ`, callback_data: "announce:status" },
        { text: "+ ค้าง", callback_data: "announce:hold:+" }
      ],
      [
        { text: "ช้าลง", callback_data: "announce:speed:-" },
        { text: `ความเร็ว ${config.scrollSpeedPxPerSecond}`, callback_data: "announce:status" },
        { text: "เร็วขึ้น", callback_data: "announce:speed:+" }
      ],
      [{ text: `Scramble: ${scramble}`, callback_data: "announce:scramble" }],
      [{ text: "✏️ เปลี่ยนข้อความ", callback_data: "announce:message" }],
      [{ text: "↻ อัปเดต", callback_data: "announce:refresh" }, { text: "✕ ปิดแผง", callback_data: "announce:close" }]
    ]
  };
}

module.exports = {
  GENERAL_QUESTION_BUTTONS,
  PRODUCT_QUESTION_NODES,
  productQuestionKeyboard,
  productQuestionResponse,
  productNodeForText,
  announcementAdminChatIds,
  isAnnouncementAdmin,
  announcementConfigSummary,
  formatAnnouncementPanel,
  announcementInlineKeyboard,
};
