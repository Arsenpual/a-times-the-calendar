import React from "react";
import BrandWordmark from "../../shared/ui/brand-wordmark.jsx";
import ActivityAppModeSwitch from "../../features/activity/components/activity-app-mode-switch.jsx";
import HeaderRightUtilities from "./header-right-utilities.jsx";

export default function ReminderUnifiedHeader({
  setReminderHeaderCenterEl,
  setMode,
  telegramChat,
  setReminderHeaderActionsEl,
  toggleReminderFullscreen,
  reminderFullscreen,
  firebaseUser,
  isGuestShareMode,
  handleLogin,
  handleEnterGuestModeFromAccount,
  exitGuestMode,
  reminderTagSearchTerms,
  setReminderTagSearchTerms,
  reminderTagSearchDraft,
  setReminderTagSearchDraft,
  accountMenuRef,
  accountMenuOpen,
  setAccountMenuOpen,
  setSettingsOpen,
  handleLogout
}) {
  return (
            <header className="week-spine-view-header reminder-unified-header" aria-label="ส่วนหัว Reminder">
              <div className="unified-header-left">
                <BrandWordmark className="app-logo" textOnly monochrome />
                <div className="week-spine-view-heading">
                  <div className="week-spine-view-date-badge is-today">
                    <span className="week-spine-view-badge-kicker">R</span>
                    <span className="week-spine-view-date-num">
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" />
                      </svg>
                    </span>
                  </div>
                  <div className="week-spine-view-date-meta">
                    <div className="week-spine-view-date-title-row">
                      <h2>Reminder</h2>
                    </div>
                    <p>การแจ้งเตือนและไทม์ไลน์</p>
                  </div>
                </div>
              </div>
              <div className="unified-header-center" ref={setReminderHeaderCenterEl} />
              <div className="unified-header-right">
                <ActivityAppModeSwitch
                  mode="reminder"
                  onSelectMode={(nextMode) => setMode(nextMode)}
                  unreadCount={telegramChat.unreadCount}
                />
                <div className="week-spine-view-actions">
                  <div className="week-spine-view-actions" ref={setReminderHeaderActionsEl} />
                  <div className="week-spine-view-step-group">
                    <button
                      type="button"
                      onClick={toggleReminderFullscreen}
                      aria-pressed={reminderFullscreen}
                      aria-label={reminderFullscreen ? "ออกจากเต็มจอ (Ctrl+Shift+F)" : "แสดง Reminder เต็มจอ (Ctrl+Shift+F)"}
                      title={reminderFullscreen ? "ออกจากเต็มจอ (Ctrl+Shift+F)" : "แสดง Reminder เต็มจอ (Ctrl+Shift+F)"}
                    >
                      {reminderFullscreen ? "×" : "⛶"}
                    </button>
                  </div>
                </div>
                <HeaderRightUtilities
                  firebaseUser={firebaseUser}
                  isGuest={isGuestShareMode}
                  onLogin={handleLogin}
                  onEnterGuestMode={handleEnterGuestModeFromAccount}
                  onExitGuestMode={exitGuestMode}
                  tagSearchTerms={reminderTagSearchTerms}
                  setTagSearchTerms={setReminderTagSearchTerms}
                  tagSearchDraft={reminderTagSearchDraft}
                  setTagSearchDraft={setReminderTagSearchDraft}
                  accountMenuRef={accountMenuRef}
                  accountMenuOpen={accountMenuOpen}
                  setAccountMenuOpen={setAccountMenuOpen}
                  setSettingsOpen={setSettingsOpen}
                  handleLogout={handleLogout}
                />
              </div>
            </header>
  );
}
