import React, { useEffect, useRef, useState } from "react";
import "../styles/activity-view-mode-switch.css";

const APP_MODES = [
  { id: "activity", label: "Activity" },
  { id: "reminder", label: "Reminder" },
  { id: "cozy", label: "Cozy Desk" }
];

function ModeIcon({ name }) {
  const paths = {
    activity: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M8 3v4m8-4v4M4 10h16m-12 4h3m2 3h3" /></>,
    reminder: <><path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" /></>,
    cozy: <><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" /></>,
  };
  return (
    <svg className="activity-view-mode-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export default function ActivityAppModeSwitch({
  mode = "activity",
  onSelectMode,
  unreadCount = 0,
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

  if (!onSelectMode) return null;
  const activeOption = APP_MODES.find((option) => option.id === mode) || APP_MODES[0];

  return (
    <div
      ref={containerRef}
      className={`activity-view-mode-switch activity-app-mode-switch${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className="activity-view-mode-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`สลับโหมดหลัก: ${activeOption.label}${unreadCount > 0 ? ` (Cozy Desk มี ${unreadCount} ข้อความที่ยังไม่อ่าน)` : ""}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <ModeIcon name={activeOption.id} />
        <span>{activeOption.label}</span>
        {unreadCount > 0 && (
          <span className="activity-app-mode-unread" aria-hidden="true">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
        <svg className="activity-view-mode-trigger-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          className="activity-view-mode-menu"
          role="listbox"
          aria-label="สลับโหมดหลัก"
        >
          {APP_MODES.map((option) => {
            const isActive = mode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={isActive}
                aria-label={option.id === "cozy" && unreadCount > 0 ? `Cozy Desk มี ${unreadCount} ข้อความที่ยังไม่อ่าน` : undefined}
                className={`activity-view-mode-option${isActive ? " is-active" : ""}`}
                onClick={() => {
                  onSelectMode(option.id);
                  setOpen(false);
                }}
              >
                <span className="activity-app-mode-option-main">
                  <ModeIcon name={option.id} />
                  <span>{option.label}</span>
                  {option.id === "cozy" && unreadCount > 0 && (
                    <span className="activity-app-mode-unread" aria-hidden="true">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </span>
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
