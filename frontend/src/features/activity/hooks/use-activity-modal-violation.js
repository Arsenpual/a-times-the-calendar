import { useMemo } from "react";
import { countRepeatOccurrences, MIN_REPEAT_OCCURRENCES } from "../lib/rrule-utils.js";
import { buildActivityCalendarBody, computeActivityStartEnd } from "../lib/activity-modal-logic.js";
import {
  detectScheduleConstraintDetail,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
import {
  activitySaveCandidateEntries,
  overlapEntriesFromActivities
} from "../lib/activity-mutation-logic.js";

export function useActivityModalScheduleViolation({
  open,
  date,
  endDate,
  startTime,
  endTime,
  repeat,
  repeatDirty,
  title,
  notes,
  activities,
  archivedActivityIds,
  isSeries,
  isEditing,
  recurrenceEditable,
  initialActivity
}) {
  const liveScheduleViolationMessage = useMemo(() => {
    if (!open || !date || !startTime || !endTime) return "";
    const effectiveEndDate = endDate || date;
    if (effectiveEndDate < date) return "";
    if (repeat.mode === "custom" && repeat.freq === "WEEKLY" && repeat.byDay.length === 0) return "";
    if (repeat.mode === "custom" && repeat.end === "until" && !repeat.until) return "";
    const activeActivities = Array.isArray(activities)
      ? activities.filter((item) => !archivedActivityIds?.has?.(item.id))
      : [];
    if (activeActivities.length === 0) return "";
    const { start: durationStart, end: durationEnd } = computeActivityStartEnd({
      date,
      startTime,
      endDate: effectiveEndDate,
      endTime,
      repeat
    });
    if (!(durationStart instanceof Date) || !(durationEnd instanceof Date) || Number.isNaN(durationStart.getTime()) || Number.isNaN(durationEnd.getTime()) || durationEnd <= durationStart) {
      return "";
    }
    const willRemainRecurring = repeat.mode === "custom" && countRepeatOccurrences(repeat, durationStart) >= MIN_REPEAT_OCCURRENCES;
    const shouldResetSeries = Boolean(isSeries && isEditing && recurrenceEditable && willRemainRecurring);
    const builtBody = buildActivityCalendarBody({
      title,
      notes,
      isAllDay: false,
      date,
      endDate: effectiveEndDate,
      startTime,
      endTime,
      recurrenceEditable,
      repeat,
      repeatDirty,
      isEditing,
      resetSeriesExceptions: shouldResetSeries,
      initialRecurrence: initialActivity?.recurrence
    });
    const targetExistingId = initialActivity?.isStagedDuplicate ? null : (initialActivity?.id || null);
    const candidateBody = {
      start: { dateTime: durationStart.toISOString() },
      end: { dateTime: durationEnd.toISOString() },
      ...(builtBody.recurrence ? { recurrence: builtBody.recurrence } : {})
    };
    const rawViolation = detectScheduleConstraintDetail(
      overlapEntriesFromActivities(activeActivities),
      activitySaveCandidateEntries({
        activities: activeActivities,
        existingId: targetExistingId,
        activityBody: candidateBody
      })
    );
    if (!rawViolation) return "";
    let violation = rawViolation;
    if (targetExistingId && rawViolation.at instanceof Date) {
      const unrelatedEntries = overlapEntriesFromActivities(
        activeActivities.filter((item) => item.id !== targetExistingId && item.recurringEventId !== targetExistingId)
      );
      const atMs = rawViolation.at.getTime();
      const atBucket = Math.floor(atMs / 60000);
      const unrelatedTitles = [];
      for (const entry of unrelatedEntries) {
        if (entry?.isAllDay) continue;
        const s = entry?.start instanceof Date ? entry.start.getTime() : NaN;
        const e = entry?.end instanceof Date ? entry.end.getTime() : NaN;
        if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;
        const matches = rawViolation.rule === "same-start-time"
          ? Math.floor(s / 60000) === atBucket
          : s <= atMs && e > atMs;
        const label = String(entry.title || "").trim();
        if (matches && label && !unrelatedTitles.includes(label)) {
          unrelatedTitles.push(label);
          if (unrelatedTitles.length >= 3) break;
        }
      }
      if (unrelatedTitles.length > 0) {
        violation = { ...rawViolation, conflictingTitles: unrelatedTitles };
      }
    }
    return formatScheduleConstraintError(violation, "ตรวจพบข้อขัดแย้ง");
  }, [
    open,
    date,
    endDate,
    startTime,
    endTime,
    repeat,
    repeatDirty,
    title,
    notes,
    activities,
    archivedActivityIds,
    isSeries,
    isEditing,
    recurrenceEditable,
    initialActivity
  ]);
  return liveScheduleViolationMessage;
}
