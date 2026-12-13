import { useEffect, useState } from "react";
import { formatDigitalClock } from "../lib/reminder-formatters.js";
import { localDateKey } from "../lib/reminder-date-view.js";
import { REMINDER_TYPE } from "../lib/reminder-due-logic.js";

export const DEFAULT_TIMELINE_WIDTH = 320;
export const MIN_TIMELINE_WIDTH = 240;
export const MAX_TIMELINE_WIDTH = 520;
export const TIMELINE_COLLAPSE_THRESHOLD = 140;

const SIDEBAR_WIDTH_PX = 260;
const TWO_COLUMN_CHROME_PX = 48;

function estimateCardWidth(viewportWidth) {
  const fromThreeCols = (viewportWidth - 636) / 3;
  const fromFourCols = (viewportWidth - 328) / 4;
  return Math.max(236, Math.min(420, Math.min(fromThreeCols, fromFourCols)));
}

export function readInitialTimelineWidth(storageKey) {
  if (typeof window === "undefined" || !storageKey) return DEFAULT_TIMELINE_WIDTH;
  try {
    const raw = Number(window.localStorage.getItem(storageKey));
    if (Number.isFinite(raw) && raw >= MIN_TIMELINE_WIDTH && raw <= MAX_TIMELINE_WIDTH) {
      return Math.round(raw);
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return DEFAULT_TIMELINE_WIDTH;
}

/** Timeline presentation only. Positions and event layouts stay in useReminderTimeline. */
export default function ReminderTimelinePanel({
  selectedDateKey, nowTick,
  zoomMultiplier, showZoomIndicator, timelineViewportRef, tapeScrollRef, onTapeScroll, onUserInteraction,
  timelineTrackMinWidth, spacerHeight, timelineRows, runningReminderSpans,
  calendarTimelineBlocks, onEditActivity, onOpenActivityMenu,
  timelineWidth = DEFAULT_TIMELINE_WIDTH, onWidthChange,
  isExporting = false, onExport, onClose, bodyRef
}) {
  const [isResizing, setIsResizing] = useState(false);
  const [isClosingByDrag, setIsClosingByDrag] = useState(false);
  const isToday = selectedDateKey === localDateKey(new Date(nowTick));

  const clampWidth = (candidateWidth) => {
    const bodyWidth = bodyRef?.current?.getBoundingClientRect?.().width || 0;
    const viewportWidth = typeof window !== "undefined" ? window.innerWidth : bodyWidth;
    const minSpaceForTwoCols = SIDEBAR_WIDTH_PX + Math.ceil(estimateCardWidth(viewportWidth) * 2) + TWO_COLUMN_CHROME_PX;
    const dynamicMax = bodyWidth > 0
      ? Math.max(MIN_TIMELINE_WIDTH, Math.min(MAX_TIMELINE_WIDTH, Math.floor(bodyWidth - minSpaceForTwoCols)))
      : MAX_TIMELINE_WIDTH;
    return Math.round(Math.max(MIN_TIMELINE_WIDTH, Math.min(dynamicMax, candidateWidth)));
  };

  useEffect(() => {
    const nextWidth = clampWidth(timelineWidth);
    if (nextWidth !== timelineWidth) {
      onWidthChange?.(nextWidth);
    }
  }, [timelineWidth]);

  useEffect(() => {
    if (!isResizing) return undefined;
    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect;
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect;
    };
  }, [isResizing]);

  const handleResizeStart = (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = timelineWidth;
    let shouldCloseOnRelease = false;
    setIsResizing(true);
    setIsClosingByDrag(false);

    const handleMove = (moveEvent) => {
      const rawWidth = startWidth + (startX - moveEvent.clientX);
      shouldCloseOnRelease = Boolean(onClose) && rawWidth < TIMELINE_COLLAPSE_THRESHOLD;
      setIsClosingByDrag(shouldCloseOnRelease);
      if (!shouldCloseOnRelease) {
        onWidthChange?.(clampWidth(rawWidth));
      }
    };
    const handleEnd = () => {
      setIsResizing(false);
      setIsClosingByDrag(false);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      if (shouldCloseOnRelease) {
        onClose?.();
      }
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
  };

  const handleResizeKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      onWidthChange?.(clampWidth(timelineWidth + 24));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      onWidthChange?.(clampWidth(timelineWidth - 24));
    } else if (event.key === "Home") {
      event.preventDefault();
      onWidthChange?.(clampWidth(DEFAULT_TIMELINE_WIDTH));
    }
  };

  return <aside id="reminder-timeline-panel" className={`timeline-panel${isClosingByDrag ? " is-closing-by-drag" : ""}`}>
    <div
      className={`timeline-panel-resizer${isResizing ? " is-resizing" : ""}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="ลากเพื่อปรับขนาด Timeline"
      aria-valuemin={MIN_TIMELINE_WIDTH}
      aria-valuemax={MAX_TIMELINE_WIDTH}
      aria-valuenow={timelineWidth}
      tabIndex={0}
      title="ลากเพื่อย่อ/ขยาย หรือลากไปทางขวาสุดเพื่อปิด Timeline (ดับเบิลคลิกเพื่อรีเซ็ต)"
      onPointerDown={handleResizeStart}
      onDoubleClick={() => onWidthChange?.(clampWidth(DEFAULT_TIMELINE_WIDTH))}
      onKeyDown={handleResizeKeyDown}
    />
    <div className="timeline-viewport" ref={timelineViewportRef}>
      {showZoomIndicator && (
        <div
          key={zoomMultiplier}
          className="timeline-zoom-overlay"
          role="status"
          aria-live="polite"
        >
          {zoomMultiplier}
        </div>
      )}
      <div hidden={!isToday} className="now-indicator" aria-label={`เวลาปัจจุบัน ${formatDigitalClock(nowTick)}`}><span className="now-indicator-clock">{formatDigitalClock(nowTick)}</span></div>
      <div className="tape-scroll-container" ref={tapeScrollRef} onScroll={onTapeScroll || onUserInteraction} onWheel={(event) => { if (event.ctrlKey || event.metaKey) return; onUserInteraction?.(event); }} onTouchMove={onUserInteraction} onPointerDown={onUserInteraction}>
        <div className="tape-track-wrapper" style={{ minWidth: `max(100%, ${timelineTrackMinWidth}px)` }}>
          <div className="tape-spacer tape-spacer-top" style={{ height: `${spacerHeight}px` }}>
            <div className="tape-spacer-center">
              <span className="tape-spacer-measure" aria-hidden="true">ด้านบน · {timelineWidth} × {spacerHeight} px</span>
              {onExport && (
                <button
                  type="button"
                  className="timeline-export-btn tape-spacer-export-btn"
                  title="บันทึกภาพ timeline reminder"
                  disabled={isExporting}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={onExport}
                >
                  ⇩ <span>{isExporting ? "…" : "PNG"}</span>
                </button>
              )}
            </div>
          </div>
          {timelineRows}
          <div className="running-reminder-layer" aria-label="Timer และ Stopwatch ที่กำลังทำงาน">
            {runningReminderSpans.map((span) => <div key={span.id} className={`running-reminder-span is-${span.type}`} style={{ top: `${span.top}px`, height: `${span.height}px`, "--running-reminder-color": span.color }} title={`${span.type === REMINDER_TYPE.COUNTDOWN ? "Timer" : "Stopwatch"}: ${span.title}`} />)}
          </div>
          <div className="calendar-timeline-layer" aria-label="กิจกรรมในปฏิทินของวันนี้">
            {calendarTimelineBlocks.filter((block) => !block.hidden).map((block) => <button key={block.id} type="button" className={`calendar-timeline-block${block.isActive ? " is-current" : ""}${block.titleBelow ? " has-stacked-title" : ""}`} style={{ top: `${block.top}px`, height: `${block.height}px`, left: "48px", width: `calc(100% - ${56 + block.stackIndex * 10}px)`, right: "auto", zIndex: block.stackZ, "--calendar-activity-border": block.color.border, "--calendar-activity-bg": block.color.bg }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onEditActivity?.(block.activity); }} onContextMenu={(event) => onOpenActivityMenu(event, block)} title={`แก้ไขกิจกรรม: ${block.title}`} aria-label={`แก้ไขกิจกรรม: ${block.title}`}><span className={`calendar-timeline-block-title${block.titleBelow ? " is-stacked" : ""}${block.titleOffsetMinutes > 0 ? " is-relocated" : ""}`} style={block.titleOffsetMinutes > 0 ? { top: `${(block.titleOffsetMinutes / Math.max(1, block.endMin - block.startMin)) * 100}%` } : undefined}>{block.title}</span>{block.hiddenCount > 0 && <small className="calendar-timeline-overflow-count">+{block.hiddenCount}</small>}</button>)}
          </div>
          <div className="tape-spacer tape-spacer-bottom" style={{ height: `${spacerHeight}px` }}>
            <span className="time-label time-label-end" aria-hidden="true">24:00</span>
            <div className="tape-spacer-center">
              <span className="tape-spacer-measure" aria-hidden="true">ด้านล่าง · {timelineWidth} × {spacerHeight} px</span>
              {onExport && (
                <button
                  type="button"
                  className="timeline-export-btn tape-spacer-export-btn"
                  title="บันทึกภาพ timeline reminder"
                  disabled={isExporting}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={onExport}
                >
                  ⇩ <span>{isExporting ? "…" : "PNG"}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  </aside>;
}
