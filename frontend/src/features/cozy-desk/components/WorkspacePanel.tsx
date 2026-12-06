import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  BookOpen,
  BookmarkPlus,
  Check,
  ChevronDown,
  Copy,
  FileText,
  HardDriveUpload,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Pin,
  RotateCcw,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import '../styles/mina-drawer.css';
import type {
  AssistantMood,
  ChatMessage,
  CozyActivityDraft,
  SavedDraft,
  TaskAssistantId,
  TelegramMirrorMessage,
  WorkMode,
} from '../types/game';
import { ASSETS } from '../types/game';
import { MinaActivityDraftCard } from './MinaActivityDraftCard';
import {
  MinaDrawerLayers,
  type DrawerConfirmKind,
  type DrawerLayerKind,
} from './MinaDrawerLayers';
import { MinaShortcutsCard } from './MinaShortcutsCard';
import {
  ChatTaskProposalCard,
  MinaKnowledgeFollowUps,
  StructuredResponse,
} from './WorkspaceSubcomponents';

interface WorkspacePanelProps {
  messages: ChatMessage[];
  drafts: SavedDraft[];
  workMode: WorkMode;
  assistantMood: AssistantMood;
  isStreaming: boolean;
  error: string | null;
  googleUser: User | null;
  accessToken: string | null;
  isSigningInGoogle: boolean;
  googleAuthError: string | null;
  onGoogleSignIn: () => void;
  onChangeWorkMode: (mode: WorkMode) => void;
  onSendMessage: (text: string) => void;
  onSendActivityShortcut?: (text: string, commandTone?: string) => void;
  onRunDailySummary?: () => void;
  onCreateActivity?: () => void;
  canUseAiShortcuts?: boolean;
  onReauthCalendar?: () => void;
  onSendGeneralQuestion: (question: string) => void;
  onRetryLast: () => void;
  onClearChat: () => void;
  onSaveDraft: (message: ChatMessage) => void;
  onDeleteDraft: (id: string) => void;
  onConfirmChatTask: (
    messageId: string,
    payload: {
      title: string;
      notes?: string;
      dueDate?: string;
      assignToMina?: boolean;
      assistantId?: TaskAssistantId;
      scheduledTime?: string;
    }
  ) => Promise<void>;
  onCancelChatTask: (messageId: string) => void;
  onSaveToDrive?: (payload: { content: string; title?: string; assistantName: string }) => void;
  onOpenActivityDraftForm?: (draft: CozyActivityDraft) => void;
  onConfirmActivityPlan?: (drafts: CozyActivityDraft[]) => Promise<unknown>;
  telegramConnected?: boolean;
  telegramMessages?: TelegramMirrorMessage[];
  telegramUnreadCount?: number;
  telegramError?: string;
  openTelegramTabNonce?: number;
  onSendTelegramMessage?: (text: string) => Promise<void>;
  onClearTelegramMessages?: () => Promise<void>;
  onMarkTelegramRead?: () => Promise<void>;
  onOpenPinboard: () => void;
  onCloseWorkspace: () => void;
}

const SLASH_COMMANDS = [
  { id: 'qa', cmd: '/งาน', label: 'โหมดถาม-ตอบ (Google Tasks)' },
  { id: 'activity', cmd: '/กิจกรรม', label: 'โหมดสร้างกิจกรรม (Calendar)' },
  { id: 'general', cmd: '/คำสั่งลัด', label: 'เปิดคำสั่งลัด & คำถามทั่วไป' },
  { id: 'tg', cmd: '/telegram', label: 'เปิดแชท Telegram 2 ทาง' },
  { id: 'drafts', cmd: '/ดราฟต์', label: 'เปิดดราฟต์ที่บันทึกไว้' },
  { id: 'pin', cmd: '/ปักหมุด', label: 'เปิดกระดานปักหมุด' },
  { id: 'clear', cmd: '/ล้าง', label: 'ล้างประวัติแชท' },
] as const;

const MODE_STARTERS: Record<'qa' | 'activity', string[]> = {
  qa: [
    'สรุปงานค้างใน Google Tasks ตอนนี้',
    'เพิ่มงานลง Google Tasks: ส่งรายงานประจำสัปดาห์ พรุ่งนี้',
    'ช่วยจัดลำดับความสำคัญงานค้างให้หน่อย',
  ],
  activity: [
    'พรุ่งนี้ 09:00 ประชุมวางแผนงาน 1 ชั่วโมง',
    'หาเวลาว่าง 1 ชั่วโมงพรุ่งนี้สำหรับออกกำลังกาย',
    'ช่วยวางแผนอ่านหนังสือ 2 ชั่วโมง และทำสรุป 1 ชั่วโมง วันพรุ่งนี้',
  ],
};

export function WorkspacePanel({
  messages,
  drafts,
  workMode,
  assistantMood,
  isStreaming,
  error,
  googleUser,
  accessToken,
  isSigningInGoogle,
  googleAuthError,
  onGoogleSignIn,
  onChangeWorkMode,
  onSendMessage,
  onSendActivityShortcut,
  onRunDailySummary,
  onCreateActivity,
  canUseAiShortcuts = false,
  onSendGeneralQuestion,
  onRetryLast,
  onClearChat,
  onSaveDraft,
  onDeleteDraft,
  onConfirmChatTask,
  onCancelChatTask,
  onSaveToDrive,
  onOpenActivityDraftForm,
  onConfirmActivityPlan,
  telegramConnected = false,
  telegramMessages = [],
  telegramUnreadCount = 0,
  telegramError = '',
  openTelegramTabNonce = 0,
  onSendTelegramMessage,
  onClearTelegramMessages,
  onMarkTelegramRead,
  onOpenPinboard,
  onCloseWorkspace,
}: WorkspacePanelProps) {
  const [level, setLevel] = useState<1 | 2 | 3>(2);
  const [layer, setLayer] = useState<DrawerLayerKind>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<DrawerConfirmKind>(null);
  const [input, setInput] = useState('');
  const [palIdx, setPalIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [portraitFailed, setPortraitFailed] = useState(false);
  const [peek, setPeek] = useState<string | null>(null);

  const chatRef = useRef<HTMLDivElement | null>(null);
  const dragYRef = useRef<number | null>(null);
  const peekTimerRef = useRef<number | null>(null);
  const prevMsgCountRef = useRef(messages.length);
  const levelRef = useRef(level);
  levelRef.current = level;

  const activeModeKey: 'qa' | 'activity' = workMode === 'activity' ? 'activity' : 'qa';
  const hasConversationMessages = messages.some(
    (m) => m.role !== 'system' && m.source !== 'telegram_notification' && m.source !== 'system'
  );

  useEffect(() => {
    if (chatRef.current && level > 1) chatRef.current.scrollTop = chatRef.current.scrollHeight;
  }, [messages, isStreaming, level]);

  useEffect(() => {
    if (messages.length > prevMsgCountRef.current) {
      const latest = messages[messages.length - 1];
      if (levelRef.current === 1 && latest && latest.role !== 'user' && latest.content.trim()) {
        const preview = latest.content.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 72);
        setPeek(`${latest.source === 'telegram_notification' ? 'Telegram: ' : 'มีน่า: '}${preview}`);
        if (peekTimerRef.current) window.clearTimeout(peekTimerRef.current);
        peekTimerRef.current = window.setTimeout(() => setPeek(null), 5000);
      }
    }
    prevMsgCountRef.current = messages.length;
  }, [messages]);

  useEffect(() => {
    if (openTelegramTabNonce > 0) {
      setLevel((l) => (l === 1 ? 2 : l));
      setLayer('tg');
      setMenuOpen(false);
      setPeek(null);
    }
  }, [openTelegramTabNonce]);

  useEffect(() => () => { if (peekTimerRef.current) window.clearTimeout(peekTimerRef.current); }, []);

  const stepUp = () => setLevel((l) => (l < 3 ? ((l + 1) as 1 | 2 | 3) : 3));
  const stepDown = () => {
    setLevel((l) => (l > 1 ? ((l - 1) as 1 | 2 | 3) : 1));
    setLayer(null);
    setMenuOpen(false);
  };
  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>) => {
    dragYRef.current = e.clientY;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragYRef.current === null) return;
    const dy = e.clientY - dragYRef.current;
    dragYRef.current = null;
    if (dy < -30) stepUp();
    else if (dy > 30) stepDown();
    else if (level < 3) stepUp();
    else stepDown();
  };
  const openLayer = (next: DrawerLayerKind) => {
    if (level === 1) setLevel(2);
    setLayer((curr) => (curr === next ? null : next));
    setMenuOpen(false);
    setPeek(null);
  };

  const runSlashCommand = (id: (typeof SLASH_COMMANDS)[number]['id']) => {
    if (id === 'qa' || id === 'activity') {
      onChangeWorkMode(id);
      if (level === 1) setLevel(2);
      setLayer(null);
    } else if (id === 'tg' || id === 'drafts' || id === 'general') {
      openLayer(id);
    } else if (id === 'pin') {
      onOpenPinboard();
    } else if (id === 'clear') {
      if (level === 1) setLevel(2);
      setConfirm('chat');
    }
  };

  const palOpen = input.startsWith('/') && !input.includes(' ');
  const palItems = palOpen
    ? SLASH_COMMANDS.filter((p) => p.cmd.toLowerCase().includes(input.toLowerCase()))
    : [];

  const submitPrompt = (rawText?: string) => {
    const trimmed = (rawText ?? input).trim();
    if (!trimmed || isStreaming) return;
    if (trimmed.startsWith('/')) {
      const cmdMatch = SLASH_COMMANDS.find((p) => p.cmd === trimmed.split(' ')[0]);
      if (cmdMatch) {
        setInput('');
        runSlashCommand(cmdMatch.id);
        return;
      }
    }
    setInput('');
    if (level === 1) setLevel(2);
    setLayer(null);
    onSendMessage(trimmed);
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (palOpen && palItems.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setPalIdx((i) => (i + 1) % palItems.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setPalIdx((i) => (i - 1 + palItems.length) % palItems.length); return; }
      if (e.key === 'Enter') {
        e.preventDefault();
        setInput('');
        runSlashCommand(palItems[Math.min(palIdx, palItems.length - 1)].id);
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setInput(''); return; }
    }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); submitPrompt(); }
  };

  const handlePanelKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Escape') return;
    if (confirm) { e.stopPropagation(); setConfirm(null); }
    else if (layer) { e.stopPropagation(); setLayer(null); }
    else if (menuOpen) { e.stopPropagation(); setMenuOpen(false); }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch { /* ignore */ }
  };
  const handleSave = (msg: ChatMessage) => {
    onSaveDraft(msg);
    setSavedIds((prev) => new Set(prev).add(msg.id));
  };
  const handleDownloadDraft = (draft: SavedDraft) => {
    const blob = new Blob([`# ${draft.title}\n\n${draft.content}\n`], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${draft.title.replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().slice(0, 40) || 'cozy-desk-draft'}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const subtitleText =
    assistantMood === 'pinning' ? 'กำลังเดินไปปักหมุดงานที่กระดานโน้ต...'
    : assistantMood === 'thinking' ? 'กำลังคิดและพิมพ์คำตอบ...'
    : activeModeKey === 'activity' ? 'สร้างกิจกรรม · Calendar'
    : 'ถาม-ตอบ · Google Tasks';

  return (
    <section
      aria-label="ลิ้นชักผู้ช่วย มีน่า"
      className={`czd__panel czd__panel--${level}`}
      onKeyDown={handlePanelKeyDown}
    >
      {level === 1 && peek && (
        <div
          className="czd__peek"
          role="button"
          tabIndex={0}
          onClick={() => { setPeek(null); setLevel(2); }}
          onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { setPeek(null); setLevel(2); } }}
        >
          {peek}
        </div>
      )}

      <div
        className="czd__handle"
        onPointerDown={handleDragStart}
        onPointerUp={handleDragEnd}
        role="button"
        tabIndex={0}
        aria-label="ลากหรือกดเพื่อเปลี่ยนขนาดลิ้นชักมีน่า"
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (level < 3) stepUp(); else stepDown(); } }}
      >
        <i />
      </div>

      {level > 1 && (
        <div className="czd__head">
          <div className="czd__avatar">
            {!portraitFailed ? (
              <img src={ASSETS.minaPortrait} alt="มีน่า ผู้ช่วยทำงาน AI" referrerPolicy="no-referrer" onError={() => setPortraitFailed(true)} className="pixelated h-full w-full object-cover" />
            ) : 'ม'}
          </div>
          <div className="czd__name">มีน่า<small>{subtitleText}</small></div>
          <button type="button" className={`czd__ib${layer === 'tg' ? ' is-active' : ''}`} onClick={() => openLayer('tg')} title="แชท Telegram 2 ทาง" aria-label={`Telegram ยังไม่ได้อ่าน ${telegramUnreadCount}`}>
            <Send className="h-4 w-4" />
            {telegramUnreadCount > 0 && <span className="czd__badge">{telegramUnreadCount > 99 ? '99+' : telegramUnreadCount}</span>}
          </button>
          <button type="button" className={`czd__ib${layer === 'drafts' ? ' is-active' : ''}`} onClick={() => openLayer('drafts')} title="ดราฟต์ที่บันทึกไว้" aria-label={`ดราฟต์ ${drafts.length}`}>
            <FileText className="h-4 w-4" />
            {drafts.length > 0 && <span className="czd__badge czd__badge--soft">{drafts.length}</span>}
          </button>
          <button type="button" className={`czd__ib${menuOpen ? ' is-active' : ''}`} onClick={() => setMenuOpen((p) => !p)} title="เมนูเพิ่มเติม" aria-label="เมนูเพิ่มเติม" aria-expanded={menuOpen}>
            <MoreHorizontal className="h-4 w-4" />
          </button>
          {level === 2 ? (
            <button type="button" className="czd__ib" onClick={stepUp} title="ขยายเต็ม" aria-label="ขยายเต็ม"><Maximize2 className="h-3.5 w-3.5" /></button>
          ) : (
            <button type="button" className="czd__ib" onClick={stepDown} title="ย่อกลับขนาดกลาง" aria-label="ย่อกลับขนาดกลาง"><Minimize2 className="h-3.5 w-3.5" /></button>
          )}
          <button type="button" className="czd__ib" onClick={() => { setLevel(1); setLayer(null); setMenuOpen(false); }} title="พับเหลือแถบพิมพ์" aria-label="พับเหลือแถบพิมพ์"><ChevronDown className="h-4 w-4" /></button>
          <button type="button" className="czd__ib" onClick={onCloseWorkspace} title="จบการสนทนา (Esc)" aria-label="จบการสนทนา"><X className="h-4 w-4" /></button>
        </div>
      )}

      {level > 1 && menuOpen && (
        <div className="czd__menu" role="menu">
          <button type="button" className="czd__mi" onClick={() => openLayer('general')}><BookOpen className="h-3.5 w-3.5 text-[#2F6F6A]" /><span>คำสั่งลัด & คำถามทั่วไป</span></button>
          {onRunDailySummary && <button type="button" className="czd__mi" disabled={isStreaming} onClick={() => { setMenuOpen(false); onRunDailySummary(); }}><FileText className="h-3.5 w-3.5 text-[#2F6F6A]" /><span>สรุปกิจกรรมวันนี้</span></button>}
          {onCreateActivity && <button type="button" className="czd__mi" onClick={() => { setMenuOpen(false); onCreateActivity(); }}><BookmarkPlus className="h-3.5 w-3.5 text-[#2F6F6A]" /><span>เปิดฟอร์มสร้างกิจกรรม</span></button>}
          <button type="button" className="czd__mi" onClick={() => { setMenuOpen(false); onOpenPinboard(); }}><Pin className="h-3.5 w-3.5 text-[#D97736]" /><span>เปิดกระดานปักหมุด</span></button>
          <button type="button" className="czd__mi" disabled={isStreaming || !hasConversationMessages} onClick={() => { setMenuOpen(false); onRetryLast(); }}><RotateCcw className="h-3.5 w-3.5" /><span>ลองส่งข้อความล่าสุดใหม่</span></button>
          <button type="button" className="czd__mi czd__mi--danger" disabled={isStreaming || messages.length === 0} onClick={() => { setMenuOpen(false); setConfirm('chat'); }}><Trash2 className="h-3.5 w-3.5" /><span>ล้างประวัติแชท</span></button>
        </div>
      )}

      {level > 1 && (
        <div className="czd__bodywrap">
          <div className="czd__chat cozy-scroll" ref={chatRef}>
            {!hasConversationMessages && (
              <div className="space-y-3 py-1">
                <div className="czd__empty">
                  <div>เริ่มคุยกับมีน่าได้เลยครับ หรือพิมพ์ / เพื่อเลือกคำสั่ง</div>
                  <div className="czd__chips">
                    {MODE_STARTERS[activeModeKey].map((starter) => (
                      <button
                        key={starter}
                        type="button"
                        className="czd__chip"
                        disabled={isStreaming}
                        onClick={() => (activeModeKey === 'activity' && onSendActivityShortcut ? onSendActivityShortcut(starter, 'planning') : submitPrompt(starter))}
                      >
                        {starter}
                      </button>
                    ))}
                  </div>
                </div>
                <MinaShortcutsCard
                  compact
                  disabled={isStreaming}
                  canUseAiShortcuts={canUseAiShortcuts}
                  onCreateActivity={onCreateActivity}
                  onDailySummary={onRunDailySummary}
                  onSelectActivityShortcut={(text) => (onSendActivityShortcut ? onSendActivityShortcut(text) : submitPrompt(text))}
                  onSelectQuestion={onSendGeneralQuestion}
                />
              </div>
            )}

            {messages.map((msg) => {
              const isSystemMessage = msg.role === 'system' || msg.source === 'telegram_notification' || msg.source === 'system';
              const isTelegramNotification = msg.source === 'telegram_notification';
              const isUser = msg.role === 'user' && !isSystemMessage;
              const isKnowledge = msg.source === 'knowledge';
              const isSaved = savedIds.has(msg.id);
              const isLastStreaming = isStreaming && msg === messages[messages.length - 1];

              return (
                <div key={msg.id} className={`czd__row${isUser ? ' czd__row--user' : ''}`}>
                  {(isKnowledge || isTelegramNotification) && !isUser && (
                    <div className="czd__meta">
                      <span className={isTelegramNotification ? 'czd__meta--tg' : 'czd__meta--knowledge'}>
                        {isTelegramNotification ? 'แจ้งเตือน Telegram' : 'คำถามทั่วไป · ไม่ใช้ AI quota'}
                      </span>
                    </div>
                  )}

                  <div className={`czd__bubble${!isUser && isKnowledge ? ' czd__bubble--knowledge' : !isUser && isSystemMessage ? ' czd__bubble--system' : ''}`}>
                    {isUser || isSystemMessage ? (
                      <p className="whitespace-pre-wrap">{msg.content}</p>
                    ) : msg.content ? (
                      <StructuredResponse content={msg.content} />
                    ) : (
                      <span className="czd__typing">มีน่ากำลังพิมพ์…</span>
                    )}
                  </div>

                  {!isUser && Boolean(msg.followUpQuestions?.length) && !isLastStreaming && (
                    <MinaKnowledgeFollowUps questions={msg.followUpQuestions ?? []} disabled={isStreaming} onSelectQuestion={onSendGeneralQuestion} />
                  )}

                  {!isUser && (msg.activityDraft || Boolean(msg.activityScheduleOptions?.length) || Boolean(msg.activityPlanDrafts?.length)) && (
                    <MinaActivityDraftCard draft={msg.activityDraft} scheduleOptions={msg.activityScheduleOptions} planDrafts={msg.activityPlanDrafts} onOpenActivityDraftForm={onOpenActivityDraftForm} onConfirmActivityPlan={onConfirmActivityPlan} />
                  )}

                  {!isUser && msg.taskProposal && (
                    <ChatTaskProposalCard messageId={msg.id} proposal={msg.taskProposal} googleUser={googleUser} accessToken={accessToken} isSigningInGoogle={isSigningInGoogle} googleAuthError={googleAuthError} onGoogleSignIn={onGoogleSignIn} onConfirm={onConfirmChatTask} onCancel={onCancelChatTask} onOpenPinboard={onOpenPinboard} />
                  )}

                  {!isUser && !isSystemMessage && msg.content && !isLastStreaming && (
                    <div className="czd__tray">
                      <button type="button" className={isSaved ? 'on' : ''} onClick={() => handleSave(msg)} aria-label="เก็บเป็นดราฟต์" title="เก็บเป็นดราฟต์">
                        {isSaved ? <Check className="h-3.5 w-3.5" /> : <BookmarkPlus className="h-3.5 w-3.5" />}
                        <span>{isSaved ? 'เก็บแล้ว' : 'ดราฟต์'}</span>
                      </button>
                      {onSaveToDrive && (
                        <button type="button" onClick={() => onSaveToDrive({ content: msg.content, assistantName: 'มีน่า' })} aria-label="ส่งขึ้น Google Drive" title="ส่งขึ้น Google Drive">
                          <HardDriveUpload className="h-3.5 w-3.5" /><span>Drive</span>
                        </button>
                      )}
                      <button type="button" className={copiedId === msg.id ? 'on' : ''} onClick={() => void handleCopy(msg.id, msg.content)} aria-label="คัดลอก" title="คัดลอก">
                        {copiedId === msg.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        <span>{copiedId === msg.id ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            {error && (
              <div className="czd__row" role="alert">
                <div className="czd__bubble czd__bubble--err">{error}</div>
                <button type="button" className="czd__btn" disabled={isStreaming} onClick={onRetryLast}>
                  <RotateCcw className="h-3.5 w-3.5" /><span>ลองส่งใหม่</span>
                </button>
              </div>
            )}
          </div>

          <MinaDrawerLayers
            layer={layer}
            confirm={confirm}
            isStreaming={isStreaming}
            drafts={drafts}
            copiedId={copiedId}
            telegramConnected={telegramConnected}
            telegramMessages={telegramMessages}
            telegramUnreadCount={telegramUnreadCount}
            telegramError={telegramError}
            onCloseLayer={() => setLayer(null)}
            onRequestConfirm={setConfirm}
            onConfirmClearChat={() => { setLayer(null); onClearChat(); }}
            onSendTelegramMessage={onSendTelegramMessage}
            onClearTelegramMessages={onClearTelegramMessages}
            onMarkTelegramRead={onMarkTelegramRead}
            onCopy={(id, text) => void handleCopy(id, text)}
            onDownloadDraft={handleDownloadDraft}
            onDeleteDraft={onDeleteDraft}
            onSaveToDrive={onSaveToDrive}
            canUseAiShortcuts={canUseAiShortcuts}
            onCreateActivity={onCreateActivity}
            onDailySummary={onRunDailySummary}
            onSelectActivityShortcut={(text) => (onSendActivityShortcut ? onSendActivityShortcut(text) : submitPrompt(text))}
            onSelectGeneralQuestion={onSendGeneralQuestion}
          />
        </div>
      )}

      {level > 1 && (
        <div className="czd__modes">
          <button type="button" className={`czd__chip${activeModeKey === 'qa' ? ' on' : ''}`} onClick={() => onChangeWorkMode('qa')}>ถาม-ตอบ</button>
          <button type="button" className={`czd__chip${activeModeKey === 'activity' ? ' on' : ''}`} onClick={() => onChangeWorkMode('activity')}>สร้างกิจกรรม</button>
          <button type="button" className={`czd__chip${layer === 'general' ? ' on' : ''}`} onClick={() => openLayer('general')}>คำสั่งลัด</button>
        </div>
      )}

      <div className="czd__composer">
        {palOpen && palItems.length > 0 && (
          <div className="czd__pal" role="listbox">
            {palItems.map((p, i) => (
              <button
                key={p.id}
                type="button"
                role="option"
                aria-selected={i === palIdx}
                className={`czd__pi${i === Math.min(palIdx, palItems.length - 1) ? ' on' : ''}`}
                onClick={() => { setInput(''); runSlashCommand(p.id); }}
              >
                <b>{p.cmd}</b>
                <span>{p.label}{p.id === 'tg' && telegramUnreadCount > 0 ? ` (${telegramUnreadCount})` : ''}</span>
              </button>
            ))}
          </div>
        )}
        <input
          className="czd__in"
          value={input}
          disabled={isStreaming}
          placeholder="พิมพ์คุยกับมีน่า หรือ / เพื่อเลือกคำสั่ง"
          aria-label="ข้อความถึงมีน่า"
          onChange={(e) => { setInput(e.target.value); setPalIdx(0); }}
          onKeyDown={handleInputKeyDown}
        />
        {level === 1 && (
          <>
            <button type="button" className="czd__ib" onClick={() => openLayer('tg')} aria-label={`Telegram ยังไม่ได้อ่าน ${telegramUnreadCount}`} title="แชท Telegram 2 ทาง">
              <Send className="h-4 w-4" />
              {telegramUnreadCount > 0 && <span className="czd__badge">{telegramUnreadCount > 99 ? '99+' : telegramUnreadCount}</span>}
            </button>
            <button type="button" className="czd__ib" onClick={stepUp} aria-label="ขยายลิ้นชัก" title="ขยายลิ้นชัก"><Maximize2 className="h-3.5 w-3.5" /></button>
          </>
        )}
        {level > 1 && (
          <button type="button" className="czd__send" disabled={!input.trim() || isStreaming} onClick={() => submitPrompt()} aria-label="ส่งข้อความให้มีน่า">
            <Send className="h-4 w-4" />
          </button>
        )}
      </div>
    </section>
  );
}
