import React, { useEffect, useRef, useState } from "react";
import BrandWordmark from "../../shared/ui/brand-wordmark.jsx";
import WeekNameField from "../../features/activity/components/week-name-field.jsx";
import { isCozyDeskLocalhostAllowed } from "../../shared/lib/cozy-availability.js";

const ALL_HEADER_MODES = [
  { id: "dashboard", label: "Dashboard" },
  { id: "activity", label: "Activity" },
  { id: "reminder", label: "Reminder" },
  { id: "cozy", label: "Cozy Desk" },
];

function ModeNavIcon({ name }) {
  const paths = {
    dashboard: <><rect x="3" y="3" width="8" height="8" rx="2" /><rect x="13" y="3" width="8" height="5" rx="2" /><rect x="13" y="10" width="8" height="11" rx="2" /><rect x="3" y="13" width="8" height="8" rx="2" /></>,
    activity: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M8 3v4m8-4v4M4 10h16m-12 4h3m2 3h3" /></>,
    reminder: <><path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" /></>,
    cozy: <><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" /></>,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

export default function AppHeader({
  navigationExpanded,
  onToggleNavigation,
  firebaseUser,
  isGuest = false,
  onLogin = null,
  onEnterGuestMode = null,
  onExitGuestMode = null,
  reminderHeaderRef,
  mode,
  goToday,
  navigateDay,
  navigateWeek,
  activityHeaderTitle,
  weekStart,
  weekNamesState,
  weekSpineViewMode,
  setWeekSpineView,
  cycleAnchorDate,
  onNavigateCycle,
  onSelectLonthDate,
  language = "th",
  tagSearchTerms,
  setTagSearchTerms,
  tagSearchDraft,
  setTagSearchDraft,
  accountMenuRef,
  accountMenuOpen,
  setAccountMenuOpen,
  setSettingsOpen,
  handleLogout,
  hideViewSwitch = false,
  hideLogo = false,
  hideModeNav = false,
  onSelectMode = null,
  unreadCount = 0,
  reminderDarkMode = false,
  onToggleReminderDarkMode = null,
}) {
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const modeMenuRef = useRef(null);
  const modeTriggerRef = useRef(null);

  useEffect(() => {
    if (!modeMenuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(event.target)) {
        setModeMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setModeMenuOpen(false);
        modeTriggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [modeMenuOpen]);

  useEffect(() => {
    setModeMenuOpen(false);
  }, [mode]);

  const cozyAllowed = isCozyDeskLocalhostAllowed();
  const visibleHeaderModes = cozyAllowed
    ? ALL_HEADER_MODES
    : ALL_HEADER_MODES.filter((item) => item.id !== "cozy");
  const isCompactCalendarHeader = mode === "activity" && weekSpineViewMode === "cycle-zero";
  const activeModeOption = visibleHeaderModes.find((item) => item.id === mode) || visibleHeaderModes[0];
  return (
    <>
{(firebaseUser || isGuest) && (
        <header className={`app-header${mode === "reminder" ? " app-header--reminder" : ""}${mode === "cozy" ? " app-header--cozy" : ""}${isCompactCalendarHeader ? " app-header--lonth" : ""}`}>
          <div className="app-header-left">
            {onToggleNavigation && (
              <button id="app-navigation-toggle" className="btn-icon app-navigation-toggle" type="button" onClick={onToggleNavigation} aria-label={navigationExpanded ? "ซ่อนเมนูฟีเจอร์" : "เปิดเมนูฟีเจอร์"} aria-expanded={Boolean(navigationExpanded)} aria-controls="app-taskbar">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
              </button>
            )}
            {!hideLogo && <BrandWordmark className="app-logo" textOnly monochrome />}
            {mode === "cozy" && <span className="header-feature-title">Cozy Desk</span>}
          </div>

          {mode === "activity" && onSelectMode && !hideModeNav && !isGuest && (
            <div
              ref={modeMenuRef}
              className={`header-mode-nav header-mode-nav--dropdown${modeMenuOpen ? " is-open" : ""}`}
            >
              <button
                ref={modeTriggerRef}
                type="button"
                className="header-mode-dropdown-trigger"
                aria-haspopup="listbox"
                aria-expanded={modeMenuOpen}
                aria-label={`สลับโหมดหลัก: ${activeModeOption.label}${cozyAllowed && unreadCount > 0 ? ` (Cozy Desk มี ${unreadCount} ข้อความที่ยังไม่อ่าน)` : ""}`}
                onClick={() => setModeMenuOpen((open) => !open)}
              >
                <span className="header-mode-nav-icon"><ModeNavIcon name={activeModeOption.id} /></span>
                <span>{activeModeOption.label}</span>
                {cozyAllowed && unreadCount > 0 && (
                  <span className="header-mode-nav-unread" aria-hidden="true">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
                <svg className="header-mode-dropdown-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </button>
              {modeMenuOpen && (
                <div
                  className="header-mode-dropdown-menu"
                  role="listbox"
                  aria-label="สลับโหมดหลัก"
                >
                  {visibleHeaderModes.map((option) => {
                    const isActive = mode === option.id;
                    return (
                      <button
                        key={option.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        aria-label={option.id === "cozy" && unreadCount > 0 ? `Cozy Desk มี ${unreadCount} ข้อความที่ยังไม่อ่าน` : undefined}
                        className={`header-mode-dropdown-option${isActive ? " is-active" : ""}`}
                        onClick={() => {
                          onSelectMode(option.id);
                          setModeMenuOpen(false);
                        }}
                      >
                        <span className="header-mode-dropdown-option-main">
                          <span className="header-mode-nav-icon"><ModeNavIcon name={option.id} /></span>
                          <span>{option.label}</span>
                          {option.id === "cozy" && unreadCount > 0 && (
                            <span className="header-mode-nav-unread" aria-hidden="true">
                              {unreadCount > 99 ? "99+" : unreadCount}
                            </span>
                          )}
                        </span>
                        {isActive && (
                          <svg className="header-mode-dropdown-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="m5 12 5 5L20 7" />
                          </svg>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {mode === "reminder" && onSelectMode && (
            <nav className="header-mode-nav" aria-label="สลับโหมดหลัก">
              <button
                type="button"
                className={`header-mode-nav-btn${mode === "dashboard" ? " is-active" : ""}`}
                aria-current={mode === "dashboard" ? "page" : undefined}
                onClick={() => onSelectMode("dashboard")}
              >
                <span className="header-mode-nav-icon"><ModeNavIcon name="dashboard" /></span>
                <span>Dashboard</span>
              </button>
              <button
                type="button"
                className={`header-mode-nav-btn${mode === "activity" ? " is-active" : ""}`}
                aria-current={mode === "activity" ? "page" : undefined}
                onClick={() => onSelectMode("activity")}
              >
                <span className="header-mode-nav-icon"><ModeNavIcon name="activity" /></span>
                <span>Activity</span>
              </button>
              <button
                type="button"
                className={`header-mode-nav-btn${mode === "reminder" ? " is-active" : ""}`}
                aria-current={mode === "reminder" ? "page" : undefined}
                onClick={() => onSelectMode("reminder")}
              >
                <span className="header-mode-nav-icon"><ModeNavIcon name="reminder" /></span>
                <span>Reminder</span>
              </button>
              {cozyAllowed && (
                <button
                  type="button"
                  className={`header-mode-nav-btn${mode === "cozy" ? " is-active" : ""}`}
                  aria-current={mode === "cozy" ? "page" : undefined}
                  aria-label={`Cozy Desk${unreadCount > 0 ? ` มี ${unreadCount} ข้อความที่ยังไม่อ่าน` : ""}`}
                  onClick={() => onSelectMode("cozy")}
                >
                  <span className="header-mode-nav-icon"><ModeNavIcon name="cozy" /></span>
                  <span>Cozy Desk</span>
                  {unreadCount > 0 && (
                    <span className="header-mode-nav-unread" aria-hidden="true">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              )}
            </nav>
          )}

          {mode === "activity" && !hideViewSwitch && (
            <div className="header-week-spine-view-switch" role="group" aria-label="มุมมอง Activity Mode">
              <button type="button" className={weekSpineViewMode === "day" ? "is-active" : ""} onClick={() => setWeekSpineView("day")}>วัน</button>
              <button type="button" className={weekSpineViewMode === "week" ? "is-active" : ""} onClick={() => setWeekSpineView("week")}>1 สัปดาห์</button>
              <button type="button" className={weekSpineViewMode === "cycle-zero" ? "is-active" : ""} onClick={() => setWeekSpineView("cycle-zero")}>Cycle 0</button>
            </div>
          )}

          {mode === "reminder" && reminderHeaderRef && (
            <div className="app-header-reminder-slot" ref={reminderHeaderRef} role="group" aria-label="เครื่องมือ Reminder" />
          )}

          <div className="app-header-right">
            {mode === "activity" ? (
              <>
                <div className="tag-search-wrap">
                  <svg className="tag-search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <circle cx="10.5" cy="10.5" r="6.5" />
                    <path d="m16 16 4.5 4.5" />
                  </svg>
                  {tagSearchTerms.map((term) => (
                    <span key={term} className="tag-search-chip">
                      #{term}
                      <button
                        type="button"
                        className="tag-search-chip-remove"
                        onClick={() => setTagSearchTerms((prev) => prev.filter((t) => t !== term))}
                        aria-label={`ลบคำค้นหา ${term}`}
                      >
                        ✕
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    className="tag-search-input"
                    placeholder={tagSearchTerms.length === 0 ? "ค้นหาด้วย tag..." : "เพิ่ม tag..."}
                    value={tagSearchDraft}
                    onChange={(e) => setTagSearchDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        const trimmed = tagSearchDraft.trim();
                        setTagSearchDraft("");
                        if (!trimmed) return;
                        setTagSearchTerms((prev) =>
                          prev.some((t) => t.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
                        );
                      } else if (e.key === "Backspace" && tagSearchDraft === "" && tagSearchTerms.length > 0) {
                        setTagSearchTerms((prev) => prev.slice(0, -1));
                      }
                    }}
                    aria-label="ค้นหากิจกรรมด้วย tag — พิมพ์แล้วกด Enter เพื่อค้นหาได้หลาย tag พร้อมกัน"
                  />
                  {(tagSearchTerms.length > 0 || tagSearchDraft) && (
                    <button
                      type="button"
                      className="tag-search-clear"
                      onClick={() => {
                        setTagSearchTerms([]);
                        setTagSearchDraft("");
                      }}
                      aria-label="ล้างคำค้นหาทั้งหมด"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </>
            ) : null}
            <div className="account-menu-wrap" ref={accountMenuRef}>
              <button
                type="button"
                className="account-menu-trigger"
                onClick={() => setAccountMenuOpen((open) => !open)}
                aria-label="เปิดเมนูบัญชีผู้ใช้"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
              >
                {firebaseUser?.photoURL
                  ? <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
                  : <span className="account-menu-avatar-fallback" aria-hidden="true">{firebaseUser ? (firebaseUser.displayName || firebaseUser.email || "U").trim().charAt(0).toUpperCase() : "G"}</span>}
              </button>
              {accountMenuOpen && (
                <div className="account-menu" role="menu">
                  <div className="account-menu-identity">
                    {firebaseUser?.photoURL
                      ? <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
                      : <span className="account-menu-avatar-fallback" aria-hidden="true">{firebaseUser ? (firebaseUser.displayName || firebaseUser.email || "U").trim().charAt(0).toUpperCase() : "G"}</span>}
                    <div>
                      {firebaseUser ? (
                        <>
                          {firebaseUser.displayName && <strong>{firebaseUser.displayName}</strong>}
                          <span>{firebaseUser.email || "ไม่พบอีเมลบัญชี"}</span>
                        </>
                      ) : (
                        <>
                          <strong>โหมดผู้เยี่ยมชม</strong>
                          <span>เก็บข้อมูลบนเบราว์เซอร์เครื่องนี้</span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="account-menu-actions">
                    <button type="button" role="menuitem" className="account-settings-button" onClick={() => { setSettingsOpen(true); setAccountMenuOpen(false); }}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a8 8 0 0 0 0-3l1.5-1.2-1.5-2.6-1.8.6a8 8 0 0 0-2.6-1.5L14.7 4h-3l-.3 1.8a8 8 0 0 0-2.6 1.5L7 6.7 5.5 9.3 7 10.5a8 8 0 0 0 0 3l-1.5 1.2L7 17.3l1.8-.6a8 8 0 0 0 2.6 1.5l.3 1.8h3l.3-1.8a8 8 0 0 0 2.6-1.5l1.8.6 1.5-2.6z"/></svg><span>การตั้งค่า</span></button>
                    {firebaseUser ? (
                      <>
                        {onEnterGuestMode && (
                          <button type="button" role="menuitem" className="account-guest-mode-button" onClick={() => { setAccountMenuOpen(false); onEnterGuestMode(); }}>
                            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/></svg>
                            <span>เปิด Guest Mode</span>
                          </button>
                        )}
                        <button type="button" role="menuitem" className="is-danger" onClick={() => { setAccountMenuOpen(false); handleLogout(); }}>ออกจากระบบ</button>
                      </>
                    ) : (
                      <>
                        {onLogin && (
                          <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); onLogin(); }}>
                            เข้าสู่ระบบด้วย Google
                          </button>
                        )}
                        {onExitGuestMode && (
                          <button type="button" role="menuitem" className="is-danger" onClick={() => { setAccountMenuOpen(false); onExitGuestMode(); }}>
                            กลับไปหน้าเข้าสู่ระบบ
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
      )}
    </>
  );
}
