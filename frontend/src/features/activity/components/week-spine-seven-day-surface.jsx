import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function PlannerGuideBridges({ draft }) {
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
    return () => { window.removeEventListener("scroll", measure, true); window.removeEventListener("resize", measure); };
  }, [draft]);
  return createPortal(lines.map(line => <span key={line.key} className="planner-guide-bridge" style={{ left: line.left, top: line.top, height: line.height }} aria-hidden="true" />), document.body);
}
import { activityDate, formatTime, isBeforeMinCalendarDate, isSameDay } from "../../../shared/lib/date-utils.js";
import ActivityPopup from "./activity-popup.jsx";
import { isStagedDuplicateId } from "../hooks/use-week-spine-time-changes.js";
import { getNowIndicatorMetrics } from "../lib/daily-planner-layout.js";
import ActivityDailyPlanner from "./activity-daily-planner.jsx";
import { PopupLayerItem } from "../../../shared/ui/popup-layer.jsx";
import ActivityAgendaPanel from "./activity-agenda-panel.jsx";
import WeekViewTabs, { reorderWeekTabKeys, toWeekTabKey } from "./week-view-tabs.jsx";
import VerticalWeeklyTimeline from "./vertical-weekly-timeline.jsx";
import { fromDayTabKey, toDayTabKey } from "./day-view-tabs.jsx";
import ActivityArchivePanel from "./activity-archive-panel.jsx";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError,
  isReminderModeSuggestedError
} from "../../../domains/schedule/timeline-layout.js";
import { overlapEntriesFromActivities } from "../lib/activity-mutation-logic.js";

export function WeekSpineContextPopup({
  allowStagedArchiveActions = false,
  contextMenu,
  setContextMenu,
  liveContextSegment,
  liveContextLocked,
  liveContextNormalizedId,
  categories,
  effectiveCategoryMap,
  effectiveTagMap,
  activitySheetMap,
  onAssignCategory,
  onToggleLock,
  handleEditActivityOrStaged,
  onEditSeries,
  discardStagedDuplicate,
  timeChanges,
  onDeleteActivity,
  onDeleteSeries,
  addActivitySelection,
  stageDuplicateActivity,
  handlePopupMoveToDay,
  onFetchSeriesCount,
  archiveActivity,
  onQuickRenameActivity,
  onQuickUpdateSeries,
  onSaveTimes,
  onSetActivityTags
}) {
  if (!contextMenu || !liveContextSegment) return null;
  const isArchiveRestricted = !allowStagedArchiveActions && Boolean(liveContextSegment.isStagedArchive);
  const isDupOrRestricted = isStagedDuplicateId(liveContextSegment.calendarId) || isArchiveRestricted;

  return (
    <ActivityPopup
      activity={liveContextSegment.source}
      start={liveContextSegment.start}
      end={liveContextSegment.end}
      position={contextMenu.position}
      locked={liveContextLocked}
      categories={categories}
      categoryId={effectiveCategoryMap[liveContextNormalizedId] || null}
      tags={effectiveTagMap?.[liveContextNormalizedId] || []}
      sheets={activitySheetMap?.[liveContextSegment.calendarId] ?? activitySheetMap?.[liveContextNormalizedId] ?? []}
      displayColor={liveContextSegment.color.border}
      onClose={() => setContextMenu(null)}
      onAssignCategory={isDupOrRestricted ? null : (categoryId) => onAssignCategory?.(liveContextNormalizedId, categoryId)}
      onToggleLock={isDupOrRestricted ? null : (locked) => onToggleLock?.(liveContextNormalizedId, locked)}
      onEditActivity={isArchiveRestricted ? null : () => { setContextMenu(null); handleEditActivityOrStaged(liveContextSegment.source); }}
      onEditSeries={isDupOrRestricted ? null : () => onEditSeries?.(liveContextSegment.source)}
      onDelete={isArchiveRestricted ? null : () => {
        if (isStagedDuplicateId(liveContextSegment.calendarId)) {
          discardStagedDuplicate(liveContextSegment.calendarId);
          timeChanges.removeDraftId(liveContextSegment.calendarId);
          return;
        }
        return onDeleteActivity?.(liveContextSegment.calendarId);
      }}
      onDeleteSeries={isDupOrRestricted ? null : () => onDeleteSeries?.(liveContextSegment.source.recurringEventId)}
      onSelectSeriesDrag={isDupOrRestricted ? null : () => addActivitySelection(liveContextSegment.calendarId)}
      onDuplicate={() => stageDuplicateActivity(liveContextSegment.source, contextMenu?.segment || liveContextSegment)}
      onMoveToDay={isDupOrRestricted ? null : (date, opts) => handlePopupMoveToDay(liveContextSegment, date, opts)}
      onFetchSeriesCount={() => onFetchSeriesCount?.(liveContextSegment.source.recurringEventId)}
      onArchive={isDupOrRestricted ? null : () => archiveActivity(liveContextSegment)}
      onQuickRename={onQuickRenameActivity && !isDupOrRestricted
        ? (nextTitle, opts) => (
            opts?.applyToAll && onQuickUpdateSeries && liveContextSegment.source?.recurringEventId
              ? onQuickUpdateSeries(liveContextSegment.source.recurringEventId, { summary: nextTitle })
              : onQuickRenameActivity(liveContextSegment.source, nextTitle)
          )
        : null}
      onQuickChangeTimes={onSaveTimes && !isDupOrRestricted && !liveContextSegment.source?.start?.date
        ? (nextStart, nextEnd, opts) => (
            opts?.applyToAll && onQuickUpdateSeries && liveContextSegment.source?.recurringEventId
              ? onQuickUpdateSeries(liveContextSegment.source.recurringEventId, { nextStart, nextEnd })
              : onSaveTimes([{ id: liveContextSegment.calendarId, start: nextStart, end: nextEnd }])
          )
        : null}
      onQuickUpdateTags={onSetActivityTags && !isDupOrRestricted
        ? (nextTags) => onSetActivityTags(liveContextNormalizedId, nextTags)
        : null}
    />
  );
}

export default function WeekSpineSevenDaySurface({
  timelineRef,
  timelineFullscreen,
  PlannerGuideBridges,
  timeChanges,
  interactionWarning,
  onSwitchToReminderMode,
  isDarkActivityTheme,
  activityViewTheme,
  weekBodyRef,
  showWeekAgendaPanel,
  setShowWeekAgendaPanel,
  isArchiveOpen,
  setIsArchiveOpen,
  isResizingWeekArchive,
  setIsResizingWeekArchive,
  isResizingWeekAgenda,
  setIsResizingWeekAgenda,
  weekAgendaWidth,
  setWeekAgendaWidth,
  archiveWidth,
  setArchiveWidth,
  isAgendaToday,
  headerUtilities,
  onSelectAppMode,
  lockedAppModes,
  cozyUnreadCount,
  agendaDaySegments,
  agendaNowMs,
  language,
  lockedActivities,
  handleEditActivityOrStaged,
  anchorDate,
  today,
  openWeekTabKeys,
  setOpenWeekTabKeys,
  handleAddWeekTab,
  onSelectDay,
  activeWeekTabKey,
  currentWeekTabKey,
  navigateToWeekTabKey,
  handleCloseWeekTab,
  customWeekNames,
  editingWeekNameKey,
  weekNameDraft,
  startEditingWeekName,
  setWeekNameDraft,
  commitWeekName,
  cancelWeekNameEdit,
  areAllPlannersOpen,
  handleToggleAllPlanners,
  handleSelectAllPlanners,
  isVerticalWeeklyTimeline,
  setIsVerticalWeeklyTimeline,
  isReminderModeLocked,
  showWeekReminderChips,
  setShowWeekReminderChips,
  activityArchive,
  linkVault,
  tagSearchOpen,
  onToggleTagSearch,
  viewMode,
  onSelectViewMode,
  tagSearchBar,
  weekDays,
  visibleSelectedDay,
  sharedPreviewFocus = null,
  setSelectedDay,
  timelineSegments,
  visibleAllDayActivities,
  effectiveTagMap,
  activitySheetMap,
  reminderTimelineBridge,
  weekArchiveDrag,
  setWeekArchiveDrag,
  onAddActivity,
  openContextMenu,
  onSetActivitySheets,
  onSetActivityLocation,
  onQuickRenameActivity,
  setStagedDuplicates,
  handleDropArchiveOnWeekDay,
  setArchivePlannerPreview,
  openPlannerDays,
  setOpenPlannerDays,
  autoOpenedPlannerDayKey,
  setAutoOpenedPlannerDayKey,
  expandedDays,
  toggleExpandedDay,
  selectDay,
  computeArchivePlannerPreview,
  archivePlannerPreview,
  summaryDrag,
  setSummaryDrag,
  summaryActivities,
  showInteractionWarning,
  clearSelection,
  setContextMenu,
  labels,
  isSelectionMode,
  toggleActivitySelection,
  selectedActivityIds,
  openSegmentEditor,
  togglePlanner,
  categories,
  effectiveCategoryMap,
  activitiesLoading,
  closePlanner,
  setPlannerArchiveHover,
  plannerArchiveHover,
  handleArchiveFromWeek,
  stagedWeekArchiveIds,
  archiveTagDrafts,
  setArchiveTagDrafts,
  archiveTitleToFocus,
  setArchiveTitleToFocus,
  addArchiveDraft,
  updateArchivedActivity,
  updateArchivedSchedule,
  updateArchiveCategory,
  deleteArchivedActivity,
  reorderArchivedActivity,
  restoreArchivedActivity,
  onOpenArchiveDraft,
  onEditArchivedActivity,
  archiveActiveTab,
  setArchiveActiveTab,
  archiveSortMode,
  setArchiveSortMode,
  contextMenu,
  liveContextSegment,
  liveContextLocked,
  liveContextNormalizedId,
  onAssignCategory,
  onToggleLock,
  onEditSeries,
  discardStagedDuplicate,
  onDeleteActivity,
  onDeleteSeries,
  addActivitySelection,
  stageDuplicateActivity,
  handlePopupMoveToDay,
  onFetchSeriesCount,
  archiveActivity,
  onQuickUpdateSeries,
  onSaveTimes,
  onSetActivityTags
}) {
  const [lockedBlockShimmer, setLockedBlockShimmer] = useState(null);
  const autoOpenedWeekKeyRef = useRef(null);

  useEffect(() => {
    if (!weekArchiveDrag) {
      autoOpenedWeekKeyRef.current = null;
      return;
    }
    if (!weekArchiveDrag.start) return;
    const targetStartDate = new Date(weekArchiveDrag.start);
    if (Number.isNaN(targetStartDate.getTime())) return;
    const matchedDay = weekDays.find((d) => isSameDay(d, targetStartDate));
    if (matchedDay) {
      setSelectedDay?.(matchedDay);
    }
  }, [weekArchiveDrag, weekDays, setSelectedDay]);

  const handleArchiveDragOverWeekTimeline = () => {
    if (!weekArchiveDrag?.start) return;
    const targetStartDate = new Date(weekArchiveDrag.start);
    if (Number.isNaN(targetStartDate.getTime())) return;
    const targetWeekKey = toWeekTabKey(targetStartDate);
    if (autoOpenedWeekKeyRef.current === targetWeekKey) return;
    autoOpenedWeekKeyRef.current = targetWeekKey;
    if (targetWeekKey !== activeWeekTabKey) {
      handleAddWeekTab?.(targetWeekKey);
    }
    setSelectedDay?.(targetStartDate);
  };
  return (
    <>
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
            topUtilities={headerUtilities}
            heading="กำหนดการวันนี้"
            entries={agendaDaySegments}
            isToday={isAgendaToday}
            nowMs={agendaNowMs}
            language={language}
            getIsLocked={(entry) => Boolean(lockedActivities?.[entry.calendarId] || lockedActivities?.[entry.id])}
            onSelectEntry={(_event, entry) => handleEditActivityOrStaged(entry.source || entry.raw || entry)}
            emptyText={isAgendaToday ? "ยังไม่มีกิจกรรมในวันนี้" : "ยังไม่มีกิจกรรมในวันที่เลือก"}
            calendarDate={visibleSelectedDay || anchorDate}
            highlightedWeekDays={weekDays}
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
              setSelectedDay(pickedDate);
              onSelectDay?.(pickedDate);
            }}
            onPickStandardDateKey={(dateKey) => {
              const pickedDate = fromDayTabKey(dateKey);
              const targetWeekKey = toWeekTabKey(pickedDate);
              handleAddWeekTab(targetWeekKey);
              setSelectedDay(pickedDate);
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
          weekNames={customWeekNames}
          editingWeekKey={editingWeekNameKey}
          weekNameDraft={weekNameDraft}
          onStartEditingWeekName={startEditingWeekName}
          onWeekNameDraftChange={setWeekNameDraft}
          onCommitWeekName={commitWeekName}
          onCancelWeekNameEdit={cancelWeekNameEdit}
          allPlannersOpen={areAllPlannersOpen}
          onToggleAllPlanners={handleToggleAllPlanners}
          onSelectAllPlanners={handleSelectAllPlanners}
          verticalWeeklyTimeline={isVerticalWeeklyTimeline}
          onToggleVerticalWeeklyTimeline={() => setIsVerticalWeeklyTimeline((prev) => !prev)}
          onSelectWeeklyOrientation={setIsVerticalWeeklyTimeline}
          showReminderChips={isReminderModeLocked ? false : showWeekReminderChips}
          reminderChipsDisabled={isReminderModeLocked}
          reminderChipsDisabledReason={isReminderModeLocked ? "ต้องเข้าสู่ระบบเพื่อใช้งาน Reminder Mode" : ""}
          onToggleReminderChips={() => setShowWeekReminderChips((prev) => !prev)}
          showAgendaPanel={showWeekAgendaPanel}
          onToggleAgendaPanel={() => setShowWeekAgendaPanel((prev) => !prev)}
          showArchivePanel={isArchiveOpen}
          archiveCount={activityArchive.length + linkVault.items.length}
          onToggleArchivePanel={() => setIsArchiveOpen((current) => !current)}
          tagSearchOpen={tagSearchOpen}
          onToggleTagSearch={onToggleTagSearch}
          viewMode={viewMode}
          onSelectViewMode={onSelectViewMode}
          onSelectAppMode={onSelectAppMode}
          lockedAppModes={lockedAppModes}
          cozyUnreadCount={cozyUnreadCount}
        />
        <div
          className="week-spine-days-wrap"
          onDragEnter={handleArchiveDragOverWeekTimeline}
          onDragOver={handleArchiveDragOverWeekTimeline}
        >
        {tagSearchBar && (
          <div className="activity-timeline-search-float">
            {tagSearchBar}
          </div>
        )}
        {isVerticalWeeklyTimeline ? (
          <VerticalWeeklyTimeline
            weekDays={weekDays}
            today={today}
            selectedDay={visibleSelectedDay}
            focusTarget={sharedPreviewFocus}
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
            onArchiveActivity={(item, pos) => {
              setPlannerArchiveHover(null);
              handleArchiveFromWeek(item, pos);
            }}
            onArchiveHover={setPlannerArchiveHover}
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
                      <span className="week-spine-now-badge" data-now-indicator="true" title="คลิกขวาเพื่อเปลี่ยนสีเส้นเวลาปัจจุบัน" aria-label={`เวลาปัจจุบัน ${nowIndicator.label}`}>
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
                  onPointerDown={(event) => {
                    if (activity.isLocked && (event.button === 0 || event.pointerType !== "mouse")) {
                      const blockKey = activity.segmentId || `all-day:${activity.calendarId}`;
                      setLockedBlockShimmer((current) => ({ id: blockKey, key: (current?.key || 0) + 1 }));
                    }
                  }}
                  onClick={(event) => {
                    event.stopPropagation();
                    if (isSelectionMode || event.ctrlKey || event.metaKey) { toggleActivitySelection(activity.calendarId); return; }
                    if (activity.isLocked) { showInteractionWarning("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข"); return; }
                    openSegmentEditor(activity);
                  }}
                >
                  {activity.isLocked && lockedBlockShimmer?.id === (activity.segmentId || `all-day:${activity.calendarId}`) && (
                    <span
                      key={lockedBlockShimmer.key}
                      className="activity-day-view-lock-shimmer"
                      onAnimationEnd={() => setLockedBlockShimmer(null)}
                      aria-hidden="true"
                    />
                  )}
                  <span className="week-spine-block-time">
                    {isNowActive && <span className="week-spine-block-now-dot" aria-hidden="true" />}
                    {activity.isAllDay ? "ทั้งวัน" : `${activity.continuesFromPreviousDay ? "↳ " : ""}${formatTime(activity.start, language)}–${formatTime(activity.end, language)}${activity.continuesIntoNextDay ? " ↳" : ""}`}
                  </span>
                  <span className="week-spine-block-title">{activity.isLocked ? "🔒 " : ""}{activity.title}</span>
                </button>;
                })}
                {!isOutsideVisibleYear && <button type="button" className="week-spine-planner-open" id={`week-spine-planner-${dayKey}`} title="วางแผนรายวัน" aria-label={`วางแผนรายวัน ${day.toLocaleDateString("th-TH", { day: "numeric", month: "long" })}`} aria-expanded={isPlannerVisible} aria-controls={`daily-drawer-${dayKey}`} onClick={() => togglePlanner(dayKey)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{isPlannerVisible && <path d="M5 4h14a2 2 0 0 1 2 2v4H3V6a2 2 0 0 1 2-2Z" fill="currentColor" stroke="none" />}<rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 4v16" /></svg></button>}
                {!isOutsideVisibleYear && dayActivities.length === 0 && <span className="week-spine-list-empty">ไม่มีกิจกรรม</span>}
                {!isOutsideVisibleYear && (isExpanded || dayActivities.length < 6) && <button type="button" className="week-spine-list-add" style={{ gridColumn: dayActivities.length % 6 + 1, gridRow: Math.floor(dayActivities.length / 6) + 1 }} onClick={() => onAddActivity?.(day)} aria-label={`เพิ่มกิจกรรม ${day.toLocaleDateString("th-TH", { day: "numeric", month: "long" })}` } title="เพิ่มกิจกรรม">+</button>}
                {!isOutsideVisibleYear && nowIndicator && (
                  <div
                    className="week-spine-now-progress"
                    data-now-indicator="true"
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
            <WeekSpineContextPopup
        allowStagedArchiveActions
        contextMenu={contextMenu}
        setContextMenu={setContextMenu}
        liveContextSegment={liveContextSegment}
        liveContextLocked={liveContextLocked}
        liveContextNormalizedId={liveContextNormalizedId}
        categories={categories}
        effectiveCategoryMap={effectiveCategoryMap}
        effectiveTagMap={effectiveTagMap}
        activitySheetMap={activitySheetMap}
        onAssignCategory={onAssignCategory}
        onToggleLock={onToggleLock}
        handleEditActivityOrStaged={handleEditActivityOrStaged}
        onEditSeries={onEditSeries}
        discardStagedDuplicate={discardStagedDuplicate}
        timeChanges={timeChanges}
        onDeleteActivity={onDeleteActivity}
        onDeleteSeries={onDeleteSeries}
        addActivitySelection={addActivitySelection}
        stageDuplicateActivity={stageDuplicateActivity}
        handlePopupMoveToDay={handlePopupMoveToDay}
        onFetchSeriesCount={onFetchSeriesCount}
        archiveActivity={archiveActivity}
        onQuickRenameActivity={onQuickRenameActivity}
        onQuickUpdateSeries={onQuickUpdateSeries}
        onSaveTimes={onSaveTimes}
        onSetActivityTags={onSetActivityTags}
      />
        </section>
    </>
  );
}
