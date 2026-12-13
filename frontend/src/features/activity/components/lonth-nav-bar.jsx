import React, { useMemo } from "react";
import { findLonthByDate, formatLonthRange } from "../../../shared/lib/date-utils.js";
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
  const activeLonth = useMemo(() => findLonthByDate(safeDate), [safeDate]);
  const todayLonth = useMemo(() => findLonthByDate(today), [today]);
  const isCurrentLonth = activeLonth.year === todayLonth.year && activeLonth.id === todayLonth.id;
  const lonthNumber = activeLonth.id.replace(/^L/i, "");
  const rangeLabel = formatLonthRange(activeLonth, language);

  return (
    <header className="lonth-nav-bar lonth-view-header" aria-label="แถบนำทาง Lonth">
      <div className="unified-header-left">
        <BrandWordmark className="app-logo" textOnly monochrome />
        <div className="week-spine-view-heading">
          <div className={`week-spine-view-date-badge${isCurrentLonth ? " is-today" : ""}`}>
            <span className="week-spine-view-badge-kicker">L</span>
            <span className="week-spine-view-date-num">{lonthNumber}</span>
          </div>
          <div className="week-spine-view-date-meta">
            <div className="week-spine-view-date-title-row">
              <h2>Lonth {activeLonth.id}</h2>
              <button
                type="button"
                className={`week-spine-view-today-pill${isCurrentLonth ? " is-today" : ""}`}
                onClick={() => onSelectDate?.(todayLonth.startDate)}
                aria-current={isCurrentLonth ? "date" : undefined}
                title={isCurrentLonth ? "Lonth ปัจจุบัน" : "กลับไปยัง Lonth ปัจจุบัน"}
              >
                Lonth นี้
              </button>
              <span className="week-spine-view-count">{totalCount} กิจกรรม</span>
            </div>
            <p>{rangeLabel} · {activeLonth.dayCount} วัน</p>
          </div>
        </div>
      </div>

      <div className="unified-header-center">
        <ActivityViewModeSwitch
          viewMode={viewMode}
          onSelectViewMode={onSelectViewMode}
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
            onClick={() => onNavigate?.(-1)}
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
