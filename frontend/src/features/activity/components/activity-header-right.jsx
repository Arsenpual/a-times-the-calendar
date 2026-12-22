import React from "react";
import ActivityAppModeSwitch from "./activity-app-mode-switch.jsx";
import ThemeToggleButton from "../../../shared/ui/theme-toggle-button.jsx";

export default function ActivityHeaderRight({
  onSelectAppMode,
  lockedAppModes = [],
  cozyUnreadCount = 0,
  onAddActivity,
  stepGroupLabel,
  prevLabel,
  nextLabel,
  onPrev,
  onNext,
  prevButtonProps = null,
  nextButtonProps = null,
  isDarkTheme = false,
  onToggleTheme,
  timelineFullscreen = false,
  onToggleFullscreen,
  headerUtilities = null
}) {
  return (
    <div className="unified-header-right">
      <ActivityAppModeSwitch
        mode="activity"
        onSelectMode={onSelectAppMode}
        lockedModes={lockedAppModes}
        unreadCount={cozyUnreadCount}
      />

      <div className="activity-day-view-actions">
        <button
          type="button"
          className="activity-day-view-add-btn"
          onClick={onAddActivity}
        >
          + เพิ่มกิจกรรม
        </button>
        <div className="activity-day-view-step-group" role="group" aria-label={stepGroupLabel}>
          <button
            type="button"
            onClick={onPrev}
            aria-label={prevLabel}
            title={prevLabel}
            {...(prevButtonProps || {})}
          >
            ‹
          </button>
          <button
            type="button"
            onClick={onNext}
            aria-label={nextLabel}
            title={nextLabel}
            {...(nextButtonProps || {})}
          >
            ›
          </button>
          <ThemeToggleButton isDark={isDarkTheme} onToggle={onToggleTheme} />
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={timelineFullscreen ? "ออกจากเต็มจอ" : "แสดงปฏิทินเต็มจอ"}
            title={timelineFullscreen ? "ออกจากเต็มจอ" : "แสดงปฏิทินเต็มจอ"}
          >
            {timelineFullscreen ? "×" : "⛶"}
          </button>
        </div>
      </div>
      {headerUtilities}
    </div>
  );
}
