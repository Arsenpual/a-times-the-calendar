import React from "react";
import { isSameDay, weekdayShortLabels } from "../../../shared/lib/date-utils.js";

/**
 * Bottom navigation strip for Day view:
 * Uses the same .lonth-nav-bar layout primitives as WeekNavBar, MonthNavBar, and LonthNavBar.
 */
export default function DayNavBar({
  activeDay,
  weekStart,
  weekEnd,
  weekDays = [],
  today = new Date(),
  language = "th",
  onSelectDay,
  onGoToday,
  onNavigateDay
}) {
  const labels = weekdayShortLabels(language);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const dayTitle = activeDay.toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric"
  });

  return (
    <nav className="lonth-nav-bar day-nav-bar" aria-label="แถบนำทางรายวัน">
      <div className="lonth-nav-controls header-calendar-tools">
        <button
          type="button"
          className="lonth-nav-arrow"
          onClick={() => onNavigateDay?.(-1)}
          aria-label="วันก่อนหน้า"
          title="วันก่อนหน้า"
        >
          ‹
        </button>

        <h1 className="app-title lonth-nav-current-badge day-nav-badge">
          <strong className="app-title-date">{dayTitle}</strong>
          <small className="app-title-period">รายวัน</small>
        </h1>

        <button
          type="button"
          className="lonth-nav-arrow"
          onClick={() => onNavigateDay?.(1)}
          aria-label="วันถัดไป"
          title="วันถัดไป"
        >
          ›
        </button>

        <button
          type="button"
          className="lonth-pill month-nav-today-btn"
          onClick={onGoToday}
          title="ไปยังวันนี้"
        >
          วันนี้
        </button>
      </div>

      {weekDays.length > 0 && (
        <div className="lonth-pill-strip" role="tablist" aria-label="เลือกวันในสัปดาห์นี้">
          {weekDays.map((day) => {
            const isOutsideYear = (weekStart && day < weekStart) || (weekEnd && day > weekEnd);
            const isSelected = isSameDay(day, activeDay);
            const isToday = isSameDay(day, today);
            return (
              <button
                key={day.toISOString()}
                type="button"
                role="tab"
                disabled={isOutsideYear}
                aria-selected={Boolean(isSelected)}
                aria-current={isToday ? "date" : undefined}
                className={`lonth-pill week-nav-day-pill${isSelected ? " is-active" : ""}${isToday ? " is-today" : ""}${isOutsideYear ? " is-outside" : ""}`}
                onClick={() => onSelectDay?.(day)}
                title={
                  isOutsideYear
                    ? "อยู่นอกปีปฏิทิน"
                    : day.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "short" })
                }
              >
                <span>{labels[day.getDay()]}</span>
                {!isOutsideYear && <span>{day.getDate()}</span>}
              </button>
            );
          })}
        </div>
      )}
    </nav>
  );
}
