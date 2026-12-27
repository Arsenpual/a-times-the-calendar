import { activityDate } from "../../../shared/lib/date-utils.js";
import {
  MAX_OVERLAP_STACKS,
  SNAP_MINUTES,
  detectScheduleConstraintViolation
} from "../../../domains/schedule/timeline-layout.js";
import { expandRepeatOccurrences } from "./rrule-utils.js";

function isAllDayShape(item) {
  return Boolean(item?.start?.date && !item?.start?.dateTime);
}

export function overlapEntriesFromActivities(items) {
  return items.map((activity) => ({
    id: activity.id,
    title: activity.summary || activity.title || "",
    start: activityDate(activity.start),
    end: activityDate(activity.end),
    isAllDay: isAllDayShape(activity)
  }));
}

export function activitySaveCandidateEntries({ activities, existingId, activityBody }) {
  const entries = overlapEntriesFromActivities(
    activities.filter((activity) => (
      activity.id !== existingId && (!existingId || activity.recurringEventId !== existingId)
    ))
  );
  const start = activityDate(activityBody.start);
  const end = activityDate(activityBody.end);
  const isAllDay = isAllDayShape(activityBody);
  const baseId = existingId || "new-activity";

  if (!isAllDay && Array.isArray(activityBody?.recurrence) && activityBody.recurrence.length > 0) {
    const occurrences = expandRepeatOccurrences(activityBody.recurrence, start, end);
    occurrences.forEach((occ, index) => {
      entries.push({
        id: index === 0 ? baseId : `${baseId}#occ-${index}`,
        start: occ.start,
        end: occ.end,
        isAllDay: false
      });
    });
    return entries;
  }

  entries.push({
    id: baseId,
    start,
    end,
    isAllDay
  });
  return entries;
}

export function findNextAvailableDuplicateSlot({ activities, activity, limit = MAX_OVERLAP_STACKS }) {
  if (isAllDayShape(activity)) return null;
  const originalStart = activityDate(activity?.start);
  const originalEnd = activityDate(activity?.end);
  if (!(originalStart instanceof Date) || !(originalEnd instanceof Date)) return null;
  const durationMs = originalEnd.getTime() - originalStart.getTime();
  if (!(durationMs > 0)) return null;

  const dayStartMs = new Date(
    originalStart.getFullYear(),
    originalStart.getMonth(),
    originalStart.getDate(),
    0,
    0,
    0,
    0
  ).getTime();
  const dayEndMs = new Date(
    originalStart.getFullYear(),
    originalStart.getMonth(),
    originalStart.getDate() + 1,
    0,
    0,
    0,
    0
  ).getTime();
  if (durationMs > dayEndMs - dayStartMs) return null;

  const existingEntries = overlapEntriesFromActivities(activities);
  const stepMs = SNAP_MINUTES * 60000;
  const trySlot = (startMs) => {
    const endMs = startMs + durationMs;
    if (startMs < dayStartMs || endMs > dayEndMs) return null;
    const start = new Date(startMs);
    const end = new Date(endMs);
    const candidate = { id: "duplicate-activity", start, end, isAllDay: false };
    if (!detectScheduleConstraintViolation(existingEntries, [...existingEntries, candidate], limit)) {
      return {
        start: { dateTime: start.toISOString() },
        end: { dateTime: end.toISOString() }
      };
    }
    return null;
  };

  // First search forward on the same day starting right after the original activity ends.
  for (let startMs = originalEnd.getTime(); startMs + durationMs <= dayEndMs; startMs += stepMs) {
    const slot = trySlot(startMs);
    if (slot) return slot;
  }
  // If no forward slot is available on the same day, search backward before the original start.
  for (let startMs = originalStart.getTime() - stepMs; startMs >= dayStartMs; startMs -= stepMs) {
    const slot = trySlot(startMs);
    if (slot) return slot;
  }
  return null;
}

export function nextActivityCopySummary(activities, originalSummary) {
  const base = (originalSummary || "(ไม่มีชื่อ)").replace(/\s*\(copy(?:\s+\d+)?\)\s*$/, "");
  const copyPattern = new RegExp(
    `^${base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*\\(copy(?:\\s+(\\d+))?\\)$`
  );
  let highestExisting = 0;
  for (const existing of activities) {
    const match = (existing.summary || "").match(copyPattern);
    if (!match) continue;
    const copyNumber = match[1] ? parseInt(match[1], 10) : 1;
    if (copyNumber > highestExisting) highestExisting = copyNumber;
  }
  const nextNumber = highestExisting + 1;
  return nextNumber === 1 ? `${base} (copy)` : `${base} (copy ${nextNumber})`;
}

export function buildActivityDuplicateBody({ activity, summary, timeOverride = null }) {
  if (isAllDayShape(activity)) return null;
  return {
    summary,
    start: timeOverride?.start || activity.start,
    end: timeOverride?.end || activity.end
  };
}

export function buildActivityMoveBody({ activity, dateStr, savedTimeChanges = [] }) {
  const [year, month, day] = dateStr.split("-").map(Number);
  const isAllDay = Boolean(activity.start?.date && !activity.start?.dateTime);

  if (isAllDay) {
    const [startYear, startMonth, startDay] = activity.start.date.split("-").map(Number);
    const [endYear, endMonth, endDay] = (activity.end?.date || activity.start.date).split("-").map(Number);
    const oldStartDay = Date.UTC(startYear, startMonth - 1, startDay);
    const oldEndDay = Date.UTC(endYear, endMonth - 1, endDay);
    const durationDays = Math.max(1, Math.round((oldEndDay - oldStartDay) / 86400000));
    const newEnd = new Date(year, month - 1, day);
    newEnd.setDate(newEnd.getDate() + durationDays);
    const newEndDate = `${newEnd.getFullYear()}-${String(newEnd.getMonth() + 1).padStart(2, "0")}-${String(newEnd.getDate()).padStart(2, "0")}`;
    return { start: { date: dateStr }, end: { date: newEndDate } };
  }

  const savedTimes = new Map(
    savedTimeChanges.map(({ id, start, end }) => [id, { start: new Date(start), end: new Date(end) }])
  );
  const savedCurrentTime = savedTimes.get(activity.id);
  const oldStart = savedCurrentTime?.start || activityDate(activity.start);
  const oldEnd = savedCurrentTime?.end || activityDate(activity.end);
  const durationMs = oldEnd - oldStart;
  const newStart = new Date(year, month - 1, day, oldStart.getHours(), oldStart.getMinutes(), oldStart.getSeconds());
  const newEnd = new Date(newStart.getTime() + durationMs);
  return { start: { dateTime: newStart.toISOString() }, end: { dateTime: newEnd.toISOString() } };
}

export function findAvailableMoveSlotOnDay({
  activities,
  activity,
  dateStr,
  preferredBody,
  limit = MAX_OVERLAP_STACKS
}) {
  if (!preferredBody || isAllDayShape(preferredBody) || isAllDayShape(activity)) return null;
  const preferredStart = activityDate(preferredBody.start);
  const preferredEnd = activityDate(preferredBody.end);
  if (!(preferredStart instanceof Date) || !(preferredEnd instanceof Date)) return null;
  const durationMs = preferredEnd.getTime() - preferredStart.getTime();
  if (!(durationMs > 0)) return null;

  const [year, month, day] = dateStr.split("-").map(Number);
  const dayStartMs = new Date(year, month - 1, day, 0, 0, 0, 0).getTime();
  const dayEndMs = new Date(year, month - 1, day, 23, 59, 0, 0).getTime();
  const baseStartMs = preferredStart.getTime();
  const stepMs = SNAP_MINUTES * 60000;
  const maxSteps = Math.ceil((24 * 60) / SNAP_MINUTES);
  const existingEntries = overlapEntriesFromActivities(activities);

  for (let step = 1; step <= maxSteps; step += 1) {
    for (const dir of [1, -1]) {
      const startMs = baseStartMs + dir * step * stepMs;
      const endMs = startMs + durationMs;
      if (startMs < dayStartMs || endMs > dayEndMs + 60000) continue;
      const candidateBody = {
        start: { dateTime: new Date(startMs).toISOString() },
        end: { dateTime: new Date(endMs).toISOString() }
      };
      const candidateEntries = activitySaveCandidateEntries({
        activities,
        existingId: activity.id,
        activityBody: candidateBody
      });
      if (!detectScheduleConstraintViolation(existingEntries, candidateEntries, limit)) {
        return candidateBody;
      }
    }
  }
  return null;
}
