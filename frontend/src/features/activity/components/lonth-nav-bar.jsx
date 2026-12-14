import React, { useMemo } from "react";
import { formatLonthRange, getYearCycle } from "../../../shared/lib/date-utils.js";
import ActivityViewModeSwitch from "./activity-view-mode-switch.jsx";
import ActivityAppModeSwitch from "./activity-app-mode-switch.jsx";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import ThemeToggleButton from "../../../shared/ui/theme-toggle-button.jsx";

/**
 * Top navigation header for Lonth view (TIMES-CAL-001):
 * Mirrors Week and Month view's .week-spine-view-header.
 */
export default function LonthNavBar({
  activeDate,
  today: todayProp,
  totalCount = 0,
  timelineFullscreen = false,
  onToggleFullscreen,
  onNavigate,
  onSelectDate,
  onPickCycleDate = null,
  onAddActivity,
  viewMode = "four-weeks",
  onSelectViewMode = null,
  onSelectAppMode = null,
  cozyUnreadCount = 0,
  headerUtilities = null,
  language = "th",
  isDarkTheme = false,
  onToggleTheme = null
}) {
  const safeDate = activeDate instanceof Date && !Number.isNaN(activeDate.getTime()) ? activeDate : new Date();
  const today = todayProp instanceof Date && !Number.isNaN(todayProp.getTime()) ? todayProp : new Date();
  const activeCycle = useMemo(() => getYearCycle(safeDate), [safeDate]);
  const todayCycle = useMemo(() => getYearCycle(today), [today]);
  const isCurrentLonth = activeCycle.cycleYear === todayCycle.cycleYear && activeCycle.cycle === todayCycle.cycle;
  const isAtMinCycle = activeCycle.cycleYear <= 1 && activeCycle.cycle <= 1;
  const rangeLabel = formatLonthRange({ startDate: activeCycle.start, endDate: activeCycle.end }, language);

  return (
    <header className="lonth-nav-bar lonth-view-header" aria-label="แถบนำทาง Cycle Year">
      <div className="unified-header-left">
        <BrandWordmark className="app-logo" textOnly monochrome />
        <div className="week-spine-view-heading">
          <div className={`week-spine-view-date-badge${isCurrentLonth ? " is-today" : ""}`}>
            <span className="week-spine-view-badge-kicker">C</span>
            <span className="week-spine-view-date-num">{activeCycle.cycle}</span>
          </div>
          <div className="week-spine-view-date-meta">
            <div className="week-spine-view-date-title-row">
              <h2>Year {activeCycle.cycleYear} · Cycle {activeCycle.cycle}</h2>
              <button
                type="button"
                className={`week-spine-view-today-pill${isCurrentLonth ? " is-today" : ""}`}
                onClick={() => onSelectDate?.(todayCycle.start)}
                aria-current={isCurrentLonth ? "date" : undefined}
                title={isCurrentLonth ? "Cycle ปัจจุบัน" : "กลับไปยัง Cycle ปัจจุบัน"}
              >
                Cycle นี้
              </button>
              <span className="week-spine-view-count">{totalCount} กิจกรรม</span>
            </div>
            <p>{rangeLabel} · 28 วัน (13 Cycle/ปี)</p>
          </div>
        </div>
      </div>

      <div className="unified-header-center">
        <ActivityViewModeSwitch
          viewMode={viewMode}
          onSelectViewMode={onSelectViewMode}
          selectedDate={safeDate}
          onPickCycleDate={onPickCycleDate}
        />
      </div>

      <div className="unified-header-right">
        <ActivityAppModeSwitch
          mode="activity"
          onSelectMode={onSelectAppMode}
          unreadCount={cozyUnreadCount}
        />

        <div className="week-spine-view-actions">
        {onAddActivity && (
          <button
            type="button"
            className="week-spine-view-add-btn"
            onClick={onAddActivity}
          >
            + เพิ่มกิจกรรม
          </button>
        )}

        <div className="week-spine-view-step-group" role="group" aria-label="เปลี่ยน Lonth">
          <button
            type="button"
            disabled={isAtMinCycle}
            className={isAtMinCycle ? "is-muted" : undefined}
            onClick={() => !isAtMinCycle && onNavigate?.(-1)}
            aria-label="Lonth ก่อนหน้า"
            title="Lonth ก่อนหน้า"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.(1)}
            aria-label="Lonth ถัดไป"
            title="Lonth ถัดไป"
          >
            ›
          </button>
          {onToggleTheme && (
            <ThemeToggleButton isDark={isDarkTheme} onToggle={onToggleTheme} />
          )}
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-label={timelineFullscreen ? "ออกจากเต็มจอ" : "แสดงปฏิทินเต็มจอ"}
              title={timelineFullscreen ? "ออกจากเต็มจอ" : "แสดงปฏิทินเต็มจอ"}
            >
              {timelineFullscreen ? "×" : "⛶"}
            </button>
          )}
        </div>
      </div>
      {headerUtilities}
      </div>
    </header>
  );
}
