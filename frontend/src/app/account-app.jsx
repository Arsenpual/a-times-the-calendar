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
import { useActivityRoomSession } from "./hooks/use-activity-room-session.js";
import { buildActivityScreenContext } from "./lib/mina-screen-context.js";
import { pickNewActivityRoomNotification } from "../shared/lib/mina-voice-tts.js";
import { useAnnouncementMessage } from "../features/announcements/hooks/use-announcement-message.js";
import { useActivityTelegramNotifications } from "../features/notifications/hooks/use-activity-telegram-notifications.js";
import { usePushNotifications } from "../features/notifications/hooks/use-push-notifications.js";
import { useTelegramConnection } from "../features/notifications/hooks/use-telegram-connection.js";
import { useTelegramWebChat } from "../features/notifications/hooks/use-telegram-web-chat.js";
import AppHeader from "./components/app-header.jsx";
import HeaderRightUtilities, { TagSearchBar } from "./components/header-right-utilities.jsx";
import BrandWordmark from "../shared/ui/brand-wordmark.jsx";
import ActivityAppModeSwitch from "../features/activity/components/activity-app-mode-switch.jsx";
import CalendarConnectionOverlays from "../features/calendar-connection/components/calendar-connection-overlays.jsx";
import ActivityAuthState from "./components/activity-auth-state.jsx";
import FirestoreQuotaBanner from "./components/firestore-quota-banner.jsx";
import { PopupLayerItem } from "../shared/ui/popup-layer.jsx";
import { setFirestoreQuotaStatus, useFirestoreQuotaStatus } from "../shared/api/firestore-quota-status.js";
import { isReminderModeSuggestedError } from "../shared/lib/timeline-layout.js";
import { normalizeActivityId } from "../shared/lib/id-utils.js";
import {
  getFullscreenElement,
  isFullscreenShortcut,
  toggleDocumentFullscreen
} from "../shared/lib/fullscreen-utils.js";
import { fetchPublicSharedActivity } from "../features/activity/api/shares.js";
import {
  expandSharedActivityEvents,
  getSharedActivityAnchorDate,
  parseShareIdFromLocation
} from "../features/activity/lib/activity-share-utils.js";
import {
  SharedActivityBanner,
  SharedActivityDetailModal,
  SharedActivityEntryModal
} from "../features/activity/components/shared-activity-overlay.jsx";
import {
  persistGuestModeEnabled,
  readInitialGuestModeEnabled,
  useGuestLocalActivities
} from "../features/activity/hooks/use-guest-local-activities.js";

const GUEST_SHARE_CATEGORY = { id: "shared-activity", name: "กิจกรรมที่แชร์", color: "#2f5bd8" };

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

  // Activity Room: when a new Activity/Reminder notification arrives while Mina is in the room
  // (even if the chat window was closed), open the Telegram chat first, wait briefly for audio/UI
  // to settle, and then have Mina read the notification aloud.
  const roomNotifJoinedAtRef = React.useRef(0);
  const roomNotifSeenIdsRef = React.useRef(new Set());
  const roomNotifSeenTextsRef = React.useRef(new Map());
  const roomNotifSpeakTimerRef = React.useRef(null);
  const wasMinaInActivityRoomRef = React.useRef(false);

  useEffect(() => {
    const inRoom = activityRoom.isMinaInActivityRoom;
    if (inRoom && !wasMinaInActivityRoomRef.current) {
      roomNotifJoinedAtRef.current = Date.now();
      let persistedSeen = [];
      try {
        const raw = window.sessionStorage.getItem("times.activity-room.seen-notif-ids");
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) persistedSeen = parsed.map(String);
      } catch {
        // Ignore sessionStorage errors.
      }
      roomNotifSeenIdsRef.current = new Set([
        ...persistedSeen,
        ...(telegramChat.messages || []).map((m) => String(m.id)),
        ...(mergedCozyReminderBridge?.dueNotifications || []).map((r) => String(r.id)),
      ]);
      roomNotifSeenTextsRef.current = new Map();
    } else if (!inRoom && wasMinaInActivityRoomRef.current) {
      if (roomNotifSpeakTimerRef.current) {
        window.clearTimeout(roomNotifSpeakTimerRef.current);
        roomNotifSpeakTimerRef.current = null;
      }
    }
    wasMinaInActivityRoomRef.current = inRoom;
  }, [activityRoom.isMinaInActivityRoom, telegramChat.messages, mergedCozyReminderBridge]);

  useEffect(() => {
    if (!activityRoom.isMinaInActivityRoom) return undefined;
    const nextNotification = pickNewActivityRoomNotification({
      telegramMessages: telegramChat.messages,
      reminderDueNotifications: mergedCozyReminderBridge?.dueNotifications ?? [],
      seenIds: roomNotifSeenIdsRef.current,
      seenTextTimestamps: roomNotifSeenTextsRef.current,
      mountedAtMs: roomNotifJoinedAtRef.current,
    });
    if (!nextNotification) return undefined;

    try {
      const recentIds = Array.from(roomNotifSeenIdsRef.current).slice(-50);
      window.sessionStorage.setItem("times.activity-room.seen-notif-ids", JSON.stringify(recentIds));
    } catch {
      // Ignore sessionStorage errors.
    }

    // 1. Open chat drawer & switch to Telegram layer first.
    activityRoom.openChatDrawer();
    setCozyTelegramOpenNonce((n) => n + 1);

    // 2. Open Telegram chat immediately, then delay TTS (~2200ms) so UI & audio
    // pipeline finish settling and the opening words are never clipped.
    if (roomNotifSpeakTimerRef.current) {
      window.clearTimeout(roomNotifSpeakTimerRef.current);
    }
    if (activityRoom.voice.supported && activityRoom.voice.enabled) {
      const isActivityNotif =
        /^activity\//i.test(nextNotification.text) || String(nextNotification.id || "").startsWith("act:");
      const ttsSource = isActivityNotif ? "activity-notification" : "reminder-notification";
      roomNotifSpeakTimerRef.current = window.setTimeout(() => {
        roomNotifSpeakTimerRef.current = null;
        activityRoom.speakRoomText(nextNotification.text, {
          id: nextNotification.id,
          source: ttsSource,
        });
      }, 2200);
    }
    return undefined;
  }, [
    activityRoom.isMinaInActivityRoom,
    activityRoom.openChatDrawer,
    activityRoom.speakRoomText,
    activityRoom.voice.supported,
    activityRoom.voice.enabled,
    telegramChat.messages,
    mergedCozyReminderBridge,
  ]);

  useEffect(() => () => {
    if (roomNotifSpeakTimerRef.current) {
      window.clearTimeout(roomNotifSpeakTimerRef.current);
    }
  }, []);

  const reminderTimelineBridge = useMemo(() => {
    if (!cozyReminderBridge) return null;
    return {
      reminders: cozyReminderBridge.reminders || [],
      getSlotsOnDate: cozyReminderBridge.getSlotsOnDate || null,
      describeReminder: cozyReminderBridge.describeReminder || null,
      onEditReminder: (reminder) => {
        if (!reminder) return;
        setMode("reminder");
        cozyReminderBridge.startEdit?.(reminder);
      }
    };
  }, [cozyReminderBridge, setMode]);

  const [reminderHeaderCenterEl, setReminderHeaderCenterEl] = useState(null);
  const [reminderHeaderActionsEl, setReminderHeaderActionsEl] = useState(null);
  const [reminderTagSearchTerms, setReminderTagSearchTerms] = useState([]);
  const [reminderTagSearchDraft, setReminderTagSearchDraft] = useState("");
  const [reminderFullscreen, setReminderFullscreen] = useState(() => Boolean(getFullscreenElement()));
  useEffect(() => {
    const syncFullscreen = () => setReminderFullscreen(Boolean(getFullscreenElement()));
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);
  const toggleReminderFullscreen = useCallback(async () => {
    try {
      await toggleDocumentFullscreen();
    } catch {
      // Ignore fullscreen rejection from non-user-gesture environments.
    }
  }, []);

  // Guest Local Mode + Shared Activity preview inside the existing AccountApp shell
  const guestLocal = useGuestLocalActivities();
  const [guestModeEnabled, setGuestModeEnabled] = useState(() => readInitialGuestModeEnabled());
  const [sharedActivityId, setSharedActivityId] = useState(() => parseShareIdFromLocation());
  const [sharedActivityStatus, setSharedActivityStatus] = useState(() =>
    parseShareIdFromLocation() ? "loading" : "idle"
  );
  const [sharedActivity, setSharedActivity] = useState(null);
  const [sharedActivityError, setSharedActivityError] = useState("");
  const [sharedDetailOpen, setSharedDetailOpen] = useState(false);
  const [sharedEntryPromptOpen, setSharedEntryPromptOpen] = useState(false);
  const [guestBannerDismissed, setGuestBannerDismissed] = useState(false);
  const promptedShareIdRef = React.useRef(null);
  const [sharedImportedLocally, setSharedImportedLocally] = useState(false);
  const [guestFeatureToast, setGuestFeatureToast] = useState("");
  const guestToastTimerRef = React.useRef(null);
  const [sharedSaveToast, setSharedSaveToast] = useState("");
  const sharedSaveToastTimerRef = React.useRef(null);
  const isGuestShareMode = !firebaseUser && (guestModeEnabled || Boolean(sharedActivityId));
  const effectiveMode = isGuestShareMode ? "activity" : mode;
  useEffect(() => {
    if (!firebaseUser || effectiveMode !== "reminder") return undefined;
    const handleKeyDown = (event) => {
      if (!isFullscreenShortcut(event)) return;
      event.preventDefault();
      void toggleReminderFullscreen();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [firebaseUser, effectiveMode, toggleReminderFullscreen]);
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

  const enterGuestMode = useCallback(() => {
    setMode("activity");
    setGuestBannerDismissed(false);
    setGuestModeEnabled(true);
    persistGuestModeEnabled(true);
  }, [setMode]);

  const handleEnterGuestModeFromAccount = async () => {
    setAccountMenuOpen(false);
    setSettingsOpen(false);
    if (firebaseUser) {
      enterGuestMode();
      try {
        await handleLogout();
      } catch (logoutError) {
        setGuestModeEnabled(false);
        persistGuestModeEnabled(false);
        throw logoutError;
      }
      return;
    }
    enterGuestMode();
  };

  useEffect(() => {
    if (isGuestShareMode && mode !== "activity") {
      setMode("activity");
    }
  }, [isGuestShareMode, mode, setMode]);

  useEffect(() => {
    if (!firebaseUser && sharedActivityId && !guestModeEnabled) {
      setGuestModeEnabled(true);
      persistGuestModeEnabled(true);
    }
  }, [firebaseUser, sharedActivityId, guestModeEnabled]);

  useEffect(() => {
    if (
      isGuestShareMode &&
      sharedActivityId &&
      sharedActivityStatus === "ready" &&
      sharedActivity &&
      promptedShareIdRef.current !== sharedActivityId
    ) {
      promptedShareIdRef.current = sharedActivityId;
      setSharedEntryPromptOpen(true);
    }
  }, [isGuestShareMode, sharedActivityId, sharedActivityStatus, sharedActivity]);

  const exitGuestMode = useCallback(() => {
    setGuestModeEnabled(false);
    setGuestBannerDismissed(false);
    persistGuestModeEnabled(false);
    setMode("activity");
    setSharedActivityId(null);
    setSharedActivity(null);
    setSharedActivityStatus("idle");
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("share");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      } catch {
        // ignore
      }
    }
  }, [setMode]);

  useEffect(() => () => {
    window.clearTimeout(guestToastTimerRef.current);
    window.clearTimeout(sharedSaveToastTimerRef.current);
  }, []);

  const notifyGuestLimitation = useCallback((featureLabel) => {
    setGuestFeatureToast(
      `ฟีเจอร์ "${featureLabel}" ใช้งานไม่ได้ในโหมดผู้เยี่ยมชม — กรุณาเข้าสู่ระบบเพื่อใช้งานเต็มรูปแบบ`
    );
    window.clearTimeout(guestToastTimerRef.current);
    guestToastTimerRef.current = window.setTimeout(() => setGuestFeatureToast(""), 4200);
  }, []);

  const notifySaveSharedRequired = useCallback((actionLabel = "แก้ไข") => {
    setSharedSaveToast(
      `กิจกรรมที่แชร์นี้ยังไม่ได้บันทึกลงอุปกรณ์ — กรุณากดบันทึกลงอุปกรณ์นี้ก่อน เพื่อ${actionLabel}กิจกรรมต่อ`
    );
    window.clearTimeout(sharedSaveToastTimerRef.current);
    sharedSaveToastTimerRef.current = window.setTimeout(() => setSharedSaveToast(""), 5200);
  }, []);

  const handleSelectAppMode = useCallback((nextMode) => {
    if (isGuestShareMode && nextMode !== "activity") {
      const modeLabel = nextMode === "reminder" ? "Reminder Mode" : nextMode === "cozy" ? "Cozy Desk" : nextMode;
      notifyGuestLimitation(modeLabel);
      return;
    }
    setMode(nextMode);
  }, [isGuestShareMode, notifyGuestLimitation, setMode]);

  const loadSharedActivity = useCallback(async (id, signal) => {
    if (!id) return;
    setSharedActivityStatus("loading");
    setSharedActivityError("");
    try {
      const data = await fetchPublicSharedActivity(id, { signal });
      if (signal?.aborted) return;
      setSharedActivity(data);
      setSharedActivityStatus("ready");
      const anchor = getSharedActivityAnchorDate(data);
      selectDayDate(anchor);
      if (weekSpineViewMode !== "day" && weekSpineViewMode !== "week") {
        setWeekSpineView("day");
      }
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      setSharedActivityError(err?.message || "ไม่สามารถโหลดข้อมูลกิจกรรมได้");
      setSharedActivityStatus(err?.status === 404 ? "not_found" : "error");
    }
  }, [selectDayDate, setWeekSpineView, weekSpineViewMode]);

  useEffect(() => {
    if (!sharedActivityId) return undefined;
    const controller = new AbortController();
    void loadSharedActivity(sharedActivityId, controller.signal);
    return () => controller.abort();
  }, [sharedActivityId, loadSharedActivity]);

  const dismissSharedActivity = useCallback(() => {
    setSharedActivityId(null);
    setSharedActivity(null);
    setSharedActivityStatus("idle");
    setSharedDetailOpen(false);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("share");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      } catch {
        // ignore history error
      }
    }
  }, []);

  const guestSharedEvents = useMemo(
    () => (sharedActivity && !sharedImportedLocally
      ? expandSharedActivityEvents(sharedActivity).map((ev) => ({ ...ev, isSharedPreview: true }))
      : []),
    [sharedActivity, sharedImportedLocally]
  );

  const guestSharedEventIdSet = useMemo(
    () => new Set(guestSharedEvents.map((ev) => ev.id)),
    [guestSharedEvents]
  );

  const isUnsavedSharedTarget = useCallback((target) => {
    if (guestSharedEvents.length === 0) return false;
    if (Array.isArray(target)) {
      return target.some((entry) => {
        const id = typeof entry === "string" ? entry : entry?.id;
        return Boolean(id && (guestSharedEventIdSet.has(id) || guestSharedEvents.some((ev) => ev.recurringEventId === id || normalizeActivityId(ev.id) === normalizeActivityId(id))));
      });
    }
    const id = typeof target === "string" ? target : target?.id;
    if (!id) return false;
    const norm = normalizeActivityId(id);
    return (
      guestSharedEventIdSet.has(id) ||
      guestSharedEvents.some((ev) => ev.recurringEventId === id || normalizeActivityId(ev.id) === norm)
    );
  }, [guestSharedEvents, guestSharedEventIdSet]);

  const handleImportSharedToLocal = useCallback(() => {
    if (!sharedActivity || sharedImportedLocally) return;
    guestLocal.importSharedActivity(sharedActivity);
    setSharedImportedLocally(true);
    setSharedDetailOpen(false);
    setSharedSaveToast("");
  }, [sharedActivity, sharedImportedLocally, guestLocal]);

  const effectiveTimelineActivities = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.activities : visibleActivities;
    if (guestSharedEvents.length === 0) return base;
    const existingIds = new Set(base.map((ev) => ev.id));
    const additions = guestSharedEvents.filter((ev) => !existingIds.has(ev.id));
    return additions.length > 0 ? [...additions, ...base] : base;
  }, [isGuestShareMode, guestLocal.activities, guestSharedEvents, visibleActivities]);

  const effectiveTimelineCategories = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.categories : categories;
    if (guestSharedEvents.length > 0 && !base.some((c) => c.id === GUEST_SHARE_CATEGORY.id)) {
      return [...base, GUEST_SHARE_CATEGORY];
    }
    return base;
  }, [isGuestShareMode, guestLocal.categories, guestSharedEvents, categories]);

  const effectiveTimelineCategoryMap = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.activityCategoryMap : displayedActivityCategoryMap;
    if (guestSharedEvents.length === 0) return base;
    const next = { ...base };
    for (const ev of guestSharedEvents) {
      next[normalizeActivityId(ev.id)] = GUEST_SHARE_CATEGORY.id;
      next[ev.id] = GUEST_SHARE_CATEGORY.id;
    }
    return next;
  }, [isGuestShareMode, guestLocal.activityCategoryMap, guestSharedEvents, displayedActivityCategoryMap]);

  const effectiveTimelineTagMap = isGuestShareMode ? guestLocal.activityTagMap : activityTagMap;
  const effectiveTimelineSheetMap = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.activitySheetMap : activitySheetMap;
    const sharedLinks = Array.isArray(sharedActivity?.links) ? sharedActivity.links : [];
    if (guestSharedEvents.length === 0 || sharedLinks.length === 0) return base;
    const next = { ...base };
    for (const ev of guestSharedEvents) {
      next[normalizeActivityId(ev.id)] = sharedLinks;
      next[ev.id] = sharedLinks;
    }
    return next;
  }, [isGuestShareMode, guestLocal.activitySheetMap, activitySheetMap, sharedActivity?.links, guestSharedEvents]);

  const guestTagFilteredActivities = useMemo(() => {
    if (!isGuestShareMode || tagSearchTerms.length === 0) return effectiveTimelineActivities;
    const loweredTerms = tagSearchTerms.map((term) => String(term).toLowerCase());
    return effectiveTimelineActivities.filter((activity) => {
      if (archivedActivityIds?.has?.(activity.id)) return false;
      const tags = effectiveTimelineTagMap[normalizeActivityId(activity.id)] || [];
      return tags.some((tag) => {
        const lowerTag = String(tag).toLowerCase();
        return loweredTerms.some((term) => lowerTag.includes(term));
      });
    });
  }, [isGuestShareMode, tagSearchTerms, effectiveTimelineActivities, effectiveTimelineTagMap, archivedActivityIds]);

  const handleGuestEditSeries = useCallback(
    async (activity) => {
      const master = guestLocal.getSeriesMaster(activity);
      if (!master) {
        openEditActivity(activity);
        return true;
      }
      openEditActivity(master, { asSeries: true });
      return true;
    },
    [guestLocal, openEditActivity]
  );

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

  const effectiveLockedActivities = useMemo(
    () => (isGuestShareMode ? guestLocal.lockedActivities : lockedActivities),
    [isGuestShareMode, guestLocal.lockedActivities, lockedActivities]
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

  const headerRightUtilities = (
    <HeaderRightUtilities
      firebaseUser={firebaseUser}
      isGuest={isGuestShareMode}
      onLogin={handleLogin}
      onEnterGuestMode={handleEnterGuestModeFromAccount}
      onExitGuestMode={exitGuestMode}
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
      onToggleMinaChat={firebaseUser ? activityRoom.toggleMinaInvitation : () => notifyGuestLimitation("เชิญMR. Zettascale refacterเข้าห้องทำงาน")}
      minaChatOpen={activityRoom.isMinaInvited}
      activityRoom={activityRoom}
    />
  );

  return (
    <div className={`app app--${effectiveMode}${isActivityReading ? " is-reading" : ""}`}>
      {!effectiveHeaderInSummary && effectiveMode !== "cozy" && (
        effectiveMode === "reminder" ? (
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
          )
        ) : appHeader
      )}

      {(sharedActivityId || isGuestShareMode) && !guestBannerDismissed && (
        <SharedActivityBanner
          isGuest={isGuestShareMode}
          hasShareLink={Boolean(sharedActivityId)}
          status={sharedActivityStatus}
          share={sharedActivity}
          errorMessage={sharedActivityError}
          sharedImportedLocally={sharedImportedLocally}
          onImportToLocal={handleImportSharedToLocal}
          onRetry={() => void loadSharedActivity(sharedActivityId)}
          onOpenDetail={() => setSharedDetailOpen(true)}
          onLogin={handleLogin}
          onDismiss={dismissSharedActivity}
          onCloseBanner={() => setGuestBannerDismissed(true)}
        />
      )}

      {guestFeatureToast && (
        <div className="ashare-guest-toast" role="status" aria-live="polite">
          <span>🔒 {guestFeatureToast}</span>
          <button
            type="button"
            className="ashare-guest-toast-link"
            style={{ background: "transparent", border: 0, cursor: "pointer", padding: 0, fontFamily: "inherit" }}
            onClick={handleLogin}
          >
            เข้าสู่ระบบ
          </button>
        </div>
      )}

      {sharedSaveToast && (
        <div className="ashare-guest-toast" role="alert" aria-live="assertive">
          <span>💾 {sharedSaveToast}</span>
          {isGuestShareMode && sharedActivity && !sharedImportedLocally && (
            <button
              type="button"
              className="ashare-guest-toast-link"
              style={{ background: "transparent", border: 0, cursor: "pointer", padding: 0, fontFamily: "inherit" }}
              onClick={handleImportSharedToLocal}
            >
              บันทึกลงอุปกรณ์นี้
            </button>
          )}
        </div>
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

        {firebaseUser && (
          <CozyDeskMode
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

        {effectiveMode === "activity" && (
          <React.Fragment>
            {!isGuestShareMode && (
              <ActivityAuthState
                authReady={authReady}
                firebaseUser={firebaseUser}
                privacyPolicyUrl={PRIVACY_POLICY_URL}
                handleLogin={handleLogin}
                onEnterGuestMode={enterGuestMode}
              />
            )}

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
            {(firebaseUser || isGuestShareMode) && isSearchingTags && (!firebaseUser || !tagSearchLoading) && (
              <div className="tag-search-status">
                พบ {(isGuestShareMode ? guestTagFilteredActivities : visibleActivities).length} กิจกรรมที่มี tag ตรงกับ{" "}
                {tagSearchTerms.map((t) => `#${t}`).join(" หรือ ")}
                {firebaseUser ? " (ค้นหาช่วง ±3 เดือนจากวันนี้)" : " (ค้นหาจากกิจกรรมบนเครื่องนี้)"}
              </div>
            )}

            {(firebaseUser || isGuestShareMode) && (
              <div ref={activityDashboardRef} data-view={weekSpineViewMode} className={`dashboard activity-dashboard${(weekSpineViewMode === "day" || weekSpineViewMode === "week" || weekSpineViewMode === "four-weeks" || weekSpineViewMode === "month" || weekSpineViewMode === "cycle-zero") && !isSearchingTags ? " has-summary-hero" : ""}`} onScroll={handleActivityDashboardScroll}>
                {isSearchingTags ? (
                  <TagSearchResults
                    activities={isGuestShareMode ? guestTagFilteredActivities : effectiveTimelineActivities}
                    categories={effectiveTimelineCategories}
                    activityCategoryMap={effectiveTimelineCategoryMap}
                    activityTagMap={effectiveTimelineTagMap}
                    searchTerms={tagSearchTerms}
                    loading={firebaseUser ? tagSearchLoading : false}
                    error={firebaseUser ? tagSearchError : null}
                    onEditActivity={(activity) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                      }
                      openEditActivity(activity);
                    }}
                  />
                ) : (
                  <ActivityModeWeekSpine
                    summaryHeader={null}
                    headerUtilities={headerRightUtilities}
                    tagSearchOpen={isActivityTagSearchVisible}
                    onToggleTagSearch={handleToggleActivityTagSearch}
                    tagSearchBar={activityTagSearchBar}
                    reminderTimelineBridge={firebaseUser ? reminderTimelineBridge : null}
                    weekNamesState={weekNamesState}
                    anchorDate={cursorDate}
                    activities={effectiveTimelineActivities}
                    categories={effectiveTimelineCategories}
                    activityCategoryMap={effectiveTimelineCategoryMap}
                    activitiesLoading={isGuestShareMode ? sharedActivityStatus === "loading" : loading}
                    activityTagMap={effectiveTimelineTagMap}
                    activitySheetMap={effectiveTimelineSheetMap}
                    onSetActivitySheets={async (activityId, sheets) => {
                      if (isUnsavedSharedTarget(activityId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleSetActivitySheets : guestLocal.setSheets)(activityId, sheets);
                    }}
                    onSetActivityLocation={async (activity, nextLocation) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      if (!firebaseUser) return guestLocal.setLocation(activity, nextLocation);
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
                        existingId: activity.id
                      });
                      return true;
                    }}
                    onSetActivityTags={async (normalizedId, tags) => {
                      if (isUnsavedSharedTarget(normalizedId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleSetActivityTags : guestLocal.setTags)(normalizedId, tags);
                    }}
                    onQuickRenameActivity={async (activity, nextTitle) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      if (!firebaseUser) return guestLocal.quickRename(activity, nextTitle);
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
                        existingId: activity.id
                      });
                      return true;
                    }}
                    onAddActivity={openAddActivity}
                    onSelectDay={openDay}
                    onEditActivity={(activity) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                      }
                      openEditActivity(activity);
                    }}
                    onSaveTimes={async (...args) => {
                      if (isUnsavedSharedTarget(args[0])) {
                        notifySaveSharedRequired("ลากหรือปรับเวลา");
                        return false;
                      }
                      return (firebaseUser ? handleSaveTimes : guestLocal.saveTimes)(...args);
                    }}
                    onRestoreArchivedActivity={firebaseUser ? async ({ calendarId, title, start, end, categoryId, tags, skipReload = false }) => handleSaveActivity({
                      activityBody: {
                        summary: title,
                        start: { dateTime: start.toISOString() },
                        end: { dateTime: end.toISOString() }
                      },
                      categoryId,
                      tags,
                      existingId: calendarId || undefined,
                      skipReload
                    }) : async ({ calendarId, title, start, end, categoryId, tags }) => guestLocal.saveActivity({
                      activityBody: {
                        summary: title,
                        start: { dateTime: start.toISOString() },
                        end: { dateTime: end.toISOString() }
                      },
                      categoryId,
                      tags,
                      existingId: calendarId || null
                    })}
                    lockedActivities={effectiveLockedActivities}
                    onAssignCategory={async (normalizedId, categoryId) => {
                      if (isUnsavedSharedTarget(normalizedId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleAssignCategory : guestLocal.assignCategory)(normalizedId, categoryId);
                    }}
                    onToggleLock={async (normalizedId, nextLocked) => {
                      if (isUnsavedSharedTarget(normalizedId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleToggleLock : guestLocal.toggleLock)(normalizedId, nextLocked);
                    }}
                    onDeleteActivity={async (activityId) => {
                      if (isUnsavedSharedTarget(activityId)) {
                        notifySaveSharedRequired("ลบ");
                        return;
                      }
                      return (firebaseUser ? handleDeleteActivity : guestLocal.deleteActivity)(activityId);
                    }}
                    onDeleteSeries={async (recurringEventId) => {
                      if (isUnsavedSharedTarget(recurringEventId)) {
                        notifySaveSharedRequired("ลบ");
                        return;
                      }
                      return (firebaseUser ? handleDeleteSeries : guestLocal.deleteSeries)(recurringEventId);
                    }}
                    onDuplicateActivity={firebaseUser ? handleDuplicateActivity : guestLocal.duplicateActivity}
                    onMoveActivityToDay={async (...args) => {
                      if (isUnsavedSharedTarget(args[0])) {
                        notifySaveSharedRequired("ย้ายวัน");
                        return false;
                      }
                      return (firebaseUser ? handleMoveActivityToDay : guestLocal.moveActivityToDay)(...args);
                    }}
                    onEditSeries={async (activity) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      return (firebaseUser ? handleEditSeries : handleGuestEditSeries)(activity);
                    }}
                    onQuickUpdateSeries={async (recurringEventId, patch) => {
                      if (isUnsavedSharedTarget(recurringEventId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      return (firebaseUser ? handleQuickUpdateSeries : guestLocal.quickUpdateSeries)(recurringEventId, patch);
                    }}
                    onFetchSeriesCount={firebaseUser ? handleFetchSeriesCount : guestLocal.fetchSeriesCount}
                    onRequireSaveSharedActivity={notifySaveSharedRequired}
                    onNavigateWeek={navigateWeek}
                    onNavigateDay={navigateDay}
                    onShiftDay={shiftDay}
                    onSelectDayDate={selectDayDate}
                    onGoToday={goToday}
                    activityHeaderTitle={activityHeaderTitle}
                    onFocusArchiveTimeline={focusDate}
                    onOpenArchiveDraft={(item, warning = "") => openAddActivity(item.start ? new Date(item.start) : new Date(cursorDate), { preserveTime: Boolean(item.start), end: item.end || null, title: item.title, warning, missingFields: [!item.start && "start", !item.end && "end"].filter(Boolean) })}
                    onEditArchivedActivity={firebaseUser ? openEditActivityById : (id) => {
                      const found = guestLocal.activities.find((a) => a.id === id);
                      if (found) openEditActivity(found);
                    }}
                    userId={firebaseUser?.uid || null}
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
                    onSwitchToReminderMode={firebaseUser ? () => setMode("reminder") : null}
                    onSelectAppMode={handleSelectAppMode}
                    lockedAppModes={isGuestShareMode ? ["reminder", "cozy"] : []}
                    cozyUnreadCount={firebaseUser ? telegramChat.unreadCount : 0}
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
        onImportSharedToLocal={isGuestShareMode && sharedActivity && !sharedImportedLocally ? handleImportSharedToLocal : null}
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

      {sharedEntryPromptOpen && isGuestShareMode && sharedActivity && (
        <SharedActivityEntryModal
          share={sharedActivity}
          onPreviewInApp={() => setSharedEntryPromptOpen(false)}
          onSaveToGoogleCalendar={() => setSharedEntryPromptOpen(false)}
        />
      )}

      {sharedDetailOpen && sharedActivity && (
        <SharedActivityDetailModal
          share={sharedActivity}
          isGuest={isGuestShareMode}
          sharedImportedLocally={sharedImportedLocally}
          onImportToLocal={handleImportSharedToLocal}
          onClose={() => setSharedDetailOpen(false)}
        />
      )}
    </div>
  );
}
