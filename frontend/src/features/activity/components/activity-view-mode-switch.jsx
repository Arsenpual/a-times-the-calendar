import React from "react";

const VIEW_MODES = [
  { id: "day", label: "วัน" },
  { id: "week", label: "1 สัปดาห์" },
  { id: "month", label: "เดือน" },
  { id: "four-weeks", label: "Lonth" }
];

export default function ActivityViewModeSwitch({
  viewMode,
  onSelectViewMode,
  className = ""
}) {
  if (!onSelectViewMode) return null;
  const normalizedMode = viewMode === "lonth" ? "four-weeks" : viewMode;
  return (
    <div
      className={`activity-view-mode-switch${className ? ` ${className}` : ""}`}
      role="group"
      aria-label="มุมมอง Activity Mode"
    >
      {VIEW_MODES.map((option) => {
        const isActive = normalizedMode === option.id;
        return (
          <button
            key={option.id}
            type="button"
            className={isActive ? "is-active" : ""}
            aria-pressed={isActive}
            onClick={() => onSelectViewMode(option.id)}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
