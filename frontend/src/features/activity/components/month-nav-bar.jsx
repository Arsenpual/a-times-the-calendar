import React from "react";
import ActivityViewModeSwitch from "./activity-view-mode-switch.jsx";
import ActivityAppModeSwitch from "./activity-app-mode-switch.jsx";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";

/**
 * Top navigation header for standard Month view:
 * Mirrors Week view's .week-spine-view-header.
 */
export default function MonthNavBar({
  activeDate,
  today: todayProp,
  totalCount = 0,
  timelineFullscreen = false,
  onToggleFullscreen,
  onNavigate,
  onSelectDate,
  onAddActivity,
  viewMode = "month",
  onSelectViewMode = null,
  onSelectAppMode = null,
  cozyUnreadCount = 0,
  headerUtilities = null,
  language = "th",
  isDarkTheme = false,
  onToggleTheme = null
}) {
  const anchor = activeDate instanceof Date ? activeDate : new Date(activeDate || Date.now());
  const activeYear = anchor.getFullYear();
  const activeMonth = anchor.getMonth();
  const today = todayProp instanceof Date ? todayProp : new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth();
  const isCurrentMonth = activeYear === currentYear && activeMonth === currentMonth;

  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";
  const activeMonthName = anchor.toLocaleDateString(locale, { month: "long" });
  const lastDayOfMonth = new Date(activeYear, activeMonth + 1, 0).getDate();
  const monthRangeText = `1–${lastDayOfMonth} ${anchor.toLocaleDateString(locale, { month: "long", year: "numeric" })}`;

  return (
    <header className="lonth-nav-bar month-nav-bar" aria-label="แถบนำทางรายเดือน">
      <div className="unified-header-left">
        <BrandWordmark className="app-logo" textOnly monochrome />
        <div className="week-spine-view-heading">
          <div className={`week-spine-view-date-badge${isCurrentMonth ? " is-today" : ""}`}>
            <span className="week-spine-view-badge-kicker">M</span>
            <span className="week-spine-view-date-num">{activeMonth + 1}</span>
          </div>
          <div className="week-spine-view-date-meta">
            <div className="week-spine-view-date-title-row">
              <h2>{activeMonthName}</h2>
              <button
                type="button"
                className={`week-spine-view-today-pill${isCurrentMonth ? " is-today" : ""}`}
                onClick={() => onSelectDate?.(new Date(currentYear, currentMonth, 1))}
                aria-current={isCurrentMonth ? "date" : undefined}
                title={isCurrentMonth ? "เดือนปัจจุบัน" : "กลับไปยังเดือนปัจจุบัน"}
              >
                เดือนนี้
              </button>
              <span className="week-spine-view-count">{totalCount} กิจกรรม</span>
            </div>
            <p>{monthRangeText}</p>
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

        <div className="week-spine-view-step-group" role="group" aria-label="เปลี่ยนเดือน">
          <button
            type="button"
            onClick={() => onNavigate?.(-1)}
            aria-label="เดือนก่อนหน้า"
            title="เดือนก่อนหน้า"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={() => onNavigate?.(1)}
            aria-label="เดือนถัดไป"
            title="เดือนถัดไป"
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
