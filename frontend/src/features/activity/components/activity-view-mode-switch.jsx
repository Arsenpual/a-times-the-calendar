import React, { useEffect, useRef, useState } from "react";
import "../styles/activity-view-mode-switch.css";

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
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!onSelectViewMode) return null;
  const normalizedMode = viewMode === "lonth" ? "four-weeks" : viewMode;
  const activeOption = VIEW_MODES.find((option) => option.id === normalizedMode) || VIEW_MODES[1];

  return (
    <div
      ref={containerRef}
      className={`activity-view-mode-switch${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className="activity-view-mode-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`มุมมอง Activity Mode: ${activeOption.label}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg className="activity-view-mode-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="17" rx="3" />
          <path d="M8 2v4M16 2v4M3 10h18" />
        </svg>
        <span>{activeOption.label}</span>
        <svg className="activity-view-mode-trigger-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          className="activity-view-mode-menu"
          role="listbox"
          aria-label="มุมมอง Activity Mode"
        >
          {VIEW_MODES.map((option) => {
            const isActive = normalizedMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`activity-view-mode-option${isActive ? " is-active" : ""}`}
                onClick={() => {
                  onSelectViewMode(option.id);
                  setOpen(false);
                }}
              >
                <span>{option.label}</span>
                {isActive && (
                  <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12 5 5L20 7" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
