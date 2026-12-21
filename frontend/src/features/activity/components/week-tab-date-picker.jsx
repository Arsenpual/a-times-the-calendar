import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  CYCLES_PER_YEAR,
  DAYS_PER_CYCLE_YEAR,
  DAYS_PER_WEEK,
  WEEKS_PER_CYCLE,
  dayIndexToGregorian,
  getCycleYearFromDate
} from "../../../shared/lib/cycle-year-engine.js";
import { createCalendarDate } from "../../../shared/lib/date-utils.js";
import { toDayTabKey } from "./day-view-tabs.jsx";

const WEEKS_PER_CYCLE_YEAR = CYCLES_PER_YEAR * WEEKS_PER_CYCLE;

export function buildYearWeeks(cycleYear) {
  const safeYear = Math.max(1, Math.trunc(cycleYear) || 1);
  const yearStartDayIndex = (safeYear - 1) * DAYS_PER_CYCLE_YEAR;
  const weeks = [];
  for (let weekIndex = 0; weekIndex < WEEKS_PER_CYCLE_YEAR; weekIndex += 1) {
    const startDayIndex = yearStartDayIndex + weekIndex * DAYS_PER_WEEK;
    const endDayIndex = startDayIndex + DAYS_PER_WEEK - 1;
    const startG = dayIndexToGregorian(startDayIndex);
    const endG = dayIndexToGregorian(endDayIndex);
    const start = createCalendarDate(startG.year, startG.month - 1, startG.day, 0, 0, 0, 0);
    const end = createCalendarDate(endG.year, endG.month - 1, endG.day, 23, 59, 59, 999);
    weeks.push({
      cycleYear: safeYear,
      cycle: Math.floor(weekIndex / WEEKS_PER_CYCLE) + 1,
      weekNumber: weekIndex + 1,
      start,
      end,
      key: toDayTabKey(start)
    });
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
  const [viewCycleYear, setViewCycleYear] = useState(
    () => Math.max(1, getCycleYearFromDate(safeInitial).cycleYear || 1)
  );
  const popoverRef = useRef(null);
  const openSet = useMemo(() => new Set(openTabKeys), [openTabKeys]);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const weeks = useMemo(() => buildYearWeeks(viewCycleYear), [viewCycleYear]);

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

  const firstWeek = weeks[0];
  const lastWeek = weeks[weeks.length - 1];
  const yearSpanText = firstWeek && lastWeek
    ? (firstWeek.start.getFullYear() === lastWeek.end.getFullYear()
      ? `${firstWeek.start.getFullYear()}`
      : `${firstWeek.start.getFullYear()}–${lastWeek.end.getFullYear()}`)
    : "";

  return (
    <div
      ref={popoverRef}
      className="activity-day-view-tab-popover week-tab-year-popover"
      role="dialog"
      aria-label={`ปฏิทิน ${weeks.length} สัปดาห์ ประจำ Cycle Year ${viewCycleYear}`}
    >
      <div className="activity-day-view-tab-popover-head">
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          disabled={viewCycleYear <= 1}
          onClick={() => setViewCycleYear((y) => Math.max(1, y - 1))}
          aria-label="Cycle Year ก่อนหน้า"
          title="Cycle Year ก่อนหน้า"
        >
          ‹
        </button>
        <div className="week-tab-year-heading">
          <strong>Year {viewCycleYear}</strong>
          <span>{weeks.length} สัปดาห์{yearSpanText ? ` · ${yearSpanText}` : ""}</span>
        </div>
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          onClick={() => setViewCycleYear((y) => y + 1)}
          aria-label="Cycle Year ถัดไป"
          title="Cycle Year ถัดไป"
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
          const fullTitle = `Y${week.cycleYear} · C${week.cycle} · W${week.weekNumber} · ${week.start.toLocaleDateString(locale, { day: "numeric", month: "long" })} – ${week.end.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}`;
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
