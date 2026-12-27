import {
  countRepeatOccurrences,
  MIN_REPEAT_OCCURRENCES
} from "../lib/rrule-utils.js";
import {
  buildActivityCalendarBody,
  computeActivityStartEnd
} from "../lib/activity-modal-logic.js";
import {
  MAX_ACTIVITY_SHEETS,
  defaultAttachmentLinkTitle,
  normalizeGoogleSheetUrl
} from "../lib/google-sheet-links.js";
import { normalizeActivityBuffer } from "../../../domains/schedule/activity-buffer.js";
import {
  detectScheduleConstraintDetail,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
import {
  activitySaveCandidateEntries,
  overlapEntriesFromActivities
} from "../lib/activity-mutation-logic.js";

const TAGS_MAX_COUNT = 20;

export function useActivityModalSubmit({
  activities,
  archivedActivityIds,
  title,
  setTitle,
  date,
  endDate,
  setEndDate,
  startTime,
  setStartTime,
  endTime,
  setEndTime,
  tags,
  setTags,
  repeat,
  repeatDirty,
  notes,
  isEditing,
  isSeries,
  recurrenceEditable,
  initialActivity,
  overnightWarningAcknowledged,
  setOvernightWarningAcknowledged,
  setFormError,
  setSaving,
  saving,
  sheets,
  sheetUrlDraft,
  sheetTitleDraft,
  categoryId,
  bufferBeforeMinutes,
  bufferAfterMinutes,
  onSave,
  onClose,
  quickParsed,
  onEditSeries,
  switchingToSeries,
  setSwitchingToSeries,
  isReadOnlySharedPreview,
  confirmingDelete,
  setConfirmingDelete,
  onDeleteSeries,
  onDelete
}) {
  const submitActivity = async (overrides = {}) => {
    const effectiveTitle = overrides.title !== undefined ? overrides.title : title;
    const effectiveDate = overrides.date !== undefined ? overrides.date : date;
    const effectiveEndDate = overrides.endDate !== undefined ? overrides.endDate : (endDate || effectiveDate);
    const effectiveStartTime = overrides.startTime !== undefined ? overrides.startTime : startTime;
    const effectiveEndTime = overrides.endTime !== undefined ? overrides.endTime : endTime;
    const effectiveTags = overrides.tags !== undefined ? overrides.tags : tags;

    if (!effectiveDate || !effectiveEndDate) {
      setFormError("กรุณาระบุวันเริ่มและวันสิ้นสุด");
      return;
    }
    if (!effectiveStartTime || !effectiveEndTime) {
      setFormError("กรุณาระบุเวลาเริ่มและเวลาสิ้นสุด");
      return;
    }
    if (effectiveEndDate < effectiveDate) {
      setFormError("วันที่สิ้นสุดต้องไม่ก่อนวันที่เริ่ม");
      return;
    }
    if (repeat.mode === "custom" && repeat.freq === "WEEKLY" && repeat.byDay.length === 0) {
      setFormError("เลือกอย่างน้อย 1 วันสำหรับกิจกรรมที่ทำซ้ำทุกสัปดาห์");
      return;
    }
    if (repeat.mode === "custom" && repeat.end === "until" && !repeat.until) {
      setFormError("กรุณาระบุวันที่สิ้นสุดการทำซ้ำ");
      return;
    }

    const { start: durationStart, end: durationEnd } = computeActivityStartEnd({
      date: effectiveDate,
      startTime: effectiveStartTime,
      endDate: effectiveEndDate,
      endTime: effectiveEndTime,
      repeat
    });

    const willRemainRecurring = repeat.mode === "custom" && countRepeatOccurrences(repeat, durationStart) >= MIN_REPEAT_OCCURRENCES;
    const shouldResetSeries = Boolean(isSeries && isEditing && recurrenceEditable && willRemainRecurring);

    const builtBody = buildActivityCalendarBody({
      title: effectiveTitle,
      notes,
      isAllDay: false,
      date: effectiveDate,
      endDate: effectiveEndDate,
      startTime: effectiveStartTime,
      endTime: effectiveEndTime,
      recurrenceEditable,
      repeat,
      repeatDirty,
      isEditing,
      resetSeriesExceptions: shouldResetSeries,
      initialRecurrence: initialActivity?.recurrence
    });

    const activeActivities = Array.isArray(activities)
      ? activities.filter((item) => !archivedActivityIds?.has?.(item.id))
      : [];
    const candidateBody = {
      start: { dateTime: durationStart.toISOString() },
      end: { dateTime: durationEnd.toISOString() },
      ...(builtBody.recurrence ? { recurrence: builtBody.recurrence } : {})
    };
    const scheduleViolation = detectScheduleConstraintDetail(
      overlapEntriesFromActivities(activeActivities),
      activitySaveCandidateEntries({
        activities: activeActivities,
        existingId: initialActivity?.isStagedDuplicate ? null : (initialActivity?.id || null),
        activityBody: candidateBody
      })
    );
    if (scheduleViolation) {
      setFormError(formatScheduleConstraintError(scheduleViolation, "บันทึกไม่ได้"));
      return;
    }

    const durationHours = (durationEnd - durationStart) / 3600000;
    if (durationHours > 18 && !overnightWarningAcknowledged) {
      setFormError(
        `กิจกรรมนี้ยาว ${durationHours.toFixed(1)} ชั่วโมง (ข้ามเที่ยงคืนไปจบวันถัดไป) — ถ้าตั้งใจแบบนี้ กดบันทึกอีกครั้งเพื่อยืนยัน`
      );
      setOvernightWarningAcknowledged(true);
      return;
    }

    setSaving(true);
    setFormError(null);

    const finalSheets = [...sheets];
    const pendingSheetUrl = normalizeGoogleSheetUrl(sheetUrlDraft);
    if (
      pendingSheetUrl &&
      finalSheets.length < MAX_ACTIVITY_SHEETS &&
      !finalSheets.some((item) => item.url === pendingSheetUrl)
    ) {
      finalSheets.push({
        url: pendingSheetUrl,
        title: sheetTitleDraft.trim() || defaultAttachmentLinkTitle(pendingSheetUrl)
      });
    }

    try {
      await onSave({
        activityBody: builtBody,
        categoryId: categoryId || null,
        tags: effectiveTags,
        sheets: finalSheets,
        buffer: normalizeActivityBuffer({
          beforeMinutes: bufferBeforeMinutes,
          afterMinutes: bufferAfterMinutes
        }),
        existingId: initialActivity?.id || null,
        resetSeriesExceptions: shouldResetSeries,
        knownUpdated: initialActivity?.updated || null
      });
      onClose();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickEnter = () => {
    const overrides = {};
    if (quickParsed.tags.length > 0 || quickParsed.time) {
      overrides.title = quickParsed.title || title;
      setTitle(overrides.title);
    }
    if (quickParsed.tags.length > 0) {
      const merged = [...tags];
      for (const t of quickParsed.tags) {
        if (merged.length >= TAGS_MAX_COUNT) break;
        if (!merged.some((existing) => existing.toLowerCase() === t.toLowerCase())) {
          merged.push(t);
        }
      }
      overrides.tags = merged;
      setTags(merged);
    }
    if (quickParsed.time) {
      overrides.startTime = quickParsed.time.startTime;
      overrides.endTime = quickParsed.time.endTime;
      overrides.endDate = date;
      setStartTime(quickParsed.time.startTime);
      setEndTime(quickParsed.time.endTime);
      if (date) setEndDate(date);
    }
    submitActivity(overrides);
  };

  const handleFormSubmit = (event) => {
    event.preventDefault();
    submitActivity();
  };

  const handleSwitchToSeriesEdit = async () => {
    if (!onEditSeries || !initialActivity || switchingToSeries || saving) return;
    setSwitchingToSeries(true);
    setFormError(null);
    try {
      await onEditSeries(initialActivity);
    } catch (err) {
      setFormError(err?.message || "โหลดข้อมูลชุดกิจกรรมไม่สำเร็จ");
    } finally {
      setSwitchingToSeries(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!initialActivity || isReadOnlySharedPreview) return;
    if (!confirmingDelete) {
      setConfirmingDelete(true);
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      if (isSeries && onDeleteSeries) {
        await onDeleteSeries(initialActivity.id);
      } else {
        await onDelete(initialActivity.id);
      }
      onClose();
    } catch (err) {
      setFormError(err.message);
      setSaving(false);
      setConfirmingDelete(false);
    }
  };

  return {
    submitActivity,
    handleQuickEnter,
    handleFormSubmit,
    handleSwitchToSeriesEdit,
    handleDeleteClick
  };
}
