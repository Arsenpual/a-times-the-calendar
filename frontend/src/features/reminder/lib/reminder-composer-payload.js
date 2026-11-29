import { REMINDER_TYPE } from "./reminder-due-logic.js";

export function buildReminderBase({ draft, editingId, existingReminder }) {
  return {
    id: editingId || `reminder-${Date.now()}`,
    title: draft.title,
    type: REMINDER_TYPE.WEEKLY,
    enabled: existingReminder ? existingReminder.enabled : true,
    groupId: draft.groupId ?? null,
    cozyRoom: draft.cozyRoom ?? null
  };
}

export function applyReminderTypeFields(reminder, { draft }) {
  reminder.type = REMINDER_TYPE.WEEKLY;
  reminder.days = Array.isArray(draft.days) && draft.days.length > 0 ? draft.days : [1, 3, 5];
  reminder.times = [...new Set((draft.times || [draft.time]).filter(Boolean))].sort();
  if (reminder.times.length === 0) reminder.times = ["08:00"];
  reminder.time = reminder.times[0];

  // The temporary Countdown/Stopwatch is derived at runtime; only its
  // durations are stored on the parent weekly reminder.
  const toSessionMinutes = (enabled, amount, unit) => {
    if (!enabled) return null;
    const value = Math.max(1, Math.min(1440, parseInt(amount, 10) || 1));
    return unit === "hours" ? Math.min(1440, value * 60) : value;
  };
  reminder.eventAnchorCountdownMinutes = toSessionMinutes(
    draft.eventAnchorCountdownEnabled,
    draft.eventAnchorCountdownAmount,
    draft.eventAnchorCountdownUnit
  );
  reminder.eventAnchorStopwatchMinutes = toSessionMinutes(
    draft.eventAnchorStopwatchEnabled,
    draft.eventAnchorStopwatchAmount,
    draft.eventAnchorStopwatchUnit
  );
  reminder.eventAnchorCountdownTitle = reminder.eventAnchorCountdownMinutes ? draft.eventAnchorCountdownTitle.trim() : null;
  reminder.eventAnchorStopwatchTitle = reminder.eventAnchorStopwatchMinutes ? draft.eventAnchorStopwatchTitle.trim() : null;
  return reminder;
}
