import React, { useEffect, useMemo, useRef, useState } from "react";
import { weekdayShortLabels } from "../../../shared/lib/date-utils.js";
import {
  CYCLES_PER_YEAR,
  buildBase0CycleGrid,
  buildBase0CycleYearSummary,
  getCycleYearFromDate
} from "../../../shared/lib/cycle-year-engine.js";

function toJsDate({ year, month, day }) {
  const d = new Date(0);
  d.setFullYear(year, month - 1, day);
  d.setHours(0, 0, 0, 0);
  return d;
}

function getYearPageStart(year) {
  return Math.floor(Math.max(0, year - 1) / 12) * 12 + 1;
}

export default function CycleYearDatePicker({
  selectedDate,
  highlightedWeekDays = null,
  today = new Date(),
  language = "th",
  ignoreOutsideSelector = ".cycle-year-picker-trigger",
  inline = false,
  className = "",
  style,
  onPickDate,
  onClose
}) {
  const safeSelected = selectedDate instanceof Date && !Number.isNaN(selectedDate.getTime()) ? selectedDate : new Date();
  const selectedInfo = useMemo(() => getCycleYearFromDate(safeSelected), [safeSelected]);
  const todayInfo = useMemo(() => getCycleYearFromDate(today), [today]);
  const { highlightedDayIndexSet, minWeekDayIndex, maxWeekDayIndex } = useMemo(() => {
    if (!Array.isArray(highlightedWeekDays) || highlightedWeekDays.length === 0) {
      return { highlightedDayIndexSet: null, minWeekDayIndex: -1, maxWeekDayIndex: -1 };
    }
    const indices = highlightedWeekDays
      .filter((d) => d instanceof Date && !Number.isNaN(d.getTime()))
      .map((d) => getCycleYearFromDate(d).dayIndex)
      .filter((idx) => Number.isFinite(idx))
      .sort((a, b) => a - b);
    if (indices.length === 0) {
      return { highlightedDayIndexSet: null, minWeekDayIndex: -1, maxWeekDayIndex: -1 };
    }
    return {
      highlightedDayIndexSet: new Set(indices),
      minWeekDayIndex: indices[0],
      maxWeekDayIndex: indices[indices.length - 1]
    };
  }, [highlightedWeekDays]);

  const [viewCursor, setViewCursor] = useState(() => ({
    cycleYear: selectedInfo.cycleYear,
    cycle: selectedInfo.cycle
  }));
  const [yearPageStart, setYearPageStart] = useState(() => getYearPageStart(selectedInfo.cycleYear));
  const [yearJumpDraft, setYearJumpDraft] = useState(() => String(selectedInfo.cycleYear));
  const [pickerMode, setPickerMode] = useState("days"); // "days" | "cycles" | "years"
  const popoverRef = useRef(null);
  const weekdayLabels = weekdayShortLabels(language);

  const yearOptions = useMemo(
    () => Array.from({ length: 12 }, (_, idx) => yearPageStart + idx),
    [yearPageStart]
  );

  const grid = useMemo(
    () => buildBase0CycleGrid(viewCursor.cycleYear, viewCursor.cycle),
    [viewCursor.cycleYear, viewCursor.cycle]
  );
  const yearSummary = useMemo(
    () => buildBase0CycleYearSummary(viewCursor.cycleYear),
    [viewCursor.cycleYear]
  );

  useEffect(() => {
    if (!inline) return;
    setViewCursor((current) => (
      current.cycleYear === selectedInfo.cycleYear && current.cycle === selectedInfo.cycle
        ? current
        : { cycleYear: selectedInfo.cycleYear, cycle: selectedInfo.cycle }
    ));
  }, [inline, selectedInfo.cycleYear, selectedInfo.cycle]);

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
        if (pickerMode === "years") {
          setPickerMode("cycles");
        } else if (pickerMode === "cycles") {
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

  const shiftCycle = (delta) => {
    setViewCursor((current) => {
      const linear = (current.cycleYear - 1) * CYCLES_PER_YEAR + (current.cycle - 1);
      const next = Math.max(0, linear + delta);
      return {
        cycleYear: Math.floor(next / CYCLES_PER_YEAR) + 1,
        cycle: (next % CYCLES_PER_YEAR) + 1
      };
    });
  };

  const shiftYear = (delta) => {
    setViewCursor((current) => {
      const nextYear = Math.max(1, current.cycleYear + delta);
      setYearPageStart(getYearPageStart(nextYear));
      setYearJumpDraft(String(nextYear));
      return { cycleYear: nextYear, cycle: current.cycle };
    });
  };

  const shiftYearPage = (deltaPages) => {
    setYearPageStart((current) => Math.max(1, current + deltaPages * 12));
  };

  const handleSelectYear = (year) => {
    const safeYear = Math.max(1, Math.floor(Number(year) || 1));
    setViewCursor((current) => ({ cycleYear: safeYear, cycle: current.cycle }));
    setYearPageStart(getYearPageStart(safeYear));
    setYearJumpDraft(String(safeYear));
    setPickerMode("cycles");
  };

  const handleSelectCycle = (cycle) => {
    setViewCursor((current) => ({ cycleYear: current.cycleYear, cycle }));
    setPickerMode("days");
  };

  const handleTitleClick = () => {
    if (pickerMode === "days") {
      setPickerMode("cycles");
    } else if (pickerMode === "cycles") {
      setYearPageStart(getYearPageStart(viewCursor.cycleYear));
      setYearJumpDraft(String(viewCursor.cycleYear));
      setPickerMode("years");
    } else {
      setPickerMode("cycles");
    }
  };

  const handlePickCell = (cell) => {
    if (cell.locked) return;
    onPickDate?.(toJsDate(cell.gregorian), cell);
    onClose?.();
  };

  return (
    <div
      ref={popoverRef}
      className={`activity-day-view-tab-popover cycle-year-picker-popover is-monochrome${inline ? " is-inline" : ""}${className ? ` ${className}` : ""}`}
      style={style}
      role={inline ? "region" : "dialog"}
      aria-label="เลือกวัน Cycle / Year"
      onClick={inline ? undefined : (event) => event.stopPropagation()}
    >
      <div className="activity-day-view-tab-popover-head">
        {(() => {
          const isPrevDisabled = pickerMode === "years"
            ? yearPageStart <= 1
            : pickerMode === "cycles"
              ? viewCursor.cycleYear <= 1
              : viewCursor.cycleYear <= 1 && viewCursor.cycle <= 1;
          return (
            <button
              type="button"
              disabled={isPrevDisabled}
              className={`activity-day-view-tab-popover-nav${isPrevDisabled ? " is-muted" : ""}`}
              onClick={() => {
                if (isPrevDisabled) return;
                if (pickerMode === "years") shiftYearPage(-1);
                else if (pickerMode === "cycles") shiftYear(-1);
                else shiftCycle(-1);
              }}
              aria-label={
                pickerMode === "years"
                  ? "12 Cycle Year ก่อนหน้า"
                  : pickerMode === "cycles"
                    ? "Cycle Year ก่อนหน้า"
                    : "Cycle ก่อนหน้า"
              }
            >
              ‹
            </button>
          );
        })()}
        <button
          type="button"
          className={`activity-day-view-tab-popover-title${pickerMode !== "days" ? " is-open" : ""}`}
          onClick={handleTitleClick}
          aria-expanded={pickerMode !== "days"}
          title={
            pickerMode === "years"
              ? "กลับไปเลือก Cycle (C1–C13)"
              : pickerMode === "cycles"
                ? "คลิกเพื่อเลือกหลาย Cycle Year"
                : "คลิกเพื่อเลือก Cycle (C1–C13)"
          }
        >
          <span>
            {pickerMode === "years"
              ? `Y${yearPageStart} – Y${yearPageStart + 11}`
              : pickerMode === "cycles"
                ? `Year ${viewCursor.cycleYear}`
                : `Y${viewCursor.cycleYear} · C${viewCursor.cycle}`}
          </span>
          <span className="activity-day-view-tab-popover-caret" aria-hidden="true">
            {pickerMode === "years" ? "▴" : "▾"}
          </span>
        </button>
        <button
          type="button"
          className="activity-day-view-tab-popover-nav"
          onClick={() => {
            if (pickerMode === "years") shiftYearPage(1);
            else if (pickerMode === "cycles") shiftYear(1);
            else shiftCycle(1);
          }}
          aria-label={
            pickerMode === "years"
              ? "12 Cycle Year ถัดไป"
              : pickerMode === "cycles"
                ? "Cycle Year ถัดไป"
                : "Cycle ถัดไป"
          }
        >
          ›
        </button>
      </div>

      {pickerMode === "years" ? (
        <div className="cycle-year-picker-years-pane">
          <div className="cycle-year-picker-year-jump">
            <button
              type="button"
              className="cycle-year-picker-preset-btn"
              onClick={() => handleSelectYear(1)}
              title="ไปยัง Year 1 (สัปดาห์แรกตั้งต้น)"
            >
              Y1
            </button>
            <form
              className="cycle-year-picker-jump-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (yearJumpDraft.trim() === "") return;
                handleSelectYear(yearJumpDraft);
              }}
            >
              <input
                type="number"
                min="1"
                step="1"
                value={yearJumpDraft}
                onChange={(event) => setYearJumpDraft(event.target.value)}
                aria-label="ระบุ Cycle Year"
                placeholder="Year..."
              />
              <button type="submit">ไป</button>
            </form>
          </div>
          <div className="activity-day-view-tab-popover-months" role="grid" aria-label="เลือก Cycle Year">
            {yearOptions.map((year) => {
              const isSelectedYear = year === viewCursor.cycleYear;
              const isTodayYear = year === todayInfo.cycleYear;
              const summary = buildBase0CycleYearSummary(year);
              return (
                <button
                  key={year}
                  type="button"
                  className={`activity-day-view-tab-popover-month${isTodayYear ? " is-today" : ""}${isSelectedYear ? " is-active" : ""}`}
                  onClick={() => handleSelectYear(year)}
                  title={`Year ${year} (${summary.startIso} – ${summary.endIso})`}
                  aria-pressed={isSelectedYear}
                >
                  <span>Y{year}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : pickerMode === "cycles" ? (
        <div className="activity-day-view-tab-popover-months" role="grid" aria-label="เลือก Cycle (C1–C13)">
          {yearSummary.cycles.map((c) => {
            const isSelectedCycle = c.cycle === viewCursor.cycle;
            const isTodayCycle = c.cycleYear === todayInfo.cycleYear && c.cycle === todayInfo.cycle;
            return (
              <button
                key={c.cycle}
                type="button"
                className={`activity-day-view-tab-popover-month${isTodayCycle ? " is-today" : ""}${isSelectedCycle ? " is-active" : ""}`}
                onClick={() => handleSelectCycle(c.cycle)}
                title={`Year ${c.cycleYear} · Cycle ${c.cycle} (${c.startIso} – ${c.endIso})`}
                aria-pressed={isSelectedCycle}
              >
                <span>C{c.cycle}</span>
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
            {grid.weeks.flatMap((week) =>
              week.days.map((cell) => {
                const isToday = cell.dayIndex === todayInfo.dayIndex;
                const isSelected = cell.dayIndex === selectedInfo.dayIndex;
                const isInWeek = Boolean(highlightedDayIndexSet?.has(cell.dayIndex));
                const isWeekStart = isInWeek && cell.dayIndex === minWeekDayIndex;
                const isWeekEnd = isInWeek && cell.dayIndex === maxWeekDayIndex;
                return (
                  <button
                    key={cell.dayIndex}
                    type="button"
                    disabled={cell.locked}
                    className={`activity-day-view-tab-popover-day${isInWeek ? " is-in-week" : ""}${isWeekStart ? " is-week-start" : ""}${isWeekEnd ? " is-week-end" : ""}${isToday ? " is-today" : ""}${isSelected ? " is-active" : ""}${cell.locked ? " is-locked" : ""}`}
                    onClick={() => handlePickCell(cell)}
                    title={
                      cell.locked
                        ? "First (0) — รหัส F (ล็อก)"
                        : `Y${cell.cycleYear} · C${cell.cycle} · D${cell.dayOfCycle} (${cell.displayLabel})`
                    }
                  >
                    <span>{cell.displayDay ?? (cell.locked ? "F" : cell.dayOfCycle)}</span>
                  </button>
                );
              })
            )}
          </div>
        </>
      )}

      <div className="cycle-year-picker-footer">
        <span className="cycle-year-picker-range">
          {yearSummary.cycles[viewCursor.cycle - 1]?.startIso} – {yearSummary.cycles[viewCursor.cycle - 1]?.endIso}
        </span>
      </div>
    </div>
  );
}
