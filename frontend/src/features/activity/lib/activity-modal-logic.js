import { combineDateAndTime, toDateInputValue } from "../../../shared/lib/date-utils.js";
import {
  alignStartToRepeatRule,
  buildRRule,
  countRepeatOccurrences,
  mergeRecurrenceWithPreservedLines,
  MIN_REPEAT_OCCURRENCES
} from "./rrule-utils.js";

export function normalizeActivityRepeatState(state, maxRepeatCount) {
  if (state.end === "never") {
    return { ...state, end: "count", count: Math.min(state.count || 12, maxRepeatCount) };
  }
  if (state.end === "count" && state.count > maxRepeatCount) {
    return { ...state, count: maxRepeatCount };
  }
  return state;
}

export function activityDateTimeValue(dateValue, timeValue) {
  return dateValue && timeValue ? `${dateValue}T${timeValue}` : "";
}

export function activityDatePlusDays(dateValue, amount) {
  if (!dateValue) return "";
  const next = new Date(`${dateValue}T12:00:00`);
  next.setDate(next.getDate() + amount);
  return toDateInputValue(next);
}

export function canonicalAllDayDate(dateValue) {
  const match = String(dateValue || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const [, year, month, day] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day), 12, 0, 0, 0);
  return Number.isNaN(parsed.getTime()) || toDateInputValue(parsed) !== dateValue ? "" : dateValue;
}

export function computeActivityStartEnd({ date, startTime, endDate, endTime, repeat = null }) {
  const rawStart = combineDateAndTime(date, startTime);
  let rawEnd = combineDateAndTime(endDate, endTime);
  if (rawEnd <= rawStart && endDate === date) {
    rawEnd = new Date(rawEnd.getTime() + 24 * 60 * 60000);
  }
  if (!repeat || repeat.mode !== "custom" || countRepeatOccurrences(repeat, rawStart) < MIN_REPEAT_OCCURRENCES) {
    return { start: rawStart, end: rawEnd };
  }
  const durationMs = rawEnd.getTime() - rawStart.getTime();
  const alignedStart = alignStartToRepeatRule(repeat, rawStart);
  const alignedEnd = new Date(alignedStart.getTime() + durationMs);
  return { start: alignedStart, end: alignedEnd };
}

function applyRecurrenceToBody({
  body,
  recurrenceEditable,
  repeat,
  isEditing,
  initialRecurrence,
  resetSeriesExceptions = false,
  startDate,
  isAllDay
}) {
  if (!recurrenceEditable) return;
  const rrule = buildRRule(repeat, startDate, { isAllDay });
  if (rrule) {
    body.recurrence = resetSeriesExceptions
      ? [rrule]
      : mergeRecurrenceWithPreservedLines(rrule, initialRecurrence);
  } else if (isEditing && initialRecurrence?.length && !resetSeriesExceptions) {
    body.recurrence = [];
  }
}

export function buildActivityCalendarBody({
  title,
  notes,
  isAllDay,
  date,
  endDate,
  startTime,
  endTime,
  recurrenceEditable,
  repeat,
  isEditing,
  initialRecurrence,
  resetSeriesExceptions = false,
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone
}) {
  const body = {
    summary: title.trim() || "(ไม่มีชื่อ)",
    description: notes.trim() || null
  };

  if (isAllDay) {
    let startDate = canonicalAllDayDate(date);
    let endDateExclusive = canonicalAllDayDate(endDate);
    if (repeat?.mode === "custom" && startDate && endDateExclusive) {
      const rawStart = combineDateAndTime(startDate, "00:00");
      const rawEnd = combineDateAndTime(endDateExclusive, "00:00");
      if (countRepeatOccurrences(repeat, rawStart) >= MIN_REPEAT_OCCURRENCES) {
        const durationDays = Math.max(1, Math.round((rawEnd.getTime() - rawStart.getTime()) / 86400000));
        const alignedStart = alignStartToRepeatRule(repeat, rawStart);
        startDate = toDateInputValue(alignedStart);
        endDateExclusive = activityDatePlusDays(startDate, durationDays);
      }
    }
    body.start = { date: startDate };
    body.end = { date: endDateExclusive };
    applyRecurrenceToBody({
      body,
      recurrenceEditable,
      repeat,
      isEditing,
      initialRecurrence,
      resetSeriesExceptions,
      startDate: combineDateAndTime(startDate, "00:00"),
      isAllDay: true
    });
    return body;
  }

  const { start, end } = computeActivityStartEnd({ date, startTime, endDate, endTime, repeat });
  body.start = { dateTime: start.toISOString(), timeZone };
  body.end = { dateTime: end.toISOString(), timeZone };

  applyRecurrenceToBody({
    body,
    recurrenceEditable,
    repeat,
    isEditing,
    initialRecurrence,
    resetSeriesExceptions,
    startDate: start,
    isAllDay: false
  });

  return body;
}
