import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatTime, isSameDay } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError,
  layoutOverlaps
} from "../../../shared/lib/timeline-layout.js";
import { durationLabel, minuteLabel } from "../lib/daily-planner-layout.js";
import { useDayViewScheduleDrag } from "../hooks/use-day-view-schedule-drag.js";
import { isStagedArchiveId, useDayViewArchiveDrop } from "../hooks/use-day-view-archive-drop.js";
import { isStagedDuplicateId } from "../hooks/use-week-spine-time-changes.js";
import { DAY_VIEW_ZOOM_SCALES, buildTimeSlots, getHourHeightForZoom } from "./day-view-zoom-bar.jsx";
import DayViewEventBlock from "./day-view-event-block.jsx";
import DayViewSheetPopover from "./day-view-sheet-popover.jsx";
import DayViewTabs, { fromDayTabKey, reorderDayTabKeys, toDayTabKey } from "./day-view-tabs.jsx";
import { mergeActivitySheets } from "../lib/google-sheet-links.js";
import "../styles/activity-day-view.css";

const ARCHIVE_WIDTH_STORAGE_KEY = "times-day-view-archive-width";
const DEFAULT_ARCHIVE_WIDTH = 292;
const MIN_ARCHIVE_WIDTH = 240;
const MAX_ARCHIVE_WIDTH = 720;

function readInitialArchiveWidth() {
  if (typeof window === "undefined") return DEFAULT_ARCHIVE_WIDTH;
  try {
    const raw = Number(window.localStorage.getItem(ARCHIVE_WIDTH_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_ARCHIVE_WIDTH && raw <= MAX_ARCHIVE_WIDTH) {
      return Math.round(raw);
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return DEFAULT_ARCHIVE_WIDTH;
}

function minutesInDay(date, dayStart) {
  return Math.max(0, Math.min(1440, Math.round((date.getTime() - dayStart.getTime()) / 60000)));
}

function toDateTimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function ActivityDayView({
  day,
  today,
  weekStart,
  weekEnd,
  weekDays = [],
  language = "th",
  timedSegments = [],
  allDayActivities = [],
  categories = [],
  activityCategoryMap = {},
  activityTagMap = {},
  activitySheetMap = {},
  onSetActivitySheets = null,
  isSelectionMode = false,
  selectedActivityIds,
  timelineFullscreen = false,
  onToggleFullscreen,
  onGoToday,
  onSelectDay,
  onNavigateDay,
  onAddActivity,
  onEditActivity,
  onSaveTimes,
  onToggleActivitySelection,
  onOpenContextMenu,
  onShowWarning,
  archive = null,
  savingStagedDuplicateIds = null,
  onSaveStagedDuplicate = null,
  onDiscardStagedDuplicate = null
}) {
  const gridScrollRef = useRef(null);
  const canvasRef = useRef(null);
  const dayTimedEntriesRef = useRef([]);
  const bodyRef = useRef(null);
  const archivePanelRef = useRef(null);
  const archiveCardElsRef = useRef(new Map());
  const archiveCardRectsRef = useRef(new Map());
  const pendingZoomMinuteRef = useRef(null);
  const zoomToastTimerRef = useRef(null);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [showZoomIndicator, setShowZoomIndicator] = useState(false);
  const todayTabKey = toDayTabKey(today);
  const activeTabKey = toDayTabKey(day);
  const [openTabKeys, setOpenTabKeys] = useState(() => (
    activeTabKey === todayTabKey ? [todayTabKey] : [todayTabKey, activeTabKey]
  ));
  useEffect(() => {
    setOpenTabKeys((current) => (current.includes(activeTabKey) ? current : [...current, activeTabKey]));
  }, [activeTabKey]);
  const handleSelectDayTab = (key) => onSelectDay?.(fromDayTabKey(key));
  const handleAddDayTab = (key) => {
    setOpenTabKeys((current) => (current.includes(key) ? current : [...current, key]));
    onSelectDay?.(fromDayTabKey(key));
  };
  const handleCloseDayTab = (key) => {
    setOpenTabKeys((current) => {
      if (current.length <= 1) return current;
      const idx = current.indexOf(key);
      const next = current.filter((item) => item !== key);
      if (key === activeTabKey) {
        const fallbackKey = next[Math.min(idx, next.length - 1)] || next[0];
        if (fallbackKey) onSelectDay?.(fromDayTabKey(fallbackKey));
      }
      return next;
    });
  };
  const [isArchiveOpen, setIsArchiveOpen] = useState(true);
  const [archiveSortMode, setArchiveSortMode] = useState("manual");
  const [archiveWidth, setArchiveWidth] = useState(readInitialArchiveWidth);
  const [isResizingArchive, setIsResizingArchive] = useState(false);
  const [sheetPopover, setSheetPopover] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const activeZoom = DAY_VIEW_ZOOM_SCALES[zoomIndex] || DAY_VIEW_ZOOM_SCALES[0];
  const hourHeight = getHourHeightForZoom(zoomIndex);
  const timeSlots = useMemo(() => buildTimeSlots(activeZoom.minutes), [activeZoom.minutes]);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const isToday = isSameDay(day, today);

  useEffect(() => {
    if (!isToday) return undefined;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [isToday]);

  const clampArchiveWidth = (candidateWidth) => {
    const bodyWidth = bodyRef.current?.getBoundingClientRect?.().width || 0;
    const agendaWidth = typeof window !== "undefined" && window.innerWidth <= 1180 ? 224 : 256;
    const minTimelineWidth = 260;
    const dynamicMax = bodyWidth > 0
      ? Math.max(MIN_ARCHIVE_WIDTH, Math.min(MAX_ARCHIVE_WIDTH, Math.floor(bodyWidth - agendaWidth - minTimelineWidth)))
      : MAX_ARCHIVE_WIDTH;
    return Math.round(Math.max(MIN_ARCHIVE_WIDTH, Math.min(dynamicMax, candidateWidth)));
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(ARCHIVE_WIDTH_STORAGE_KEY, String(archiveWidth));
    } catch {
      // Ignore storage errors in restricted contexts.
    }
  }, [archiveWidth]);

  useEffect(() => {
    const handleWindowResize = () => {
      setArchiveWidth((current) => clampArchiveWidth(current));
    };
    window.addEventListener("resize", handleWindowResize);
    return () => window.removeEventListener("resize", handleWindowResize);
  }, []);

  const handleArchiveResizeStart = (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = archiveWidth;
    setIsResizingArchive(true);

    const handlePointerMove = (moveEvent) => {
      const deltaX = startX - moveEvent.clientX;
      setArchiveWidth(clampArchiveWidth(startWidth + deltaX));
    };

    const handlePointerEnd = () => {
      setIsResizingArchive(false);
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerEnd);
      window.removeEventListener("pointercancel", handlePointerEnd);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerEnd);
    window.addEventListener("pointercancel", handlePointerEnd);
  };

  const handleArchiveResizeKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setArchiveWidth((current) => clampArchiveWidth(current + 20));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setArchiveWidth((current) => clampArchiveWidth(current - 20));
    } else if (event.key === "Home" || event.key === "Enter") {
      event.preventDefault();
      setArchiveWidth(clampArchiveWidth(DEFAULT_ARCHIVE_WIDTH));
    }
  };
  const dayStart = useMemo(() => {
    const start = new Date(day);
    start.setHours(0, 0, 0, 0);
    return start;
  }, [day]);

  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories]
  );

  const archiveDrop = useDayViewArchiveDrop({
    archive,
    day,
    hourHeight,
    snapMinutes: activeZoom.minutes <= 15 ? 5 : 15,
    gridScrollRef,
    canvasRef,
    archivePanelRef,
    categoryById,
    dayTimedEntriesRef,
    activeTabKey,
    onOpenTargetTab: handleAddDayTab,
    onShowWarning,
    onScrollToMinute: (minute) => {
      const container = gridScrollRef.current;
      if (!container) return;
      const top = Math.max(0, ((minute - 60) / 60) * hourHeight);
      container.scrollTo({ top, behavior: "smooth" });
    }
  });

  const baseTimedEntries = useMemo(() => {
    const savedEntries = timedSegments
      .filter((segment) => isSameDay(segment.day, day))
      .map((segment) => {
        const normalizedId = normalizeActivityId(segment.calendarId);
        const categoryId = activityCategoryMap[normalizedId] || segment.source?.categoryId || null;
        const category = categoryId ? categoryById.get(categoryId) : null;
        const tags = activityTagMap?.[normalizedId] || [];
        const sheets = mergeActivitySheets(activitySheetMap?.[normalizedId], segment.source);
        return {
          ...segment,
          id: segment.segmentId,
          isStagedDuplicate: Boolean(segment.source?.isStagedDuplicate || isStagedDuplicateId(segment.calendarId)),
          origStart: segment.start,
          origEnd: segment.end,
          categoryName: category?.name || null,
          tags,
          sheets
        };
      });

    const stagedEntries = [];
    for (const staged of archiveDrop.stagedDrops.values()) {
      if (!isSameDay(staged.start, day)) continue;
      const latestItem = archive?.items?.find((item) => item.archiveId === staged.archiveId) || staged.item;
      const category = latestItem.categoryId ? categoryById.get(latestItem.categoryId) : null;
      stagedEntries.push({
        id: staged.stagedId,
        segmentId: staged.stagedId,
        calendarId: staged.stagedId,
        archiveId: staged.archiveId,
        isStagedArchive: true,
        isLocked: false,
        title: latestItem.title || "กิจกรรมใหม่",
        start: staged.start,
        end: staged.end,
        origStart: staged.start,
        origEnd: staged.end,
        day,
        color: { border: category?.color || latestItem.color || "#16a34a" },
        categoryName: category?.name || null,
        tags: latestItem.tags || [],
        continuesFromPreviousDay: false,
        continuesIntoNextDay: false
      });
    }

    return [...savedEntries, ...stagedEntries];
  }, [timedSegments, day, activityCategoryMap, categoryById, activityTagMap, activitySheetMap, archiveDrop.stagedDrops, archive?.items]);

  const sortedArchiveItems = useMemo(() => {
    const visible = (archive?.items || []).filter((item) => !archiveDrop.stagedArchiveIds.has(item.archiveId));
    if (archiveSortMode === "manual") return visible;
    const list = [...visible];
    if (archiveSortMode === "newest") {
      return list.sort((a, b) => String(b.archivedAt || "").localeCompare(String(a.archivedAt || "")));
    }
    if (archiveSortMode === "date") {
      return list.sort((a, b) => {
        const aTime = a.start ? new Date(a.start).getTime() : Number.POSITIVE_INFINITY;
        const bTime = b.start ? new Date(b.start).getTime() : Number.POSITIVE_INFINITY;
        return aTime - bTime || String(a.title || "").localeCompare(String(b.title || ""), "th");
      });
    }
    if (archiveSortMode === "title") {
      return list.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "th"));
    }
    if (archiveSortMode === "category") {
      const catName = (item) => categoryById.get(item.categoryId)?.name || "\uffff";
      return list.sort((a, b) => catName(a).localeCompare(catName(b), "th") || String(a.title || "").localeCompare(String(b.title || ""), "th"));
    }
    return list;
  }, [archive?.items, archiveDrop.stagedArchiveIds, archiveSortMode, categoryById]);

  const scheduleDrag = useDayViewScheduleDrag({
    dayStart,
    hourHeight,
    snapMinutes: activeZoom.minutes <= 15 ? 5 : 15,
    resizeSnapMinutes: 5,
    dayTimedEntries: baseTimedEntries,
    gridScrollRef,
    bodyRef,
    archivePanelRef,
    archiveItemCount: sortedArchiveItems.length,
    onArchiveActivity: archive?.onArchiveItem
      ? (entry, insertIndex = 0) => {
        setIsArchiveOpen(true);
        setArchiveSortMode("manual");
        if (entry.isStagedArchive) {
          archiveDrop.discardStagedDrop(entry.calendarId);
          if (entry.archiveId) archive?.onReorderItem?.(entry.archiveId, insertIndex);
          return;
        }
        if (entry.isStagedDuplicate) {
          onDiscardStagedDuplicate?.(entry.calendarId);
          return;
        }
        archive.onArchiveItem(entry, { insertIndex });
      }
      : null,
    onSaveTimes,
    onShowWarning
  });

  const showArchivePanel = Boolean(archive && (isArchiveOpen || scheduleDrag.activeDrag?.isOverArchive));
  const archiveDropInsertIdx = scheduleDrag.activeDrag?.isOverArchive
    ? Math.max(0, Math.min(sortedArchiveItems.length, scheduleDrag.activeDrag.archiveInsertIndex ?? 0))
    : -1;
  const archiveOrderSignature = sortedArchiveItems.map((item) => item.archiveId).join("|");

  useLayoutEffect(() => {
    const els = archiveCardElsRef.current;
    const prevRects = archiveCardRectsRef.current;
    const nextRects = new Map();
    const toAnimate = [];

    for (const [archiveId, el] of els.entries()) {
      if (!el || !el.isConnected) continue;
      // Temporarily clear transform to measure true target layout position
      const prevTransition = el.style.transition;
      const prevTransform = el.style.transform;
      el.style.transition = "none";
      el.style.transform = "";
      const rect = el.getBoundingClientRect();
      nextRects.set(archiveId, { left: rect.left, top: rect.top });
      const prev = prevRects.get(archiveId);
      if (prev) {
        const dx = prev.left - rect.left;
        const dy = prev.top - rect.top;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
          toAnimate.push(el);
        } else {
          el.style.transition = prevTransition;
          el.style.transform = prevTransform;
        }
      }
    }

    archiveCardRectsRef.current = nextRects;
    if (toAnimate.length === 0) return;

    // Force single layout reflow before playing smooth glide to new positions
    void toAnimate[0].offsetWidth;
    for (const el of toAnimate) {
      el.style.transition = "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "translate3d(0, 0, 0)";
    }
  }, [archiveDropInsertIdx, archiveOrderSignature, showArchivePanel]);

  const dayTimedEntries = useMemo(() => {
    return baseTimedEntries
      .map((entry) => {
        const draggingThis = scheduleDrag.activeDrag?.id === entry.calendarId ? scheduleDrag.activeDrag : null;
        const draft = scheduleDrag.draftTimes.get(entry.calendarId) || null;
        const effectiveStart = draggingThis?.start || draft?.start || entry.start;
        const effectiveEnd = draggingThis?.end || draft?.end || entry.end;
        const startMin = draggingThis ? draggingThis.startMin : minutesInDay(effectiveStart, dayStart);
        const endMin = draggingThis ? draggingThis.endMin : Math.min(1440, Math.max(startMin + 5, minutesInDay(effectiveEnd, dayStart)));
        return {
          ...entry,
          start: effectiveStart,
          end: effectiveEnd,
          startMin,
          endMin,
          durationMin: Math.max(1, Math.round((effectiveEnd.getTime() - effectiveStart.getTime()) / 60000))
        };
      })
      .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin || a.title.localeCompare(b.title));
  }, [baseTimedEntries, scheduleDrag.activeDrag, scheduleDrag.draftTimes, dayStart]);

  const dayAllDayEntries = useMemo(() => {
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    return allDayActivities
      .filter((activity) => activity.start < dayEnd && activity.end > dayStart)
      .map((activity) => {
        const normalizedId = normalizeActivityId(activity.calendarId);
        const categoryId = activityCategoryMap[normalizedId] || activity.source?.categoryId || null;
        const category = categoryId ? categoryById.get(categoryId) : null;
        const tags = activityTagMap?.[normalizedId] || [];
        return {
          ...activity,
          categoryName: category?.name || null,
          tags
        };
      });
  }, [allDayActivities, dayStart, activityCategoryMap, categoryById, activityTagMap]);

  const ARCHIVE_DROP_PREVIEW_ID = "__archive-drop-preview__";
  const activeArchiveDropPreview = archiveDrop.isScheduleDropActive &&
    archiveDrop.dropPreview &&
    isSameDay(archiveDrop.dropPreview.targetDate, day)
    ? archiveDrop.dropPreview
    : null;
  const overlapLayout = useMemo(() => {
    if (!activeArchiveDropPreview) return layoutOverlaps(dayTimedEntries);
    return layoutOverlaps([
      ...dayTimedEntries,
      {
        id: ARCHIVE_DROP_PREVIEW_ID,
        start: activeArchiveDropPreview.start,
        end: activeArchiveDropPreview.end,
        startMin: activeArchiveDropPreview.startMinute,
        endMin: activeArchiveDropPreview.endMinute,
        title: activeArchiveDropPreview.title
      }
    ]);
  }, [dayTimedEntries, activeArchiveDropPreview]);
  const maxOverlapCols = useMemo(() => {
    let maxCols = 1;
    for (const placement of Object.values(overlapLayout)) {
      if (!placement.hidden) maxCols = Math.max(maxCols, Math.min(placement.columns || 1, 3));
    }
    return maxCols;
  }, [overlapLayout]);
  const gridMinWidth = maxOverlapCols > 1 ? `max(100%, ${58 + maxOverlapCols * 220}px)` : "100%";
  dayTimedEntriesRef.current = dayTimedEntries;
  const conflictingCalendarIds = useMemo(() => {
    const startCounts = new Map();
    for (const entry of dayTimedEntries) {
      const bucket = Math.floor(entry.start.getTime() / 60000);
      startCounts.set(bucket, (startCounts.get(bucket) || 0) + 1);
    }
    const ids = new Set();
    for (const entry of dayTimedEntries) {
      const bucket = Math.floor(entry.start.getTime() / 60000);
      if ((startCounts.get(bucket) || 0) > 1) {
        ids.add(entry.calendarId);
      }
    }
    return ids;
  }, [dayTimedEntries]);
  const totalCount = dayAllDayEntries.length + dayTimedEntries.length;
  const nowMinutes = today.getHours() * 60 + today.getMinutes();

  useEffect(() => {
    const container = gridScrollRef.current;
    if (!container) return;
    const focusMinute = isToday
      ? Math.max(0, nowMinutes - 90)
      : dayTimedEntries.length > 0
        ? Math.max(0, dayTimedEntries[0].startMin - 60)
        : 7 * 60;
    const top = Math.max(0, (focusMinute / 60) * hourHeight);
    container.scrollTo({ top, behavior: "smooth" });
  }, [dayStart.getTime()]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const targetMinute = pendingZoomMinuteRef.current;
    if (targetMinute == null) return;
    pendingZoomMinuteRef.current = null;
    const container = gridScrollRef.current;
    if (!container) return;
    container.scrollTop = Math.max(0, (targetMinute / 60) * hourHeight - container.clientHeight / 2);
  }, [hourHeight]);

  useEffect(() => {
    const container = gridScrollRef.current;
    if (!container) return undefined;
    const onNativeWheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      setZoomIndex((current) => {
        const next = Math.max(0, Math.min(DAY_VIEW_ZOOM_SCALES.length - 1, current + (event.deltaY < 0 ? 1 : -1)));
        if (next !== current) {
          const currentHourHeight = getHourHeightForZoom(current);
          pendingZoomMinuteRef.current = ((container.scrollTop + container.clientHeight / 2) / currentHourHeight) * 60;
        }
        return next;
      });
      setShowZoomIndicator(true);
      if (zoomToastTimerRef.current) window.clearTimeout(zoomToastTimerRef.current);
      zoomToastTimerRef.current = window.setTimeout(() => {
        setShowZoomIndicator(false);
        zoomToastTimerRef.current = null;
      }, 1400);
    };
    container.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => {
      container.removeEventListener("wheel", onNativeWheel);
      if (zoomToastTimerRef.current) window.clearTimeout(zoomToastTimerRef.current);
    };
  }, []);

  const handleOpenActivity = (event, entry) => {
    event?.stopPropagation?.();
    if (scheduleDrag.justDraggedRef.current || entry.isStagedArchive || entry.isStagedDuplicate) return;
    if (isSelectionMode || event?.ctrlKey || event?.metaKey) {
      onToggleActivitySelection?.(entry.calendarId);
      return;
    }
    if (entry.isLocked) {
      onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข");
      return;
    }
    if (entry.source?.isOnboardingSample) {
      onAddActivity?.(entry.start, { preserveTime: true, end: entry.end, title: entry.title });
      return;
    }
    onEditActivity?.(entry.source);
  };

  const handleSaveEventDraft = async (calendarId) => {
    if (isStagedDuplicateId(calendarId)) {
      const stagedEntry = dayTimedEntries.find((entry) => entry.calendarId === calendarId);
      if (!stagedEntry) return false;
      const existingEntries = dayTimedEntries
        .filter((entry) => entry.calendarId !== calendarId)
        .map((entry) => ({
          id: entry.calendarId,
          title: entry.title,
          start: entry.start,
          end: entry.end
        }));
      const candidateEntries = [
        ...existingEntries,
        {
          id: calendarId,
          title: stagedEntry.title,
          start: stagedEntry.start,
          end: stagedEntry.end
        }
      ];
      const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
      if (violation) {
        onShowWarning?.(formatScheduleConstraintError(violation, "บันทึกไม่ได้"));
        return false;
      }
      const saved = await onSaveStagedDuplicate?.(calendarId, {
        start: stagedEntry.start,
        end: stagedEntry.end
      });
      if (saved) scheduleDrag.discardDraft(calendarId);
      return Boolean(saved);
    }
    if (!isStagedArchiveId(calendarId)) {
      return scheduleDrag.saveDraft(calendarId);
    }
    const stagedEntry = dayTimedEntries.find((entry) => entry.calendarId === calendarId);
    if (!stagedEntry) return false;

    const existingEntries = dayTimedEntries
      .filter((entry) => entry.calendarId !== calendarId)
      .map((entry) => ({
        id: entry.calendarId,
        title: entry.title,
        start: entry.start,
        end: entry.end
      }));
    const candidateEntries = [
      ...existingEntries,
      {
        id: calendarId,
        title: stagedEntry.title,
        start: stagedEntry.start,
        end: stagedEntry.end
      }
    ];
    const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
    if (violation) {
      onShowWarning?.(formatScheduleConstraintError(violation, "บันทึกไม่ได้"));
      return false;
    }

    const saved = await archiveDrop.saveStagedDrop(calendarId, {
      start: stagedEntry.start,
      end: stagedEntry.end
    });
    if (saved) scheduleDrag.discardDraft(calendarId);
    return saved;
  };

  const handleDiscardEventDraft = (calendarId) => {
    if (isStagedDuplicateId(calendarId)) {
      onDiscardStagedDuplicate?.(calendarId);
      scheduleDrag.discardDraft(calendarId);
      return;
    }
    if (isStagedArchiveId(calendarId)) {
      archiveDrop.discardStagedDrop(calendarId);
      scheduleDrag.discardDraft(calendarId);
      return;
    }
    scheduleDrag.discardDraft(calendarId);
  };

  const handleSlotClick = (startMinute) => {
    const slotDate = new Date(dayStart);
    slotDate.setHours(Math.floor(startMinute / 60), startMinute % 60, 0, 0);
    onAddActivity?.(slotDate, { preserveTime: true });
  };

  const handleOpenSheetAttach = (event, entry) => {
    const rect = event?.currentTarget?.getBoundingClientRect?.();
    setSheetPopover((current) => (
      current?.calendarId === entry.calendarId
        ? null
        : {
            calendarId: entry.calendarId,
            anchorRect: rect
              ? { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
              : { top: 120, bottom: 140, left: 240, right: 260 }
          }
    ));
  };

  const activeSheetEntry = sheetPopover
    ? dayTimedEntries.find((entry) => entry.calendarId === sheetPopover.calendarId) || null
    : null;

  const weekdayText = day.toLocaleDateString(locale, { weekday: "long" });
  const monthYearText = day.toLocaleDateString(locale, { month: "long", year: "numeric" });

  const dragMode = scheduleDrag.activeDrag?.mode || null;

  return (
    <div className={`activity-day-view${isResizingArchive ? " is-resizing-archive" : ""}${dragMode ? " is-dragging-event" : ""}${dragMode && dragMode !== "move" ? " is-resizing-event" : ""}${scheduleDrag.activeDrag?.isDetachedToCursor ? " is-detached-drag" : ""}`}>
      <header className="activity-day-view-header">
        <div className="activity-day-view-heading">
          <div className={`activity-day-view-date-badge${isToday ? " is-today" : ""}`}>
            <span className="activity-day-view-date-num">{day.getDate()}</span>
          </div>
          <div className="activity-day-view-date-meta">
            <div className="activity-day-view-date-title-row">
              <h2>{weekdayText}</h2>
              <button
                type="button"
                className={`activity-day-view-today-pill${isToday ? " is-today" : ""}`}
                onClick={() => (onGoToday ? onGoToday() : onSelectDay?.(new Date(today)))}
                aria-current={isToday ? "date" : undefined}
                title={isToday ? "วันนี้" : "กลับไปยังวันปัจจุบัน"}
              >
                วันนี้
              </button>
              <span className="activity-day-view-count">{totalCount} กิจกรรม</span>
            </div>
            <p>{monthYearText}</p>
          </div>
        </div>

        <div className="activity-day-view-actions">
          {archive && (
            <button
              type="button"
              className={`activity-day-view-archive-toggle${isArchiveOpen ? " is-active" : ""}`}
              aria-expanded={isArchiveOpen}
              aria-controls="activity-day-view-archive-panel"
              onClick={() => setIsArchiveOpen((open) => !open)}
              title={isArchiveOpen ? "ซ่อนคลังกิจกรรม" : "เปิดคลังกิจกรรมข้างตารางเวลา"}
            >
              <span>คลังกิจกรรม</span>
              <span className="activity-day-view-archive-badge">{archive.items.length}</span>
            </button>
          )}
          <button
            type="button"
            className="activity-day-view-add-btn"
            onClick={() => onAddActivity?.(day)}
          >
            + เพิ่มกิจกรรม
          </button>
          <div className="activity-day-view-step-group" role="group" aria-label="เปลี่ยนวัน">
            <button
              type="button"
              onClick={() => onNavigateDay?.(-1)}
              aria-label="วันก่อนหน้า"
              title="วันก่อนหน้า"
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => onNavigateDay?.(1)}
              aria-label="วันถัดไป"
              title="วันถัดไป"
            >
              ›
            </button>
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={timelineFullscreen ? "ออกจากเต็มจอ" : "แสดงปฏิทินเต็มจอ"}
              title={timelineFullscreen ? "ออกจากเต็มจอ" : "แสดงปฏิทินเต็มจอ"}
            >
              {timelineFullscreen ? "×" : "⛶"}
            </button>
          </div>
        </div>
      </header>

      <div
        ref={bodyRef}
        className={`activity-day-view-body${showArchivePanel ? " has-archive-open" : ""}`}
        style={showArchivePanel ? {
          "--day-archive-width": `${scheduleDrag.activeDrag?.isOverArchive ? clampArchiveWidth(MAX_ARCHIVE_WIDTH) : archiveWidth}px`
        } : undefined}
      >
        <aside className="activity-day-view-agenda" aria-label="รายการกิจกรรมของวันนี้">
          <div className="activity-day-view-agenda-head">
            <h3>กำหนดการวันนี้</h3>
            <span>{totalCount} รายการ</span>
          </div>

          {totalCount === 0 ? (
            <div className="activity-day-view-empty">
              <p>ยังไม่มีกิจกรรมในวันนี้</p>
              <button type="button" onClick={() => onAddActivity?.(day)}>
                + เพิ่มกิจกรรมแรกของวันนี้
              </button>
            </div>
          ) : (
            <ol className="activity-day-view-agenda-list">
              {dayAllDayEntries.map((entry) => (
                <li key={`agenda-all-day:${entry.calendarId}`}>
                  <button
                    type="button"
                    className={`activity-day-view-agenda-item${selectedActivityIds?.has(entry.calendarId) ? " is-series-selected" : ""}`}
                    style={{ "--block-color": entry.color.border }}
                    onClick={(event) => handleOpenActivity(event, entry)}
                    onContextMenu={(event) => onOpenContextMenu?.(event, entry)}
                  >
                    <span className="activity-day-view-agenda-dot" aria-hidden="true" />
                    <span className="activity-day-view-agenda-main">
                      <strong>{entry.isLocked ? "🔒 " : ""}{entry.title}</strong>
                      <small>ทั้งวัน</small>
                    </span>
                  </button>
                </li>
              ))}
              {dayTimedEntries.map((entry) => {
                const isOngoing =
                  isToday &&
                  entry.start instanceof Date &&
                  entry.end instanceof Date &&
                  entry.start.getTime() <= nowMs &&
                  nowMs < entry.end.getTime();
                return (
                <li key={`agenda:${entry.segmentId}`}>
                  <button
                    type="button"
                    className={`activity-day-view-agenda-item${isOngoing ? " is-ongoing" : ""}${selectedActivityIds?.has(entry.calendarId) ? " is-series-selected" : ""}`}
                    style={{ "--block-color": entry.color.border }}
                    onClick={(event) => handleOpenActivity(event, entry)}
                    onContextMenu={(event) => onOpenContextMenu?.(event, entry)}
                  >
                    <span className="activity-day-view-agenda-dot" aria-hidden="true" />
                    <span className="activity-day-view-agenda-main">
                      <strong>
                        {entry.isLocked ? "🔒 " : ""}
                        {entry.title}
                      </strong>
                      <small>
                        {formatTime(entry.start, language)}–{formatTime(entry.end, language)}
                      </small>
                      {entry.tags.length > 0 && (
                        <span className="activity-day-view-agenda-tags">
                          {entry.tags.map((tag) => (
                            <em key={tag}>#{tag}</em>
                          ))}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
                );
              })}
            </ol>
          )}
        </aside>

        <div
          className={`activity-day-view-schedule${archiveDrop.isScheduleDropActive ? " is-archive-drop-target" : ""}`}
          onDragEnter={archiveDrop.handleScheduleDragEnter}
          onDragOver={archiveDrop.handleScheduleDragOver}
          onDragLeave={archiveDrop.handleScheduleDragLeave}
          onDrop={archiveDrop.handleScheduleDrop}
        >
          {archiveDrop.isScheduleDropActive && archiveDrop.dropPreview && !archiveDrop.dropPreview.isLiveCanvas && (
            <div className="activity-day-view-archive-drop-hint" role="status" aria-live="polite">
              <span>
                {archiveDrop.dropPreview.usesCurrentTime
                  ? `วางลงวันนี้ (${formatTime(archiveDrop.dropPreview.start, language)}–${formatTime(archiveDrop.dropPreview.end, language)} · 1 ชม. · รอบันทึก)`
                  : `วางลงวันที่ ${archiveDrop.dropPreview.targetDate.toLocaleDateString(locale, { day: "numeric", month: "short" })} (${formatTime(archiveDrop.dropPreview.start, language)}–${formatTime(archiveDrop.dropPreview.end, language)} · รอบันทึก)`}
              </span>
            </div>
          )}
          {dayAllDayEntries.length > 0 && (
            <div className="activity-day-view-all-day" aria-label="กิจกรรมทั้งวัน">
              <span className="activity-day-view-all-day-label">ทั้งวัน</span>
              <div className="activity-day-view-all-day-list">
                {dayAllDayEntries.map((entry) => (
                  <button
                    key={`all-day:${entry.calendarId}`}
                    type="button"
                    className={`activity-day-view-all-day-chip${entry.isLocked ? " is-locked" : ""}${selectedActivityIds?.has(entry.calendarId) ? " is-series-selected" : ""}`}
                    style={{ "--block-color": entry.color.border }}
                    onClick={(event) => handleOpenActivity(event, entry)}
                    onContextMenu={(event) => onOpenContextMenu?.(event, entry)}
                    title={`${entry.title} · ทั้งวัน`}
                  >
                    <span>{entry.isLocked ? "🔒 " : ""}{entry.title}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <DayViewTabs
            tabKeys={openTabKeys}
            activeKey={activeTabKey}
            todayKey={todayTabKey}
            language={language}
            showZoomIndicator={showZoomIndicator}
            zoomLabel={activeZoom.label}
            onSelectTab={handleSelectDayTab}
            onCloseTab={handleCloseDayTab}
            onAddTab={handleAddDayTab}
            onReorderTabs={(src, dst, pos) => setOpenTabKeys((cur) => reorderDayTabKeys(cur, src, dst, pos))}
            onSortTabs={() => setOpenTabKeys((cur) => [...cur].sort())}
          />

          <div ref={gridScrollRef} className="activity-day-view-grid-scroll">
            <div
              className="activity-day-view-grid"
              style={{ height: `${24 * hourHeight}px`, minWidth: gridMinWidth }}
            >
              <div className="activity-day-view-hours" aria-hidden="true">
                {timeSlots.map((startMin) => (
                  <div
                    key={startMin}
                    className={`activity-day-view-hour-label${startMin % 60 !== 0 ? " is-subhour" : ""}`}
                    style={{ top: `${(startMin / 60) * hourHeight}px` }}
                  >
                    {minuteLabel(startMin)}
                  </div>
                ))}
              </div>

              <div ref={canvasRef} className="activity-day-view-canvas" role="region" aria-label="ตารางเวลารายชั่วโมง 00:00 ถึง 24:00">
                {timeSlots.map((startMin) => (
                  <button
                    key={startMin}
                    type="button"
                    className={`activity-day-view-hour-slot${startMin % 60 !== 0 ? " is-subhour" : ""}${activeZoom.minutes < 60 ? " is-zoomed" : ""}`}
                    style={{ top: `${(startMin / 60) * hourHeight}px`, height: `${activeZoom.slotHeight}px` }}
                    onClick={() => handleSlotClick(startMin)}
                    aria-label={`เพิ่มกิจกรรมเวลา ${minuteLabel(startMin)}`}
                    title={`คลิกเพื่อเพิ่มกิจกรรมเวลา ${minuteLabel(startMin)}`}
                  />
                ))}

                {isToday && (
                  <div
                    className="activity-day-view-now-line"
                    style={{ top: `${(nowMinutes / 60) * hourHeight}px` }}
                    aria-hidden="true"
                  >
                    <span className="activity-day-view-now-pill">{minuteLabel(nowMinutes)}</span>
                  </div>
                )}

                {dayTimedEntries.map((entry) => {
                  const placement = overlapLayout[entry.id] || {
                    column: 0,
                    columns: 1,
                    stackIndex: 0,
                    hidden: false,
                    hiddenCount: 0,
                    stackZ: 1
                  };
                  if (placement.hidden) return null;
                  const isDirty = Boolean(entry.isStagedArchive || entry.isStagedDuplicate || scheduleDrag.draftTimes.has(entry.calendarId));
                  return (
                    <DayViewEventBlock
                      key={entry.segmentId}
                      entry={entry}
                      placement={placement}
                      hourHeight={hourHeight}
                      language={language}
                      isSelected={Boolean(selectedActivityIds?.has(entry.calendarId))}
                      isDirty={isDirty}
                      isDragging={scheduleDrag.activeDrag?.id === entry.calendarId}
                      dragMode={scheduleDrag.activeDrag?.id === entry.calendarId ? scheduleDrag.activeDrag.mode : null}
                      isConflicting={Boolean(
                        (scheduleDrag.activeDrag?.id === entry.calendarId && scheduleDrag.activeDrag?.isConflicting) ||
                        (isDirty && conflictingCalendarIds.has(entry.calendarId))
                      )}
                      isSaving={Boolean(scheduleDrag.savingIds.has(entry.calendarId) || archiveDrop.savingStagedIds.has(entry.calendarId) || savingStagedDuplicateIds?.has(entry.calendarId))}
                      onOpen={handleOpenActivity}
                      onContextMenu={(entry.isStagedArchive || entry.isStagedDuplicate) ? undefined : onOpenContextMenu}
                      onStartDrag={scheduleDrag.startDrag}
                      onSaveDraft={handleSaveEventDraft}
                      onDiscardDraft={handleDiscardEventDraft}
                      onOpenSheetAttach={onSetActivitySheets ? handleOpenSheetAttach : undefined}
                    />
                  );
                })}

                {scheduleDrag.activeDrag && (scheduleDrag.activeDrag.mode === "resize-top" || scheduleDrag.activeDrag.mode === "resize-bottom") && (() => {
                  const resizeDrag = scheduleDrag.activeDrag;
                  const edgeMin = resizeDrag.mode === "resize-top" ? resizeDrag.startMin : resizeDrag.endMin;
                  const edgeTopPx = (edgeMin / 60) * hourHeight;
                  const durationMin = Math.max(5, resizeDrag.endMin - resizeDrag.startMin);
                  const placeBadgeAbove = resizeDrag.mode === "resize-top"
                    ? edgeTopPx >= 28
                    : edgeTopPx > 24 * hourHeight - 28;
                  return (
                    <div
                      className={`activity-day-view-resize-guide ${placeBadgeAbove ? "is-badge-above" : "is-badge-below"}${resizeDrag.isConflicting ? " is-conflicting" : ""}`}
                      style={{
                        top: `${edgeTopPx}px`,
                        "--resize-color": resizeDrag.isConflicting ? "#d93025" : (resizeDrag.color || "#2d4fe8")
                      }}
                      aria-hidden="true"
                    >
                      <span className="activity-day-view-resize-badge">
                        {formatTime(resizeDrag.start, language)} – {formatTime(resizeDrag.end, language)} · {durationLabel(durationMin)}
                      </span>
                    </div>
                  );
                })()}

                {activeArchiveDropPreview && (() => {
                  const preview = activeArchiveDropPreview;
                  const topPx = (preview.startMinute / 60) * hourHeight;
                  const heightPx = Math.max(24, ((preview.endMinute - preview.startMinute) / 60) * hourHeight - 2);
                  const isCompact = heightPx < 44;
                  const previewBucket = Math.floor(preview.start.getTime() / 60000);
                  const isSameStartConflict = dayTimedEntries.some(
                    (entry) => Math.floor(entry.start.getTime() / 60000) === previewBucket
                  );
                  const previewPlacement = overlapLayout[ARCHIVE_DROP_PREVIEW_ID] || {
                    column: 0,
                    columns: 1,
                    stackIndex: 0,
                    hidden: false
                  };
                  const isOverflowConflict = Boolean(previewPlacement.hidden);
                  const isPreviewConflicting = isSameStartConflict || isOverflowConflict;
                  const visibleCols = Math.min(Math.max(previewPlacement.columns || 1, 1), 3);
                  const colWidth = 100 / visibleCols;
                  const stackIndex = isOverflowConflict ? visibleCols - 1 : (previewPlacement.stackIndex || 0);
                  const leftPct = stackIndex * colWidth;
                  return (
                    <>
                      <div
                        className={`activity-day-view-archive-drop-guide${isPreviewConflicting ? " is-conflicting" : ""}`}
                        style={{ top: `${topPx}px` }}
                        aria-hidden="true"
                      />
                      <div
                        className={`activity-day-view-event is-archive-drop-preview${isCompact ? " is-compact" : ""}${isPreviewConflicting ? " is-conflicting" : ""}`}
                        style={{
                          top: `${topPx}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 4px)`,
                          width: `calc(${colWidth}% - 8px)`,
                          zIndex: 19,
                          "--block-color": preview.color || "#16a34a"
                        }}
                        aria-live="polite"
                      >
                        <span className="activity-day-view-event-time">
                          <span>{formatTime(preview.start, language)} – {formatTime(preview.end, language)}</span>
                          <span className="activity-day-view-archive-preview-badge">
                            {isSameStartConflict ? "⚠ เวลาเริ่มซ้ำ" : isOverflowConflict ? "⚠ ซ้อนเกิน 3" : "รอบันทึก"}
                          </span>
                        </span>
                        <span className="activity-day-view-event-body">
                          <strong className="activity-day-view-event-title">{preview.title}</strong>
                          {!isCompact && heightPx >= 76 && (
                            <span className="activity-day-view-event-meta">
                              <span>{durationLabel(preview.endMinute - preview.startMinute)}</span>
                            </span>
                          )}
                        </span>
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>
        </div>

        {showArchivePanel && (
          <aside
            ref={archivePanelRef}
            id="activity-day-view-archive-panel"
            className={`activity-day-view-archive${scheduleDrag.activeDrag?.isOverArchive ? " is-timeline-drop-target" : ""}`}
            aria-label="คลังกิจกรรม"
          >
            {scheduleDrag.activeDrag?.isOverArchive && (
              <div className="activity-day-view-archive-receive-hint" role="status" aria-live="polite">
                ปล่อยเพื่อเก็บ “{scheduleDrag.activeDrag.title}” เข้าคลัง
              </div>
            )}
            <div
              className={`activity-day-view-archive-resizer${isResizingArchive ? " is-resizing" : ""}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="ลากเพื่อปรับขนาดคลังกิจกรรม"
              aria-valuemin={MIN_ARCHIVE_WIDTH}
              aria-valuemax={MAX_ARCHIVE_WIDTH}
              aria-valuenow={archiveWidth}
              tabIndex={0}
              title="ลากเพื่อย่อ/ขยายความกว้าง (ดับเบิลคลิกเพื่อรีเซ็ต)"
              onPointerDown={handleArchiveResizeStart}
              onDoubleClick={() => setArchiveWidth(clampArchiveWidth(DEFAULT_ARCHIVE_WIDTH))}
              onKeyDown={handleArchiveResizeKeyDown}
            />
            <div className="activity-day-view-archive-head">
              <div className="activity-day-view-archive-head-title">
                <h3>คลังกิจกรรม</h3>
                <span>{sortedArchiveItems.length}</span>
              </div>
              <div className="activity-day-view-archive-head-actions">
                <button
                  type="button"
                  className="activity-day-view-archive-add"
                  onClick={archive.onAddDraft}
                >
                  + เพิ่ม
                </button>
                <button
                  type="button"
                  className="activity-day-view-archive-close"
                  onClick={() => setIsArchiveOpen(false)}
                  aria-label="ปิดคลังกิจกรรม"
                  title="ปิดคลังกิจกรรม"
                >
                  ×
                </button>
              </div>
            </div>

            <div className="activity-day-view-archive-toolbar" role="group" aria-label="จัดระเบียบคลังกิจกรรม">
              {[
                { key: "manual", label: "จัดเอง" },
                { key: "newest", label: "ล่าสุด" },
                { key: "date", label: "วันเวลา" },
                { key: "title", label: "ก-ฮ" },
                { key: "category", label: "หมวดหมู่" }
              ].map((option) => (
                <button
                  key={option.key}
                  type="button"
                  className={`activity-day-view-archive-sort-btn${archiveSortMode === option.key ? " is-active" : ""}`}
                  aria-pressed={archiveSortMode === option.key}
                  onClick={() => setArchiveSortMode(option.key)}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {sortedArchiveItems.length === 0 && !scheduleDrag.activeDrag?.isOverArchive ? (
              <div className="activity-day-view-empty">
                <p>ยังไม่มีกิจกรรมที่เก็บไว้</p>
                <button type="button" onClick={archive.onAddDraft}>
                  + เพิ่มกิจกรรมลงคลัง
                </button>
              </div>
            ) : (
              <ol className="activity-day-view-archive-list">
                {(() => {
                  const dropInsertIdx = archiveDropInsertIdx;
                  const nodes = [];
                  sortedArchiveItems.forEach((item, index) => {
                    if (index === dropInsertIdx) nodes.push({ type: "drop-slot" });
                    nodes.push({ type: "item", item });
                  });
                  if (dropInsertIdx === sortedArchiveItems.length) {
                    nodes.push({ type: "drop-slot" });
                  }
                  return nodes.map((node) => {
                    if (node.type === "drop-slot") {
                      return (
                        <li
                          key="__archive-drop-slot__"
                          className="activity-day-view-archive-drop-slot"
                          style={{ "--slot-color": scheduleDrag.activeDrag.color || "#16a34a" }}
                          aria-live="polite"
                        >
                          <span className="activity-day-view-archive-drop-slot-badge">พร้อมเก็บเข้าคลัง</span>
                          <strong className="activity-day-view-archive-drop-slot-title">
                            {scheduleDrag.activeDrag.title}
                          </strong>
                          {scheduleDrag.activeDrag.origStart && scheduleDrag.activeDrag.origEnd && (
                            <span className="activity-day-view-archive-drop-slot-time">
                              {formatTime(scheduleDrag.activeDrag.origStart, language)} – {formatTime(scheduleDrag.activeDrag.origEnd, language)}
                            </span>
                          )}
                          <span className="activity-day-view-archive-drop-slot-hint">
                            ปล่อยเพื่อเก็บ · ลากออกเพื่อยกเลิก
                          </span>
                        </li>
                      );
                    }
                    const { item } = node;
                    const categoryColor = categories.find((category) => category.id === item.categoryId)?.color || "transparent";
                    const isAddingTag = Object.hasOwn(archive.tagDrafts, item.archiveId);
                    return (
                      <li
                        key={item.archiveId}
                        ref={(el) => {
                          if (el) archiveCardElsRef.current.set(item.archiveId, el);
                          else archiveCardElsRef.current.delete(item.archiveId);
                        }}
                        className={`activity-day-view-archive-card${archiveDrop.draggingArchiveId === item.archiveId ? " is-dragging" : ""}`}
                        draggable
                        onDragStart={(event) => archiveDrop.handleCardDragStart(event, item)}
                        onDragEnd={archiveDrop.handleCardDragEnd}
                        title="ลากไปวางบน Timeline (รอบันทึก)"
                      >
                      <div className="activity-day-view-archive-card-top">
                        <input
                          className="activity-day-view-archive-title"
                          autoFocus={archive.titleToFocus === item.archiveId}
                          value={item.title}
                          onFocus={() => {
                            if (archive.titleToFocus === item.archiveId) archive.setTitleToFocus(null);
                          }}
                          onChange={(event) => archive.onUpdateItem(item.archiveId, "title", event.target.value)}
                          aria-label="ชื่อกิจกรรม"
                        />
                        <div className="activity-day-view-archive-card-actions">
                          <button
                            type="button"
                            className="is-edit"
                            onClick={() => archive.onEditItem(item)}
                            aria-label={`แก้ไข ${item.title}`}
                            title="แก้ไขกิจกรรม"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            className="is-restore"
                            onClick={() => archive.onRestoreItem(item)}
                            aria-label={`ส่ง ${item.title} กลับไป Timeline`}
                            title="ส่งไป Timeline"
                          >
                            ↗
                          </button>
                          <button
                            type="button"
                            className="is-delete"
                            onClick={() => archive.onDeleteItem(item.archiveId)}
                            aria-label={`ลบ ${item.title} ออกจากคลัง`}
                            title="ลบจากคลัง"
                          >
                            🗑
                          </button>
                        </div>
                      </div>

                      <div className="activity-day-view-archive-meta-row">
                        {(item.tags || []).map((tag) => (
                          <small className="activity-day-view-archive-tag" key={tag}>
                            #{tag}
                            <button
                              type="button"
                              onClick={() => archive.onUpdateItem(
                                item.archiveId,
                                "tags",
                                (item.tags || []).filter((savedTag) => savedTag !== tag)
                              )}
                              aria-label={`ลบ tag ${tag}`}
                            >
                              ✕
                            </button>
                          </small>
                        ))}
                        {isAddingTag ? (
                          <input
                            className="activity-day-view-archive-tag-input"
                            autoFocus
                            value={archive.tagDrafts[item.archiveId]}
                            placeholder="tag"
                            onChange={(event) => archive.setTagDrafts((current) => ({ ...current, [item.archiveId]: event.target.value }))}
                            onBlur={() => archive.setTagDrafts((current) => {
                              const next = { ...current };
                              delete next[item.archiveId];
                              return next;
                            })}
                            onKeyDown={(event) => {
                              if (event.key !== "Enter") return;
                              event.preventDefault();
                              const tag = archive.tagDrafts[item.archiveId]?.trim();
                              if (tag) archive.onUpdateItem(item.archiveId, "tags", [...(item.tags || []), tag]);
                              archive.setTagDrafts((current) => {
                                const next = { ...current };
                                delete next[item.archiveId];
                                return next;
                              });
                            }}
                          />
                        ) : (
                          <button
                            type="button"
                            className="activity-day-view-archive-tag-add"
                            onClick={() => archive.setTagDrafts((current) => ({ ...current, [item.archiveId]: "" }))}
                            aria-label="ใส่ tag"
                            title="เพิ่ม tag"
                          >
                            + Tag
                          </button>
                        )}
                        {item.start && (
                          <span className="activity-day-view-archive-date">
                            {new Date(item.start).toLocaleDateString(language === "th" ? "th-TH" : "en-GB", { day: "numeric", month: "short" })}
                          </span>
                        )}
                      </div>

                      <div className="activity-day-view-archive-fields">
                        <label className="activity-day-view-archive-field">
                          <span>เริ่ม</span>
                          <span className="activity-day-view-archive-time-wrap">
                            <input
                              type="datetime-local"
                              value={toDateTimeLocalValue(item.start)}
                              onChange={(event) => archive.onUpdateItem(item.archiveId, "start", event.target.value)}
                            />
                            {!item.start && <em>-- --</em>}
                          </span>
                          <button type="button" onClick={() => archive.onUpdateItem(item.archiveId, "start", "")} aria-label="ล้างเวลาเริ่ม">✕</button>
                        </label>
                        <label className="activity-day-view-archive-field">
                          <span>จบ</span>
                          <span className="activity-day-view-archive-time-wrap">
                            <input
                              type="datetime-local"
                              value={toDateTimeLocalValue(item.end)}
                              onChange={(event) => archive.onUpdateItem(item.archiveId, "end", event.target.value)}
                            />
                            {!item.end && <em>-- --</em>}
                          </span>
                          <button type="button" onClick={() => archive.onUpdateItem(item.archiveId, "end", "")} aria-label="ล้างเวลาจบ">✕</button>
                        </label>
                        <label className="activity-day-view-archive-category">
                          <span
                            className="activity-day-view-archive-category-dot"
                            style={{ backgroundColor: categoryColor }}
                          />
                          <select
                            value={item.categoryId || ""}
                            onChange={(event) => archive.onUpdateCategory(item, event.target.value || null)}
                          >
                            <option value="">ไม่กำหนดหมวดหมู่</option>
                            {categories.map((category) => (
                              <option key={category.id} value={category.id}>{category.name}</option>
                            ))}
                          </select>
                          {item.categoryId && (
                            <button
                              type="button"
                              onClick={() => archive.onUpdateCategory(item, null)}
                              aria-label="ลบหมวดหมู่"
                            >
                              ✕
                            </button>
                          )}
                        </label>
                      </div>
                    </li>
                    );
                  });
                })()}
              </ol>
            )}
          </aside>
        )}
      </div>

      {activeSheetEntry && sheetPopover && (
        <DayViewSheetPopover
          entry={activeSheetEntry}
          anchorRect={sheetPopover.anchorRect}
          sheets={activeSheetEntry.sheets || []}
          onSaveSheets={(calendarId, nextSheets) => (
            onSetActivitySheets?.(normalizeActivityId(calendarId), nextSheets)
          )}
          onClose={() => setSheetPopover(null)}
        />
      )}

      {scheduleDrag.activeDrag?.isDetachedToCursor && (
        <div
          className="activity-day-view-drag-ghost"
          style={{
            left: `${scheduleDrag.activeDrag.clientX - scheduleDrag.activeDrag.dragCardWidth / 2}px`,
            top: `${scheduleDrag.activeDrag.clientY - scheduleDrag.activeDrag.dragCardHeight / 2}px`,
            width: `${scheduleDrag.activeDrag.dragCardWidth}px`,
            minHeight: `${scheduleDrag.activeDrag.dragCardHeight}px`,
            "--block-color": scheduleDrag.activeDrag.color || "#2d4fe8"
          }}
          aria-hidden="true"
        >
          <span className="activity-day-view-drag-ghost-time">
            {formatTime(scheduleDrag.activeDrag.origStart, language)} – {formatTime(scheduleDrag.activeDrag.origEnd, language)}
          </span>
          <strong className="activity-day-view-drag-ghost-title">
            {scheduleDrag.activeDrag.title}
          </strong>
        </div>
      )}

      {archiveDrop.dragCursor && (() => {
        const { item, x, y } = archiveDrop.dragCursor;
        const category = categoryById.get(item.categoryId);
        const accentColor = category?.color || item.color || "#16a34a";
        const startDate = item.start ? new Date(item.start) : null;
        const endDate = item.end ? new Date(item.end) : null;
        const hasValidTime = startDate && endDate && !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime());
        return (
          <div
            className="activity-day-view-archive-drag-ghost"
            style={{
              left: `${x - 108}px`,
              top: `${y - 82}px`,
              "--archive-accent": accentColor
            }}
            aria-hidden="true"
          >
            <div className="activity-day-view-archive-drag-ghost-top">
              <strong className="activity-day-view-archive-drag-ghost-title">{item.title || "กิจกรรมใหม่"}</strong>
            </div>
            {(item.tags || []).length > 0 && (
              <div className="activity-day-view-archive-drag-ghost-tags">
                {(item.tags || []).slice(0, 3).map((tag) => (
                  <small className="activity-day-view-archive-tag" key={tag}>#{tag}</small>
                ))}
              </div>
            )}
            <div className="activity-day-view-archive-drag-ghost-fields">
              <div className="activity-day-view-archive-drag-ghost-row">
                <span>เวลา</span>
                <em>{hasValidTime ? `${formatTime(startDate, language)} – ${formatTime(endDate, language)}` : "-- --"}</em>
              </div>
              <div className="activity-day-view-archive-drag-ghost-row">
                <span className="activity-day-view-archive-category-dot" style={{ backgroundColor: category?.color || "transparent" }} />
                <em>{category?.name || "ไม่กำหนดหมวดหมู่"}</em>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
