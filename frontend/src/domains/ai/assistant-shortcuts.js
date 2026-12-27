// Shortcut commands migrated from AI Mode into Mina's chat in Cozy Desk.
// Planning and Calendar-fact shortcuts run deterministically without AI quota;
// Calendar-AI shortcuts consume 1 developer AI quota turn.

export const PLANNING_SHORTCUTS = [
  { label: "หาเวลาออกกำลังกาย", text: "ช่วยหาเวลาว่างออกกำลังกาย 1 ชั่วโมงพรุ่งนี้" },
  { label: "แบ่งงาน 3 ชั่วโมง", text: "ช่วยแบ่งงานทำรายงาน 3 ชั่วโมงพรุ่งนี้" },
  { label: "วางแผนพรุ่งนี้", text: "ช่วยวางแผนพรุ่งนี้: อ่านหนังสือ 1 ชั่วโมง, ออกกำลังกาย 30 นาที" }
];

export const CALENDAR_FACT_SHORTCUTS = [
  { label: "วันนี้มีอะไร", text: "วันนี้มีอะไรบ้าง?" },
  { label: "พรุ่งนี้ว่างไหม", text: "พรุ่งนี้ว่างช่วงไหน?" },
  { label: "นัดสัปดาห์นี้", text: "สัปดาห์นี้มีนัดอะไรบ้าง?" },
  { label: "ตารางชนไหม", text: "เดือนนี้มีตารางชนกันไหม?" }
];

export const CALENDAR_AI_SHORTCUTS = [
  { label: "จัดตารางวันนี้", text: "ช่วยจัดตารางวันนี้ให้สมดุลหน่อย" },
  { label: "หาเวลาพัก", text: "ควรย้ายงานไหนเพื่อให้มีเวลาพัก?" },
  { label: "วางแผนสัปดาห์หน้า", text: "ช่วยวางแผนสัปดาห์หน้าจากตารางของฉัน" }
];
