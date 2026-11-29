import { REMINDER_TYPE } from "./reminder-due-logic.js";
import { DEFAULT_LINE_COLOR } from "./reminder-config.js";

/**
 * ค่าเริ่มต้นของ draft สำหรับ composer ตอนยังไม่ได้แก้ไข reminder ใดอยู่
 * (สร้างใหม่/ล้างฟอร์มหลังบันทึก/ยกเลิกแก้ไข) — รวมไว้ที่ฟังก์ชันเดียวแทนที่
 * จะก็อปปี้ object literal ซ้ำ 3 จุด (initial useState, submitReminderForm's
 * reset, cancelEditing) เพื่อไม่ให้จุดใดจุดหนึ่งลืมอัปเดตตามถ้าค่าเริ่มต้น
 * เปลี่ยนในอนาคต
 *
 * atDate/atTime (ใช้กับ ONCE_AT) ตั้งเป็นวันที่/เวลาปัจจุบันของเครื่องเสมอ
 * แทนที่จะปล่อยว่าง — ผู้ใช้ที่จะตั้งเตือนแบบ "ครั้งเดียว" ส่วนใหญ่ตั้งเวลา
 * ใกล้ๆ ตอนนี้อยู่แล้ว (เช่น อีก 20 นาที) การมีวันที่/เวลาปัจจุบันโชว์ไว้ก่อน
 * ให้แค่ปรับเวลาต่อจากนั้นเร็วกว่าต้องเปิด date/time picker มาเลือกเองทั้งหมด
 * ตั้งใจคำนวณใหม่ทุกครั้งที่เรียกฟังก์ชันนี้ (ไม่ใช่ค่าคงที่ตอน module
 * โหลด) เพื่อให้ตรงกับเวลาจริง ณ ตอนเปิด/ล้างฟอร์มเสมอ ไม่ใช่เวลาที่หน้าเว็บ
 * ถูกโหลดครั้งแรก
 */
export function createBlankDraft() {
  return {
    title: "",
    type: REMINDER_TYPE.WEEKLY,
    days: [1, 3, 5],
    time: "08:00",
    times: ["08:00"],
    eventAnchorCountdownEnabled: false,
    eventAnchorCountdownAmount: "10",
    eventAnchorCountdownUnit: "minutes",
    eventAnchorCountdownTitle: "",
    eventAnchorStopwatchEnabled: false,
    eventAnchorStopwatchAmount: "10",
    eventAnchorStopwatchUnit: "minutes",
    eventAnchorStopwatchTitle: "",
    lineColor: DEFAULT_LINE_COLOR,
    groupId: null, // migration plan v2 เฟส 3
    cozyRoom: null
  };
}

export const DEFAULT_REMINDERS = [
  { id: "water", type: REMINDER_TYPE.WEEKLY, title: "ดื่มน้ำ", days: [0, 1, 2, 3, 4, 5, 6], time: "09:00", times: ["09:00", "14:00"], enabled: true },
  { id: "stretch", type: REMINDER_TYPE.WEEKLY, title: "ยืดตัว 30 วินาที", days: [1, 2, 3, 4, 5], time: "11:00", times: ["11:00", "16:00"], enabled: true },
  { id: "eyes", type: REMINDER_TYPE.WEEKLY, title: "พักสายตา มองไกล 20 ฟุต", days: [1, 2, 3, 4, 5], time: "15:00", times: ["15:00"], enabled: true }
];
