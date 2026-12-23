import React, { useState, useRef, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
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
} from "../../../shared/lib/timeline-layout.js";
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
import ActivitySheetField from "./activity-sheet-field.jsx";
import ActivityModalTimeline from "./activity-modal-timeline.jsx";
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
} from "../lib/activity-buffer-utils.js";

const MAX_REPEAT_COUNT = MAX_REPEAT_OCCURRENCES;
const WEEKDAY_SHORT = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

const CATEGORY_COLOR_SWATCHES = [
  "#1557B0", "#0B6B33", "#B71C1C", "#F29900", "#6A1B9A",
  "#D84315", "#0277BD", "#237B4B", "#C0392B", "#303F9F",
  "#00838F", "#AD1457", "#5D4037", "#424242", "#7CB342"
];

const POP_FALLBACK_TOP = 112;
const POP_EDGE_MARGIN = 12;
const POP_MAX_WIDTH = 440;

function getFullscreenPortalTarget() {
  if (typeof document === "undefined") return null;
  const target = document.fullscreenElement || document.webkitFullscreenElement || null;
  if (!target || target === document.documentElement || target === document.body) return null;
  return target.isConnected ? target : null;
}

function computeAddButtonPopAnchor(portalTarget) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { top: POP_FALLBACK_TOP, right: 16 };
  }
  const viewportW = window.innerWidth || 1280;
  const viewportH = window.innerHeight || 720;
  const popWidth = Math.min(POP_MAX_WIDTH, viewportW - POP_EDGE_MARGIN * 2);
  const scope = portalTarget && portalTarget.isConnected ? portalTarget : document;
  const candidates = scope.querySelectorAll(".activity-day-view-add-btn, .week-spine-view-add-btn");
  let anchorRect = null;
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < viewportH) {
      anchorRect = rect;
      break;
    }
  }
  if (!anchorRect) {
    return { top: POP_FALLBACK_TOP, right: 16 };
  }
  const top = Math.max(
    POP_EDGE_MARGIN,
    Math.min(Math.round(anchorRect.bottom + 8), Math.max(POP_EDGE_MARGIN, viewportH - 220))
  );
  const desiredRight = Math.max(POP_EDGE_MARGIN, Math.round(viewportW - anchorRect.right));
  const maxRight = Math.max(POP_EDGE_MARGIN, viewportW - popWidth - POP_EDGE_MARGIN);
  const right = Math.min(desiredRight, maxRight);
  return { top, right };
}

function computeCategoryMenuPosition(triggerEl) {
  if (!triggerEl || typeof window === "undefined") return null;
  const rect = triggerEl.getBoundingClientRect();
  const viewportW = window.innerWidth || 1280;
  const viewportH = window.innerHeight || 720;
  const margin = 12;
  const minWidth = Math.min(Math.max(256, Math.round(rect.width)), viewportW - margin * 2);
  const left = Math.max(margin, Math.min(Math.round(rect.left), viewportW - minWidth - margin));
  const spaceBelow = viewportH - (rect.bottom + 6) - margin;
  const spaceAbove = rect.top - 6 - margin;
  const openAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
  if (openAbove) {
    return {
      left,
      bottom: Math.max(margin, Math.round(viewportH - rect.top + 6)),
      minWidth,
      maxHeight: Math.min(360, Math.max(160, Math.floor(spaceAbove)))
    };
  }
  return {
    left,
    top: Math.max(margin, Math.round(rect.bottom + 6)),
    minWidth,
    maxHeight: Math.min(360, Math.max(160, Math.floor(spaceBelow)))
  };
}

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
    (initialActivity && Array.isArray(activitySheetMap?.[normalizeActivityId(initialActivity.id)]))
      ? activitySheetMap[normalizeActivityId(initialActivity.id)].map((item) => ({ url: item.url, title: item.title }))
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

  const selectedCategory = categories.find((c) => c.id === categoryId) || null;
  const startMissing = remainingRequiredFields.includes("start");
  const endMissing = remainingRequiredFields.includes("end");
  const activeRepeatKey = repeat.mode === "none" ? "none" : repeat.freq;

  const wrapField = (key, label, body) => (
    <div className="aah-field">
      <div className="aah-fieldhead">
        <span>{label}</span>
        {!isFull && (
          <button type="button" onClick={() => closeField(key)} aria-label={`ซ่อน ${label}`}>
            ✕
          </button>
        )}
      </div>
      {body}
    </div>
  );

  const formBody = (
    <form id="activity-hybrid-form" onSubmit={(event) => {
      if (isReadOnlySharedPreview) {
        event.preventDefault();
        return;
      }
      handleFormSubmit(event);
    }} className={`aah-form${isFull ? " aah-form--full" : ""}`}>
      {isReadOnlySharedPreview && (
        <div
          className="aah-note aah-note--warn"
          role="alert"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}
        >
          <span>💾 กิจกรรมที่แชร์นี้ยังไม่ได้บันทึกลงอุปกรณ์ — กรุณากดบันทึกลงอุปกรณ์นี้ก่อน เพื่อแก้ไขกิจกรรมต่อ</span>
          {onImportSharedToLocal && (
            <button
              type="button"
              className="aah-primary"
              style={{ padding: "5px 10px", fontSize: "12px", minHeight: "unset" }}
              onClick={() => {
                onImportSharedToLocal();
                onClose();
              }}
            >
              บันทึกลงอุปกรณ์นี้
            </button>
          )}
        </div>
      )}

      {initialWarning && (
        <div className="aah-note aah-note--warn" role="alert">
          <strong>ต้องกรอกข้อมูลเพิ่มเติม:</strong> {initialWarning}
        </div>
      )}

      <fieldset
        disabled={isReadOnlySharedPreview}
        style={{ border: 0, margin: 0, padding: 0, minWidth: 0, display: "contents" }}
      >
      <input
        className="aah-titlein"
        type="text"
        autoFocus
        value={title}
        placeholder="ชื่อกิจกรรม เช่น ประชุมทีม 10-11 #งาน"
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            handleQuickEnter();
          }
        }}
      />

      {(quickParsed.tags.length > 0 || quickParsed.time) && (
        <div className="aah-note">
          ⚡ กด Enter เพื่อบันทึกทันที
          {quickParsed.time ? ` · ${quickParsed.time.startTime}–${quickParsed.time.endTime}` : ""}
          {quickParsed.tags.length ? ` · ${quickParsed.tags.map((t) => `#${t}`).join(" ")}` : ""}
        </div>
      )}

      <div className="aah-row">
        <input
          className={`aah-in aah-date-in${startMissing ? " is-missing" : ""}`}
          type="date"
          aria-label="วันที่"
          value={date}
          onChange={(event) => handleDateChange(event.target.value)}
          required
        />
        <input
          className={`aah-in aah-time-in${startMissing ? " is-missing" : ""}`}
          type="time"
          aria-label="เวลาเริ่ม"
          value={startTime}
          onChange={(event) => handleStartTimeChange(event.target.value)}
          required
        />
        <span className="aah-dash">–</span>
        <input
          className={`aah-in aah-time-in${endMissing ? " is-missing" : ""}`}
          type="time"
          aria-label="เวลาสิ้นสุด"
          value={endTime}
          onChange={(event) => handleEndTimeChange(event.target.value)}
          required
        />
        {isMultiDay && (
          <input
            className={`aah-in aah-date-in${endMissing ? " is-missing" : ""}`}
            type="date"
            aria-label="วันที่สิ้นสุด"
            value={endDate}
            min={date || undefined}
            onChange={(event) => {
              setEndDate(event.target.value);
              setRemainingRequiredFields((prev) => prev.filter((f) => f !== "end"));
            }}
            required
          />
        )}

        <div className="aah-cat" ref={categoryFieldRef}>
          <button
            type="button"
            className="aah-in aah-catbtn"
            onClick={() => {
              setCategoryDropdownOpen((openState) => {
                const nextOpen = !openState;
                if (nextOpen) {
                  setCategoryMenuPos(computeCategoryMenuPosition(categoryFieldRef.current));
                }
                return nextOpen;
              });
              setConfirmDeleteCategoryId(null);
            }}
            aria-haspopup="listbox"
            aria-expanded={categoryDropdownOpen}
            aria-label="หมวดหมู่"
          >
            <span
              className="aah-dot"
              style={{ background: selectedCategory?.color || "#9aa5b4" }}
            />
            <span className="aah-catlabel">{selectedCategory ? selectedCategory.name : "ไม่ระบุ"}</span>
            <span className="aah-caret">▾</span>
          </button>
        </div>
      </div>

      {creatingCategory && (
        <div className="aah-field aah-new-cat">
          <div className="aah-fieldhead">
            <span>สร้างหมวดหมู่ใหม่</span>
            <button
              type="button"
              onClick={() => {
                setCreatingCategory(false);
                setCategoryError(null);
              }}
              aria-label="ปิดฟอร์มสร้างหมวดหมู่"
            >
              ✕
            </button>
          </div>
          <input
            type="text"
            className="aah-in"
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
            placeholder="ชื่อหมวดหมู่ เช่น งานอดิเรก"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleCreateCategory();
              }
            }}
            autoFocus
          />
          <div className="category-color-swatch-row">
            {CATEGORY_COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`color-dot${newCategoryColor === hex ? " is-selected" : ""}`}
                style={{ background: hex, color: hex }}
                onClick={() => setNewCategoryColor(hex)}
                title={hex}
                aria-label={`เลือกสี ${hex}`}
              />
            ))}
            <label className="category-custom-color" title="เลือกสีเอง">
              <input
                type="color"
                value={newCategoryColor}
                onChange={(event) => setNewCategoryColor(event.target.value)}
              />
            </label>
          </div>
          {categoryError && <div className="aah-note aah-note--error">{categoryError}</div>}
          <div className="aah-new-cat-actions">
            <button
              type="button"
              className="aah-ghost aah-btn-sm"
              onClick={() => {
                setCreatingCategory(false);
                setCategoryError(null);
              }}
              disabled={categorySaving}
            >
              ยกเลิก
            </button>
            <button
              type="button"
              className="aah-primary aah-btn-sm"
              onClick={handleCreateCategory}
              disabled={categorySaving}
            >
              {categorySaving ? "กำลังสร้าง…" : "สร้างหมวดหมู่"}
            </button>
          </div>
        </div>
      )}

      {!creatingCategory && categoryError && (
        <div className="aah-note aah-note--error" role="alert">{categoryError}</div>
      )}

      {isOvernight && (
        <div className="aah-note">
          🌙 {isMultiDay ? `จบวันที่ ${endDate} เวลา ${endTime}` : `จบวันถัดไป ${endTime}`}
        </div>
      )}

      {liveClash && (
        <div className="aah-note aah-note--warn">
          ⚠ ซ้อนกับ &ldquo;{liveClash.title}&rdquo; {liveClash.actualStartTime}–{liveClash.actualEndTime}
        </div>
      )}

      {showField("tag") && wrapField("tag", `Tag (${tags.length}/${TAGS_MAX_COUNT})`, (
        <div className="aah-tags">
          {tags.map((tag) => (
            <span className="aah-tag" key={tag}>
              #{tag}
              <button type="button" onClick={() => removeTag(tag)} aria-label={`ลบ tag ${tag}`}>
                ✕
              </button>
            </span>
          ))}
          <input
            type="text"
            className="aah-taginput"
            placeholder={tags.length >= TAGS_MAX_COUNT ? "ครบจำนวน tag สูงสุดแล้ว" : "พิมพ์แล้วกด Enter หรือ ,"}
            value={tagDraft}
            disabled={tags.length >= TAGS_MAX_COUNT}
            onChange={(event) => {
              const val = event.target.value;
              if (val.endsWith(",")) {
                addTagValue(val.slice(0, -1));
              } else {
                setTagDraft(val);
              }
            }}
            onKeyDown={handleTagInputKeyDown}
            onBlur={() => {
              if (tagDraft.trim()) addTagValue(tagDraft);
            }}
          />
        </div>
      ))}

      {showField("repeat") && wrapField("repeat", "ทำซ้ำ", (
        !recurrenceEditable ? (
          <div className="aah-repeat-stack">
            {isSingleOccurrenceEdit && onEditSeries && (
              <div className="aah-scope-bar">
                <span className="aah-scope-bar-text">กำลังแก้ไขเฉพาะครั้งนี้เท่านั้น</span>
                <button
                  type="button"
                  className="aah-scope-switch-btn"
                  disabled={switchingToSeries || saving}
                  onClick={handleSwitchToSeriesEdit}
                >
                  {switchingToSeries ? "กำลังโหลดทั้งชุด…" : "🔁 เปลี่ยนเป็นแก้ไขทั้งชุด"}
                </button>
              </div>
            )}
            <p className="aah-subtle-note">
              {isSingleOccurrenceEdit
                ? "การแก้ไขเฉพาะครั้งนี้จะไม่เปลี่ยนรอบทำซ้ำของทั้งชุด หากต้องการแก้เวลา/วัน/ความถี่ของทุกครั้งให้กดปุ่ม \"เปลี่ยนเป็นแก้ไขทั้งชุด\" ด้านบน"
                : "กิจกรรมนี้เป็นส่วนหนึ่งของชุดทำซ้ำที่ยังไม่รองรับการแก้ไขรูปแบบในแอปนี้ (แก้ไขได้โดยตรงใน Google Calendar)"}
            </p>
          </div>
        ) : (
          <div className="aah-repeat-stack">
            {isSeries && isEditing && (
              <p className="aah-subtle-note">
                {repeat.mode === "custom" && countRepeatOccurrences(repeat, combineDateAndTime(date, startTime || "00:00")) >= MIN_REPEAT_OCCURRENCES
                  ? "ℹ กำลังแก้ไขทั้งชุด — การบันทึกจะปรับทุกครั้งในชุดให้เป็นกฎเดียวกัน และล้างการแก้ไข/การลบรายครั้งก่อนหน้า"
                  : "ℹ กำลังยกเลิกการทำซ้ำ — การบันทึกจะปลดกิจกรรมนี้ออกจากชุดทำซ้ำเป็นกิจกรรมเดี่ยว (ไม่ใช้กฎรีเซ็ตทั้งชุด)"}
              </p>
            )}
            {wasUnlimitedRepeat && (
              <p className="aah-note aah-note--warn">
                ℹ กิจกรรมนี้เดิมตั้งไว้แบบ &ldquo;ไม่มีวันสิ้นสุด&rdquo; หรือเกิน {MAX_REPEAT_COUNT} ครั้ง — หากปรับแก้การทำซ้ำจะจำกัดไม่เกิน {MAX_REPEAT_COUNT} ครั้ง
              </p>
            )}

            <div className="aah-seg" role="group" aria-label="ความถี่การทำซ้ำ">
              {[
                ["none", "ไม่ซ้ำ"],
                ["DAILY", "รายวัน"],
                ["WEEKLY", "รายสัปดาห์"],
                ["MONTHLY", "รายเดือน"]
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={activeRepeatKey === key ? "on" : ""}
                  onClick={() => selectRepeatPreset(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {repeat.mode === "custom" && repeat.freq === "WEEKLY" && (
              <div className="aah-wd" role="group" aria-label="เลือกวันในสัปดาห์">
                {RRULE_WEEKDAYS.map((code, index) => (
                  <button
                    key={code}
                    type="button"
                    className={repeat.byDay.includes(code) ? "on" : ""}
                    onClick={() => toggleWeekday(code)}
                  >
                    {WEEKDAY_SHORT[index]}
                  </button>
                ))}
              </div>
            )}

            {repeat.mode === "custom" && (() => {
              const dailyOnOff = repeat.freq === "DAILY" ? resolveDailyOnOff(repeat) : null;
              return (
                <>
                  <div className="aah-row aah-repeat-row">
                    {repeat.freq === "DAILY" ? (
                      <>
                        <span className="aah-repeat-label">ทำ</span>
                        <input
                          type="number"
                          className="aah-in aah-num-in"
                          min="1"
                          max={MAX_DAILY_ON_OFF_DAYS}
                          aria-label="จำนวนวันทำติดกัน"
                          value={dailyOnOff.onDays}
                          onChange={(event) => setDailyOnOff(event.target.value, dailyOnOff.offDays)}
                        />
                        <span className="aah-repeat-label">วัน เว้น</span>
                        <input
                          type="number"
                          className="aah-in aah-num-in"
                          min="0"
                          max={MAX_DAILY_OFF_DAYS}
                          aria-label="จำนวนวันเว้นว่าง"
                          value={dailyOnOff.offDays}
                          onChange={(event) => setDailyOnOff(dailyOnOff.onDays, event.target.value)}
                        />
                        <span className="aah-repeat-label">วัน</span>
                      </>
                    ) : (
                      <>
                        <span className="aah-repeat-label">ทุก</span>
                        <input
                          type="number"
                          className="aah-in aah-num-in"
                          min="1"
                          value={repeat.interval}
                          onChange={(event) =>
                            updateRepeat((prev) => ({
                              ...prev,
                              interval: Math.max(1, parseInt(event.target.value, 10) || 1)
                            }))
                          }
                        />
                        <span className="aah-repeat-label">
                          {repeat.freq === "WEEKLY" ? "สัปดาห์" : "เดือน"}
                        </span>
                      </>
                    )}

                    <div className="aah-seg">
                      <button
                        type="button"
                        className={repeat.end === "count" ? "on" : ""}
                        onClick={() => updateRepeat((prev) => ({ ...prev, end: "count" }))}
                      >
                        จบหลัง
                      </button>
                      <button
                        type="button"
                        className={repeat.end === "until" ? "on" : ""}
                        onClick={() => updateRepeat((prev) => ({ ...prev, end: "until" }))}
                      >
                        จบวันที่
                      </button>
                    </div>

                    {repeat.end === "count" ? (
                      <span className="aah-repeat-inline">
                        <input
                          className="aah-in aah-num-in"
                          type="number"
                          min="1"
                          max={MAX_REPEAT_COUNT}
                          value={repeat.count}
                          onChange={(event) =>
                            updateRepeat((prev) => ({
                              ...prev,
                              count: Math.min(MAX_REPEAT_COUNT, Math.max(1, parseInt(event.target.value, 10) || 1))
                            }))
                          }
                        />
                        <span>ครั้ง</span>
                      </span>
                    ) : (
                      <input
                        className="aah-in aah-date-in"
                        type="date"
                        value={repeat.until}
                        max={repeatMaximumUntil}
                        onChange={(event) =>
                          updateRepeat((prev) => ({
                            ...prev,
                            until: event.target.value > repeatMaximumUntil ? repeatMaximumUntil : event.target.value
                          }))
                        }
                      />
                    )}
                  </div>
                  <p className="aah-repeat-summary">
                    {describeRepeat(repeat, combineDateAndTime(date, startTime || "00:00"))}
                    {" · "}ขั้นต่ำ {MIN_REPEAT_OCCURRENCES} ครั้ง · สูงสุด {MAX_REPEAT_COUNT} ครั้ง
                  </p>
                </>
              );
            })()}
          </div>
        )
      ))}

      {showField("buffer") && wrapField("buffer", isBufferMuted ? "Buffer (ต้องเข้าสู่ระบบ · Reminder Mode)" : "Buffer", (() => {
        const beforeParts = splitBufferMinutes(bufferBeforeMinutes);
        const afterParts = splitBufferMinutes(bufferAfterMinutes);
        const updateBeforePart = (part, raw) => {
          const parsed = parseInt(raw, 10);
          const nextVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
          setBufferBeforeMinutes(combineBufferDuration({ ...beforeParts, [part]: nextVal }));
        };
        const updateAfterPart = (part, raw) => {
          const parsed = parseInt(raw, 10);
          const nextVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
          setBufferAfterMinutes(combineBufferDuration({ ...afterParts, [part]: nextVal }));
        };
        const formatOffsetStamp = (offsetMinutes) => {
          if (!date || !startTime) return "";
          const base = combineDateAndTime(date, startTime);
          if (Number.isNaN(base.getTime())) return "";
          const target = new Date(base.getTime() + offsetMinutes * 60_000);
          const sameCalendarDay =
            target.getFullYear() === base.getFullYear() &&
            target.getMonth() === base.getMonth() &&
            target.getDate() === base.getDate();
          const hhmm = toTimeInputValue(target);
          if (sameCalendarDay) return hhmm;
          const dayLabel = target.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
          return `${dayLabel} ${hhmm}`;
        };
        const quickPresets = [
          { label: "+15น", minutes: 15 },
          { label: "+1ชม", minutes: 60 },
          { label: "+1ว", minutes: 1440 }
        ];
        const renderCompactRow = ({
          idPrefix,
          shortLabel,
          fullLabel,
          totalMinutes,
          parts,
          onChangePart,
          onSelectPreset,
          onClear
        }) => (
          <div className="aah-buffer-row">
            <span className="aah-buffer-label" title={fullLabel}>{shortLabel}</span>
            <div className="aah-buffer-inputs">
              <input
                type="number"
                className="aah-in aah-buffer-num aah-buffer-num--day"
                min="0"
                max={MAX_ACTIVITY_BUFFER_DAYS}
                step="1"
                aria-label={`${fullLabel} (วัน)`}
                value={parts.days}
                onChange={(event) => onChangePart("days", event.target.value)}
              />
              <span className="aah-buffer-unit-lbl">ว.</span>
              <input
                type="number"
                className="aah-in aah-buffer-num"
                min="0"
                max="23"
                step="1"
                aria-label={`${fullLabel} (ชั่วโมง)`}
                value={parts.hours}
                onChange={(event) => onChangePart("hours", event.target.value)}
              />
              <span className="aah-buffer-unit-lbl">ชม.</span>
              <input
                type="number"
                className="aah-in aah-buffer-num"
                min="0"
                max="59"
                step="1"
                aria-label={`${fullLabel} (นาที)`}
                value={parts.minutes}
                onChange={(event) => onChangePart("minutes", event.target.value)}
              />
              <span className="aah-buffer-unit-lbl">น.</span>
            </div>
            <div className="aah-buffer-presets" role="group" aria-label={`ตัวเลือกด่วน ${fullLabel}`}>
              {quickPresets.map((preset) => (
                <button
                  key={`${idPrefix}-${preset.minutes}`}
                  type="button"
                  className={`aah-buffer-preset${totalMinutes === preset.minutes ? " is-active" : ""}`}
                  onClick={() => onSelectPreset(preset.minutes)}
                >
                  {preset.label}
                </button>
              ))}
              {totalMinutes > 0 && (
                <button
                  type="button"
                  className="aah-buffer-clear"
                  onClick={onClear}
                  aria-label={`ล้างค่า ${fullLabel}`}
                  title="ล้าง"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        );

        return (
          <fieldset
            disabled={isBufferMuted}
            className="aah-buffer-panel"
            style={isBufferMuted ? { border: 0, margin: 0, padding: 0, opacity: 0.42, cursor: "not-allowed" } : { border: 0, margin: 0, padding: 0 }}
            title={isBufferMuted ? "Buffer ใช้งานร่วมกับ Reminder Mode — ต้องเข้าสู่ระบบก่อน" : undefined}
          >
            {renderCompactRow({
              idPrefix: "before",
              shortLabel: "ก่อน",
              fullLabel: "Timer ก่อนเริ่ม",
              totalMinutes: bufferBeforeMinutes,
              parts: beforeParts,
              onChangePart: updateBeforePart,
              onSelectPreset: (mins) => setBufferBeforeMinutes((prev) => (prev === mins ? 0 : mins)),
              onClear: () => setBufferBeforeMinutes(0)
            })}
            {renderCompactRow({
              idPrefix: "after",
              shortLabel: "หลัง",
              fullLabel: "Stopwatch หลังเริ่ม",
              totalMinutes: bufferAfterMinutes,
              parts: afterParts,
              onChangePart: updateAfterPart,
              onSelectPreset: (mins) => setBufferAfterMinutes((prev) => (prev === mins ? 0 : mins)),
              onClear: () => setBufferAfterMinutes(0)
            })}

            {(bufferBeforeMinutes > 0 || bufferAfterMinutes > 0) && (
              <p className="aah-buffer-summary">
                {bufferBeforeMinutes > 0 && (
                  <span>
                    ก่อน {formatBufferDuration(bufferBeforeMinutes, { compact: true })} ({formatOffsetStamp(-bufferBeforeMinutes)}–{startTime || minutesToTime(startMinutes)})
                  </span>
                )}
                {bufferBeforeMinutes > 0 && bufferAfterMinutes > 0 && " · "}
                {bufferAfterMinutes > 0 && (
                  <span>
                    หลัง {formatBufferDuration(bufferAfterMinutes, { compact: true })} ({startTime || minutesToTime(startMinutes)}–{formatOffsetStamp(bufferAfterMinutes)})
                  </span>
                )}
                {" · "}รวม {formatBufferDuration(bufferBeforeMinutes + bufferAfterMinutes, { compact: true })}
              </p>
            )}
          </fieldset>
        );
      })())}

      {showField("sheet") && wrapField("sheet", "แนบลิ้งค์", (
        <div className="aah-sheet-wrap">
          <ActivitySheetField
            sheets={sheets}
            setSheets={setSheets}
            sheetUrlDraft={sheetUrlDraft}
            setSheetUrlDraft={setSheetUrlDraft}
            sheetTitleDraft={sheetTitleDraft}
            setSheetTitleDraft={setSheetTitleDraft}
          />
        </div>
      ))}

      {showField("memo") && wrapField("memo", "โน้ต", (
        <textarea
          className="aah-in aah-textarea"
          rows={isFull ? 4 : 2}
          placeholder="รายละเอียดเพิ่มเติม เช่น ลิงก์ประชุม, สิ่งที่ต้องเตรียม..."
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      ))}

      {!isFull && (
        <div className="aah-addrow">
          {!shown.tag && (
            <button type="button" className="aah-addchip" onClick={() => openField("tag")}>
              + Tag
            </button>
          )}
          {!shown.repeat && (
            <button type="button" className="aah-addchip" onClick={() => openField("repeat")}>
              + ทำซ้ำ
            </button>
          )}
          {!shown.buffer && (
            <button
              type="button"
              className="aah-addchip"
              disabled={isBufferMuted}
              aria-disabled={isBufferMuted || undefined}
              style={isBufferMuted ? { opacity: 0.42, cursor: "not-allowed" } : undefined}
              title={isBufferMuted ? "Buffer ใช้งานร่วมกับ Reminder Mode — ต้องเข้าสู่ระบบก่อน" : undefined}
              onClick={() => openField("buffer")}
            >
              + Buffer
            </button>
          )}
          {!shown.sheet && (
            <button type="button" className="aah-addchip" onClick={() => openField("sheet")}>
              + แนบลิ้งค์
            </button>
          )}
          {!shown.memo && (
            <button type="button" className="aah-addchip" onClick={() => openField("memo")}>
              + โน้ต
            </button>
          )}
        </div>
      )}

      {formError && (
        <div className="aah-note aah-note--error" role="alert">
          <p className="aah-error-text">{formError}</p>
          {onSwitchToReminderMode && isReminderModeSuggestedError(formError) && (
            <button
              type="button"
              className="modal-error-action"
              onClick={() => {
                if (typeof document !== "undefined" && document.fullscreenElement) {
                  document.exitFullscreen?.().catch(() => {});
                }
                onClose();
                onSwitchToReminderMode();
              }}
            >
              ไปที่ Reminder Mode
            </button>
          )}
        </div>
      )}

      </fieldset>

      {!isFull && (
        <div className="aah-acts">
          <div className="aah-acts-left">
            <button type="button" className="aah-link" onClick={() => setViewMode("full")}>
              ⤢ ขยาย + ไทม์ไลน์
            </button>
            {onSyncGoogleCalendar && (
              <button
                type="button"
                className="header-google-calendar-sync-btn"
                onClick={onSyncGoogleCalendar}
                disabled={googleCalendarSyncing}
                aria-busy={googleCalendarSyncing}
                aria-label={googleCalendarSyncing ? "กำลังซิงค์ Google Calendar" : "ซิงค์ Google Calendar"}
                title="ดึงกิจกรรมสัปดาห์นี้"
              >
                <img src={`${import.meta.env.BASE_URL}logo/google-calendar.svg`} alt="" />
                <span>{googleCalendarSyncing ? "กำลังซิงค์" : "Sync"}</span>
              </button>
            )}
            {isEditing && (
              <button
                type="button"
                className="aah-danger-link"
                onClick={handleDeleteClick}
                disabled={saving || switchingToSeries || isReadOnlySharedPreview}
              >
                {confirmingDelete
                  ? "ยืนยันลบ?"
                  : isSeries
                    ? "ลบทั้งชุด"
                    : initialActivity?.recurringEventId
                      ? "ลบครั้งนี้"
                      : "ลบ"}
              </button>
            )}
          </div>
          <div className="aah-row">
            <button type="button" className="aah-ghost" onClick={onClose} disabled={saving || switchingToSeries}>
              {isReadOnlySharedPreview ? "ปิด" : "ยกเลิก"}
            </button>
            <button type="submit" className="aah-primary" disabled={saving || switchingToSeries || isReadOnlySharedPreview}>
              {saving ? "กำลังบันทึก…" : isSeries && isEditing ? "บันทึกทั้งชุด" : "บันทึก"}
            </button>
          </div>
        </div>
      )}
    </form>
  );

  const modalContent = (
    <div
      className={`aah-modal-root${isFull ? " is-full" : " is-pop"}`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className={`aah-veil${isFull ? " aah-veil--dim" : ""}`}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      />

      {!isFull ? (
        <div
          className="aah-pop"
          style={{
            "--aah-pop-top": `${popAnchor.top}px`,
            "--aah-pop-right": `${popAnchor.right}px`
          }}
          role="dialog"
          aria-modal="true"
          aria-label={isEditing ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}
          onClick={(event) => event.stopPropagation()}
        >
          {formBody}
        </div>
      ) : (
        <div
          className="aah-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={isEditing ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="aah-dhead">
            <div className="aah-dhead-title">
              <h2>
                {isSeries && isEditing
                  ? "แก้ไขกิจกรรมทั้งชุด"
                  : isEditing
                    ? "แก้ไขกิจกรรม"
                    : "เพิ่มกิจกรรม"}
              </h2>
              {isSeries && isEditing && (
                <span className="aah-series-pill">🔁 ทั้งชุด</span>
              )}
              {isSingleOccurrenceEdit && onEditSeries && (
                <button
                  type="button"
                  className="aah-scope-switch-btn aah-scope-switch-btn--head"
                  disabled={switchingToSeries || saving}
                  onClick={handleSwitchToSeriesEdit}
                >
                  {switchingToSeries ? "กำลังโหลด…" : "🔁 แก้ไขทั้งชุด"}
                </button>
              )}
            </div>
            <div className="aah-dhead-actions">
              {onSyncGoogleCalendar && (
                <button
                  type="button"
                  className="header-google-calendar-sync-btn"
                  onClick={onSyncGoogleCalendar}
                  disabled={googleCalendarSyncing}
                  aria-busy={googleCalendarSyncing}
                  aria-label={googleCalendarSyncing ? "กำลังซิงค์ Google Calendar" : "ซิงค์ Google Calendar"}
                  title="ดึงกิจกรรมสัปดาห์นี้"
                >
                  <img src={`${import.meta.env.BASE_URL}logo/google-calendar.svg`} alt="" />
                  <span>{googleCalendarSyncing ? "กำลังซิงค์" : "Sync"}</span>
                </button>
              )}
              <button type="button" className="aah-link" onClick={() => setViewMode("pop")}>
                ⤡ ย่อ
              </button>
              <button type="button" className="aah-close" onClick={onClose} aria-label="ปิด">
                ✕
              </button>
            </div>
          </div>

          <div className="aah-dbody">
            <div className="aah-dleft">{formBody}</div>
            <div className="aah-dright">
              <h3>ลากบล็อกเพื่อกำหนดเวลา · ลากขอบล่างเพื่อยืด</h3>
              <ActivityModalTimeline
                title={quickParsed.title || title}
                startMin={startMinutes}
                endMin={endMinutes}
                overnight={isOvernight}
                color={selectedCategory?.color || "#2f5bd8"}
                busyBlocks={dayBusyBlocks}
                onChangeTimes={handleTimelineChange}
              />
            </div>
          </div>

          <div className="aah-dfoot">
            {isEditing && (
              <div className="aah-dfoot-left">
                <button
                  type="button"
                  className="aah-danger-btn"
                  onClick={handleDeleteClick}
                  disabled={saving || switchingToSeries || isReadOnlySharedPreview}
                >
                  {confirmingDelete
                    ? isSeries
                      ? "กดอีกครั้งเพื่อยืนยันลบทั้งชุด"
                      : "กดอีกครั้งเพื่อยืนยันการลบ"
                    : isSeries
                      ? "ลบทั้งชุด"
                      : initialActivity?.recurringEventId
                        ? "ลบครั้งนี้"
                        : "ลบกิจกรรม"}
                </button>
                {confirmingDelete && (
                  <button
                    type="button"
                    className="aah-ghost aah-btn-sm"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={saving || switchingToSeries}
                  >
                    ไม่ลบ
                  </button>
                )}
              </div>
            )}
            <div className="aah-dfoot-right">
              <button type="button" className="aah-ghost" onClick={onClose} disabled={saving || switchingToSeries}>
                {isReadOnlySharedPreview ? "ปิด" : "ยกเลิก"}
              </button>
              <button
                type="submit"
                form="activity-hybrid-form"
                className="aah-primary"
                disabled={saving || switchingToSeries || isReadOnlySharedPreview}
              >
                {saving
                  ? "กำลังบันทึก…"
                  : isSeries && isEditing
                    ? "บันทึกการแก้ไขทั้งชุด"
                    : isEditing
                      ? "บันทึกการแก้ไข"
                      : "บันทึกลง Google Calendar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {categoryDropdownOpen && categoryMenuPos && (
        <div
          ref={categoryMenuRef}
          className="aah-menu"
          role="listbox"
          aria-label="รายการหมวดหมู่"
          style={{
            left: `${categoryMenuPos.left}px`,
            top: categoryMenuPos.top !== undefined ? `${categoryMenuPos.top}px` : "auto",
            bottom: categoryMenuPos.bottom !== undefined ? `${categoryMenuPos.bottom}px` : "auto",
            minWidth: `${categoryMenuPos.minWidth}px`,
            maxHeight: `${categoryMenuPos.maxHeight}px`
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <div
            className={`aah-opt${categoryId === "" ? " is-active" : ""}`}
            role="option"
            aria-selected={categoryId === ""}
            onClick={() => {
              setCategoryId("");
              setCategoryDropdownOpen(false);
            }}
          >
            <span className="aah-dot" style={{ background: "#cbd5e1" }} />
            <span className="aah-opt-name">ไม่ระบุ</span>
          </div>

          {categories.map((cat) => {
            const isConfirming = confirmDeleteCategoryId === cat.id;
            return (
              <div
                className={`aah-opt${categoryId === cat.id ? " is-active" : ""}`}
                key={cat.id}
                role="option"
                aria-selected={categoryId === cat.id}
                onClick={() => {
                  setCategoryId(cat.id);
                  setCategoryDropdownOpen(false);
                  setConfirmDeleteCategoryId(null);
                }}
              >
                {onUpdateCategoryColor ? (
                  <input
                    type="color"
                    className="aah-color-input"
                    value={cat.color}
                    aria-label={`เปลี่ยนสีหมวดหมู่ ${cat.name}`}
                    title="เปลี่ยนสีหมวดหมู่"
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => handleUpdateColor(cat.id, event.target.value)}
                  />
                ) : (
                  <span className="aah-dot" style={{ background: cat.color }} />
                )}
                <span className="aah-opt-name">{cat.name}</span>
                {onDeleteCategory && (
                  <button
                    type="button"
                    className={`aah-del${isConfirming ? " is-confirm" : ""}`}
                    disabled={deletingCategoryId === cat.id}
                    aria-label={isConfirming ? `ยืนยันลบหมวดหมู่ ${cat.name}` : `ลบหมวดหมู่ ${cat.name}`}
                    title={isConfirming ? "กดอีกครั้งเพื่อยืนยันการลบ" : `ลบหมวดหมู่ "${cat.name}"`}
                    onClick={(event) => handleDeleteCategoryClick(event, cat)}
                  >
                    {deletingCategoryId === cat.id ? "…" : isConfirming ? "ลบ?" : "🗑"}
                  </button>
                )}
              </div>
            );
          })}

          {onCreateCategory && (
            <button
              type="button"
              className="aah-opt aah-opt-create"
              onClick={() => {
                setCreatingCategory(true);
                setCategoryError(null);
                setCategoryDropdownOpen(false);
              }}
            >
              + สร้างหมวดหมู่ใหม่
            </button>
          )}
        </div>
      )}
    </div>
  );

  return fullscreenTarget && fullscreenTarget.isConnected
    ? createPortal(modalContent, fullscreenTarget)
    : modalContent;
}
