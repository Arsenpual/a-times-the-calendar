import React from "react";
import ActivityViewModeSwitch from "./activity-view-mode-switch.jsx";
import ActivityAppModeSwitch from "./activity-app-mode-switch.jsx";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import ThemeToggleButton from "../../../shared/ui/theme-toggle-button.jsx";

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
  onPickCycleDate = null,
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
  const isAtMinMonth = activeYear <= 1 && activeMonth === 0;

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
          selectedDate={anchor}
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

        <div className="week-spine-view-step-group" role="group" aria-label="เปลี่ยนเดือน">
          <button
            type="button"
            disabled={isAtMinMonth}
            className={isAtMinMonth ? "is-muted" : undefined}
            onClick={() => !isAtMinMonth && onNavigate?.(-1)}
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
