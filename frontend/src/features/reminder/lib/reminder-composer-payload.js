import { REMINDER_TYPE } from "./reminder-due-logic.js";

export function buildReminderBase({ draft, editingId, existingReminder }) {
  return {
    id: editingId || `reminder-${Date.now()}`,
    title: draft.title,
    type: draft.type,
    enabled: existingReminder ? existingReminder.enabled : true,
    groupId: draft.groupId ?? null,
    cozyRoom: draft.type === REMINDER_TYPE.WEEKLY ? (draft.cozyRoom ?? null) : null
  };
}

export function applyReminderTypeFields(reminder, { draft, editingId, existingReminder, defaultLineColor }) {
  if (draft.type === REMINDER_TYPE.INTERVAL) {
    reminder.amount = parseInt(draft.amount, 10) || 30; reminder.unit = draft.unit;
    reminder.windowStart = !draft.runAllDay && draft.windowStart && draft.windowEnd ? draft.windowStart : null;
    reminder.windowEnd = !draft.runAllDay && draft.windowStart && draft.windowEnd ? draft.windowEnd : null;
  } else if (draft.type === REMINDER_TYPE.WEEKLY) {
    reminder.days = Array.isArray(draft.days) && draft.days.length > 0 ? draft.days : [1, 3, 5];
    reminder.times = [...new Set((draft.times || [draft.time]).filter(Boolean))].sort();
    if (reminder.times.length === 0) reminder.times = ["08:00"];
    reminder.time = reminder.times[0];
  } else if (draft.type === REMINDER_TYPE.EVENT_ANCHORED) {
    reminder.eventName = draft.eventName || "เหตุการณ์หลัก"; reminder.afterAmount = parseInt(draft.afterAmount, 10) || 1; reminder.afterUnit = draft.afterUnit; reminder.lastTriggeredAt = null; reminder.enabled = false;
  } else if (draft.type === REMINDER_TYPE.ROUTINE) {
    reminder.steps = draft.routineSteps.split(",").map((s) => s.trim()).filter(Boolean); reminder.currentIndex = 0;
  } else if (draft.type === REMINDER_TYPE.ONCE_AT) {
    reminder.atMs = new Date(`${draft.atDate}T${draft.atTime}:00`).getTime();
  } else if (draft.type === REMINDER_TYPE.COUNTDOWN) {
    reminder.durationMs = (parseInt(draft.countdownMinutes, 10) || 20) * 60000; reminder.startedAt = Date.now(); reminder.lineColor = draft.lineColor || defaultLineColor;
  } else if (draft.type === REMINDER_TYPE.STOPWATCH) {
    reminder.lineColor = draft.lineColor || defaultLineColor;
    reminder.accumulatedMs = editingId ? existingReminder?.accumulatedMs || 0 : 0;
    reminder.startedAt = editingId ? existingReminder?.startedAt || null : null;
    reminder.enabled = editingId ? existingReminder?.enabled || false : false;
  }

  // The temporary Countdown/Stopwatch is derived at runtime; only its
  // durations are stored on the parent reminder.
  const toSessionMinutes = (enabled, amount, unit) => {
    if (!enabled) return null;
    const value = Math.max(1, Math.min(1440, parseInt(amount, 10) || 1));
    return unit === "hours" ? Math.min(1440, value * 60) : value;
  };
  const supportsSession = draft.type === REMINDER_TYPE.WEEKLY ||
    draft.type === REMINDER_TYPE.ONCE_AT;
  reminder.eventAnchorCountdownMinutes = supportsSession
    ? toSessionMinutes(draft.eventAnchorCountdownEnabled, draft.eventAnchorCountdownAmount, draft.eventAnchorCountdownUnit)
    : null;
  reminder.eventAnchorStopwatchMinutes = supportsSession
    ? toSessionMinutes(draft.eventAnchorStopwatchEnabled, draft.eventAnchorStopwatchAmount, draft.eventAnchorStopwatchUnit)
    : null;
  reminder.eventAnchorCountdownTitle = reminder.eventAnchorCountdownMinutes ? draft.eventAnchorCountdownTitle.trim() : null;
  reminder.eventAnchorStopwatchTitle = reminder.eventAnchorStopwatchMinutes ? draft.eventAnchorStopwatchTitle.trim() : null;
  return reminder;
}
