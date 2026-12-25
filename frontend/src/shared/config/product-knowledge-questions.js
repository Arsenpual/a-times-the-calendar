// Shared product-knowledge preset questions used by MR. Zettascale refacter (Cozy Desk).
// Every question here is answered deterministically by
// POST /api/cozy-desk/product-knowledge without consuming personal data or AI quota.

export const PRODUCT_KNOWLEDGE_GROUPS = [
  {
    id: "overview",
    label: "ภาพรวม & คีย์ลัด",
    shortLabel: "ภาพรวม",
    questions: [
      "T.i.M.E.S. คืออะไร?",
      "T.i.M.E.S. มีฟีเจอร์อะไรบ้าง?",
      "คีย์ลัดและโหมดเต็มจอใช้อย่างไร?"
    ]
  },
  {
    id: "planning",
    label: "วางแผนเวลา & แจ้งเตือน",
    shortLabel: "เวลา & แจ้งเตือน",
    questions: [
      "Activity Mode คืออะไร?",
      "Reminder Mode คืออะไร?",
      "Activity Mode, Reminder Mode และ Cozy Desk ต่างกันอย่างไร?"
    ]
  },
  {
    id: "cozy-desk",
    label: "บ้านจำลอง Cozy Desk & ภารกิจ",
    shortLabel: "Cozy Desk",
    questions: [
      "Cozy Desk คืออะไรและทำอะไรได้บ้าง?",
      "บรรยากาศตามเวลาจริงและกล้องใน Cozy Desk ทำงานอย่างไร?",
      "ภารกิจประจำวันใน Cozy Desk มีอะไรบ้าง?"
    ]
  },
  {
    id: "assistant",
    label: "ผู้ช่วย AI, เสียงพูด & Smart Home",
    shortLabel: "ผู้ช่วย AI",
    questions: [
      "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?",
      "คำถามทั่วไปใช้ AI ไหม?",
      "เสียงพูด (TTS) และ Smart Home Bridge ทำงานอย่างไร?"
    ]
  },
  {
    id: "integrations",
    label: "การเชื่อมต่อ, ซิงก์ & ความเป็นส่วนตัว",
    shortLabel: "เชื่อมต่อ & ข้อมูล",
    questions: [
      "การซิงก์ข้อมูลและ Google Calendar ทำงานอย่างไร?",
      "Telegram เชื่อมต่อและรับส่ง 2 ทางอย่างไร?",
      "ข้อมูลและประวัติแชตเก็บไว้ที่ไหน?"
    ]
  }
];

export const PRODUCT_KNOWLEDGE_ROOT_QUESTIONS = PRODUCT_KNOWLEDGE_GROUPS.flatMap(
  (group) => group.questions
);

export const PRODUCT_KNOWLEDGE_FOLLOW_UPS = {
  "t.i.m.e.s. คืออะไร?": [
    "Activity Mode, Reminder Mode และ Cozy Desk ต่างกันอย่างไร?",
    "T.i.M.E.S. มีฟีเจอร์อะไรบ้าง?",
    "คีย์ลัดและโหมดเต็มจอใช้อย่างไร?"
  ],
  "t.i.m.e.s. มีฟีเจอร์อะไรบ้าง?": [
    "ฟีเจอร์วางแผนกิจกรรมมีอะไรบ้าง?",
    "ฟีเจอร์ Reminder และการแจ้งเตือนมีอะไรบ้าง?",
    "Cozy Desk คืออะไรและทำอะไรได้บ้าง?",
    "ฟีเจอร์การเชื่อมต่อและการตั้งค่ามีอะไรบ้าง?"
  ],
  "คีย์ลัดและโหมดเต็มจอใช้อย่างไร?": [
    "บรรยากาศตามเวลาจริงและกล้องใน Cozy Desk ทำงานอย่างไร?",
    "Activity Mode คืออะไร?",
    "Reminder Mode คืออะไร?"
  ],
  "activity mode, reminder mode และ cozy desk ต่างกันอย่างไร?": [
    "Activity Mode คืออะไร?",
    "Reminder Mode คืออะไร?",
    "Cozy Desk คืออะไรและทำอะไรได้บ้าง?"
  ],
  "activity mode คืออะไร?": [
    "Week Spine และ Cycle คืออะไร?",
    "กิจกรรมที่เวลาเหลื่อมกันจัดการอย่างไร?",
    "Activity Popup แก้ไขอะไรได้บ้าง?",
    "กิจกรรมทั้งวัน หมวดหมู่ และ Tag ใช้อย่างไร?"
  ],
  "ฟีเจอร์วางแผนกิจกรรมมีอะไรบ้าง?": [
    "Week Spine และ Cycle ใช้อย่างไร?",
    "ย้าย ปรับเวลา และทำสำเนากิจกรรมอย่างไร?",
    "กิจกรรมทั้งวัน หมวดหมู่ และ Tag ใช้อย่างไร?"
  ],
  "reminder mode คืออะไร?": [
    "Reminder มีประเภทอะไรบ้าง?",
    "โควต้าการแจ้งเตือนทำงานอย่างไร?",
    "สมุดแจ้งเตือนประจำห้องและนาฬิกาลูกตุ้มทำอะไรได้?"
  ],
  "ฟีเจอร์ reminder และการแจ้งเตือนมีอะไรบ้าง?": [
    "Reminder มีประเภทอะไรบ้าง?",
    "Telegram แจ้งเตือนแยกตามอุปกรณ์อย่างไร?",
    "โควต้าการแจ้งเตือนทำงานอย่างไร?"
  ],
  "cozy desk คืออะไรและทำอะไรได้บ้าง?": [
    "บรรยากาศตามเวลาจริงและกล้องใน Cozy Desk ทำงานอย่างไร?",
    "ภารกิจประจำวันใน Cozy Desk มีอะไรบ้าง?",
    "สิ่งของในบ้าน Cozy Desk โต้ตอบอะไรได้บ้าง?",
    "Google Workspace ใน Cozy Desk เชื่อมอะไรได้บ้าง?"
  ],
  "บรรยากาศตามเวลาจริงและกล้องใน cozy desk ทำงานอย่างไร?": [
    "สิ่งของในบ้าน Cozy Desk โต้ตอบอะไรได้บ้าง?",
    "คีย์ลัดและโหมดเต็มจอใช้อย่างไร?",
    "ผู้ช่วย AI รู้เวลาปัจจุบันไหม?"
  ],
  "ภารกิจประจำวันใน cozy desk มีอะไรบ้าง?": [
    "บันทึกการนอน (Sleep Quest) ทำงานอย่างไร?",
    "สมุดแจ้งเตือนประจำห้องและนาฬิกาลูกตุ้มทำอะไรได้?",
    "สิ่งของในบ้าน Cozy Desk โต้ตอบอะไรได้บ้าง?"
  ],
  "บันทึกการนอน (sleep quest) ทำงานอย่างไร?": [
    "ภารกิจประจำวันใน Cozy Desk มีอะไรบ้าง?",
    "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?"
  ],
  "สิ่งของในบ้าน cozy desk โต้ตอบอะไรได้บ้าง?": [
    "Google Workspace ใน Cozy Desk เชื่อมอะไรได้บ้าง?",
    "สมุดแจ้งเตือนประจำห้องและนาฬิกาลูกตุ้มทำอะไรได้?",
    "ภารกิจประจำวันใน Cozy Desk มีอะไรบ้าง?"
  ],
  "สมุดแจ้งเตือนประจำห้องและนาฬิกาลูกตุ้มทำอะไรได้?": [
    "Reminder Mode คืออะไร?",
    "Activity Mode คืออะไร?"
  ],
  "mr. zettascale refacter ช่วยทำอะไรได้บ้าง?": [
    "สรุปรายวัน ภาพรวมรายวัน และ Screen-Aware Focus คืออะไร?",
    "ผู้ช่วย AI รู้เวลาปัจจุบันไหม?",
    "คำถามทั่วไปใช้ AI ไหม?",
    "คำสั่งไหนใช้ AI quota?"
  ],
  "คำถามทั่วไปใช้ ai ไหม?": [
    "คำสั่งไหนใช้ AI quota?",
    "สรุปรายวัน ภาพรวมรายวัน และ Screen-Aware Focus คืออะไร?",
    "ข้อมูลและประวัติแชตเก็บไว้ที่ไหน?"
  ],
  "คำสั่งไหนใช้ ai quota?": [
    "สรุปรายวัน ภาพรวมรายวัน และ Screen-Aware Focus คืออะไร?",
    "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?"
  ],
  "ผู้ช่วย ai รู้เวลาปัจจุบันไหม?": [
    "บรรยากาศตามเวลาจริงและกล้องใน Cozy Desk ทำงานอย่างไร?",
    "สรุปรายวัน ภาพรวมรายวัน และ Screen-Aware Focus คืออะไร?"
  ],
  "สรุปรายวัน ภาพรวมรายวัน และ screen-aware focus คืออะไร?": [
    "คำสั่งไหนใช้ AI quota?",
    "ผู้ช่วย AI รู้เวลาปัจจุบันไหม?"
  ],
  "เสียงพูด (tts) และ smart home bridge ทำงานอย่างไร?": [
    "MR. Zettascale refacter ช่วยทำอะไรได้บ้าง?",
    "Telegram เชื่อมต่อและรับส่ง 2 ทางอย่างไร?"
  ],
  "การซิงก์ข้อมูลและ google calendar ทำงานอย่างไร?": [
    "Google Calendar เชื่อมต่ออย่างไร?",
    "Google Workspace ใน Cozy Desk เชื่อมอะไรได้บ้าง?",
    "Refresh Token ช่วยอะไร?",
    "ข้อมูลซิงก์ข้ามอุปกรณ์อย่างไร?"
  ],
  "google workspace ใน cozy desk เชื่อมอะไรได้บ้าง?": [
    "Google Calendar เชื่อมต่ออย่างไร?",
    "สิ่งของในบ้าน Cozy Desk โต้ตอบอะไรได้บ้าง?"
  ],
  "telegram เชื่อมต่อและรับส่ง 2 ทางอย่างไร?": [
    "Telegram แจ้งเตือนแยกตามอุปกรณ์อย่างไร?",
    "โควต้าการแจ้งเตือนทำงานอย่างไร?"
  ],
  "ข้อมูลและประวัติแชตเก็บไว้ที่ไหน?": [
    "Firestore เก็บข้อมูลอะไรบ้าง?",
    "ข้อมูลซิงก์ข้ามอุปกรณ์อย่างไร?",
    "ตั้งค่าธีมและภาษาได้อย่างไร?"
  ],
  "ฟีเจอร์การเชื่อมต่อและการตั้งค่ามีอะไรบ้าง?": [
    "Google Calendar เชื่อมต่ออย่างไร?",
    "Google Workspace ใน Cozy Desk เชื่อมอะไรได้บ้าง?",
    "Telegram เชื่อมต่อและรับส่ง 2 ทางอย่างไร?",
    "ตั้งค่าธีมและภาษาได้อย่างไร?"
  ]
};

export function getProductKnowledgeGroups() {
  return PRODUCT_KNOWLEDGE_GROUPS;
}

export function getProductKnowledgeRootQuestions() {
  return PRODUCT_KNOWLEDGE_ROOT_QUESTIONS;
}

export function getProductKnowledgeFollowUps(question) {
  const normalized = String(question || "").trim().toLowerCase();
  if (!normalized) return [];
  return (
    PRODUCT_KNOWLEDGE_FOLLOW_UPS[normalized] ||
    PRODUCT_KNOWLEDGE_FOLLOW_UPS[`${normalized.replace(/\?+$/, "")}?`] ||
    []
  );
}
