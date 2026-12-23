import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { clampToMinCalendarDate, createCalendarDate, formatTime, getMonthCycle, getWeekRange, getYearWeekRange, getYearCycle, isBeforeMinCalendarDate, isSameDay, shiftYearWeek, weekdayShortLabels, weekOfYear } from "../../../shared/lib/date-utils.js";
import { buildWeekSpineData } from "../lib/week-spine-data.js";
import { useLanguage } from "../../../shared/i18n/i18n.jsx";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import ActivityPopup from "./activity-popup.jsx";
import ActivitySummaryHero from "./activity-summary-hero.jsx";
import { isStagedDuplicateId, useWeekSpineTimeChanges } from "../hooks/use-week-spine-time-changes.js";
import { activityDate } from "../../../shared/lib/date-utils.js";
import { applyTimeDraft } from "../lib/planner-time-draft.js";
import { getNowIndicatorMetrics } from "../lib/daily-planner-layout.js";
import ActivityDailyPlanner from "./activity-daily-planner.jsx";
import { PopupLayerItem } from "../../../shared/ui/popup-layer.jsx";
import { useWeekNames } from "../hooks/use-week-names.js";
import CycleZeroView from "./cycle-zero-view.jsx";
import WeekNameField from "./week-name-field.jsx";
import ActivityDayView from "./activity-day-view.jsx";
import ActivityAgendaPanel, { readInitialAgendaWidth } from "./activity-agenda-panel.jsx";
import WeekViewTabs, { reorderWeekTabKeys, toWeekTabKey } from "./week-view-tabs.jsx";
import WeekHorizontalTimeline from "./week-horizontal-timeline.jsx";
import { fromDayTabKey, toDayTabKey } from "./day-view-tabs.jsx";
import ActivityHeaderRight from "./activity-header-right.jsx";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import ActivityArchivePanel, { readInitialArchiveWidth } from "./activity-archive-panel.jsx";
import { useWeekSpineSelection } from "../hooks/use-week-spine-selection.js";
import { useWeekSpineUiState } from "../hooks/use-week-spine-ui-state.js";

import { useActivityArchive } from "../hooks/use-activity-archive.js";
import { useLinkVault } from "../hooks/use-link-vault.js";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError,
  isReminderModeSuggestedError
} from "../../../shared/lib/timeline-layout.js";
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

function PlannerGuideBridges({ draft }) {
  const [lines, setLines] = useState([]);
  useLayoutEffect(() => {
    if (!draft) { setLines([]); return; }
    const measure = () => {
      const groups = new Map();
      document.querySelectorAll(".daily-planner .planner-alignment-guide").forEach(el => {
        const rect = el.getBoundingClientRect();
        const key = el.dataset.minute;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(rect);
      });
      setLines([...groups].flatMap(([key, rects]) => {
        const planners = [...document.querySelectorAll(".daily-planner-lanes")].map(el => el.getBoundingClientRect()).sort((a, b) => a.top - b.top);
        if (planners.length < 2) return [];
        return [{ key, left: rects[0].left, top: planners[0].top, height: planners.at(-1).bottom - planners[0].top }];
      }));
    };
    measure();
    window.addEventListener("scroll", measure, true);
    window.addEventListener("resize", measure);
    const pickCycleDate = (pickedDate) => {
    setSelectedDay(pickedDate);
    onSelectDay?.(pickedDate);
    onSelectOverviewDay?.(pickedDate);
    onSelectLonthDate?.(pickedDate);
    onSelectMonthDate?.(pickedDate);
  };

  return () => { window.removeEventListener("scroll", measure, true); window.removeEventListener("resize", measure); };
  }, [draft]);
  return createPortal(lines.map(line => <span key={line.key} className="planner-guide-bridge" style={{ left: line.left, top: line.top, height: line.height }} aria-hidden="true" />), document.body);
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
  cozyUnreadCount = 0,
  cycleData = { activities: [], loading: false, error: "" },
  weekNamesState = null,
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
  const [showWeekAgendaPanel, setShowWeekAgendaPanel] = useState(() => {
    try {
      return window.localStorage.getItem("times-activity-week-view-show-agenda") !== "0";
    } catch {
      return true;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("times-activity-week-view-show-agenda", showWeekAgendaPanel ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [showWeekAgendaPanel]);
  const [isHorizontalWeekView, setIsHorizontalWeekView] = useState(() => {
    try {
      return window.localStorage.getItem("times-activity-week-horizontal-view") === "1";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem("times-activity-week-horizontal-view", isHorizontalWeekView ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  }, [isHorizontalWeekView]);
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
  const [isArchiveOpen, setIsArchiveOpen] = useState(true);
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

  const handlePopupMoveToDay = async (segment, targetDateStr, opts = {}) => {
    if (!segment || !targetDateStr) return false;
    if (opts?.applyToAll && onQuickUpdateSeries && segment.source?.recurringEventId) {
      return onQuickUpdateSeries(segment.source.recurringEventId, {
        moveToDateStr: targetDateStr,
        referenceStart: segment.start
      });
    }
    const [year, month, dayNum] = String(targetDateStr).split("-").map(Number);
    const targetDate = new Date(year, (month || 1) - 1, dayNum || 1);
    if (Number.isNaN(targetDate.getTime())) return false;

    const isAllDay = Boolean(segment.source?.start?.date && !segment.source?.start?.dateTime);

    if (viewMode === "week") {
      const normalizedId = normalizeActivityId(segment.calendarId);
      if (lockedActivities?.[normalizedId]) {
        showInteractionWarning("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนย้ายวัน");
        return false;
      }
      const origStart = activityDate(segment.source?.start) || (segment.start instanceof Date ? new Date(segment.start) : null);
      const origEnd = activityDate(segment.source?.end) || (segment.end instanceof Date ? new Date(segment.end) : null);
      if (!origStart || !origEnd || Number.isNaN(origStart.getTime()) || Number.isNaN(origEnd.getTime())) return false;
      if (isSameDay(origStart, targetDate)) {
        showInteractionWarning("กรุณาเลือกวันอื่นที่ไม่ใช่วันปัจจุบันของกิจกรรม");
        return false;
      }

      const dayDiff = Math.round(
        (Date.UTC(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()) -
          Date.UTC(origStart.getFullYear(), origStart.getMonth(), origStart.getDate())) /
          86400000
      );
      const nextStart = new Date(origStart);
      nextStart.setDate(nextStart.getDate() + dayDiff);
      const nextEnd = new Date(origEnd);
      nextEnd.setDate(nextEnd.getDate() + dayDiff);

      const targetDayKey = targetDate.toISOString();
      const targetWeekTabKey = toWeekTabKey(targetDate);
      const isOtherWeek = targetWeekTabKey !== activeWeekTabKey;

      if (isStagedDuplicateId(segment.calendarId)) {
        setStagedDuplicates((current) => {
          const existing = current.get(segment.calendarId);
          if (!existing) return current;
          const next = new Map(current);
          next.set(segment.calendarId, {
            ...existing,
            start: { dateTime: nextStart.toISOString() },
            end: { dateTime: nextEnd.toISOString() }
          });
          return next;
        });
      } else if (segment.source) {
        setStagedMovedActivities((current) => {
          const next = new Map(current);
          next.set(segment.calendarId, {
            activity: segment.source,
            categoryId: effectiveCategoryMap[normalizedId] || null,
            tags: effectiveTagMap?.[normalizedId] || []
          });
          return next;
        });
      }
      clearSelection();
      setContextMenu(null);

      if (!isOtherWeek && !isAllDay) {
        const existingEntries = overlapEntriesFromActivities(summaryActivities);
        const candidateEntries = existingEntries.map((entry) => (
          entry.id === segment.calendarId ? { ...entry, start: nextStart, end: nextEnd } : entry
        ));
        const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
        if (violation) {
          showInteractionWarning(formatScheduleConstraintError(violation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
        }
      }

      timeChanges.forDay(targetDayKey).queueTimeChanges([
        { id: segment.calendarId, start: nextStart, end: nextEnd, isAllDay }
      ]);

      if (isOtherWeek) {
        updateOpenPlannerDays(targetWeekTabKey, (current) => {
          if (current.has(targetDayKey)) return current;
          const next = new Set(current);
          next.add(targetDayKey);
          return next;
        });
        pendingScrollPlannerDayRef.current = targetDayKey;
        setOpenWeekTabKeys((current) => (current.includes(targetWeekTabKey) ? current : [...current, targetWeekTabKey]));
        if (onOpenOverviewWeekView) {
          onOpenOverviewWeekView(targetDate);
        } else if (onSelectDayDate) {
          onSelectDayDate(targetDate);
        }
        selectDay(targetDate);
      } else {
        selectDay(targetDate);
        updateOpenPlannerDays(activeWeekTabKey, (current) => {
          if (current.has(targetDayKey)) return current;
          const next = new Set(current);
          next.add(targetDayKey);
          return next;
        });
        requestAnimationFrame(() => {
          document.getElementById(`daily-drawer-${targetDayKey}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      }
      return true;
    }

    const moved = await onMoveActivityToDay?.(segment.calendarId, targetDateStr, [], {
      allowAutoSlotOnConflict: !isAllDay
    });
    if (moved === false || !moved) return false;

    const hadConflict = Boolean(typeof moved === "object" && moved.hadConflict);
    const conflictReason = typeof moved === "object" ? (moved.conflictReason || null) : null;
    if (!Number.isNaN(targetDate.getTime())) {
      if (onSelectDayDate) onSelectDayDate(targetDate);
      selectDay(targetDate);
      if (!isAllDay && hadConflict) {
        if (viewMode !== "day") onSelectViewMode?.("day");
        const savedActivity = typeof moved === "object" ? moved.activity : null;
        const resolvedId = savedActivity?.id || segment.calendarId;
        const savedStart = savedActivity?.start ? activityDate(savedActivity.start) : null;
        const savedEnd = savedActivity?.end ? activityDate(savedActivity.end) : null;
        const origStart = segment.start instanceof Date ? segment.start : activityDate(segment.source?.start);
        const origEnd = segment.end instanceof Date ? segment.end : activityDate(segment.source?.end);
        const durationMs = savedStart && savedEnd && savedEnd > savedStart
          ? savedEnd.getTime() - savedStart.getTime()
          : origStart && origEnd && origEnd > origStart
            ? origEnd.getTime() - origStart.getTime()
            : 60 * 60000;
        const durationMin = Math.max(5, Math.min(1440, Math.round(durationMs / 60000)));
        const fallbackStart = new Date(
          targetDate.getFullYear(),
          targetDate.getMonth(),
          targetDate.getDate(),
          origStart?.getHours?.() ?? 9,
          origStart?.getMinutes?.() ?? 0,
          0,
          0
        );
        const initialStart = savedStart && !Number.isNaN(savedStart.getTime()) ? savedStart : fallbackStart;
        const initialEnd = savedEnd && !Number.isNaN(savedEnd.getTime())
          ? savedEnd
          : new Date(initialStart.getTime() + durationMin * 60000);
        setPendingQuickMove({
          calendarId: resolvedId,
          normalizedId: normalizeActivityId(resolvedId),
          targetDateStr,
          title: savedActivity?.summary || segment.title || segment.source?.summary || "(ไม่มีชื่อ)",
          color: segment.color?.border || "#16a34a",
          durationMin,
          initialStart,
          initialEnd,
          hadConflict: true,
          conflictReason,
          requestedStart: moved.requestedStart instanceof Date ? moved.requestedStart : fallbackStart,
          requestedEnd: moved.requestedEnd instanceof Date ? moved.requestedEnd : null,
          token: Date.now()
        });
      } else {
        setPendingQuickMove(null);
      }
    }
    return moved;
  };

  const resolveArchiveDurationMinutes = (item) => {
    const rawStart = item?.start ? new Date(item.start) : null;
    const rawEnd = item?.end ? new Date(item.end) : null;
    if (rawStart && rawEnd && !Number.isNaN(rawStart.getTime()) && !Number.isNaN(rawEnd.getTime()) && rawEnd > rawStart) {
      return Math.max(15, Math.min(1440, Math.round((rawEnd.getTime() - rawStart.getTime()) / 60000)));
    }
    return 60;
  };

  const computeArchivePlannerPreview = (event, item, dayKey) => {
    const durationMin = resolveArchiveDurationMinutes(item);
    const lanesEl = event.currentTarget?.querySelector?.(".daily-planner-lanes");
    let startMinute;
    if (lanesEl) {
      const rect = lanesEl.getBoundingClientRect();
      const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0.5;
      const rawStart = ratio * 1440 - durationMin / 2;
      startMinute = Math.max(0, Math.min(1440 - durationMin, Math.round(rawStart / 15) * 15));
    } else {
      const rawStart = item?.start ? new Date(item.start) : null;
      const now = new Date();
      const baseMin = rawStart && !Number.isNaN(rawStart.getTime())
        ? rawStart.getHours() * 60 + rawStart.getMinutes()
        : now.getHours() * 60 + now.getMinutes();
      startMinute = Math.max(0, Math.min(1440 - durationMin, baseMin));
    }
    const categoryColor = categories.find((category) => category.id === item.categoryId)?.color || item.color || "#16a34a";
    return {
      dayKey,
      startMinute,
      endMinute: Math.min(1440, startMinute + durationMin),
      title: item.title || "กิจกรรมใหม่",
      color: categoryColor
    };
  };

  useEffect(() => {
    const sync = () => setTimelineFullscreen(document.fullscreenElement === timelineRef.current);
    document.addEventListener("fullscreenchange", sync);
    const pickCycleDate = (pickedDate) => {
    setSelectedDay(pickedDate);
    onSelectDay?.(pickedDate);
    onSelectOverviewDay?.(pickedDate);
    onSelectLonthDate?.(pickedDate);
    onSelectMonthDate?.(pickedDate);
  };

  return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleTimelineFullscreen = async () => {
    try {
      if (document.fullscreenElement === timelineRef.current) await document.exitFullscreen();
      else await timelineRef.current?.requestFullscreen();
    } catch { showInteractionWarning("ไม่สามารถเปิดเต็มจอได้ในขณะนี้"); }
  };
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
  const [expandedDays, setExpandedDays] = useState(() => new Set());
  useEffect(() => { setExpandedDays(new Set()); }, [weekDays, viewMode]);
  const toggleExpandedDay = (key) => setExpandedDays(current => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
  const { activities: fourWeekActivities, loading: fourWeekLoading, error: fourWeekError } = cycleData;
  const [stagedDuplicates, setStagedDuplicates] = useState(() => new Map());
  const [stagedMovedActivities, setStagedMovedActivities] = useState(() => new Map());
  const [savingStagedDuplicateIds, setSavingStagedDuplicateIds] = useState(() => new Set());
  const effectiveActivities = useMemo(() => {
    if (stagedDuplicates.size === 0 && stagedMovedActivities.size === 0) return activities;
    const existingIds = new Set(activities.map((item) => item.id));
    const extraMoved = [];
    for (const [id, entry] of stagedMovedActivities.entries()) {
      if (!existingIds.has(id) && entry?.activity) extraMoved.push(entry.activity);
    }
    return [...activities, ...extraMoved, ...stagedDuplicates.values()];
  }, [activities, stagedDuplicates, stagedMovedActivities]);
  const effectiveCategoryMap = useMemo(() => {
    if (stagedDuplicates.size === 0 && stagedMovedActivities.size === 0) return activityCategoryMap;
    const next = { ...activityCategoryMap };
    for (const [id, entry] of stagedMovedActivities.entries()) {
      const normId = normalizeActivityId(id);
      if (entry?.categoryId && !next[normId]) next[normId] = entry.categoryId;
    }
    for (const dup of stagedDuplicates.values()) {
      if (dup.categoryId) next[dup.id] = dup.categoryId;
    }
    return next;
  }, [activityCategoryMap, stagedDuplicates, stagedMovedActivities]);
  const effectiveTagMap = useMemo(() => {
    if (stagedDuplicates.size === 0 && stagedMovedActivities.size === 0) return activityTagMap;
    const next = { ...(activityTagMap || {}) };
    for (const [id, entry] of stagedMovedActivities.entries()) {
      const normId = normalizeActivityId(id);
      if (entry?.tags?.length && !next[normId]?.length) next[normId] = entry.tags;
    }
    for (const dup of stagedDuplicates.values()) {
      if (dup.tags?.length) next[dup.id] = dup.tags;
    }
    return next;
  }, [activityTagMap, stagedDuplicates, stagedMovedActivities]);

  const discardStagedMovedActivities = (ids) => {
    if (!ids?.length) return;
    setStagedMovedActivities((current) => {
      let changed = false;
      const next = new Map(current);
      for (const id of ids) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : current;
    });
  };

  const discardStagedDuplicate = (draftId) => {
    setStagedDuplicates((current) => {
      if (!current.has(draftId)) return current;
      const next = new Map(current);
      next.delete(draftId);
      return next;
    });
  };

  const saveStagedDuplicate = async (draftId, overrideTimes = null, options = {}) => {
    const dup = stagedDuplicates.get(draftId);
    if (!dup || savingStagedDuplicateIds.has(draftId)) return false;
    if (dup.isStagedArchiveCopy && !onRestoreArchivedActivity) {
      showInteractionWarning("ไม่พบคำสั่งบันทึกสำเนากิจกรรม");
      return false;
    }
    if (!dup.isStagedArchive && !dup.isStagedArchiveCopy && !onDuplicateActivity) {
      showInteractionWarning("ไม่พบคำสั่งบันทึกสำเนากิจกรรม");
      return false;
    }
    setSavingStagedDuplicateIds((current) => new Set(current).add(draftId));
    try {
      if (dup.isStagedArchive) {
        const latestItem = activityArchive.find((entry) => entry.archiveId === dup.archiveId) || dup.archiveItem;
        const nextStart = overrideTimes?.start || activityDate(dup.start);
        const nextEnd = overrideTimes?.end || activityDate(dup.end);
        const saved = await restoreArchivedActivity({
          ...latestItem,
          start: nextStart.toISOString(),
          end: nextEnd.toISOString()
        }, {
          focusTimeline: false,
          skipReload: Boolean(options?.skipReload)
        });
        if (!saved) return false;
        discardStagedDuplicate(draftId);
        return saved;
      }
      if (dup.isStagedArchiveCopy) {
        const nextStart = overrideTimes?.start || activityDate(dup.start);
        const nextEnd = overrideTimes?.end || activityDate(dup.end);
        const saved = await onRestoreArchivedActivity({
          calendarId: null,
          title: dup.summary || dup.archiveItem?.title || "กิจกรรมใหม่",
          start: nextStart,
          end: nextEnd,
          categoryId: dup.categoryId || dup.archiveItem?.categoryId || null,
          tags: dup.tags || dup.archiveItem?.tags || [],
          skipReload: Boolean(options?.skipReload)
        });
        if (!saved) return false;
        discardStagedDuplicate(draftId);
        return saved;
      }
      const timeOverride = overrideTimes?.start && overrideTimes?.end
        ? {
          start: { dateTime: overrideTimes.start.toISOString() },
          end: { dateTime: overrideTimes.end.toISOString() }
        }
        : { start: dup.start, end: dup.end };
      const created = await onDuplicateActivity(dup.sourceActivity, timeOverride, {
        summaryOverride: dup.summary,
        referenceActivities: options?.referenceActivities,
        skipReload: Boolean(options?.skipReload)
      });
      discardStagedDuplicate(draftId);
      return created || true;
    } catch (error) {
      showInteractionWarning(error?.message || "บันทึกกิจกรรมไม่สำเร็จ");
      return false;
    } finally {
      setSavingStagedDuplicateIds((current) => {
        if (!current.has(draftId)) return current;
        const next = new Set(current);
        next.delete(draftId);
        return next;
      });
    }
  };

  const handleSaveWeekTimes = async (changes, options) => {
    const duplicateChanges = changes.filter((change) => isStagedDuplicateId(change.id));
    const regularChanges = changes.filter((change) => !isStagedDuplicateId(change.id));
    if (regularChanges.length > 0) {
      if (!onSaveTimes) return false;
      const savedRegular = await onSaveTimes(regularChanges, {
        ...options,
        skipReload: duplicateChanges.length > 0
      });
      if (savedRegular === false) return false;
      discardStagedMovedActivities(regularChanges.map((change) => change.id));
    }
    if (duplicateChanges.length > 0) {
      const regularById = new Map(regularChanges.map((change) => [change.id, change]));
      let runningActivities = activities.map((item) => {
        const moved = regularById.get(item.id);
        if (!moved) return item;
        return {
          ...item,
          start: { dateTime: moved.start.toISOString() },
          end: { dateTime: moved.end.toISOString() }
        };
      });
      for (let i = 0; i < duplicateChanges.length; i += 1) {
        const change = duplicateChanges[i];
        const dup = stagedDuplicates.get(change.id);
        const saved = await saveStagedDuplicate(
          change.id,
          { start: change.start, end: change.end },
          {
            referenceActivities: runningActivities,
            skipReload: i < duplicateChanges.length - 1
          }
        );
        if (!saved) return false;
        runningActivities = [
          ...runningActivities,
          saved && typeof saved === "object"
            ? saved
            : {
                id: change.id,
                summary: dup?.summary || "",
                start: { dateTime: change.start.toISOString() },
                end: { dateTime: change.end.toISOString() }
              }
        ];
      }
    }
    return true;
  };

  const timeChanges = useWeekSpineTimeChanges({
    activities: effectiveActivities,
    onSaveTimes: handleSaveWeekTimes,
    onError: showInteractionWarning,
    onDraftIdsRemoved: (removedIds) => {
      for (const id of removedIds) {
        if (isStagedDuplicateId(id)) discardStagedDuplicate(id);
      }
      discardStagedMovedActivities(removedIds);
    }
  });

  const stageDuplicateActivity = (sourceActivity, liveSegment = null) => {
    if (!sourceActivity && !liveSegment) return;
    const isAllDay = Boolean(sourceActivity?.start?.date && !sourceActivity?.start?.dateTime);
    if (isAllDay) {
      showInteractionWarning("ไม่รองรับการทำสำเนากิจกรรมทั้งวัน");
      return;
    }
    const sourceId = liveSegment?.calendarId || sourceActivity?.id || "";
    const existingStaged = isStagedDuplicateId(sourceId) ? stagedDuplicates.get(sourceId) : null;
    const isFromArchiveDraft = Boolean(
      existingStaged?.isStagedArchive ||
      existingStaged?.isStagedArchiveCopy ||
      sourceActivity?.isStagedArchive ||
      liveSegment?.isStagedArchive
    );
    const isUnsavedSource = Boolean(
      existingStaged ||
      isFromArchiveDraft ||
      sourceActivity?.isStagedDuplicate ||
      isStagedDuplicateId(sourceId)
    );
    const normalizedSourceId = sourceActivity?.id ? normalizeActivityId(sourceActivity.id) : "";
    if (!isUnsavedSource && normalizedSourceId && lockedActivities?.[normalizedSourceId]) {
      showInteractionWarning("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนทำสำเนา");
      return;
    }
    const pendingDraft = sourceId ? timeChanges.pendingTimeChanges.get(sourceId) : null;
    const start = (liveSegment?.start instanceof Date && !Number.isNaN(liveSegment.start.getTime()))
      ? new Date(liveSegment.start)
      : (pendingDraft?.start instanceof Date && !Number.isNaN(pendingDraft.start.getTime()))
        ? new Date(pendingDraft.start)
        : activityDate(existingStaged?.start || sourceActivity?.start);
    const end = (liveSegment?.end instanceof Date && !Number.isNaN(liveSegment.end.getTime()))
      ? new Date(liveSegment.end)
      : (pendingDraft?.end instanceof Date && !Number.isNaN(pendingDraft.end.getTime()))
        ? new Date(pendingDraft.end)
        : activityDate(existingStaged?.end || sourceActivity?.end);
    if (!start || !end || end <= start) return;
    const nextStart = { dateTime: start.toISOString() };
    const nextEnd = { dateTime: end.toISOString() };
    const baseSummary = existingStaged?.summary || sourceActivity?.summary || liveSegment?.title || "(ไม่มีชื่อ)";
    const rootSourceActivity = isFromArchiveDraft
      ? null
      : (existingStaged?.sourceActivity || sourceActivity?.sourceActivity || sourceActivity);
    const archiveItem = isFromArchiveDraft
      ? (existingStaged?.archiveItem || sourceActivity?.archiveItem || null)
      : null;
    const categoryId = existingStaged?.categoryId ?? sourceActivity?.categoryId ?? effectiveCategoryMap[normalizedSourceId] ?? null;
    const tags = existingStaged?.tags ?? sourceActivity?.tags ?? effectiveTagMap?.[normalizedSourceId] ?? [];
    const draftId = `duplicate-draft:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const stagedItem = {
      id: draftId,
      isStagedDuplicate: true,
      isStagedArchive: false,
      isStagedArchiveCopy: Boolean(isFromArchiveDraft && archiveItem),
      archiveItem,
      sourceActivity: rootSourceActivity,
      summary: nextActivityCopySummary(effectiveActivities, baseSummary),
      start: nextStart,
      end: nextEnd,
      categoryId,
      tags
    };
    setStagedDuplicates((current) => {
      const next = new Map(current);
      next.set(draftId, stagedItem);
      return next;
    });
    showInteractionWarning("คัดลอกกิจกรรมไว้ที่เวลาเริ่มเดียวกันแล้ว (รอบันทึก) — กรุณาเลื่อนเวลาเริ่มก่อนบันทึก");
    if (viewMode !== "day") {
      const dayMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const dayKey = dayMidnight.toISOString();
      setOpenPlannerDays((current) => {
        if (current.has(dayKey)) return current;
        const next = new Set(current);
        next.add(dayKey);
        return next;
      });
      timeChanges.forDay(dayKey).queueTimeChanges([{ id: draftId, start, end }]);
    }
  };

  const handleEditActivityOrStaged = (activity) => {
    if (!activity) return;
    const draftId = activity.id;
    if (activity.isStagedDuplicate || isStagedDuplicateId(draftId)) {
      const dup = stagedDuplicates.get(draftId) || activity;
      const pending = timeChanges.pendingTimeChanges.get(draftId);
      const sourceNormId = dup.sourceActivity?.id ? normalizeActivityId(dup.sourceActivity.id) : "";
      const start = activity.start?.dateTime
        ? activity.start
        : (pending?.start ? { dateTime: pending.start.toISOString() } : dup.start);
      const end = activity.end?.dateTime
        ? activity.end
        : (pending?.end ? { dateTime: pending.end.toISOString() } : dup.end);
      onEditActivity?.({
        id: draftId,
        isStagedDuplicate: true,
        summary: dup.summary || activity.summary || "",
        description: dup.sourceActivity?.description || dup.archiveItem?.description || activity.description || "",
        location: dup.sourceActivity?.location || dup.archiveItem?.location || activity.location || "",
        start,
        end,
        categoryId: dup.categoryId ?? activity.categoryId ?? null,
        tags: dup.tags ?? activity.tags ?? [],
        sheets: sourceNormId && Array.isArray(activitySheetMap?.[sourceNormId]) ? activitySheetMap[sourceNormId] : [],
        onModalSaved: () => {
          discardStagedDuplicate(draftId);
          timeChanges.removeDraftId(draftId);
        },
        onModalDeleted: () => {
          discardStagedDuplicate(draftId);
          timeChanges.removeDraftId(draftId);
        }
      });
      return;
    }
    onEditActivity?.(activity);
  };

  const handleDropArchiveOnWeekDay = (item, targetDay, previewSlot = null) => {
    if (!item || !targetDay) return;
    const durationMin = resolveArchiveDurationMinutes(item);
    const start = new Date(targetDay);
    if (previewSlot && Number.isFinite(previewSlot.startMinute)) {
      start.setHours(Math.floor(previewSlot.startMinute / 60), previewSlot.startMinute % 60, 0, 0);
    } else {
      const rawStart = item.start ? new Date(item.start) : null;
      const now = new Date();
      if (rawStart && !Number.isNaN(rawStart.getTime())) {
        start.setHours(rawStart.getHours(), rawStart.getMinutes(), 0, 0);
      } else {
        start.setHours(now.getHours(), now.getMinutes(), 0, 0);
      }
    }
    const end = new Date(start.getTime() + durationMin * 60000);
    const draftId = `duplicate-draft:archive-${item.archiveId}`;
    const existingEntries = overlapEntriesFromActivities(effectiveActivities.filter((entry) => entry.id !== draftId));
    const candidate = { id: draftId, start, end, isAllDay: false };
    const violation = detectScheduleConstraintViolation(existingEntries, [...existingEntries, candidate]);
    if (violation) {
      showInteractionWarning(formatScheduleConstraintError(violation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
    }
    const stagedItem = {
      id: draftId,
      isStagedDuplicate: true,
      isStagedArchive: true,
      archiveId: item.archiveId,
      archiveItem: item,
      summary: item.title || "กิจกรรมใหม่",
      start: { dateTime: start.toISOString() },
      end: { dateTime: end.toISOString() },
      categoryId: item.categoryId || null,
      tags: item.tags || []
    };
    setStagedDuplicates((current) => {
      const next = new Map(current);
      next.set(draftId, stagedItem);
      return next;
    });
    const dayMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const dayKey = dayMidnight.toISOString();
    timeChanges.forDay(dayKey).queueTimeChanges([{ id: draftId, start, end }]);
  };

  const stagedWeekArchiveIds = useMemo(() => {
    const ids = new Set();
    for (const dup of stagedDuplicates.values()) {
      if (dup.isStagedArchive && dup.archiveId) ids.add(dup.archiveId);
    }
    return ids;
  }, [stagedDuplicates]);

  const computeWeekArchiveInsertIndex = (clientX, clientY) => {
    const listEl = document.querySelector("#week-spine-archive-panel .activity-day-view-archive-list");
    if (!listEl || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return 0;
    const rect = listEl.getBoundingClientRect();
    const pad = 10;
    const gap = 8;
    const cardW = 216;
    const cardH = 192;
    const innerWidth = Math.max(cardW, rect.width - pad * 2);
    const cols = Math.max(1, Math.floor((innerWidth + gap) / (cardW + gap)));
    const relX = Math.max(0, clientX - rect.left - pad);
    const relY = Math.max(0, clientY - rect.top - pad + listEl.scrollTop);
    const col = Math.max(0, Math.min(cols - 1, Math.floor((relX + gap / 2) / (cardW + gap))));
    const row = Math.max(0, Math.floor((relY + gap / 2) / (cardH + gap)));
    return Math.max(0, row * cols + col);
  };

  const handleArchiveFromWeek = (item, options = {}) => {
    if (!item) return;
    const insertIndex = Number.isInteger(options?.insertIndex)
      ? options.insertIndex
      : computeWeekArchiveInsertIndex(options?.clientX, options?.clientY);
    const itemId = item.calendarId || item.id;
    if (item.source?.isStagedArchive || (itemId && stagedDuplicates.get(itemId)?.isStagedArchive)) {
      const staged = stagedDuplicates.get(itemId);
      const archiveId = item.source?.archiveId || staged?.archiveId;
      discardStagedDuplicate(itemId);
      timeChanges.removeDraftId(itemId);
      if (archiveId) reorderArchivedActivity(archiveId, insertIndex);
      return;
    }
    if (item.source?.isStagedDuplicate || isStagedDuplicateId(itemId)) {
      discardStagedDuplicate(itemId);
      timeChanges.removeDraftId(itemId);
      return;
    }
    archiveActivity(item, { insertIndex });
  };

  const timelineActivities = useMemo(() => effectiveActivities.map(activity => applyTimeDraft(activity, (timeChanges.dragPreview?.id === activity.id ? timeChanges.dragPreview : timeChanges.pendingTimeChanges.get(activity.id)))), [effectiveActivities, timeChanges.pendingTimeChanges, timeChanges.dragPreview]);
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
  const [today, setToday] = useState(() => new Date());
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
  useEffect(() => {
    const timer = window.setInterval(() => setToday(new Date()), 30_000);
    const pickCycleDate = (pickedDate) => {
    setSelectedDay(pickedDate);
    onSelectDay?.(pickedDate);
    onSelectOverviewDay?.(pickedDate);
    onSelectLonthDate?.(pickedDate);
    onSelectMonthDate?.(pickedDate);
  };

  return () => window.clearInterval(timer);
  }, []);

  const weekNumber = weekOfYear(weekStart);
  const isCurrentWeek = today >= visibleWeekStart && today <= visibleWeekEnd;
  const currentWeekTabKey = toWeekTabKey(today);
  const [openWeekTabKeys, setOpenWeekTabKeys] = useState(() => (
    activeWeekTabKey === currentWeekTabKey ? [currentWeekTabKey] : [currentWeekTabKey, activeWeekTabKey]
  ));
  useEffect(() => {
    setOpenWeekTabKeys((current) => (
      current.includes(activeWeekTabKey) ? current : [...current, activeWeekTabKey]
    ));
  }, [activeWeekTabKey]);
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
  const activeMonthDate = monthAnchorDate || anchorDate;
  const isCurrentMonth = activeMonthDate.getFullYear() === today.getFullYear()
    && activeMonthDate.getMonth() === today.getMonth();
  const isCurrentLonth = today >= cycle.start && today <= cycle.end;
  const overviewTotalCount = useMemo(() => {
    if (viewMode !== "month" && viewMode !== "four-weeks") return 0;
    const rangeStart = viewMode === "month" ? monthCycle.start : cycle.start;
    const rangeEnd = viewMode === "month" ? monthCycle.end : cycle.end;
    const ids = new Set();
    for (const item of fourWeekActivities) {
      if (!item || archivedCalendarIds.has(item.calendarId || item.id)) continue;
      const start = activityDate(item.start);
      const end = activityDate(item.end);
      if (start <= rangeEnd && end >= rangeStart) {
        ids.add(item.calendarId || item.id);
      }
    }
    return ids.size;
  }, [viewMode, fourWeekActivities, archivedCalendarIds, monthCycle.start, monthCycle.end, cycle.start, cycle.end]);
  const weekTotalCount = useMemo(() => {
    const ids = new Set();
    for (const item of visibleAllDayActivities) ids.add(item.calendarId);
    for (const seg of timelineSegments) ids.add(seg.calendarId);
    return ids.size;
  }, [visibleAllDayActivities, timelineSegments]);
  const weekLocale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const sameWeekMonth = visibleWeekStart.getMonth() === visibleWeekEnd.getMonth()
    && visibleWeekStart.getFullYear() === visibleWeekEnd.getFullYear();
  const weekRangeText = sameWeekMonth
    ? `${visibleWeekStart.getDate()}–${visibleWeekEnd.getDate()} ${visibleWeekEnd.toLocaleDateString(weekLocale, { month: "long", year: "numeric" })}`
    : `${visibleWeekStart.toLocaleDateString(weekLocale, { day: "numeric", month: "short" })} – ${visibleWeekEnd.toLocaleDateString(weekLocale, { day: "numeric", month: "short", year: "numeric" })}`;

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
        ) : viewMode === "day" ? <>
        <section ref={timelineRef} className={`week-spine-timeline-surface${timelineFullscreen ? " is-fullscreen" : ""}`} aria-label="ปฏิทินรายวัน" tabIndex={0}>
          <PlannerGuideBridges draft={timeChanges.dragPreview} />
          {interactionWarning && (
            <PopupLayerItem id="week-spine-interaction-warning" region="bottom-center" priority={65}>
              <div className="error-banner" role="alert">
                <span>{interactionWarning}</span>
                {onSwitchToReminderMode && isReminderModeSuggestedError(interactionWarning) && (
                  <button
                    type="button"
                    className="error-banner-action"
                    onClick={() => {
                      if (typeof document !== "undefined" && document.fullscreenElement) {
                        document.exitFullscreen?.().catch(() => {});
                      }
                      onSwitchToReminderMode();
                    }}
                  >
                    ไปที่ Reminder Mode
                  </button>
                )}
              </div>
            </PopupLayerItem>
          )}
          <ActivityDayView
            day={anchorDate}
            today={today}
            weekStart={weekStart}
            weekEnd={weekEnd}
            weekDays={weekDays}
            viewMode={viewMode}
            onSelectViewMode={onSelectViewMode}
            onPickCycleDate={pickCycleDate}
            onSelectAppMode={onSelectAppMode}
            lockedAppModes={lockedAppModes}
            onRequireSaveSharedActivity={onRequireSaveSharedActivity}
            cozyUnreadCount={cozyUnreadCount}
            headerUtilities={headerUtilities}
            reminderTimelineBridge={reminderTimelineBridge}
            language={language}
            timedSegments={timelineSegments}
            allDayActivities={visibleAllDayActivities}
            categories={categories}
            activityCategoryMap={effectiveCategoryMap}
            activityTagMap={effectiveTagMap}
            activitySheetMap={activitySheetMap}
            onSetActivitySheets={onSetActivitySheets}
            onSetActivityLocation={onSetActivityLocation}
            onQuickRenameActivity={onQuickRenameActivity}
            onDeleteActivity={onDeleteActivity}
            onDeleteSeries={onDeleteSeries}
            isSelectionMode={isSelectionMode}
            selectedActivityIds={selectedActivityIds}
            timelineFullscreen={timelineFullscreen}
            onToggleFullscreen={toggleTimelineFullscreen}
            onGoToday={onGoToday}
            onSelectDay={(nextDay) => {
              if (onSelectDayDate) onSelectDayDate(nextDay);
              selectDay(nextDay);
            }}
            onNavigateDay={(delta) => {
              if (onShiftDay) {
                onShiftDay(delta);
              } else {
                const next = new Date(anchorDate);
                next.setDate(next.getDate() + delta);
                selectDay(next);
              }
            }}
            onAddActivity={onAddActivity}
            onEditActivity={handleEditActivityOrStaged}
            onSaveTimes={onSaveTimes}
            onToggleActivitySelection={toggleActivitySelection}
            onOpenContextMenu={openContextMenu}
            onShowWarning={showInteractionWarning}
            savingStagedDuplicateIds={savingStagedDuplicateIds}
            onSaveStagedDuplicate={saveStagedDuplicate}
            onDiscardStagedDuplicate={discardStagedDuplicate}
            archive={{
              items: activityArchive,
              tagDrafts: archiveTagDrafts,
              setTagDrafts: setArchiveTagDrafts,
              titleToFocus: archiveTitleToFocus,
              setTitleToFocus: setArchiveTitleToFocus,
              onAddDraft: addArchiveDraft,
              onUpdateItem: updateArchivedActivity,
              onUpdateSchedule: updateArchivedSchedule,
              onUpdateCategory: updateArchiveCategory,
              onDeleteItem: deleteArchivedActivity,
              onReorderItem: reorderArchivedActivity,
              onRestoreItem: restoreArchivedActivity,
              onArchiveItem: handleArchiveFromWeek,
              onEditItem: (item) => {
                if (item.isDraft) {
                  onOpenArchiveDraft?.(item);
                  return;
                }
                onEditArchivedActivity?.(item.calendarId);
              }
            }}
            linkVault={linkVault}
            archivePanelState={archivePanelState}
            pendingQuickMove={pendingQuickMove}
            onClearPendingQuickMove={() => setPendingQuickMove(null)}
            theme={activityViewTheme}
            onToggleTheme={handleToggleActivityViewTheme}
          />
          {contextMenu && liveContextSegment && <ActivityPopup
            activity={liveContextSegment.source}
            start={liveContextSegment.start}
            end={liveContextSegment.end}
            position={contextMenu.position}
            locked={liveContextLocked}
            categories={categories}
            categoryId={effectiveCategoryMap[liveContextNormalizedId] || null}
            tags={effectiveTagMap?.[liveContextNormalizedId] || []}
            sheets={activitySheetMap?.[liveContextNormalizedId] || []}
            displayColor={liveContextSegment.color.border}
            onClose={() => setContextMenu(null)}
            onAssignCategory={isStagedDuplicateId(liveContextSegment.calendarId) || liveContextSegment.isStagedArchive ? null : (categoryId) => onAssignCategory?.(liveContextNormalizedId, categoryId)}
            onToggleLock={isStagedDuplicateId(liveContextSegment.calendarId) || liveContextSegment.isStagedArchive ? null : (locked) => onToggleLock?.(liveContextNormalizedId, locked)}
            onEditActivity={liveContextSegment.isStagedArchive ? null : () => { setContextMenu(null); handleEditActivityOrStaged(liveContextSegment.source); }}
            onEditSeries={isStagedDuplicateId(liveContextSegment.calendarId) || liveContextSegment.isStagedArchive ? null : () => onEditSeries?.(liveContextSegment.source)}
            onDelete={liveContextSegment.isStagedArchive ? null : () => {
              if (isStagedDuplicateId(liveContextSegment.calendarId)) {
                discardStagedDuplicate(liveContextSegment.calendarId);
                timeChanges.removeDraftId(liveContextSegment.calendarId);
                return;
              }
              return onDeleteActivity?.(liveContextSegment.calendarId);
            }}
            onDeleteSeries={isStagedDuplicateId(liveContextSegment.calendarId) || liveContextSegment.isStagedArchive ? null : () => onDeleteSeries?.(liveContextSegment.source.recurringEventId)}
            onSelectSeriesDrag={isStagedDuplicateId(liveContextSegment.calendarId) || liveContextSegment.isStagedArchive ? null : () => addActivitySelection(liveContextSegment.calendarId)}
            onDuplicate={() => stageDuplicateActivity(liveContextSegment.source, contextMenu?.segment || liveContextSegment)}
            onMoveToDay={isStagedDuplicateId(liveContextSegment.calendarId) || liveContextSegment.isStagedArchive ? null : (date, opts) => handlePopupMoveToDay(liveContextSegment, date, opts)}
            onFetchSeriesCount={() => onFetchSeriesCount?.(liveContextSegment.source.recurringEventId)}
            onArchive={isStagedDuplicateId(liveContextSegment.calendarId) || liveContextSegment.isStagedArchive ? null : () => archiveActivity(liveContextSegment)}
            onQuickRename={onQuickRenameActivity && !isStagedDuplicateId(liveContextSegment.calendarId) && !liveContextSegment.isStagedArchive
              ? (nextTitle, opts) => (
                  opts?.applyToAll && onQuickUpdateSeries && liveContextSegment.source?.recurringEventId
                    ? onQuickUpdateSeries(liveContextSegment.source.recurringEventId, { summary: nextTitle })
                    : onQuickRenameActivity(liveContextSegment.source, nextTitle)
                )
              : null}
            onQuickChangeTimes={onSaveTimes && !isStagedDuplicateId(liveContextSegment.calendarId) && !liveContextSegment.isStagedArchive && !liveContextSegment.source?.start?.date
              ? (nextStart, nextEnd, opts) => (
                  opts?.applyToAll && onQuickUpdateSeries && liveContextSegment.source?.recurringEventId
                    ? onQuickUpdateSeries(liveContextSegment.source.recurringEventId, { nextStart, nextEnd })
                    : onSaveTimes([{ id: liveContextSegment.calendarId, start: nextStart, end: nextEnd }])
                )
              : null}
            onQuickUpdateTags={onSetActivityTags && !isStagedDuplicateId(liveContextSegment.calendarId) && !liveContextSegment.isStagedArchive
              ? (nextTags) => onSetActivityTags(liveContextNormalizedId, nextTags)
              : null}
          />}
        </section>
        </> : <>
        <section ref={timelineRef} className={`week-spine-timeline-surface${timelineFullscreen ? " is-fullscreen" : ""}`} aria-label="ปฏิทิน 7 วัน" tabIndex={0}>
        <PlannerGuideBridges draft={timeChanges.dragPreview} />
        {interactionWarning && (
          <PopupLayerItem id="week-spine-interaction-warning" region="bottom-center" priority={65}>
            <div className="error-banner" role="alert">
              <span>{interactionWarning}</span>
              {onSwitchToReminderMode && isReminderModeSuggestedError(interactionWarning) && (
                <button
                  type="button"
                  className="error-banner-action"
                  onClick={() => {
                    if (typeof document !== "undefined" && document.fullscreenElement) {
                      document.exitFullscreen?.().catch(() => {});
                    }
                    onSwitchToReminderMode();
                  }}
                >
                  ไปที่ Reminder Mode
                </button>
              )}
            </div>
          </PopupLayerItem>
        )}
      <div
        className={`week-spine-grid-wrap week-spine-list-grid${isDarkActivityTheme ? " is-dark" : ""}`}
        data-week-view-theme={activityViewTheme}
      >
        <header className="week-spine-view-header">
          <div className="unified-header-left">
            <BrandWordmark className="app-logo" textOnly monochrome />
            <div className="week-spine-view-heading">
              <div className={`week-spine-view-date-badge${isCurrentWeek ? " is-today" : ""}`}>
                <span className="week-spine-view-badge-kicker">W</span>
                <span className="week-spine-view-date-num">{weekNumber}</span>
              </div>
              <div className="week-spine-view-date-meta">
                <div className="week-spine-view-date-title-row">
                  <h2>
                    <WeekNameField
                      className="week-spine-view-title-field"
                      weekStart={weekStart}
                      weekNames={customWeekNames}
                      editingWeekKey={editingWeekNameKey}
                      weekNameDraft={weekNameDraft}
                      onStartEditing={startEditingWeekName}
                      onDraftChange={setWeekNameDraft}
                      onCommit={commitWeekName}
                      onCancel={cancelWeekNameEdit}
                    />
                  </h2>
                  <button
                    type="button"
                    className={`week-spine-view-today-pill${isCurrentWeek ? " is-today" : ""}`}
                    onClick={() => {
                      onGoToday?.();
                      selectDay(new Date(today));
                    }}
                    aria-current={isCurrentWeek ? "date" : undefined}
                    title={isCurrentWeek ? "สัปดาห์ปัจจุบัน" : "กลับไปยังสัปดาห์ปัจจุบัน"}
                  >
                    สัปดาห์นี้
                  </button>
                  <span className="week-spine-view-count">{weekTotalCount} กิจกรรม</span>
                </div>
                <p>{weekRangeText}</p>
              </div>
            </div>
          </div>

          <div className="unified-header-center" />

          <ActivityHeaderRight
            onSelectAppMode={onSelectAppMode}
            lockedAppModes={lockedAppModes}
            onRequireSaveSharedActivity={onRequireSaveSharedActivity}
            cozyUnreadCount={cozyUnreadCount}
            onAddActivity={() => onAddActivity?.(visibleSelectedDay)}
            stepGroupLabel="เปลี่ยนสัปดาห์"
            prevLabel="สัปดาห์ก่อนหน้า"
            nextLabel="สัปดาห์ถัดไป"
            onPrev={() => navigateWeekBy(-1)}
            onNext={() => navigateWeekBy(1)}
            isDarkTheme={isDarkActivityTheme}
            onToggleTheme={handleToggleActivityViewTheme}
            timelineFullscreen={timelineFullscreen}
            onToggleFullscreen={toggleTimelineFullscreen}
            headerUtilities={headerUtilities}
          />
        </header>
        <div
          ref={weekBodyRef}
          className={`week-spine-body${showWeekAgendaPanel ? " has-agenda-open" : ""}${isArchiveOpen ? " has-archive-open" : ""}${isResizingWeekArchive || isResizingWeekAgenda ? " is-resizing-archive" : ""}`}
          style={(isArchiveOpen || showWeekAgendaPanel) ? {
            ...(showWeekAgendaPanel ? { "--week-agenda-width": `${weekAgendaWidth}px` } : {}),
            ...(isArchiveOpen ? { "--week-archive-width": `${archiveWidth}px` } : {})
          } : undefined}
        >
        {showWeekAgendaPanel && (
          <ActivityAgendaPanel
            className="week-spine-agenda"
            ariaLabel={isAgendaToday ? "รายการกิจกรรมของวันนี้" : "รายการกิจกรรมของวันที่เลือก"}
            heading={
              isAgendaToday
                ? "กำหนดการวันนี้"
                : agendaDay
                  ? `กำหนดการ ${agendaDay.toLocaleDateString(weekLocale, { weekday: "short", day: "numeric", month: "short" })}`
                  : "กำหนดการวันนี้"
            }
            entries={agendaDaySegments}
            isToday={isAgendaToday}
            nowMs={agendaNowMs}
            language={language}
            getIsLocked={(entry) => Boolean(lockedActivities?.[entry.calendarId] || lockedActivities?.[entry.id])}
            onSelectEntry={(_event, entry) => handleEditActivityOrStaged(entry.source || entry.raw || entry)}
            emptyText={isAgendaToday ? "ยังไม่มีกิจกรรมในวันนี้" : "ยังไม่มีกิจกรรมในวันที่เลือก"}
            calendarDate={anchorDate}
            today={today}
            todayKey={toDayTabKey(today)}
            openTabKeys={openWeekTabKeys}
            calendarAriaLabel="ปฏิทินเลือกสัปดาห์"
            widthStorageKey="times-activity-week-agenda-width"
            onWidthChange={setWeekAgendaWidth}
            onResizingChange={setIsResizingWeekAgenda}
            onClose={() => setShowWeekAgendaPanel(false)}
            onPickCycleDate={(pickedDate) => {
              const targetWeekKey = toWeekTabKey(pickedDate);
              handleAddWeekTab(targetWeekKey);
              onSelectDay?.(pickedDate);
            }}
            onPickStandardDateKey={(dateKey) => {
              const pickedDate = fromDayTabKey(dateKey);
              const targetWeekKey = toWeekTabKey(pickedDate);
              handleAddWeekTab(targetWeekKey);
              onSelectDay?.(pickedDate);
            }}
          />
        )}
        <div className="week-spine-main">
        <WeekViewTabs
          tabKeys={openWeekTabKeys}
          activeKey={activeWeekTabKey}
          currentWeekKey={currentWeekTabKey}
          todayKey={toDayTabKey(today)}
          language={language}
          onSelectTab={navigateToWeekTabKey}
          onCloseTab={handleCloseWeekTab}
          onAddTab={handleAddWeekTab}
          onReorderTabs={(src, dst, pos) => setOpenWeekTabKeys((cur) => reorderWeekTabKeys(cur, src, dst, pos))}
          onSortTabs={() => setOpenWeekTabKeys((cur) => [...cur].sort())}
          allPlannersOpen={areAllPlannersOpen}
          onToggleAllPlanners={handleToggleAllPlanners}
          horizontalTimeline={isHorizontalWeekView}
          onToggleHorizontalTimeline={() => setIsHorizontalWeekView((prev) => !prev)}
          showReminderChips={isReminderModeLocked ? false : showWeekReminderChips}
          reminderChipsDisabled={isReminderModeLocked}
          reminderChipsDisabledReason={isReminderModeLocked ? "ต้องเข้าสู่ระบบเพื่อใช้งาน Reminder Mode" : ""}
          onToggleReminderChips={() => setShowWeekReminderChips((prev) => !prev)}
          showAgendaPanel={showWeekAgendaPanel}
          onToggleAgendaPanel={() => setShowWeekAgendaPanel((prev) => !prev)}
          showArchivePanel={isArchiveOpen}
          archiveCount={activityArchive.length + linkVault.items.length}
          onToggleArchivePanel={() => setIsArchiveOpen((current) => !current)}
          viewMode={viewMode}
          onSelectViewMode={onSelectViewMode}
        />
        <div className="week-spine-days-wrap">
        {isHorizontalWeekView ? (
          <WeekHorizontalTimeline
            weekDays={weekDays}
            today={today}
            selectedDay={visibleSelectedDay}
            language={language}
            timelineSegments={timelineSegments}
            allDayActivities={visibleAllDayActivities}
            lockedActivities={lockedActivities}
            activityTagMap={effectiveTagMap}
            activitySheetMap={activitySheetMap}
            isDarkTheme={isDarkActivityTheme}
            showReminderChips={isReminderModeLocked ? false : showWeekReminderChips}
            reminderTimelineBridge={reminderTimelineBridge}
            pendingTimeChanges={timeChanges.pendingTimeChanges}
            isSavingPending={timeChanges.isSavingAny}
            weekArchiveDrag={weekArchiveDrag}
            isOutsideDay={isBeforeMinCalendarDate}
            onSelectDay={(day) => {
              setSelectedDay(day);
              onSelectDay?.(day);
            }}
            onAddActivity={onAddActivity}
            onEditActivity={handleEditActivityOrStaged}
            onContextMenu={openContextMenu}
            onSetActivitySheets={onSetActivitySheets}
            onSetActivityLocation={onSetActivityLocation}
            onQuickRenameActivity={onQuickRenameActivity}
            onQueueTimeChange={(targetDayKey, change) => {
              if (isStagedDuplicateId(change.id)) {
                setStagedDuplicates((current) => {
                  const existing = current.get(change.id);
                  if (!existing) return current;
                  const next = new Map(current);
                  next.set(change.id, {
                    ...existing,
                    start: { dateTime: change.start.toISOString() },
                    end: { dateTime: change.end.toISOString() }
                  });
                  return next;
                });
              }
              timeChanges.forDay(targetDayKey).queueTimeChanges([change], targetDayKey);
            }}
            onSaveAllPending={timeChanges.saveAllPendingChanges}
            onDiscardAllPending={timeChanges.discardAllPendingChanges}
            onDropArchiveOnDay={(item, day, preview) => {
              handleDropArchiveOnWeekDay(item, day, preview);
              setWeekArchiveDrag(null);
              setArchivePlannerPreview(null);
            }}
          />
        ) : (
        <div className="week-spine-days">
          {weekDays.map((day, index) => {
            const isOutsideVisibleYear = isBeforeMinCalendarDate(day);
            const daySegments = timelineSegments.filter((segment) => isSameDay(segment.day, day));
            const dayEnd = new Date(day);
            dayEnd.setDate(dayEnd.getDate() + 1);
            const dayAllDayActivities = visibleAllDayActivities.filter((activity) => activity.start < dayEnd && activity.end > day);
            const dayActivities = [...new Map([...dayAllDayActivities, ...daySegments].map(activity => [activity.calendarId, activity])).values()]
              .sort((a, b) => Math.max(+a.start, +day) - Math.max(+b.start, +day) || a.title.localeCompare(b.title) || a.calendarId.localeCompare(b.calendarId));
            const durationInDay = activity => Math.min(+activity.end, +dayEnd) - Math.max(+activity.start, +day);
            const featuredActivities = [...dayActivities].sort((a, b) => durationInDay(b) - durationInDay(a) || Math.max(+a.start, +day) - Math.max(+b.start, +day) || a.calendarId.localeCompare(b.calendarId))
              .slice(0, 6).sort((a, b) => Math.max(+a.start, +day) - Math.max(+b.start, +day) || a.calendarId.localeCompare(b.calendarId));
            const dayKey = day.toISOString();
            const isPlannerVisible = openPlannerDays.has(dayKey) || autoOpenedPlannerDayKey === dayKey;
            const hasHiddenDraft = !isPlannerVisible && timeChanges.forDay(dayKey).pendingTimeChanges.size > 0;
            const isExpanded = expandedDays.has(dayKey);
            const dayListId = `week-spine-activities-${index}`;
            const isSelected = isSameDay(day, visibleSelectedDay);
            const isToday = isSameDay(day, today);
            const nowIndicator = isToday ? getNowIndicatorMetrics(today, day) : null;
            return <div onDragOver={event => {
              if (isOutsideVisibleYear) return;
              if (weekArchiveDrag) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
                if (!openPlannerDays.has(dayKey)) {
                  if (autoOpenedPlannerDayKey !== dayKey) setAutoOpenedPlannerDayKey(dayKey);
                } else if (autoOpenedPlannerDayKey !== null) {
                  setAutoOpenedPlannerDayKey(null);
                }
                const nextPreview = computeArchivePlannerPreview(event, weekArchiveDrag, dayKey);
                setArchivePlannerPreview((current) => (
                  current &&
                  current.dayKey === nextPreview.dayKey &&
                  current.startMinute === nextPreview.startMinute &&
                  current.endMinute === nextPreview.endMinute
                    ? current
                    : nextPreview
                ));
                return;
              }
              if (summaryDrag) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }
            }} onDrop={event => {
              if (isOutsideVisibleYear) return;
              if (weekArchiveDrag) {
                event.preventDefault();
                const finalPreview = archivePlannerPreview?.dayKey === dayKey
                  ? archivePlannerPreview
                  : computeArchivePlannerPreview(event, weekArchiveDrag, dayKey);
                handleDropArchiveOnWeekDay(weekArchiveDrag, day, finalPreview);
                // Keep the dropped day's planner open permanently so the user can adjust the timeline immediately.
                setOpenPlannerDays((current) => {
                  if (current.has(dayKey)) return current;
                  const next = new Set(current);
                  next.add(dayKey);
                  return next;
                });
                setAutoOpenedPlannerDayKey(null);
                setArchivePlannerPreview(null);
                setWeekArchiveDrag(null);
                return;
              }
              if (!summaryDrag) return;
              event.preventDefault();
              const { activity, sourceDay } = summaryDrag;
              if (+sourceDay !== +day) {
                const start = activityDate(activity.source.start), end = activityDate(activity.source.end);
                const days = Math.round((Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) - Date.UTC(sourceDay.getFullYear(), sourceDay.getMonth(), sourceDay.getDate())) / 86400000);
                start.setDate(start.getDate() + days); end.setDate(end.getDate() + days);
                if (!activity.isAllDay) {
                  const existingEntries = overlapEntriesFromActivities(summaryActivities);
                  const candidateEntries = existingEntries.map((entry) => (
                    entry.id === activity.calendarId ? { ...entry, start, end } : entry
                  ));
                  const dropViolation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
                  if (dropViolation) {
                    showInteractionWarning(formatScheduleConstraintError(dropViolation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
                  }
                }
                if (isStagedDuplicateId(activity.calendarId)) {
                  setStagedDuplicates((current) => {
                    const existing = current.get(activity.calendarId);
                    if (!existing) return current;
                    const next = new Map(current);
                    next.set(activity.calendarId, {
                      ...existing,
                      start: { dateTime: start.toISOString() },
                      end: { dateTime: end.toISOString() }
                    });
                    return next;
                  });
                }
                clearSelection();
                setContextMenu(null);
                timeChanges.forDay(dayKey).queueTimeChanges([
                  { id: activity.calendarId, start, end, isAllDay: Boolean(activity.isAllDay) }
                ]);
                setOpenPlannerDays((current) => {
                  if (current.has(dayKey)) return current;
                  const next = new Set(current);
                  next.add(dayKey);
                  return next;
                });
                selectDay(day);
              }
              setSummaryDrag(null);
            }} className={`week-spine-day${((summaryDrag && +summaryDrag.sourceDay !== +day) || weekArchiveDrag) && !isOutsideVisibleYear ? " is-summary-drop-target" : ""}${day.getDay() === 0 || day.getDay() === 6 ? " is-weekend" : ""}${isOutsideVisibleYear ? " is-outside-year" : ""}${isSelected ? " is-selected" : ""}${isToday ? " is-today" : ""}`} key={day.toISOString()}>
              <div className="week-spine-day-heading-wrap">
              <button className={`week-spine-day-heading${hasHiddenDraft ? " has-unsaved-draft" : ""}`} type="button" disabled={isOutsideVisibleYear} onClick={() => selectDay(day)} aria-pressed={!isOutsideVisibleYear && isSelected} aria-current={isToday ? "date" : undefined} aria-label={isOutsideVisibleYear ? "อยู่นอกขอบเขตปีปฏิทิน" : undefined}>
                {!isOutsideVisibleYear && (
                  <>
                    {hasHiddenDraft && <span className="week-spine-unsaved-warning" role="img" aria-label="มีการปรับเวลาที่ยังไม่ได้บันทึก" title="มีการปรับเวลาที่ยังไม่ได้บันทึก">!</span>}
                    <span className="week-spine-day-label"><span className="week-spine-day-label-full">{day.toLocaleDateString(language === "th" ? "th-TH" : "en-US", { weekday: "long" }).replace(/^วัน/, "")}</span><span className="week-spine-day-label-short">{labels[day.getDay()]}</span></span>
                    <strong><span>{day.getDate()}</span><small className="week-spine-day-month">{day.toLocaleDateString(language === "th" ? "th-TH" : "en-US", { month: "short" })}</small></strong>
                    {nowIndicator && (
                      <span className="week-spine-now-badge" aria-label={`เวลาปัจจุบัน ${nowIndicator.label}`}>
                        <span className="week-spine-now-dot" aria-hidden="true" />
                        {nowIndicator.label}
                      </span>
                    )}
                  </>
                )}
              </button>
              {!isOutsideVisibleYear && !isPlannerVisible && dayActivities.length > 6 && <button type="button" className="week-spine-list-more" onClick={(event) => { event.stopPropagation(); toggleExpandedDay(dayKey); }} aria-expanded={isExpanded} aria-controls={dayListId} title={isExpanded ? "ย่อกลับเหลือ 6 กิจกรรม" : `ขยายดูทั้งหมด ${dayActivities.length} กิจกรรม`} aria-label={isExpanded ? "ย่อกลับเหลือ 6 กิจกรรม" : `แสดงอีก ${dayActivities.length - 6} กิจกรรม`}>{isExpanded ? "ย่อ" : `+${dayActivities.length - 6}`}</button>}
              {hasHiddenDraft && <button type="button" className="week-spine-draft-save" disabled={timeChanges.forDay(dayKey).isSavingTimeChanges} onClick={() => timeChanges.forDay(dayKey).savePendingTimeChanges()} aria-label={`บันทึกการปรับเวลา ${day.toLocaleDateString("th-TH", { day: "numeric", month: "long" })}`} title="บันทึกการปรับเวลา"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 3h13l3 3v15H4z"/><path d="M8 3v6h8V3M8 21v-8h8v8"/></svg></button>}
              </div>
              {!isPlannerVisible && <div
                id={dayListId}
                className="week-spine-track week-spine-activity-list"
                data-day-index={index}
                onClick={(event) => {
                  if (isOutsideVisibleYear || !onAddActivity) return;
                  if (event.target.closest("button, a, input, [role='button']")) return;
                  selectDay(day);
                  onAddActivity(day);
                }}
              >
                {!isOutsideVisibleYear && (isExpanded ? dayActivities : featuredActivities).map((activity, activityIndex) => {
                  const isNowActive = Boolean(
                    nowIndicator &&
                    !activity.isAllDay &&
                    activity.start instanceof Date &&
                    activity.end instanceof Date &&
                    activity.start.getTime() <= nowIndicator.nowMs &&
                    nowIndicator.nowMs < activity.end.getTime()
                  );
                  return <button
                  type="button"
                  draggable={!activity.isLocked && !activity.source.isOnboardingSample}
                  onDragStart={event => {
                    if (activity.isLocked || activity.source.isOnboardingSample) { event.preventDefault(); return; }
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", activity.title);
                    setSummaryDrag({ activity, sourceDay: day });
                  }}
                  onDragEnd={() => setSummaryDrag(null)}
                  key={activity.segmentId || `all-day:${activity.calendarId}`}
                  title={`${activity.title}${activity.continuesFromPreviousDay ? " (ต่อเนื่องจากวันก่อน)" : ""}${activity.continuesIntoNextDay ? " (ต่อเนื่องวันถัดไป)" : ""}`}
                  className={`week-spine-block${activity.isAllDay ? " week-spine-all-day-track-block" : ""}${activity.isLocked ? " is-locked" : ""}${selectedActivityIds.has(activity.calendarId) ? " is-series-selected" : ""}${isNowActive ? " is-now-active" : ""}`}
                  style={{ "--block-color": activity.color.border, color: activity.color.border, gridColumn: activityIndex % 6 + 1, gridRow: Math.floor(activityIndex / 6) + 1 }}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (isSelectionMode || event.ctrlKey || event.metaKey) { toggleActivitySelection(activity.calendarId); return; }
                    if (activity.isLocked) { showInteractionWarning("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข"); return; }
                    openSegmentEditor(activity);
                  }}
                >
                  <span className="week-spine-block-time">
                    {isNowActive && <span className="week-spine-block-now-dot" aria-hidden="true" />}
                    {activity.isAllDay ? "ทั้งวัน" : `${activity.continuesFromPreviousDay ? "↳ " : ""}${formatTime(activity.start, language)}–${formatTime(activity.end, language)}${activity.continuesIntoNextDay ? " ↳" : ""}`}
                  </span>
                  <span className="week-spine-block-title">{activity.isLocked ? "🔒 " : ""}{activity.title}</span>
                </button>;
                })}
                {!isOutsideVisibleYear && <button type="button" className="week-spine-planner-open" id={`week-spine-planner-${dayKey}`} title="วางแผนรายวัน" aria-label={`วางแผนรายวัน ${day.toLocaleDateString("th-TH", { day: "numeric", month: "long" })}`} aria-expanded={isPlannerVisible} aria-controls={`daily-drawer-${dayKey}`} onClick={() => togglePlanner(dayKey)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3" /><path d="M7 2v4m10-4v4M3 9h18M7 13h5m-5 4h10" /></svg></button>}
                {!isOutsideVisibleYear && dayActivities.length === 0 && <span className="week-spine-list-empty">ไม่มีกิจกรรม</span>}
                {!isOutsideVisibleYear && (isExpanded || dayActivities.length < 6) && <button type="button" className="week-spine-list-add" style={{ gridColumn: dayActivities.length % 6 + 1, gridRow: Math.floor(dayActivities.length / 6) + 1 }} onClick={() => onAddActivity?.(day)} aria-label={`เพิ่มกิจกรรม ${day.toLocaleDateString("th-TH", { day: "numeric", month: "long" })}` } title="เพิ่มกิจกรรม">+</button>}
                {!isOutsideVisibleYear && nowIndicator && (
                  <div
                    className="week-spine-now-progress"
                    aria-hidden="true"
                    title={`เวลาปัจจุบัน ${nowIndicator.label}`}
                  >
                    <span className="week-spine-now-progress-fill" style={{ width: `${nowIndicator.percent}%` }} />
                    <span className="week-spine-now-progress-dot" style={{ left: `${nowIndicator.percent}%` }} />
                  </div>
                )}
              </div>}
              {isPlannerVisible && (
                <ActivityDailyPlanner
                  id={`daily-drawer-${dayKey}`}
                  timeChanges={timeChanges.forDay(dayKey)}
                  onContextMenu={openContextMenu}
                  day={day}
                  now={today}
                  activities={summaryActivities}
                  categories={categories}
                  activityCategoryMap={effectiveCategoryMap}
                  lockedActivities={lockedActivities}
                  loading={activitiesLoading}
                  onClose={() => closePlanner(dayKey)}
                  onAddActivity={onAddActivity}
                  onEditActivity={handleEditActivityOrStaged}
                  onArchiveActivity={(item, pos) => {
                    setPlannerArchiveHover(null);
                    handleArchiveFromWeek(item, pos);
                  }}
                  onArchiveHover={setPlannerArchiveHover}
                  onShowWarning={showInteractionWarning}
                  archiveDropPreview={archivePlannerPreview?.dayKey === dayKey ? archivePlannerPreview : null}
                />
              )}
            </div>;
          })}
        </div>
        )}
        </div>
        </div>
        {isArchiveOpen && (
          <ActivityArchivePanel
            panelId="week-spine-archive-panel"
            panelClassName="week-spine-archive-panel"
            widthStorageKey="times-day-view-archive-width"
            bodyRef={weekBodyRef}
            archive={{
              items: activityArchive.filter((item) => !stagedWeekArchiveIds.has(item.archiveId)),
              tagDrafts: archiveTagDrafts,
              setTagDrafts: setArchiveTagDrafts,
              titleToFocus: archiveTitleToFocus,
              setTitleToFocus: setArchiveTitleToFocus,
              onAddDraft: addArchiveDraft,
              onUpdateItem: updateArchivedActivity,
              onUpdateSchedule: updateArchivedSchedule,
              onUpdateCategory: updateArchiveCategory,
              onDeleteItem: deleteArchivedActivity,
              onReorderItem: reorderArchivedActivity,
              onRestoreItem: restoreArchivedActivity,
              onArchiveItem: handleArchiveFromWeek,
              onEditItem: (item) => {
                if (item.isDraft) {
                  onOpenArchiveDraft?.(item);
                  return;
                }
                onEditArchivedActivity?.(item.calendarId);
              }
            }}
            linkVault={linkVault}
            categories={categories}
            language={language}
            summaryDrag={summaryDrag}
            plannerArchiveHover={plannerArchiveHover}
            onClearSummaryDrag={() => setSummaryDrag(null)}
            draggingArchiveId={weekArchiveDrag?.archiveId || null}
            ghostPlacement="below-pointer"
            ghostAccentFallback="#1c1b18"
            onCardDragStart={(_event, item) => setWeekArchiveDrag(item)}
            onCardDragEnd={() => {
              setWeekArchiveDrag(null);
              setAutoOpenedPlannerDayKey(null);
              setArchivePlannerPreview(null);
            }}
            onArchiveDragEnterPanel={() => {
              setAutoOpenedPlannerDayKey(null);
              setArchivePlannerPreview(null);
            }}
            expandOnReceive
            activeTab={archiveActiveTab}
            onActiveTabChange={setArchiveActiveTab}
            sortMode={archiveSortMode}
            onSortModeChange={setArchiveSortMode}
            onWidthChange={setArchiveWidth}
            onResizingChange={setIsResizingWeekArchive}
            onClose={() => setIsArchiveOpen(false)}
          />
        )}
        </div>
      </div>
      {contextMenu && liveContextSegment && <ActivityPopup
        activity={liveContextSegment.source}
        start={liveContextSegment.start}
        end={liveContextSegment.end}
        position={contextMenu.position}
        locked={liveContextLocked}
        categories={categories}
        categoryId={effectiveCategoryMap[liveContextNormalizedId] || null}
        tags={effectiveTagMap?.[liveContextNormalizedId] || []}
        sheets={activitySheetMap?.[liveContextNormalizedId] || []}
        displayColor={liveContextSegment.color.border}
        onClose={() => setContextMenu(null)}
        onAssignCategory={isStagedDuplicateId(liveContextSegment.calendarId) ? null : (categoryId) => onAssignCategory?.(liveContextNormalizedId, categoryId)}
        onToggleLock={isStagedDuplicateId(liveContextSegment.calendarId) ? null : (locked) => onToggleLock?.(liveContextNormalizedId, locked)}
        onEditActivity={() => { setContextMenu(null); handleEditActivityOrStaged(liveContextSegment.source); }}
        onEditSeries={isStagedDuplicateId(liveContextSegment.calendarId) ? null : () => onEditSeries?.(liveContextSegment.source)}
        // IMPORTANT: Google Calendar needs the raw occurrence id here.
        // normalizeActivityId() removes the recurrence suffix and turns this
        // into the master series id, which would delete every occurrence.
        onDelete={() => {
          if (isStagedDuplicateId(liveContextSegment.calendarId)) {
            discardStagedDuplicate(liveContextSegment.calendarId);
            timeChanges.removeDraftId(liveContextSegment.calendarId);
            return;
          }
          return onDeleteActivity?.(liveContextSegment.calendarId);
        }}
        onDeleteSeries={isStagedDuplicateId(liveContextSegment.calendarId) ? null : () => onDeleteSeries?.(liveContextSegment.source.recurringEventId)}
        onSelectSeriesDrag={isStagedDuplicateId(liveContextSegment.calendarId) ? null : () => addActivitySelection(liveContextSegment.calendarId)}
        onDuplicate={() => stageDuplicateActivity(liveContextSegment.source, contextMenu?.segment || liveContextSegment)}
        onMoveToDay={isStagedDuplicateId(liveContextSegment.calendarId) ? null : (date, opts) => handlePopupMoveToDay(liveContextSegment, date, opts)}
        onFetchSeriesCount={() => onFetchSeriesCount?.(liveContextSegment.source.recurringEventId)}
        onArchive={isStagedDuplicateId(liveContextSegment.calendarId) ? null : () => archiveActivity(liveContextSegment)}
        onQuickRename={onQuickRenameActivity && !isStagedDuplicateId(liveContextSegment.calendarId)
          ? (nextTitle, opts) => (
              opts?.applyToAll && onQuickUpdateSeries && liveContextSegment.source?.recurringEventId
                ? onQuickUpdateSeries(liveContextSegment.source.recurringEventId, { summary: nextTitle })
                : onQuickRenameActivity(liveContextSegment.source, nextTitle)
            )
          : null}
        onQuickChangeTimes={onSaveTimes && !isStagedDuplicateId(liveContextSegment.calendarId) && !liveContextSegment.source?.start?.date
          ? (nextStart, nextEnd, opts) => (
              opts?.applyToAll && onQuickUpdateSeries && liveContextSegment.source?.recurringEventId
                ? onQuickUpdateSeries(liveContextSegment.source.recurringEventId, { nextStart, nextEnd })
                : onSaveTimes([{ id: liveContextSegment.calendarId, start: nextStart, end: nextEnd }])
            )
          : null}
        onQuickUpdateTags={onSetActivityTags && !isStagedDuplicateId(liveContextSegment.calendarId)
          ? (nextTags) => onSetActivityTags(liveContextNormalizedId, nextTags)
          : null}
      />}
        </section>
      </>}
      </section>
    </div>
  );
}
