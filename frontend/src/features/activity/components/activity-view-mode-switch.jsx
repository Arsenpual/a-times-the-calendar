import React, { useEffect, useRef, useState } from "react";
import "../styles/activity-view-mode-switch.css";

const VIEW_MODES = [
  { id: "day", label: "วัน" },
  { id: "week", label: "1 สัปดาห์" }
];

const APP_MODES = [
  { id: "activity", label: "Activity" },
  { id: "reminder", label: "Reminder" },
  { id: "cozy", label: "Cozy Desk" }
];

function AppModeIcon({ name }) {
  const paths = {
    activity: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M8 3v4m8-4v4M4 10h16m-12 4h3m2 3h3" /></>,
    reminder: <><path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" /></>,
    cozy: <><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" /></>
  };
  return (
    <svg className="activity-view-mode-option-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export default function ActivityViewModeSwitch({
  viewMode,
  onSelectViewMode,
  appMode = "activity",
  onSelectAppMode = null,
  lockedAppModes = [],
  cozyUnreadCount = 0,
  className = ""
}) {
  const [open, setOpen] = useState(false);
  const [appMenuOpen, setAppMenuOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const brandTriggerRef = useRef(null);
  const normalizedMode = viewMode === "day" ? "day" : "week";
  const hasUnreadCozy = !lockedAppModes.includes("cozy") && cozyUnreadCount > 0;

  useEffect(() => {
    if (!open && !appMenuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
        setAppMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        if (appMenuOpen) {
          setAppMenuOpen(false);
          brandTriggerRef.current?.focus();
        } else if (open) {
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, appMenuOpen]);

  if (!onSelectViewMode) return null;
  const activeOption = VIEW_MODES.find((option) => option.id === normalizedMode) || VIEW_MODES[1];

  return (
    <div
      ref={containerRef}
      className={`activity-view-mode-switch${open ? " is-open" : ""}${appMenuOpen ? " is-app-menu-open" : ""}${className ? ` ${className}` : ""}`}
    >
      <div className={`activity-view-mode-brand-wrap${onSelectAppMode ? " is-split-pill" : ""}${appMenuOpen ? " is-open" : ""}`}>
        {onSelectAppMode ? (
          <>
            <button
              type="button"
              className={`activity-view-mode-brand-btn activity-view-mode-brand-home-btn${appMode === "dashboard" ? " is-active" : ""}`}
              aria-label="ไปหน้าหลัก (Dashboard)"
              title="หน้าหลัก · Dashboard"
              onClick={() => {
                setOpen(false);
                setAppMenuOpen(false);
                onSelectAppMode("dashboard");
              }}
            >
              <img
                src={`${import.meta.env.BASE_URL}logo/capsule-favicon.svg`}
                alt=""
                className="activity-view-mode-brand-logo"
                aria-hidden="true"
              />
            </button>
            <span className="activity-view-mode-brand-divider" aria-hidden="true" />
            <button
              ref={brandTriggerRef}
              type="button"
              className={`activity-view-mode-brand-menu-btn${appMenuOpen ? " is-open" : ""}`}
              aria-haspopup="menu"
              aria-expanded={appMenuOpen}
              aria-label="สลับโหมดหลัก (Activity · Reminder · Cozy Desk)"
              title="สลับโหมดหลัก (Activity · Reminder · Cozy Desk)"
              onClick={() => {
                setOpen(false);
                setAppMenuOpen((prev) => !prev);
              }}
            >
              <svg className="activity-view-mode-brand-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
              {hasUnreadCozy && (
                <span className="activity-view-mode-brand-unread" aria-hidden="true" />
              )}
            </button>
          </>
        ) : (
          <img
            src={`${import.meta.env.BASE_URL}logo/capsule-favicon.svg`}
            alt=""
            className="activity-view-mode-brand-logo"
            aria-hidden="true"
          />
        )}
        {appMenuOpen && onSelectAppMode && (
          <div
            className="activity-view-mode-menu is-app-mode-menu"
            role="menu"
            aria-label="สลับโหมดหลัก"
          >
            {APP_MODES.map((option) => {
              const isActive = appMode === option.id;
              const isLocked = lockedAppModes.includes(option.id);
              const showUnread = !isLocked && option.id === "cozy" && cozyUnreadCount > 0;
              const labelText = isLocked
                ? `${option.label} (ต้องเข้าสู่ระบบเพื่อใช้งาน)`
                : option.label;
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  aria-disabled={isLocked || undefined}
                  title={labelText}
                  className={`activity-view-mode-option${isActive ? " is-active" : ""}${isLocked ? " is-locked" : ""}`}
                  onClick={() => {
                    onSelectAppMode(option.id);
                    setAppMenuOpen(false);
                  }}
                >
                  <span className="activity-view-mode-option-left">
                    <AppModeIcon name={option.id} />
                    <span>{option.label}</span>
                  </span>
                  {showUnread ? (
                    <span className="activity-view-mode-option-unread" aria-hidden="true">
                      {cozyUnreadCount > 99 ? "99+" : cozyUnreadCount}
                    </span>
                  ) : isActive ? (
                    <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="m5 12 5 5L20 7" />
                    </svg>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}
      </div>
      <button
        ref={triggerRef}
        type="button"
        className="activity-view-mode-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`มุมมอง Activity Mode: ${activeOption.label}`}
        onClick={() => {
          setAppMenuOpen(false);
          setOpen((prev) => !prev);
        }}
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
