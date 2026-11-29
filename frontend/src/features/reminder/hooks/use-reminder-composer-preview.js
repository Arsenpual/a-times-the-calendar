import { useMemo } from "react";
import { REMINDER_TYPE } from "../lib/reminder-due-logic.js";
import { reminderSlotsOnDate, localDateKey } from "../lib/reminder-date-view.js";
import { getCozyReminderRoom } from "../lib/reminder-config.js";
import { activityDate } from "../../../shared/lib/date-utils.js";

/** Read-only Composer summary and the daily notification budget. */
export function useReminderComposerPreview({ draft, editingId, reminders, activities, t, typeOptions, daysOfWeek }) {
  return useMemo(() => {
    const title = draft.title.trim() || "Reminder ใหม่";
    const typeLabel = t(typeOptions.find((option) => option.type === REMINDER_TYPE.WEEKLY)?.labelKey || "reminder.type.weekly");
    const field = (label, value) => ({ label, value });
    const quotaDate = new Date();
    const quotaDateKey = localDateKey(quotaDate);
    const notificationMultiplier = (reminder) => 1 +
      (Number.isInteger(reminder.eventAnchorCountdownMinutes) && reminder.eventAnchorCountdownMinutes > 0 ? 1 : 0) +
      (Number.isInteger(reminder.eventAnchorStopwatchMinutes) && reminder.eventAnchorStopwatchMinutes > 0 ? 1 : 0);
    const existingReminderCount = reminders
      .filter((reminder) => reminder.id !== editingId && reminder.enabled && !reminder.completedAt)
      .reduce((total, reminder) => total + reminderSlotsOnDate(reminder, quotaDate).length * notificationMultiplier(reminder), 0);
    const activityNotificationCount = activities.filter((activity) => {
      if (!activity.start?.dateTime) return false;
      const start = activityDate(activity.start);
      return start && localDateKey(start) === quotaDateKey;
    }).length;
    const draftForQuota = {
      type: REMINDER_TYPE.WEEKLY,
      days: draft.days,
      time: draft.time,
      times: draft.times,
      eventAnchorCountdownMinutes: draft.eventAnchorCountdownEnabled ? Math.max(1, Number(draft.eventAnchorCountdownAmount) || 1) * (draft.eventAnchorCountdownUnit === "hours" ? 60 : 1) : null,
      eventAnchorStopwatchMinutes: draft.eventAnchorStopwatchEnabled ? Math.max(1, Number(draft.eventAnchorStopwatchAmount) || 1) * (draft.eventAnchorStopwatchUnit === "hours" ? 60 : 1) : null
    };
    const notificationQuota = {
      limit: 720,
      existingReminderCount,
      activityNotificationCount,
      draftNotificationCount: reminderSlotsOnDate(draftForQuota, quotaDate).length * notificationMultiplier(draftForQuota)
    };
    notificationQuota.projectedNotificationCount = notificationQuota.existingReminderCount + notificationQuota.activityNotificationCount + notificationQuota.draftNotificationCount;
    notificationQuota.isAtLimit = notificationQuota.projectedNotificationCount >= notificationQuota.limit;
    const cozyRoom = getCozyReminderRoom(draft.cozyRoom);
    const eventAnchorSummary = [
      draft.eventAnchorCountdownEnabled && `Countdown ก่อน ${Math.max(1, Number(draft.eventAnchorCountdownAmount) || 1)} ${draft.eventAnchorCountdownUnit === "hours" ? "ชม." : "นาที"}`,
      draft.eventAnchorStopwatchEnabled && `Stopwatch หลัง ${Math.max(1, Number(draft.eventAnchorStopwatchAmount) || 1)} ${draft.eventAnchorStopwatchUnit === "hours" ? "ชม." : "นาที"}`
    ].filter(Boolean).join(" · ");
    const days = daysOfWeek.filter((day) => draft.days.includes(day.value)).map((day) => t(day.labelKey));
    const times = (draft.times || []).filter(Boolean);
    const fields = [
      field("วัน", days.length ? days.join(" · ") : "ยังไม่ได้เลือก"),
      field("เวลา", times.length ? times.join(" · ") : "ยังไม่ได้กำหนด"),
      field("Event session", eventAnchorSummary || "ไม่มี"),
      field("รวม", `${days.length * times.length} รอบ/สัปดาห์`)
    ];
    if (cozyRoom) {
      fields.push(field("สมุดบันทึกในบ้าน", `📓 ${cozyRoom.label}`));
    }
    return { title, typeLabel, fields, notificationQuota };
  }, [activities, daysOfWeek, draft, editingId, reminders, t, typeOptions]);
}
