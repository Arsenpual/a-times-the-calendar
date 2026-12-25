import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { User } from 'firebase/auth';
import { Maximize2, MessageSquare, Square } from 'lucide-react';
import { GameCanvas } from './components/GameCanvas';
import { TitleScreen } from './components/TitleScreen';
import { TopHud } from './components/TopHud';
import { WorkspacePanel } from './components/WorkspacePanel';
import { CAMERA_DEFAULT_ZOOM } from './game/houseMap';
import type {
  AssistantDeliveryWalkCommand,
  AssistantMood,
  AssistantPrivateNote,
  CameraCommand,
  CameraUiState,
  CharacterId,
  CharacterStatusMap,
  CharacterTaskActivityUpdate,
  ChatMessage,
  CozyReminderBridge,
  DailySleepRecord,
  DrivingHudState,
  GameState,
  GymMusicTrack,
  InteractableObject,
  MinaActionMenuAnchor,
  MinaPinMission,
  MinaSummonCommand,
  PlayerSeatId,
  RoomNotebookRoomId,
  RoomZone,
  SavedDraft,
  TimeOfDay,
  TimeOfDayMode,
  TvFeedItem,
  WorkMode,
  WorldToast,
} from './types/game';
import { loadLocalAssistantPrivateNotes } from './api/assistantPrivateNotesApi';
import { loadLocalSleepLogs } from './api/sleepLogsApi';
import { getCurrentCozyGoogleUser, getYouTubeAccessToken } from './api/youtubeAuth';
import { soundEngine } from './lib/sound';
import {
  getFullscreenElement,
  getSafeFullscreenPortalTarget,
  isFullscreenShortcut,
  toggleDocumentFullscreen,
} from '../../shared/lib/fullscreen-utils';
import { formatLocalClockHHmm, resolveRealTimeOfDay } from './lib/realTimeClock';
import type { GoogleTaskListWithTasks } from './api/tasksApi';
import {
  DEFAULT_GYM_MUSIC_TRACKS,
  DEFAULT_TV_FEED,
  loadStorage,
  STORAGE_DRAFTS_KEY,
  STORAGE_GYM_MUSIC_KEY,
  STORAGE_MESSAGES_KEY,
  STORAGE_TV_FEED_KEY,
} from './lib/cozyDeskDefaults';
import {
  CozyBottomActionBar,
  CozyCameraToolbar,
  CozyWorldToastAndHelp,
} from './components/CozyViewportChrome';
import { CozyModalsLayer } from './components/CozyModalsLayer';
import { useCozyQuestsAndStatuses } from './hooks/useCozyQuestsAndStatuses';
import { useCozyWorldInteractions } from './hooks/useCozyWorldInteractions';
import { useCozyTaskDeliveryAndScheduler } from './hooks/useCozyTaskDeliveryAndScheduler';
import { useCozyAssistantStreaming } from './hooks/useCozyAssistantStreaming';
import {
  useGrandfatherClockActivities,
  type ActivityModeCategory,
  type ActivityModeEvent,
} from './hooks/useGrandfatherClockActivities';
import { useRoomNotebookReminders } from './hooks/useRoomNotebookReminders';
import type {
  ActivityRoomSmartHomeBridge,
  ActivityRoomVoiceBridge,
  CozyActivityAssistantBridge,
  CozyScreenContext,
  TelegramMirrorMessage,
} from './types/game';

export interface CozyDeskAppProps {
  isVisible?: boolean;
  firebaseUser?: User | null;
  activities?: ActivityModeEvent[];
  archivedActivityIds?: Set<string>;
  categories?: ActivityModeCategory[];
  activityCategoryMap?: Record<string, string>;
  calendarAccessToken?: string | null;
  telegramConnected?: boolean;
  telegramMessages?: TelegramMirrorMessage[];
  telegramUnreadCount?: number;
  telegramError?: string;
  openTelegramTabNonce?: number;
  onSendTelegramMessage?: (text: string) => Promise<void>;
  onClearTelegramMessages?: () => Promise<void>;
  onMarkTelegramRead?: () => Promise<void>;
  cozyActivityAssistantBridge?: CozyActivityAssistantBridge | null;
  onSwitchToActivityMode?: () => void;
  cozyReminderBridge?: CozyReminderBridge | null;
  onSwitchToReminderMode?: () => void;
  navigationExpanded?: boolean;
  onToggleNavigation?: () => void;
  floatingChatOpen?: boolean;
  onCloseFloatingChat?: () => void;
  screenContext?: CozyScreenContext | null;
  activityRoomVoice?: ActivityRoomVoiceBridge | null;
  activityRoomSmartHome?: ActivityRoomSmartHomeBridge | null;
}

export default function CozyDeskApp({
  isVisible = true,
  firebaseUser = null,
  activities = [],
  archivedActivityIds,
  categories,
  activityCategoryMap,
  calendarAccessToken = null,
  telegramConnected = false,
  telegramMessages = [],
  telegramUnreadCount = 0,
  telegramError = '',
  openTelegramTabNonce = 0,
  onSendTelegramMessage,
  onClearTelegramMessages,
  onMarkTelegramRead,
  cozyActivityAssistantBridge = null,
  onSwitchToActivityMode,
  cozyReminderBridge = null,
  onSwitchToReminderMode,
  navigationExpanded = false,
  onToggleNavigation,
  floatingChatOpen = false,
  onCloseFloatingChat,
  screenContext = null,
  activityRoomVoice = null,
  activityRoomSmartHome = null,
}: CozyDeskAppProps) {
  const [screenFocusEnabled, setScreenFocusEnabled] = useState(true);
  const effectiveScreenContext = screenFocusEnabled ? screenContext : null;
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [zone, setZone] = useState<RoomZone>('living');
  const [timeOfDayMode, setTimeOfDayMode] = useState<TimeOfDayMode>('auto');
  const [liveNow, setLiveNow] = useState<Date>(() => new Date());
  const timeOfDay: TimeOfDay =
    timeOfDayMode === 'auto' ? resolveRealTimeOfDay(liveNow) : timeOfDayMode;
  const liveClockLabel = formatLocalClockHHmm(liveNow);
  const [muted, setMuted] = useState(false);
  const [showHelp, setShowHelp] = useState(false);

  useEffect(() => {
    const syncNow = () => setLiveNow(new Date());
    const intervalId = window.setInterval(syncNow, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);
  const [floatingPortalTarget, setFloatingPortalTarget] = useState<Element | null>(() =>
    getSafeFullscreenPortalTarget()
  );

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const syncPortalTarget = () => {
      setFloatingPortalTarget(getSafeFullscreenPortalTarget());
    };
    syncPortalTarget();
    document.addEventListener('fullscreenchange', syncPortalTarget);
    document.addEventListener('webkitfullscreenchange', syncPortalTarget);
    return () => {
      document.removeEventListener('fullscreenchange', syncPortalTarget);
      document.removeEventListener('webkitfullscreenchange', syncPortalTarget);
    };
  }, []);

  const [nearestInteractable, setNearestInteractable] =
    useState<InteractableObject | null>(null);
  const [playerSeat, setPlayerSeat] = useState<PlayerSeatId | null>(null);
  const [drivingHud, setDrivingHud] = useState<DrivingHudState | null>(null);
  const [workoutReps, setWorkoutReps] = useState(0);
  const [assistantMood, setAssistantMood] = useState<AssistantMood>('idle');
  const [minaBubbleText, setMinaBubbleText] = useState<string | null>(null);
  const [minaMission, setMinaMission] = useState<MinaPinMission | null>(null);
  const [minaActionMenu, setMinaActionMenu] = useState<MinaActionMenuAnchor | null>(null);
  const [minaSummonCommand, setMinaSummonCommand] = useState<MinaSummonCommand | null>(null);
  const [deliveryWalkCommand, setDeliveryWalkCommand] =
    useState<AssistantDeliveryWalkCommand | null>(null);
  const [saveToDriveRequest, setSaveToDriveRequest] = useState<{
    content: string;
    title?: string;
    assistantName: string;
  } | null>(null);
  const [cameraCommand, setCameraCommand] = useState<CameraCommand | null>(null);
  const [cameraUi, setCameraUi] = useState<CameraUiState>({
    zoomPercent: Math.round(CAMERA_DEFAULT_ZOOM * 100),
    focusMode: 'follow',
    activePreset: 'follow',
  });
  const [extraPinCount, setExtraPinCount] = useState(0);
  const [toast, setToast] = useState<WorldToast | null>(null);
  const [tipIndex, setTipIndex] = useState(0);

  // Living room YouTube TV, Gym Google Music Speaker, Office Google Tasks Pinboard, Drive Table, Roadside Mailbox & Bedroom Sleep Quest modal states
  const [isTvOpen, setIsTvOpen] = useState(false);
  const [isGymSpeakerOpen, setIsGymSpeakerOpen] = useState(false);
  const [isPinboardOpen, setIsPinboardOpen] = useState(false);
  const [isDriveOpen, setIsDriveOpen] = useState(false);
  const [isMailboxOpen, setIsMailboxOpen] = useState(false);
  const [isSleepLogOpen, setIsSleepLogOpen] = useState(false);
  const [isPrivateNotesOpen, setIsPrivateNotesOpen] = useState(false);
  const [activeNotebookRoom, setActiveNotebookRoom] = useState<RoomNotebookRoomId | null>(null);
  const [sleepLogs, setSleepLogs] = useState<DailySleepRecord[]>(() =>
    loadLocalSleepLogs()
  );
  const [assistantPrivateNotes, setAssistantPrivateNotes] = useState<AssistantPrivateNote[]>(() =>
    loadLocalAssistantPrivateNotes()
  );
  const [serverCharacterStatuses, setServerCharacterStatuses] =
    useState<CharacterStatusMap | null>(null);
  const [clientCharacterActivities, setClientCharacterActivities] = useState<
    Record<CharacterId, CharacterTaskActivityUpdate>
  >({
    mina: { busy: false, taskLabel: null },
  });
  const [customTvFeed, setCustomTvFeed] = useState<TvFeedItem[]>(() =>
    loadStorage<TvFeedItem[]>(STORAGE_TV_FEED_KEY, [])
  );
  const allTvFeed = [...customTvFeed, ...DEFAULT_TV_FEED];
  const [activeTvItem, setActiveTvItem] = useState<TvFeedItem | null>(null);

  const [customGymMusic, setCustomGymMusic] = useState<GymMusicTrack[]>(() =>
    loadStorage<GymMusicTrack[]>(STORAGE_GYM_MUSIC_KEY, [])
  );
  const allGymMusicTracks = [...customGymMusic, ...DEFAULT_GYM_MUSIC_TRACKS];
  const [activeGymTrack, setActiveGymTrack] = useState<GymMusicTrack | null>(null);
  const [gymPlaylistSyncNonce, setGymPlaylistSyncNonce] = useState(0);

  // Google Auth for personalized YouTube feed, Google Tasks, Google Drive & Gmail (isolated session per Cozy Desk)
  const [googleUser, setGoogleUser] = useState<User | null>(() =>
    getCurrentCozyGoogleUser(firebaseUser?.uid)
  );
  const [youtubeToken, setYoutubeToken] = useState<string | null>(() =>
    getYouTubeAccessToken(undefined, firebaseUser?.uid)
  );
  const [isSigningInGoogle, setIsSigningInGoogle] = useState(false);
  const [googleAuthError, setGoogleAuthError] = useState<string | null>(null);
  const [syncedTaskLists, setSyncedTaskLists] = useState<GoogleTaskListWithTasks[] | null>(null);
  const [isSyncingTasks, setIsSyncingTasks] = useState(false);
  const [tasksSyncError, setTasksSyncError] = useState<string | null>(null);

  // Live Gmail Roadside Mailbox notification state
  const [gmailUnreadTotal, setGmailUnreadTotal] = useState(0);
  const [gmailScopeMissing, setGmailScopeMissing] = useState(false);
  const [tasksScopeMissing, setTasksScopeMissing] = useState(false);
  const [locallyReadMailIds, setLocallyReadMailIds] = useState<Set<string>>(() => new Set());
  const [locallyReadUnreadIds, setLocallyReadUnreadIds] = useState<Set<string>>(() => new Set());
  const [suppressedUnreadBaseline, setSuppressedUnreadBaseline] = useState<number | null>(null);
  const [gmailFreshArrival, setGmailFreshArrival] = useState(false);
  const knownGmailUnreadIdsRef = useRef<Set<string>>(new Set());
  const hasPolledGmailOnceRef = useRef(false);
  const freshArrivalTimerRef = useRef<number | null>(null);

  // Workspace state persisted in localStorage
  const [workMode, setWorkMode] = useState<WorkMode>('qa');
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    loadStorage<Array<ChatMessage & { source?: string }>>(STORAGE_MESSAGES_KEY, [])
      .filter(
        (m) =>
          m.source !== 'telegram_notification' &&
          !String(m.id || '').startsWith('tg-notif-') &&
          !String(m.id || '').startsWith('notif-')
      )
      .map((m) =>
        m.taskProposal?.status === 'saving'
          ? { ...m, taskProposal: { ...m.taskProposal, status: 'pending' } }
          : m
      )
  );
  const [drafts, setDrafts] = useState<SavedDraft[]>(() =>
    loadStorage<SavedDraft[]>(STORAGE_DRAFTS_KEY, [])
  );
  const [isStreaming, setIsStreaming] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const appRootRef = useRef<HTMLDivElement | null>(null);

  const {
    fetchCharacterStatuses, handleUpdateCharacterActivity, characterStatuses, showToast, showMinaBubble,
    todayIsoDate, plantWateringTriggerId, hasLoggedTodaySleep, todaySleepSummary, hasWateredPlantsToday,
    todayPlantWaterLabel, handleWaterPorchPlants, handleSaveSleepLog, handleSaveSleepLogsBatch, handleDeleteSleepLog,
    handleSaveAssistantPrivateNote, handleDeleteAssistantPrivateNote,
  } = useCozyQuestsAndStatuses({
    messages, drafts, customTvFeed, customGymMusic, firebaseUser, setGoogleUser, setYoutubeToken, serverCharacterStatuses,
    setServerCharacterStatuses, clientCharacterActivities, setClientCharacterActivities, assistantMood,
    minaMission, toastTimerRef, setToast, bubbleTimerRef, setMinaBubbleText, sleepLogs, setSleepLogs,
    setAssistantPrivateNotes, gameState,
  });

  const {
    nowMs: clockNowMs, activeClockAnnouncement, completeClockAnnouncement, todayActivities, upcomingWeekActivities,
    ongoingActivity, lastStartedTodayActivity, nextActivityCountdown, isClockScheduleOpen, setIsClockScheduleOpen,
    openClockSchedule, closeClockSchedule, handleInteractClock, triggerActivityPreviewChime,
    refreshTodayActivities, isSyncingTodayActivities,
  } = useGrandfatherClockActivities({
    activities, archivedActivityIds, categories, activityCategoryMap, calendarAccessToken, isVisible, gameState, showToast,
  });

  const {
    roomNotebookStatuses,
    nowMs: notebookNowMs,
    acknowledgeIntervalAlert,
  } = useRoomNotebookReminders({
    cozyReminderBridge,
    isVisible,
    gameState,
    showToast,
  });

  const {
    handleStartGame, handleZoneChange,
    handleMinaProximityEvent, handleRequestMinaMenu,
    handleDismissMinaMenu, handleSelectMinaSummonMode, handleMinaSummonArrived, handleInteract, handleCarWrapHome,
    handleAddCustomTvItem, handleDeleteCustomTvItem, handleAddCustomGymTrack, handleDeleteCustomGymTrack,
    handleGoogleSignIn, handleGoogleSignOut,
    handleRequestDriveWriteAccess, handleYouTubeTokenExpired, runningMinaTaskIds, setRunningMinaTaskIds,
    tasksBoardRefreshNonce, setTasksBoardRefreshNonce, minaReadyReviewCount, setMinaReadyReviewCount,
    runningMinaTaskIdsRef, isScanningMinaTasksRef, pendingDeliveriesRef, inFlightDeliveryRef, uiBlockersRef,
  } = useCozyWorldInteractions({
    showHelp, setShowHelp, isVisible,
    isClockScheduleOpen, setIsClockScheduleOpen, activeNotebookRoom, setActiveNotebookRoom, isSleepLogOpen,
    setIsSleepLogOpen, isMailboxOpen, setIsMailboxOpen, isDriveOpen, setIsDriveOpen, isPinboardOpen,
    setIsPinboardOpen, isTvOpen, setIsTvOpen, isGymSpeakerOpen, setIsGymSpeakerOpen,
    isPrivateNotesOpen, setIsPrivateNotesOpen, setCustomGymMusic,
    setActiveGymTrack,
    minaActionMenu, setMinaActionMenu, gameState, setGameState, playerSeat, setPlayerSeat, showMinaBubble, showToast,
    setZone, setAssistantMood, setMinaSummonCommand, setTimeOfDayMode, setLiveNow, tipIndex, setTipIndex, setGmailFreshArrival,
    handleWaterPorchPlants, handleInteractClock, setCustomTvFeed, setActiveTvItem, setIsSigningInGoogle,
    setGoogleAuthError, setGoogleUser, setYoutubeToken, setGmailScopeMissing, setTasksScopeMissing, firebaseUser, setSyncedTaskLists,
    setTasksSyncError, setGmailUnreadTotal, setLocallyReadMailIds, setLocallyReadUnreadIds,
    setSuppressedUnreadBaseline, knownGmailUnreadIdsRef, hasPolledGmailOnceRef,
  });

  const {
    handleAssistantDeliveryArrived,
    handleOpenAssistantChatFromPinboard,
    executeMinaScheduledTask,
    handleAskMinaAnalyzeSleep,
    scanAndRunDueMinaTasks,
  } = useCozyTaskDeliveryAndScheduler({
    setPlayerSeat,
    setMinaActionMenu,
    setMessages,
    workMode,
    setGameState,
    setAssistantMood,
    showMinaBubble,
    inFlightDeliveryRef,
    pendingDeliveriesRef,
    uiBlockersRef,
    setIsPinboardOpen,
    showToast,
    setDeliveryWalkCommand,
    isTvOpen,
    isGymSpeakerOpen,
    isDriveOpen,
    isMailboxOpen,
    isSleepLogOpen,
    isPrivateNotesOpen,
    gameState,
    setMinaSummonCommand,
    youtubeToken,
    runningMinaTaskIdsRef,
    setRunningMinaTaskIds,
    syncedTaskLists,
    todayIsoDate,
    timeOfDay,
    sleepLogs,
    setSyncedTaskLists,
    setMinaReadyReviewCount,
    setTasksBoardRefreshNonce,
    fetchCharacterStatuses,
    handleYouTubeTokenExpired,
    setIsSleepLogOpen,
    handleUpdateCharacterActivity,
    googleUser,
    isScanningMinaTasksRef,
    setTasksSyncError,
    tasksScopeMissing,
    setTasksScopeMissing,
  });

  const {
    syncGmailUnreadStatus,
    handleMarkMailRead,
    handleMarkAllMailRead,
    effectiveMailboxUnreadCount,
    handleToggleWorkspace,
    handleToggleMute,
    handleConfirmChatTask,
    handleCancelChatTask,
    handleMinaMissionEvent,
    handleSendMessage,
    handleRunDailySummary,
    handleRunVisualOverview,
    handleSendGeneralQuestion,
    handleRetryLast,
    handleClearChat,
    handleSaveDraft,
    handleDeleteDraft,
  } = useCozyAssistantStreaming({
    youtubeToken,
    setGmailUnreadTotal,
    setGmailFreshArrival,
    setGmailScopeMissing,
    knownGmailUnreadIdsRef,
    hasPolledGmailOnceRef,
    freshArrivalTimerRef,
    showToast,
    handleYouTubeTokenExpired,
    gmailScopeMissing,
    setLocallyReadMailIds,
    setLocallyReadUnreadIds,
    gmailUnreadTotal,
    locallyReadUnreadIds,
    suppressedUnreadBaseline,
    setSuppressedUnreadBaseline,
    setSyncedTaskLists,
    setTasksSyncError,
    tasksScopeMissing,
    setTasksScopeMissing,
    setIsSyncingTasks,
    gameState,
    syncedTaskLists,
    setGameState,
    showMinaBubble,
    muted,
    setMuted,
    abortControllerRef,
    setMessages,
    setIsStreaming,
    setApiError,
    setAssistantMood,
    handleUpdateCharacterActivity,
    timeOfDay,
    sleepLogs,
    assistantPrivateNotes,
    fetchCharacterStatuses,
    todayIsoDate,
    setMinaMission,
    scanAndRunDueMinaTasks,
    setExtraPinCount,
    messages,
    workMode,
    isStreaming,
    setDrafts,
    cozyActivityAssistantBridge,
    screenContext: effectiveScreenContext,
    isVisible,
    onAiPlayGymMusic: (track: GymMusicTrack) => {
      setActiveGymTrack(track);
    },
    onAiStopGymMusic: () => {
      setActiveGymTrack(null);
    },
    onAiPlaylistsUpdated: () => {
      setGymPlaylistSyncNonce((n) => n + 1);
    },
  });

  // Sync soundEngine mute state when Cozy Desk mode visibility changes
  useEffect(() => {
    if (!isVisible) {
      soundEngine.setMuted(true);
    } else {
      soundEngine.setMuted(muted);
    }
  }, [isVisible, muted]);

  useEffect(() => {
    if (openTelegramTabNonce > 0) {
      setGameState('WORKING');
    }
  }, [openTelegramTabNonce]);

  const isWorking = gameState === 'WORKING';
  const renderWorkspacePanel = (closeHandler: () => void, isActivityRoom = false) => (
    <WorkspacePanel
      isActivityRoom={isActivityRoom}
      activityRoomVoice={isActivityRoom ? activityRoomVoice : null}
      activityRoomSmartHome={isActivityRoom ? activityRoomSmartHome : null}
      messages={messages}
      drafts={drafts}
      workMode={workMode}
      assistantMood={assistantMood}
      isStreaming={isStreaming}
      error={apiError}
      googleUser={googleUser}
      accessToken={youtubeToken}
      isSigningInGoogle={isSigningInGoogle}
      googleAuthError={googleAuthError}
      onGoogleSignIn={() => void handleGoogleSignIn()}
      onChangeWorkMode={setWorkMode}
      onSendMessage={handleSendMessage}
      onRunDailySummary={handleRunDailySummary}
      onRunVisualOverview={handleRunVisualOverview}
      screenContext={screenContext}
      screenFocusEnabled={screenFocusEnabled}
      onToggleScreenFocus={() => setScreenFocusEnabled((v) => !v)}
      onCreateActivity={cozyActivityAssistantBridge?.openNewActivityForm}
      onReauthCalendar={cozyActivityAssistantBridge?.reauthCalendar}
      onSendGeneralQuestion={handleSendGeneralQuestion}
      onRetryLast={handleRetryLast}
      onClearChat={handleClearChat}
      onSaveDraft={handleSaveDraft}
      onDeleteDraft={handleDeleteDraft}
      onConfirmChatTask={handleConfirmChatTask}
      onCancelChatTask={handleCancelChatTask}
      onSaveToDrive={(payload) => {
        soundEngine.playInteract();
        setSaveToDriveRequest(payload);
      }}
      telegramConnected={telegramConnected}
      telegramMessages={telegramMessages}
      reminderDueNotifications={cozyReminderBridge?.dueNotifications ?? []}
      telegramUnreadCount={telegramUnreadCount}
      telegramError={telegramError}
      openTelegramTabNonce={openTelegramTabNonce}
      onSendTelegramMessage={onSendTelegramMessage}
      onClearTelegramMessages={onClearTelegramMessages}
      onMarkTelegramRead={onMarkTelegramRead}
      onOpenPinboard={() => {
        soundEngine.playInteract();
        setIsPinboardOpen(true);
      }}
      onCloseWorkspace={closeHandler}
    />
  );
  const floatingChatPortal =
    !isVisible && floatingChatOpen && floatingPortalTarget
      ? createPortal(
          <div className="mina-activity-portal">
            {renderWorkspacePanel(() => onCloseFloatingChat?.(), true)}
          </div>,
          floatingPortalTarget
        )
      : null;

  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(getFullscreenElement()));

  useEffect(() => {
    const syncFullscreen = () => setIsFullscreen(Boolean(getFullscreenElement()));
    document.addEventListener('fullscreenchange', syncFullscreen);
    document.addEventListener('webkitfullscreenchange', syncFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreen);
      document.removeEventListener('webkitfullscreenchange', syncFullscreen);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      await toggleDocumentFullscreen();
    } catch {
      showToast('ไม่สามารถเปิดโหมดเต็มจอได้ในขณะนี้', 'house');
    }
  }, [showToast]);

  useEffect(() => {
    if (!isVisible) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isFullscreenShortcut(event)) return;
      event.preventDefault();
      void handleToggleFullscreen();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, handleToggleFullscreen]);

  if (gameState === 'TITLE_MENU') {
    return (
      <>
        <div className="cozy-desk-mode flex h-full w-full flex-col overflow-hidden bg-[#1C1917] text-[#F5EFE6]">
          <TitleScreen
            onStart={handleStartGame}
            navigationExpanded={navigationExpanded}
            onToggleNavigation={onToggleNavigation}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
          />
        </div>
        {floatingChatPortal}
      </>
    );
  }

  return (
    <div
      ref={appRootRef}
      className="cozy-desk-mode flex h-full w-full flex-col overflow-hidden bg-[#1C1917] text-[#F5EFE6]"
    >
      <TopHud
        zone={zone}
        gameState={gameState}
        timeOfDay={timeOfDay}
        timeOfDayMode={timeOfDayMode}
        liveClockLabel={liveClockLabel}
        muted={muted}
        showHelp={showHelp}
        navigationExpanded={navigationExpanded}
        onToggleNavigation={onToggleNavigation}
        onSwitchToActivityMode={onSwitchToActivityMode}
        onSwitchToReminderMode={onSwitchToReminderMode}
        telegramUnreadCount={telegramUnreadCount}
        hasLoggedTodaySleep={hasLoggedTodaySleep}
        todaySleepLabel={todaySleepSummary?.hudLabel ?? null}
        onOpenSleepQuest={() => {
          soundEngine.playInteract();
          setIsSleepLogOpen(true);
        }}
        hasWateredPlantsToday={hasWateredPlantsToday}
        todayPlantWaterLabel={todayPlantWaterLabel}
        onFocusPlantQuest={() => {
          soundEngine.playInteract();
          setCameraCommand({ id: Date.now(), type: 'preset', preset: 'entryway' });
          showToast(
            hasWateredPlantsToday
              ? `รดน้ำกระถางต้นไม้ทั้ง 5 ต้นเรียบร้อยแล้ววันนี้ (${todayPlantWaterLabel ?? 'สำเร็จ'}) · รีเซ็ตอัตโนมัติตอนเที่ยงคืน 00:00 น.`
              : 'ภารกิจประจำวัน: คลิกที่กระถางต้นไม้ 5 ต้นตรงระเบียงโถงทางเข้า หรือเดินไปกด E เพื่อรดน้ำได้เลยครับ',
            'house'
          );
        }}
        minaReadyReviewCount={minaReadyReviewCount}
        onOpenMinaReviewTasks={() => {
          soundEngine.playInteract();
          setIsPinboardOpen(true);
        }}
        onChangeTimeOfDay={(nextMode) => {
          soundEngine.playInteract();
          setTimeOfDayMode(nextMode);
          if (nextMode === 'auto') {
            setLiveNow(new Date());
          }
        }}
        onToggleMute={handleToggleMute}
        onToggleHelp={() => setShowHelp((s) => !s)}
        onToggleWorkspace={handleToggleWorkspace}
        isFullscreen={isFullscreen}
        onToggleFullscreen={handleToggleFullscreen}
      />

      {/* Main Split Stage: 2D Pixel House + Slide-in Home Office AI Workspace */}
      <div className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left/Center: 2D Pixel Art House Viewport */}
        <main className="relative flex min-h-0 flex-1 flex-col items-center justify-center p-2 sm:p-3">
          <div className="relative flex h-full w-full flex-col items-center justify-center">
            <CozyCameraToolbar
              cameraUi={cameraUi}
              roomNotebookStatuses={roomNotebookStatuses}
              onCommand={setCameraCommand}
            />

            <div className="relative flex min-h-0 w-full flex-1 items-center justify-center">
              <div className="relative h-full w-full">
                <GameCanvas
                  gameState={gameState}
                  playerSeat={playerSeat}
                  timeOfDay={timeOfDay}
                  assistantMood={assistantMood}
                  minaBubbleText={minaBubbleText}
                  minaMission={minaMission}
                  minaSummonCommand={minaSummonCommand}
                  deliveryWalkCommand={deliveryWalkCommand}
                  cameraCommand={cameraCommand}
                  isMinaMenuOpen={Boolean(minaActionMenu)}
                  extraPinCount={extraPinCount}
                  isTvOn={isTvOpen}
                  isGymSpeakerPlaying={Boolean(activeGymTrack)}
                  isDriveOpen={isDriveOpen}
                  isMailboxOpen={isMailboxOpen}
                  isSleepLogOpen={isSleepLogOpen}
                  isPrivateNotesOpen={isPrivateNotesOpen}
                  privateNotesCount={assistantPrivateNotes.length}
                  hasLoggedTodaySleep={hasLoggedTodaySleep}
                  todaySleepLabel={todaySleepSummary?.canvasLabel ?? null}
                  hasWateredPlantsToday={hasWateredPlantsToday}
                  todayPlantWaterLabel={todayPlantWaterLabel}
                  plantWateringTriggerId={plantWateringTriggerId}
                  mailboxUnreadCount={effectiveMailboxUnreadCount}
                  mailboxFreshArrival={gmailFreshArrival}
                  characterStatuses={characterStatuses}
                  clockAnnouncement={activeClockAnnouncement}
                  clockCountdown={
                    nextActivityCountdown
                      ? {
                          title: nextActivityCountdown.activity.title,
                          startTimeLabel: nextActivityCountdown.activity.startTimeLabel,
                          hmsLabel: nextActivityCountdown.hmsLabel,
                        }
                      : null
                  }
                  roomNotebookStatuses={roomNotebookStatuses}
                  isModalOpen={
                    !isVisible ||
                    isTvOpen ||
                    isGymSpeakerOpen ||
                    isPinboardOpen ||
                    isDriveOpen ||
                    isMailboxOpen ||
                    isSleepLogOpen ||
                    isPrivateNotesOpen ||
                    isClockScheduleOpen ||
                    Boolean(activeNotebookRoom) ||
                    Boolean(saveToDriveRequest)
                  }
                  isFullscreenMap={isFullscreen}
                  onZoneChange={handleZoneChange}
                  onNearestChange={setNearestInteractable}
                  onInteract={handleInteract}
                  onStandUp={() => setPlayerSeat(null)}
                  onRequestMinaMenu={handleRequestMinaMenu}
                  onDismissMinaMenu={handleDismissMinaMenu}
                  onMinaSummonArrived={handleMinaSummonArrived}
                  onAssistantDeliveryArrived={handleAssistantDeliveryArrived}
                  onMinaMissionEvent={handleMinaMissionEvent}
                  onMinaProximityEvent={handleMinaProximityEvent}
                  onCameraChange={setCameraUi}
                  onCarWrapHome={handleCarWrapHome}
                  onDrivingHudChange={setDrivingHud}
                  onWorkoutRepsChange={setWorkoutReps}
                />

                {/* Floating action menu when clicking Mina at her computer desk */}
                {minaActionMenu &&
                  !isWorking &&
                  !isTvOpen &&
                  !isGymSpeakerOpen &&
                  !isPinboardOpen &&
                  !isDriveOpen &&
                  !isMailboxOpen &&
                  !isSleepLogOpen &&
                  !isPrivateNotesOpen &&
                  !activeNotebookRoom && (
                  <div
                    role="menu"
                    aria-label="เลือกวิธีเริ่มสนทนากับMR. Zettascale refacter"
                    style={{
                      left: `${Math.round(Math.max(12, Math.min(76, minaActionMenu.normX * 100 - 12)))}%`,
                      top: `${Math.round(minaActionMenu.normY * 100)}%`,
                    }}
                    className="absolute z-20 flex -translate-y-1/2 flex-col gap-1.5 rounded-lg border border-[#54453A] bg-[#241E1A]/95 p-1.5 shadow-xl backdrop-blur-xs"
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleSelectMinaSummonMode('chat_then_walk')}
                      className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border border-[#473B32] bg-[#2E2620] px-3 py-1.5 text-xs font-medium text-[#FAF6F0] transition-colors hover:border-[#6B9080] hover:bg-[#2B332F]"
                    >
                      <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#8CB8A5]" />
                      <span>เริ่มคุยทันที</span>
                    </button>
                  </div>
                )}

                {/* Compact floating Now Playing dock when Gym Speaker plays in background */}
                {activeGymTrack && !isGymSpeakerOpen && (
                  <div
                    role="region"
                    aria-label="เพลงที่กำลังเล่นจากตู้ลำโพงห้องออกกำลังกาย"
                    className="cozy-music-dock"
                  >
                    <div className="cozy-music-eq" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                    </div>
                    <div className="cozy-music-dock-info">
                      <div className="cozy-music-dock-label">ลำโพงยิม · YouTube Music</div>
                      <div className="cozy-music-dock-title">
                        {activeGymTrack.queueTracks?.[activeGymTrack.queueIndex ?? 0]?.title ||
                          activeGymTrack.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playInteract();
                        setIsGymSpeakerOpen(true);
                      }}
                      className="cozy-music-btn cozy-music-btn--icon"
                      title="เปิดหน้าต่างควบคุมตู้ลำโพง"
                      aria-label="เปิดหน้าต่างควบคุมตู้ลำโพง"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundEngine.playInteract();
                        setActiveGymTrack(null);
                      }}
                      className="cozy-music-btn cozy-music-btn--icon"
                      title="หยุดเล่นเพลง"
                      aria-label="หยุดเล่นเพลง"
                    >
                      <Square className="h-3 w-3 fill-current" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <CozyBottomActionBar
              isWorking={isWorking}
              playerSeat={playerSeat}
              drivingHud={drivingHud}
              workoutReps={workoutReps}
              nearestInteractable={nearestInteractable}
              effectiveMailboxUnreadCount={effectiveMailboxUnreadCount}
              hasLoggedTodaySleep={hasLoggedTodaySleep}
              todaySleepHudLabel={todaySleepSummary?.hudLabel ?? null}
              hasWateredPlantsToday={hasWateredPlantsToday}
              todayPlantWaterLabel={todayPlantWaterLabel}
              roomNotebookStatuses={roomNotebookStatuses}
              privateNotesCount={assistantPrivateNotes.length}
              zone={zone}
              onClearSeat={() => setPlayerSeat(null)}
              onInteract={handleInteract}
            />
          </div>

          <CozyWorldToastAndHelp
            toast={toast}
            showHelp={showHelp}
            onCloseHelp={() => setShowHelp(false)}
          />
        </main>

        {/* Floating 3-level Home Office AI Workspace Drawer (czd__panel) */}
        {isWorking && renderWorkspacePanel(handleToggleWorkspace)}
      </div>
      {floatingChatPortal}
      <CozyModalsLayer
        isTvOpen={isTvOpen}
        setIsTvOpen={setIsTvOpen}
        allTvFeed={allTvFeed}
        activeTvItem={activeTvItem}
        setActiveTvItem={setActiveTvItem}
        googleUser={googleUser}
        youtubeToken={youtubeToken}
        isSigningInGoogle={isSigningInGoogle}
        googleAuthError={googleAuthError}
        handleGoogleSignIn={handleGoogleSignIn}
        handleGoogleSignOut={handleGoogleSignOut}
        handleYouTubeTokenExpired={handleYouTubeTokenExpired}
        handleAddCustomTvItem={handleAddCustomTvItem}
        handleDeleteCustomTvItem={handleDeleteCustomTvItem}
        isGymSpeakerOpen={isGymSpeakerOpen}
        setIsGymSpeakerOpen={setIsGymSpeakerOpen}
        allGymMusicTracks={allGymMusicTracks}
        activeGymTrack={activeGymTrack}
        setActiveGymTrack={setActiveGymTrack}
        gymPlaylistSyncNonce={gymPlaylistSyncNonce}
        handleAddCustomGymTrack={handleAddCustomGymTrack}
        handleDeleteCustomGymTrack={handleDeleteCustomGymTrack}
        isPinboardOpen={isPinboardOpen}
        setIsPinboardOpen={setIsPinboardOpen}
        runningMinaTaskIds={runningMinaTaskIds}
        tasksBoardRefreshNonce={tasksBoardRefreshNonce}
        executeMinaScheduledTask={executeMinaScheduledTask}
        handleOpenAssistantChatFromPinboard={handleOpenAssistantChatFromPinboard}
        scanAndRunDueMinaTasks={scanAndRunDueMinaTasks}
        isDriveOpen={isDriveOpen}
        setIsDriveOpen={setIsDriveOpen}
        showToast={showToast}
        saveToDriveRequest={saveToDriveRequest}
        setSaveToDriveRequest={setSaveToDriveRequest}
        isMailboxOpen={isMailboxOpen}
        setIsMailboxOpen={setIsMailboxOpen}
        gmailScopeMissing={gmailScopeMissing}
        setGmailScopeMissing={setGmailScopeMissing}
        tasksScopeMissing={tasksScopeMissing}
        setTasksScopeMissing={setTasksScopeMissing}
        effectiveMailboxUnreadCount={effectiveMailboxUnreadCount}
        locallyReadMailIds={locallyReadMailIds}
        handleMarkMailRead={handleMarkMailRead}
        handleMarkAllMailRead={handleMarkAllMailRead}
        syncGmailUnreadStatus={syncGmailUnreadStatus}
        isSleepLogOpen={isSleepLogOpen}
        setIsSleepLogOpen={setIsSleepLogOpen}
        sleepLogs={sleepLogs}
        hasLoggedTodaySleep={hasLoggedTodaySleep}
        todaySleepHudLabel={todaySleepSummary?.hudLabel ?? null}
        handleAskMinaAnalyzeSleep={handleAskMinaAnalyzeSleep}
        handleSaveSleepLog={handleSaveSleepLog}
        handleSaveSleepLogsBatch={handleSaveSleepLogsBatch}
        handleDeleteSleepLog={handleDeleteSleepLog}
        handleRequestDriveWriteAccess={handleRequestDriveWriteAccess}
        isClockScheduleOpen={isClockScheduleOpen}
        onCloseClockSchedule={closeClockSchedule}
        clockNowMs={clockNowMs}
        todayActivities={todayActivities}
        upcomingWeekActivities={upcomingWeekActivities}
        ongoingActivity={ongoingActivity}
        lastStartedTodayActivity={lastStartedTodayActivity}
        nextActivityCountdown={nextActivityCountdown}
        isSyncingTodayActivities={isSyncingTodayActivities}
        canSyncTodayActivities={Boolean(calendarAccessToken)}
        onRefreshTodayActivities={() => void refreshTodayActivities()}
        onPreviewActivityChime={triggerActivityPreviewChime}
        onSwitchToActivityMode={onSwitchToActivityMode}
        activeNotebookRoom={activeNotebookRoom}
        setActiveNotebookRoom={setActiveNotebookRoom}
        roomNotebookStatuses={roomNotebookStatuses}
        cozyReminderBridge={cozyReminderBridge}
        notebookNowMs={notebookNowMs}
        onAcknowledgeIntervalAlert={acknowledgeIntervalAlert}
        onSwitchToReminderMode={onSwitchToReminderMode}
        isPrivateNotesOpen={isPrivateNotesOpen}
        setIsPrivateNotesOpen={setIsPrivateNotesOpen}
        assistantPrivateNotes={assistantPrivateNotes}
        handleSaveAssistantPrivateNote={handleSaveAssistantPrivateNote}
        handleDeleteAssistantPrivateNote={handleDeleteAssistantPrivateNote}
      />
    </div>
  );
}
