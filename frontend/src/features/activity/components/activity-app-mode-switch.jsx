import React from "react";
import { isCozyDeskLocalhostAllowed } from "../../../shared/lib/cozy-availability.js";
import "../styles/activity-view-mode-switch.css";

const APP_MODES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "activity", label: "Activity" },
  { id: "reminder", label: "Reminder" },
  { id: "cozy", label: "Cozy Desk" }
];

function ModeIcon({ name }) {
  const paths = {
    dashboard: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="10" width="8" height="11" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /></>,
    activity: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M8 3v4m8-4v4M4 10h16m-12 4h3m2 3h3" /></>,
    reminder: <><path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" /></>,
    cozy: <><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" /></>,
  };
  return (
    <svg className="activity-view-mode-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export default function ActivityAppModeSwitch({
  mode = "activity",
  onSelectMode,
  unreadCount = 0,
  lockedModes = [],
  className = ""
}) {
  if (!onSelectMode) return null;

  const visibleModes = isCozyDeskLocalhostAllowed()
    ? APP_MODES
    : APP_MODES.filter((option) => option.id !== "cozy");

  return (
    <div
      className={`activity-view-mode-switch activity-app-mode-switch${className ? ` ${className}` : ""}`}
      role="group"
      aria-label="สลับโหมดหลัก"
    >
      {visibleModes.map((option) => {
        const isActive = mode === option.id;
        const isLocked = lockedModes.includes(option.id);
        const hasUnread = !isLocked && option.id === "cozy" && unreadCount > 0;
        const labelText = isLocked
          ? `${option.label} (ต้องเข้าสู่ระบบเพื่อใช้งาน)`
          : hasUnread
            ? `${option.label} (มี ${unreadCount} ข้อความที่ยังไม่อ่าน)`
            : option.label;
        return (
          <button
            key={option.id}
            type="button"
            className={`activity-app-mode-switch-btn${isActive ? " is-active" : ""}${isLocked ? " is-locked" : ""}`}
            aria-pressed={isActive}
            aria-disabled={isLocked || undefined}
            aria-label={labelText}
            title={labelText}
            onClick={() => onSelectMode(option.id)}
          >
            <ModeIcon name={option.id} />
            {hasUnread && (
              <span className="activity-app-mode-unread" aria-hidden="true">
                {unreadCount > 99 ? "99+" : unreadCount}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
