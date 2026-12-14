import React, { useMemo } from "react";
import { weekdayShortLabels } from "../../../shared/lib/date-utils.js";
import {
  buildBase0CycleGrid,
  buildBase0CycleYearSummary,
  getCycleYearFromDate
} from "../../../shared/lib/cycle-year-engine.js";

function CycleReadOnlyGrid({ title, subtitle, grid, highlightDayIndex = null, highlightLabel = "", weekdayLabels }) {
  const firstWeekday = grid.weeks[0]?.days[0]?.weekday ?? 0;
  const isSingleDayOrigin = grid.dayCount === 1;
  const headerWeekdays = isSingleDayOrigin
    ? [{ label: weekdayLabels[0], weekday: 0 }]
    : Array.from({ length: 7 }, (_, idx) => {
        const weekday = (firstWeekday + idx) % 7;
        return { label: weekdayLabels[weekday], weekday };
      });
  return (
    <article className="cycle-zero-card" aria-label={title}>
      <header className="cycle-zero-card-header">
        <div>
          <h3>{title}</h3>
          <p>{subtitle}</p>
        </div>
        <span className="cycle-zero-badge">
          {isSingleDayOrigin
            ? "CY0 · C0 · D0 (1 วัน)"
            : `CY${grid.cycleYear} · C${grid.cycle} · D1–D28`}
        </span>
      </header>

      <div
        className={`cycle-zero-weekdays${isSingleDayOrigin ? " is-single-day" : ""}`}
        aria-hidden="true"
      >
        {headerWeekdays.map(({ label, weekday }) => (
          <div
            key={label}
            className={`cycle-zero-weekday${weekday === 0 || weekday === 6 ? " is-weekend" : ""}`}
          >
            <span>{label}</span>
            <small>{weekday}</small>
          </div>
        ))}
      </div>

      <div className="cycle-zero-grid">
        {grid.weeks.map((week) => (
          <div className={`cycle-zero-week-row${isSingleDayOrigin ? " is-single-day" : ""}`} key={week.weekIndex}>
            {week.days.map((cell) => {
              const isHighlighted = highlightDayIndex !== null && cell.dayIndex === highlightDayIndex;
              const isEpochZero = cell.dayIndex === 0;
              return (
                <div
                  key={cell.dayIndex}
                  className={`cycle-zero-cell${isHighlighted ? " is-highlighted" : ""}${isEpochZero ? " is-epoch" : ""}`}
                >
                  <div className="cycle-zero-cell-top">
                    <strong className="cycle-zero-day-num">{cell.code || `D${cell.dayOfCycle}`}</strong>
                    {(isHighlighted || isEpochZero) && (
                      <span className="cycle-zero-cell-tag">
                        {isEpochZero ? "First" : highlightLabel}
                      </span>
                    )}
                  </div>
                  <div className="cycle-zero-cell-meta">
                    <span className="cycle-zero-iso">{cell.displayLabel || cell.isoDate}</span>
                    <small className="cycle-zero-index">#{cell.dayIndex.toLocaleString()}</small>
                  </div>
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </article>
  );
}

/**
 * Pure read-only Base-0 Cycle Year showcase (Year 0, Cycle 0, Day 0).
 * Strictly non-interactive: no clickable controls or handlers inside.
 */
export default function CycleZeroView({ today = new Date(), language = "th" }) {
  const weekdayLabels = useMemo(() => weekdayShortLabels(language), [language]);
  const todayInfo = useMemo(() => getCycleYearFromDate(today), [
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  ]);
  const epochGrid = useMemo(() => buildBase0CycleGrid(1, 1), []);
  const currentGrid = useMemo(
    () => buildBase0CycleGrid(todayInfo.cycleYear, todayInfo.cycle),
    [todayInfo.cycleYear, todayInfo.cycle]
  );
  const yearSummary = useMemo(
    () => buildBase0CycleYearSummary(todayInfo.cycleYear),
    [todayInfo.cycleYear]
  );

  return (
    <section
      className="cycle-zero-readonly"
      aria-label="ปฏิทิน Cycle Year ระบบฐาน 0 (ดูอย่างเดียว)"
      aria-readonly="true"
    >
      <header className="cycle-zero-hero">
        <div className="cycle-zero-hero-main">
          <span className="cycle-zero-kicker">CYCLE YEAR · SYSTEM SPEC (READ-ONLY)</span>
          <h2>
            CY{todayInfo.cycleYear} · C{todayInfo.cycle} · D{todayInfo.dayOfCycle}
          </h2>
          <p>
            สัปดาห์แรกมี 7 วัน (0, 1, 2, 3, 4, 5, 6) · วันที่ 0 ผูกรหัส F (First) และล็อกไว้ ไม่เชื่อมโยงกับเลข 1 · 13 Cycle (C1–C13) × 28 วัน = 364 วัน/ปี
          </p>
        </div>
        <dl className="cycle-zero-stats">
          <div>
            <dt>Day Index</dt>
            <dd>{todayInfo.dayIndex.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Weekday (0–6)</dt>
            <dd>{todayInfo.weekday} ({weekdayLabels[todayInfo.weekday]})</dd>
          </div>
          <div>
            <dt>Day of Year (0–363)</dt>
            <dd>{todayInfo.dayOfYear}</dd>
          </div>
        </dl>
      </header>

      <div className="cycle-zero-boards">
        <CycleReadOnlyGrid
          title="สัปดาห์แรกตั้งต้น — F (0), 1, 2, 3, 4, 5, 6"
          subtitle="วันที่ 0 ผูกกับรหัส F (First) ล็อกไว้ ไม่เชื่อมโยงกับเลข 1 · วันถัดไปคือ 1–6 มกราคม ค.ศ. 1"
          grid={epochGrid}
          highlightDayIndex={0}
          highlightLabel="First"
          weekdayLabels={weekdayLabels}
        />

        <CycleReadOnlyGrid
          title={`รอบปัจจุบัน — CY${todayInfo.cycleYear} · C${todayInfo.cycle}`}
          subtitle={`แสดงตำแหน่งวันนี้ (${todayInfo.gregorian.year}-${String(todayInfo.gregorian.month).padStart(2, "0")}-${String(todayInfo.gregorian.day).padStart(2, "0")})`}
          grid={currentGrid}
          highlightDayIndex={todayInfo.dayIndex}
          highlightLabel="วันนี้"
          weekdayLabels={weekdayLabels}
        />
      </div>

      <article className="cycle-zero-card cycle-zero-year-strip-card" aria-label={`โครงสร้าง 13 Cycle ของ CY${todayInfo.cycleYear}`}>
        <header className="cycle-zero-card-header">
          <div>
            <h3>โครงสร้าง 13 Cycle ตลอดปี — CY{todayInfo.cycleYear} ({yearSummary.totalDays} วันถ้วน)</h3>
            <p>
              เริ่ม {yearSummary.startIso} → จบ {yearSummary.endIso} (ไม่จบปีพร้อม 31 ธ.ค. ของปฏิทินเกรกอเรียน)
            </p>
          </div>
          <span className="cycle-zero-badge">C1–C13 · 13 × 28 = 364 วัน</span>
        </header>
        <div className="cycle-zero-year-cycles">
          {yearSummary.cycles.map((c) => {
            const isCurrent = c.cycle === todayInfo.cycle;
            return (
              <div
                key={c.cycle}
                className={`cycle-zero-year-cycle-item${isCurrent ? " is-current" : ""}`}
              >
                <div className="cycle-zero-year-cycle-top">
                  <strong>C{c.cycle}</strong>
                  <span>28 วัน</span>
                </div>
                <small>{c.startIso} – {c.endIso}</small>
              </div>
            );
          })}
        </div>
      </article>
    </section>
  );
}
