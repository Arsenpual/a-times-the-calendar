import React, { useEffect, useState } from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import DayTabDatePicker from "./day-tab-date-picker.jsx";
import CycleYearDatePicker from "./cycle-year-date-picker.jsx";

const AGENDA_CALENDAR_TYPE_KEY = "times-activity-day-view-agenda-calendar-type";

export const DEFAULT_AGENDA_WIDTH = 260;
export const MIN_AGENDA_WIDTH = 200;
export const MAX_AGENDA_WIDTH = 420;
export const AGENDA_COLLAPSE_THRESHOLD = 140;

export function readInitialAgendaWidth(storageKey, fallback = DEFAULT_AGENDA_WIDTH) {
  if (typeof window === "undefined" || !storageKey) return fallback;
  try {
    const raw = Number(window.localStorage.getItem(storageKey));
    if (Number.isFinite(raw) && raw >= MIN_AGENDA_WIDTH && raw <= MAX_AGENDA_WIDTH) {
      return Math.round(raw);
    }
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export default function ActivityAgendaPanel({
  asideRef = null,
  className = "",
  ariaLabel = "รายการกิจกรรมของวันนี้",
  overlay = null,
  heading = "กำหนดการวันนี้",
  count = null,
  entries = [],
  isToday = false,
  nowMs = 0,
  language = "th",
  selectedActivityIds = null,
  getIsLocked = null,
  showOngoingSuffix = true,
  onSelectEntry = null,
  onContextMenuEntry = null,
  emptyText = "ยังไม่มีกิจกรรมในวันนี้",
  emptyActionLabel = "",
  onEmptyAction = null,
  calendarDate,
  today,
  todayKey,
  openTabKeys = [],
  calendarAriaLabel = "ปฏิทินเลือกวัน",
  onPickCycleDate = null,
  onPickStandardDateKey = null,
  widthStorageKey = "",
  defaultWidth = DEFAULT_AGENDA_WIDTH,
  onWidthChange = null,
  onResizingChange = null,
  onClose = null
}) {
  const [agendaCalendarType, setAgendaCalendarType] = useState(() => {
    try {
      return window.localStorage.getItem(AGENDA_CALENDAR_TYPE_KEY) === "cycle"
        ? "cycle"
        : "standard";
    } catch {
      return "standard";
    }
  });
  useEffect(() => {
    try {
      window.localStorage.setItem(AGENDA_CALENDAR_TYPE_KEY, agendaCalendarType);
    } catch {
      // ignore storage errors
    }
  }, [agendaCalendarType]);

  const [lockedAgendaShimmer, setLockedAgendaShimmer] = useState(null);
  const [agendaWidth, setAgendaWidth] = useState(() => readInitialAgendaWidth(widthStorageKey, defaultWidth));
  const [isResizing, setIsResizing] = useState(false);
  const [isClosingByDrag, setIsClosingByDrag] = useState(false);

  const clampWidth = (candidate) => Math.round(Math.max(MIN_AGENDA_WIDTH, Math.min(MAX_AGENDA_WIDTH, candidate)));

  useEffect(() => {
    if (!widthStorageKey) return;
    try {
      window.localStorage.setItem(widthStorageKey, String(agendaWidth));
    } catch {
      // ignore storage errors
    }
  }, [agendaWidth, widthStorageKey]);

  useEffect(() => {
    onWidthChange?.(agendaWidth);
  }, [agendaWidth, onWidthChange]);

  useEffect(() => {
    onResizingChange?.(isResizing);
    return () => {
      onResizingChange?.(false);
    };
  }, [isResizing, onResizingChange]);

  const handleResizeStart = (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = agendaWidth;
    let shouldCloseOnRelease = false;
    setIsResizing(true);
    setIsClosingByDrag(false);

    const handleMove = (moveEvent) => {
      const rawWidth = startWidth + (moveEvent.clientX - startX);
      shouldCloseOnRelease = Boolean(onClose) && rawWidth < AGENDA_COLLAPSE_THRESHOLD;
      setIsClosingByDrag(shouldCloseOnRelease);
      if (!shouldCloseOnRelease) {
        setAgendaWidth(clampWidth(rawWidth));
      }
    };
    const handleEnd = () => {
      setIsResizing(false);
      setIsClosingByDrag(false);
      onResizingChange?.(false);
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
    if (event.key === "ArrowRight") {
      event.preventDefault();
      setAgendaWidth((current) => clampWidth(current + 24));
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      setAgendaWidth((current) => clampWidth(current - 24));
    } else if (event.key === "Home") {
      event.preventDefault();
      setAgendaWidth(clampWidth(defaultWidth));
    }
  };

  const displayCount = typeof count === "number" ? count : entries.length;
  const resolvedClassName = [
    "activity-day-view-agenda",
    className,
    isClosingByDrag ? "is-closing-by-drag" : ""
  ].filter(Boolean).join(" ");

  return (
    <aside ref={asideRef} className={resolvedClassName} aria-label={ariaLabel}>
      {onClose && (
        <div
          className={`activity-day-view-agenda-resizer${isResizing ? " is-resizing" : ""}`}
          role="separator"
          aria-orientation="vertical"
          aria-label="ลากเพื่อปรับขนาดหรือปิดคอลัมน์กำหนดการซ้าย"
          aria-valuemin={MIN_AGENDA_WIDTH}
          aria-valuemax={MAX_AGENDA_WIDTH}
          aria-valuenow={agendaWidth}
          tabIndex={0}
          title="ลากเพื่อย่อ/ขยาย หรือลากไปทางซ้ายสุดเพื่อปิดคอลัมน์ (ดับเบิลคลิกเพื่อรีเซ็ต)"
          onPointerDown={handleResizeStart}
          onDoubleClick={() => setAgendaWidth(clampWidth(defaultWidth))}
          onKeyDown={handleResizeKeyDown}
        />
      )}
      {overlay}
      <div className="activity-day-view-agenda-head">
        <h3>{heading}</h3>
        <span>{displayCount} รายการ</span>
      </div>

      {displayCount === 0 ? (
        <div className="activity-day-view-empty">
          <p>{emptyText}</p>
          {emptyActionLabel && onEmptyAction && (
            <button type="button" onClick={onEmptyAction}>
              {emptyActionLabel}
            </button>
          )}
        </div>
      ) : (
        <ol className="activity-day-view-agenda-list">
          {entries.map((entry) => {
            const entryKey = entry.segmentId || `${entry.calendarId}-${+entry.start}`;
            const isLocked = typeof getIsLocked === "function"
              ? Boolean(getIsLocked(entry))
              : Boolean(entry.isLocked);
            const isOngoing =
              isToday &&
              entry.start instanceof Date &&
              entry.end instanceof Date &&
              entry.start.getTime() <= nowMs &&
              nowMs < entry.end.getTime();
            const isSeriesSelected = Boolean(selectedActivityIds?.has(entry.calendarId));

            return (
              <li key={`agenda:${entryKey}`}>
                <button
                  type="button"
                  className={`activity-day-view-agenda-item${isOngoing ? " is-ongoing" : ""}${isSeriesSelected ? " is-series-selected" : ""}`}
                  style={{ "--block-color": entry.color?.border || "#1c1b18" }}
                  onPointerDown={(event) => {
                    if (isLocked && (event.button === 0 || event.pointerType !== "mouse")) {
                      setLockedAgendaShimmer((current) => ({
                        id: entryKey,
                        key: (current?.key || 0) + 1
                      }));
                    }
                  }}
                  onClick={(event) => onSelectEntry?.(event, entry)}
                  onContextMenu={onContextMenuEntry ? (event) => onContextMenuEntry(event, entry) : undefined}
                >
                  {isLocked && lockedAgendaShimmer?.id === entryKey && (
                    <span
                      key={lockedAgendaShimmer.key}
                      className="activity-day-view-lock-shimmer"
                      onAnimationEnd={() => setLockedAgendaShimmer(null)}
                      aria-hidden="true"
                    />
                  )}
                  <span className="activity-day-view-agenda-main">
                    <span className="activity-day-view-agenda-meta">
                      <span className="activity-day-view-agenda-dot" aria-hidden="true" />
                      <small>
                        {formatTime(entry.start, language)}–{formatTime(entry.end, language)}
                        {isOngoing && showOngoingSuffix && " · กำลังทำอยู่"}
                      </small>
                    </span>
                    <strong>
                      {isLocked ? "🔒 " : ""}
                      {entry.title}
                    </strong>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      <div className="activity-day-view-agenda-calendar">
        <div className="activity-day-view-agenda-calendar-switch" role="group" aria-label="รูปแบบปฏิทินเลือกวัน">
          <button
            type="button"
            className={`activity-day-view-agenda-calendar-switch-btn${agendaCalendarType === "standard" ? " is-active" : ""}`}
            aria-pressed={agendaCalendarType === "standard"}
            onClick={() => setAgendaCalendarType("standard")}
          >
            ปฏิทินปกติ
          </button>
          <button
            type="button"
            className={`activity-day-view-agenda-calendar-switch-btn${agendaCalendarType === "cycle" ? " is-active" : ""}`}
            aria-pressed={agendaCalendarType === "cycle"}
            onClick={() => setAgendaCalendarType("cycle")}
          >
            Cycle / Year
          </button>
        </div>
        {agendaCalendarType === "cycle" ? (
          <CycleYearDatePicker
            inline
            selectedDate={calendarDate}
            today={today}
            language={language}
            onPickDate={(pickedDate) => {
              if (pickedDate instanceof Date && !Number.isNaN(pickedDate.getTime())) {
                onPickCycleDate?.(pickedDate);
              }
            }}
          />
        ) : (
          <DayTabDatePicker
            inline
            initialDate={calendarDate}
            todayKey={todayKey}
            openTabKeys={openTabKeys}
            language={language}
            ariaLabel={calendarAriaLabel}
            onPickDate={onPickStandardDateKey}
          />
        )}
      </div>
    </aside>
  );
}
