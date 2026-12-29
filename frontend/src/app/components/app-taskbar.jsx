import React from "react";
import { isCozyDeskLocalhostAllowed } from "../../shared/lib/cozy-availability.js";

function TaskbarIcon({ name }) {
  const paths = {
    dashboard: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="10" width="8" height="11" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /></>,
    activity: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M8 3v4m8-4v4M4 10h16m-12 4h3m2 3h3" /></>,
    reminder: <><path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" /></>,
    cozy: <><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export default function AppTaskbar({ mode, expanded, onClose, onSelectMode, unreadCount = 0, onSyncGoogleCalendar, googleCalendarSyncing = false, hideModeSwitch = false }) {
  const closeAndFocus = () => {
    onClose();
    document.getElementById("app-navigation-toggle")?.focus();
  };
  return <nav id="app-taskbar" className={`app-taskbar${expanded ? " is-expanded" : ""}${hideModeSwitch ? " is-mode-switch-hidden" : ""}`} aria-label="ฟีเจอร์หลัก" onKeyDown={(event) => {
    if (event.key === "Escape" && expanded) { event.stopPropagation(); closeAndFocus(); }
  }}>
    {!hideModeSwitch && (
      <div className="taskbar-destinations">
        {[{ id: "dashboard", label: "Dashboard" }, { id: "activity", label: "Activity" }, { id: "reminder", label: "Reminder" }].map(({ id, label }) =>
          <button key={id} type="button" className={`taskbar-item${mode === id ? " is-active" : ""}`} aria-current={mode === id ? "page" : undefined} onClick={() => { onSelectMode(id); document.getElementById("app-navigation-toggle")?.focus(); }}>
            <span className="taskbar-icon"><TaskbarIcon name={id} /></span><span>{label}</span>
          </button>
        )}
        {isCozyDeskLocalhostAllowed() && (
          <button
            type="button"
            className={`taskbar-item${mode === "cozy" ? " is-active" : ""}`}
            aria-current={mode === "cozy" ? "page" : undefined}
            aria-label={`Cozy Desk${unreadCount > 0 ? ` มี ${unreadCount} ข้อความที่ยังไม่อ่าน` : ""}`}
            onClick={() => { onSelectMode("cozy"); document.getElementById("app-navigation-toggle")?.focus(); }}
          >
            <span className="taskbar-icon">
              <TaskbarIcon name="cozy" />
              {unreadCount > 0 && <span className="taskbar-unread" aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span>}
            </span>
            <span>Cozy Desk</span>
          </button>
        )}
      </div>
    )}
    {onSyncGoogleCalendar && (
      <button type="button" className="taskbar-item google-calendar-sync-btn" onClick={onSyncGoogleCalendar} disabled={googleCalendarSyncing} aria-busy={googleCalendarSyncing} aria-label={googleCalendarSyncing ? "กำลังซิงค์ Google Calendar" : "ซิงค์ Google Calendar"} title="ดึงกิจกรรมสัปดาห์นี้">
        <span className="taskbar-icon"><img src={`${import.meta.env.BASE_URL}logo/google-calendar.svg`} alt="" /></span>
        <span>{googleCalendarSyncing ? "กำลังซิงค์" : "Sync"}</span>
      </button>
    )}
  </nav>;
}
