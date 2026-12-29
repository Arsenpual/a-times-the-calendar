import type { ComponentType } from 'react';
import type { User } from 'firebase/auth';
import { DriveTableModal } from './DriveTableModal';
import { GrandfatherClockScheduleModal } from './GrandfatherClockScheduleModal';
import { GymMusicModal } from './GymMusicModal';
import { MailboxModal } from './MailboxModal';
import { RoomNotebookModal } from './RoomNotebookModal';
import { SaveToDriveModal } from './SaveToDriveModal';
import { SleepQuestModal } from './SleepQuestModal';
import { TasksPinboardModal } from './TasksPinboardModal';
import { TvModal } from './TvModal';
import { soundEngine } from '../lib/sound';
import type {
  ClockDayActivityItem,
  ClockNextActivityCountdown,
} from '../hooks/useGrandfatherClockActivities';
import type {
  AssistantPrivateNote,
  CozyReminderBridge,
  DailySleepRecord,
  GoogleTask,
  GymMusicTrack,
  RoomNotebookRoomId,
  RoomNotebookStatusSummary,
  TvFeedItem,
  WorldToast,
} from '../types/game';

export interface CozyModalsLayerProps {
  isTvOpen: boolean;
  setIsTvOpen: React.Dispatch<React.SetStateAction<boolean>>;
  allTvFeed: TvFeedItem[];
  activeTvItem: TvFeedItem | null;
  setActiveTvItem: React.Dispatch<React.SetStateAction<TvFeedItem | null>>;
  googleUser: User | null;
  youtubeToken: string | null;
  isSigningInGoogle: boolean;
  googleAuthError: string | null;
  handleGoogleSignIn: () => Promise<void>;
  handleGoogleSignOut: () => Promise<void>;
  handleYouTubeTokenExpired: () => void;
  handleAddCustomTvItem: (item: { title: string; channel: string; videoId: string }) => void;
  handleDeleteCustomTvItem: (id: string) => void;
  isGymSpeakerOpen: boolean;
  setIsGymSpeakerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  allGymMusicTracks: GymMusicTrack[];
  activeGymTrack: GymMusicTrack | null;
  setActiveGymTrack: React.Dispatch<React.SetStateAction<GymMusicTrack | null>>;
  gymPlaylistSyncNonce: number;
  handleAddCustomGymTrack: (track: {
    title: string;
    artist: string;
    videoId?: string;
    playlistId?: string;
  }) => void;
  handleDeleteCustomGymTrack: (id: string) => void;
  isPinboardOpen: boolean;
  setIsPinboardOpen: React.Dispatch<React.SetStateAction<boolean>>;
  runningMinaTaskIds: string[];
  tasksBoardRefreshNonce: number;
  executeMinaScheduledTask: (
    taskListId: string,
    task: GoogleTask,
    options?: {
      triggerSource?: 'auto' | 'manual';
      refineInstruction?: string;
    }
  ) => Promise<void>;
  handleOpenAssistantChatFromPinboard: (initialPrompt?: string) => void;
  scanAndRunDueMinaTasks: () => Promise<void>;
  isDriveOpen: boolean;
  setIsDriveOpen: React.Dispatch<React.SetStateAction<boolean>>;
  showToast: (text: string, speaker?: WorldToast['speaker']) => void;
  saveToDriveRequest: {
    content: string;
    title?: string;
    assistantName: string;
  } | null;
  setSaveToDriveRequest: React.Dispatch<
    React.SetStateAction<{
      content: string;
      title?: string;
      assistantName: string;
    } | null>
  >;
  isMailboxOpen: boolean;
  setIsMailboxOpen: React.Dispatch<React.SetStateAction<boolean>>;
  gmailScopeMissing: boolean;
  setGmailScopeMissing: React.Dispatch<React.SetStateAction<boolean>>;
  tasksScopeMissing?: boolean;
  setTasksScopeMissing?: React.Dispatch<React.SetStateAction<boolean>>;
  effectiveMailboxUnreadCount: number;
  locallyReadMailIds: Set<string>;
  handleMarkMailRead: (messageId: string, wasUnread: boolean) => void;
  handleMarkAllMailRead?: (messageIds: string[]) => void;
  syncGmailUnreadStatus: () => Promise<void>;
  isSleepLogOpen: boolean;
  setIsSleepLogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  sleepLogs: DailySleepRecord[];
  hasLoggedTodaySleep: boolean;
  todaySleepHudLabel: string | null;
  handleAskMinaAnalyzeSleep: () => Promise<void>;
  handleSaveSleepLog: (record: DailySleepRecord) => Promise<void>;
  handleSaveSleepLogsBatch?: (records: DailySleepRecord[]) => Promise<void>;
  handleDeleteSleepLog: (id: string) => Promise<void>;
  handleRequestDriveWriteAccess: () => Promise<boolean>;
  isClockScheduleOpen?: boolean;
  onCloseClockSchedule?: () => void;
  clockNowMs?: number;
  todayActivities?: ClockDayActivityItem[];
  upcomingWeekActivities?: ClockDayActivityItem[];
  ongoingActivity?: ClockDayActivityItem | null;
  lastStartedTodayActivity?: ClockDayActivityItem | null;
  nextActivityCountdown?: ClockNextActivityCountdown | null;
  isSyncingTodayActivities?: boolean;
  canSyncTodayActivities?: boolean;
  onRefreshTodayActivities?: () => void;
  onPreviewActivityChime?: (activity: ClockDayActivityItem) => void;
  onSwitchToActivityMode?: () => void;
  activeNotebookRoom?: RoomNotebookRoomId | null;
  setActiveNotebookRoom?: React.Dispatch<React.SetStateAction<RoomNotebookRoomId | null>>;
  roomNotebookStatuses?: Record<RoomNotebookRoomId, RoomNotebookStatusSummary>;
  cozyReminderBridge?: CozyReminderBridge | null;
  notebookNowMs?: number;
  onAcknowledgeIntervalAlert?: (alertKey: string) => void;
  onSwitchToReminderMode?: () => void;
  isPrivateNotesOpen?: boolean;
  setIsPrivateNotesOpen?: React.Dispatch<React.SetStateAction<boolean>>;
  assistantPrivateNotes?: AssistantPrivateNote[];
  handleSaveAssistantPrivateNote?: (note: AssistantPrivateNote) => Promise<unknown>;
  handleDeleteAssistantPrivateNote?: (id: string) => Promise<unknown>;
  AssistantPrivateNotesModalComponent?: ComponentType<{
    notes: AssistantPrivateNote[];
    onSaveNote: (note: AssistantPrivateNote) => Promise<unknown>;
    onDeleteNote: (id: string) => Promise<unknown>;
    onClose: () => void;
  }> | null;
}

export function CozyModalsLayer({
  isTvOpen,
  setIsTvOpen,
  allTvFeed,
  activeTvItem,
  setActiveTvItem,
  googleUser,
  youtubeToken,
  isSigningInGoogle,
  googleAuthError,
  handleGoogleSignIn,
  handleGoogleSignOut,
  handleYouTubeTokenExpired,
  handleAddCustomTvItem,
  handleDeleteCustomTvItem,
  isGymSpeakerOpen,
  setIsGymSpeakerOpen,
  allGymMusicTracks,
  activeGymTrack,
  setActiveGymTrack,
  gymPlaylistSyncNonce,
  handleAddCustomGymTrack,
  handleDeleteCustomGymTrack,
  isPinboardOpen,
  setIsPinboardOpen,
  runningMinaTaskIds,
  tasksBoardRefreshNonce,
  executeMinaScheduledTask,
  handleOpenAssistantChatFromPinboard,
  scanAndRunDueMinaTasks,
  isDriveOpen,
  setIsDriveOpen,
  showToast,
  saveToDriveRequest,
  setSaveToDriveRequest,
  isMailboxOpen,
  setIsMailboxOpen,
  gmailScopeMissing,
  setGmailScopeMissing,
  tasksScopeMissing = false,
  setTasksScopeMissing,
  effectiveMailboxUnreadCount,
  locallyReadMailIds,
  handleMarkMailRead,
  handleMarkAllMailRead,
  syncGmailUnreadStatus,
  isSleepLogOpen,
  setIsSleepLogOpen,
  sleepLogs,
  hasLoggedTodaySleep,
  todaySleepHudLabel,
  handleAskMinaAnalyzeSleep,
  handleSaveSleepLog,
  handleSaveSleepLogsBatch,
  handleDeleteSleepLog,
  handleRequestDriveWriteAccess,
  isClockScheduleOpen = false,
  onCloseClockSchedule,
  clockNowMs = Date.now(),
  todayActivities = [],
  upcomingWeekActivities = [],
  ongoingActivity = null,
  lastStartedTodayActivity = null,
  nextActivityCountdown = null,
  isSyncingTodayActivities = false,
  canSyncTodayActivities = false,
  onRefreshTodayActivities,
  onPreviewActivityChime,
  onSwitchToActivityMode,
  activeNotebookRoom = null,
  setActiveNotebookRoom,
  roomNotebookStatuses,
  cozyReminderBridge = null,
  notebookNowMs = Date.now(),
  onAcknowledgeIntervalAlert,
  onSwitchToReminderMode,
  isPrivateNotesOpen = false,
  setIsPrivateNotesOpen,
  assistantPrivateNotes = [],
  handleSaveAssistantPrivateNote,
  handleDeleteAssistantPrivateNote,
  AssistantPrivateNotesModalComponent = null,
}: CozyModalsLayerProps) {
  return (
    <>
      {isTvOpen && (
        <TvModal
          feedItems={allTvFeed}
          activeItem={activeTvItem}
          googleUser={googleUser}
          accessToken={youtubeToken}
          isSigningIn={isSigningInGoogle}
          authError={googleAuthError}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onGoogleSignOut={() => void handleGoogleSignOut()}
          onTokenExpired={handleYouTubeTokenExpired}
          onSelectItem={(item) => {
            soundEngine.playInteract();
            setActiveTvItem(item);
          }}
          onBackToFeed={() => {
            soundEngine.playInteract();
            setActiveTvItem(null);
          }}
          onAddCustomItem={handleAddCustomTvItem}
          onDeleteCustomItem={handleDeleteCustomTvItem}
          onClose={() => {
            soundEngine.playInteract();
            setIsTvOpen(false);
          }}
        />
      )}
      {(isGymSpeakerOpen || activeGymTrack) && (
        <GymMusicModal
          isOpen={isGymSpeakerOpen}
          tracks={allGymMusicTracks}
          activeTrack={activeGymTrack}
          playlistSyncNonce={gymPlaylistSyncNonce}
          googleUser={googleUser}
          accessToken={youtubeToken}
          isSigningIn={isSigningInGoogle}
          authError={googleAuthError}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onGoogleSignOut={() => void handleGoogleSignOut()}
          onTokenExpired={handleYouTubeTokenExpired}
          onSelectTrack={(track) => {
            setActiveGymTrack(track);
          }}
          onStopPlayback={() => {
            setActiveGymTrack(null);
          }}
          onAddCustomTrack={handleAddCustomGymTrack}
          onDeleteCustomTrack={handleDeleteCustomGymTrack}
          onMinimize={() => {
            soundEngine.playInteract();
            setIsGymSpeakerOpen(false);
            showToast(
              `ตู้ลำโพงกำลังเปิดเพลง "${activeGymTrack?.title ?? 'Google Music'}" ต่อในห้องออกกำลังกายครับ`,
              'house'
            );
          }}
          onClose={() => {
            soundEngine.playInteract();
            setIsGymSpeakerOpen(false);
            setActiveGymTrack(null);
          }}
        />
      )}
      {isPinboardOpen && (
        <TasksPinboardModal
          googleUser={googleUser}
          accessToken={youtubeToken}
          isSigningIn={isSigningInGoogle}
          authError={googleAuthError}
          onTasksChanged={() => {
            void scanAndRunDueMinaTasks();
          }}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onGoogleSignOut={() => void handleGoogleSignOut()}
          onTokenExpired={handleYouTubeTokenExpired}
          tasksScopeMissing={tasksScopeMissing}
          onTasksScopeError={() => setTasksScopeMissing?.(true)}
          onClose={() => {
            soundEngine.playInteract();
            setIsPinboardOpen(false);
          }}
        />
      )}
      {isDriveOpen && (
        <DriveTableModal
          googleUser={googleUser}
          accessToken={youtubeToken}
          isSigningIn={isSigningInGoogle}
          authError={googleAuthError}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onRequestDriveWriteAccess={handleRequestDriveWriteAccess}
          onGoogleSignOut={() => void handleGoogleSignOut()}
          onTokenExpired={handleYouTubeTokenExpired}
          onClose={() => {
            soundEngine.playInteract();
            setIsDriveOpen(false);
          }}
        />
      )}
      {isMailboxOpen && (
        <MailboxModal
          googleUser={googleUser}
          accessToken={youtubeToken}
          isSigningIn={isSigningInGoogle}
          authError={googleAuthError}
          gmailScopeMissing={gmailScopeMissing}
          unreadCount={effectiveMailboxUnreadCount}
          locallyReadIds={locallyReadMailIds}
          onMarkMessageRead={handleMarkMailRead}
          onMarkAllRead={(ids) => handleMarkAllMailRead?.(ids)}
          onSyncUnreadStatus={() => void syncGmailUnreadStatus()}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onGoogleSignOut={() => void handleGoogleSignOut()}
          onTokenExpired={handleYouTubeTokenExpired}
          onGmailScopeError={() => setGmailScopeMissing(true)}
          onClose={() => {
            soundEngine.playInteract();
            setIsMailboxOpen(false);
          }}
        />
      )}
      {isSleepLogOpen && (
        <SleepQuestModal
          logs={sleepLogs}
          hasLoggedToday={hasLoggedTodaySleep}
          todaySleepLabel={todaySleepHudLabel}
          googleUser={googleUser}
          accessToken={youtubeToken}
          isSigningIn={isSigningInGoogle}
          authError={googleAuthError}
          onGoogleSignIn={() => void handleGoogleSignIn()}
          onRequestDriveWriteAccess={handleRequestDriveWriteAccess}
          onTokenExpired={handleYouTubeTokenExpired}
          onAskMinaAnalyzeSleep={() => void handleAskMinaAnalyzeSleep()}
          onSaveLog={handleSaveSleepLog}
          onSaveLogsBatch={handleSaveSleepLogsBatch}
          onDeleteLog={handleDeleteSleepLog}
          onClose={() => {
            soundEngine.playInteract();
            setIsSleepLogOpen(false);
          }}
        />
      )}
      <SaveToDriveModal
        isOpen={Boolean(saveToDriveRequest)}
        initialContent={saveToDriveRequest?.content ?? ''}
        initialTitle={saveToDriveRequest?.title}
        assistantName={saveToDriveRequest?.assistantName}
        googleUser={googleUser}
        accessToken={youtubeToken}
        isSigningIn={isSigningInGoogle}
        authError={googleAuthError}
        onGoogleSignIn={() => void handleGoogleSignIn()}
        onGoogleSignOut={() => void handleGoogleSignOut()}
        onRequestDriveWriteAccess={handleRequestDriveWriteAccess}
        onTokenExpired={handleYouTubeTokenExpired}
        onSaved={(file, fmt) => {
          soundEngine.playMessageReceived();
          const label =
            fmt === 'google_doc'
              ? 'Google Docs'
              : fmt === 'google_sheet'
                ? 'Google Sheets'
                : 'Markdown (.md)';
          showToast(`บันทึก "${file.name}" เป็น ${label} ลง Google Drive แล้ว`, 'mina');
        }}
        onClose={() => {
          soundEngine.playInteract();
          setSaveToDriveRequest(null);
        }}
      />
      <GrandfatherClockScheduleModal
        isOpen={isClockScheduleOpen}
        nowMs={clockNowMs}
        todayActivities={todayActivities}
        upcomingWeekActivities={upcomingWeekActivities}
        ongoingActivity={ongoingActivity}
        lastStartedTodayActivity={lastStartedTodayActivity}
        nextActivityCountdown={nextActivityCountdown}
        isSyncingToday={isSyncingTodayActivities}
        canSyncToday={canSyncTodayActivities}
        onRefreshToday={onRefreshTodayActivities}
        onPreviewActivityChime={(act) => onPreviewActivityChime?.(act)}
        onSwitchToActivityMode={onSwitchToActivityMode}
        onClose={() => onCloseClockSchedule?.()}
      />
      {activeNotebookRoom && roomNotebookStatuses && (
        <RoomNotebookModal
          roomId={activeNotebookRoom}
          roomNotebookStatuses={roomNotebookStatuses}
          cozyReminderBridge={cozyReminderBridge}
          nowMs={notebookNowMs}
          onAcknowledgeIntervalAlert={(alertKey) => onAcknowledgeIntervalAlert?.(alertKey)}
          onSelectRoom={(nextRoom) => setActiveNotebookRoom?.(nextRoom)}
          onSwitchToReminderMode={onSwitchToReminderMode}
          onClose={() => setActiveNotebookRoom?.(null)}
        />
      )}
      {isPrivateNotesOpen &&
        AssistantPrivateNotesModalComponent &&
        handleSaveAssistantPrivateNote &&
        handleDeleteAssistantPrivateNote && (
          <AssistantPrivateNotesModalComponent
            notes={assistantPrivateNotes}
            onSaveNote={handleSaveAssistantPrivateNote}
            onDeleteNote={handleDeleteAssistantPrivateNote}
            onClose={() => setIsPrivateNotesOpen?.(false)}
          />
        )}
    </>
  );
}
