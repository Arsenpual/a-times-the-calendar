// Day View containing the Vertical Daily Timeline (00:00–24:00 top-to-bottom).
import React, { useEffect, useMemo, useRef, useState } from "react";
import { isSameDay } from "../../../shared/lib/date-utils.js";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
import { useDayViewScheduleDrag } from "../hooks/use-day-view-schedule-drag.js";
import { isStagedArchiveId, useDayViewArchiveDrop } from "../hooks/use-day-view-archive-drop.js";
import { useDayViewQuickMove } from "../hooks/use-day-view-quick-move.js";
import { useDayViewLinkDrag } from "../hooks/use-day-view-link-drag.js";
import { isStagedDuplicateId } from "../hooks/use-week-spine-time-changes.js";
import { DAY_VIEW_ZOOM_SCALES, buildTimeSlots, getHourHeightForZoom } from "./day-view-zoom-bar.jsx";
import { fromDayTabKey, toDayTabKey } from "./day-view-tabs.jsx";
import { useDayViewOverlapLayout } from "../hooks/use-day-view-overlap-layout.js";
import { useDayViewBaseTimedEntries, useDayViewReminderChipGroups } from "../hooks/use-day-view-base-entries.js";
import DayViewScheduleStage from "./day-view-schedule-stage.jsx";
import { DayViewFloatingOverlays, DayViewTrashZoneOverlay } from "./day-view-floating-overlays.jsx";
import ActivityAgendaPanel, { readInitialAgendaWidth } from "./activity-agenda-panel.jsx";
import ActivityArchivePanel, { DEFAULT_ARCHIVE_WIDTH } from "./activity-archive-panel.jsx";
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


export default function ActivityDayView({
  day,
  today,
  weekStart,
  weekEnd,
  weekDays = [],
  viewMode = "day",
  onSelectViewMode = null,
  verticalWeeklyTimeline = true,
  onSelectWeeklyOrientation = null,
  allPlannersOpen = false,
  onSelectAllPlanners = null,
  onPickCycleDate = null,
  onSelectAppMode = null,
  lockedAppModes = [],
  onRequireSaveSharedActivity = null,
  cozyUnreadCount = 0,
  headerUtilities = null,
  tagSearchOpen = false,
  onToggleTagSearch = null,
  tagSearchBar = null,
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
  const [isPointerInArchiveSlot, setIsPointerInArchiveSlot] = useState(false);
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
  const [agendaWidth, setAgendaWidth] = useState(() => readInitialAgendaWidth("times-activity-day-agenda-width"));
  const [isResizingAgenda, setIsResizingAgenda] = useState(false);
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
  const reminderChipGroups = useDayViewReminderChipGroups({
    showReminderChips,
    reminderTimelineBridge,
    activeTabKey,
    timeSlots,
    zoomMinutes: activeZoom.minutes
  });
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

  const baseTimedEntries = useDayViewBaseTimedEntries({
    timedSegments,
    day,
    activityCategoryMap,
    categoryById,
    activityTagMap,
    activitySheetMap,
    stagedDrops: archiveDrop.stagedDrops,
    archiveItems: archive?.items
  });

  const visibleArchiveItems = useMemo(
    () => (archive?.items || []).filter((item) => !archiveDrop.stagedArchiveIds.has(item.archiveId)),
    [archive?.items, archiveDrop.stagedArchiveIds]
  );

  const handleTrashActivity = (entry) => {
    if (!entry) return;
    if (entry.source?.isSharedPreview) {
      onRequireSaveSharedActivity?.("ลบ");
      return;
    }
    if (entry.isLocked) {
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
    onShowWarning,
    onRequireSaveSharedActivity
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

  const {
    dayTimedEntries,
    activeQuickMovePreview,
    activeArchiveDropPreview,
    activeTimelineMovePreview,
    activeTimelinePreview,
    overlapLayout,
    previewOverlapLayout,
    overlapOverLimitCalendarIds,
    gridMinWidth,
    conflictingCalendarIds,
    totalCount,
    alignedCalendarIds,
    alignedMinutes,
    timelinePreviewMetrics,
    pointerInTimelinePreviewBox
  } = useDayViewOverlapLayout({
    baseTimedEntries,
    scheduleDrag,
    quickMove,
    pendingQuickMove,
    archiveDrop,
    day,
    dayStart,
    hourHeight,
    dayTimedEntriesRef,
    canvasRef,
    gridScrollRef
  });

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
      entry.isStagedArchive
    ) {
      return;
    }
    if (entry.isStagedDuplicate) {
      onEditActivity?.({
        ...entry.source,
        start: { dateTime: entry.start.toISOString() },
        end: { dateTime: entry.end.toISOString() }
      });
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

  const dragMode = scheduleDrag.activeDrag?.mode || null;
  const hideTimelineDragGhost = Boolean(
    (activeTimelineMovePreview && pointerInTimelinePreviewBox) ||
    (scheduleDrag.activeDrag?.isOverArchive && isPointerInArchiveSlot)
  );

  return (
    <div
      className={`activity-day-view${isDarkTheme ? " is-dark" : ""}${isResizingArchive || isResizingAgenda ? " is-resizing-archive" : ""}${dragMode ? " is-dragging-event" : ""}${dragMode && dragMode !== "move" ? " is-resizing-event" : ""}${scheduleDrag.activeDrag?.isDetachedToCursor ? " is-detached-drag" : ""}`}
      data-day-view-theme={dayViewTheme}
    >
      <div
        ref={bodyRef}
        className={`activity-day-view-body${showArchivePanel ? " has-archive-open" : ""}${showAgendaPanel ? "" : " is-agenda-hidden"}`}
        style={(showArchivePanel || showAgendaPanel) ? {
          ...(showAgendaPanel ? { "--day-agenda-width": `${agendaWidth}px` } : {}),
          ...(showArchivePanel ? { "--day-archive-width": `${archiveWidth}px` } : {})
        } : undefined}
      >
        {showAgendaPanel && (
        <ActivityAgendaPanel
          asideRef={agendaRef}
          className={`${scheduleDrag.activeDrag?.isInTrashZone ? "is-trash-armed" : ""}${scheduleDrag.activeDrag?.isOverTrash ? " is-trash-active" : ""}`.trim()}
          ariaLabel="รายการกิจกรรมของวันนี้"
          topUtilities={headerUtilities}
          overlay={
            <DayViewTrashZoneOverlay
              scheduleDrag={scheduleDrag}
              onDeleteActivity={onDeleteActivity}
              onDeleteSeries={onDeleteSeries}
            />
          }
          heading="กำหนดการวันนี้"
          count={totalCount}
          entries={dayTimedEntries}
          isToday={isToday}
          nowMs={nowMs}
          language={language}
          selectedActivityIds={selectedActivityIds}
          onSelectEntry={handleOpenActivity}
          onContextMenuEntry={onOpenContextMenu}
          emptyText="ยังไม่มีกิจกรรมในวันนี้"
          emptyActionLabel="+ เพิ่มกิจกรรมแรกของวันนี้"
          onEmptyAction={() => onAddActivity?.(day)}
          calendarDate={day}
          today={today}
          todayKey={todayTabKey}
          openTabKeys={openTabKeys}
          calendarAriaLabel="ปฏิทินเลือกวัน"
          widthStorageKey="times-activity-day-agenda-width"
          onWidthChange={setAgendaWidth}
          onResizingChange={setIsResizingAgenda}
          onClose={() => setShowAgendaPanel(false)}
          onPickCycleDate={(pickedDate) => onSelectDay?.(pickedDate)}
          onPickStandardDateKey={handleSelectDayTab}
        />
        )}

        <DayViewScheduleStage
          archiveDrop={archiveDrop}
          activeTimelineMovePreview={activeTimelineMovePreview}
          quickMove={quickMove}
          pendingQuickMove={pendingQuickMove}
          language={language}
          locale={locale}
          scheduleBarRef={scheduleBarRef}
          openTabKeys={openTabKeys}
          setOpenTabKeys={setOpenTabKeys}
          activeTabKey={activeTabKey}
          todayTabKey={todayTabKey}
          activeZoom={activeZoom}
          isAnyLinkDragActive={isAnyLinkDragActive}
          handleSelectDayTab={handleSelectDayTab}
          handleCloseDayTab={handleCloseDayTab}
          handleAddDayTab={handleAddDayTab}
          lockedAppModes={lockedAppModes}
          onSelectAppMode={onSelectAppMode}
          cozyUnreadCount={cozyUnreadCount}
          showReminderChips={showReminderChips}
          setShowReminderChips={setShowReminderChips}
          showAgendaPanel={showAgendaPanel}
          setShowAgendaPanel={setShowAgendaPanel}
          archive={archive}
          isArchiveOpen={isArchiveOpen}
          setIsArchiveOpen={setIsArchiveOpen}
          linkVault={linkVault}
          tagSearchOpen={tagSearchOpen}
          onToggleTagSearch={onToggleTagSearch}
          viewMode={viewMode}
          onSelectViewMode={onSelectViewMode}
          verticalWeeklyTimeline={verticalWeeklyTimeline}
          onSelectWeeklyOrientation={onSelectWeeklyOrientation}
          allPlannersOpen={allPlannersOpen}
          onSelectAllPlanners={onSelectAllPlanners}
          tagSearchBar={tagSearchBar}
          showZoomIndicator={showZoomIndicator}
          gridScrollRef={gridScrollRef}
          hourHeight={hourHeight}
          gridMinWidth={gridMinWidth}
          timeSlots={timeSlots}
          isToday={isToday}
          nowMinutes={nowMinutes}
          canvasRef={canvasRef}
          handleSlotClick={handleSlotClick}
          reminderChipGroups={reminderChipGroups}
          reminderTimelineBridge={reminderTimelineBridge}
          nowMs={nowMs}
          dayTimedEntries={dayTimedEntries}
          scheduleDrag={scheduleDrag}
          activeQuickMovePreview={activeQuickMovePreview}
          overlapLayout={overlapLayout}
          previewOverlapLayout={previewOverlapLayout}
          overlapOverLimitCalendarIds={overlapOverLimitCalendarIds}
          savingStagedDuplicateIds={savingStagedDuplicateIds}
          dayStart={dayStart}
          selectedActivityIds={selectedActivityIds}
          alignedCalendarIds={alignedCalendarIds}
          conflictingCalendarIds={conflictingCalendarIds}
          handleOpenActivity={handleOpenActivity}
          onOpenContextMenu={onOpenContextMenu}
          onQuickRenameActivity={onQuickRenameActivity}
          onShowWarning={onShowWarning}
          handleSaveEventDraft={handleSaveEventDraft}
          handleDiscardEventDraft={handleDiscardEventDraft}
          onSetActivitySheets={onSetActivitySheets}
          handleOpenSheetAttach={handleOpenSheetAttach}
          onSetActivityLocation={onSetActivityLocation}
          handleToggleLocationEditor={handleToggleLocationEditor}
          editingLocationCalendarId={editingLocationCalendarId}
          setEditingLocationCalendarId={setEditingLocationCalendarId}
          isDarkTheme={isDarkTheme}
          linkDrag={linkDrag}
          alignedMinutes={alignedMinutes}
          activeTimelinePreview={activeTimelinePreview}
          timelinePreviewMetrics={timelinePreviewMetrics}
        />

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

      <DayViewFloatingOverlays
        activeSheetEntry={activeSheetEntry}
        sheetPopover={sheetPopover}
        setSheetPopover={setSheetPopover}
        onSetActivitySheets={onSetActivitySheets}
        scheduleDrag={scheduleDrag}
        hideTimelineDragGhost={hideTimelineDragGhost}
        language={language}
        linkDrag={linkDrag}
        dayTimedEntries={dayTimedEntries}
        pendingTrashEntry={pendingTrashEntry}
        setPendingTrashEntry={setPendingTrashEntry}
        isDeletingTrash={isDeletingTrash}
        setIsDeletingTrash={setIsDeletingTrash}
        onDeleteActivity={onDeleteActivity}
        onDeleteSeries={onDeleteSeries}
      />
    </div>
  );
}
