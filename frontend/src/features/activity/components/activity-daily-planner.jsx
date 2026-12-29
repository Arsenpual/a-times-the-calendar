// Horizontal Weekly Timeline: per-day 00:00–24:00 horizontal timeline drawer inside Weekly View.
import { createPortal } from "react-dom";
import PlannerTimeActions from "./planner-time-actions.jsx";
import { usePlannerDrag } from "../hooks/use-planner-drag.js";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buildWeekSpineData } from "../lib/week-spine-data.js";
import { buildDailyPlannerLayout, canFitCenteredDuration, durationLabel, getNowIndicatorMetrics, minuteLabel } from "../lib/daily-planner-layout.js";
import "../styles/activity-daily-planner.css";

const MIN_PLANNER_DURATION_LABEL_MINUTES = 180;
const PLANNER_ZOOM_SCALES = [
  { scale: 1, label: "×1", axisStepMinutes: 60, gridDivisions: 24 },
  { scale: 2, label: "×2", axisStepMinutes: 30, gridDivisions: 48 }
];

function PlannerEventBar({ item, isAligned, isConflicting, timeText, isDisabled, onContextMenu, onPointerDown, onClick }) {
  const buttonRef = useRef(null);
  const titleRef = useRef(null);
  const durationRef = useRef(null);
  const durationMinutes = item.endMinute - item.startMinute;
  const durationText = durationLabel(durationMinutes);
  const [showDuration, setShowDuration] = useState(false);
  const [shimmerKey, setShimmerKey] = useState(0);
  const triggerLockShimmer = () => {
    if (item.isLocked) setShimmerKey((current) => current + 1);
  };

  useLayoutEffect(() => {
    if (durationMinutes < MIN_PLANNER_DURATION_LABEL_MINUTES) {
      setShowDuration(false);
      return undefined;
    }
    const buttonEl = buttonRef.current;
    const titleEl = titleRef.current;
    const durationEl = durationRef.current;
    if (!buttonEl || !titleEl || !durationEl) return undefined;

    let cancelled = false;
    const update = () => {
      if (cancelled) return;
      const style = getComputedStyle(buttonEl);
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const innerWidth = buttonEl.clientWidth - padX;
      const durationWidth = Math.ceil(durationEl.getBoundingClientRect().width);
      const titleWidth = Math.ceil(titleEl.scrollWidth);
      const next = canFitCenteredDuration({ innerWidth, titleWidth, durationWidth });
      setShowDuration(prev => (prev === next ? prev : next));
    };

    update();
    let rafId = null;
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(() => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        update();
      });
    }) : null;
    observer?.observe(buttonEl);
    document.fonts?.ready?.then(update);
    return () => {
      cancelled = true;
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [item.title, durationMinutes, durationText, item.startMinute, item.endMinute]);

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`daily-planner-event${isAligned ? " is-aligned" : ""}${showDuration ? "" : " is-duration-hidden"}${item.source?.isStagedDuplicate ? " is-staged-duplicate" : ""}${isConflicting ? " is-conflicting" : ""}${item.isLocked ? " is-locked" : ""}`}
      style={{
        left: `${item.startMinute / 1440 * 100}%`,
        width: `${(item.endMinute - item.startMinute) / 1440 * 100}%`,
        "--event-color": item.color.border,
      }}
      onContextMenu={event => onContextMenu?.(event, item)}
      onPointerDown={event => {
        if (item.isLocked && (event.button === 0 || event.pointerType !== "mouse")) {
          triggerLockShimmer();
        }
        onPointerDown(event, item);
      }}
      onKeyDown={event => {
        if (item.isLocked && (event.key === "Enter" || event.key === " ")) {
          triggerLockShimmer();
        }
      }}
      onClick={() => onClick(item)}
      title={`${item.title} · ${timeText} (${durationText})`}
      aria-label={`${item.title} ${timeText} ${durationText}`}
      aria-disabled={isDisabled}
    >
      {item.isLocked && shimmerKey > 0 && (
        <span
          key={shimmerKey}
          className="activity-day-view-lock-shimmer"
          onAnimationEnd={() => setShimmerKey(0)}
          aria-hidden="true"
        />
      )}
      {!item.continuesFromPreviousDay && <span className="planner-resize start" aria-label="ปรับเวลาเริ่ม" onPointerDown={event => onPointerDown(event, item, "start")} />}
      <span ref={titleRef} className="daily-planner-event-title">{item.isLocked ? "🔒 " : ""}{item.title}</span>
      <span ref={durationRef} className="daily-planner-event-duration" aria-hidden="true">{durationText}</span>
      {!item.continuesIntoNextDay && <span className="planner-resize end" aria-label="ปรับเวลาสิ้นสุด" onPointerDown={event => onPointerDown(event, item, "end")} />}
    </button>
  );
}

export default function ActivityDailyPlanner({ id, embedded = false, timeChanges, day, now = null, activities, categories, activityCategoryMap, lockedActivities, loading, onClose, onAddActivity, onEditActivity, onContextMenu, onArchiveActivity = null, onArchiveHover = null, onShowWarning = null, archiveDropPreview = null }) {
  const { timedSegments, allDayActivities } = useMemo(() => buildWeekSpineData({ activities, weekStart: day, weekEnd: day, categories, activityCategoryMap, lockedActivities }), [activities, day, categories, activityCategoryMap, lockedActivities]);
  const layout = useMemo(() => buildDailyPlannerLayout(timedSegments, day), [timedSegments, day]);
  const nowIndicator = useMemo(() => getNowIndicatorMetrics(now instanceof Date ? now : new Date(), day), [now, day]);
  const { beginDrag, suppressClick, preview, ghost } = usePlannerDrag({ day, activities, changes: timeChanges, onArchiveActivity, onArchiveHover, onShowWarning });
  const scrollRef = useRef(null);
  const pendingZoomAnchorRef = useRef(null);
  const zoomToastTimerRef = useRef(null);
  const [hoverHour, setHoverHour] = useState(null);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [showZoomIndicator, setShowZoomIndicator] = useState(false);
  const activeZoom = PLANNER_ZOOM_SCALES[zoomIndex] || PLANNER_ZOOM_SCALES[0];

  const triggerZoomIndicator = () => {
    setShowZoomIndicator(true);
    if (zoomToastTimerRef.current) window.clearTimeout(zoomToastTimerRef.current);
    zoomToastTimerRef.current = window.setTimeout(() => {
      setShowZoomIndicator(false);
      zoomToastTimerRef.current = null;
    }, 1400);
  };

  useLayoutEffect(() => {
    const anchor = pendingZoomAnchorRef.current;
    if (!anchor) return;
    pendingZoomAnchorRef.current = null;
    const scroller = scrollRef.current;
    if (!scroller) return;
    const nextScrollLeft = anchor.ratio * scroller.scrollWidth - anchor.viewportOffset;
    scroller.scrollLeft = Math.max(0, Math.min(scroller.scrollWidth - scroller.clientWidth, nextScrollLeft));
  }, [zoomIndex]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return undefined;
    const handleWheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      const delta = event.deltaY < 0 ? 1 : -1;
      setZoomIndex((current) => {
        const next = Math.max(0, Math.min(PLANNER_ZOOM_SCALES.length - 1, current + delta));
        if (next === current) return current;
        const rect = scroller.getBoundingClientRect();
        const viewportOffset = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
        const ratio = (scroller.scrollLeft + viewportOffset) / Math.max(1, scroller.scrollWidth);
        pendingZoomAnchorRef.current = { ratio, viewportOffset };
        return next;
      });
      triggerZoomIndicator();
    };
    scroller.addEventListener("wheel", handleWheel, { passive: false });
    return () => {
      scroller.removeEventListener("wheel", handleWheel);
      if (zoomToastTimerRef.current) window.clearTimeout(zoomToastTimerRef.current);
    };
  }, []);

  const axisMarks = useMemo(() => {
    const step = activeZoom.axisStepMinutes;
    const count = Math.floor(1440 / step);
    const marks = [];
    for (let i = 1; i < count; i += 1) {
      marks.push(i * step);
    }
    return marks;
  }, [activeZoom.axisStepMinutes]);
  const conflictingCalendarIds = useMemo(() => {
    const startCounts = new Map();
    for (const item of layout.items) {
      startCounts.set(item.startMinute, (startCounts.get(item.startMinute) || 0) + 1);
    }
    const ids = new Set();
    for (const item of layout.items) {
      if ((startCounts.get(item.startMinute) || 0) > 1) ids.add(item.calendarId);
    }
    return ids;
  }, [layout.items]);
  const all = [...allDayActivities, ...layout.items];
  const draft = timeChanges.dragPreview;
  const minute = date => date.getHours() * 60 + date.getMinutes();
  const boundaries = draft ? [minute(draft.start), minute(draft.end)] : [];
  const matches = item => draft && item.calendarId !== draft.id && boundaries.some(value => value === item.startMinute || value === item.endMinute || (value === 0 && item.endMinute === 1440));
  const matchedMinutes = [...new Set(layout.items.filter(matches).flatMap(item => [item.startMinute, item.endMinute].filter(value => boundaries.includes(value) || (value === 1440 && boundaries.includes(0)))))];
  const editActivity = item => {
    if (item.isLocked || suppressClick.current || timeChanges.isSavingTimeChanges) return;
    if (item.source?.isOnboardingSample) onAddActivity?.(item.start, { preserveTime: true, end: item.end, title: item.title });
    else if (item.source?.isStagedDuplicate) {
      onEditActivity?.({
        ...item.source,
        start: { dateTime: item.start.toISOString() },
        end: { dateTime: item.end.toISOString() }
      });
    } else onEditActivity?.(item.source);
  };
  const timeLabel = item => `${minuteLabel(item.startMinute)}–${minuteLabel(item.endMinute)}`;
  const dateLabel = day.toLocaleDateString("th-TH", { day: "numeric", month: "long" });
  const baseLanes = layout.lanes.length ? layout.lanes : [[]];
  const previewLaneIndex = useMemo(() => {
    if (!archiveDropPreview) return -1;
    const freeLaneIndex = baseLanes.findIndex(
      (lane) => !lane.some((item) => item.startMinute < archiveDropPreview.endMinute && item.endMinute > archiveDropPreview.startMinute)
    );
    return freeLaneIndex >= 0 ? freeLaneIndex : baseLanes.length;
  }, [archiveDropPreview, baseLanes]);
  const displayLanes = previewLaneIndex === baseLanes.length ? [...baseLanes, []] : baseLanes;
  return <section id={id} className="daily-planner" aria-label={`รายละเอียดวัน ${dateLabel}`}>
    {loading && all.length === 0 && <p role="status">กำลังโหลดกิจกรรม…</p>}
    <div className="daily-planner-scroll-wrap">
      {showZoomIndicator && (
        <div
          key={activeZoom.label}
          className="daily-planner-zoom-overlay"
          role="status"
          aria-live="polite"
        >
          {activeZoom.label}
        </div>
      )}
      <div ref={scrollRef} className={`daily-planner-scroll${zoomIndex > 0 ? " is-zoomed" : ""}`}>
      <div
        className="daily-planner-track"
        style={{
          width: `${activeZoom.scale * 100}%`,
          "--planner-grid-divisions": String(activeZoom.gridDivisions)
        }}
      >
        <div className="daily-planner-axis" aria-hidden="true">
          {axisMarks.map((m) => (
            <span
              key={m}
              className={m % 60 !== 0 ? "is-subhour" : undefined}
              style={{ left: `${(m / 1440) * 100}%` }}
            >
              {minuteLabel(m)}
            </span>
          ))}
        </div>
        <div
          data-day={day.toISOString()}
          className="daily-planner-lanes"
          aria-label="เส้นเวลา 00:00 ถึง 24:00"
          onPointerMove={(event) => {
            if (timeChanges.dragPreview || timeChanges.isSavingTimeChanges || !onAddActivity) {
              if (hoverHour !== null) setHoverHour(null);
              return;
            }
            if (event.target.closest(".daily-planner-event, button, a, input")) {
              if (hoverHour !== null) setHoverHour(null);
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            if (!rect.width) return;
            const ratio = Math.max(0, Math.min(0.9999, (event.clientX - rect.left) / rect.width));
            const nextHour = Math.max(0, Math.min(23, Math.floor(ratio * 24)));
            if (nextHour !== hoverHour) setHoverHour(nextHour);
          }}
          onPointerLeave={() => {
            if (hoverHour !== null) setHoverHour(null);
          }}
          onClick={(event) => {
            if (suppressClick.current || timeChanges.isSavingTimeChanges || !onAddActivity) return;
            if (event.target.closest(".daily-planner-event, button, a, input")) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (!rect.width) return;
            const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
            const snappedMinutes = Math.max(0, Math.min(23 * 60 + 45, Math.floor((ratio * 1440) / 15) * 15));
            const slotDate = new Date(
              day.getFullYear(),
              day.getMonth(),
              day.getDate(),
              Math.floor(snappedMinutes / 60),
              snappedMinutes % 60,
              0,
              0
            );
            onAddActivity(slotDate, { preserveTime: true });
          }}
        >
          {hoverHour !== null && !timeChanges.dragPreview && (
            <span
              key={hoverHour}
              className="daily-planner-hour-chip"
              style={{
                left: `${(hoverHour / 24) * 100}%`,
                width: `${100 / 24}%`
              }}
              aria-hidden="true"
            />
          )}
          {nowIndicator && (
            <div
              className={`daily-planner-now-line${nowIndicator.edge === "start" ? " is-edge-start" : nowIndicator.edge === "end" ? " is-edge-end" : ""}`}
              data-now-indicator-line="true"
              style={{ left: `${nowIndicator.percent}%` }}
              aria-label={`เวลาปัจจุบัน ${nowIndicator.label}`}
            >
              <span className="daily-planner-now-pill" data-now-indicator="true" title="คลิกขวาเพื่อเปลี่ยนสีเส้นเวลาปัจจุบัน">{nowIndicator.label}</span>
            </div>
          )}
          {matchedMinutes.map(value => <span key={value} className="planner-alignment-guide" data-minute={value} style={{ left: `${value / 1440 * 100}%` }} aria-hidden="true" />)}
          {archiveDropPreview && (
            <>
              <span
                className="planner-alignment-guide is-archive-drop-guide"
                style={{ left: `${(archiveDropPreview.startMinute / 1440) * 100}%` }}
                aria-hidden="true"
              />
              <span
                className="planner-alignment-guide is-archive-drop-guide"
                style={{ left: `${(archiveDropPreview.endMinute / 1440) * 100}%` }}
                aria-hidden="true"
              />
            </>
          )}
          {displayLanes.map((lane, index) => <div className="daily-planner-lane" key={index}>
            {lane.map(item => (
              <PlannerEventBar
                key={item.segmentId}
                item={item}
                isAligned={matches(item)}
                isConflicting={Boolean(
                  (item.source?.isStagedDuplicate || timeChanges.pendingTimeChanges.has(item.calendarId)) &&
                  conflictingCalendarIds.has(item.calendarId)
                )}
                timeText={timeLabel(item)}
                isDisabled={item.isLocked || timeChanges.isSavingTimeChanges}
                onContextMenu={onContextMenu}
                onPointerDown={beginDrag}
                onClick={editActivity}
              />
            ))}
            {archiveDropPreview && previewLaneIndex === index && (
              <div
                className="daily-planner-archive-drop-preview"
                aria-live="polite"
                style={{
                  left: `${(archiveDropPreview.startMinute / 1440) * 100}%`,
                  width: `${Math.max(2, ((archiveDropPreview.endMinute - archiveDropPreview.startMinute) / 1440) * 100)}%`,
                  "--event-color": archiveDropPreview.color || "#16a34a"
                }}
              >
                <strong>{archiveDropPreview.title}</strong>
                <small>{minuteLabel(archiveDropPreview.startMinute)}–{minuteLabel(archiveDropPreview.endMinute)}</small>
              </div>
            )}
          </div>)}
        </div>
      </div>
      </div>
    </div>

    {ghost && createPortal(<div className="planner-drag-ghost" style={{ left: Math.min(ghost.x + 16, window.innerWidth - 230), top: Math.min(ghost.y + 18, window.innerHeight - 85), "--event-color": ghost.color }}><strong>{ghost.title}</strong><small>{preview}</small></div>, document.body)}
    {preview && <output className="planner-drag-preview" aria-live="polite">{preview}</output>}
    <footer className="daily-planner-detail">
      {all.length === 0 && <small>ยังไม่มีกิจกรรมในวันนี้</small>}
      <button type="button" onClick={() => onAddActivity?.(day)}>+ เพิ่มกิจกรรม</button>
      <PlannerTimeActions changes={timeChanges} />
      {!embedded && (
        <button type="button" className="daily-planner-normal-view" onClick={onClose} aria-label={`กลับสู่มุมมองปกติ ${dateLabel}`} title="กลับสู่มุมมองปกติ"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v4H3V6a2 2 0 0 1 2-2Z" fill="currentColor" stroke="none" /><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 10h18M9 4v16" /></svg></button>
      )}
    </footer>
  </section>;
}
