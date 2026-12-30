import React, { useEffect, useRef, useState } from "react";
import { isCozyDeskLocalhostAllowed } from "../../../shared/lib/cozy-availability.js";
import "../styles/activity-view-mode-switch.css";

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
  verticalWeeklyTimeline = true,
  onSelectWeeklyOrientation = null,
  allPlannersOpen = false,
  onSelectAllPlanners = null,
  appMode = "activity",
  onSelectAppMode = null,
  lockedAppModes = [],
  cozyUnreadCount = 0,
  className = ""
}) {
  const [appMenuOpen, setAppMenuOpen] = useState(false);
  const [activityBranchOpen, setActivityBranchOpen] = useState(false);
  const [weekBranchOpen, setWeekBranchOpen] = useState(false);
  const [horizontalBranchOpen, setHorizontalBranchOpen] = useState(false);
  const containerRef = useRef(null);
  const brandTriggerRef = useRef(null);
  const normalizedMode = viewMode === "day" ? "day" : "week";
  const cozyAllowed = isCozyDeskLocalhostAllowed();
  const visibleAppModes = cozyAllowed
    ? APP_MODES
    : APP_MODES.filter((option) => option.id !== "cozy");
  const hasUnreadCozy = cozyAllowed && !lockedAppModes.includes("cozy") && cozyUnreadCount > 0;
  const appMenuTriggerLabel = cozyAllowed
    ? "สลับโหมดหลัก (Activity · Reminder · Cozy Desk)"
    : "สลับโหมดหลัก (Activity · Reminder)";

  const closeAllMenus = () => {
    setAppMenuOpen(false);
    setActivityBranchOpen(false);
    setWeekBranchOpen(false);
    setHorizontalBranchOpen(false);
  };

  useEffect(() => {
    if (!appMenuOpen) {
      setActivityBranchOpen(false);
      setWeekBranchOpen(false);
      setHorizontalBranchOpen(false);
    }
  }, [appMenuOpen]);

  useEffect(() => {
    if (!appMenuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        closeAllMenus();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        closeAllMenus();
        brandTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [appMenuOpen]);

  if (!onSelectViewMode && !onSelectAppMode) return null;
  const handleSelectActivityView = (nextViewMode, nextVertical = null) => {
    if (appMode !== "activity") onSelectAppMode?.("activity");
    if (typeof nextVertical === "boolean") onSelectWeeklyOrientation?.(nextVertical);
    onSelectViewMode?.(nextViewMode);
    closeAllMenus();
  };

  return (
    <div
      ref={containerRef}
      className={`activity-view-mode-switch${appMenuOpen ? " is-app-menu-open" : ""}${className ? ` ${className}` : ""}`}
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
                closeAllMenus();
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
              aria-label={appMenuTriggerLabel}
              title={appMenuTriggerLabel}
              onClick={() => {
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
            {visibleAppModes.map((option) => {
              const isActive = appMode === option.id;
              const isLocked = lockedAppModes.includes(option.id);
              const showUnread = !isLocked && option.id === "cozy" && cozyUnreadCount > 0;
              const labelText = isLocked
                ? `${option.label} (ต้องเข้าสู่ระบบเพื่อใช้งาน)`
                : option.label;
              if (option.id === "activity") {
                const isDayActive = isActive && normalizedMode === "day";
                const isWeekActive = isActive && normalizedMode === "week";
                const isVerticalActive = isWeekActive && verticalWeeklyTimeline;
                const isHorizontalActive = isWeekActive && !verticalWeeklyTimeline;
                const isAllPlannersActive = isHorizontalActive && allPlannersOpen;
                return (
                  <div
                    key={option.id}
                    className={`activity-view-mode-branch-item${activityBranchOpen ? " is-branch-open" : ""}`}
                    onMouseEnter={() => setActivityBranchOpen(true)}
                    onMouseLeave={() => {
                      setActivityBranchOpen(false);
                      setWeekBranchOpen(false);
                      setHorizontalBranchOpen(false);
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      aria-haspopup="menu"
                      aria-expanded={activityBranchOpen}
                      aria-disabled={isLocked || undefined}
                      title={labelText}
                      className={`activity-view-mode-option${isActive ? " is-active" : ""}${isLocked ? " is-locked" : ""}`}
                      onFocus={() => setActivityBranchOpen(true)}
                      onClick={() => {
                        if (isLocked) return;
                        if (appMode !== "activity") {
                          onSelectAppMode("activity");
                          closeAllMenus();
                        } else {
                          setActivityBranchOpen((prev) => !prev);
                          setWeekBranchOpen(false);
                        }
                      }}
                    >
                      <span className="activity-view-mode-option-left">
                        <AppModeIcon name={option.id} />
                        <span>{option.label}</span>
                      </span>
                      <span className="activity-view-mode-option-right">
                        {isActive && (
                          <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="m5 12 5 5L20 7" />
                          </svg>
                        )}
                        <svg className="activity-view-mode-branch-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="m9 6 6 6-6 6" />
                        </svg>
                      </span>
                    </button>
                    {activityBranchOpen && (
                      <div
                        className="activity-view-mode-menu activity-view-mode-submenu"
                        role="menu"
                        aria-label="มุมมอง Activity Mode"
                      >
                          <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={isDayActive}
                            className={`activity-view-mode-option${isDayActive ? " is-active" : ""}`}
                            onMouseEnter={() => {
                              setWeekBranchOpen(false);
                              setHorizontalBranchOpen(false);
                            }}
                            onFocus={() => {
                              setWeekBranchOpen(false);
                              setHorizontalBranchOpen(false);
                            }}
                            onClick={() => handleSelectActivityView("day")}
                          >
                            <span>มุมมอง 1 วัน</span>
                            {isDayActive && (
                              <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                <path d="m5 12 5 5L20 7" />
                              </svg>
                            )}
                          </button>
                          <div
                            className={`activity-view-mode-branch-item${weekBranchOpen ? " is-branch-open" : ""}`}
                            onMouseEnter={() => setWeekBranchOpen(true)}
                            onMouseLeave={() => {
                              setWeekBranchOpen(false);
                              setHorizontalBranchOpen(false);
                            }}
                          >
                            <button
                              type="button"
                              role="menuitem"
                              aria-haspopup="menu"
                              aria-expanded={weekBranchOpen}
                              className={`activity-view-mode-option${isWeekActive ? " is-active" : ""}`}
                              onFocus={() => setWeekBranchOpen(true)}
                              onClick={() => handleSelectActivityView("week")}
                            >
                              <span>มุมมอง 7 วัน</span>
                              <span className="activity-view-mode-option-right">
                                {isWeekActive && (
                                  <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                    <path d="m5 12 5 5L20 7" />
                                  </svg>
                                )}
                                <svg className="activity-view-mode-branch-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                  <path d="m9 6 6 6-6 6" />
                                </svg>
                              </span>
                            </button>
                            {weekBranchOpen && (
                              <div
                                className="activity-view-mode-menu activity-view-mode-submenu"
                                role="menu"
                                aria-label="รูปแบบมุมมอง 7 วัน"
                              >
                                <button
                                  type="button"
                                  role="menuitemradio"
                                  aria-checked={isVerticalActive}
                                  className={`activity-view-mode-option${isVerticalActive ? " is-active" : ""}`}
                                  onMouseEnter={() => setHorizontalBranchOpen(false)}
                                  onFocus={() => setHorizontalBranchOpen(false)}
                                  onClick={() => handleSelectActivityView("week", true)}
                                >
                                  <span>แนวตั้ง</span>
                                  {isVerticalActive && (
                                    <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                      <path d="m5 12 5 5L20 7" />
                                    </svg>
                                  )}
                                </button>
                                <div
                                  className={`activity-view-mode-branch-item${horizontalBranchOpen ? " is-branch-open" : ""}`}
                                  onMouseEnter={() => setHorizontalBranchOpen(true)}
                                  onMouseLeave={() => setHorizontalBranchOpen(false)}
                                >
                                  <button
                                    type="button"
                                    role="menuitem"
                                    aria-haspopup="menu"
                                    aria-expanded={horizontalBranchOpen}
                                    className={`activity-view-mode-option${isHorizontalActive ? " is-active" : ""}`}
                                    onFocus={() => setHorizontalBranchOpen(true)}
                                    onClick={() => handleSelectActivityView("week", false)}
                                  >
                                    <span>แนวนอน</span>
                                    <span className="activity-view-mode-option-right">
                                      {isHorizontalActive && (
                                        <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                          <path d="m5 12 5 5L20 7" />
                                        </svg>
                                      )}
                                      <svg className="activity-view-mode-branch-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                        <path d="m9 6 6 6-6 6" />
                                      </svg>
                                    </span>
                                  </button>
                                  {horizontalBranchOpen && (
                                    <div
                                      className="activity-view-mode-menu activity-view-mode-submenu"
                                      role="menu"
                                      aria-label="ตัวเลือกมุมมอง 7 วันแนวนอน"
                                    >
                                      <button
                                        type="button"
                                        role="menuitemcheckbox"
                                        aria-checked={isAllPlannersActive}
                                        className={`activity-view-mode-option${isAllPlannersActive ? " is-active" : ""}`}
                                        onClick={() => {
                                          if (appMode !== "activity") onSelectAppMode?.("activity");
                                          onSelectAllPlanners?.();
                                          closeAllMenus();
                                        }}
                                      >
                                        <span>Planner ทั้งหมด</span>
                                        {isAllPlannersActive && (
                                          <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                            <path d="m5 12 5 5L20 7" />
                                          </svg>
                                        )}
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                      </div>
                    )}
                  </div>
                );
              }
              return (
                <button
                  key={option.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  aria-disabled={isLocked || undefined}
                  title={labelText}
                  className={`activity-view-mode-option${isActive ? " is-active" : ""}${isLocked ? " is-locked" : ""}`}
                  onMouseEnter={() => {
                    setActivityBranchOpen(false);
                    setWeekBranchOpen(false);
                  }}
                  onClick={() => {
                    onSelectAppMode(option.id);
                    closeAllMenus();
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
    </div>
  );
}
