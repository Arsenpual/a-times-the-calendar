import { intervalScheduleMinutes } from "./interval-schedule.js";
import { minutesFromHHMM } from './reminder-due-logic.js';

export function localDateKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Shared by the date view, live timeline and PNG; no changes to due state.
export function reminderSlotsOnDate(reminder, date) {
  const key = localDateKey(date);
  const at = (timestamp) => {
    if (!Number.isFinite(timestamp)) return [];
    const value = new Date(timestamp);
    return localDateKey(value) === key ? [value.getHours() * 60 + value.getMinutes()] : [];
  };
  if (reminder?.isActivityBuffer && Number.isFinite(reminder.bufferStartMs) && Number.isFinite(reminder.bufferEndMs)) {
    const dayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).getTime();
    const dayEnd = dayStart + 86_400_000;
    if (reminder.bufferStartMs < dayEnd && reminder.bufferEndMs > dayStart) {
      const clampedStart = Math.max(reminder.bufferStartMs, dayStart);
      const value = new Date(clampedStart);
      return [value.getHours() * 60 + value.getMinutes()];
    }
    return [];
  }
  if (Number.isFinite(reminder.snoozedUntil) && reminder.snoozedUntil === reminder.nextDueAt) return at(reminder.nextDueAt);
  switch (reminder.type) {
    case 'weekly':
      return reminder.days?.includes(date.getDay())
        ? [...new Set((reminder.times?.length ? reminder.times : [reminder.time]).filter(Boolean).map(minutesFromHHMM))] : [];
    case 'interval': return intervalScheduleMinutes(reminder);
    case 'once-at': return at(reminder.atMs);
    case 'countdown': return at(reminder.startedAt ? reminder.startedAt + reminder.durationMs : null);
    case 'stopwatch': return [];
    case 'event-anchored': return at(reminder.nextDueAt);
    default: return [];
  }
}
