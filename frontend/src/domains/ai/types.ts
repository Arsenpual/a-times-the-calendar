export type TimeOfDay = 'morning' | 'afternoon' | 'evening';

export type TimeOfDayMode = 'auto' | TimeOfDay;

export type WorkMode = 'qa' | 'brainstorm' | 'draft';

export type AssistantMood = 'idle' | 'greeting' | 'thinking' | 'speaking' | 'pinning';

export type TaskProposalStatus = 'pending' | 'saving' | 'added' | 'cancelled' | 'error';

export type TaskAssistantId = 'mina';

export interface ChatTaskProposal {
  title: string;
  notes?: string;
  dueDate?: string;
  assignToMina?: boolean;
  assistantId?: TaskAssistantId;
  scheduledTime?: string;
  status: TaskProposalStatus;
  createdTaskId?: string;
  errorMessage?: string;
}

export interface CozyReminderDueNotification {
  id: string;
  text: string;
  createdAt: number;
}

export interface ActivityRoomVoiceOption {
  id: string;
  label: string;
  description: string;
  provider: string;
  available: boolean;
  statusNote: string;
}

export interface ActivityRoomVoiceBridge {
  enabled: boolean;
  supported: boolean;
  isSpeaking: boolean;
  speakingMessageId: string | null;
  selectedVoiceId?: string;
  voiceOptions?: readonly ActivityRoomVoiceOption[];
  onSelectVoice?: (voiceId: string) => void;
  onToggle: () => void;
  onSpeak: (text: string, opts?: { id?: string | null; source?: string; force?: boolean }) => boolean;
  onStop: () => void;
}

export interface SmartHomeSceneItem {
  id: string;
  label: string;
  description: string;
  safety: string;
}

export interface SmartHomeAuditEntry {
  id: string;
  sceneId: string;
  sceneLabel: string;
  source: string;
  actor: string;
  adapter: string;
  status: string;
  reason?: string;
  timestamp: number;
}

export interface ActivityRoomSmartHomeBridge {
  enabled: boolean;
  preferenceEnabled: boolean;
  adapter: 'simulator' | 'webhook';
  activeSceneId: string;
  devices: {
    deskLamp: string;
    ambientLight: string;
    doNotDisturb: boolean;
  };
  auditLog: SmartHomeAuditEntry[];
  scenes: readonly SmartHomeSceneItem[];
  onToggle: () => void;
  onTriggerScene: (
    sceneId: string,
    opts?: { source?: string; actor?: string }
  ) => Promise<{ ok: boolean; status: string; reason?: string }>;
  onClearLog: () => void;
}

export interface GoogleTaskList {
  id: string;
  title: string;
  updated?: string;
}

export interface GoogleTask {
  id: string;
  title: string;
  notes?: string;
  due?: string;
  status: 'needsAction' | 'completed';
  updated?: string;
  completed?: string;
  parent?: string;
  position?: string;
}

export interface GymMusicQueueEntry {
  videoId: string;
  title: string;
  artist: string;
  thumbnailUrl?: string;
}

export interface GymMusicTrack {
  id: string;
  title: string;
  artist: string;
  category: string;
  videoId?: string;
  playlistId?: string;
  queueTracks?: GymMusicQueueEntry[];
  queueIndex?: number;
  syncedAt?: number;
  duration?: string;
  isLive?: boolean;
  isCustom?: boolean;
  thumbnailUrl?: string;
}

export interface TelegramMirrorMessage {
  id: string;
  direction?: 'incoming' | 'outgoing' | string;
  text: string;
  kind?: 'notification' | 'chat' | string;
  createdAt?: number;
  readAt?: number;
}

export interface CozyActivityAssistantBridge {
  fetchDailySummaryChat?: () => Promise<string>;
  openNewActivityForm?: () => void;
  reauthCalendar?: () => void;
}

export interface CozyVisualOverview {
  date: string;
  title: string;
  svg: string;
}

export interface CozyScreenActivityItem {
  title: string;
  date: string;
  start: string;
  end: string;
  timeLabel: string;
  allDay: boolean;
  locked: boolean;
  category?: string;
  tags?: string[];
  location?: string;
  notesSnippet?: string;
}

export interface CozyScreenContext {
  surface: 'activity-mode';
  viewMode: 'day' | 'week' | 'month' | 'four-weeks' | 'cycle-zero';
  viewLabel: string;
  focusedDate: string;
  startDate: string;
  endDate: string;
  summaryLabel: string;
  totalActivities: number;
  activities: CozyScreenActivityItem[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  mode: WorkMode;
  createdAt: number;
  source?: 'ai' | 'knowledge' | 'system';
  followUpQuestions?: string[];
  taskProposal?: ChatTaskProposal;
  visualOverview?: CozyVisualOverview;
  calendarReauthNeeded?: boolean;
}

export interface SavedDraft {
  id: string;
  title: string;
  content: string;
  mode: WorkMode;
  createdAt: number;
}

export type AssistantPrivateNoteCategory = 'profile' | 'preference' | 'work' | 'general';

export interface AssistantPrivateNote {
  id: string;
  title: string;
  content: string;
  category: AssistantPrivateNoteCategory;
  pinned: boolean;
  includeInAiContext: boolean;
  createdAt: string;
  updatedAt: string;
}

const BASE_URL = import.meta.env.BASE_URL || '/';

export const ASSETS = {
  minaPortrait: `${BASE_URL}cozy-desk/images/pixel_assistant_mina_1795272162729.jpg`,
  playerPortrait: `${BASE_URL}cozy-desk/images/pixel_player_avatar_1795272163275.jpg`,
  homeBanner: `${BASE_URL}cozy-desk/images/pixel_home_title_banner_1795272163110.jpg`,
} as const;

export function summarizeMinaTask(prompt: string, mode: WorkMode): string {
  const cleaned = prompt.replace(/\s+/g, ' ').trim();
  const prefix =
    mode === 'draft'
      ? 'ร่างข้อความ'
      : mode === 'brainstorm'
        ? 'ระดมไอเดีย'
        : 'ตอบคำถาม';
  if (!cleaned) return prefix;
  const snippet = cleaned.length > 26 ? `${cleaned.slice(0, 25)}…` : cleaned;
  return `${prefix}: ${snippet}`;
}
