import React, { useEffect, useMemo, useRef, useState } from "react";
import { getYearWeekBlock } from "../../../shared/lib/date-utils.js";
import { toDayTabKey } from "./day-view-tabs.jsx";

export function buildYearWeeks(year) {
  const weeks = [];
  let cursor = new Date(year, 0, 1, 0, 0, 0, 0);
  while (cursor.getFullYear() === year) {
    const block = getYearWeekBlock(cursor);
    weeks.push({
      weekNumber: block.index + 1,
      start: block.start,
      end: block.end,
      key: toDayTabKey(block.start)
    });
    const next = new Date(block.end.getFullYear(), block.end.getMonth(), block.end.getDate() + 1, 0, 0, 0, 0);
    if (next <= cursor) break;
    cursor = next;
  }
  return weeks;
}

function formatShortWeekRange(start, end, locale) {
  const sameMonth = start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  if (sameMonth) {
    const monthShort = end.toLocaleDateString(locale, { month: "short" });
    return start.getDate() === end.getDate()
      ? `${start.getDate()} ${monthShort}`
      : `${start.getDate()}–${end.getDate()} ${monthShort}`;
  }
  const startText = start.toLocaleDateString(locale, { day: "numeric", month: "short" });
  const endText = end.toLocaleDateString(locale, { day: "numeric", month: "short" });
  return `${startText}–${endText}`;
}

export default function WeekTabDatePicker({
  initialDate,
  activeKey,
  currentWeekKey,
  openTabKeys = [],
  language = "th",
  onPickWeek,
  onClose
}) {
  const safeInitial = initialDate instanceof Date && !Number.isNaN(initialDate.getTime())
    ? initialDate
    : new Date();
  const [viewYear, setViewYear] = useState(() => safeInitial.getFullYear());
  const popoverRef = useRef(null);
  const openSet = useMemo(() => new Set(openTabKeys), [openTabKeys]);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const weeks = useMemo(() => buildYearWeeks(viewYear), [viewYear]);

  useEffect(() => {
    const onPointerDown = (event) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        onClose?.();
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        onClose?.();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  const yearLabel = language === "th"
    ? `${viewYear + 543} (${viewYear})`
    : String(viewYear);

  return (
    <div
      ref={popoverRef}
      className="activity-day-view-tab-popover week-tab-year-popover"
      role="dialog"
      aria-label={`ปฏิทิน ${weeks.length} สัปดาห์ ประจำปี ${viewYear}`}
    >
      <div className="activity-day-view-tab-popover-head">
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          onClick={() => setViewYear((y) => y - 1)}
          aria-label="ปีก่อนหน้า"
          title="ปีก่อนหน้า"
        >
          ‹
        </button>
        <div className="week-tab-year-heading">
          <strong>{yearLabel}</strong>
          <span>{weeks.length} สัปดาห์</span>
        </div>
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          onClick={() => setViewYear((y) => y + 1)}
          aria-label="ปีถัดไป"
          title="ปีถัดไป"
        >
          ›
        </button>
      </div>

      <div className="week-tab-year-grid" role="grid" aria-label={`สัปดาห์ 1 ถึง ${weeks.length}`}>
        {weeks.map((week) => {
          const isCurrent = week.key === currentWeekKey;
          const isActive = week.key === activeKey;
          const isOpen = openSet.has(week.key);
          const shortRange = formatShortWeekRange(week.start, week.end, locale);
          const fullTitle = `W${week.weekNumber} · ${week.start.toLocaleDateString(locale, { day: "numeric", month: "long" })} – ${week.end.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}`;
          return (
            <button
              key={week.key}
              type="button"
              className={`week-tab-year-cell${isCurrent ? " is-today" : ""}${isOpen ? " is-open-tab" : ""}${isActive ? " is-active" : ""}`}
              onClick={() => onPickWeek?.(week.key)}
              title={fullTitle}
              aria-current={isCurrent ? "date" : undefined}
            >
              <strong className="week-tab-year-num">W{week.weekNumber}</strong>
              <span className="week-tab-year-range">{shortRange}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
