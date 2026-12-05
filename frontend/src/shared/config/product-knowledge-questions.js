// Shared product-knowledge preset questions used by both MR.Zettascale (AI Mode)
// and Mina (Cozy Desk). Every question here is answered deterministically by
// POST /api/ai/product-knowledge without consuming personal data or AI quota.

export const PRODUCT_KNOWLEDGE_ROOT_QUESTIONS = [
  "T.i.M.E.S. คืออะไร?",
  "T.i.M.E.S. มีฟีเจอร์อะไรบ้าง?",
  "Data Lab คืออะไร?"
];

export const PRODUCT_KNOWLEDGE_FOLLOW_UPS = {
  "mr.zettascale ทำอะไรได้บ้าง?": [
    "หาเวลาว่างทำงานอย่างไร?",
    "วางแผนหลายกิจกรรมอย่างไร?",
    "แบ่งงานและเวลาพักอย่างไร?",
    "คำสั่งไหนใช้ AI quota?"
  ],
  "ตั้งค่าความชอบของผู้ช่วยอย่างไร?": ["ผู้ช่วยเรียนรู้ความชอบเองไหม?"],
  "data lab คืออะไร?": [
    "ส่งออกข้อมูล Data Lab อย่างไร?",
    "Insight Review ใช้อย่างไร?",
    "Priority Confidence คืออะไร?",
    "Weekly Time Pattern คืออะไร?"
  ],
  "ส่งออกข้อมูล data lab อย่างไร?": ["Activity Export ต่างจาก report อย่างไร?"],
  "insight review ใช้อย่างไร?": [
    "Activity Export ต่างจาก report อย่างไร?",
    "ใช้ Insight เป็นบริบทผู้ช่วยอย่างไร?"
  ],
  "priority confidence คืออะไร?": ["ระบบใช้ Eisenhower Matrix แล้วหรือยัง?"],
  "คำถามทั่วไปใช้ ai ไหม?": ["คำสั่งไหนใช้ AI quota?"],
  "t.i.m.e.s. คืออะไร?": [
    "Activity Mode คืออะไร?",
    "Reminder Mode คืออะไร?",
    "การซิงก์ข้อมูลและ Google Calendar ทำงานอย่างไร?"
  ],
  "activity mode คืออะไร?": [
    "Week Spine และ Cycle คืออะไร?",
    "กิจกรรมที่เวลาเหลื่อมกันจัดการอย่างไร?",
    "Activity Popup แก้ไขอะไรได้บ้าง?"
  ],
  "reminder mode คืออะไร?": [
    "Reminder มีประเภทอะไรบ้าง?",
    "Buffer ของ Reminder ทำงานอย่างไร?",
    "โควต้าการแจ้งเตือนทำงานอย่างไร?"
  ],
  "การซิงก์ข้อมูลและ google calendar ทำงานอย่างไร?": [
    "Firestore เก็บข้อมูลอะไรบ้าง?",
    "ข้อมูลซิงก์ข้ามอุปกรณ์อย่างไร?",
    "Refresh Token ช่วยอะไร?"
  ],
  "t.i.m.e.s. มีฟีเจอร์อะไรบ้าง?": [
    "MR.Zettascale ทำอะไรได้บ้าง?",
    "ฟีเจอร์วางแผนกิจกรรมมีอะไรบ้าง?",
    "ฟีเจอร์ Reminder และการแจ้งเตือนมีอะไรบ้าง?",
    "ฟีเจอร์การเชื่อมต่อและการตั้งค่ามีอะไรบ้าง?"
  ],
  "ฟีเจอร์วางแผนกิจกรรมมีอะไรบ้าง?": [
    "Week Spine และ Cycle ใช้อย่างไร?",
    "ย้าย ปรับเวลา และทำสำเนากิจกรรมอย่างไร?",
    "กิจกรรมทั้งวัน หมวดหมู่ และ Tag ใช้อย่างไร?"
  ],
  "ฟีเจอร์ reminder และการแจ้งเตือนมีอะไรบ้าง?": [
    "Reminder มีประเภทอะไรบ้าง?",
    "Buffer ของ Reminder ทำงานอย่างไร?",
    "Telegram แจ้งเตือนแยกตามอุปกรณ์อย่างไร?"
  ],
  "ฟีเจอร์การเชื่อมต่อและการตั้งค่ามีอะไรบ้าง?": [
    "ตั้งค่าความชอบของผู้ช่วยอย่างไร?",
    "คำถามทั่วไปใช้ AI ไหม?",
    "Google Calendar เชื่อมต่ออย่างไร?",
    "ข้อมูลซิงก์ข้ามอุปกรณ์อย่างไร?",
    "ตั้งค่าธีมและภาษาได้อย่างไร?"
  ]
};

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
