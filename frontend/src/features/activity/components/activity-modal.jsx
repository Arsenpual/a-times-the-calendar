import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  toDateInputValue,
  toTimeInputValue,
  combineDateAndTime,
  activityDate
} from "../../../shared/lib/date-utils.js";
import {
  defaultRepeatState,
  parseRRule,
  isRuleEditable,
  describeRepeat,
  countRepeatOccurrences,
  expandRepeatOccurrences,
  resolveDailyOnOff,
  RRULE_WEEKDAYS,
  MAX_REPEAT_OCCURRENCES,
  MIN_REPEAT_OCCURRENCES,
  MAX_DAILY_ON_OFF_DAYS,
  MAX_DAILY_OFF_DAYS,
  maxRepeatUntil
} from "../lib/rrule-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  activityDatePlusDays,
  buildActivityCalendarBody,
  computeActivityStartEnd,
  normalizeActivityRepeatState
} from "../lib/activity-modal-logic.js";
import {
  detectScheduleConstraintDetail,
  formatScheduleConstraintError,
  isReminderModeSuggestedError
} from "../../../domains/schedule/timeline-layout.js";
import {
  activitySaveCandidateEntries,
  overlapEntriesFromActivities
} from "../lib/activity-mutation-logic.js";
import {
  extractDayBusyBlocks,
  minutesToTime,
  parseQuickActivityTitle,
  timeToMinutes
} from "../lib/quick-activity-parser.js";
import ActivityModalFormBody from "./activity-modal-form-body.jsx";
import ActivityModalShell, {
  computeAddButtonPopAnchor,
  computeCategoryMenuPosition,
  getFullscreenPortalTarget
} from "./activity-modal-shell.jsx";
import { useActivityModalSubmit } from "../hooks/use-activity-modal-submit.js";
import { CATEGORY_COLOR_SWATCHES } from "./activity-modal-sections.jsx";
import { useActivityModalScheduleViolation } from "../hooks/use-activity-modal-violation.js";
import {
  MAX_ACTIVITY_SHEETS,
  defaultAttachmentLinkTitle,
  normalizeGoogleSheetUrl
} from "../lib/google-sheet-links.js";
import {
  combineBufferDuration,
  formatBufferDuration,
  getActivityBufferForId,
  hasActivityBuffer,
  MAX_ACTIVITY_BUFFER_DAYS,
  normalizeActivityBuffer,
  splitBufferMinutes
} from "../../../domains/schedule/activity-buffer.js";

const MAX_REPEAT_COUNT = MAX_REPEAT_OCCURRENCES;

function daysBetweenDateStrings(startStr, endStr) {
  if (!startStr || !endStr) return 0;
  const start = new Date(`${startStr}T12:00:00`);
  const end = new Date(`${endStr}T12:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

/**
 * Hybrid Add/Edit Activity Modal for Activity Mode:
 * - Compact Quick Popover ("pop") with progressive disclosure chips (+ Tag, + ทำซ้ำ, + Sheet, + โน้ต)
 *   and inline quick-entry parser (e.g. "ประชุมทีม 10-11 #งาน" + Enter).
 * - Expandable Drawer ("full") with all fields on the left and an interactive 24-hour day timeline
 *   on the right showing real existing activities on the selected date.
 */
export default function ActivityModal({
  open,
  defaultDate,
  defaultEnd,
  defaultTitle = "",
  initialDraft = null,
  initialWarning = "",
  missingFields = [],
  initialActivity,
  isSeries = false,
  activities,
  archivedActivityIds = new Set(),
  categories,
  activityCategoryMap,
  activityTagMap,
  activitySheetMap = {},
  activityBufferMap = {},
  onCreateCategory,
  onUpdateCategoryColor,
  onDeleteCategory,
  onSave,
  onDelete,
  onEditSeries = null,
  onDeleteSeries = null,
  onSwitchToReminderMode,
  onSyncGoogleCalendar = null,
  googleCalendarSyncing = false,
  isGuest = false,
  onImportSharedToLocal = null,
  onClose
}) {
  const isEditing = Boolean(initialActivity);
  const isReadOnlySharedPreview = Boolean(initialActivity?.isSharedPreview);
  const isBufferMuted = Boolean(isGuest);

  const initialStart = (initialActivity
    ? (activityDate(initialActivity.start) || (initialActivity.start instanceof Date && !Number.isNaN(initialActivity.start.getTime()) ? initialActivity.start : null))
    : initialDraft?.startLocal
      ? new Date(initialDraft.startLocal)
      : null) || defaultDate || new Date();
  const initialEnd = (initialActivity
    ? (activityDate(initialActivity.end) || (initialActivity.end instanceof Date && !Number.isNaN(initialActivity.end.getTime()) ? initialActivity.end : null))
    : initialDraft?.endLocal
      ? new Date(initialDraft.endLocal)
      : null) || defaultEnd || new Date(initialStart.getTime() + 60 * 60000);

  const initDate = missingFields.includes("start") ? "" : toDateInputValue(initialStart);
  const initEndDate = missingFields.includes("end") ? "" : toDateInputValue(initialEnd);
  const initStartTime = missingFields.includes("start") ? "" : toTimeInputValue(initialStart);
  const initEndTime = missingFields.includes("end") ? "" : toTimeInputValue(initialEnd);

  const [title, setTitle] = useState(initialActivity?.summary || initialDraft?.title || defaultTitle);
  const [date, setDate] = useState(initDate);
  const [endDate, setEndDate] = useState(
    // Normalize simple overnight (next day with endTime <= startTime) to endDate === date
    // so the single-date input + overnight indicator work consistently with computeActivityStartEnd.
    initDate && initEndDate && initStartTime && initEndTime &&
    daysBetweenDateStrings(initDate, initEndDate) === 1 && initEndTime <= initStartTime
      ? initDate
      : initEndDate
  );
  const [startTime, setStartTime] = useState(initStartTime);
  const [endTime, setEndTime] = useState(initEndTime);

  const [categoryId, setCategoryId] = useState(
    (initialActivity && activityCategoryMap[normalizeActivityId(initialActivity.id)]) ||
    initialActivity?.categoryId ||
    categories.find((category) => category.name === initialDraft?.categoryName)?.id ||
    ""
  );

  const initialTags =
    (initialActivity && activityTagMap?.[normalizeActivityId(initialActivity.id)]) ||
    (Array.isArray(initialActivity?.tags) ? initialActivity.tags : null) ||
    initialDraft?.tags ||
    [];
  const [tags, setTags] = useState(initialTags);
  const [tagDraft, setTagDraft] = useState("");

  const initialSheets =
    (initialActivity && Array.isArray(activitySheetMap?.[initialActivity.id]))
      ? activitySheetMap[initialActivity.id].map((item) => ({ url: item.url, title: item.title }))
      : (Array.isArray(initialActivity?.sheets)
        ? initialActivity.sheets.map((item) => ({ url: item.url, title: item.title }))
        : []);
  const [sheets, setSheets] = useState(initialSheets);
  const [sheetUrlDraft, setSheetUrlDraft] = useState("");
  const [sheetTitleDraft, setSheetTitleDraft] = useState("");

  const initialBuffer = initialActivity
    ? getActivityBufferForId(activityBufferMap, initialActivity.id)
    : { beforeMinutes: 0, afterMinutes: 0 };
  const [bufferBeforeMinutes, setBufferBeforeMinutes] = useState(initialBuffer.beforeMinutes);
  const [bufferAfterMinutes, setBufferAfterMinutes] = useState(initialBuffer.afterMinutes);

  const TAG_MAX_LENGTH = 40;
  const TAGS_MAX_COUNT = 20;

  const isSingleOccurrenceEdit = Boolean(
    isEditing && !isSeries && initialActivity?.recurringEventId && initialActivity.id !== initialActivity.recurringEventId
  );
  const recurrenceEditable = !isSingleOccurrenceEdit && (!isEditing || isRuleEditable(initialActivity.recurrence));
  const rawInitialRepeat = isEditing
    ? parseRRule(initialActivity.recurrence, initialStart)
    : defaultRepeatState(initialStart);
  const wasUnlimitedRepeat =
    isEditing &&
    (rawInitialRepeat.end === "never" || (rawInitialRepeat.end === "count" && rawInitialRepeat.count > MAX_REPEAT_COUNT));
  const [repeat, setRepeat] = useState(() => normalizeActivityRepeatState(rawInitialRepeat, MAX_REPEAT_COUNT));
  const [repeatDirty, setRepeatDirty] = useState(!isEditing);

  const [notes, setNotes] = useState(initialActivity?.description || initialDraft?.notes || "");

  // Hybrid presentation state:
  // New activities open in compact Quick Popover ("pop"); editing or fixing incomplete drafts
  // opens in the expanded Drawer ("full") with the interactive 24-hour timeline.
  const [viewMode, setViewMode] = useState(() => (
    isEditing || initialWarning || missingFields.length > 0 ? "full" : "pop"
  ));

  const [shown, setShown] = useState(() => ({
    tag: initialTags.length > 0,
    repeat: rawInitialRepeat.mode !== "none" || isSeries || isSingleOccurrenceEdit,
    buffer: hasActivityBuffer(initialBuffer),
    sheet: initialSheets.length > 0,
    memo: Boolean(initialActivity?.description || initialDraft?.notes)
  }));

  const [creatingCategory, setCreatingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryColor, setNewCategoryColor] = useState(CATEGORY_COLOR_SWATCHES[0]);
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryError, setCategoryError] = useState(null);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categoryMenuPos, setCategoryMenuPos] = useState(null);
  const [deletingCategoryId, setDeletingCategoryId] = useState(null);
  const [confirmDeleteCategoryId, setConfirmDeleteCategoryId] = useState(null);
  const categoryFieldRef = useRef(null);
  const categoryMenuRef = useRef(null);

  const [saving, setSaving] = useState(false);
  const [switchingToSeries, setSwitchingToSeries] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [formError, setFormError] = useState(initialWarning || null);
  const [remainingRequiredFields, setRemainingRequiredFields] = useState(missingFields);
  const [editingTimesCleared, setEditingTimesCleared] = useState(false);
  const [overnightWarningAcknowledged, setOvernightWarningAcknowledged] = useState(false);

  const updateRepeat = (updater) => {
    setRepeatDirty(true);
    setRepeat(updater);
  };

  const repeatMaximumUntil = useMemo(
    () => maxRepeatUntil(repeat, combineDateAndTime(date, startTime || "00:00")),
    [repeat, date, startTime]
  );

  const liveScheduleViolationMessage = useActivityModalScheduleViolation({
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
  });

  useEffect(() => {
    setOvernightWarningAcknowledged(false);
  }, [date, endDate, startTime, endTime]);

  useEffect(() => {
    if (!categoryDropdownOpen) return undefined;
    const syncMenuPos = () => {
      setCategoryMenuPos(computeCategoryMenuPosition(categoryFieldRef.current));
    };
    const handleClickOutside = (event) => {
      const target = event.target;
      if (categoryFieldRef.current?.contains(target)) return;
      if (categoryMenuRef.current?.contains(target)) return;
      setCategoryDropdownOpen(false);
      setConfirmDeleteCategoryId(null);
    };
    syncMenuPos();
    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("resize", syncMenuPos);
    window.addEventListener("scroll", syncMenuPos, true);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("resize", syncMenuPos);
      window.removeEventListener("scroll", syncMenuPos, true);
    };
  }, [categoryDropdownOpen, viewMode]);

  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (categoryDropdownOpen) {
          setCategoryDropdownOpen(false);
          setConfirmDeleteCategoryId(null);
          return;
        }
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose, categoryDropdownOpen]);

  const [fullscreenTarget, setFullscreenTarget] = useState(getFullscreenPortalTarget);
  const [popAnchor, setPopAnchor] = useState(() => computeAddButtonPopAnchor(getFullscreenPortalTarget()));
  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const syncFullscreenTarget = () => setFullscreenTarget(getFullscreenPortalTarget());
    syncFullscreenTarget();
    document.addEventListener("fullscreenchange", syncFullscreenTarget);
    document.addEventListener("webkitfullscreenchange", syncFullscreenTarget);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreenTarget);
      document.removeEventListener("webkitfullscreenchange", syncFullscreenTarget);
    };
  }, []);

  useEffect(() => {
    if (!open || typeof window === "undefined") return undefined;
    const syncAnchor = () => setPopAnchor(computeAddButtonPopAnchor(fullscreenTarget));
    syncAnchor();
    window.addEventListener("resize", syncAnchor);
    return () => window.removeEventListener("resize", syncAnchor);
  }, [open, fullscreenTarget]);

  // Real existing busy blocks on the chosen date (zero dummy data)
  const dayBusyBlocks = useMemo(
    () => extractDayBusyBlocks({
      activities,
      archivedActivityIds,
      excludeActivityId: initialActivity?.id || null,
      dateStr: date
    }),
    [activities, archivedActivityIds, initialActivity?.id, date]
  );

  const quickParsed = useMemo(() => parseQuickActivityTitle(title), [title]);

  const startMinutes = useMemo(() => timeToMinutes(startTime, 540), [startTime]);
  const endMinutes = useMemo(() => timeToMinutes(endTime, 600), [endTime]);
  const isMultiDay = Boolean(date && endDate && endDate > date);
  const isOvernight = Boolean(
    date && startTime && endTime && ((endDate === date && endTime <= startTime) || isMultiDay)
  );

  const liveClash = useMemo(() => {
    if (!date || !startTime || !endTime || dayBusyBlocks.length === 0) return null;
    const effEnd = isOvernight ? 1440 : endMinutes;
    return dayBusyBlocks.find((block) => startMinutes < block.endMin && effEnd > block.startMin) || null;
  }, [date, startTime, endTime, dayBusyBlocks, isOvernight, startMinutes, endMinutes]);

  if (!open) return null;

  const isFull = viewMode === "full";
  const showField = (key) => isFull || Boolean(shown[key]);
  const openField = (key) => setShown((prev) => ({ ...prev, [key]: true }));
  const closeField = (key) => {
    setShown((prev) => ({ ...prev, [key]: false }));
    if (key === "buffer") {
      setBufferBeforeMinutes(0);
      setBufferAfterMinutes(0);
    }
  };

  const addTagValue = (rawValue) => {
    const trimmed = String(rawValue || "").trim();
    setTagDraft("");
    if (!trimmed || trimmed.length > TAG_MAX_LENGTH) return;
    setTags((prev) => {
      if (prev.length >= TAGS_MAX_COUNT) return prev;
      const key = trimmed.toLowerCase();
      if (prev.some((t) => t.toLowerCase() === key)) return prev;
      return [...prev, trimmed];
    });
  };

  const removeTag = (tagToRemove) => {
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleTagInputKeyDown = (event) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addTagValue(tagDraft);
    } else if (event.key === "Backspace" && tagDraft === "" && tags.length > 0) {
      setTags((prev) => prev.slice(0, -1));
    }
  };

  const handleDateChange = (nextDate) => {
    if (!nextDate) {
      setDate("");
      return;
    }
    const deltaDays = date && endDate ? daysBetweenDateStrings(date, endDate) : 0;
    setDate(nextDate);
    if (!endDate || deltaDays <= 0) {
      setEndDate(nextDate);
    } else {
      setEndDate(activityDatePlusDays(nextDate, deltaDays));
    }
    setRemainingRequiredFields((prev) => prev.filter((f) => f !== "start"));
  };

  const handleStartTimeChange = (nextTime) => {
    setStartTime(nextTime);
    setRemainingRequiredFields((prev) => prev.filter((f) => f !== "start"));
    if (!nextTime) {
      if (!endTime) setEditingTimesCleared(true);
      return;
    }
    const shouldAutoSetEnd = !isEditing || missingFields.length > 0 || editingTimesCleared;
    if (shouldAutoSetEnd) {
      const nextStartMin = timeToMinutes(nextTime, 540);
      const nextEndMin = (nextStartMin + 60) % 1440;
      setEndTime(minutesToTime(nextEndMin));
      if (date) setEndDate(date);
      setRemainingRequiredFields((prev) => prev.filter((f) => f !== "end"));
      setEditingTimesCleared(false);
    }
  };

  const handleEndTimeChange = (nextTime) => {
    setEndTime(nextTime);
    setRemainingRequiredFields((prev) => prev.filter((f) => f !== "end"));
    if (nextTime && date && !endDate) {
      setEndDate(date);
    }
    if (!nextTime && !startTime) {
      setEditingTimesCleared(true);
    }
  };

  const handleTimelineChange = (nextStartTime, nextEndTime) => {
    setStartTime(nextStartTime);
    setEndTime(nextEndTime);
    if (date) setEndDate(date);
    setRemainingRequiredFields((prev) => prev.filter((f) => f !== "start" && f !== "end"));
  };

  const toggleWeekday = (code) => {
    updateRepeat((prev) => {
      const has = prev.byDay.includes(code);
      const rawByDay = has ? prev.byDay.filter((d) => d !== code) : [...prev.byDay, code];
      const byDay = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"].filter((d) => rawByDay.includes(d));
      return { ...prev, byDay };
    });
  };

  const selectRepeatPreset = (preset) => {
    if (preset === "none") {
      updateRepeat((prev) => ({ ...prev, mode: "none" }));
      return;
    }
    updateRepeat((prev) => ({
      ...prev,
      mode: "custom",
      freq: preset,
      byDay:
        preset === "WEEKLY" && (!prev.byDay || prev.byDay.length === 0)
          ? [RRULE_WEEKDAYS[(date ? new Date(`${date}T12:00:00`) : new Date()).getDay()]]
          : prev.byDay,
      ...(preset === "DAILY" ? resolveDailyOnOff(prev) : {})
    }));
  };

  const setDailyOnOff = (nextOnDays, nextOffDays) => {
    const safeOn = Math.max(1, Math.min(MAX_DAILY_ON_OFF_DAYS, parseInt(nextOnDays, 10) || 1));
    const parsedOff = parseInt(nextOffDays, 10);
    const safeOff = Math.max(0, Math.min(MAX_DAILY_OFF_DAYS, Number.isFinite(parsedOff) ? parsedOff : 0));
    updateRepeat((prev) => ({
      ...prev,
      mode: "custom",
      freq: "DAILY",
      onDays: safeOn,
      offDays: safeOff,
      interval: safeOn === 1 ? 1 + safeOff : 1
    }));
  };

  const handleCreateCategory = async () => {
    const name = newCategoryName.trim();
    if (!name) {
      setCategoryError("กรุณาตั้งชื่อหมวดหมู่");
      return;
    }
    setCategorySaving(true);
    setCategoryError(null);
    try {
      const created = await onCreateCategory(name, newCategoryColor);
      setCategoryId(created.id);
      setCreatingCategory(false);
      setNewCategoryName("");
      setNewCategoryColor(CATEGORY_COLOR_SWATCHES[0]);
    } catch (err) {
      setCategoryError(err.message);
    } finally {
      setCategorySaving(false);
    }
  };

  const handleUpdateColor = async (catId, color) => {
    if (!onUpdateCategoryColor) return;
    setCategoryError(null);
    try {
      await onUpdateCategoryColor(catId, color);
    } catch (err) {
      setCategoryError(err?.message || "เปลี่ยนสีไม่สำเร็จ");
    }
  };

  const handleDeleteCategoryClick = async (event, category) => {
    event.stopPropagation();
    if (!onDeleteCategory) return;
    if (confirmDeleteCategoryId !== category.id) {
      setConfirmDeleteCategoryId(category.id);
      return;
    }
    setDeletingCategoryId(category.id);
    setConfirmDeleteCategoryId(null);
    setCategoryError(null);
    try {
      await onDeleteCategory(category.id);
      if (categoryId === category.id) {
        setCategoryId("");
      }
    } catch (err) {
      setCategoryError(err.message);
    } finally {
      setDeletingCategoryId(null);
    }
  };

  const {
    handleQuickEnter,
    handleFormSubmit,
    handleSwitchToSeriesEdit,
    handleDeleteClick
  } = useActivityModalSubmit({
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
    onDelete,
    activities,
    archivedActivityIds
  });

  const selectedCategory = categories.find((c) => c.id === categoryId) || null;
  const startMissing = remainingRequiredFields.includes("start");
  const endMissing = remainingRequiredFields.includes("end");
  const activeRepeatKey = repeat.mode === "none" ? "none" : repeat.freq;

  const formBody = (
    <ActivityModalFormBody
      isFull={isFull}
      closeField={closeField}
      isReadOnlySharedPreview={isReadOnlySharedPreview}
      handleFormSubmit={handleFormSubmit}
      onImportSharedToLocal={onImportSharedToLocal}
      onClose={onClose}
      initialWarning={initialWarning}
      title={title}
      setTitle={setTitle}
      handleQuickEnter={handleQuickEnter}
      quickParsed={quickParsed}
      startMissing={startMissing}
      date={date}
      handleDateChange={handleDateChange}
      startTime={startTime}
      handleStartTimeChange={handleStartTimeChange}
      endMissing={endMissing}
      endTime={endTime}
      handleEndTimeChange={handleEndTimeChange}
      isMultiDay={isMultiDay}
      endDate={endDate}
      setEndDate={setEndDate}
      setRemainingRequiredFields={setRemainingRequiredFields}
      categoryFieldRef={categoryFieldRef}
      setCategoryDropdownOpen={setCategoryDropdownOpen}
      setCategoryMenuPos={setCategoryMenuPos}
      computeCategoryMenuPosition={computeCategoryMenuPosition}
      setConfirmDeleteCategoryId={setConfirmDeleteCategoryId}
      categoryDropdownOpen={categoryDropdownOpen}
      selectedCategory={selectedCategory}
      creatingCategory={creatingCategory}
      setCreatingCategory={setCreatingCategory}
      setCategoryError={setCategoryError}
      newCategoryName={newCategoryName}
      setNewCategoryName={setNewCategoryName}
      handleCreateCategory={handleCreateCategory}
      newCategoryColor={newCategoryColor}
      setNewCategoryColor={setNewCategoryColor}
      categoryError={categoryError}
      categorySaving={categorySaving}
      isOvernight={isOvernight}
      liveClash={liveClash}
      showField={showField}
      tags={tags}
      removeTag={removeTag}
      tagDraft={tagDraft}
      addTagValue={addTagValue}
      setTagDraft={setTagDraft}
      handleTagInputKeyDown={handleTagInputKeyDown}
      recurrenceEditable={recurrenceEditable}
      isSingleOccurrenceEdit={isSingleOccurrenceEdit}
      onEditSeries={onEditSeries}
      switchingToSeries={switchingToSeries}
      saving={saving}
      handleSwitchToSeriesEdit={handleSwitchToSeriesEdit}
      isSeries={isSeries}
      isEditing={isEditing}
      repeat={repeat}
      wasUnlimitedRepeat={wasUnlimitedRepeat}
      activeRepeatKey={activeRepeatKey}
      selectRepeatPreset={selectRepeatPreset}
      toggleWeekday={toggleWeekday}
      setDailyOnOff={setDailyOnOff}
      updateRepeat={updateRepeat}
      repeatMaximumUntil={repeatMaximumUntil}
      isBufferMuted={isBufferMuted}
      bufferBeforeMinutes={bufferBeforeMinutes}
      setBufferBeforeMinutes={setBufferBeforeMinutes}
      bufferAfterMinutes={bufferAfterMinutes}
      setBufferAfterMinutes={setBufferAfterMinutes}
      startMinutes={startMinutes}
      sheets={sheets}
      setSheets={setSheets}
      sheetUrlDraft={sheetUrlDraft}
      setSheetUrlDraft={setSheetUrlDraft}
      sheetTitleDraft={sheetTitleDraft}
      setSheetTitleDraft={setSheetTitleDraft}
      notes={notes}
      setNotes={setNotes}
      shown={shown}
      openField={openField}
      formError={formError}
      liveScheduleViolationMessage={liveScheduleViolationMessage}
      onSwitchToReminderMode={onSwitchToReminderMode}
      setViewMode={setViewMode}
      onSyncGoogleCalendar={onSyncGoogleCalendar}
      googleCalendarSyncing={googleCalendarSyncing}
      handleDeleteClick={handleDeleteClick}
      confirmingDelete={confirmingDelete}
      initialActivity={initialActivity}
    />
  );

  return (
    <ActivityModalShell
      isFull={isFull}
      onClose={onClose}
      popAnchor={popAnchor}
      isEditing={isEditing}
      formBody={formBody}
      isSeries={isSeries}
      isSingleOccurrenceEdit={isSingleOccurrenceEdit}
      onEditSeries={onEditSeries}
      switchingToSeries={switchingToSeries}
      saving={saving}
      handleSwitchToSeriesEdit={handleSwitchToSeriesEdit}
      onSyncGoogleCalendar={onSyncGoogleCalendar}
      googleCalendarSyncing={googleCalendarSyncing}
      setViewMode={setViewMode}
      quickParsed={quickParsed}
      title={title}
      startMinutes={startMinutes}
      endMinutes={endMinutes}
      isOvernight={isOvernight}
      selectedCategory={selectedCategory}
      dayBusyBlocks={dayBusyBlocks}
      handleTimelineChange={handleTimelineChange}
      handleDeleteClick={handleDeleteClick}
      isReadOnlySharedPreview={isReadOnlySharedPreview}
      confirmingDelete={confirmingDelete}
      initialActivity={initialActivity}
      setConfirmingDelete={setConfirmingDelete}
      categoryDropdownOpen={categoryDropdownOpen}
      categoryMenuPos={categoryMenuPos}
      categoryMenuRef={categoryMenuRef}
      categoryId={categoryId}
      setCategoryId={setCategoryId}
      setCategoryDropdownOpen={setCategoryDropdownOpen}
      categories={categories}
      confirmDeleteCategoryId={confirmDeleteCategoryId}
      setConfirmDeleteCategoryId={setConfirmDeleteCategoryId}
      onUpdateCategoryColor={onUpdateCategoryColor}
      handleUpdateColor={handleUpdateColor}
      onDeleteCategory={onDeleteCategory}
      deletingCategoryId={deletingCategoryId}
      handleDeleteCategoryClick={handleDeleteCategoryClick}
      onCreateCategory={onCreateCategory}
      setCreatingCategory={setCreatingCategory}
      setCategoryError={setCategoryError}
      fullscreenTarget={fullscreenTarget}
    />
  );
}
