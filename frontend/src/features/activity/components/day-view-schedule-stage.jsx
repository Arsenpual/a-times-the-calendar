import React from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import { MAX_OVERLAP_STACKS } from "../../../domains/schedule/timeline-layout.js";
import { durationLabel, minuteLabel } from "../lib/daily-planner-layout.js";
import DayViewEventBlock from "./day-view-event-block.jsx";
import DayViewTabs, { reorderDayTabKeys } from "./day-view-tabs.jsx";

export default function DayViewScheduleStage({
  archiveDrop,
  activeTimelineMovePreview,
  quickMove,
  pendingQuickMove,
  language,
  locale,
  scheduleBarRef,
  openTabKeys,
  setOpenTabKeys,
  activeTabKey,
  todayTabKey,
  activeZoom,
  isAnyLinkDragActive,
  handleSelectDayTab,
  handleCloseDayTab,
  handleAddDayTab,
  lockedAppModes,
  onSelectAppMode,
  cozyUnreadCount,
  showReminderChips,
  setShowReminderChips,
  showAgendaPanel,
  setShowAgendaPanel,
  archive,
  isArchiveOpen,
  setIsArchiveOpen,
  linkVault,
  tagSearchOpen,
  onToggleTagSearch,
  viewMode,
  onSelectViewMode,
  verticalWeeklyTimeline = true,
  onSelectWeeklyOrientation = null,
  allPlannersOpen = false,
  onSelectAllPlanners = null,
  tagSearchBar,
  showZoomIndicator,
  gridScrollRef,
  hourHeight,
  gridMinWidth,
  timeSlots,
  isToday,
  nowMinutes,
  canvasRef,
  handleSlotClick,
  reminderChipGroups,
  reminderTimelineBridge,
  nowMs,
  dayTimedEntries,
  scheduleDrag,
  activeQuickMovePreview,
  overlapLayout,
  previewOverlapLayout,
  overlapOverLimitCalendarIds,
  savingStagedDuplicateIds,
  dayStart,
  selectedActivityIds,
  alignedCalendarIds,
  conflictingCalendarIds,
  handleOpenActivity,
  onOpenContextMenu,
  onQuickRenameActivity,
  onShowWarning,
  handleSaveEventDraft,
  handleDiscardEventDraft,
  onSetActivitySheets,
  handleOpenSheetAttach,
  onSetActivityLocation,
  handleToggleLocationEditor,
  editingLocationCalendarId,
  setEditingLocationCalendarId,
  isDarkTheme,
  linkDrag,
  alignedMinutes,
  activeTimelinePreview,
  timelinePreviewMetrics
}) {
  return (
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
              ? `ย้าย “${pendingQuickMove.title}” ไปเวลาเดิม${requestedTimeText ? ` (${requestedTimeText})` : ""} ไม่ได้ — ช่วงเวลานี้มีกิจกรรมซ้อนกันครบ ${MAX_OVERLAP_STACKS} กิจกรรมแล้ว`
              : pendingQuickMove.conflictReason === "same-start-time"
                ? `ย้าย “${pendingQuickMove.title}” ไปเวลาเดิม${requestedTimeText ? ` (${requestedTimeText})` : ""} ไม่ได้ — มีกิจกรรมที่เริ่มเวลาพร้อมกันอยู่แล้ว`
                : `ย้าย “${pendingQuickMove.title}” มาวันนี้แล้ว · เลื่อนเลือกเวลาแล้วคลิกวางหรือลากบนตารางเพื่อบันทึกทันที`;
            const conflictRuleDetail = hasConflictNotice
              ? `ข้อบังคับ: ห้ามซ้อนกันเกิน ${MAX_OVERLAP_STACKS} กิจกรรม และห้ามมีกิจกรรมเริ่มเวลาพร้อมกัน · ระบบวางชั่วคราวไว้ที่ ${placedTimeText || "ช่องว่างใกล้สุด"} แล้ว เลื่อนเลือกเวลาใหม่บนตารางเพื่อบันทึกทันที`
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
            showReminderChips={lockedAppModes.includes("reminder") ? false : showReminderChips}
            reminderChipsDisabled={lockedAppModes.includes("reminder")}
            onToggleReminderChips={() => setShowReminderChips((prev) => !prev)}
            showAgendaPanel={showAgendaPanel}
            onToggleAgendaPanel={() => setShowAgendaPanel((prev) => !prev)}
            showArchivePanel={Boolean(archive && isArchiveOpen)}
            archiveCount={archive ? archive.items.length + (linkVault?.items?.length || 0) : null}
            onToggleArchivePanel={archive ? () => setIsArchiveOpen((open) => !open) : null}
            tagSearchOpen={tagSearchOpen}
            onToggleTagSearch={onToggleTagSearch}
            viewMode={viewMode}
            onSelectViewMode={onSelectViewMode}
            verticalWeeklyTimeline={verticalWeeklyTimeline}
            onSelectWeeklyOrientation={onSelectWeeklyOrientation}
            allPlannersOpen={allPlannersOpen}
            onSelectAllPlanners={onSelectAllPlanners}
            onSelectAppMode={onSelectAppMode}
            lockedAppModes={lockedAppModes}
            cozyUnreadCount={cozyUnreadCount}
          />

          {tagSearchBar && (
            <div className="activity-timeline-search-float">
              {tagSearchBar}
            </div>
          )}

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
                {isToday && (
                  <div
                    className="activity-day-view-hours-now-line"
                    data-now-indicator="true"
                    style={{ top: `${(nowMinutes / 60) * hourHeight}px` }}
                    title="คลิกขวาเพื่อเปลี่ยนสีเส้นเวลาปัจจุบัน"
                    aria-hidden="true"
                  />
                )}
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
                      isAligned={alignedCalendarIds.has(entry.calendarId)}
                      isConflicting={Boolean(
                        (isResizeDraggingThis && scheduleDrag.activeDrag?.isConflicting) ||
                        (isDirty && conflictingCalendarIds.has(entry.calendarId))
                      )}
                      isSaving={isSavingThis}
                      isQuickMoveTarget={isQuickMoveTarget}
                      onOpen={handleOpenActivity}
                      onContextMenu={onOpenContextMenu}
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

                {alignedMinutes.map((minute) => (
                  <span
                    key={`align-${minute}`}
                    className="activity-day-view-alignment-guide"
                    data-minute={minute}
                    style={{ top: `${(minute / 60) * hourHeight}px` }}
                    aria-hidden="true"
                  />
                ))}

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
                      ? `⚠ เกินพื้นที่ ${MAX_OVERLAP_STACKS}+1`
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
  );
}
