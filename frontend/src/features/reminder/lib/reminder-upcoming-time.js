import { REMINDER_TYPE, computeNextDueAt } from "./reminder-due-logic.js";

export const REMINDER_SORT_MODE = Object.freeze({
  UPCOMING_BOTTOM: "upcoming-bottom",
  UPCOMING_TOP: "upcoming-top",
  UNSCHEDULED_TOP: "unscheduled-top",
  HYBRID_TOP: "hybrid-top"
});

export const REMINDER_SORT_CYCLE = Object.freeze([
  REMINDER_SORT_MODE.UPCOMING_BOTTOM,
  REMINDER_SORT_MODE.UPCOMING_TOP,
  REMINDER_SORT_MODE.UNSCHEDULED_TOP,
  REMINDER_SORT_MODE.HYBRID_TOP
]);

export const DEFAULT_REMINDER_SORT = REMINDER_SORT_MODE.UPCOMING_TOP;

export function isHybridReminder(reminder) {
  return Boolean(
    reminder &&
    (reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY) &&
    reminder.routineId
  );
}

export function normalizeReminderSort(sortConfig) {
  if (sortConfig === REMINDER_SORT_MODE.UPCOMING_BOTTOM || sortConfig === "farthest") {
    return REMINDER_SORT_MODE.UPCOMING_BOTTOM;
  }
  if (sortConfig === REMINDER_SORT_MODE.UNSCHEDULED_TOP) {
    return REMINDER_SORT_MODE.UNSCHEDULED_TOP;
  }
  if (sortConfig === REMINDER_SORT_MODE.HYBRID_TOP) {
    return REMINDER_SORT_MODE.HYBRID_TOP;
  }
  if (sortConfig === REMINDER_SORT_MODE.UPCOMING_TOP || sortConfig === "nearest") {
    return REMINDER_SORT_MODE.UPCOMING_TOP;
  }
  if (sortConfig && typeof sortConfig === "object") {
    if (sortConfig.upcomingPosition === "bottom") return REMINDER_SORT_MODE.UPCOMING_BOTTOM;
    if (sortConfig.unscheduledPosition === "top") return REMINDER_SORT_MODE.UNSCHEDULED_TOP;
    return REMINDER_SORT_MODE.UPCOMING_TOP;
  }
  return DEFAULT_REMINDER_SORT;
}

export function getNextReminderSortMode(currentSort) {
  const normalized = normalizeReminderSort(currentSort);
  const currentIndex = REMINDER_SORT_CYCLE.indexOf(normalized);
  return REMINDER_SORT_CYCLE[(currentIndex + 1) % REMINDER_SORT_CYCLE.length];
}

/**
 * Returns whether the reminder has a concrete date or time schedule attached,
 * regardless of whether that time has already passed.
 */
export function hasReminderDateOrTime(reminder) {
  if (!reminder) return false;

  if (reminder.snoozedUntil === reminder.nextDueAt && Number.isFinite(reminder.snoozedUntil)) {
    return true;
  }

  switch (reminder.type) {
    case REMINDER_TYPE.WEEKLY: {
      const hasDays = Array.isArray(reminder.days) && reminder.days.length > 0;
      const hasTimes = (Array.isArray(reminder.times) && reminder.times.some(Boolean)) || Boolean(reminder.time);
      return hasDays && hasTimes;
    }
    case REMINDER_TYPE.INTERVAL:
      return Number(reminder.amount) > 0;
    case REMINDER_TYPE.ONCE_AT:
      return Number.isFinite(reminder.atMs) || Number.isFinite(reminder.nextDueAt);
    case REMINDER_TYPE.COUNTDOWN:
      return Boolean(
        reminder.enabled &&
        ((Number.isFinite(reminder.startedAt) && Number.isFinite(reminder.durationMs)) || Number.isFinite(reminder.nextDueAt))
      );
    case REMINDER_TYPE.EVENT_ANCHORED:
      return Number.isFinite(reminder.nextDueAt);
    case REMINDER_TYPE.ROUTINE:
    case REMINDER_TYPE.STOPWATCH:
    default:
      return false;
  }
}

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
      // Keep an active/due countdown in the same upcoming sort rule so the card
      // does not jump position the moment it reaches 00:00:00.000.
      return Number.isFinite(endAt) ? endAt : null;
    }
    case REMINDER_TYPE.EVENT_ANCHORED:
      return Number.isFinite(reminder.nextDueAt) && reminder.nextDueAt > nowMs ? reminder.nextDueAt : null;
    case REMINDER_TYPE.ROUTINE:
    case REMINDER_TYPE.STOPWATCH:
    default:
      return null;
  }
}

function getReminderSortBucketRank(reminder, upcomingAt, mode) {
  const isUpcoming = upcomingAt !== null;
  const isNoDateTime = !isUpcoming && !hasReminderDateOrTime(reminder);

  // 1) Soonest upcoming timed reminders at the very bottom:
  //    no-date/time -> passed -> upcoming (farthest -> soonest)
  if (mode === REMINDER_SORT_MODE.UPCOMING_BOTTOM) {
    if (isNoDateTime) return 0;
    return isUpcoming ? 2 : 1;
  }

  // 3) Keep upcoming timed reminders soonest-first, with no-date/time moved above them:
  //    no-date/time -> upcoming (soonest -> farthest) -> passed
  if (mode === REMINDER_SORT_MODE.UNSCHEDULED_TOP) {
    if (isNoDateTime) return 0;
    return isUpcoming ? 1 : 2;
  }

  // 4) Merged/hybrid reminders pinned to the very top (soonest -> farthest),
  //    followed by regular reminders (upcoming -> passed -> no-date/time)
  if (mode === REMINDER_SORT_MODE.HYBRID_TOP) {
    if (isHybridReminder(reminder)) {
      return isUpcoming ? 0 : 1;
    }
    if (isUpcoming) return 2;
    return isNoDateTime ? 4 : 3;
  }

  // 2) Soonest upcoming timed reminders at the very top:
  //    upcoming (soonest -> farthest) -> passed -> no-date/time
  if (isUpcoming) return 0;
  return isNoDateTime ? 2 : 1;
}

/**
 * Sorts reminders using the 4-step cycle pattern:
 * 1. upcoming-bottom: soonest timed reminder at the bottom
 * 2. upcoming-top: soonest timed reminder at the top
 * 3. unscheduled-top: keep soonest timed reminders at top, move no-date/time reminders above them
 * 4. hybrid-top: move merged hybrid reminders (Once-At/Weekly + Routine) to the very top
 */
export function compareRemindersByUpcomingTime(left, right, nowMs = Date.now(), sortConfig = DEFAULT_REMINDER_SORT) {
  const mode = normalizeReminderSort(sortConfig);
  const leftAt = getUpcomingDueAt(left, nowMs);
  const rightAt = getUpcomingDueAt(right, nowMs);

  const leftRank = getReminderSortBucketRank(left, leftAt, mode);
  const rightRank = getReminderSortBucketRank(right, rightAt, mode);
  if (leftRank !== rightRank) return leftRank - rightRank;

  if (leftAt !== null && rightAt !== null) {
    return mode === REMINDER_SORT_MODE.UPCOMING_BOTTOM ? rightAt - leftAt : leftAt - rightAt;
  }
  return 0;
}
