import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatTime, isSameDay } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  MAX_OVERLAP_STACKS,
  MAX_STAGING_OVERLAP_STACKS,
  detectScheduleConstraintViolation,
  exceedsOverlapLimit,
  formatScheduleConstraintError,
  layoutOverlaps
} from "../../../shared/lib/timeline-layout.js";
import { durationLabel, minuteLabel } from "../lib/daily-planner-layout.js";
import ThemeToggleButton from "../../../shared/ui/theme-toggle-button.jsx";
import { isPointInTimelinePreviewBox } from "../lib/day-view-drag-preview.js";
import { useDayViewScheduleDrag } from "../hooks/use-day-view-schedule-drag.js";
import { isStagedArchiveId, useDayViewArchiveDrop } from "../hooks/use-day-view-archive-drop.js";
import { useDayViewQuickMove } from "../hooks/use-day-view-quick-move.js";
import { useDayViewLinkDrag } from "../hooks/use-day-view-link-drag.js";
import { isStagedDuplicateId } from "../hooks/use-week-spine-time-changes.js";
import { DAY_VIEW_ZOOM_SCALES, buildTimeSlots, getHourHeightForZoom } from "./day-view-zoom-bar.jsx";
import DayViewEventBlock from "./day-view-event-block.jsx";
import DayViewSheetPopover, { AttachmentLinkIcon } from "./day-view-sheet-popover.jsx";
import DayViewTabs, { fromDayTabKey, reorderDayTabKeys, toDayTabKey } from "./day-view-tabs.jsx";
import DayTabDatePicker from "./day-tab-date-picker.jsx";
import CycleYearDatePicker from "./cycle-year-date-picker.jsx";
import ActivityArchivePanel, { DEFAULT_ARCHIVE_WIDTH } from "./activity-archive-panel.jsx";
import ActivityAppModeSwitch from "./activity-app-mode-switch.jsx";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import { mergeActivitySheets } from "../lib/google-sheet-links.js";
import "../styles/activity-day-view.css";

const DAY_VIEW_THEME_STORAGE_KEY = "times-activity-day-view-theme";

function readInitialDayViewTheme() {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(DAY_VIEW_THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

function minutesInDay(date, dayStart) {
  return Math.max(0, Math.min(1440, Math.round((date.getTime() - dayStart.getTime()) / 60000)));
}

export default function ActivityDayView({
  day,
  today,
  weekStart,
  weekEnd,
  weekDays = [],
  viewMode = "day",
  onSelectViewMode = null,
  onPickCycleDate = null,
  onSelectAppMode = null,
  cozyUnreadCount = 0,
  headerUtilities = null,
  reminderTimelineBridge = null,
  language = "th",
  timedSegments = [],
  allDayActivities = [],
  categories = [],
  activityCategoryMap = {},
  activityTagMap = {},
  activitySheetMap = {},
  onSetActivitySheets = null,
  onSetActivityLocation = null,
  onQuickRenameActivity = null,
  onDeleteActivity = null,
  onDeleteSeries = null,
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
  linkVault = null,
  archivePanelState = null,
  pendingQuickMove = null,
  onClearPendingQuickMove = null,
  savingStagedDuplicateIds = null,
  onSaveStagedDuplicate = null,
  onDiscardStagedDuplicate = null,
  theme: controlledTheme = null,
  onToggleTheme = null
}) {
  const gridScrollRef = useRef(null);
  const canvasRef = useRef(null);
  const scheduleBarRef = useRef(null);
  const dayTimedEntriesRef = useRef([]);
  const bodyRef = useRef(null);
  const agendaRef = useRef(null);
  const archivePanelRef = useRef(null);
  const pendingZoomMinuteRef = useRef(null);
  const zoomToastTimerRef = useRef(null);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [showZoomIndicator, setShowZoomIndicator] = useState(false);
  const [showReminderChips, setShowReminderChips] = useState(() => {
    try {
      return window.localStorage.getItem("times-activity-day-view-show-reminder-chips") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("times-activity-day-view-show-reminder-chips", showReminderChips ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [showReminderChips]);
  const [showAgendaPanel, setShowAgendaPanel] = useState(() => {
    try {
      return window.localStorage.getItem("times-activity-day-view-show-agenda") !== "0";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("times-activity-day-view-show-agenda", showAgendaPanel ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [showAgendaPanel]);
  const [agendaCalendarType, setAgendaCalendarType] = useState(() => {
    try {
      return window.localStorage.getItem("times-activity-day-view-agenda-calendar-type") === "cycle"
        ? "cycle"
        : "standard";
    } catch {
      return "standard";
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("times-activity-day-view-agenda-calendar-type", agendaCalendarType);
    } catch {
      // ignore storage errors
    }
  }, [agendaCalendarType]);
  const [isPointerInArchiveSlot, setIsPointerInArchiveSlot] = useState(false);
  const [lockedAgendaShimmer, setLockedAgendaShimmer] = useState(null);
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
    if (openTabKeys.length <= 1) return;
    const idx = openTabKeys.indexOf(key);
    const next = openTabKeys.filter((item) => item !== key);
    if (next.length === openTabKeys.length) return;
    setOpenTabKeys(next);
    if (key === activeTabKey) {
      const fallbackKey = next[Math.min(idx, next.length - 1)] || next[0];
      if (fallbackKey) onSelectDay?.(fromDayTabKey(fallbackKey));
    }
  };
  const [localArchiveOpen, setLocalArchiveOpen] = useState(true);
  const [localArchiveWidth, setLocalArchiveWidth] = useState(DEFAULT_ARCHIVE_WIDTH);
  const isArchiveOpen = archivePanelState ? archivePanelState.isOpen : localArchiveOpen;
  const setIsArchiveOpen = archivePanelState ? archivePanelState.setIsOpen : setLocalArchiveOpen;
  const archiveWidth = archivePanelState ? archivePanelState.width : localArchiveWidth;
  const setArchiveWidth = archivePanelState ? archivePanelState.setWidth : setLocalArchiveWidth;
  const [isResizingArchive, setIsResizingArchive] = useState(false);
  const [sheetPopover, setSheetPopover] = useState(null);
  const [editingLocationCalendarId, setEditingLocationCalendarId] = useState(null);
  const [pendingTrashEntry, setPendingTrashEntry] = useState(null);
  const [isDeletingTrash, setIsDeletingTrash] = useState(false);
  const [localDayViewTheme, setLocalDayViewTheme] = useState(readInitialDayViewTheme);
  const dayViewTheme = controlledTheme ?? localDayViewTheme;
  const isDarkTheme = dayViewTheme === "dark";
  const handleToggleDayViewTheme = () => {
    if (onToggleTheme) {
      onToggleTheme();
      return;
    }
    setLocalDayViewTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(DAY_VIEW_THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      return next;
    });
  };
  const [nowMs, setNowMs] = useState(() => Date.now());
  const activeZoom = DAY_VIEW_ZOOM_SCALES[zoomIndex] || DAY_VIEW_ZOOM_SCALES[0];
  const hourHeight = getHourHeightForZoom(zoomIndex);
  const timeSlots = useMemo(() => buildTimeSlots(activeZoom.minutes), [activeZoom.minutes]);
  const reminderChipGroups = useMemo(() => {
    if (!showReminderChips) return [];
    const reminders = reminderTimelineBridge?.reminders;
    const getSlotsOnDate = reminderTimelineBridge?.getSlotsOnDate;
    if (!Array.isArray(reminders) || reminders.length === 0 || typeof getSlotsOnDate !== "function") return [];
    const targetDay = fromDayTabKey(activeTabKey);
    const slotStep = activeZoom.minutes || 60;
    const reminderSlots = reminders
      .filter((r) => r && r.enabled && !r.completedAt)
      .map((r) => ({ reminder: r, minutes: getSlotsOnDate(r, targetDay) || [] }))
      .filter((item) => item.minutes.length > 0);
    if (reminderSlots.length === 0) return [];
    const groups = [];
    for (const startMin of timeSlots) {
      const endMin = startMin + slotStep;
      const flags = [];
      for (const { reminder, minutes } of reminderSlots) {
        for (const slotMinute of minutes) {
          if (slotMinute >= startMin && slotMinute < endMin) {
            flags.push(reminder);
            break;
          }
        }
      }
      if (flags.length > 0) {
        groups.push({ startMin, flags });
      }
    }
    return groups;
  }, [showReminderChips, reminderTimelineBridge, activeTabKey, timeSlots, activeZoom.minutes]);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const isToday = isSameDay(day, today);

  useEffect(() => {
    if (!isToday) return undefined;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, [isToday]);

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
    scheduleBarRef,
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

  const quickMove = useDayViewQuickMove({
    pendingQuickMove,
    activeTabKey,
    dayStart,
    hourHeight,
    snapMinutes: activeZoom.minutes <= 15 ? 5 : 15,
    dayTimedEntriesRef,
    gridScrollRef,
    canvasRef,
    onSaveTimes,
    onShowWarning,
    onClearPendingQuickMove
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
          sheets,
          location: typeof segment.source?.location === "string" ? segment.source.location : ""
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

  const visibleArchiveItems = useMemo(
    () => (archive?.items || []).filter((item) => !archiveDrop.stagedArchiveIds.has(item.archiveId)),
    [archive?.items, archiveDrop.stagedArchiveIds]
  );

  const handleTrashActivity = (entry) => {
    if (!entry || entry.isLocked) {
      onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนลบ");
      return;
    }
    if (entry.isStagedArchive) {
      archiveDrop.discardStagedDrop(entry.calendarId);
      return;
    }
    if (entry.isStagedDuplicate) {
      onDiscardStagedDuplicate?.(entry.calendarId);
      return;
    }
    if (entry.source?.recurringEventId && onDeleteSeries) {
      setPendingTrashEntry(entry);
      return;
    }
    onDeleteActivity?.(entry.calendarId);
  };

  useEffect(() => {
    if (!pendingTrashEntry) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !isDeletingTrash) {
        setPendingTrashEntry(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pendingTrashEntry, isDeletingTrash]);

  const scheduleDrag = useDayViewScheduleDrag({
    dayStart,
    hourHeight,
    snapMinutes: activeZoom.minutes <= 15 ? 5 : 15,
    resizeSnapMinutes: 5,
    dayTimedEntries: baseTimedEntries,
    gridScrollRef,
    canvasRef,
    bodyRef,
    archivePanelRef,
    trashZoneRef: agendaRef,
    archiveItemCount: visibleArchiveItems.length,
    onArchiveActivity: archive?.onArchiveItem
      ? (entry, insertIndex = 0) => {
        setIsArchiveOpen(true);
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
    onTrashActivity: (onDeleteActivity || onDeleteSeries) ? handleTrashActivity : null,
    onSaveTimes,
    onShowWarning
  });

  const linkDrag = useDayViewLinkDrag({
    linkVault,
    dayTimedEntriesRef,
    gridScrollRef,
    archivePanelRef,
    onSetActivitySheets,
    onShowWarning,
    onOpenArchivePanel: () => setIsArchiveOpen(true)
  });

  const showArchivePanel = Boolean(
    archive && (isArchiveOpen || scheduleDrag.activeDrag?.isOverArchive || (linkVault && linkDrag.draggingEventLink))
  );
  const isAnyLinkDragActive = Boolean(linkDrag.draggingVaultLink || linkDrag.draggingEventLink);
  const linkNavHoverTimerRef = useRef(null);
  const [linkNavHoverDir, setLinkNavHoverDir] = useState(0);

  const clearLinkNavHover = () => {
    if (linkNavHoverTimerRef.current) {
      window.clearTimeout(linkNavHoverTimerRef.current);
      linkNavHoverTimerRef.current = null;
    }
    setLinkNavHoverDir(0);
  };

  useEffect(() => {
    if (!isAnyLinkDragActive) clearLinkNavHover();
    return () => {
      if (linkNavHoverTimerRef.current) {
        window.clearTimeout(linkNavHoverTimerRef.current);
        linkNavHoverTimerRef.current = null;
      }
    };
  }, [isAnyLinkDragActive]);

  const handleLinkNavDragOver = (event, delta) => {
    if (!isAnyLinkDragActive) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    if (linkNavHoverDir === delta) return;
    clearLinkNavHover();
    setLinkNavHoverDir(delta);
    linkNavHoverTimerRef.current = window.setTimeout(() => {
      linkNavHoverTimerRef.current = null;
      onNavigateDay?.(delta);
      setLinkNavHoverDir(0);
    }, 380);
  };

  const dayTimedEntries = useMemo(() => {
    return baseTimedEntries
      .map((entry) => {
        const resizingThis =
          scheduleDrag.activeDrag?.id === entry.calendarId && scheduleDrag.activeDrag?.mode !== "move"
            ? scheduleDrag.activeDrag
            : null;
        const draft = scheduleDrag.draftTimes.get(entry.calendarId) || null;
        const optimisticQuick = quickMove.optimisticPlaced && (
          quickMove.optimisticPlaced.calendarId === entry.calendarId ||
          quickMove.optimisticPlaced.normalizedId === normalizeActivityId(entry.calendarId)
        )
          ? quickMove.optimisticPlaced
          : null;
        const effectiveStart = resizingThis?.start || optimisticQuick?.start || draft?.start || entry.start;
        const effectiveEnd = resizingThis?.end || optimisticQuick?.end || draft?.end || entry.end;
        const startMin = resizingThis ? resizingThis.startMin : minutesInDay(effectiveStart, dayStart);
        const endMin = resizingThis ? resizingThis.endMin : Math.min(1440, Math.max(startMin + 5, minutesInDay(effectiveEnd, dayStart)));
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
  }, [baseTimedEntries, scheduleDrag.activeDrag, scheduleDrag.draftTimes, quickMove.optimisticPlaced, dayStart]);

  const TIMELINE_DROP_PREVIEW_ID = "__timeline-drop-preview__";
  const activeQuickMovePreview =
    quickMove.isActive && quickMove.previewSlot && pendingQuickMove
      ? {
          start: quickMove.previewSlot.start,
          end: quickMove.previewSlot.end,
          startMinute: quickMove.previewSlot.startMinute,
          endMinute: quickMove.previewSlot.endMinute,
          title: pendingQuickMove.title,
          color: pendingQuickMove.color || "#16a34a",
          excludedEntryId: pendingQuickMove.calendarId,
          excludedNormalizedId: pendingQuickMove.normalizedId,
          isQuickMove: true
        }
      : null;
  const activeArchiveDropPreview = archiveDrop.isScheduleDropActive &&
    archiveDrop.dropPreview?.isLiveCanvas &&
    isSameDay(archiveDrop.dropPreview.targetDate, day)
    ? {
        ...archiveDrop.dropPreview,
        excludedEntryId: null
      }
    : null;
  const activeTimelineMovePreview =
    scheduleDrag.activeDrag?.mode === "move" &&
    !scheduleDrag.activeDrag?.isOverArchive &&
    !scheduleDrag.activeDrag?.isInTrashZone
      ? {
          start: scheduleDrag.activeDrag.start,
          end: scheduleDrag.activeDrag.end,
          startMinute: scheduleDrag.activeDrag.startMin,
          endMinute: scheduleDrag.activeDrag.endMin,
          title: scheduleDrag.activeDrag.title,
          color: scheduleDrag.activeDrag.color || "#16a34a",
          excludedEntryId: scheduleDrag.activeDrag.id
        }
      : null;
  const activeTimelinePreview = activeQuickMovePreview || activeTimelineMovePreview || activeArchiveDropPreview;
  const overlapLayout = useMemo(
    () => layoutOverlaps(dayTimedEntries),
    [dayTimedEntries]
  );
  const previewBaseEntries = useMemo(() => {
    if (!activeTimelinePreview) return dayTimedEntries;
    if (!activeTimelinePreview.excludedEntryId && !activeTimelinePreview.excludedNormalizedId) {
      return dayTimedEntries;
    }
    return dayTimedEntries.filter((entry) => (
      entry.calendarId !== activeTimelinePreview.excludedEntryId &&
      (!activeTimelinePreview.excludedNormalizedId ||
        normalizeActivityId(entry.calendarId) !== activeTimelinePreview.excludedNormalizedId)
    ));
  }, [dayTimedEntries, activeTimelinePreview]);
  const isPreviewBeyondStaging = useMemo(() => {
    if (!activeTimelinePreview) return false;
    return exceedsOverlapLimit([
      ...previewBaseEntries,
      {
        start: activeTimelinePreview.start,
        end: activeTimelinePreview.end
      }
    ], MAX_STAGING_OVERLAP_STACKS);
  }, [previewBaseEntries, activeTimelinePreview]);
  const isPreviewInStagingSlot = useMemo(() => {
    if (!activeTimelinePreview || isPreviewBeyondStaging) return false;
    return exceedsOverlapLimit([
      ...previewBaseEntries,
      {
        start: activeTimelinePreview.start,
        end: activeTimelinePreview.end
      }
    ], MAX_OVERLAP_STACKS);
  }, [previewBaseEntries, activeTimelinePreview, isPreviewBeyondStaging]);
  const previewOverlapLayout = useMemo(() => {
    if (!activeTimelinePreview) return overlapLayout;
    if (isPreviewBeyondStaging) return layoutOverlaps(previewBaseEntries);
    return layoutOverlaps([
      ...previewBaseEntries,
      {
        id: TIMELINE_DROP_PREVIEW_ID,
        start: activeTimelinePreview.start,
        end: activeTimelinePreview.end,
        startMin: activeTimelinePreview.startMinute,
        endMin: activeTimelinePreview.endMinute,
        title: activeTimelinePreview.title
      }
    ]);
  }, [previewBaseEntries, overlapLayout, activeTimelinePreview, isPreviewBeyondStaging]);
  const maxOverlapCols = useMemo(() => {
    let maxCols = 1;
    for (const layoutMap of [overlapLayout, previewOverlapLayout]) {
      for (const placement of Object.values(layoutMap)) {
        maxCols = Math.max(maxCols, placement.visibleCols || placement.columns || 1);
      }
    }
    return maxCols;
  }, [overlapLayout, previewOverlapLayout]);
  const overlapOverLimitCalendarIds = useMemo(() => {
    const ids = new Set();
    for (const entry of dayTimedEntries) {
      const concurrent = dayTimedEntries.filter(
        (other) => other.endMin > entry.startMin && other.startMin < entry.endMin
      );
      if (exceedsOverlapLimit(concurrent, MAX_OVERLAP_STACKS)) {
        ids.add(entry.calendarId);
      }
    }
    return ids;
  }, [dayTimedEntries]);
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
  const totalCount = dayTimedEntries.length;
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
    if (
      scheduleDrag.justDraggedRef.current ||
      quickMove.isActive ||
      quickMove.justCommittedRef.current ||
      entry.isStagedArchive ||
      entry.isStagedDuplicate
    ) {
      return;
    }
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
      const draft = scheduleDrag.draftTimes.get(calendarId) || null;
      const rawSourceStart = stagedEntry.source?.start?.dateTime ? new Date(stagedEntry.source.start.dateTime) : null;
      const rawSourceEnd = stagedEntry.source?.end?.dateTime ? new Date(stagedEntry.source.end.dateTime) : null;
      let saveStart = stagedEntry.start;
      let saveEnd = stagedEntry.end;
      if (!draft && rawSourceStart && rawSourceEnd && rawSourceEnd > rawSourceStart) {
        saveStart = rawSourceStart;
        saveEnd = rawSourceEnd;
      } else if (
        draft &&
        stagedEntry.continuesIntoNextDay &&
        rawSourceStart &&
        rawSourceEnd &&
        rawSourceEnd > rawSourceStart &&
        (draft.end.getTime() - draft.start.getTime()) === (stagedEntry.origEnd.getTime() - stagedEntry.origStart.getTime())
      ) {
        saveStart = draft.start;
        saveEnd = new Date(draft.start.getTime() + (rawSourceEnd.getTime() - rawSourceStart.getTime()));
      }
      const existingEntries = baseTimedEntries
        .filter((entry) => entry.calendarId !== calendarId && !entry.isStagedDuplicate && !entry.isStagedArchive)
        .map((entry) => ({
          id: entry.calendarId,
          title: entry.title,
          start: entry.origStart,
          end: entry.origEnd
        }));
      const candidateEntries = [
        ...existingEntries,
        {
          id: calendarId,
          title: stagedEntry.title,
          start: saveStart,
          end: saveEnd
        }
      ];
      const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
      if (violation) {
        onShowWarning?.(formatScheduleConstraintError(violation, "บันทึกไม่ได้"));
        return false;
      }
      const saved = await onSaveStagedDuplicate?.(calendarId, {
        start: saveStart,
        end: saveEnd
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
    if (quickMove.isActive || quickMove.justCommittedRef.current) return;
    const slotDate = new Date(dayStart);
    slotDate.setHours(Math.floor(startMinute / 60), startMinute % 60, 0, 0);
    onAddActivity?.(slotDate, { preserveTime: true });
  };

  const handleOpenSheetAttach = (event, entry) => {
    const rect = event?.currentTarget?.getBoundingClientRect?.();
    setEditingLocationCalendarId(null);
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

  const handleToggleLocationEditor = (_event, entry) => {
    setSheetPopover(null);
    setEditingLocationCalendarId((current) => (
      current === entry.calendarId ? null : entry.calendarId
    ));
  };

  const activeSheetEntry = sheetPopover
    ? dayTimedEntries.find((entry) => entry.calendarId === sheetPopover.calendarId) || null
    : null;

  const weekdayText = day.toLocaleDateString(locale, { weekday: "long" });
  const monthYearText = day.toLocaleDateString(locale, { month: "long", year: "numeric" });

  const timelinePreviewMetrics = useMemo(() => {
    if (!activeTimelinePreview) return null;
    const topPx = (activeTimelinePreview.startMinute / 60) * hourHeight;
    const heightPx = Math.max(
      24,
      ((activeTimelinePreview.endMinute - activeTimelinePreview.startMinute) / 60) * hourHeight - 2
    );
    const previewPlacement = previewOverlapLayout[TIMELINE_DROP_PREVIEW_ID] || {
      column: isPreviewBeyondStaging ? MAX_STAGING_OVERLAP_STACKS - 1 : 0,
      columns: isPreviewBeyondStaging ? MAX_STAGING_OVERLAP_STACKS : 1,
      visibleCols: isPreviewBeyondStaging ? MAX_STAGING_OVERLAP_STACKS : 1,
      span: 1,
      stackIndex: isPreviewBeyondStaging ? MAX_STAGING_OVERLAP_STACKS - 1 : 0,
      isStagingColumn: isPreviewBeyondStaging
    };
    const isOverflowConflict = Boolean(isPreviewBeyondStaging);
    const isStagingSlot = Boolean(!isOverflowConflict && (isPreviewInStagingSlot || previewPlacement.isStagingColumn));
    const visibleCols = Math.max(previewPlacement.visibleCols || previewPlacement.columns || 1, 1);
    const stackIndex = isOverflowConflict ? visibleCols - 1 : (previewPlacement.stackIndex || 0);
    const colSpan = isOverflowConflict
      ? 1
      : Math.min(visibleCols - stackIndex, Math.max(1, previewPlacement.span || 1));
    const baseColWidth = 100 / visibleCols;
    const colWidth = baseColWidth * colSpan;
    const leftPct = stackIndex * baseColWidth;
    return {
      topPx,
      heightPx,
      isCompact: heightPx < 44,
      isOverflowConflict,
      isStagingSlot,
      colWidth,
      leftPct
    };
  }, [activeTimelinePreview, hourHeight, previewOverlapLayout, isPreviewBeyondStaging, isPreviewInStagingSlot]);

  const activeTimelinePointer = activeTimelineMovePreview
    ? { x: scheduleDrag.activeDrag?.clientX, y: scheduleDrag.activeDrag?.clientY }
    : activeArchiveDropPreview
      ? { x: archiveDrop.dragCursor?.x, y: archiveDrop.dragCursor?.y }
      : null;

  const pointerInTimelinePreviewBox = Boolean(
    timelinePreviewMetrics &&
    activeTimelinePointer &&
    Number.isFinite(activeTimelinePointer.x) &&
    Number.isFinite(activeTimelinePointer.y) &&
    isPointInTimelinePreviewBox(activeTimelinePointer.x, activeTimelinePointer.y, {
      canvasRect: canvasRef.current?.getBoundingClientRect?.(),
      scrollRect: gridScrollRef.current?.getBoundingClientRect?.(),
      topPx: timelinePreviewMetrics.topPx,
      heightPx: timelinePreviewMetrics.heightPx,
      leftPct: timelinePreviewMetrics.leftPct,
      colWidth: timelinePreviewMetrics.colWidth
    })
  );

  const dragMode = scheduleDrag.activeDrag?.mode || null;
  const hideTimelineDragGhost = Boolean(
    (activeTimelineMovePreview && pointerInTimelinePreviewBox) ||
    (scheduleDrag.activeDrag?.isOverArchive && isPointerInArchiveSlot)
  );

  return (
    <div
      className={`activity-day-view${isDarkTheme ? " is-dark" : ""}${isResizingArchive ? " is-resizing-archive" : ""}${dragMode ? " is-dragging-event" : ""}${dragMode && dragMode !== "move" ? " is-resizing-event" : ""}${scheduleDrag.activeDrag?.isDetachedToCursor ? " is-detached-drag" : ""}`}
      data-day-view-theme={dayViewTheme}
    >
      <header className="activity-day-view-header">
        <div className="unified-header-left">
          <BrandWordmark className="app-logo" textOnly monochrome />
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
        </div>

        <div className="unified-header-center" />

        <div className="unified-header-right">
          <ActivityAppModeSwitch
            mode="activity"
            onSelectMode={onSelectAppMode}
            unreadCount={cozyUnreadCount}
          />

          <div className="activity-day-view-actions">
          {archive && (
            <button
              type="button"
              className={`activity-day-view-archive-toggle${isArchiveOpen ? " is-active" : ""}`}
              aria-expanded={isArchiveOpen}
              aria-controls="activity-day-view-archive-panel"
              onClick={() => setIsArchiveOpen((open) => !open)}
              title={isArchiveOpen ? "ซ่อนคลัง" : "เปิดคลังข้างตารางเวลา"}
            >
              <span>คลัง</span>
              <span className="activity-day-view-archive-badge">{archive.items.length + (linkVault?.items?.length || 0)}</span>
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
              className={linkNavHoverDir === -1 ? "is-link-hover" : undefined}
              onClick={() => onNavigateDay?.(-1)}
              onDragOver={(event) => handleLinkNavDragOver(event, -1)}
              onDragLeave={clearLinkNavHover}
              onDrop={(event) => {
                if (!isAnyLinkDragActive) return;
                event.preventDefault();
                clearLinkNavHover();
                onNavigateDay?.(-1);
              }}
              aria-label="วันก่อนหน้า"
              title="วันก่อนหน้า"
            >
              ‹
            </button>
            <button
              type="button"
              className={linkNavHoverDir === 1 ? "is-link-hover" : undefined}
              onClick={() => onNavigateDay?.(1)}
              onDragOver={(event) => handleLinkNavDragOver(event, 1)}
              onDragLeave={clearLinkNavHover}
              onDrop={(event) => {
                if (!isAnyLinkDragActive) return;
                event.preventDefault();
                clearLinkNavHover();
                onNavigateDay?.(1);
              }}
              aria-label="วันถัดไป"
              title="วันถัดไป"
            >
              ›
            </button>
            <ThemeToggleButton isDark={isDarkTheme} onToggle={handleToggleDayViewTheme} />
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
        {headerUtilities}
        </div>
      </header>

      <div
        ref={bodyRef}
        className={`activity-day-view-body${showArchivePanel ? " has-archive-open" : ""}${showAgendaPanel ? "" : " is-agenda-hidden"}`}
        style={showArchivePanel ? {
          "--day-archive-width": `${archiveWidth}px`
        } : undefined}
      >
        {showAgendaPanel && (
        <aside
          ref={agendaRef}
          className={`activity-day-view-agenda${scheduleDrag.activeDrag?.isInTrashZone ? " is-trash-armed" : ""}${scheduleDrag.activeDrag?.isOverTrash ? " is-trash-active" : ""}`}
          aria-label="รายการกิจกรรมของวันนี้"
        >
          {scheduleDrag.activeDrag?.mode === "move" && scheduleDrag.activeDrag?.isInTrashZone && (onDeleteActivity || onDeleteSeries) && (
            <div
              className={`activity-day-view-trash-zone${scheduleDrag.activeDrag?.isOverTrash ? " is-active" : ""}`}
              aria-live="polite"
            >
              <span className="activity-day-view-trash-edge-rail" aria-hidden="true" />
              <div className="activity-day-view-trash-icon-wrap" aria-hidden="true">
                <svg viewBox="0 0 64 64" width="54" height="54" fill="none">
                  <g className="activity-day-view-trash-lid">
                    <path d="M24 14v-3.5A2.5 2.5 0 0 1 26.5 8h11A2.5 2.5 0 0 1 40 10.5V14" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
                    <path d="M12 16h40" stroke="currentColor" strokeWidth="3.8" strokeLinecap="round" />
                  </g>
                  <g className="activity-day-view-trash-body">
                    <path d="M17 21h30l-2.6 31.2A4 4 0 0 1 40.4 56H23.6a4 4 0 0 1-4-3.8L17 21Z" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" />
                    <path d="M26 28v20M32 28v20M38 28v20" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
                  </g>
                </svg>
              </div>
              <strong className="activity-day-view-trash-title">
                {scheduleDrag.activeDrag?.isOverTrash
                  ? (scheduleDrag.activeDrag?.isRecurring ? "ปล่อยเพื่อเลือกลบ" : "ปล่อยเพื่อลบกิจกรรม")
                  : "← ลากไปซ้ายสุดเพื่อทิ้ง"}
              </strong>
              <span className="activity-day-view-trash-sub">
                {scheduleDrag.activeDrag?.isOverTrash
                  ? (scheduleDrag.activeDrag?.isRecurring ? "เลือกได้: เฉพาะครั้งนี้ หรือทั้งหมด" : scheduleDrag.activeDrag.title)
                  : "ปล่อยตรงนี้จะยังไม่ลบ"}
              </span>
            </div>
          )}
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
                    onPointerDown={(event) => {
                      if (entry.isLocked && (event.button === 0 || event.pointerType !== "mouse")) {
                        setLockedAgendaShimmer((current) => ({
                          id: entry.segmentId,
                          key: (current?.key || 0) + 1
                        }));
                      }
                    }}
                    onClick={(event) => handleOpenActivity(event, entry)}
                    onContextMenu={(event) => onOpenContextMenu?.(event, entry)}
                  >
                    {entry.isLocked && lockedAgendaShimmer?.id === entry.segmentId && (
                      <span
                        key={lockedAgendaShimmer.key}
                        className="activity-day-view-lock-shimmer"
                        onAnimationEnd={() => setLockedAgendaShimmer(null)}
                        aria-hidden="true"
                      />
                    )}
                    <span className="activity-day-view-agenda-main">
                      <span className="activity-day-view-agenda-meta">
                        <span className="activity-day-view-agenda-dot" aria-hidden="true" />
                        <small>
                          {formatTime(entry.start, language)}–{formatTime(entry.end, language)}
                          {isOngoing && " · กำลังทำอยู่"}
                        </small>
                      </span>
                      <strong>
                        {entry.isLocked ? "🔒 " : ""}
                        {entry.title}
                      </strong>
                    </span>
                  </button>
                </li>
                );
              })}
            </ol>
          )}

          <div className="activity-day-view-agenda-calendar">
            <div className="activity-day-view-agenda-calendar-switch" role="group" aria-label="รูปแบบปฏิทินเลือกวัน">
              <button
                type="button"
                className={`activity-day-view-agenda-calendar-switch-btn${agendaCalendarType === "standard" ? " is-active" : ""}`}
                aria-pressed={agendaCalendarType === "standard"}
                onClick={() => setAgendaCalendarType("standard")}
              >
                ปฏิทินปกติ
              </button>
              <button
                type="button"
                className={`activity-day-view-agenda-calendar-switch-btn${agendaCalendarType === "cycle" ? " is-active" : ""}`}
                aria-pressed={agendaCalendarType === "cycle"}
                onClick={() => setAgendaCalendarType("cycle")}
              >
                Cycle / Year
              </button>
            </div>
            {agendaCalendarType === "cycle" ? (
              <CycleYearDatePicker
                inline
                selectedDate={day}
                today={today}
                language={language}
                onPickDate={(pickedDate) => {
                  if (pickedDate instanceof Date && !Number.isNaN(pickedDate.getTime())) {
                    onSelectDay?.(pickedDate);
                  }
                }}
              />
            ) : (
              <DayTabDatePicker
                inline
                initialDate={day}
                todayKey={todayTabKey}
                openTabKeys={openTabKeys}
                language={language}
                ariaLabel="ปฏิทินเลือกวัน"
                onPickDate={handleSelectDayTab}
              />
            )}
          </div>
        </aside>
        )}

        <div
          className={`activity-day-view-schedule${archiveDrop.isScheduleDropActive || activeTimelineMovePreview || quickMove.isActive ? " is-archive-drop-target" : ""}${quickMove.isActive ? " is-quick-move-active" : ""}`}
          onDragEnter={archiveDrop.handleScheduleDragEnter}
          onDragOver={archiveDrop.handleScheduleDragOver}
          onDragLeave={archiveDrop.handleScheduleDragLeave}
          onDrop={archiveDrop.handleScheduleDrop}
        >
          {quickMove.isActive && pendingQuickMove && (() => {
            const hasConflictNotice = Boolean(pendingQuickMove.conflictReason);
            const requestedTimeText = pendingQuickMove.requestedStart instanceof Date
              ? formatTime(pendingQuickMove.requestedStart, language)
              : null;
            const placedTimeText = pendingQuickMove.initialStart instanceof Date
              ? formatTime(pendingQuickMove.initialStart, language)
              : null;
            const conflictHeadline = pendingQuickMove.conflictReason === "overlap-limit"
              ? `ย้าย “${pendingQuickMove.title}” ไปเวลาเดิม${requestedTimeText ? ` (${requestedTimeText})` : ""} ไม่ได้ — ช่วงเวลานี้มีกิจกรรมซ้อนกันครบ 3 กิจกรรมแล้ว`
              : pendingQuickMove.conflictReason === "same-start-time"
                ? `ย้าย “${pendingQuickMove.title}” ไปเวลาเดิม${requestedTimeText ? ` (${requestedTimeText})` : ""} ไม่ได้ — มีกิจกรรมที่เริ่มเวลาพร้อมกันอยู่แล้ว`
                : `ย้าย “${pendingQuickMove.title}” มาวันนี้แล้ว · เลื่อนเลือกเวลาแล้วคลิกวางหรือลากบนตารางเพื่อบันทึกทันที`;
            const conflictRuleDetail = hasConflictNotice
              ? `ข้อบังคับ: ห้ามซ้อนกันเกิน 3 กิจกรรม และห้ามมีกิจกรรมเริ่มเวลาพร้อมกัน · ระบบวางชั่วคราวไว้ที่ ${placedTimeText || "ช่องว่างใกล้สุด"} แล้ว เลื่อนเลือกเวลาใหม่บนตารางเพื่อบันทึกทันที`
              : null;
            return (
              <div
                className={`activity-day-view-quick-move-bar${hasConflictNotice ? " is-conflict-notice" : ""}`}
                role={hasConflictNotice ? "alert" : "status"}
                aria-live="polite"
              >
                <span
                  className="activity-day-view-quick-move-dot"
                  style={hasConflictNotice ? undefined : { backgroundColor: pendingQuickMove.color || "#16a34a" }}
                  aria-hidden="true"
                >
                  {hasConflictNotice ? "!" : null}
                </span>
                <span className="activity-day-view-quick-move-text">
                  {quickMove.isSaving ? (
                    `กำลังบันทึกเวลาใหม่ของ “${pendingQuickMove.title}”…`
                  ) : hasConflictNotice ? (
                    <>
                      <strong className="activity-day-view-quick-move-title">{conflictHeadline}</strong>
                      <span className="activity-day-view-quick-move-rule">{conflictRuleDetail}</span>
                    </>
                  ) : (
                    conflictHeadline
                  )}
                </span>
                <button
                  type="button"
                  className="activity-day-view-quick-move-done"
                  disabled={quickMove.isSaving}
                  onClick={quickMove.cancelQuickMove}
                >
                  {hasConflictNotice && placedTimeText ? `ใช้เวลา ${placedTimeText}` : "คงเวลาเดิม"}
                </button>
              </div>
            );
          })()}
          {archiveDrop.isScheduleDropActive && archiveDrop.dropPreview && !archiveDrop.dropPreview.isLiveCanvas && (
            <div className="activity-day-view-archive-drop-hint" role="status" aria-live="polite">
              <span>
                {archiveDrop.dropPreview.usesCurrentTime
                  ? `วางลงวันนี้ (${formatTime(archiveDrop.dropPreview.start, language)}–${formatTime(archiveDrop.dropPreview.end, language)} · 1 ชม. · รอบันทึก)`
                  : `วางลงวันที่ ${archiveDrop.dropPreview.targetDate.toLocaleDateString(locale, { day: "numeric", month: "short" })} (${formatTime(archiveDrop.dropPreview.start, language)}–${formatTime(archiveDrop.dropPreview.end, language)} · รอบันทึก)`}
              </span>
            </div>
          )}
          <DayViewTabs
            barRef={scheduleBarRef}
            tabKeys={openTabKeys}
            activeKey={activeTabKey}
            todayKey={todayTabKey}
            language={language}
            showZoomIndicator={false}
            zoomLabel={activeZoom.label}
            isExternalLinkDrag={isAnyLinkDragActive}
            onSelectTab={handleSelectDayTab}
            onCloseTab={handleCloseDayTab}
            onAddTab={handleAddDayTab}
            onReorderTabs={(src, dst, pos) => setOpenTabKeys((cur) => reorderDayTabKeys(cur, src, dst, pos))}
            onSortTabs={() => setOpenTabKeys((cur) => [...cur].sort())}
            showReminderChips={showReminderChips}
            onToggleReminderChips={() => setShowReminderChips((prev) => !prev)}
            showAgendaPanel={showAgendaPanel}
            onToggleAgendaPanel={() => setShowAgendaPanel((prev) => !prev)}
            viewMode={viewMode}
            onSelectViewMode={onSelectViewMode}
          />

          {showZoomIndicator && (
            <div
              key={activeZoom.multiplier}
              className="activity-day-view-zoom-overlay"
              role="status"
              aria-live="polite"
            >
              {activeZoom.multiplier}
            </div>
          )}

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

              <div
                ref={canvasRef}
                className={`activity-day-view-canvas${quickMove.isActive ? " is-quick-move-canvas" : ""}`}
                role="region"
                aria-label="ตารางเวลารายชั่วโมง 00:00 ถึง 24:00"
                onPointerMove={quickMove.isActive ? quickMove.handleCanvasPointerMove : undefined}
                onPointerLeave={quickMove.isActive ? quickMove.handleCanvasPointerLeave : undefined}
                onPointerDownCapture={quickMove.isActive ? quickMove.handleCanvasPointerDown : undefined}
                onContextMenu={quickMove.isActive ? (event) => {
                  event.preventDefault();
                  quickMove.cancelQuickMove();
                } : undefined}
              >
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

                {showReminderChips && (
                  <div
                    className="activity-day-view-reminder-layer"
                    role="region"
                    aria-label="ชั้นแสดง Reminder บน Timeline"
                  >
                    {reminderChipGroups.map(({ startMin, flags }) => (
                      <span
                        key={`reminder-chips-${startMin}`}
                        className="event-chip-group activity-day-view-reminder-chip-group"
                        style={{ top: `${(startMin / 60) * hourHeight + 3}px` }}
                      >
                        {flags.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            className={`event-chip${r.enabled ? "" : " disabled"}`}
                            title={`แก้ไข: ${r.title}${reminderTimelineBridge?.describeReminder ? ` · ${reminderTimelineBridge.describeReminder(r, nowMs)}` : ""}`}
                            onClick={(event) => {
                              event.stopPropagation();
                              reminderTimelineBridge?.onEditReminder?.(r);
                            }}
                          >
                            <span className="chip-dot" />
                            {r.title}
                          </button>
                        ))}
                      </span>
                    ))}
                  </div>
                )}

                {dayTimedEntries.map((entry) => {
                  const isMoveDraggingThis = Boolean(
                    scheduleDrag.activeDrag?.id === entry.calendarId && scheduleDrag.activeDrag?.mode === "move"
                  );
                  const isQuickMoveTarget = quickMove.isActive && quickMove.matchesTargetEntry(entry);
                  if (isMoveDraggingThis && activeTimelineMovePreview) return null;
                  if (isQuickMoveTarget && activeQuickMovePreview) return null;
                  const activeLayoutMap = isMoveDraggingThis ? overlapLayout : previewOverlapLayout;
                  const placement = activeLayoutMap[entry.id] || {
                    column: 0,
                    columns: 1,
                    visibleCols: 1,
                    stackIndex: 0,
                    isStagingColumn: false,
                    stackZ: 1
                  };
                  const isDirty = Boolean(entry.isStagedArchive || entry.isStagedDuplicate || scheduleDrag.draftTimes.has(entry.calendarId));
                  const isInStagingArea = Boolean(
                    placement.isStagingColumn ||
                    (isDirty && overlapOverLimitCalendarIds.has(entry.calendarId))
                  );
                  const isResizeDraggingThis = Boolean(
                    scheduleDrag.activeDrag?.id === entry.calendarId && scheduleDrag.activeDrag?.mode !== "move"
                  );
                  const isSavingThis = Boolean(
                    scheduleDrag.savingIds.has(entry.calendarId) ||
                    archiveDrop.savingStagedIds.has(entry.calendarId) ||
                    savingStagedDuplicateIds?.has(entry.calendarId) ||
                    (quickMove.isSaving && quickMove.matchesTargetEntry(entry))
                  );
                  return (
                    <DayViewEventBlock
                      key={entry.segmentId}
                      entry={entry}
                      placement={placement}
                      dayStart={dayStart}
                      hourHeight={hourHeight}
                      language={language}
                      isSelected={Boolean(selectedActivityIds?.has(entry.calendarId))}
                      isDirty={isDirty}
                      isDragging={isResizeDraggingThis}
                      isDragOrigin={isMoveDraggingThis}
                      dragMode={scheduleDrag.activeDrag?.id === entry.calendarId ? scheduleDrag.activeDrag.mode : null}
                      isStagingOverflow={isInStagingArea}
                      isConflicting={Boolean(
                        (isResizeDraggingThis && scheduleDrag.activeDrag?.isConflicting) ||
                        (isDirty && conflictingCalendarIds.has(entry.calendarId))
                      )}
                      isSaving={isSavingThis}
                      isQuickMoveTarget={isQuickMoveTarget}
                      onOpen={handleOpenActivity}
                      onContextMenu={(entry.isStagedArchive || entry.isStagedDuplicate) ? undefined : onOpenContextMenu}
                      onStartDrag={scheduleDrag.startDrag}
                      onStageDraftTime={scheduleDrag.stageDraftTime}
                      onInlineRename={onQuickRenameActivity ? async (targetEntry, nextTitle) => {
                        if (targetEntry.isLocked) {
                          onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข");
                          return false;
                        }
                        return onQuickRenameActivity(targetEntry.source, nextTitle);
                      } : undefined}
                      onSaveDraft={handleSaveEventDraft}
                      onDiscardDraft={handleDiscardEventDraft}
                      onOpenSheetAttach={onSetActivitySheets ? handleOpenSheetAttach : undefined}
                      onOpenLocationAttach={onSetActivityLocation ? handleToggleLocationEditor : undefined}
                      isLocationEditorOpen={editingLocationCalendarId === entry.calendarId}
                      isDarkTheme={isDarkTheme}
                      onCloseLocationEditor={() => setEditingLocationCalendarId(null)}
                      onSaveLocation={onSetActivityLocation ? (targetEntry, nextLocation) => (
                        onSetActivityLocation(targetEntry.source, nextLocation)
                      ) : undefined}
                      onRemoveSheet={onSetActivitySheets ? linkDrag.handleRemoveSheetFromEntry : undefined}
                      onStartSheetDragToVault={onSetActivitySheets ? linkDrag.handleEventSheetDragStart : undefined}
                      onEndSheetDragToVault={linkDrag.handleEventSheetDragEnd}
                      draggingSheetUrl={
                        linkDrag.draggingEventLink?.calendarId === entry.calendarId
                          ? linkDrag.draggingEventLink.sheet?.url || null
                          : null
                      }
                      isLinkDragActive={isAnyLinkDragActive}
                      isLinkDropHover={linkDrag.hoveredEventId === entry.calendarId}
                      linkDropStatus={
                        linkDrag.hoveredEventId === entry.calendarId
                          ? linkDrag.getEventLinkDropStatus(entry)
                          : null
                      }
                      linkDropPreview={
                        linkDrag.hoveredEventId === entry.calendarId
                          ? (linkDrag.draggingVaultLink?.item
                              ? {
                                  url: linkDrag.draggingVaultLink.item.url,
                                  title: linkDrag.draggingVaultLink.item.title
                                }
                              : linkDrag.draggingEventLink?.sheet
                                ? {
                                    url: linkDrag.draggingEventLink.sheet.url,
                                    title: linkDrag.draggingEventLink.sheet.title
                                  }
                                : null)
                          : null
                      }
                      onLinkDragOver={onSetActivitySheets ? linkDrag.handleEventLinkDragOver : undefined}
                      onLinkDragLeave={onSetActivitySheets ? linkDrag.handleEventLinkDragLeave : undefined}
                      onLinkDrop={onSetActivitySheets ? linkDrag.handleEventLinkDrop : undefined}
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

                {activeTimelinePreview && timelinePreviewMetrics && (() => {
                  const preview = activeTimelinePreview;
                  const {
                    topPx,
                    heightPx,
                    isCompact,
                    isOverflowConflict,
                    isStagingSlot,
                    colWidth,
                    leftPct
                  } = timelinePreviewMetrics;
                  const previewBucket = Math.floor(preview.start.getTime() / 60000);
                  const isSameStartConflict = dayTimedEntries.some(
                    (entry) =>
                      entry.calendarId !== preview.excludedEntryId &&
                      (!preview.excludedNormalizedId ||
                        normalizeActivityId(entry.calendarId) !== preview.excludedNormalizedId) &&
                      Math.floor(entry.start.getTime() / 60000) === previewBucket
                  );
                  const isPreviewConflicting = isSameStartConflict || isOverflowConflict;
                  const previewBadgeText = isSameStartConflict
                    ? "⚠ ห้ามเริ่มพร้อมกัน"
                    : isOverflowConflict
                      ? "⚠ เกินพื้นที่ 3+1"
                      : isStagingSlot
                        ? "⚠ พื้นที่เสริม · บันทึกไม่ได้"
                        : preview.isQuickMove
                          ? (quickMove.isPointerPressed ? "ปล่อยเพื่อวาง · บันทึกทันที" : "คลิกวาง · บันทึกทันที")
                          : "รอบันทึก";
                  return (
                    <>
                      <div
                        className={`activity-day-view-archive-drop-guide${isPreviewConflicting ? " is-conflicting" : isStagingSlot ? " is-staging-slot" : ""}`}
                        style={{ top: `${topPx}px` }}
                        aria-hidden="true"
                      />
                      <div
                        className={`activity-day-view-event is-archive-drop-preview${isCompact ? " is-compact" : ""}${isPreviewConflicting ? " is-conflicting" : isStagingSlot ? " is-staging-slot" : ""}`}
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
                            {previewBadgeText}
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
          <ActivityArchivePanel
            panelId="activity-day-view-archive-panel"
            panelRef={archivePanelRef}
            widthStorageKey="times-day-view-archive-width"
            bodyRef={bodyRef}
            minMainWidth={typeof window !== "undefined" && window.innerWidth <= 1180 ? 484 : 516}
            archive={archive}
            linkVault={linkVault}
            itemsOverride={visibleArchiveItems}
            categories={categories}
            language={language}
            draggingArchiveId={archiveDrop.draggingArchiveId}
            dragCursor={archiveDrop.dragCursor}
            hideGhost={Boolean(activeArchiveDropPreview && pointerInTimelinePreviewBox)}
            ghostPlacement="pointer"
            ghostAccentFallback="#1c1b18"
            onCardDragStart={(event, item) => archiveDrop.handleCardDragStart(event, item)}
            onCardDragEnd={archiveDrop.handleCardDragEnd}
            onDropSlotPointerChange={setIsPointerInArchiveSlot}
            externalIncomingDrag={scheduleDrag.activeDrag?.isOverArchive ? {
              title: scheduleDrag.activeDrag.title,
              color: scheduleDrag.activeDrag.color || "#16a34a",
              start: scheduleDrag.activeDrag.origStart,
              end: scheduleDrag.activeDrag.origEnd,
              insertIndex: scheduleDrag.activeDrag.archiveInsertIndex ?? 0,
              clientX: scheduleDrag.activeDrag.clientX,
              clientY: scheduleDrag.activeDrag.clientY,
              showReceiveHint: true
            } : null}
            draggingVaultLinkId={linkDrag.draggingVaultLink?.item?.linkId || null}
            onVaultLinkDragStart={onSetActivitySheets ? linkDrag.handleVaultLinkDragStart : null}
            onVaultLinkDragEnd={linkDrag.handleVaultLinkDragEnd}
            incomingLinkDrag={linkDrag.draggingEventLink}
            onReceiveEventLinkDrop={linkDrag.handleVaultReceiveEventLinkDrop}
            expandOnReceive
            activeTab={archivePanelState?.activeTab ?? null}
            onActiveTabChange={archivePanelState?.setActiveTab ?? null}
            sortMode={archivePanelState?.sortMode ?? null}
            onSortModeChange={archivePanelState?.setSortMode ?? null}
            onWidthChange={setArchiveWidth}
            onResizingChange={setIsResizingArchive}
            onClose={() => setIsArchiveOpen(false)}
          />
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

      {scheduleDrag.activeDrag?.mode === "move" && (
        <div
          className={`activity-day-view-drag-ghost${hideTimelineDragGhost ? " is-hidden-in-preview" : ""}${scheduleDrag.activeDrag?.isOverTrash ? " is-over-trash" : ""}`}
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
      {(linkDrag.draggingVaultLink || linkDrag.draggingEventLink) && (() => {
        const isVaultToTimeline = Boolean(linkDrag.draggingVaultLink);
        const ghostUrl = isVaultToTimeline
          ? linkDrag.draggingVaultLink.item?.url
          : linkDrag.draggingEventLink.sheet?.url;
        const ghostTitle = isVaultToTimeline
          ? linkDrag.draggingVaultLink.item?.title
          : linkDrag.draggingEventLink.sheet?.title;
        const ghostX = isVaultToTimeline ? linkDrag.draggingVaultLink.x : linkDrag.draggingEventLink.x;
        const ghostY = isVaultToTimeline ? linkDrag.draggingVaultLink.y : linkDrag.draggingEventLink.y;
        const hoveredEntry = linkDrag.hoveredEventId
          ? dayTimedEntries.find((entry) => entry.calendarId === linkDrag.hoveredEventId) || null
          : null;
        const hoveredStatus = hoveredEntry ? linkDrag.getEventLinkDropStatus(hoveredEntry) : null;
        const isGhostSnappedInPreview = Boolean(
          hoveredStatus === "ready" ||
          (!isVaultToTimeline && linkDrag.draggingEventLink.isOverVault)
        );
        const ghostHint = isVaultToTimeline
          ? (hoveredStatus === "ready" ? "ปล่อยเพื่อแนบลิ้งค์" : "ลากไปวางบนกิจกรรม หรือแท็บวันอื่น")
          : hoveredStatus === "ready"
            ? "ปล่อยเพื่อย้ายลิ้งค์"
            : linkDrag.draggingEventLink.isOverVault
              ? "ปล่อยเพื่อเก็บคืนคลัง"
              : "ลากไปวางบนกิจกรรม / แท็บวันอื่น หรือคลัง";
        if (!ghostUrl || (!ghostX && !ghostY)) return null;
        return (
          <div
            className={`activity-link-drag-ghost${isGhostSnappedInPreview ? " is-hidden-in-preview" : ""}`}
            style={{ left: `${Math.round(ghostX)}px`, top: `${Math.round(ghostY)}px` }}
            aria-hidden="true"
          >
            <AttachmentLinkIcon url={ghostUrl} size={15} />
            <span className="activity-link-drag-ghost-text">
              <strong>{ghostTitle}</strong>
              <small>{ghostHint}</small>
            </span>
          </div>
        );
      })()}
      {pendingTrashEntry && (
        <div
          className="activity-day-view-trash-confirm-backdrop"
          role="presentation"
          onClick={() => { if (!isDeletingTrash) setPendingTrashEntry(null); }}
        >
          <div
            className="activity-day-view-trash-confirm"
            role="dialog"
            aria-modal="true"
            aria-label="เลือกรูปแบบการลบกิจกรรมทำซ้ำ"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="activity-day-view-trash-confirm-head">
              <span className="activity-day-view-trash-confirm-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
                </svg>
              </span>
              <div>
                <h3>ลบกิจกรรมทำซ้ำ</h3>
                <p title={pendingTrashEntry.title}>“{pendingTrashEntry.title}”</p>
              </div>
            </div>
            <div className="activity-day-view-trash-confirm-actions">
              <button
                type="button"
                className="activity-day-view-trash-choice-btn is-single"
                disabled={isDeletingTrash}
                onClick={async () => {
                  const targetId = pendingTrashEntry.calendarId;
                  setIsDeletingTrash(true);
                  try {
                    await onDeleteActivity?.(targetId);
                    setPendingTrashEntry(null);
                  } finally {
                    setIsDeletingTrash(false);
                  }
                }}
              >
                <strong>ลบเฉพาะครั้งนี้</strong>
                <span>ลบเฉพาะวันและเวลานี้ คงครั้งอื่นไว้</span>
              </button>
              <button
                type="button"
                className="activity-day-view-trash-choice-btn is-series"
                disabled={isDeletingTrash}
                onClick={async () => {
                  const seriesId = pendingTrashEntry.source?.recurringEventId;
                  if (!seriesId) return;
                  setIsDeletingTrash(true);
                  try {
                    await onDeleteSeries?.(seriesId);
                    setPendingTrashEntry(null);
                  } finally {
                    setIsDeletingTrash(false);
                  }
                }}
              >
                <strong>ลบทั้งหมดในชุดทำซ้ำ</strong>
                <span>ลบทุกครั้งของกิจกรรมทำซ้ำนี้</span>
              </button>
              <button
                type="button"
                className="activity-day-view-trash-cancel-btn"
                disabled={isDeletingTrash}
                onClick={() => setPendingTrashEntry(null)}
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
