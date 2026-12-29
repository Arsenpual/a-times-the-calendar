import React, { useEffect, useMemo, useRef, useState } from "react";
import { clampToMinCalendarDate, createCalendarDate, formatTime, getMonthCycle, getWeekRange, getYearWeekRange, getYearCycle, isBeforeMinCalendarDate, isSameDay, shiftYearWeek, weekdayShortLabels, weekOfYear } from "../../../shared/lib/date-utils.js";
import { buildWeekSpineData } from "../lib/week-spine-data.js";
import { useLanguage } from "../../../shared/i18n/i18n.jsx";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import ActivitySummaryHero from "./activity-summary-hero.jsx";
import { useWeekSpineStagedActions } from "../hooks/use-week-spine-staged-actions.js";
import WeekSpineSevenDaySurface, { PlannerGuideBridges } from "./week-spine-seven-day-surface.jsx";
import { activityDate } from "../../../shared/lib/date-utils.js";
import { applyTimeDraft } from "../lib/planner-time-draft.js";
import { getNowIndicatorMetrics } from "../lib/daily-planner-layout.js";
import { PopupLayerItem } from "../../../shared/ui/popup-layer.jsx";
import { useWeekNames } from "../hooks/use-week-names.js";
import CycleZeroView from "./cycle-zero-view.jsx";
import WeekSpineDayViewSurface from "./week-spine-day-surface.jsx";
import ActivityAgendaPanel, { readInitialAgendaWidth } from "./activity-agenda-panel.jsx";
import WeekViewTabs, { reorderWeekTabKeys, toWeekTabKey } from "./week-view-tabs.jsx";
import { fromDayTabKey, toDayTabKey } from "./day-view-tabs.jsx";
import ActivityArchivePanel, { readInitialArchiveWidth } from "./activity-archive-panel.jsx";
import { useWeekSpineSelection } from "../hooks/use-week-spine-selection.js";
import { useWeekSpineUiState } from "../hooks/use-week-spine-ui-state.js";

import { useActivityArchive } from "../hooks/use-activity-archive.js";
import { useLinkVault } from "../hooks/use-link-vault.js";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError,
  isReminderModeSuggestedError
} from "../../../domains/schedule/timeline-layout.js";
import {
  nextActivityCopySummary,
  overlapEntriesFromActivities
} from "../lib/activity-mutation-logic.js";

const MAX_PERSISTED_PLANNER_WEEKS = 2;
const EMPTY_PLANNER_DAYS = new Set();
const ACTIVITY_VIEW_THEME_STORAGE_KEY = "times-activity-day-view-theme";

function readInitialActivityViewTheme() {
  if (typeof window === "undefined") return "light";
  try {
    return window.localStorage.getItem(ACTIVITY_VIEW_THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

/** Account-scoped timeline, cycle overview and archive presentation. */
export default function ActivityModeWeekSpine(props) {
  return <WeekSpineContent key={props.userId || "guest"} {...props} />;
}

function WeekSpineContent({
  anchorDate,
  activities,
  activitiesLoading = false,
  summaryHeader,
  headerUtilities = null,
  tagSearchOpen = false,
  onToggleTagSearch = null,
  tagSearchBar = null,
  reminderTimelineBridge = null,
  categories,
  activityCategoryMap,
  activityTagMap,
  activitySheetMap = {},
  onSetActivitySheets = null,
  onSetActivityLocation = null,
  onSetActivityTags = null,
  onQuickRenameActivity = null,
  lockedActivities,
  onAddActivity,
  onEditActivity,
  onSaveTimes,
  onSelectDay,
  onRestoreArchivedActivity,
  onAssignCategory,
  onToggleLock,
  onDeleteActivity,
  onDeleteSeries,
  onDuplicateActivity,
  onMoveActivityToDay,
  onEditSeries,
  onQuickUpdateSeries = null,
  onFetchSeriesCount,
  onNavigateWeek,
  onNavigateDay,
  onShiftDay,
  onSelectDayDate,
  onGoToday,
  activityHeaderTitle,
  onFocusArchiveTimeline,
  onOpenArchiveDraft,
  onEditArchivedActivity,
  userId,
  viewMode = "week",
  onSelectViewMode = null,
  weekRangeOverride,
  cycleStartDate,
  monthAnchorDate,
  onSelectOverviewWeek,
  onSelectOverviewDay,
  onNavigateCycle,
  onNavigateMonth,
  onSelectLonthDate,
  onSelectMonthDate,
  onOpenOverviewWeekEditor,
  onOpenOverviewWeekView,
  onFocusOverviewSummary,
  onFocusWeekSummary,
  onSwitchToReminderMode,
  onSelectAppMode = null,
  lockedAppModes = [],
  onRequireSaveSharedActivity = null,
  sharedPreviewId = null,
  sharedPreviewFocus = null,
  cozyUnreadCount = 0,
  cycleData = { activities: [], loading: false, error: "" },
  weekNamesState = null,
  stagedReplacementDrafts = [],
  onClearStagedReplacementDraft = null,
  onSaveReplacementDraft = null,
  darkMode,
  onToggleDarkMode = null,
}) {
  const { language } = useLanguage();
  const [defaultWeekStart, defaultWeekEnd] = getYearWeekRange(anchorDate);
  const weekStart = weekRangeOverride?.start instanceof Date ? weekRangeOverride.start : defaultWeekStart;
  const weekEnd = weekRangeOverride?.end instanceof Date ? weekRangeOverride.end : defaultWeekEnd;
  const activeWeekTabKey = toWeekTabKey(weekStart);
  const visibleWeekStart = weekStart;
  const visibleWeekEnd = weekEnd;
  const cycle = getYearCycle(cycleStartDate || anchorDate);
  const monthCycle = useMemo(() => getMonthCycle(monthAnchorDate || anchorDate), [monthAnchorDate, anchorDate]);
  const {
    selectedDay,
    selectDay,
    setSelectedDay,
    interactionWarning,
    showInteractionWarning,
    contextMenu,
    setContextMenu,
    isSummaryTargetHovered,
    setIsSummaryTargetHovered
  } = useWeekSpineUiState({ anchorDate, onSelectDay });
  // Selection is intentionally separate from timeline manipulation: it is a
  // collection for bulk deletion, not a modifier for moving/resizing blocks.
  const {
    isSelectionMode,
    selectedActivityIds,
    toggleActivitySelection,
    addActivitySelection,
    clearSelection
  } = useWeekSpineSelection({
    onDeleteActivity,
    onError: showInteractionWarning
  });
  const localWeekNames = useWeekNames(userId);
  const {
    weekNames: customWeekNames,
    editingWeekKey: editingWeekNameKey,
    weekNameDraft,
    setWeekNameDraft,
    startEditingWeekName,
    commitWeekName,
    cancelWeekNameEdit
  } = weekNamesState || localWeekNames;
  const {
    activityArchive, restoringCalendarIds, archiveTagDrafts, setArchiveTagDrafts,
    archiveTitleToFocus, setArchiveTitleToFocus, addArchiveDraft, updateArchivedActivity,
    updateArchivedSchedule, updateArchiveCategory,
    deleteArchivedActivity, reorderArchivedActivity, archiveActivity, restoreArchivedActivity
  } = useActivityArchive({
    userId, activityCategoryMap, activityTagMap, onDeleteActivity,
    onRestoreArchivedActivity, onFocusArchiveTimeline, onOpenArchiveDraft,
    showInteractionWarning
  });
  const linkVault = useLinkVault({ userId });
  const weekDays = useMemo(() => {
    const [calendarWeekStart] = getWeekRange(weekStart);
    return Array.from({ length: 7 }, (_, offset) => {
      const day = new Date(calendarWeekStart);
      day.setDate(day.getDate() + offset);
      return day;
    });
  }, [weekStart.getTime()]);
  const timelineRef = useRef(null);
  const weekBodyRef = useRef(null);
  const [timelineFullscreen, setTimelineFullscreen] = useState(false);
  const [localActivityViewTheme, setLocalActivityViewTheme] = useState(readInitialActivityViewTheme);
  // Always start in 7-day vertical view with left column open and right column closed on page reload.
  const [showWeekAgendaPanel, setShowWeekAgendaPanel] = useState(true);
  const [isVerticalWeeklyTimeline, setIsVerticalWeeklyTimeline] = useState(true);
  const [showWeekReminderChips, setShowWeekReminderChips] = useState(() => {
    try {
      return window.localStorage.getItem("times-activity-week-view-show-reminder-chips") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("times-activity-week-view-show-reminder-chips", showWeekReminderChips ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [showWeekReminderChips]);
  const isReminderModeLocked = lockedAppModes.includes("reminder");
  const activityViewTheme = typeof darkMode === "boolean" ? (darkMode ? "dark" : "light") : localActivityViewTheme;
  const isDarkActivityTheme = activityViewTheme === "dark";
  const handleToggleActivityViewTheme = () => {
    if (onToggleDarkMode) {
      onToggleDarkMode();
      return;
    }
    setLocalActivityViewTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        window.localStorage.setItem(ACTIVITY_VIEW_THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage errors in restricted contexts.
      }
      return next;
    });
  };
  const [isArchiveOpen, setIsArchiveOpen] = useState(false);
  useEffect(() => {
    if (!sharedPreviewId && !sharedPreviewFocus?.nonce) return;
    setIsVerticalWeeklyTimeline(true);
    setShowWeekAgendaPanel(true);
    setIsArchiveOpen(false);
  }, [sharedPreviewId, sharedPreviewFocus?.nonce]);
  const [archiveWidth, setArchiveWidth] = useState(() => readInitialArchiveWidth("times-day-view-archive-width"));
  const [archiveActiveTab, setArchiveActiveTab] = useState("activities");
  const [archiveSortMode, setArchiveSortMode] = useState("newest");
  const [isResizingWeekArchive, setIsResizingWeekArchive] = useState(false);
  const [weekAgendaWidth, setWeekAgendaWidth] = useState(() => readInitialAgendaWidth("times-activity-week-agenda-width"));
  const [isResizingWeekAgenda, setIsResizingWeekAgenda] = useState(false);
  const archivePanelState = useMemo(() => ({
    isOpen: isArchiveOpen,
    setIsOpen: setIsArchiveOpen,
    width: archiveWidth,
    setWidth: setArchiveWidth,
    activeTab: archiveActiveTab,
    setActiveTab: setArchiveActiveTab,
    sortMode: archiveSortMode,
    setSortMode: setArchiveSortMode
  }), [isArchiveOpen, archiveWidth, archiveActiveTab, archiveSortMode]);
  const [weekArchiveDrag, setWeekArchiveDrag] = useState(null);
  const [plannerArchiveHover, setPlannerArchiveHover] = useState(null);
  const [autoOpenedPlannerDayKey, setAutoOpenedPlannerDayKey] = useState(null);
  const [archivePlannerPreview, setArchivePlannerPreview] = useState(null);
  const [pendingQuickMove, setPendingQuickMove] = useState(null);

  useEffect(() => {
    const sync = () => setTimelineFullscreen(document.fullscreenElement === timelineRef.current);
    document.addEventListener("fullscreenchange", sync);
  return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleTimelineFullscreen = async () => {
    try {
      if (document.fullscreenElement === timelineRef.current) await document.exitFullscreen();
      else await timelineRef.current?.requestFullscreen();
    } catch { showInteractionWarning("ไม่สามารถเปิดเต็มจอได้ในขณะนี้"); }
  };
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return;
      if (String(event.key || "").toLowerCase() !== "f" && event.code !== "KeyF") return;
      if (event.target?.closest?.("input, textarea, select, [contenteditable='true']")) return;
      if (!timelineRef.current) return;
      event.preventDefault();
      if (document.fullscreenElement === timelineRef.current) {
        document.exitFullscreen?.().catch(() => {});
      } else {
        timelineRef.current.requestFullscreen?.().catch(() => {
          showInteractionWarning("ไม่สามารถเปิดเต็มจอได้ในขณะนี้");
        });
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
  const [summaryDrag, setSummaryDrag] = useState(null);
  const [openPlannerDaysByWeek, setOpenPlannerDaysByWeek] = useState(() => new Map());
  const pendingScrollPlannerDayRef = useRef(null);
  const updateOpenPlannerDays = (targetWeekKey, updater) => {
    setOpenPlannerDaysByWeek((current) => {
      const prevSet = current.get(targetWeekKey) || new Set();
      const nextSet = typeof updater === "function" ? updater(prevSet) : updater;
      const nextMap = new Map(current);
      nextMap.delete(targetWeekKey);
      if (nextSet && nextSet.size > 0) {
        nextMap.set(targetWeekKey, nextSet);
      }
      while (nextMap.size > MAX_PERSISTED_PLANNER_WEEKS) {
        const oldestKey = nextMap.keys().next().value;
        nextMap.delete(oldestKey);
      }
      return nextMap;
    });
  };
  const setOpenPlannerDays = (updater) => updateOpenPlannerDays(activeWeekTabKey, updater);
  const openPlannerDays = useMemo(
    () => openPlannerDaysByWeek.get(activeWeekTabKey) || EMPTY_PLANNER_DAYS,
    [openPlannerDaysByWeek, activeWeekTabKey]
  );
  useEffect(() => {
    setOpenPlannerDaysByWeek((current) => {
      if (!current.has(activeWeekTabKey)) return current;
      const keys = [...current.keys()];
      if (keys[keys.length - 1] === activeWeekTabKey) return current;
      const nextMap = new Map(current);
      const existing = nextMap.get(activeWeekTabKey);
      nextMap.delete(activeWeekTabKey);
      nextMap.set(activeWeekTabKey, existing);
      return nextMap;
    });
  }, [activeWeekTabKey]);
  useEffect(() => {
    const pendingDayKey = pendingScrollPlannerDayRef.current;
    if (pendingDayKey && viewMode === "week" && weekDays.some((day) => day.toISOString() === pendingDayKey)) {
      pendingScrollPlannerDayRef.current = null;
      requestAnimationFrame(() => {
        document.getElementById(`daily-drawer-${pendingDayKey}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }, [weekDays, viewMode]);
  const togglePlanner = dayKey => {
    clearSelection();
    setContextMenu(null);
    setOpenPlannerDays(current => {
      const next = new Set(current);
      if (next.has(dayKey)) next.delete(dayKey);
      else next.add(dayKey);
      return next;
    });
  };
  const closePlanner = dayKey => {
    setOpenPlannerDays(current => { const next = new Set(current); next.delete(dayKey); return next; });
    requestAnimationFrame(() => document.getElementById(`week-spine-planner-${dayKey}`)?.focus({ preventScroll: true }));
  };
  const plannerEligibleDayKeys = useMemo(
    () => weekDays.filter((day) => !isBeforeMinCalendarDate(day)).map((day) => day.toISOString()),
    [weekDays]
  );
  const areAllPlannersOpen = plannerEligibleDayKeys.length > 0
    && plannerEligibleDayKeys.every((dayKey) => openPlannerDays.has(dayKey));
  const handleToggleAllPlanners = () => {
    clearSelection();
    setContextMenu(null);
    setOpenPlannerDays((current) => {
      const allOpen = plannerEligibleDayKeys.length > 0
        && plannerEligibleDayKeys.every((dayKey) => current.has(dayKey));
      return allOpen ? new Set() : new Set(plannerEligibleDayKeys);
    });
  };
  const handleSelectAllPlanners = () => {
    clearSelection();
    setContextMenu(null);
    if (viewMode === "week" && !isVerticalWeeklyTimeline) {
      setOpenPlannerDays((current) => {
        const allOpen = plannerEligibleDayKeys.length > 0
          && plannerEligibleDayKeys.every((dayKey) => current.has(dayKey));
        return allOpen ? new Set() : new Set(plannerEligibleDayKeys);
      });
    } else {
      setIsVerticalWeeklyTimeline(false);
      setOpenPlannerDays(new Set(plannerEligibleDayKeys));
      onSelectViewMode?.("week");
    }
  };
  const [expandedDays, setExpandedDays] = useState(() => new Set());
  useEffect(() => { setExpandedDays(new Set()); }, [weekDays, viewMode]);
  const toggleExpandedDay = (key) => setExpandedDays(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const { activities: fourWeekActivities, loading: fourWeekLoading, error: fourWeekError } = cycleData;
  const [today, setToday] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setToday(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const currentWeekTabKey = toWeekTabKey(today);
  const [openWeekTabKeys, setOpenWeekTabKeys] = useState(() => (
    activeWeekTabKey === currentWeekTabKey ? [currentWeekTabKey] : [currentWeekTabKey, activeWeekTabKey]
  ));
  useEffect(() => {
    setOpenWeekTabKeys((current) => (
      current.includes(activeWeekTabKey) ? current : [...current, activeWeekTabKey]
    ));
  }, [activeWeekTabKey]);

  const summaryActivitiesRef = useRef([]);
  const {
    stagedDuplicates,
    setStagedDuplicates,
    savingStagedDuplicateIds,
    effectiveCategoryMap,
    effectiveTagMap,
    discardStagedDuplicate,
    saveStagedDuplicate,
    timeChanges,
    stageDuplicateActivity,
    handleEditActivityOrStaged,
    handleDropArchiveOnWeekDay,
    stagedWeekArchiveIds,
    handleArchiveFromWeek,
    timelineActivities,
    handlePopupMoveToDay,
    computeArchivePlannerPreview
  } = useWeekSpineStagedActions({
    activities,
    categories,
    activityCategoryMap,
    activityTagMap,
    activitySheetMap,
    lockedActivities,
    activityArchive,
    restoreArchivedActivity,
    reorderArchivedActivity,
    archiveActivity,
    onRestoreArchivedActivity,
    onSaveReplacementDraft,
    onDuplicateActivity,
    onSaveTimes,
    onEditActivity,
    onMoveActivityToDay,
    onQuickUpdateSeries,
    onOpenOverviewWeekView,
    onSelectDayDate,
    onSelectViewMode,
    stagedReplacementDrafts,
    onClearStagedReplacementDraft,
    showInteractionWarning,
    viewMode,
    activeWeekTabKey,
    updateOpenPlannerDays,
    setOpenPlannerDays,
    pendingScrollPlannerDayRef,
    setOpenWeekTabKeys,
    selectDay,
    clearSelection,
    setContextMenu,
    setPendingQuickMove,
    summaryActivitiesRef
  });

  const { timedSegments, allDayActivities } = useMemo(
    () => buildWeekSpineData({ activities: timelineActivities, weekStart: visibleWeekStart, weekEnd: visibleWeekEnd, activityCategoryMap: effectiveCategoryMap, categories, lockedActivities }),
    [timelineActivities, visibleWeekStart, visibleWeekEnd, effectiveCategoryMap, categories, lockedActivities]
  );
  const archivedCalendarIds = useMemo(
    () => new Set(activityArchive.map((item) => item.calendarId).filter(Boolean)),
    [activityArchive]
  );
  const timelineSegments = timedSegments.filter((segment) => !archivedCalendarIds.has(segment.calendarId) || restoringCalendarIds.has(segment.calendarId));
  const visibleAllDayActivities = allDayActivities.filter((activity) => !archivedCalendarIds.has(activity.calendarId) || restoringCalendarIds.has(activity.calendarId));
  const summaryActivities = timelineActivities.filter((activity) => !archivedCalendarIds.has(activity.id) || restoringCalendarIds.has(activity.id));
  summaryActivitiesRef.current = summaryActivities;
  const liveContextSegment = contextMenu?.segment
    ? (
        timelineSegments.find((seg) => seg.segmentId === contextMenu.segment.segmentId) ||
        timelineSegments.find((seg) => seg.calendarId === contextMenu.segment.calendarId) ||
        visibleAllDayActivities.find((item) => item.calendarId === contextMenu.segment.calendarId) ||
        contextMenu.segment
      )
    : null;
  const liveContextNormalizedId = liveContextSegment
    ? normalizeActivityId(liveContextSegment.calendarId)
    : null;
  const liveContextLocked = liveContextNormalizedId
    ? Boolean(lockedActivities?.[liveContextNormalizedId])
    : Boolean(liveContextSegment?.isLocked);
  const visibleSelectedDay = weekDays.find((day) => day >= weekStart && day <= weekEnd && isSameDay(day, selectedDay))
    || weekDays.find((day) => day >= weekStart && day <= weekEnd && isSameDay(day, today))
    || weekDays.find((day) => day >= weekStart && day <= weekEnd)
    || weekDays[0];
  const agendaDay = visibleSelectedDay;
  const isAgendaToday = Boolean(agendaDay && isSameDay(agendaDay, today));
  const agendaDaySegments = useMemo(
    () => (agendaDay ? timelineSegments.filter((segment) => isSameDay(segment.day, agendaDay)) : [])
      .sort((a, b) => (+a.start - +b.start) || a.title.localeCompare(b.title)),
    [timelineSegments, agendaDay]
  );
  const agendaNowMs = today.getTime();
  const labels = weekdayShortLabels(language);

  const navigateToWeekTabKey = (key) => {
    const targetDate = fromDayTabKey(key);
    if (onOpenOverviewWeekView) {
      onOpenOverviewWeekView(targetDate);
    } else if (onSelectDayDate) {
      onSelectDayDate(targetDate);
    }
    selectDay(targetDate);
  };
  const handleAddWeekTab = (key) => {
    setOpenWeekTabKeys((current) => (current.includes(key) ? current : [...current, key]));
    navigateToWeekTabKey(key);
  };
  const handleCloseWeekTab = (key) => {
    if (openWeekTabKeys.length <= 1) return;
    const idx = openWeekTabKeys.indexOf(key);
    const next = openWeekTabKeys.filter((item) => item !== key);
    if (next.length === openWeekTabKeys.length) return;
    setOpenWeekTabKeys(next);
    setOpenPlannerDaysByWeek((current) => {
      if (!current.has(key)) return current;
      const nextMap = new Map(current);
      nextMap.delete(key);
      return nextMap;
    });
    if (key === activeWeekTabKey) {
      const fallbackKey = next[Math.min(idx, next.length - 1)] || next[0];
      if (fallbackKey) navigateToWeekTabKey(fallbackKey);
    }
  };

  const isSummaryBackgroundTarget = (target) => target instanceof Element
    && !target.closest("button, input, select, textarea, [contenteditable='true'], .week-spine-track, .week-spine-block, .week-spine-day, .activity-archive, .daily-planner");

  const focusSummaryFromWeekSpine = (event) => {
    const target = event.target;
    // Background clicks are a lightweight way back to the relevant summary.
    // Do not steal the click from any timeline editing/control surface.
    if (!isSummaryBackgroundTarget(target)) return;
    if (viewMode === "four-weeks" || viewMode === "month") onFocusOverviewSummary?.();
    else onFocusWeekSummary?.();
  };

  const updateSummaryHover = (event) => {
    const nextValue = isSummaryBackgroundTarget(event.target);
    setIsSummaryTargetHovered((current) => current === nextValue ? current : nextValue);
  };

  const navigateWeekBy = (delta) => {
    const nextSelectedDay = shiftYearWeek(visibleSelectedDay, delta);
    setSelectedDay(nextSelectedDay);
    onSelectDay?.(nextSelectedDay);
    onNavigateWeek?.(delta);
  };

  const openContextMenu = (event, segment) => {
    event.preventDefault();
    if (segment.source.isOnboardingSample) {
      showInteractionWarning("นี่คือกิจกรรมตัวอย่างในเครื่อง — คลิกเพื่อสร้างกิจกรรมจริงจากตัวอย่างนี้");
      return;
    }
    event.stopPropagation();
    setContextMenu({
      segment,
      position: { x: event.clientX, y: event.clientY },
    });
  };

  const openSegmentEditor = (segment) => {
    if (segment.source.isOnboardingSample) {
      onAddActivity?.(segment.start, { preserveTime: true, end: segment.end, title: segment.title });
      return;
    }
    onEditActivity?.(segment.source);
  };

  const pickCycleDate = (pickedDate) => {
    setSelectedDay(pickedDate);
    onSelectDay?.(pickedDate);
    onSelectOverviewDay?.(pickedDate);
    onSelectLonthDate?.(pickedDate);
    onSelectMonthDate?.(pickedDate);
  };

  return (
    <div className="week-spine-layout">
      {summaryHeader && viewMode === "day" && <ActivitySummaryHero period="day" header={summaryHeader} />}
      {summaryHeader && viewMode === "cycle-zero" && <ActivitySummaryHero period="lonth" header={summaryHeader} />}
      {summaryHeader && viewMode === "week" && <ActivitySummaryHero header={summaryHeader} days={weekDays} visibleStart={visibleWeekStart} visibleEnd={visibleWeekEnd} activities={summaryActivities} categories={categories} activityCategoryMap={activityCategoryMap} loading={activitiesLoading} />}
      <section className={`week-spine${isSummaryTargetHovered ? " is-summary-target-hovered" : ""}`} aria-label="Activity Week Spine" onClick={focusSummaryFromWeekSpine} onPointerMove={updateSummaryHover} onPointerLeave={() => setIsSummaryTargetHovered(false)}>
        {viewMode === "cycle-zero" ? (
          <CycleZeroView today={today} language={language} />
        ) : viewMode === "day" ? (
          <WeekSpineDayViewSurface
            timelineRef={timelineRef}
            timelineFullscreen={timelineFullscreen}
            PlannerGuideBridges={PlannerGuideBridges}
            timeChanges={timeChanges}
            interactionWarning={interactionWarning}
            onSwitchToReminderMode={onSwitchToReminderMode}
            anchorDate={anchorDate}
            today={today}
            weekStart={weekStart}
            weekEnd={weekEnd}
            weekDays={weekDays}
            viewMode={viewMode}
            onSelectViewMode={onSelectViewMode}
            verticalWeeklyTimeline={isVerticalWeeklyTimeline}
            onSelectWeeklyOrientation={setIsVerticalWeeklyTimeline}
            allPlannersOpen={areAllPlannersOpen}
            onSelectAllPlanners={handleSelectAllPlanners}
            pickCycleDate={pickCycleDate}
            onSelectAppMode={onSelectAppMode}
            lockedAppModes={lockedAppModes}
            onRequireSaveSharedActivity={onRequireSaveSharedActivity}
            cozyUnreadCount={cozyUnreadCount}
            headerUtilities={headerUtilities}
            tagSearchOpen={tagSearchOpen}
            onToggleTagSearch={onToggleTagSearch}
            tagSearchBar={tagSearchBar}
            reminderTimelineBridge={reminderTimelineBridge}
            language={language}
            timelineSegments={timelineSegments}
            visibleAllDayActivities={visibleAllDayActivities}
            categories={categories}
            effectiveCategoryMap={effectiveCategoryMap}
            effectiveTagMap={effectiveTagMap}
            activitySheetMap={activitySheetMap}
            onSetActivitySheets={onSetActivitySheets}
            onSetActivityLocation={onSetActivityLocation}
            onQuickRenameActivity={onQuickRenameActivity}
            onDeleteActivity={onDeleteActivity}
            onDeleteSeries={onDeleteSeries}
            isSelectionMode={isSelectionMode}
            selectedActivityIds={selectedActivityIds}
            toggleTimelineFullscreen={toggleTimelineFullscreen}
            onGoToday={onGoToday}
            onSelectDayDate={onSelectDayDate}
            selectDay={selectDay}
            onShiftDay={onShiftDay}
            onAddActivity={onAddActivity}
            handleEditActivityOrStaged={handleEditActivityOrStaged}
            onSaveTimes={onSaveTimes}
            toggleActivitySelection={toggleActivitySelection}
            openContextMenu={openContextMenu}
            showInteractionWarning={showInteractionWarning}
            savingStagedDuplicateIds={savingStagedDuplicateIds}
            saveStagedDuplicate={saveStagedDuplicate}
            discardStagedDuplicate={discardStagedDuplicate}
            activityArchive={activityArchive}
            archiveTagDrafts={archiveTagDrafts}
            setArchiveTagDrafts={setArchiveTagDrafts}
            archiveTitleToFocus={archiveTitleToFocus}
            setArchiveTitleToFocus={setArchiveTitleToFocus}
            addArchiveDraft={addArchiveDraft}
            updateArchivedActivity={updateArchivedActivity}
            updateArchivedSchedule={updateArchivedSchedule}
            updateArchiveCategory={updateArchiveCategory}
            deleteArchivedActivity={deleteArchivedActivity}
            reorderArchivedActivity={reorderArchivedActivity}
            restoreArchivedActivity={restoreArchivedActivity}
            handleArchiveFromWeek={handleArchiveFromWeek}
            onOpenArchiveDraft={onOpenArchiveDraft}
            onEditArchivedActivity={onEditArchivedActivity}
            linkVault={linkVault}
            archivePanelState={archivePanelState}
            pendingQuickMove={pendingQuickMove}
            setPendingQuickMove={setPendingQuickMove}
            activityViewTheme={activityViewTheme}
            handleToggleActivityViewTheme={handleToggleActivityViewTheme}
            contextMenu={contextMenu}
            setContextMenu={setContextMenu}
            liveContextSegment={liveContextSegment}
            liveContextLocked={liveContextLocked}
            liveContextNormalizedId={liveContextNormalizedId}
            onAssignCategory={onAssignCategory}
            onToggleLock={onToggleLock}
            onEditSeries={onEditSeries}
            addActivitySelection={addActivitySelection}
            stageDuplicateActivity={stageDuplicateActivity}
            handlePopupMoveToDay={handlePopupMoveToDay}
            onFetchSeriesCount={onFetchSeriesCount}
            archiveActivity={archiveActivity}
            onQuickUpdateSeries={onQuickUpdateSeries}
            onSetActivityTags={onSetActivityTags}
          />
        ) : (
          <WeekSpineSevenDaySurface
            timelineRef={timelineRef}
            timelineFullscreen={timelineFullscreen}
            PlannerGuideBridges={PlannerGuideBridges}
            timeChanges={timeChanges}
            interactionWarning={interactionWarning}
            onSwitchToReminderMode={onSwitchToReminderMode}
            isDarkActivityTheme={isDarkActivityTheme}
            activityViewTheme={activityViewTheme}
            weekBodyRef={weekBodyRef}
            showWeekAgendaPanel={showWeekAgendaPanel}
            setShowWeekAgendaPanel={setShowWeekAgendaPanel}
            isArchiveOpen={isArchiveOpen}
            setIsArchiveOpen={setIsArchiveOpen}
            isResizingWeekArchive={isResizingWeekArchive}
            setIsResizingWeekArchive={setIsResizingWeekArchive}
            isResizingWeekAgenda={isResizingWeekAgenda}
            setIsResizingWeekAgenda={setIsResizingWeekAgenda}
            weekAgendaWidth={weekAgendaWidth}
            setWeekAgendaWidth={setWeekAgendaWidth}
            archiveWidth={archiveWidth}
            setArchiveWidth={setArchiveWidth}
            isAgendaToday={isAgendaToday}
            headerUtilities={headerUtilities}
            onSelectAppMode={onSelectAppMode}
            lockedAppModes={lockedAppModes}
            cozyUnreadCount={cozyUnreadCount}
            agendaDaySegments={agendaDaySegments}
            agendaNowMs={agendaNowMs}
            language={language}
            lockedActivities={lockedActivities}
            handleEditActivityOrStaged={handleEditActivityOrStaged}
            anchorDate={anchorDate}
            today={today}
            openWeekTabKeys={openWeekTabKeys}
            setOpenWeekTabKeys={setOpenWeekTabKeys}
            handleAddWeekTab={handleAddWeekTab}
            onSelectDay={onSelectDay}
            activeWeekTabKey={activeWeekTabKey}
            currentWeekTabKey={currentWeekTabKey}
            navigateToWeekTabKey={navigateToWeekTabKey}
            handleCloseWeekTab={handleCloseWeekTab}
            customWeekNames={customWeekNames}
            editingWeekNameKey={editingWeekNameKey}
            weekNameDraft={weekNameDraft}
            startEditingWeekName={startEditingWeekName}
            setWeekNameDraft={setWeekNameDraft}
            commitWeekName={commitWeekName}
            cancelWeekNameEdit={cancelWeekNameEdit}
            areAllPlannersOpen={areAllPlannersOpen}
            handleToggleAllPlanners={handleToggleAllPlanners}
            handleSelectAllPlanners={handleSelectAllPlanners}
            isVerticalWeeklyTimeline={isVerticalWeeklyTimeline}
            setIsVerticalWeeklyTimeline={setIsVerticalWeeklyTimeline}
            isReminderModeLocked={isReminderModeLocked}
            showWeekReminderChips={showWeekReminderChips}
            setShowWeekReminderChips={setShowWeekReminderChips}
            activityArchive={activityArchive}
            linkVault={linkVault}
            tagSearchOpen={tagSearchOpen}
            onToggleTagSearch={onToggleTagSearch}
            viewMode={viewMode}
            onSelectViewMode={onSelectViewMode}
            tagSearchBar={tagSearchBar}
            weekDays={weekDays}
            visibleSelectedDay={visibleSelectedDay}
            sharedPreviewFocus={sharedPreviewFocus}
            setSelectedDay={setSelectedDay}
            timelineSegments={timelineSegments}
            visibleAllDayActivities={visibleAllDayActivities}
            effectiveTagMap={effectiveTagMap}
            activitySheetMap={activitySheetMap}
            reminderTimelineBridge={reminderTimelineBridge}
            weekArchiveDrag={weekArchiveDrag}
            setWeekArchiveDrag={setWeekArchiveDrag}
            onAddActivity={onAddActivity}
            openContextMenu={openContextMenu}
            onSetActivitySheets={onSetActivitySheets}
            onSetActivityLocation={onSetActivityLocation}
            onQuickRenameActivity={onQuickRenameActivity}
            setStagedDuplicates={setStagedDuplicates}
            handleDropArchiveOnWeekDay={handleDropArchiveOnWeekDay}
            setArchivePlannerPreview={setArchivePlannerPreview}
            openPlannerDays={openPlannerDays}
            setOpenPlannerDays={setOpenPlannerDays}
            autoOpenedPlannerDayKey={autoOpenedPlannerDayKey}
            setAutoOpenedPlannerDayKey={setAutoOpenedPlannerDayKey}
            expandedDays={expandedDays}
            toggleExpandedDay={toggleExpandedDay}
            selectDay={selectDay}
            computeArchivePlannerPreview={computeArchivePlannerPreview}
            archivePlannerPreview={archivePlannerPreview}
            summaryDrag={summaryDrag}
            setSummaryDrag={setSummaryDrag}
            summaryActivities={summaryActivities}
            showInteractionWarning={showInteractionWarning}
            clearSelection={clearSelection}
            setContextMenu={setContextMenu}
            labels={labels}
            isSelectionMode={isSelectionMode}
            toggleActivitySelection={toggleActivitySelection}
            selectedActivityIds={selectedActivityIds}
            openSegmentEditor={openSegmentEditor}
            togglePlanner={togglePlanner}
            categories={categories}
            effectiveCategoryMap={effectiveCategoryMap}
            activitiesLoading={activitiesLoading}
            closePlanner={closePlanner}
            setPlannerArchiveHover={setPlannerArchiveHover}
            plannerArchiveHover={plannerArchiveHover}
            handleArchiveFromWeek={handleArchiveFromWeek}
            stagedWeekArchiveIds={stagedWeekArchiveIds}
            archiveTagDrafts={archiveTagDrafts}
            setArchiveTagDrafts={setArchiveTagDrafts}
            archiveTitleToFocus={archiveTitleToFocus}
            setArchiveTitleToFocus={setArchiveTitleToFocus}
            addArchiveDraft={addArchiveDraft}
            updateArchivedActivity={updateArchivedActivity}
            updateArchivedSchedule={updateArchivedSchedule}
            updateArchiveCategory={updateArchiveCategory}
            deleteArchivedActivity={deleteArchivedActivity}
            reorderArchivedActivity={reorderArchivedActivity}
            restoreArchivedActivity={restoreArchivedActivity}
            onOpenArchiveDraft={onOpenArchiveDraft}
            onEditArchivedActivity={onEditArchivedActivity}
            archiveActiveTab={archiveActiveTab}
            setArchiveActiveTab={setArchiveActiveTab}
            archiveSortMode={archiveSortMode}
            setArchiveSortMode={setArchiveSortMode}
            contextMenu={contextMenu}
            liveContextSegment={liveContextSegment}
            liveContextLocked={liveContextLocked}
            liveContextNormalizedId={liveContextNormalizedId}
            onAssignCategory={onAssignCategory}
            onToggleLock={onToggleLock}
            onEditSeries={onEditSeries}
            discardStagedDuplicate={discardStagedDuplicate}
            onDeleteActivity={onDeleteActivity}
            onDeleteSeries={onDeleteSeries}
            addActivitySelection={addActivitySelection}
            stageDuplicateActivity={stageDuplicateActivity}
            handlePopupMoveToDay={handlePopupMoveToDay}
            onFetchSeriesCount={onFetchSeriesCount}
            archiveActivity={archiveActivity}
            onQuickUpdateSeries={onQuickUpdateSeries}
            onSaveTimes={onSaveTimes}
            onSetActivityTags={onSetActivityTags}
          />
        )}
      </section>
    </div>
  );
}
