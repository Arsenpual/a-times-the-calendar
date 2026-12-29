import React, { useCallback, useEffect, useMemo, useState } from "react";
import { useAppNavigation } from "./hooks/use-app-navigation.js";
import { useAppShellUi } from "./hooks/use-app-shell-ui.js";
import { useDisplayPreferences } from "../features/settings/hooks/use-display-preferences.js";
import ActivityPopup from "../features/activity/components/activity-popup.jsx";
import ActivityModal from "../features/activity/components/activity-modal.jsx";
import AccountDashboardWorkspace from "./components/account-dashboard-workspace.jsx";
import ReminderMode from "../features/reminder/components/reminder-mode.jsx";
import CozyDeskMode from "../features/cozy-desk/cozy-desk-mode.jsx";
import AnnouncementTicker from "../features/announcements/components/announcement-ticker.jsx";
import SettingsDrawer from "../features/settings/components/settings-drawer.jsx";
import NowIndicatorColorMenu from "../shared/ui/now-indicator-color-menu.jsx";
import { useActivityWorkspace } from "../features/activity/hooks/use-activity-workspace.js";
import { useCozyActivityBridge } from "../features/ai/hooks/use-cozy-activity-bridge.js";
import { useActivityRoomSession } from "../features/ai/hooks/use-activity-room-session.js";
import { buildActivityScreenContext } from "../domains/ai/mina-screen-context.js";
import { useAnnouncementMessage } from "../features/announcements/hooks/use-announcement-message.js";
import { useActivityTelegramNotifications } from "../features/notifications/hooks/use-activity-telegram-notifications.js";
import { usePushNotifications } from "../features/notifications/hooks/use-push-notifications.js";
import { useTelegramConnection } from "../features/notifications/hooks/use-telegram-connection.js";
import { useTelegramWebChat } from "../features/notifications/hooks/use-telegram-web-chat.js";
import AppHeader from "./components/app-header.jsx";
import HeaderRightUtilities, { TagSearchBar } from "./components/header-right-utilities.jsx";
import CalendarConnectionOverlays from "../features/calendar-connection/components/calendar-connection-overlays.jsx";
import FirestoreQuotaBanner from "./components/firestore-quota-banner.jsx";
import AccountActivityWorkspace, { SharedActivityTopBanners } from "./components/account-activity-workspace.jsx";
import ReminderUnifiedHeader from "./components/reminder-unified-header.jsx";
import { useActivityRoomNotificationsAndReminderShell } from "../features/ai/hooks/use-activity-room-notifications.js";
import { useGuestSharedSession } from "./hooks/use-guest-shared-session.js";
import { PopupLayerItem } from "../shared/ui/popup-layer.jsx";
import { setFirestoreQuotaStatus, useFirestoreQuotaStatus } from "../shared/api/firestore-quota-status.js";
import { isReminderModeSuggestedError } from "../domains/schedule/timeline-layout.js";
import { SharedAndGuestModals } from "../features/activity/components/shared-activity-overlay.jsx";
import { useGuestBackupAndMigration } from "./hooks/use-guest-backup-and-migration.js";
import { isCozyDeskLocalhostAllowed } from "../shared/lib/cozy-availability.js";

const PRIVACY_POLICY_URL = `${import.meta.env.BASE_URL}privacy.html`;
const loadCozyAiFeature = () => import("../features/ai/index.ts");

// Reset all feature state and effect subscriptions when the Firebase identity
// changes. Mode switches keep this boundary mounted so reminder timers continue.
export default function AccountApp({ auth }) {
  const cozyAllowed = isCozyDeskLocalhostAllowed();
  const [cozyTelegramOpenNonce, setCozyTelegramOpenNonce] = useState(0);
  const [cozyReminderBridge, setCozyReminderBridge] = useState(null);
  const firestoreQuota = useFirestoreQuotaStatus();
  const handleTestFirestoreQuota = useCallback(() => {
    if (firestoreQuota) { setFirestoreQuotaStatus(null); return; }
    setFirestoreQuotaStatus({
      metric: "documentReads", remaining: 0, dailyLimit: 50_000,
      resetsAt: new Date(Date.now() + 15 * 60 * 1000).toISOString(),
      resetTimeZone: "America/Los_Angeles", simulated: true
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
  const { isEnabled: isPushEnabled, unregisterOnLogout: unregisterPushOnLogout } = usePushNotifications({ firebaseUser });
  const { mode, setMode, settingsOpen, setSettingsOpen } = useAppNavigation();
  const activityRoom = useActivityRoomSession({
    firebaseUser,
    authReady,
    mode,
    isGuest: authReady && !firebaseUser
  });
  const [activityTagSearchOpen, setActivityTagSearchOpen] = useState(false);
  const telegramIntegration = useTelegramConnection(firebaseUser);
  const telegramChat = useTelegramWebChat(firebaseUser, telegramIntegration.telegramConnection.isConnected, {
    active: mode === "cozy" || activityRoom.capabilities.telegramNotifications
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
    activityBufferMap,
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
    visibleHeaderWeekStart,
    stagedReplacementDrafts,
    clearStagedReplacementDraft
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
    cozyActivityAssistantBridge
  } = useCozyActivityBridge({
    calendarAccessToken,
    archivedActivityIds,
    openAddActivity,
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
    clearActivityNotifications
  } = useActivityTelegramNotifications({
    firebaseUser,
    activities: calendarActivities.length > 0 ? calendarActivities : activities,
    archivedActivityIds,
    categories,
    activityCategoryMap
  });

  const handleClearTelegramFeed = useCallback(async () => {
    clearActivityNotifications();
    cozyReminderBridge?.clearDueNotifications?.();
    if (telegramIntegration.telegramConnection.isConnected) {
      await telegramChat.clearChatMessages();
    }
  }, [
    clearActivityNotifications,
    cozyReminderBridge,
    telegramIntegration.telegramConnection.isConnected,
    telegramChat,
  ]);

  const mergedCozyReminderBridge = useMemo(() => {
    if (!cozyReminderBridge && activityNotifications.length === 0) return cozyReminderBridge;
    const reminderNotifs = cozyReminderBridge?.dueNotifications ?? [];
    const combinedNotifications = [...reminderNotifs, ...activityNotifications]
      .sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0))
      .slice(-40);
    return {
      ...(cozyReminderBridge || {}),
      dueNotifications: combinedNotifications
    };
  }, [cozyReminderBridge, activityNotifications]);

  // Immediately refresh Telegram unread count / chat when a due Reminder or Activity notification fires
  const lastDueNotificationId = mergedCozyReminderBridge?.dueNotifications?.at(-1)?.id ?? null;
  const telegramRefreshNow = telegramChat.refreshNow;
  useEffect(() => {
    if (!lastDueNotificationId || !telegramIntegration.telegramConnection.isConnected) return undefined;
    const timer = window.setTimeout(() => {
      void telegramRefreshNow?.();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [lastDueNotificationId, telegramIntegration.telegramConnection.isConnected, telegramRefreshNow]);

  const [reminderHeaderCenterEl, setReminderHeaderCenterEl] = useState(null);
  const [reminderHeaderActionsEl, setReminderHeaderActionsEl] = useState(null);
  const [reminderTagSearchTerms, setReminderTagSearchTerms] = useState([]);
  const [reminderTagSearchDraft, setReminderTagSearchDraft] = useState("");

  const sharedSession = useGuestSharedSession({
    firebaseUser,
    mode,
    setMode,
    setAccountMenuOpen,
    setSettingsOpen,
    handleLogout,
    selectDayDate,
    weekSpineViewMode,
    setWeekSpineView,
    visibleActivities,
    categories,
    displayedActivityCategoryMap,
    activityTagMap,
    activitySheetMap,
    lockedActivities,
    tagSearchTerms,
    archivedActivityIds,
    openEditActivity,
    handleCreateCategory,
    handleSaveActivity
  });
  const {
    guestLocal,
    isGuestShareMode,
    effectiveMode,
    sharedActivityId,
    sharedActivityStatus,
    sharedActivity,
    sharedDetailOpen,
    setSharedDetailOpen,
    sharedEntryPromptOpen,
    sharedPreviewFocus,
    handlePreviewSharedInApp,
    handleDismissEntryPrompt,
    sharedImportedLocally,
    sharedImporting,
    sharedImportError,
    enterGuestMode,
    handleEnterGuestModeFromAccount,
    exitGuestMode,
    notifyGuestLimitation,
    notifySaveSharedRequired,
    handleSelectAppMode,
    guestSharedEventIdSet,
    isUnsavedSharedTarget,
    handleImportSharedToLocal,
    effectiveTimelineActivities,
    effectiveTimelineCategories,
    effectiveTimelineCategoryMap,
    effectiveTimelineTagMap,
    effectiveTimelineSheetMap,
    guestTagFilteredActivities,
    effectiveLockedActivities,
    handleGuestEditSeries
  } = sharedSession;

  const {
    reminderTimelineBridge,
    reminderFullscreen,
    toggleReminderFullscreen
  } = useActivityRoomNotificationsAndReminderShell({
    activityRoom,
    telegramMessages: telegramChat.messages,
    mergedCozyReminderBridge,
    cozyReminderBridge,
    setMode,
    setCozyTelegramOpenNonce,
    firebaseUser,
    effectiveMode
  });

  const activityScreenContext = useMemo(
    () =>
      buildActivityScreenContext({
        active: activityRoom.capabilities.screenContext,
        viewMode: weekSpineViewMode,
        cursorDate,
        monthAnchorDate,
        cycleAnchorDate,
        weekRangeOverride,
        headerTitle: activityHeaderTitle,
        activities: calendarActivities.length > 0 ? calendarActivities : visibleActivities,
        archivedActivityIds,
        categories,
        activityCategoryMap: displayedActivityCategoryMap,
        activityTagMap,
        lockedActivities,
      }),
    [
      activityRoom.capabilities.screenContext,
      weekSpineViewMode,
      cursorDate,
      monthAnchorDate,
      cycleAnchorDate,
      weekRangeOverride,
      activityHeaderTitle,
      calendarActivities,
      visibleActivities,
      archivedActivityIds,
      categories,
      displayedActivityCategoryMap,
      activityTagMap,
      lockedActivities,
    ]
  );
  const effectiveHeaderInSummary = effectiveMode === "activity" && !isSearchingTags;

  const appHeader = (
    <AppHeader
      firebaseUser={firebaseUser}
      isGuest={isGuestShareMode}
      onLogin={handleLogin}
      onEnterGuestMode={handleEnterGuestModeFromAccount}
      onExitGuestMode={exitGuestMode}
      mode={effectiveMode}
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
      hideViewSwitch={effectiveHeaderInSummary}
      hideLogo={effectiveHeaderInSummary}
      hideModeNav={effectiveHeaderInSummary}
      onSelectMode={handleSelectAppMode}
      unreadCount={firebaseUser ? telegramChat.unreadCount : 0}
      reminderDarkMode={darkMode}
      onToggleReminderDarkMode={toggleDarkMode}
    />
  );

  const isActivityTagSearchVisible = activityTagSearchOpen || tagSearchTerms.length > 0 || Boolean(tagSearchDraft);
  const handleToggleActivityTagSearch = useCallback(() => {
    if (isActivityTagSearchVisible) {
      setTagSearchTerms([]);
      setTagSearchDraft("");
      setActivityTagSearchOpen(false);
    } else {
      setActivityTagSearchOpen(true);
    }
  }, [isActivityTagSearchVisible, setTagSearchTerms, setTagSearchDraft]);
  const activityTagSearchBar = isActivityTagSearchVisible ? (
    <TagSearchBar
      alwaysExpanded
      autoFocus={activityTagSearchOpen}
      tagSearchTerms={tagSearchTerms}
      setTagSearchTerms={setTagSearchTerms}
      tagSearchDraft={tagSearchDraft}
      setTagSearchDraft={setTagSearchDraft}
      onClose={() => {
        setTagSearchTerms([]);
        setTagSearchDraft("");
        setActivityTagSearchOpen(false);
      }}
    />
  ) : null;

  const guestBackup = useGuestBackupAndMigration({
    firebaseUser, guestLocal, categories, handleCreateCategory, handleSaveActivity, setError
  });

  const headerRightUtilities = (
    <HeaderRightUtilities
      firebaseUser={firebaseUser}
      isGuest={isGuestShareMode}
      onLogin={handleLogin}
      onEnterGuestMode={handleEnterGuestModeFromAccount}
      onExitGuestMode={exitGuestMode}
      onExportGuestIcs={!firebaseUser ? guestBackup.handleExportGuestIcs : null}
      onExportGuestBackup={!firebaseUser ? guestBackup.handleExportGuestBackup : null}
      onImportGuestBackup={!firebaseUser ? guestBackup.handleImportGuestBackup : null}
      tagSearchTerms={tagSearchTerms}
      setTagSearchTerms={setTagSearchTerms}
      tagSearchDraft={tagSearchDraft}
      setTagSearchDraft={setTagSearchDraft}
      hideTagSearch={effectiveMode === "activity"}
      accountMenuRef={accountMenuRef}
      accountMenuOpen={accountMenuOpen}
      setAccountMenuOpen={setAccountMenuOpen}
      setSettingsOpen={setSettingsOpen}
      handleLogout={handleLogout}
      onToggleMinaChat={cozyAllowed ? (firebaseUser ? activityRoom.toggleMinaInvitation : () => notifyGuestLimitation("เชิญMR. Zettascaleเข้าห้องทำงาน")) : null}
      minaChatOpen={cozyAllowed ? activityRoom.isMinaInvited : false}
      activityRoom={cozyAllowed ? activityRoom : null}
    />
  );

  return (
    <div className={`app app--${effectiveMode}${isActivityReading ? " is-reading" : ""}`}>
      {!effectiveHeaderInSummary && effectiveMode !== "cozy" && effectiveMode !== "dashboard" && (
        effectiveMode === "reminder" ? (
          firebaseUser && (
            <ReminderUnifiedHeader
              setReminderHeaderCenterEl={setReminderHeaderCenterEl}
              setMode={setMode}
              telegramChat={telegramChat}
              setReminderHeaderActionsEl={setReminderHeaderActionsEl}
              toggleReminderFullscreen={toggleReminderFullscreen}
              reminderFullscreen={reminderFullscreen}
              firebaseUser={firebaseUser}
              isGuestShareMode={isGuestShareMode}
              handleLogin={handleLogin}
              handleEnterGuestModeFromAccount={handleEnterGuestModeFromAccount}
              exitGuestMode={exitGuestMode}
              reminderTagSearchTerms={reminderTagSearchTerms}
              setReminderTagSearchTerms={setReminderTagSearchTerms}
              reminderTagSearchDraft={reminderTagSearchDraft}
              setReminderTagSearchDraft={setReminderTagSearchDraft}
              accountMenuRef={accountMenuRef}
              accountMenuOpen={accountMenuOpen}
              setAccountMenuOpen={setAccountMenuOpen}
              setSettingsOpen={setSettingsOpen}
              handleLogout={handleLogout}
            />
          )
        ) : appHeader
      )}

      <SharedActivityTopBanners
        sharedSession={sharedSession}
        handleLogin={handleLogin}
      />

      {firebaseUser && effectiveMode !== "dashboard" && <AnnouncementTicker message={announcement.message} config={announcement.config} />}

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
            {firebaseUser && effectiveMode === "activity" && isReminderModeSuggestedError(error) && (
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
      <div className="app-workspace">
      <main className="app-main" id="app-workspace-content">
        {firebaseUser && (
          // Keep the reminder runtime mounted while Activity Mode is open.
          // Its due-check loop owns Telegram reminder delivery, so unmounting
          // it on every mode switch used to stop Telegram until the user
          // explicitly returned to Reminder Mode. `hidden` removes only its
          // visual layout; state, Firebase sync, and the notification loop
          // continue while this browser tab remains open.
          <div className="reminder-mode-runtime" hidden={effectiveMode !== "reminder"} aria-hidden={effectiveMode !== "reminder"}>
            <ReminderMode
              calendarAccessToken={calendarAccessToken}
              onReauthRequired={setCalendarAccessToken}
              archivedActivityIds={archivedActivityIds}
              isVisible={effectiveMode === "reminder"}
              firebaseUser={firebaseUser}
              activities={calendarActivities.length > 0 ? calendarActivities : visibleActivities}
              categories={effectiveTimelineCategories}
              activityCategoryMap={effectiveTimelineCategoryMap}
              activityBufferMap={activityBufferMap}
              lockedActivities={effectiveLockedActivities}
              onEditActivity={(activity) => {
                if (activity?.id && guestSharedEventIdSet.has(activity.id)) {
                  setSharedDetailOpen(true);
                  return;
                }
                openEditActivity(activity);
              }}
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

        {cozyAllowed && firebaseUser && (
          <CozyDeskMode
            loadAiModule={loadCozyAiFeature}
            isVisible={effectiveMode === "cozy"}
            firebaseUser={firebaseUser}
            activities={calendarActivities.length > 0 ? calendarActivities : visibleActivities}
            archivedActivityIds={archivedActivityIds}
            categories={effectiveTimelineCategories}
            activityCategoryMap={effectiveTimelineCategoryMap}
            calendarAccessToken={calendarAccessToken}
            telegramConnected={telegramIntegration.telegramConnection.isConnected}
            telegramMessages={telegramChat.messages}
            telegramUnreadCount={telegramChat.unreadCount}
            telegramError={telegramChat.error}
            openTelegramTabNonce={cozyTelegramOpenNonce}
            onSendTelegramMessage={telegramChat.sendChatMessage}
            onClearTelegramMessages={handleClearTelegramFeed}
            onMarkTelegramRead={telegramChat.markTelegramChatRead}
            cozyActivityAssistantBridge={cozyActivityAssistantBridge}
            cozyReminderBridge={mergedCozyReminderBridge}
            onSwitchToActivityMode={() => setMode("activity")}
            onSwitchToReminderMode={() => setMode("reminder")}
            floatingChatOpen={activityRoom.isActivityChatVisible}
            onCloseFloatingChat={() => {
              setCozyTelegramOpenNonce(0);
              activityRoom.closeChatDrawer();
            }}
            screenContext={activityScreenContext}
            activityRoomVoice={activityRoom.voice}
            activityRoomSmartHome={activityRoom.smartHome}
          />
        )}
        {effectiveMode === "dashboard" && (
          <AccountDashboardWorkspace
            firebaseUser={firebaseUser} isGuestShareMode={isGuestShareMode}
            effectiveTimelineActivities={effectiveTimelineActivities} effectiveTimelineCategories={effectiveTimelineCategories}
            effectiveTimelineCategoryMap={effectiveTimelineCategoryMap} effectiveLockedActivities={effectiveLockedActivities}
            sharedActivityStatus={sharedActivityStatus} loading={loading} cursorDate={cursorDate}
            navigateWeek={navigateWeek} goToday={goToday} openAddActivity={openAddActivity}
            isUnsavedSharedTarget={isUnsavedSharedTarget} notifySaveSharedRequired={notifySaveSharedRequired}
            openEditActivity={openEditActivity} selectDayDate={selectDayDate} setWeekSpineView={setWeekSpineView}
            setMode={setMode} handleSelectAppMode={handleSelectAppMode} telegramChat={telegramChat}
            darkMode={darkMode} toggleDarkMode={toggleDarkMode} handleManualCalendarSync={handleManualCalendarSync}
            setSettingsOpen={setSettingsOpen} reminderBridge={cozyReminderBridge} />
        )}
        {effectiveMode === "activity" && (
          <AccountActivityWorkspace
            isGuestShareMode={isGuestShareMode}
            authReady={authReady}
            firebaseUser={firebaseUser}
            PRIVACY_POLICY_URL={PRIVACY_POLICY_URL}
            handleLogin={handleLogin}
            enterGuestMode={enterGuestMode}
            calendarConnectionState={calendarConnectionState}
            activities={activities}
            refreshCalendarConnection={refreshCalendarConnection}
            loading={loading}
            isSearchingTags={isSearchingTags}
            tagSearchLoading={tagSearchLoading}
            guestTagFilteredActivities={guestTagFilteredActivities}
            visibleActivities={visibleActivities}
            tagSearchTerms={tagSearchTerms}
            activityDashboardRef={activityDashboardRef}
            weekSpineViewMode={weekSpineViewMode}
            handleActivityDashboardScroll={handleActivityDashboardScroll}
            effectiveTimelineActivities={effectiveTimelineActivities}
            effectiveTimelineCategories={effectiveTimelineCategories}
            effectiveTimelineCategoryMap={effectiveTimelineCategoryMap}
            effectiveTimelineTagMap={effectiveTimelineTagMap}
            effectiveTimelineSheetMap={effectiveTimelineSheetMap}
            tagSearchError={tagSearchError}
            isUnsavedSharedTarget={isUnsavedSharedTarget}
            notifySaveSharedRequired={notifySaveSharedRequired}
            openEditActivity={openEditActivity}
            headerRightUtilities={headerRightUtilities}
            isActivityTagSearchVisible={isActivityTagSearchVisible}
            handleToggleActivityTagSearch={handleToggleActivityTagSearch}
            activityTagSearchBar={activityTagSearchBar}
            reminderTimelineBridge={reminderTimelineBridge}
            weekNamesState={weekNamesState}
            cursorDate={cursorDate}
            sharedActivityId={sharedActivityId}
            sharedPreviewFocus={sharedPreviewFocus}
            sharedActivityStatus={sharedActivityStatus}
            handleSetActivitySheets={handleSetActivitySheets}
            guestLocal={guestLocal}
            handleSaveActivity={handleSaveActivity}
            activityCategoryMap={activityCategoryMap}
            activityTagMap={activityTagMap}
            handleSetActivityTags={handleSetActivityTags}
            openAddActivity={openAddActivity}
            openDay={openDay}
            handleSaveTimes={handleSaveTimes}
            effectiveLockedActivities={effectiveLockedActivities}
            handleAssignCategory={handleAssignCategory}
            handleToggleLock={handleToggleLock}
            handleDeleteActivity={handleDeleteActivity}
            handleDeleteSeries={handleDeleteSeries}
            handleDuplicateActivity={handleDuplicateActivity}
            handleMoveActivityToDay={handleMoveActivityToDay}
            handleEditSeries={handleEditSeries}
            handleGuestEditSeries={handleGuestEditSeries}
            handleQuickUpdateSeries={handleQuickUpdateSeries}
            handleFetchSeriesCount={handleFetchSeriesCount}
            navigateWeek={navigateWeek}
            navigateDay={navigateDay}
            shiftDay={shiftDay}
            selectDayDate={selectDayDate}
            goToday={goToday}
            activityHeaderTitle={activityHeaderTitle}
            focusDate={focusDate}
            openEditActivityById={openEditActivityById}
            setWeekSpineView={setWeekSpineView}
            weekRangeOverride={weekRangeOverride}
            cycleAnchorDate={cycleAnchorDate}
            monthAnchorDate={monthAnchorDate}
            selectCycleWeek={selectCycleWeek}
            navigateCycle={navigateCycle}
            navigateMonth={navigateMonth}
            selectCycleDate={selectCycleDate}
            selectMonthDate={selectMonthDate}
            openCycleWeekEditor={openCycleWeekEditor}
            openCycleWeekView={openCycleWeekView}
            focusCycleSummary={focusCycleSummary}
            focusWeeklySummary={focusWeeklySummary}
            setMode={setMode}
            handleSelectAppMode={handleSelectAppMode}
            telegramChat={telegramChat}
            cycleData={cycleData}
            stagedReplacementDrafts={stagedReplacementDrafts}
            clearStagedReplacementDraft={clearStagedReplacementDraft}
            darkMode={darkMode}
            toggleDarkMode={toggleDarkMode}
          />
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
        activities={effectiveTimelineActivities}
        archivedActivityIds={archivedActivityIds}
        categories={effectiveTimelineCategories}
        activityCategoryMap={effectiveTimelineCategoryMap}
        activityTagMap={effectiveTimelineTagMap}
        activitySheetMap={effectiveTimelineSheetMap}
        activityBufferMap={firebaseUser ? activityBufferMap : guestLocal.activityBufferMap}
        onCreateCategory={firebaseUser ? handleCreateCategory : guestLocal.createCategory}
        onUpdateCategoryColor={firebaseUser ? handleUpdateCategoryColor : guestLocal.updateCategoryColor}
        onDeleteCategory={firebaseUser ? handleDeleteCategory : guestLocal.deleteCategory}
        onSave={async (payload) => {
          const isStaged = Boolean(modalEditingActivity?.isStagedDuplicate);
          const saveFn = firebaseUser ? handleSaveActivity : guestLocal.saveActivity;
          const result = await saveFn(isStaged ? { ...payload, existingId: null } : payload);
          if (isStaged && result !== false) {
            modalEditingActivity?.onModalSaved?.();
          }
          return result;
        }}
        onDelete={async (id) => {
          if (modalEditingActivity?.isStagedDuplicate) {
            modalEditingActivity?.onModalDeleted?.();
            return;
          }
          return (firebaseUser ? handleDeleteActivity : guestLocal.deleteActivity)(id);
        }}
        onEditSeries={firebaseUser ? handleEditSeries : handleGuestEditSeries}
        onDeleteSeries={firebaseUser ? handleDeleteSeries : guestLocal.deleteSeries}
        onSwitchToReminderMode={firebaseUser ? () => setMode("reminder") : null}
        onSyncGoogleCalendar={firebaseUser ? handleManualCalendarSync : () => notifyGuestLimitation("ซิงก์ Google Calendar อัตโนมัติ")}
        googleCalendarSyncing={firebaseUser ? loading : false}
        isGuest={isGuestShareMode}
        onImportSharedToLocal={sharedActivity && !sharedImportedLocally ? handleImportSharedToLocal : null}
        onClose={closeModal}
      />


      <NowIndicatorColorMenu
        currentColor={reminderTimelineColors?.nowIndicator}
        onChangeColor={(color) => setReminderTimelineColors({ nowIndicator: color })}
      />

      <SettingsDrawer
        open={settingsOpen}
        firebaseUser={firebaseUser}
        calendarAccessToken={calendarAccessToken}
        setCalendarTokenExpiresAtState={setCalendarTokenExpiresAtState}
        calendarTokenExpiresAtStorageKey={CALENDAR_TOKEN_EXPIRES_AT_STORAGE_KEY}
        onTestFirestoreQuota={handleTestFirestoreQuota}
        firestoreQuotaTestActive={Boolean(firestoreQuota?.simulated)}
        onClose={() => setSettingsOpen(false)}
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
        reminderTimelineColors={reminderTimelineColors}
        onReminderTimelineColorsChange={setReminderTimelineColors}
        calendarConnected={calendarConnectionState === "connected"}
        onDisconnectCalendar={async () => {
          const disconnected = await handleDisconnectCalendar();
          if (disconnected) window.location.reload();
        }}
      />

      <SharedAndGuestModals
        showMigration={Boolean(firebaseUser && calendarConnectionState === "connected" && !guestBackup.guestMigrationDismissed && guestBackup.guestMigratableCount > 0)}
        guestBackup={guestBackup}
        onClearGuestData={() => { guestLocal.clearAllGuestData(); guestBackup.setGuestMigrationDismissed(true); }}
        sharedEntryPromptOpen={sharedEntryPromptOpen}
        sharedDetailOpen={sharedDetailOpen}
        isGuestShareMode={isGuestShareMode}
        sharedActivity={sharedActivity}
        sharedImportedLocally={sharedImportedLocally}
        sharedImporting={sharedImporting}
        sharedImportError={sharedImportError}
        onImportSharedToLocal={handleImportSharedToLocal}
        onPreviewEntryPrompt={handlePreviewSharedInApp}
        onCloseEntryPrompt={handleDismissEntryPrompt}
        onCloseDetail={() => setSharedDetailOpen(false)}
      />
    </div>
  );
}
