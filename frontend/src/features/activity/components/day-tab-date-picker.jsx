import React, { useEffect, useMemo, useRef, useState } from "react";
import { buildMonthGrid, createCalendarDate, isSameDay, toDateInputValue, weekdayShortLabels } from "../../../shared/lib/date-utils.js";

export default function DayTabDatePicker({
  initialDate,
  highlightedWeekDays = null,
  hasSelectedDate = true,
  todayKey,
  openTabKeys = [],
  language = "th",
  ariaLabel = "เลือกวันที่เพื่อเพิ่มแท็บ",
  ignoreOutsideSelector = ".activity-day-view-tab-add",
  inline = false,
  className = "",
  style,
  onPickDate,
  onClose
}) {
  const safeInitial = initialDate instanceof Date && !Number.isNaN(initialDate.getTime()) ? initialDate : new Date();
  const initialYear = safeInitial.getFullYear();
  const initialMonth = safeInitial.getMonth();
  const [viewMonth, setViewMonth] = useState(() => createCalendarDate(initialYear, initialMonth, 1));
  const [pickerMode, setPickerMode] = useState("days");
  const popoverRef = useRef(null);

  useEffect(() => {
    if (!inline) return;
    setViewMonth((current) => (
      current.getFullYear() === initialYear && current.getMonth() === initialMonth
        ? current
        : createCalendarDate(initialYear, initialMonth, 1)
    ));
  }, [inline, initialYear, initialMonth]);
  const weekdayLabels = weekdayShortLabels(language);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const openSet = useMemo(() => new Set(openTabKeys), [openTabKeys]);
  const { highlightedWeekSet, weekStartKey, weekEndKey } = useMemo(() => {
    if (!Array.isArray(highlightedWeekDays) || highlightedWeekDays.length === 0) {
      return { highlightedWeekSet: null, weekStartKey: "", weekEndKey: "" };
    }
    const keys = highlightedWeekDays
      .filter((d) => d instanceof Date && !Number.isNaN(d.getTime()))
      .map((d) => toDateInputValue(d))
      .sort();
    if (keys.length === 0) return { highlightedWeekSet: null, weekStartKey: "", weekEndKey: "" };
    return {
      highlightedWeekSet: new Set(keys),
      weekStartKey: keys[0],
      weekEndKey: keys[keys.length - 1]
    };
  }, [highlightedWeekDays]);
  const openMonthSet = useMemo(
    () => new Set(openTabKeys.map((key) => String(key).slice(0, 7))),
    [openTabKeys]
  );
  const todayMonthKey = String(todayKey || "").slice(0, 7);
  const gridDays = useMemo(() => buildMonthGrid(viewMonth), [viewMonth]);
  const monthTitle = viewMonth.toLocaleDateString(locale, { month: "long", year: "numeric" });
  const yearTitle = viewMonth.toLocaleDateString(locale, { year: "numeric" });
  const monthOptions = useMemo(() => (
    Array.from({ length: 12 }, (_, monthIndex) => {
      const sample = createCalendarDate(viewMonth.getFullYear(), monthIndex, 1);
      const monthKey = `${viewMonth.getFullYear()}-${String(monthIndex + 1).padStart(2, "0")}`;
      return {
        monthIndex,
        monthKey,
        shortLabel: sample.toLocaleDateString(locale, { month: "short" }),
        fullLabel: sample.toLocaleDateString(locale, { month: "long", year: "numeric" })
      };
    })
  ), [viewMonth, locale]);

  useEffect(() => {
    if (inline) return undefined;
    const handlePointerDown = (event) => {
      if (
        popoverRef.current &&
        !popoverRef.current.contains(event.target) &&
        (!ignoreOutsideSelector || !event.target?.closest?.(ignoreOutsideSelector))
      ) {
        onClose?.();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (pickerMode === "months") {
          setPickerMode("days");
        } else {
          onClose?.();
        }
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [inline, onClose, pickerMode, ignoreOutsideSelector]);

  const shiftMonth = (delta) => {
    setViewMonth((current) => {
      const next = createCalendarDate(current.getFullYear(), current.getMonth() + delta, 1);
      return next.getFullYear() < 1 ? createCalendarDate(1, 0, 1) : next;
    });
  };

  const shiftYear = (delta) => {
    setViewMonth((current) => createCalendarDate(Math.max(1, current.getFullYear() + delta), current.getMonth(), 1));
  };

  const handleSelectMonth = (monthIndex) => {
    setViewMonth((current) => createCalendarDate(current.getFullYear(), monthIndex, 1));
    setPickerMode("days");
  };

  return (
    <div
      ref={popoverRef}
      className={`activity-day-view-tab-popover${inline ? " is-inline" : ""}${className ? ` ${className}` : ""}`}
      style={style}
      role={inline ? "region" : "dialog"}
      aria-label={ariaLabel}
      onClick={inline ? undefined : (event) => event.stopPropagation()}
    >
      <div className="activity-day-view-tab-popover-head">
        {(() => {
          const isPrevDisabled = pickerMode === "months"
            ? viewMonth.getFullYear() <= 1
            : viewMonth.getFullYear() <= 1 && viewMonth.getMonth() === 0;
          return (
            <button
              type="button"
              disabled={isPrevDisabled}
              className={`activity-day-view-tab-popover-nav${isPrevDisabled ? " is-muted" : ""}`}
              onClick={() => {
                if (isPrevDisabled) return;
                if (pickerMode === "months") shiftYear(-1);
                else shiftMonth(-1);
              }}
              aria-label={pickerMode === "months" ? "ปีก่อนหน้า" : "เดือนก่อนหน้า"}
            >
              ‹
            </button>
          );
        })()}
        <button
          type="button"
          className={`activity-day-view-tab-popover-title${pickerMode === "months" ? " is-open" : ""}`}
          onClick={() => setPickerMode((mode) => (mode === "months" ? "days" : "months"))}
          aria-expanded={pickerMode === "months"}
          title={pickerMode === "months" ? "กลับไปเลือกวันที่" : "คลิกเพื่อเลือกเดือน"}
        >
          <span>{pickerMode === "months" ? yearTitle : monthTitle}</span>
          <span className="activity-day-view-tab-popover-caret" aria-hidden="true">
            {pickerMode === "months" ? "▴" : "▾"}
          </span>
        </button>
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          onClick={() => (pickerMode === "months" ? shiftYear(1) : shiftMonth(1))}
          aria-label={pickerMode === "months" ? "ปีถัดไป" : "เดือนถัดไป"}
        >
          ›
        </button>
      </div>

      {pickerMode === "months" ? (
        <div className="activity-day-view-tab-popover-months" role="grid" aria-label="เลือกเดือน">
          {monthOptions.map(({ monthIndex, monthKey, shortLabel, fullLabel }) => {
            const isSelectedMonth = monthIndex === viewMonth.getMonth();
            const isTodayMonth = monthKey === todayMonthKey;
            const hasOpenTab = openMonthSet.has(monthKey);
            return (
              <button
                key={monthKey}
                type="button"
                className={`activity-day-view-tab-popover-month${isTodayMonth ? " is-today" : ""}${hasOpenTab ? " is-open-tab" : ""}${isSelectedMonth ? " is-active" : ""}`}
                onClick={() => handleSelectMonth(monthIndex)}
                title={fullLabel}
                aria-pressed={isSelectedMonth}
              >
                <span>{shortLabel}</span>
                {hasOpenTab && <i className="activity-day-view-tab-popover-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      ) : (
        <>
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
              const isSelected = hasSelectedDate && isSameDay(cellDate, safeInitial);
              const isInWeek = Boolean(highlightedWeekSet?.has(key));
              const isWeekStart = isInWeek && key === weekStartKey;
              const isWeekEnd = isInWeek && key === weekEndKey;

              if (!isCurrentMonth) {
                return <span key={key} className="activity-day-view-tab-popover-blank" aria-hidden="true" />;
              }

              return (
                <button
                  key={key}
                  type="button"
                  className={`activity-day-view-tab-popover-day${isInWeek ? " is-in-week" : ""}${isWeekStart ? " is-week-start" : ""}${isWeekEnd ? " is-week-end" : ""}${isToday ? " is-today" : ""}${isAlreadyOpen ? " is-open-tab" : ""}${isSelected ? " is-active" : ""}`}
                  onClick={() => onPickDate?.(key)}
                  title={cellDate.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                >
                  <span>{cellDate.getDate()}</span>
                  {isAlreadyOpen && <i className="activity-day-view-tab-popover-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
