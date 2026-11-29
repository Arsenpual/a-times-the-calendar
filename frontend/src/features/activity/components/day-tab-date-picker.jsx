import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildMonthGrid, isSameDay, toDateInputValue, weekdayShortLabels } from "../../../shared/lib/date-utils.js";

export default function DayTabDatePicker({
  initialDate,
  todayKey,
  openTabKeys = [],
  language = "th",
  onPickDate,
  onClose
}) {
  const safeInitial = initialDate instanceof Date && !Number.isNaN(initialDate.getTime()) ? initialDate : new Date();
  const [viewMonth, setViewMonth] = useState(() => new Date(safeInitial.getFullYear(), safeInitial.getMonth(), 1));
  const popoverRef = useRef(null);
  const weekdayLabels = weekdayShortLabels(language);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const openSet = useMemo(() => new Set(openTabKeys), [openTabKeys]);
  const gridDays = useMemo(() => buildMonthGrid(viewMonth), [viewMonth]);
  const monthTitle = viewMonth.toLocaleDateString(locale, { month: "long", year: "numeric" });

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target) && !event.target?.closest?.(".activity-day-view-tab-add")) {
        onClose?.();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [onClose]);

  const shiftMonth = (delta) => {
    setViewMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));
  };

  return (
    <div
      ref={popoverRef}
      className="activity-day-view-tab-popover"
      role="dialog"
      aria-label="เลือกวันที่เพื่อเพิ่มแท็บ"
      onClick={(event) => event.stopPropagation()}
    >
      <div className="activity-day-view-tab-popover-head">
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          onClick={() => shiftMonth(-1)}
          aria-label="เดือนก่อนหน้า"
        >
          ‹
        </button>
        <strong className="activity-day-view-tab-popover-title">{monthTitle}</strong>
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          onClick={() => shiftMonth(1)}
          aria-label="เดือนถัดไป"
        >
          ›
        </button>
      </div>

      <div className="activity-day-view-tab-popover-weekdays" aria-hidden="true">
        {weekdayLabels.map((label) => (
          <span key={label}>{label}</span>
        ))}
      </div>

      <div className="activity-day-view-tab-popover-grid">
        {gridDays.map((cellDate) => {
          const isCurrentMonth = cellDate.getMonth() === viewMonth.getMonth();
          const key = toDateInputValue(cellDate);
          const isToday = key === todayKey;
          const isAlreadyOpen = openSet.has(key);
          const isSelected = isSameDay(cellDate, safeInitial);

          if (!isCurrentMonth) {
            return <span key={key} className="activity-day-view-tab-popover-blank" aria-hidden="true" />;
          }

          return (
            <button
              key={key}
              type="button"
              className={`activity-day-view-tab-popover-day${isToday ? " is-today" : ""}${isAlreadyOpen ? " is-open-tab" : ""}${isSelected ? " is-active" : ""}`}
              onClick={() => onPickDate?.(key)}
              title={cellDate.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            >
              <span>{cellDate.getDate()}</span>
              {isAlreadyOpen && <i className="activity-day-view-tab-popover-dot" aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
