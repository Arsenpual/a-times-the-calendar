import { intervalScheduleMinutes } from "./interval-schedule.js";
import { minutesFromHHMM } from "./reminder-due-logic.js";
import { localDateKey, reminderSlotsOnDate } from "./reminder-date-view.js";

function formatMinuteHHMM(minute) {
  const safe = ((Math.floor(minute) % 1440) + 1440) % 1440;
  const hh = String(Math.floor(safe / 60)).padStart(2, "0");
  const mm = String(safe % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

function getSpecificTimestamp(reminder) {
  if (!reminder) return null;
  if (Number.isFinite(reminder.snoozedUntil) && reminder.snoozedUntil === reminder.nextDueAt) {
    return reminder.nextDueAt;
  }
  switch (reminder.type) {
    case "once-at":
      return Number.isFinite(reminder.atMs) ? reminder.atMs : null;
    case "countdown":
      return Number.isFinite(reminder.startedAt) && Number.isFinite(reminder.durationMs)
        ? reminder.startedAt + reminder.durationMs
        : null;
    case "event-anchored":
      return Number.isFinite(reminder.nextDueAt) ? reminder.nextDueAt : null;
    default:
      return null;
  }
}

function getWeeklyMinutes(reminder) {
  const rawTimes = reminder.times?.length ? reminder.times : [reminder.time];
  return [...new Set(rawTimes.filter(Boolean).map(minutesFromHHMM))].filter(Number.isFinite);
}

function findRecurringConflictMinute(a, b) {
  if (a.type !== "weekly" || b.type !== "weekly") {
    return null;
  }

  const aDays = Array.isArray(a.days) ? a.days : [];
  const bDays = Array.isArray(b.days) ? b.days : [];
  const sharesDay = aDays.some((day) => bDays.includes(day));
  if (!sharesDay) return null;
  const aMinutes = getWeeklyMinutes(a);
  const bMinuteSet = new Set(getWeeklyMinutes(b));
  const hit = aMinutes.find((minute) => bMinuteSet.has(minute));
  return hit !== undefined ? hit : null;
}

function checkPairConflict(candidate, other) {
  const candidateTs = getSpecificTimestamp(candidate);
  if (Number.isFinite(candidateTs)) {
    const targetDate = new Date(candidateTs);
    const targetMinute = targetDate.getHours() * 60 + targetDate.getMinutes();
    const otherSlots = reminderSlotsOnDate(other, targetDate);
    if (otherSlots.includes(targetMinute)) {
      return {
        conflictReminder: other,
        minute: targetMinute,
        dateKey: localDateKey(targetDate)
      };
    }
    return null;
  }

  const otherTs = getSpecificTimestamp(other);
  if (Number.isFinite(otherTs)) {
    const targetDate = new Date(otherTs);
    const targetMinute = targetDate.getHours() * 60 + targetDate.getMinutes();
    const candidateSlots = reminderSlotsOnDate(candidate, targetDate);
    if (candidateSlots.includes(targetMinute)) {
      return {
        conflictReminder: other,
        minute: targetMinute,
        dateKey: localDateKey(targetDate)
      };
    }
    return null;
  }

  const recurringMinute = findRecurringConflictMinute(candidate, other);
  if (recurringMinute !== null) {
    return {
      conflictReminder: other,
      minute: recurringMinute,
      dateKey: null
    };
  }

  return null;
}

/**
 * Rule: No two active non-interval reminders may share the exact same notification time.
 * Interval reminders are exempt and resolved dynamically at notification/display time.
 * Returns `{ conflictReminder, minute, dateKey }` or `null`.
 */
export function findReminderTimeConflict(candidate, reminders = [], { ignoreId = null } = {}) {
  if (!candidate || candidate.enabled === false || candidate.completedAt) return null;
  if (candidate.type === "stopwatch" || candidate.type === "routine" || candidate.type === "interval") return null;
  if (!Array.isArray(reminders) || reminders.length === 0) return null;

  for (const other of reminders) {
    if (!other || !other.enabled || other.completedAt) continue;
    if (other.id === ignoreId || (candidate.id && other.id === candidate.id)) continue;
    if (other.type === "stopwatch" || other.type === "routine" || other.type === "interval") continue;

    const hit = checkPairConflict(candidate, other);
    if (hit) return hit;
  }

  return null;
}

/**
 * Resolve interval notification minutes on `date` when colliding with other
 * non-interval reminders or timed activity start notifications:
 * - Rule 1 (interval >= 3 min, e.g. 5 min): shift only the colliding occurrence
 *   forward by 1..min(5, step - 1) minutes without affecting subsequent slots.
 * - Rule 2 (high-frequency interval <= 2 min, i.e. 1 or 2 min): skip the
 *   colliding occurrence and resume on the next non-colliding slot.
 */
export function resolveIntervalSlotsOnDate(reminder, date, { reminders = [], activities = [] } = {}) {
  if (!reminder || reminder.type !== "interval") return [];
  const baseSlots = intervalScheduleMinutes(reminder);
  if (baseSlots.length === 0) return [];

  const stepMinutes = Number(reminder.amount) * (reminder.unit === "hours" ? 60 : 1);
  if (!Number.isFinite(stepMinutes) || stepMinutes < 1) return [];

  const targetDate = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const dateKey = localDateKey(targetDate);
  const occupied = new Set();

  if (Array.isArray(reminders)) {
    for (const other of reminders) {
      if (!other || !other.enabled || other.completedAt) continue;
      if (other.id === reminder.id || other.type === "interval") continue;
      const otherSlots = reminderSlotsOnDate(other, targetDate);
      for (const minute of otherSlots) occupied.add(minute);
    }
  }

  if (Array.isArray(activities)) {
    for (const activity of activities) {
      const rawStart = activity?.start?.dateTime;
      if (!rawStart) continue;
      const startDate = new Date(rawStart);
      if (Number.isNaN(startDate.getTime())) continue;
      if (localDateKey(startDate) === dateKey) {
        occupied.add(startDate.getHours() * 60 + startDate.getMinutes());
      }
    }
  }

  if (occupied.size === 0) return baseSlots;

  const baseSlotSet = new Set(baseSlots);
  const resolved = [];
  const resolvedSet = new Set();

  for (const slot of baseSlots) {
    if (!occupied.has(slot)) {
      if (!resolvedSet.has(slot)) {
        resolved.push(slot);
        resolvedSet.add(slot);
      }
      continue;
    }

    // Rule 2: 1-minute or 2-minute intervals skip colliding occurrences.
    if (stepMinutes <= 2) {
      continue;
    }

    // Rule 1: shift only this occurrence forward by <= 5 minutes (and before next slot).
    const maxShift = Math.min(5, Math.floor(stepMinutes) - 1);
    for (let offset = 1; offset <= maxShift; offset += 1) {
      const shifted = slot + offset;
      if (shifted >= 1440) break;
      if (!occupied.has(shifted) && !baseSlotSet.has(shifted) && !resolvedSet.has(shifted)) {
        resolved.push(shifted);
        resolvedSet.add(shifted);
        occupied.add(shifted);
        break;
      }
    }
  }

  return resolved.sort((a, b) => a - b);
}

export function formatReminderConflictMessage(conflict) {
  if (!conflict) return "";
  const timeText = formatMinuteHHMM(conflict.minute);
  const titleText = conflict.conflictReminder?.title || "รายการอื่น";
  const dateSuffix = conflict.dateKey ? ` (${conflict.dateKey})` : "";
  return `เวลาแจ้งเตือน ${timeText}${dateSuffix} ซ้ำกับ “${titleText}” ไม่สามารถตั้งเวลาแจ้งเตือนพร้อมกันได้`;
}
