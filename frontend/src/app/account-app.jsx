import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAppNavigation } from "./hooks/use-app-navigation.js";
import { useAppShellUi } from "./hooks/use-app-shell-ui.js";
import { useDisplayPreferences } from "../features/settings/hooks/use-display-preferences.js";
import ActivityModeWeekSpine from "../features/activity/components/activity-mode-week-spine.jsx";
import ActivityPopup from "../features/activity/components/activity-popup.jsx";
import TagSearchResults from "../features/activity/components/tag-search-results.jsx";
import ActivityModal from "../features/activity/components/activity-modal.jsx";
import ReminderMode from "../features/reminder/components/reminder-mode.jsx";
import CozyDeskMode from "../features/cozy-desk/cozy-desk-mode.jsx";
import AnnouncementTicker from "../features/announcements/components/announcement-ticker.jsx";
import SettingsDrawer from "../features/settings/components/settings-drawer.jsx";
import { useActivityWorkspace } from "../features/activity/hooks/use-activity-workspace.js";
import { useCozyActivityBridge } from "./hooks/use-cozy-activity-bridge.js";
import { useAssistantPreferences } from "../shared/hooks/use-assistant-preferences.js";
import { useAnnouncementMessage } from "../features/announcements/hooks/use-announcement-message.js";
import { useActivityTelegramNotifications } from "../features/notifications/hooks/use-activity-telegram-notifications.js";
import { usePushNotifications } from "../features/notifications/hooks/use-push-notifications.js";
import { useTelegramConnection } from "../features/notifications/hooks/use-telegram-connection.js";
import { useTelegramWebChat } from "../features/notifications/hooks/use-telegram-web-chat.js";
import AppHeader from "./components/app-header.jsx";
import HeaderRightUtilities from "./components/header-right-utilities.jsx";
import BrandWordmark from "../shared/ui/brand-wordmark.jsx";
import ActivityAppModeSwitch from "../features/activity/components/activity-app-mode-switch.jsx";
import CalendarConnectionOverlays from "../features/calendar-connection/components/calendar-connection-overlays.jsx";
import ActivityAuthState from "./components/activity-auth-state.jsx";
import FirestoreQuotaBanner from "./components/firestore-quota-banner.jsx";
import { PopupLayerItem } from "../shared/ui/popup-layer.jsx";
import { setFirestoreQuotaStatus, useFirestoreQuotaStatus } from "../shared/api/firestore-quota-status.js";
import { isReminderModeSuggestedError } from "../shared/lib/timeline-layout.js";
import { normalizeActivityId } from "../shared/lib/id-utils.js";

// Fallback only: after sign-in the app replaces this with the announcement
// configured through the authorised Telegram command. It remains useful when
// no remote announcement has ever been set or the backend is temporarily down.
const PRIVACY_POLICY_URL = `${import.meta.env.BASE_URL}privacy.html`;

/**
 * State/effects previously all lived directly in this component (~1650
 * lines). Now composed from app and feature hooks, split by concern:
 *   - useAuth: Firebase session + Google Calendar OAuth token
 *   - useWeekNavigation: cursorDate/expandedDate and Activity keyboard navigation
 *   - useAppNavigation: mode, settings drawer and login guide
 *   - useDisplayPreferences: theme and reminder timeline colors
 *   - useCalendarData: activities/categories/tags/locks/summary (reads)
 *   - useTagSearch: tag search terms + wide-range fetch
 *   - useActivityModal: ActivityModal open/close state
 *   - useActivityMutations: every write handler (save/delete/move/etc.)
 *
 * These hooks are NOT fully independent of each other — see each hook's
 * own doc comment. useCalendarData/useTagSearch/useActivityModal/
 * useActivityMutations all take calendarAccessToken (from useAuth) and a
 * shared setError as inputs, and useActivityMutations additionally reads
 * from and writes into useCalendarData's state directly. This mirrors the
 * actual shape of the app (nearly every write touches Google Calendar,
 * local optimistic state, and triggers a reload) rather than forcing an
 * artificial isolation that would just relocate the coupling into more
 * prop-drilling. AccountApp's job is to wire account-scoped hooks together
 * and keep those subscriptions mounted while switching modes.
 */
// Reset all feature state and effect subscriptions when the Firebase identity
// changes. Mode switches keep this boundary mounted so reminder timers continue.
export default function AccountApp({ auth }) {
  const [cozyTelegramOpenNonce, setCozyTelegramOpenNonce] = useState(0);
  const [cozyReminderBridge, setCozyReminderBridge] = useState(null);
  const firestoreQuota = useFirestoreQuotaStatus();
  const handleTestFirestoreQuota = useCallback(() => {
    if (firestoreQuota) {
      setFirestoreQuotaStatus(null);
      return;
    }
    setFirestoreQuotaStatus({
      metric: "documentReads",
      remaining: 0,
      dailyLimit: 50_000,
      resetsAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      resetTimeZone: "America/Los_Angeles",
      simulated: true
    });
  }, [firestoreQuota]);
  const {
    firebaseUser,
    authReady,
    error: authError,
    setError: setAuthError,
    calendarAccessToken,
    calendarConnectionState,
    setCalendarAccessToken,
    calendarTokenExpiresAt,
    setCalendarTokenExpiresAtState,
    tokenNearingExpiry,
    refreshCalendarConnection,
    handleLogin,
    handleLogout: authHandleLogout,
    handleReauthCalendar,
    handleDisconnectCalendar,
    CALENDAR_TOKEN_EXPIRES_AT_STORAGE_KEY
  } = auth;
  const assistantPreferences = useAssistantPreferences(firebaseUser?.uid);
  const { isEnabled: isPushEnabled, unregisterOnLogout: unregisterPushOnLogout } = usePushNotifications({ firebaseUser });
  const { mode, setMode, settingsOpen, setSettingsOpen } = useAppNavigation();
  const telegramIntegration = useTelegramConnection(firebaseUser);
  const telegramChat = useTelegramWebChat(firebaseUser, telegramIntegration.telegramConnection.isConnected, {
    active: mode === "cozy"
  });
  const handleOpenTelegramChatInCozy = useCallback(() => {
    setMode("cozy");
    setCozyTelegramOpenNonce((n) => n + 1);
  }, [setMode]);
  const reminderTelegramChat = useMemo(() => ({
    ...telegramChat,
    openChat: handleOpenTelegramChatInCozy
  }), [telegramChat, handleOpenTelegramChatInCozy]);
  const announcement = useAnnouncementMessage(firebaseUser);
  const {
    reminderTimelineColors, setReminderTimelineColors,
    darkMode, setDarkMode
  } = useDisplayPreferences();
  const toggleDarkMode = useCallback(() => setDarkMode((prev) => !prev), [setDarkMode]);

  const {
    isActivityReading,
    setIsActivityReading,
    accountMenuOpen,
    setAccountMenuOpen,
    accountMenuRef,
    activityDashboardRef,
    handleActivityDashboardScroll
  } = useAppShellUi({ mode, userId: firebaseUser?.uid });

  const {
    activityError,
    setError,
    archivedActivityIds,
    cursorDate,
    weekRangeOverride,
    navigateWeek,
    navigateDay,
    shiftDay,
    selectDayDate,
    goToday,
    focusDate,
    openDay,
    closeDay,
    weekSpineViewMode,
    cycleAnchorDate,
    monthAnchorDate,
    setWeekSpineView,
    navigateCycle,
    navigateMonth,
    setMonthAnchorDate,
    selectMonthDate,
    selectCycleDate,
    openCycleWeekEditor,
    openCycleWeekView,
    selectCycleWeek,
    focusCycleSummary,
    focusWeeklySummary,
    activityHeaderTitle,
    cycleData,
    activities,
    loading,
    categories,
    activityCategoryMap,
    activityTagMap,
    activitySheetMap,
    lockedActivities,
    resetOnLogout,
    handleManualCalendarSync,
    tagSearchTerms,
    setTagSearchTerms,
    tagSearchDraft,
    setTagSearchDraft,
    tagSearchLoading,
    tagSearchError,
    isSearchingTags,
    modalOpen,
    modalDefaultDate,
    modalDefaultEnd,
    modalDefaultTitle,
    modalInitialDraft,
    modalInitialWarning,
    modalMissingFields,
    modalEditingActivity,
    modalEditingAsSeries,
    modalSessionId,
    openAddActivity,
    openEditActivity,
    openEditActivityById,
    closeModal,
    handleEditSeries,
    handleToggleLock,
    handleAssignCategory,
    handleSetActivitySheets,
    handleSetActivityTags,
    handleCreateCategory,
    handleUpdateCategoryColor,
    handleDeleteCategory,
    handleSaveActivity,
    handleSaveActivityPlan,
    handleSaveTimes,
    handleFetchSeriesCount,
    handleDeleteActivity,
    handleDeleteSeries,
    handleDuplicateActivity,
    handleMoveActivityToDay,
    handleQuickUpdateSeries,
    calendarActivities,
    visibleActivities,
    displayedActivityCategoryMap,
    weekNamesState,
    visibleHeaderWeekStart
  } = useActivityWorkspace({
    mode,
    firebaseUser,
    calendarAccessToken,
    setCalendarAccessToken
  });

  const error = authError || activityError;

  useEffect(() => {
    if (!error) return undefined;
    const dismissIfOutsideToast = (event) => {
      if (event.target instanceof Element && event.target.closest(".error-banner")) return;
      setError(null);
      setAuthError(null);
    };
    document.addEventListener("pointerdown", dismissIfOutsideToast, true);
    document.addEventListener("focusin", dismissIfOutsideToast, true);
    return () => {
      document.removeEventListener("pointerdown", dismissIfOutsideToast, true);
      document.removeEventListener("focusin", dismissIfOutsideToast, true);
    };
  }, [error, setError, setAuthError]);

  const {
    saveActivityWithAssistantLearning,
    cozyActivityAssistantBridge
  } = useCozyActivityBridge({
    calendarAccessToken,
    archivedActivityIds,
    calendarActivities,
    visibleActivities,
    categories,
    activityTagMap,
    lockedActivities,
    assistantPreferences,
    openAddActivity,
    handleSaveActivity,
    handleSaveActivityPlan,
    handleReauthCalendar
  });

  const handleLogout = async () => {
    setAccountMenuOpen(false);
    setSettingsOpen(false);
    setIsActivityReading(false);
    setMode("activity");
    closeModal();
    closeDay();
    setTagSearchTerms([]);
    setTagSearchDraft("");
    await unregisterPushOnLogout();
    await authHandleLogout();
    resetOnLogout();
  };

  const {
    activityNotifications,
    activeActivityNotifications,
    dismissActivityNotification
  } = useActivityTelegramNotifications({
    firebaseUser,
    activities: calendarActivities.length > 0 ? calendarActivities : activities,
    archivedActivityIds,
    categories,
    activityCategoryMap
  });

  const mergedCozyReminderBridge = useMemo(() => {
    if (!cozyReminderBridge && activityNotifications.length === 0) return cozyReminderBridge;
    const reminderNotifs = cozyReminderBridge?.dueNotifications ?? [];
    const combinedNotifications = [...reminderNotifs, ...activityNotifications]
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
      .slice(-40);
    if (!cozyReminderBridge) return null;
    return {
      ...cozyReminderBridge,
      dueNotifications: combinedNotifications
    };
  }, [cozyReminderBridge, activityNotifications]);

  const headerInSummary = mode === "activity" && !isSearchingTags;
  const appHeader = (
    <AppHeader
        firebaseUser={firebaseUser}
        mode={mode}
        setMode={setMode}
        goToday={() => {
          goToday();
          if (weekSpineViewMode === "month") {
            const today = new Date();
            setMonthAnchorDate(new Date(today.getFullYear(), today.getMonth(), 1));
          }
        }}
        navigateDay={navigateDay}
        navigateWeek={weekSpineViewMode === "month" ? navigateMonth : weekSpineViewMode === "day" ? shiftDay : navigateWeek}
        activityHeaderTitle={activityHeaderTitle}
        weekStart={visibleHeaderWeekStart}
        weekNamesState={weekNamesState}
        weekSpineViewMode={weekSpineViewMode}
        setWeekSpineView={setWeekSpineView}
        cycleAnchorDate={cycleAnchorDate}
        onNavigateCycle={navigateCycle}
        onSelectLonthDate={selectCycleDate}
        tagSearchTerms={tagSearchTerms}
        setTagSearchTerms={setTagSearchTerms}
        tagSearchDraft={tagSearchDraft}
        setTagSearchDraft={setTagSearchDraft}
        openAddActivity={openAddActivity}
        cursorDate={cursorDate}
        calendarAccessToken={calendarAccessToken}
        accountMenuRef={accountMenuRef}
        accountMenuOpen={accountMenuOpen}
        setAccountMenuOpen={setAccountMenuOpen}
        setSettingsOpen={setSettingsOpen}
        handleLogout={handleLogout}
        hideViewSwitch={headerInSummary}
        hideLogo={headerInSummary}
        hideModeNav={headerInSummary}
        onSelectMode={(nextMode) => setMode(nextMode)}
        unreadCount={telegramChat.unreadCount}
        reminderDarkMode={darkMode}
        onToggleReminderDarkMode={toggleDarkMode}
      />
  );

  const [reminderHeaderCenterEl, setReminderHeaderCenterEl] = useState(null);
  const [reminderHeaderActionsEl, setReminderHeaderActionsEl] = useState(null);
  const [reminderTagSearchTerms, setReminderTagSearchTerms] = useState([]);
  const [reminderTagSearchDraft, setReminderTagSearchDraft] = useState("");
  const [reminderFullscreen, setReminderFullscreen] = useState(() => Boolean(typeof document !== "undefined" && document.fullscreenElement));
  useEffect(() => {
    const syncFullscreen = () => setReminderFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);
  const toggleReminderFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      // Ignore fullscreen rejection from non-user-gesture environments.
    }
  };

  const headerRightUtilities = (
    <HeaderRightUtilities
      firebaseUser={firebaseUser}
      tagSearchTerms={tagSearchTerms}
      setTagSearchTerms={setTagSearchTerms}
      tagSearchDraft={tagSearchDraft}
      setTagSearchDraft={setTagSearchDraft}
      accountMenuRef={accountMenuRef}
      accountMenuOpen={accountMenuOpen}
      setAccountMenuOpen={setAccountMenuOpen}
      setSettingsOpen={setSettingsOpen}
      handleLogout={handleLogout}
    />
  );

  return (
    <div className={`app app--${mode}${isActivityReading ? " is-reading" : ""}`}>
      {!headerInSummary && mode !== "cozy" && (
        mode === "reminder" ? (
          firebaseUser && (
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
                      className={`activity-day-view-theme-toggle${darkMode ? " is-dark" : ""}`}
                      onClick={toggleDarkMode}
                      aria-pressed={darkMode}
                      aria-label={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
                      title={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
                    >
                      {darkMode ? (
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="4" />
                          <path d="M12 2.5v2.2M12 19.3v2.2M4.93 4.93l1.56 1.56M17.51 17.51l1.56 1.56M2.5 12h2.2M19.3 12h2.2M4.93 19.07l1.56-1.56M17.51 6.49l1.56-1.56" />
                        </svg>
                      ) : (
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <path d="M20.2 14.3A8.2 8.2 0 0 1 9.7 3.8a8.2 8.2 0 1 0 10.5 10.5Z" />
                        </svg>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={toggleReminderFullscreen}
                      aria-pressed={reminderFullscreen}
                      aria-label={reminderFullscreen ? "ออกจากเต็มจอ" : "แสดง Reminder เต็มจอ"}
                      title={reminderFullscreen ? "ออกจากเต็มจอ" : "แสดง Reminder เต็มจอ"}
                    >
                      {reminderFullscreen ? "×" : "⛶"}
                    </button>
                  </div>
                </div>
                <HeaderRightUtilities
                  firebaseUser={firebaseUser}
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
          )
        ) : appHeader
      )}

      {firebaseUser && <AnnouncementTicker message={announcement.message} config={announcement.config} />}

      <CalendarConnectionOverlays
        firebaseUser={firebaseUser}
        calendarConnectionState={calendarConnectionState}
        tokenNearingExpiry={tokenNearingExpiry}
        handleReauthCalendar={handleReauthCalendar}
      />
      <FirestoreQuotaBanner quota={firestoreQuota} />

      {error && (
        <PopupLayerItem id="app-error" region="top-right" priority={90}>
          <div className="error-banner" role="alert">
            <span>{error}</span>
            {mode === "activity" && isReminderModeSuggestedError(error) && (
              <button
                type="button"
                className="error-banner-action"
                onClick={() => {
                  setError(null);
                  setAuthError(null);
                  setMode("reminder");
                }}
              >
                ไปที่ Reminder Mode
              </button>
            )}
          </div>
        </PopupLayerItem>
      )}
      {firebaseUser && activeActivityNotifications.map((notification) => (
        <PopupLayerItem
          key={notification.id}
          id={notification.id}
          region="top-left"
          priority={84}
          className="reminder-popup-surface"
        >
          <div className="due-alert-banner due-alert-banner--standard" role="alert">
            <span className="due-alert-standard-text">🔔 {notification.text}</span>
            <div className="due-alert-actions">
              <button
                type="button"
                className="btn-snooze"
                onClick={() => dismissActivityNotification(notification.id)}
              >
                รับทราบ
              </button>
            </div>
          </div>
        </PopupLayerItem>
      ))}
      <div className="app-workspace">
      <main className="app-main" id="app-workspace-content">
        {firebaseUser && (
          // Keep the reminder runtime mounted while Activity Mode is open.
          // Its due-check loop owns Telegram reminder delivery, so unmounting
          // it on every mode switch used to stop Telegram until the user
          // explicitly returned to Reminder Mode. `hidden` removes only its
          // visual layout; state, Firebase sync, and the notification loop
          // continue while this browser tab remains open.
          <div className="reminder-mode-runtime" hidden={mode !== "reminder"} aria-hidden={mode !== "reminder"}>
            <ReminderMode
              calendarAccessToken={calendarAccessToken}
              onReauthRequired={setCalendarAccessToken}
              archivedActivityIds={archivedActivityIds}
              isVisible={mode === "reminder"}
              firebaseUser={firebaseUser}
              activities={calendarActivities}
              categories={categories}
              activityCategoryMap={activityCategoryMap}
              lockedActivities={lockedActivities}
              onEditActivity={openEditActivity}
              onToggleActivityLock={handleToggleLock}
              timelineColors={reminderTimelineColors}
              telegramIntegration={telegramIntegration}
              telegramChat={reminderTelegramChat}
              isPushEnabled={isPushEnabled}
              headerCenterTarget={reminderHeaderCenterEl}
              headerActionTarget={reminderHeaderActionsEl}
              tagSearchTerms={reminderTagSearchTerms}
              tagSearchDraft={reminderTagSearchDraft}
              ActivityPopupComponent={ActivityPopup}
              onCozyReminderBridgeChange={setCozyReminderBridge}
            />
          </div>
        )}

        {firebaseUser && (
          <CozyDeskMode
            isVisible={mode === "cozy"}
            firebaseUser={firebaseUser}
            activities={calendarActivities.length > 0 ? calendarActivities : visibleActivities}
            archivedActivityIds={archivedActivityIds}
            categories={categories}
            activityCategoryMap={displayedActivityCategoryMap}
            calendarAccessToken={calendarAccessToken}
            telegramConnected={telegramIntegration.telegramConnection.isConnected}
            telegramMessages={telegramChat.messages}
            telegramUnreadCount={telegramChat.unreadCount}
            telegramError={telegramChat.error}
            openTelegramTabNonce={cozyTelegramOpenNonce}
            onSendTelegramMessage={telegramChat.sendChatMessage}
            onClearTelegramMessages={telegramChat.clearChatMessages}
            onMarkTelegramRead={telegramChat.markTelegramChatRead}
            cozyActivityAssistantBridge={cozyActivityAssistantBridge}
            cozyReminderBridge={mergedCozyReminderBridge}
            onSwitchToActivityMode={() => setMode("activity")}
            onSwitchToReminderMode={() => setMode("reminder")}
          />
        )}

        {mode === "activity" && (
          <React.Fragment>
            <ActivityAuthState
              authReady={authReady}
              firebaseUser={firebaseUser}
              privacyPolicyUrl={PRIVACY_POLICY_URL}
              handleLogin={handleLogin}
            />

            {/* Signed in to Firebase, but the Google Calendar consent hasn't
                happened yet (first sign-in denied Calendar scope), OR its
                token specifically expired mid-session. Show this only while
                there is no previously synced activity data to read. */}
            {firebaseUser && calendarConnectionState === "needs-reauth" && activities.length === 0 && (
              <div className="empty-state">
                <p>ต้องยืนยันตัวตนกับ Google Calendar อีกครั้งเพื่อดึงปฏิทินของคุณมาแสดง</p>
              </div>
            )}

            {firebaseUser && calendarConnectionState === "unavailable" && (
              <PopupLayerItem id="calendar-backend-unavailable" region="top-right" priority={80}><div className="error-banner" role="status">
                <span>ยังติดต่อ Calendar backend ไม่ได้ชั่วคราว — อาจกำลังเริ่มทำงาน</span>
                <button type="button" className="btn btn-outline" onClick={refreshCalendarConnection}>ลองเชื่อมต่อใหม่</button>
              </div></PopupLayerItem>
            )}

            {firebaseUser && loading && (
              <PopupLayerItem id="activity-loading" region="bottom-right" priority={10}><div className="loading-banner" role="status" aria-live="polite">
                กำลังโหลด...
              </div></PopupLayerItem>
            )}
            {firebaseUser && isSearchingTags && !tagSearchLoading && (
              <div className="tag-search-status">
                พบ {visibleActivities.length} กิจกรรมที่มี tag ตรงกับ{" "}
                {tagSearchTerms.map((t) => `#${t}`).join(" หรือ ")} (ค้นหาช่วง ±3 เดือนจากวันนี้)
              </div>
            )}

            {firebaseUser && (
              <div ref={activityDashboardRef} data-view={weekSpineViewMode} className={`dashboard activity-dashboard${(weekSpineViewMode === "day" || weekSpineViewMode === "week" || weekSpineViewMode === "four-weeks" || weekSpineViewMode === "month") && !isSearchingTags ? " has-summary-hero" : ""}`} onScroll={handleActivityDashboardScroll}>
                {isSearchingTags ? (
                  <TagSearchResults
                    activities={visibleActivities}
                    categories={categories}
                    activityCategoryMap={activityCategoryMap}
                    activityTagMap={activityTagMap}
                    searchTerms={tagSearchTerms}
                    loading={tagSearchLoading}
                    error={tagSearchError}
                    onEditActivity={openEditActivity}
                  />
                ) : (
                  <ActivityModeWeekSpine
                    summaryHeader={null}
                    headerUtilities={headerRightUtilities}
                    weekNamesState={weekNamesState}
                    anchorDate={cursorDate}
                    activities={visibleActivities}
                    categories={categories}
                    activityCategoryMap={displayedActivityCategoryMap}
                    activitiesLoading={loading}
                    activityTagMap={activityTagMap}
                    activitySheetMap={activitySheetMap}
                    onSetActivitySheets={handleSetActivitySheets}
                    onSetActivityLocation={async (activity, nextLocation) => {
                      if (!activity?.id) return false;
                      const normalizedId = normalizeActivityId(activity.id);
                      const trimmed = String(nextLocation || "").trim();
                      const body = {
                        summary: activity.summary || "",
                        start: activity.start,
                        end: activity.end,
                        location: trimmed
                      };
                      if (activity.description) body.description = activity.description;
                      await handleSaveActivity({
                        activityBody: body,
                        categoryId: activityCategoryMap[normalizedId] || null,
                        tags: activityTagMap[normalizedId] || [],
                        sheets: activitySheetMap[normalizedId] || [],
                        existingId: activity.id
                      });
                      return true;
                    }}
                    onSetActivityTags={handleSetActivityTags}
                    onQuickRenameActivity={async (activity, nextTitle) => {
                      const trimmed = String(nextTitle || "").trim();
                      if (!activity?.id || !trimmed || trimmed === (activity.summary || "").trim()) return true;
                      const normalizedId = normalizeActivityId(activity.id);
                      const body = {
                        summary: trimmed,
                        start: activity.start,
                        end: activity.end
                      };
                      if (activity.description) body.description = activity.description;
                      if (activity.location) body.location = activity.location;
                      await handleSaveActivity({
                        activityBody: body,
                        categoryId: activityCategoryMap[normalizedId] || null,
                        tags: activityTagMap[normalizedId] || [],
                        sheets: activitySheetMap[normalizedId] || [],
                        existingId: activity.id
                      });
                      return true;
                    }}
                    onAddActivity={openAddActivity}
                    onSelectDay={openDay}
                    onEditActivity={openEditActivity}
                    onSaveTimes={handleSaveTimes}
                    onRestoreArchivedActivity={async ({ calendarId, title, start, end, categoryId, tags, skipReload = false }) => handleSaveActivity({
                      activityBody: {
                        summary: title,
                        start: { dateTime: start.toISOString() },
                        end: { dateTime: end.toISOString() }
                      },
                      categoryId,
                      tags,
                      existingId: calendarId || undefined,
                      skipReload
                    })}
                    lockedActivities={lockedActivities}
                    onAssignCategory={handleAssignCategory}
                    onToggleLock={handleToggleLock}
                    onDeleteActivity={handleDeleteActivity}
                    onDeleteSeries={handleDeleteSeries}
                    onDuplicateActivity={handleDuplicateActivity}
                    onMoveActivityToDay={handleMoveActivityToDay}
                    onEditSeries={handleEditSeries}
                    onQuickUpdateSeries={handleQuickUpdateSeries}
                    onFetchSeriesCount={handleFetchSeriesCount}
                    onNavigateWeek={navigateWeek}
                    onNavigateDay={navigateDay}
                    onShiftDay={shiftDay}
                    onSelectDayDate={selectDayDate}
                    onGoToday={goToday}
                    activityHeaderTitle={activityHeaderTitle}
                    onFocusArchiveTimeline={focusDate}
                    onOpenArchiveDraft={(item, warning = "") => openAddActivity(item.start ? new Date(item.start) : new Date(cursorDate), { preserveTime: Boolean(item.start), end: item.end || null, title: item.title, warning, missingFields: [!item.start && "start", !item.end && "end"].filter(Boolean) })}
                    onEditArchivedActivity={openEditActivityById}
                    userId={firebaseUser.uid}
                    viewMode={weekSpineViewMode}
                    onSelectViewMode={setWeekSpineView}
                    weekRangeOverride={weekRangeOverride}
                    cycleStartDate={cycleAnchorDate}
                    monthAnchorDate={monthAnchorDate}
                    onSelectOverviewWeek={selectCycleWeek}
                    onSelectOverviewDay={focusDate}
                    onNavigateCycle={navigateCycle}
                    onNavigateMonth={navigateMonth}
                    onSelectLonthDate={selectCycleDate}
                    onSelectMonthDate={selectMonthDate}
                    onOpenOverviewWeekEditor={openCycleWeekEditor}
                    onOpenOverviewWeekView={openCycleWeekView}
                    onFocusOverviewSummary={focusCycleSummary}
                    onFocusWeekSummary={focusWeeklySummary}
                    onSwitchToReminderMode={() => setMode("reminder")}
                    onSelectAppMode={(nextMode) => setMode(nextMode)}
                    cozyUnreadCount={telegramChat.unreadCount}
                    cycleData={cycleData}
                    darkMode={darkMode}
                    onToggleDarkMode={toggleDarkMode}
                  />
                )}
              </div>
            )}
          </React.Fragment>
        )}
      </main>
      </div>

      <ActivityModal
        key={`activity-modal-${modalSessionId}`}
        open={modalOpen}
        defaultDate={modalDefaultDate}
        defaultEnd={modalDefaultEnd}
        defaultTitle={modalDefaultTitle}
        initialDraft={modalInitialDraft}
        initialWarning={modalInitialWarning}
        missingFields={modalMissingFields}
        initialActivity={modalEditingActivity}
        isSeries={modalEditingAsSeries}
        activities={activities}
        archivedActivityIds={archivedActivityIds}
        categories={categories}
        activityCategoryMap={activityCategoryMap}
        activityTagMap={activityTagMap}
        activitySheetMap={activitySheetMap}
        onCreateCategory={handleCreateCategory}
        onUpdateCategoryColor={handleUpdateCategoryColor}
        onDeleteCategory={handleDeleteCategory}
        onSave={saveActivityWithAssistantLearning}
        onDelete={handleDeleteActivity}
        onEditSeries={handleEditSeries}
        onDeleteSeries={handleDeleteSeries}
        onSwitchToReminderMode={() => setMode("reminder")}
        onSyncGoogleCalendar={handleManualCalendarSync}
        googleCalendarSyncing={loading}
        onClose={closeModal}
      />


      <SettingsDrawer
        open={settingsOpen}
        calendarAccessToken={calendarAccessToken}
        setCalendarTokenExpiresAtState={setCalendarTokenExpiresAtState}
        calendarTokenExpiresAtStorageKey={CALENDAR_TOKEN_EXPIRES_AT_STORAGE_KEY}
        onTestFirestoreQuota={handleTestFirestoreQuota}
        firestoreQuotaTestActive={Boolean(firestoreQuota?.simulated)}
        onClose={() => setSettingsOpen(false)}
        reminderTimelineColors={reminderTimelineColors}
        onReminderTimelineColorsChange={setReminderTimelineColors}
        assistantPreferences={assistantPreferences.values}
        assistantPreferenceCandidates={assistantPreferences.candidates}
        assistantPreferencesLoading={assistantPreferences.loading}
        onSaveAssistantPreference={assistantPreferences.save}
        onDeleteAssistantPreference={assistantPreferences.remove}
        onDismissAssistantPreferenceCandidate={assistantPreferences.dismissCandidate}
        calendarConnected={calendarConnectionState === "connected"}
        onDisconnectCalendar={async () => {
          const disconnected = await handleDisconnectCalendar();
          if (disconnected) window.location.reload();
        }}
      />

    </div>
  );
}
