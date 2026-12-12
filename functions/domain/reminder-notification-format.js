// Canonical standard reminder notification formatter shared across
// frontend (AI Studio, localhost, public web), backend (Telegram), and Cloud Functions (FCM).
// Standard format: reminder/<ประเภท>/<กลุ่ม>/<ห้อง>/<ชื่อ>
// Example: reminder/ทำซ้ำเป็นช่วง/ทดสอบ

export const REMINDER_NOTIFICATION_PREFIX = "reminder/";

export const REMINDER_TYPE_NOTIFICATION_LABELS = Object.freeze({
  interval: "ทำซ้ำเป็นช่วง",
  weekly: "รายสัปดาห์",
  "event-anchored": "อิงเหตุการณ์",
  routine: "รูทีน",
  "once-at": "ครั้งเดียว",
  countdown: "นับถอยหลัง",
  stopwatch: "จับเวลา"
});

export const COZY_ROOM_NOTIFICATION_LABELS = Object.freeze({
  bedroom: "ห้องนอน",
  living: "ห้องนั่งเล่น",
  office: "ห้องทำงาน",
  kitchen: "ห้องครัว",
  bathroom: "ห้องน้ำ",
  entryway: "โถงทางเข้า",
  garage: "โรงจอดรถ",
  gym: "ห้องยิม"
});

function cleanSegment(value) {
  return String(value ?? "").trim();
}

export function formatReminderNotificationPath(reminder, groups = []) {
  const typeLabel = reminder?.type ? REMINDER_TYPE_NOTIFICATION_LABELS[reminder.type] || "" : "";
  const groupFromList = reminder?.groupId && Array.isArray(groups)
    ? groups.find((group) => group?.id === reminder.groupId)?.name
    : "";
  const groupName = cleanSegment(groupFromList || reminder?.groupName || "");
  const roomLabel = reminder?.cozyRoom ? COZY_ROOM_NOTIFICATION_LABELS[reminder.cozyRoom] || "" : "";
  const reminderTitle = cleanSegment(reminder?.title || "").replace(/^reminder\/+/i, "");
  return [typeLabel, groupName, roomLabel, reminderTitle].filter(Boolean).join("/");
}

export function normalizeReminderNotificationText(titleOrPath) {
  const normalized = cleanSegment(titleOrPath).replace(/^reminder\/+/i, "");
  return `${REMINDER_NOTIFICATION_PREFIX}${normalized || "Reminder"}`;
}

export function formatReminderNotificationText(reminder, groups = []) {
  return normalizeReminderNotificationText(formatReminderNotificationPath(reminder, groups));
}

export const ACTIVITY_NOTIFICATION_PREFIX = "activity/";

export function formatActivityNotificationPath(
  activity,
  { categories = [], activityCategoryMap = {}, normalizedId = null } = {}
) {
  const directCategory = cleanSegment(activity?.categoryName || "");
  let mappedCategory = "";
  if (!directCategory && activityCategoryMap && typeof activityCategoryMap === "object") {
    const rawId = activity?.id || activity?.activityId || "";
    const catId = activityCategoryMap[rawId] ?? (normalizedId ? activityCategoryMap[normalizedId] : undefined);
    if (catId && Array.isArray(categories)) {
      const cat = categories.find((item) => item?.id === catId);
      mappedCategory = cleanSegment(cat?.name || cat?.label || "");
    }
  }
  const categoryName = directCategory || mappedCategory;
  const rawTitle = cleanSegment(activity?.summary || activity?.title || "")
    .replace(/^🔔\s*ถึงเวลาของกิจกรรม:\s*/u, "")
    .replace(/^activity\/+/i, "");
  return [categoryName, rawTitle].filter(Boolean).join("/");
}

export function normalizeActivityNotificationText(titleOrPath) {
  const normalized = cleanSegment(titleOrPath)
    .replace(/^🔔\s*ถึงเวลาของกิจกรรม:\s*/u, "")
    .replace(/^activity\/+/i, "");
  return `${ACTIVITY_NOTIFICATION_PREFIX}${normalized || "Activity"}`;
}

export function formatActivityNotificationText(activity, options = {}) {
  return normalizeActivityNotificationText(formatActivityNotificationPath(activity, options));
}
