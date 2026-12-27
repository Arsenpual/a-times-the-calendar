import { useMemo } from "react";
import { isSameDay } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  MAX_OVERLAP_STACKS,
  MAX_STAGING_OVERLAP_STACKS,
  exceedsOverlapLimit,
  layoutOverlaps
} from "../../../domains/schedule/timeline-layout.js";
import { isPointInTimelinePreviewBox } from "../lib/day-view-drag-preview.js";

function minutesInDay(date, dayStart) {
  return Math.max(0, Math.min(1440, Math.round((date.getTime() - dayStart.getTime()) / 60000)));
}

export function useDayViewOverlapLayout({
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
}) {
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
  const activeAlignmentSource = useMemo(() => {
    if (scheduleDrag.activeDrag && !scheduleDrag.activeDrag.isDetachedToCursor) {
      return {
        startMin: scheduleDrag.activeDrag.startMin,
        endMin: scheduleDrag.activeDrag.endMin,
        excludedId: scheduleDrag.activeDrag.id,
        excludedNormalizedId: null
      };
    }
    if (activeTimelinePreview) {
      return {
        startMin: activeTimelinePreview.startMinute,
        endMin: activeTimelinePreview.endMinute,
        excludedId: activeTimelinePreview.excludedEntryId || null,
        excludedNormalizedId: activeTimelinePreview.excludedNormalizedId || null
      };
    }
    return null;
  }, [scheduleDrag.activeDrag, activeTimelinePreview]);
  const { alignedCalendarIds, alignedMinutes } = useMemo(() => {
    if (!activeAlignmentSource) {
      return { alignedCalendarIds: new Set(), alignedMinutes: [] };
    }
    const boundaries = [activeAlignmentSource.startMin, activeAlignmentSource.endMin];
    const ids = new Set();
    const minutes = new Set();
    for (const entry of dayTimedEntries) {
      if (entry.calendarId === activeAlignmentSource.excludedId) continue;
      if (
        activeAlignmentSource.excludedNormalizedId &&
        normalizeActivityId(entry.calendarId) === activeAlignmentSource.excludedNormalizedId
      ) {
        continue;
      }
      let matched = false;
      for (const edge of [entry.startMin, entry.endMin]) {
        if (boundaries.includes(edge) || (edge === 1440 && boundaries.includes(0))) {
          minutes.add(edge);
          matched = true;
        }
      }
      if (matched) ids.add(entry.calendarId);
    }
    return { alignedCalendarIds: ids, alignedMinutes: [...minutes] };
  }, [activeAlignmentSource, dayTimedEntries]);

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

  return {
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
  };
}
