import React, { useEffect, useMemo, useRef, useState } from "react";
import { formatTime, isSameDay, weekdayShortLabels } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import { MAX_OVERLAP_STACKS, MAX_STAGING_OVERLAP_STACKS, SNAP_MINUTES, exceedsOverlapLimit, layoutOverlaps } from "../../../domains/schedule/timeline-layout.js";
import { isPointOverArchivePanel } from "../lib/archive-schedule-utils.js";
import { minuteLabel } from "../lib/daily-planner-layout.js";
import { mergeActivitySheets } from "../lib/google-sheet-links.js";
import { isStagedDuplicateId } from "../hooks/use-week-spine-time-changes.js";
import { useVerticalWeeklyArchiveScroll } from "../hooks/use-vertical-weekly-archive-scroll.js";
import { DAY_VIEW_ZOOM_SCALES, buildTimeSlots, getHourHeightForZoom } from "./day-view-zoom-bar.jsx";
import DayViewSheetPopover from "./day-view-sheet-popover.jsx";
import VerticalWeeklyEventCard from "./vertical-weekly-event-card.jsx";
import VerticalWeeklyArchivePreview, { buildArchiveColumnPreview } from "./vertical-weekly-archive-preview.jsx";
import "../styles/vertical-weekly-timeline.css";

const HOURS_GUTTER_WIDTH = 58;
const DAY_COLUMN_WIDTH = 280;
const DRAG_THRESHOLD_PX = 5;

function minutesInDay(date, dayStart) {
  return Math.max(0, Math.min(1440, Math.round((date.getTime() - dayStart.getTime()) / 60000)));
}

function snapMinutes(rawMinutes) {
  return Math.round(rawMinutes / SNAP_MINUTES) * SNAP_MINUTES;
}

function dateFromDayAndMinutes(dayStart, totalMinutes) {
  return new Date(dayStart.getTime() + totalMinutes * 60000);
}

export default function VerticalWeeklyTimeline({
  weekDays = [],
  today,
  selectedDay,
  focusTarget = null,
  language = "th",
  timelineSegments = [],
  allDayActivities = [],
  lockedActivities = {},
  activityTagMap = {},
  activitySheetMap = {},
  isDarkTheme = false,
  showReminderChips = false,
  reminderTimelineBridge = null,
  pendingTimeChanges = null,
  isSavingPending = false,
  weekArchiveDrag = null,
  isOutsideDay = null,
  onSelectDay = null,
  onAddActivity = null,
  onEditActivity = null,
  onContextMenu = null,
  onSetActivitySheets = null,
  onSetActivityLocation = null,
  onQuickRenameActivity = null,
  onQueueTimeChange = null,
  onSaveAllPending = null,
  onDiscardAllPending = null,
  onDropArchiveOnDay = null,
  onArchiveActivity = null,
  onArchiveHover = null
}) {
  const scrollRef = useRef(null);
  const headerRef = useRef(null);
  const gridRef = useRef(null);
  const colRefs = useRef(new Map());
  const hasAutoScrolledYRef = useRef(false);
  const userScrolledXRef = useRef(false);
  const lastProgrammaticScrollLeftRef = useRef(null);
  const lastAppliedFocusNonceRef = useRef(null);
  const pendingZoomMinuteRef = useRef(null);
  const zoomToastTimerRef = useRef(null);
  const suppressClickRef = useRef(false);
  const [activeDrag, setActiveDrag] = useState(null);
  const [archiveHoverPreview, setArchiveHoverPreview] = useState(null);
  useEffect(() => { if (!weekArchiveDrag) setArchiveHoverPreview(null); }, [weekArchiveDrag]);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [showZoomIndicator, setShowZoomIndicator] = useState(false);
  const colWidth = DAY_COLUMN_WIDTH;
  const [sheetPopover, setSheetPopover] = useState(null);
  const [editingLocationCalendarId, setEditingLocationCalendarId] = useState(null);
  const [lockedAllDayShimmer, setLockedAllDayShimmer] = useState(null);
  const activeZoom = DAY_VIEW_ZOOM_SCALES[zoomIndex] || DAY_VIEW_ZOOM_SCALES[0];
  const hourHeight = getHourHeightForZoom(zoomIndex);
  const gridHeight = 24 * hourHeight;
  const timeSlots = useMemo(() => buildTimeSlots(activeZoom.minutes), [activeZoom.minutes]);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const shortWeekdays = useMemo(() => weekdayShortLabels(language), [language]);

  // Auto-scroll vertically to daytime (07:00 or ~1.5h before current time) on first mount
  useEffect(() => {
    if (hasAutoScrolledYRef.current || !scrollRef.current) return;
    hasAutoScrolledYRef.current = true;
    const nowHour = today instanceof Date ? today.getHours() : 8;
    const targetHour = Math.max(0, Math.min(18, nowHour - 1.5));
    scrollRef.current.scrollTop = Math.round(targetHour * hourHeight);
  }, [today, hourHeight]);

  // Preserve vertical center minute when zooming in/out
  useEffect(() => {
    const targetMinute = pendingZoomMinuteRef.current;
    if (targetMinute == null) return;
    pendingZoomMinuteRef.current = null;
    const container = scrollRef.current;
    if (!container) return;
    container.scrollTop = Math.max(0, (targetMinute / 60) * hourHeight - container.clientHeight / 2);
  }, [hourHeight]);

  // Ctrl/Cmd + Wheel zoom (same scale & feel as Day View Timeline)
  useEffect(() => {
    const container = scrollRef.current;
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

  const normalizedWeekDays = useMemo(
    () => weekDays.map((day) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, 0, 0, 0)),
    [weekDays]
  );
  const weekSignature = normalizedWeekDays[0]?.getTime() || 0;
  const todayColIndex = useMemo(
    () => (today instanceof Date ? normalizedWeekDays.findIndex((d) => isSameDay(d, today)) : -1),
    [normalizedWeekDays, today]
  );
  const focusColIndex = useMemo(
    () => (focusTarget?.date instanceof Date ? normalizedWeekDays.findIndex((d) => isSameDay(d, focusTarget.date)) : -1),
    [normalizedWeekDays, focusTarget?.date]
  );

  // Reset manual-scroll guard when switching to a different week
  useEffect(() => {
    userScrolledXRef.current = false;
  }, [weekSignature]);

  // Track whether the user manually scrolled horizontally so we never fight their scroll
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return undefined;
    const handleScroll = () => {
      if (
        lastProgrammaticScrollLeftRef.current !== null &&
        Math.abs(container.scrollLeft - lastProgrammaticScrollLeftRef.current) <= 2
      ) {
        return;
      }
      userScrolledXRef.current = true;
    };
    container.addEventListener("scroll", handleScroll, { passive: true });
    return () => container.removeEventListener("scroll", handleScroll);
  }, []);

  // Dedicated auto-scroll for explicit shared preview focus:
  // Centers the start day column horizontally AND scrolls vertically so the activity card
  // is immediately visible in the middle of the timeline viewport.
  useEffect(() => {
    if (!focusTarget?.nonce || focusColIndex < 0) return undefined;
    if (lastAppliedFocusNonceRef.current === focusTarget.nonce) return undefined;
    const container = scrollRef.current;
    if (!container) return undefined;

    let frame1 = 0;
    let frame2 = 0;
    frame1 = window.requestAnimationFrame(() => {
      frame2 = window.requestAnimationFrame(() => {
        const el = scrollRef.current;
        if (!el) return;
        lastAppliedFocusNonceRef.current = focusTarget.nonce;
        hasAutoScrolledYRef.current = true;
        userScrolledXRef.current = true;

        const containerRect = el.getBoundingClientRect();
        const visibleWidth = Math.max(0, el.clientWidth - HOURS_GUTTER_WIDTH);
        const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
        const focusColEl = colRefs.current.get(focusColIndex);
        let nextScrollLeft = 0;
        if (focusColEl) {
          const colRect = focusColEl.getBoundingClientRect();
          const desiredLeft = containerRect.left + HOURS_GUTTER_WIDTH + (visibleWidth - colRect.width) / 2;
          const delta = colRect.left - desiredLeft;
          nextScrollLeft = Math.max(0, Math.min(maxScrollLeft, Math.round(el.scrollLeft + delta)));
        } else {
          const rawCenter = focusColIndex * colWidth - (visibleWidth - colWidth) / 2;
          nextScrollLeft = Math.max(0, Math.min(maxScrollLeft, Math.round(rawCenter)));
        }

        let nextScrollTop = 0;
        if (typeof focusTarget.startMinutes === "number") {
          const headerHeight = headerRef.current ? headerRef.current.getBoundingClientRect().height : 44;
          const visibleGridHeight = Math.max(120, el.clientHeight - headerHeight);
          const gridTopInScroll = gridRef.current
            ? gridRef.current.getBoundingClientRect().top - containerRect.top + el.scrollTop
            : headerHeight;
          const durationMinutes = typeof focusTarget.durationMinutes === "number" ? focusTarget.durationMinutes : 60;
          const cardCenterY =
            gridTopInScroll +
            ((focusTarget.startMinutes + Math.min(durationMinutes, 180) / 2) / 60) * hourHeight;
          const maxScrollTop = Math.max(0, el.scrollHeight - el.clientHeight);
          nextScrollTop = Math.max(
            0,
            Math.min(maxScrollTop, Math.round(cardCenterY - headerHeight - visibleGridHeight / 2))
          );
        }

        lastProgrammaticScrollLeftRef.current = nextScrollLeft;
        el.scrollTo({ left: nextScrollLeft, top: nextScrollTop, behavior: "smooth" });
      });
    });

    return () => {
      window.cancelAnimationFrame(frame1);
      window.cancelAnimationFrame(frame2);
    };
  }, [focusTarget?.nonce, focusColIndex, focusTarget?.startMinutes, focusTarget?.durationMinutes, hourHeight, colWidth]);

  // Align Today's column flush to the right of the 58px hours gutter on mount/week change (unless user scrolled away, preview focus, or archive drag owns scroll)
  useEffect(() => {
    if (userScrolledXRef.current || focusColIndex >= 0 || weekArchiveDrag?.start) return undefined;
    const container = scrollRef.current;
    if (!container) return undefined;
    const frameId = window.requestAnimationFrame(() => {
      if (userScrolledXRef.current || weekArchiveDrag?.start) return;
      let nextScrollLeft = 0;
      if (todayColIndex >= 0) {
        const todayColEl = colRefs.current.get(todayColIndex);
        if (todayColEl) {
          const containerRect = container.getBoundingClientRect();
          const colRect = todayColEl.getBoundingClientRect();
          const desiredLeft = containerRect.left + HOURS_GUTTER_WIDTH;
          const delta = colRect.left - desiredLeft;
          nextScrollLeft = Math.max(0, Math.round(container.scrollLeft + delta));
        } else {
          nextScrollLeft = Math.max(0, todayColIndex * colWidth);
        }
      }
      lastProgrammaticScrollLeftRef.current = nextScrollLeft;
      container.scrollLeft = nextScrollLeft;
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [weekSignature, todayColIndex, focusColIndex, colWidth]);

  // Deduplicate source activities so pending cross-day moves appear in their target day column
  const effectiveSegments = useMemo(() => {
    const byCalendarId = new Map();
    for (const seg of timelineSegments) {
      if (!byCalendarId.has(seg.calendarId)) byCalendarId.set(seg.calendarId, seg);
    }
    const result = [];
    const handledMovedIds = new Set();

    for (const seg of timelineSegments) {
      const dragOverride = activeDrag && activeDrag.calendarId === seg.calendarId ? activeDrag : null;
      const pending = pendingTimeChanges?.get(seg.calendarId);
      if (dragOverride || pending) {
        if (handledMovedIds.has(seg.calendarId)) continue;
        handledMovedIds.add(seg.calendarId);
        const start = dragOverride ? dragOverride.start : pending.start;
        const end = dragOverride ? dragOverride.end : pending.end;
        const startDay = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 0, 0, 0, 0);
        result.push({
          ...seg,
          day: startDay,
          start,
          end,
          isDirty: true,
          isDragging: Boolean(dragOverride)
        });
      } else {
        result.push({ ...seg, isDirty: false, isDragging: false });
      }
    }
    return result;
  }, [timelineSegments, pendingTimeChanges, activeDrag]);

  const dayColumns = useMemo(() => {
    return normalizedWeekDays.map((dayStart, index) => {
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const dayAllDay = allDayActivities.filter(
        (activity) => activity.start < dayEnd && activity.end > dayStart
      );

      const rawSegments = effectiveSegments
        .filter((segment) => isSameDay(segment.day, dayStart))
        .map((segment) => {
          const clampedStart = segment.start < dayStart ? dayStart : segment.start;
          const clampedEnd = segment.end > dayEnd ? dayEnd : segment.end;
          const startMin = minutesInDay(clampedStart, dayStart);
          const endMin = Math.max(startMin + SNAP_MINUTES, minutesInDay(clampedEnd, dayStart));
          const normalizedId = normalizeActivityId(segment.calendarId);
          const isStaged = Boolean(segment.source?.isStagedDuplicate || isStagedDuplicateId(segment.calendarId));
          const isLocked = Boolean(!isStaged && (lockedActivities?.[normalizedId] || lockedActivities?.[segment.calendarId]));
          const tags = Array.isArray(activityTagMap?.[normalizedId]) ? activityTagMap[normalizedId] : [];
          const sheets = mergeActivitySheets(
            activitySheetMap?.[segment.calendarId] ?? activitySheetMap?.[normalizedId] ?? [],
            segment.source
          );
          const location = typeof segment.source?.location === "string" ? segment.source.location : "";
          return {
            ...segment,
            id: segment.segmentId,
            start: clampedStart,
            end: clampedEnd,
            startMin,
            endMin,
            isStaged,
            isLocked,
            tags,
            sheets,
            location
          };
        })
        .sort((a, b) => a.startMin - b.startMin || (b.endMin - b.startMin) - (a.endMin - a.startMin));

      const layoutMap = layoutOverlaps(rawSegments);
      const placed = rawSegments.map((entry) => {
        const box = layoutMap?.[entry.id] || { column: 0, columns: 1, span: 1, stackZ: 1 };
        return { ...entry, box };
      });

      const isToday = today instanceof Date && isSameDay(dayStart, today);
      const isSelected = selectedDay instanceof Date && isSameDay(dayStart, selectedDay);
      const isWeekend = dayStart.getDay() === 0 || dayStart.getDay() === 6;
      const outside = typeof isOutsideDay === "function" ? Boolean(isOutsideDay(dayStart)) : false;

      return {
        index,
        day: dayStart,
        dayKey: dayStart.toISOString(),
        weekdayShort: shortWeekdays[dayStart.getDay()] || "",
        monthShort: dayStart.toLocaleDateString(locale, { month: "short" }),
        dayAllDay,
        placed,
        totalCount: dayAllDay.length + placed.length,
        isToday,
        isSelected,
        isWeekend,
        outside
      };
    });
  }, [
    normalizedWeekDays,
    effectiveSegments,
    allDayActivities,
    lockedActivities,
    activityTagMap,
    activitySheetMap,
    today,
    selectedDay,
    isOutsideDay,
    shortWeekdays,
    locale
  ]);

  const nowMinutes = today instanceof Date ? today.getHours() * 60 + today.getMinutes() : null;
  const nowTopPx = nowMinutes !== null ? (nowMinutes / 60) * hourHeight : null;
  const nowMs = today instanceof Date ? today.getTime() : Date.now();
  const pendingCount = pendingTimeChanges?.size || 0;
  const hasStagingOverflow = useMemo(
    () => dayColumns.some((col) => exceedsOverlapLimit(col.placed, MAX_OVERLAP_STACKS)),
    [dayColumns]
  );

  const reminderChipGroupsByDayKey = useMemo(() => {
    const byDayKey = new Map();
    if (!showReminderChips) return byDayKey;
    const reminders = reminderTimelineBridge?.reminders;
    const getSlotsOnDate = reminderTimelineBridge?.getSlotsOnDate;
    if (!Array.isArray(reminders) || reminders.length === 0 || typeof getSlotsOnDate !== "function") {
      return byDayKey;
    }
    const activeReminders = reminders.filter((r) => r && r.enabled && !r.completedAt);
    if (activeReminders.length === 0) return byDayKey;
    const slotStep = activeZoom.minutes || 60;
    for (const col of dayColumns) {
      const reminderSlots = activeReminders
        .map((r) => ({ reminder: r, minutes: getSlotsOnDate(r, col.day) || [] }))
        .filter((item) => item.minutes.length > 0);
      if (reminderSlots.length === 0) continue;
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
      if (groups.length > 0) {
        byDayKey.set(col.dayKey, groups);
      }
    }
    return byDayKey;
  }, [showReminderChips, reminderTimelineBridge, dayColumns, timeSlots, activeZoom.minutes]);

  const findColumnIndexAtX = (clientX, fallbackIndex) => {
    for (const [idx, node] of colRefs.current.entries()) {
      if (!node) continue;
      const rect = node.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return idx;
      }
    }
    return fallbackIndex;
  };

  const activeSheetEntry = useMemo(() => {
    if (!sheetPopover?.calendarId) return null;
    for (const col of dayColumns) {
      const found = col.placed.find((entry) => entry.calendarId === sheetPopover.calendarId);
      if (found) return found;
    }
    return null;
  }, [dayColumns, sheetPopover]);

  const handleOpenSheetAttach = (event, entry) => {
    event?.stopPropagation?.();
    if (!entry || !onSetActivitySheets) return;
    const rect = event.currentTarget?.getBoundingClientRect?.();
    if (!rect) return;
    setEditingLocationCalendarId(null);
    setSheetPopover((current) => (
      current?.calendarId === entry.calendarId
        ? null
        : { calendarId: entry.calendarId, anchorRect: { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left, width: rect.width, height: rect.height } }
    ));
  };

  const handleOpenLocationAttach = (event, entry) => {
    event?.stopPropagation?.();
    if (!entry || !onSetActivityLocation) return;
    setSheetPopover(null);
    setEditingLocationCalendarId((current) => (current === entry.calendarId ? null : entry.calendarId));
  };

  const handleRemoveSheet = (entry, sheetToRemove) => {
    if (!entry || !sheetToRemove || !onSetActivitySheets) return;
    const nextSheets = (entry.sheets || [])
      .filter((item) => item.url !== sheetToRemove.url && !item.readOnly)
      .map((item) => ({ url: item.url, title: item.title }));
    onSetActivitySheets(entry.calendarId, nextSheets);
  };

  const beginEventInteraction = (event, entry, col, mode) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (entry.isLocked || isSavingPending || col.outside || editingLocationCalendarId === entry.calendarId) return;
    event.stopPropagation();
    if (mode !== "move") event.preventDefault();

    const originX = event.clientX;
    const originY = event.clientY;
    const origStartMin = entry.startMin;
    const origEndMin = entry.endMin;
    const origDuration = Math.max(SNAP_MINUTES, origEndMin - origStartMin);
    const origColIndex = col.index;
    let hasMoved = false, latestState = null, latestOverArchive = false, lastX = originX, lastY = originY;

    const handleMove = (moveEvent) => {
      const dx = moveEvent.clientX - originX;
      const dy = moveEvent.clientY - originY;
      if (!hasMoved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      hasMoved = true;
      lastX = moveEvent.clientX;
      lastY = moveEvent.clientY;
      const overArchive = mode === "move" && Boolean(onArchiveActivity) && isPointOverArchivePanel(lastX, lastY);
      if (overArchive) {
        latestOverArchive = true;
        onArchiveHover?.({ activity: entry, clientX: lastX, clientY: lastY });
      } else if (latestOverArchive) {
        latestOverArchive = false;
        onArchiveHover?.(null);
      }

      const deltaMinutes = snapMinutes((dy / hourHeight) * 60);
      let nextColIndex = origColIndex;
      let nextStartMin = origStartMin;
      let nextEndMin = origEndMin;

      if (mode === "move") {
        const hoveredIdx = findColumnIndexAtX(moveEvent.clientX, origColIndex);
        const hoveredCol = dayColumns[hoveredIdx];
        if (hoveredCol && !hoveredCol.outside) nextColIndex = hoveredIdx;
        nextStartMin = Math.max(0, Math.min(1440 - origDuration, origStartMin + deltaMinutes));
        nextEndMin = nextStartMin + origDuration;
      } else if (mode === "resize-start") {
        nextStartMin = Math.max(0, Math.min(origEndMin - SNAP_MINUTES, origStartMin + deltaMinutes));
      } else if (mode === "resize-end") {
        nextEndMin = Math.min(1440, Math.max(origStartMin + SNAP_MINUTES, origEndMin + deltaMinutes));
      }

      const targetCol = dayColumns[nextColIndex] || col;
      const nextStart = dateFromDayAndMinutes(targetCol.day, nextStartMin);
      const nextEnd = dateFromDayAndMinutes(targetCol.day, nextEndMin);
      latestState = {
        calendarId: entry.calendarId,
        targetDayKey: targetCol.dayKey,
        start: nextStart,
        end: nextEnd,
        changed: nextColIndex !== origColIndex || nextStartMin !== origStartMin || nextEndMin !== origEndMin
      };
      setActiveDrag(latestState);
    };

    const handleEnd = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      setActiveDrag(null);
      if (latestOverArchive) onArchiveHover?.(null);
      if (hasMoved) {
        suppressClickRef.current = true;
        window.setTimeout(() => { suppressClickRef.current = false; }, 120);
        if (latestOverArchive && onArchiveActivity) { onArchiveActivity(entry, { clientX: lastX, clientY: lastY }); return; }
        if (latestState?.changed) {
          const destCol = dayColumns.find((c) => c.dayKey === latestState.targetDayKey);
          const proposedColEntries = [...(destCol?.placed || []).filter((item) => item.calendarId !== latestState.calendarId), { id: latestState.calendarId, start: latestState.start, end: latestState.end }];
          if (!exceedsOverlapLimit(proposedColEntries, MAX_STAGING_OVERLAP_STACKS)) {
            onQueueTimeChange?.(latestState.targetDayKey, { id: latestState.calendarId, start: latestState.start, end: latestState.end });
          }
        }
      }
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
  };

  const handleColumnDrop = (event, col) => {
    if (col.outside || !weekArchiveDrag || !onDropArchiveOnDay) return;
    event.preventDefault();
    const preview = archiveHoverPreview?.dayKey === col.dayKey ? archiveHoverPreview : buildArchiveColumnPreview({ event, col, weekArchiveDrag, gridHeight, hourHeight, snapStep: SNAP_MINUTES });
    setArchiveHoverPreview(null);
    onDropArchiveOnDay(weekArchiveDrag, col.day, preview);
  };

  useVerticalWeeklyArchiveScroll({ weekArchiveDrag, dayColumns, hourHeight, colWidth, scrollRef, colRefs, userScrolledXRef, lastProgrammaticScrollLeftRef });

  return (
    <div className="vertical-weekly-shell">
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
      <div
        ref={scrollRef}
        className={`vertical-weekly-scroll${activeDrag ? " is-dragging" : ""}`}
        role="region"
        aria-label="ปฏิทิน 7 วัน มุมมองแนวนอน"
      >
        <div
          className="vertical-weekly-canvas"
          style={{
            "--vertical-weekly-cols": String(Math.max(1, dayColumns.length)),
            "--vertical-weekly-col-w": `${colWidth}px`
          }}
        >
          {/* Sticky top header row */}
          <div ref={headerRef} className="vertical-weekly-header-row">
            <div className="vertical-weekly-corner" aria-hidden="true">เวลา</div>
            {dayColumns.map((col) => (
              <button
                key={col.dayKey}
                type="button"
                className={`vertical-weekly-day-head${col.isToday ? " is-today" : ""}${col.isSelected ? " is-selected" : ""}${col.isWeekend ? " is-weekend" : ""}${col.outside ? " is-outside" : ""}`}
                onClick={() => !col.outside && onSelectDay?.(col.day)}
              >
                <span className="vertical-weekly-day-head-top">
                  <span className="vertical-weekly-day-weekday">{col.weekdayShort}</span>
                  <strong className="vertical-weekly-day-num">{col.day.getDate()}</strong>
                  <span className="vertical-weekly-day-month">{col.monthShort}</span>
                </span>
                <span className="vertical-weekly-day-count">
                  {col.totalCount > 0 ? `${col.totalCount} รายการ` : "ว่าง"}
                </span>
              </button>
            ))}
          </div>

          {/* Optional all-day row */}
          {dayColumns.some((col) => col.dayAllDay.length > 0) && (
            <div className="vertical-weekly-allday-row">
              <div className="vertical-weekly-allday-label">ทั้งวัน</div>
              {dayColumns.map((col) => (
                <div
                  key={`allday-${col.dayKey}`}
                  className={`vertical-weekly-allday-cell${col.isToday ? " is-today" : ""}${col.isWeekend ? " is-weekend" : ""}`}
                >
                  {col.dayAllDay.map((activity) => {
                    const chipKey = activity.segmentId || activity.calendarId;
                    const isAllDayLocked = Boolean(activity.isLocked || lockedActivities?.[normalizeActivityId(activity.calendarId)] || lockedActivities?.[activity.calendarId]);
                    return (
                      <button
                        key={chipKey}
                        type="button"
                        className={`vertical-weekly-allday-chip${isAllDayLocked ? " is-locked" : ""}`}
                        style={{ "--block-color": activity.color?.border || "#16a34a" }}
                        onPointerDown={(e) => { if (isAllDayLocked && (e.button === 0 || e.pointerType !== "mouse")) setLockedAllDayShimmer((c) => ({ id: chipKey, key: (c?.key || 0) + 1 })); }}
                        onClick={() => { if (!isAllDayLocked) onEditActivity?.(activity.source); }}
                        onContextMenu={(event) => onContextMenu?.(event, activity)}
                        title={activity.title}
                      >
                        {isAllDayLocked && lockedAllDayShimmer?.id === chipKey && <span key={lockedAllDayShimmer.key} className="activity-day-view-lock-shimmer" onAnimationEnd={() => setLockedAllDayShimmer(null)} aria-hidden="true" />}
                        {isAllDayLocked ? "🔒 " : ""}{activity.title}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {/* Main 24-hour vertical grid */}
          <div ref={gridRef} className="vertical-weekly-grid" style={{ height: `${gridHeight}px` }}>
            {/* Sticky left hours gutter */}
            <div className="vertical-weekly-hours" aria-hidden="true">
              {timeSlots.map((slotMinute) => {
                const isSubhour = slotMinute % 60 !== 0;
                return (
                  <span
                    key={slotMinute}
                    className={`vertical-weekly-hour-label${isSubhour ? " is-subhour" : ""}`}
                    style={{ top: `${(slotMinute / 60) * hourHeight}px` }}
                  >
                    {minuteLabel(slotMinute)}
                  </span>
                );
              })}
              {nowTopPx !== null && (
                <div
                  className="vertical-weekly-hours-now-line"
                  data-now-indicator="true"
                  style={{ top: `${nowTopPx}px` }}
                  title="คลิกขวาเพื่อเปลี่ยนสีเส้นเวลาปัจจุบัน"
                  aria-hidden="true"
                />
              )}
            </div>

            {/* 7 day columns */}
            {dayColumns.map((col) => (
              <div
                key={`col-${col.dayKey}`}
                ref={(node) => {
                  if (node) colRefs.current.set(col.index, node);
                  else colRefs.current.delete(col.index);
                }}
                data-day-index={col.index}
                className={`vertical-weekly-day-col${col.isToday ? " is-today" : ""}${col.isSelected ? " is-selected" : ""}${col.isWeekend ? " is-weekend" : ""}${col.outside ? " is-outside" : ""}`}
                onDragOver={(event) => {
                  if (col.outside || !weekArchiveDrag) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const next = buildArchiveColumnPreview({ event, col, weekArchiveDrag, gridHeight, hourHeight, snapStep: SNAP_MINUTES });
                  setArchiveHoverPreview((cur) => (cur?.dayKey === next.dayKey && cur.startMinute === next.startMinute && cur.endMinute === next.endMinute ? cur : next));
                }}
                onDrop={(event) => handleColumnDrop(event, col)}
              >
                {archiveHoverPreview?.dayKey === col.dayKey && <VerticalWeeklyArchivePreview preview={archiveHoverPreview} hourHeight={hourHeight} language={language} />}
                {/* Hourly / sub-hourly grid slots */}
                {timeSlots.map((slotMinute) => {
                  const isSubhour = slotMinute % 60 !== 0;
                  return (
                    <div
                      key={slotMinute}
                      className={`vertical-weekly-hour-slot${isSubhour ? " is-subhour" : ""}${zoomIndex > 0 ? " is-zoomed" : ""}`}
                      style={{ height: `${activeZoom.slotHeight}px` }}
                      onClick={() => {
                        if (suppressClickRef.current || activeDrag || col.outside || !onAddActivity) return;
                        if (editingLocationCalendarId || sheetPopover) {
                          setEditingLocationCalendarId(null);
                          setSheetPopover(null);
                          return;
                        }
                        const slotDate = new Date(col.day);
                        slotDate.setHours(Math.floor(slotMinute / 60), slotMinute % 60, 0, 0);
                        onSelectDay?.(col.day);
                        onAddActivity(slotDate, { preserveTime: true });
                      }}
                    />
                  );
                })}

                {/* Reminder overlay layer (all 7 days) */}
                {showReminderChips && (
                  <div
                    className="activity-day-view-reminder-layer vertical-weekly-reminder-layer"
                    role="region"
                    aria-label={`ชั้นแสดง Reminder บน Timeline (${col.dayKey})`}
                    onClick={(event) => event.stopPropagation()}
                  >
                    {(reminderChipGroupsByDayKey.get(col.dayKey) || []).map(({ startMin, flags }) => (
                      <span
                        key={`reminder-chips-${col.dayKey}-${startMin}`}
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

                {/* Activity event blocks */}
                {col.placed.map((entry) => {
                  const isPending = Boolean(entry.isStaged || entry.isDirty);
                  const canAttachLocation = Boolean(
                    onSetActivityLocation &&
                    !isPending &&
                    !entry.source?.isOnboardingSample &&
                    (!entry.isLocked || Boolean(entry.location))
                  );
                  const canAttachSheet = Boolean(
                    onSetActivitySheets &&
                    !isPending &&
                    !entry.source?.isOnboardingSample &&
                    (!entry.isLocked || (entry.sheets?.length || 0) > 0)
                  );
                  return (
                    <VerticalWeeklyEventCard
                      key={entry.segmentId}
                      entry={entry}
                      col={col}
                      hourHeight={hourHeight}
                      language={language}
                      isDarkTheme={isDarkTheme}
                      isStagingOverflow={Boolean(entry.box?.isStagingColumn)}
                      isLocationEditorOpen={editingLocationCalendarId === entry.calendarId}
                      suppressClickRef={suppressClickRef}
                      onSelectDay={onSelectDay}
                      onEditActivity={onEditActivity}
                      onContextMenu={onContextMenu}
                      onBeginInteraction={beginEventInteraction}
                      onOpenLocationAttach={handleOpenLocationAttach}
                      onOpenSheetAttach={handleOpenSheetAttach}
                      onRemoveSheet={onSetActivitySheets ? handleRemoveSheet : null}
                      onSaveLocation={onSetActivityLocation}
                      onCloseLocationEditor={() => setEditingLocationCalendarId(null)}
                      onQuickRenameActivity={onQuickRenameActivity}
                      onQueueTimeChange={onQueueTimeChange}
                      canAttachLocation={canAttachLocation}
                      canAttachSheet={canAttachSheet}
                    />
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </div>

      {activeSheetEntry && sheetPopover && (
        <DayViewSheetPopover
          entry={activeSheetEntry}
          anchorRect={sheetPopover.anchorRect}
          sheets={activeSheetEntry.sheets || []}
          onSaveSheets={(calendarId, nextSheets) => (
            onSetActivitySheets?.(calendarId, nextSheets)
          )}
          onClose={() => setSheetPopover(null)}
        />
      )}

      {pendingCount > 0 && (
        <div className="vertical-weekly-save-bar" role="status" aria-live="polite">
          <span className="vertical-weekly-save-bar-label">
            {hasStagingOverflow
              ? `⚠ ซ้อนกันเกิน ${MAX_OVERLAP_STACKS} กิจกรรม (พื้นที่เสริม ${MAX_OVERLAP_STACKS}+1) — ย้ายออกก่อนบันทึก`
              : `รอการบันทึก ${pendingCount} รายการ`}
          </span>
          <div className="vertical-weekly-save-bar-actions">
            <button
              type="button"
              className="vertical-weekly-save-bar-discard"
              disabled={isSavingPending}
              onClick={() => onDiscardAllPending?.()}
            >
              ยกเลิก
            </button>
            <button
              type="button"
              className="vertical-weekly-save-bar-confirm"
              disabled={isSavingPending || hasStagingOverflow}
              title={hasStagingOverflow ? `พื้นที่เสริม (${MAX_OVERLAP_STACKS}+1) ไม่สามารถบันทึกได้จนกว่าจะเหลือซ้อนกันไม่เกิน ${MAX_OVERLAP_STACKS} กิจกรรม` : undefined}
              onClick={() => onSaveAllPending?.()}
            >
              {isSavingPending ? "กำลังบันทึก..." : hasStagingOverflow ? "บันทึกไม่ได้" : "บันทึกทั้งหมด"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
