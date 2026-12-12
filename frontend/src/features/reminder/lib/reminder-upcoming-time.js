import { REMINDER_TYPE, computeNextDueAt } from "./reminder-due-logic.js";

/**
 * Returns the next upcoming trigger timestamp strictly after `nowMs`.
 * Any scheduled time that has already passed (`<= nowMs`) is excluded so
 * multi-time reminders and card ordering always measure against current time.
 */
export function getUpcomingDueAt(reminder, nowMs = Date.now()) {
  if (!reminder || reminder.completedAt) return null;

  if (
    reminder.snoozedUntil === reminder.nextDueAt &&
    Number.isFinite(reminder.snoozedUntil) &&
    reminder.snoozedUntil > nowMs
  ) {
    return reminder.snoozedUntil;
  }

  switch (reminder.type) {
    case REMINDER_TYPE.WEEKLY:
    case REMINDER_TYPE.INTERVAL: {
      const next = computeNextDueAt(reminder, nowMs);
      return Number.isFinite(next) && next > nowMs ? next : null;
    }
    case REMINDER_TYPE.ONCE_AT: {
      const target = Number.isFinite(reminder.atMs) ? reminder.atMs : reminder.nextDueAt;
      return Number.isFinite(target) && target > nowMs ? target : null;
    }
    case REMINDER_TYPE.COUNTDOWN: {
      if (!reminder.enabled) return null;
      const endAt = Number.isFinite(reminder.startedAt) && Number.isFinite(reminder.durationMs)
        ? reminder.startedAt + reminder.durationMs
        : reminder.nextDueAt;
      return Number.isFinite(endAt) && endAt > nowMs ? endAt : null;
    }
    case REMINDER_TYPE.EVENT_ANCHORED:
      return Number.isFinite(reminder.nextDueAt) && reminder.nextDueAt > nowMs ? reminder.nextDueAt : null;
    case REMINDER_TYPE.ROUTINE:
    case REMINDER_TYPE.STOPWATCH:
    default:
      return null;
  }
}

/**
 * Sorts reminders by their upcoming time relative to `nowMs`.
 * Reminders with no upcoming time (already passed or unscheduled) are not
 * counted as upcoming and always sort after upcoming reminders.
 */
export function compareRemindersByUpcomingTime(left, right, nowMs = Date.now(), sortOrder = "nearest") {
  const leftAt = getUpcomingDueAt(left, nowMs);
  const rightAt = getUpcomingDueAt(right, nowMs);
  if (leftAt === null && rightAt === null) return 0;
  if (leftAt === null) return 1;
  if (rightAt === null) return -1;
  return sortOrder === "farthest" ? rightAt - leftAt : leftAt - rightAt;
}
