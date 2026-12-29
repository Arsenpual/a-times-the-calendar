import React from "react";
import { PopupLayerItem } from "../../../shared/ui/popup-layer.jsx";
import { isReminderModeSuggestedError } from "../../../domains/schedule/timeline-layout.js";
import ActivityDayView from "./activity-day-view.jsx";
import { WeekSpineContextPopup } from "./week-spine-seven-day-surface.jsx";

export default function WeekSpineDayViewSurface({
  timelineRef,
  timelineFullscreen,
  PlannerGuideBridges,
  timeChanges,
  interactionWarning,
  onSwitchToReminderMode,
  anchorDate,
  today,
  weekStart,
  weekEnd,
  weekDays,
  viewMode,
  onSelectViewMode,
  verticalWeeklyTimeline = true,
  onSelectWeeklyOrientation = null,
  allPlannersOpen = false,
  onSelectAllPlanners = null,
  pickCycleDate,
  onSelectAppMode,
  lockedAppModes,
  onRequireSaveSharedActivity,
  cozyUnreadCount,
  headerUtilities,
  tagSearchOpen,
  onToggleTagSearch,
  tagSearchBar,
  reminderTimelineBridge,
  language,
  timelineSegments,
  visibleAllDayActivities,
  categories,
  effectiveCategoryMap,
  effectiveTagMap,
  activitySheetMap,
  onSetActivitySheets,
  onSetActivityLocation,
  onQuickRenameActivity,
  onDeleteActivity,
  onDeleteSeries,
  isSelectionMode,
  selectedActivityIds,
  toggleTimelineFullscreen,
  onGoToday,
  onSelectDayDate,
  selectDay,
  onShiftDay,
  onAddActivity,
  handleEditActivityOrStaged,
  onSaveTimes,
  toggleActivitySelection,
  openContextMenu,
  showInteractionWarning,
  savingStagedDuplicateIds,
  saveStagedDuplicate,
  discardStagedDuplicate,
  activityArchive,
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
  handleArchiveFromWeek,
  onOpenArchiveDraft,
  onEditArchivedActivity,
  linkVault,
  archivePanelState,
  pendingQuickMove,
  setPendingQuickMove,
  activityViewTheme,
  handleToggleActivityViewTheme,
  contextMenu,
  setContextMenu,
  liveContextSegment,
  liveContextLocked,
  liveContextNormalizedId,
  onAssignCategory,
  onToggleLock,
  onEditSeries,
  addActivitySelection,
  stageDuplicateActivity,
  handlePopupMoveToDay,
  onFetchSeriesCount,
  archiveActivity,
  onQuickUpdateSeries,
  onSetActivityTags
}) {
  return (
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
            verticalWeeklyTimeline={verticalWeeklyTimeline}
            onSelectWeeklyOrientation={onSelectWeeklyOrientation}
            allPlannersOpen={allPlannersOpen}
            onSelectAllPlanners={onSelectAllPlanners}
            onPickCycleDate={pickCycleDate}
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
          <WeekSpineContextPopup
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
  );
}
