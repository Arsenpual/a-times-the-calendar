import React from "react";
import BrandWordmark from "../../shared/ui/brand-wordmark.jsx";
import WeekNameField from "../../features/activity/components/week-name-field.jsx";

function ModeNavIcon({ name }) {
  const paths = {
    activity: <><rect x="4" y="5" width="16" height="16" rx="3" /><path d="M8 3v4m8-4v4M4 10h16m-12 4h3m2 3h3" /></>,
    reminder: <><path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" /></>,
    assistant: <><rect x="3" y="6" width="18" height="15" rx="5" /><path d="M12 3v3m-5 6h2m6 0h2m-9 5h8" /></>,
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
  reminderHeaderRef,
  aiHeaderRef,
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
  onSelectMode = null,
  onOpenAssistant = null,
  unreadCount = 0,
}) {
  const isLonthView = mode === "activity" && (weekSpineViewMode === "four-weeks" || weekSpineViewMode === "lonth");
  const isCompactCalendarHeader = isLonthView || (mode === "activity" && weekSpineViewMode === "month");
  return (
    <>
{firebaseUser && (
        <header className={`app-header${mode === "reminder" ? " app-header--reminder" : ""}${mode === "ai" ? " app-header--ai" : ""}${mode === "cozy" ? " app-header--cozy" : ""}${isCompactCalendarHeader ? " app-header--lonth" : ""}`}>
          <div className="app-header-left">
            <button id="app-navigation-toggle" className="btn-icon app-navigation-toggle" type="button" onClick={onToggleNavigation} aria-label={navigationExpanded ? "ซ่อนเมนูฟีเจอร์" : "เปิดเมนูฟีเจอร์"} aria-expanded={Boolean(navigationExpanded)} aria-controls="app-taskbar">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            </button>
            <BrandWordmark className="app-logo" textOnly />
            {mode === "reminder" && <span className="header-feature-title">Reminder</span>}
            {mode === "cozy" && <span className="header-feature-title">Cozy Desk</span>}
          </div>

          {mode === "activity" && onSelectMode && (
            <nav className="header-mode-nav" aria-label="สลับโหมดหลัก">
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
              {onOpenAssistant && (
                <button
                  type="button"
                  className={`header-mode-nav-btn${mode === "ai" ? " is-active" : ""}`}
                  aria-pressed={mode === "ai"}
                  aria-controls="ai-mode-workspace"
                  aria-label={`เปิด AI Mode MR.Zettascale${unreadCount > 0 ? ` มี ${unreadCount} ข้อความที่ยังไม่อ่าน` : ""}`}
                  onClick={onOpenAssistant}
                >
                  <span className="header-mode-nav-icon"><ModeNavIcon name="assistant" /></span>
                  <span>AI Mode</span>
                  {unreadCount > 0 && (
                    <span className="header-mode-nav-unread" aria-hidden="true">
                      {unreadCount > 99 ? "99+" : unreadCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                className={`header-mode-nav-btn${mode === "cozy" ? " is-active" : ""}`}
                aria-current={mode === "cozy" ? "page" : undefined}
                onClick={() => onSelectMode("cozy")}
              >
                <span className="header-mode-nav-icon"><ModeNavIcon name="cozy" /></span>
                <span>Cozy Desk</span>
              </button>
            </nav>
          )}

          {mode === "activity" && !hideViewSwitch && (
            <div className="header-week-spine-view-switch" role="group" aria-label="มุมมอง Activity Mode">
              <button type="button" className={weekSpineViewMode === "day" ? "is-active" : ""} onClick={() => setWeekSpineView("day")}>วัน</button>
              <button type="button" className={weekSpineViewMode === "week" ? "is-active" : ""} onClick={() => setWeekSpineView("week")}>1 สัปดาห์</button>
              <button type="button" className={weekSpineViewMode === "month" ? "is-active" : ""} onClick={() => setWeekSpineView("month")}>เดือน</button>
              <button type="button" className={weekSpineViewMode === "four-weeks" ? "is-active" : ""} onClick={() => setWeekSpineView("four-weeks")}>Lonth</button>
            </div>
          )}

          {mode === "reminder" && (
            <div className="app-header-reminder-slot" ref={reminderHeaderRef} role="group" aria-label="เครื่องมือ Reminder" />
          )}
          {mode === "ai" && (
            <div className="app-header-ai-slot" ref={aiHeaderRef} role="group" aria-label="เครื่องมือ AI Mode" />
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
                {firebaseUser.photoURL
                  ? <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
                  : <span className="account-menu-avatar-fallback" aria-hidden="true">{(firebaseUser.displayName || firebaseUser.email || "U").trim().charAt(0).toUpperCase()}</span>}
              </button>
              {accountMenuOpen && (
                <div className="account-menu" role="menu">
                  <div className="account-menu-identity">
                    {firebaseUser.photoURL
                      ? <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
                      : <span className="account-menu-avatar-fallback" aria-hidden="true">{(firebaseUser.displayName || firebaseUser.email || "U").trim().charAt(0).toUpperCase()}</span>}
                    <div>
                      {firebaseUser.displayName && <strong>{firebaseUser.displayName}</strong>}
                      <span>{firebaseUser.email || "ไม่พบอีเมลบัญชี"}</span>
                    </div>
                  </div>
                  <div className="account-menu-actions">
                    <button type="button" role="menuitem" className="account-settings-button" onClick={() => { setSettingsOpen(true); setAccountMenuOpen(false); }}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a8 8 0 0 0 0-3l1.5-1.2-1.5-2.6-1.8.6a8 8 0 0 0-2.6-1.5L14.7 4h-3l-.3 1.8a8 8 0 0 0-2.6 1.5L7 6.7 5.5 9.3 7 10.5a8 8 0 0 0 0 3l-1.5 1.2L7 17.3l1.8-.6a8 8 0 0 0 2.6 1.5l.3 1.8h3l.3-1.8a8 8 0 0 0 2.6-1.5l1.8.6 1.5-2.6z"/></svg><span>การตั้งค่า</span></button>
                    <button type="button" role="menuitem" className="is-danger" onClick={() => { setAccountMenuOpen(false); handleLogout(); }}>ออกจากระบบ</button>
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
