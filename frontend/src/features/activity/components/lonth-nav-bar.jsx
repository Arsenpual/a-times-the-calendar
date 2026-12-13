import React, { useMemo } from "react";
import { findLonthByDate, formatLonthRange } from "../../../shared/lib/date-utils.js";
import ActivityViewModeSwitch from "./activity-view-mode-switch.jsx";
import ActivityAppModeSwitch from "./activity-app-mode-switch.jsx";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";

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
            <button
              type="button"
              className={`activity-day-view-theme-toggle${isDarkTheme ? " is-dark" : ""}`}
              onClick={onToggleTheme}
              aria-pressed={isDarkTheme}
              aria-label={isDarkTheme ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              title={isDarkTheme ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
            >
              {isDarkTheme ? (
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <circle cx="12" cy="12" r="4" />
                  <path d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20.2 14.3A8.2 8.2 0 0 1 9.7 3.8a8.2 8.2 0 1 0 10.5 10.5Z" />
                </svg>
              )}
            </button>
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
