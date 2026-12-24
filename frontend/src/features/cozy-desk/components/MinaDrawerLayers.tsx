import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Copy,
  Download,
  FileText,
  HardDriveUpload,
  Home,
  Loader2,
  Send,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  ActivityRoomSmartHomeBridge,
  ActivityRoomVoiceBridge,
  CozyReminderDueNotification,
  SavedDraft,
  TelegramMirrorMessage,
} from '../types/game';
import { MinaShortcutsCard } from './MinaShortcutsCard';
import { StructuredResponse } from './WorkspaceSubcomponents';

export type DrawerLayerKind = 'tg' | 'drafts' | 'general' | 'smarthome' | 'voice' | null;
export type DrawerConfirmKind = 'chat' | 'tg' | null;

interface MinaDrawerLayersProps {
  layer: DrawerLayerKind;
  confirm: DrawerConfirmKind;
  isStreaming: boolean;
  drafts: SavedDraft[];
  copiedId: string | null;
  telegramConnected: boolean;
  telegramMessages: TelegramMirrorMessage[];
  reminderDueNotifications?: CozyReminderDueNotification[];
  telegramUnreadCount: number;
  telegramError: string;
  activityRoomSmartHome?: ActivityRoomSmartHomeBridge | null;
  activityRoomVoice?: ActivityRoomVoiceBridge | null;
  onCloseLayer: () => void;
  onRequestConfirm: (kind: DrawerConfirmKind) => void;
  onConfirmClearChat: () => void;
  onSendTelegramMessage?: (text: string) => Promise<void>;
  onClearTelegramMessages?: () => Promise<void>;
  onMarkTelegramRead?: () => Promise<void>;
  onCopy: (id: string, text: string) => void;
  onDownloadDraft: (draft: SavedDraft) => void;
  onDeleteDraft: (id: string) => void;
  onSaveToDrive?: (payload: { content: string; title?: string; assistantName: string }) => void;
  onSelectGeneralQuestion: (question: string) => void;
}

function formatTelegramTime(createdAt?: number): string {
  if (typeof createdAt !== 'number' || !Number.isFinite(createdAt)) return '';
  return new Date(createdAt).toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function MinaDrawerLayers({
  layer,
  confirm,
  isStreaming,
  drafts,
  copiedId,
  telegramConnected,
  telegramMessages,
  reminderDueNotifications = [],
  telegramUnreadCount,
  telegramError,
  activityRoomSmartHome = null,
  activityRoomVoice = null,
  onCloseLayer,
  onRequestConfirm,
  onConfirmClearChat,
  onSendTelegramMessage,
  onClearTelegramMessages,
  onMarkTelegramRead,
  onCopy,
  onDownloadDraft,
  onDeleteDraft,
  onSaveToDrive,
  onSelectGeneralQuestion,
}: MinaDrawerLayersProps) {
  const [tgInput, setTgInput] = useState('');
  const [tgSending, setTgSending] = useState(false);
  const [tgClearing, setTgClearing] = useState(false);
  const [tgLocalError, setTgLocalError] = useState('');
  const tgBodyRef = useRef<HTMLDivElement | null>(null);

  const mergedFeedMessages = useMemo(() => {
    const base: Array<TelegramMirrorMessage & { localStandard?: boolean }> = telegramConnected
      ? telegramMessages.map((msg) => ({ ...msg }))
      : [];
    const extras: Array<TelegramMirrorMessage & { localStandard?: boolean }> = [];
    for (const item of reminderDueNotifications) {
      const normalizedText = String(item.text || '').trim();
      if (!normalizedText) continue;
      const alreadyMirrored = base.some(
        (msg) =>
          String(msg.text || '').trim() === normalizedText &&
          typeof msg.createdAt === 'number' &&
          Math.abs(msg.createdAt - item.createdAt) < 2 * 60 * 1000
      );
      if (alreadyMirrored) continue;
      extras.push({
        id: item.id,
        direction: 'outgoing',
        text: normalizedText,
        createdAt: item.createdAt,
        kind: 'notification',
        readAt: item.createdAt,
        localStandard: true,
      });
    }
    return [...base, ...extras].sort((a, b) => Number(a.createdAt || 0) - Number(b.createdAt || 0));
  }, [telegramConnected, telegramMessages, reminderDueNotifications]);

  useEffect(() => {
    if (layer === 'tg' && tgBodyRef.current) {
      tgBodyRef.current.scrollTop = tgBodyRef.current.scrollHeight;
    }
  }, [layer, mergedFeedMessages.length]);

  useEffect(() => {
    if (layer === 'tg' && telegramConnected && telegramUnreadCount > 0 && onMarkTelegramRead) {
      void onMarkTelegramRead();
    }
  }, [layer, telegramConnected, telegramUnreadCount, onMarkTelegramRead]);

  const sendTelegram = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed || tgSending || !onSendTelegramMessage) return;
    setTgSending(true);
    setTgLocalError('');
    try {
      await onSendTelegramMessage(trimmed);
      setTgInput('');
    } catch (err) {
      setTgLocalError(err instanceof Error ? err.message : 'ส่งข้อความไป Telegram ไม่สำเร็จ');
    } finally {
      setTgSending(false);
    }
  };

  const handleConfirmAction = async () => {
    if (confirm === 'chat') {
      onConfirmClearChat();
      onRequestConfirm(null);
      return;
    }
    if (confirm === 'tg' && onClearTelegramMessages) {
      setTgClearing(true);
      setTgLocalError('');
      try {
        await onClearTelegramMessages();
      } catch (err) {
        setTgLocalError(err instanceof Error ? err.message : 'ล้างสำเนา Telegram ไม่สำเร็จ');
      } finally {
        setTgClearing(false);
        onRequestConfirm(null);
      }
    }
  };

  const combinedTgError = tgLocalError || telegramError;

  return (
    <>
      {layer && (
        <>
          <div className="czd__scrim" onClick={onCloseLayer} />
          <div
            className="czd__layer"
            role="dialog"
            aria-label={
              layer === 'tg'
                ? 'Telegram'
                : layer === 'drafts'
                  ? 'ดราฟต์ที่บันทึกไว้'
                  : layer === 'smarthome'
                    ? 'Smart Home Bridge'
                    : layer === 'voice'
                      ? 'เลือกเสียงพูด (TTS)'
                      : 'คำถามทั่วไป'
            }
          >
            <div className="czd__lhead">
              {layer === 'tg' && <Send className="h-4 w-4 text-[#4A6A8A]" />}
              {layer === 'drafts' && <FileText className="h-4 w-4 text-[#2F6F6A]" />}
              {layer === 'general' && <BookOpen className="h-4 w-4 text-[#2F6F6A]" />}
              {layer === 'smarthome' && <Home className="h-4 w-4 text-[#2F6F6A]" />}
              {layer === 'voice' && <Volume2 className="h-4 w-4 text-[#2F6F6A]" />}
              <span>
                {layer === 'tg'
                  ? 'Telegram 2 ทาง'
                  : layer === 'drafts'
                    ? `ดราฟต์ที่บันทึกไว้ (${drafts.length})`
                    : layer === 'smarthome'
                      ? 'Smart Home Bridge · โหมดจำลอง'
                      : layer === 'voice'
                        ? 'เลือกเสียงพูด (TTS)'
                        : 'คำถามทั่วไป · ไม่ใช้ AI quota'}
              </span>
              <span className="sp" />
              {layer === 'tg' && (
                <>
                  {telegramConnected && telegramUnreadCount > 0 && onMarkTelegramRead && (
                    <button
                      type="button"
                      className="czd__btn"
                      onClick={() => void onMarkTelegramRead()}
                    >
                      อ่านแล้วทั้งหมด
                    </button>
                  )}
                  {mergedFeedMessages.length > 0 && onClearTelegramMessages && (
                    <button
                      type="button"
                      className="czd__btn"
                      disabled={tgClearing}
                      onClick={() => onRequestConfirm('tg')}
                    >
                      ล้าง
                    </button>
                  )}
                </>
              )}
              <button
                type="button"
                className="czd__ib"
                onClick={onCloseLayer}
                aria-label="ปิด"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="czd__lbody cozy-scroll" ref={layer === 'tg' ? tgBodyRef : undefined}>
              {layer === 'tg' && !telegramConnected && mergedFeedMessages.length === 0 && (
                <div className="czd__empty">
                  <div>ยังไม่ได้เชื่อมต่อ Telegram</div>
                  <div>
                    เชื่อม Telegram ในหน้า Settings เพื่อรับ–ส่งข้อความ 2 ทาง และใช้พยากรณ์อากาศ (/weather) กับข่าวสาร (/news) ใน Telegram
                  </div>
                </div>
              )}

              {layer === 'tg' && telegramConnected && mergedFeedMessages.length === 0 && (
                <div className="czd__empty">
                  <div>ยังไม่มีข้อความในสำเนา Telegram</div>
                  <div>พยากรณ์อากาศ (/weather) และข่าวสาร (/news) ใช้งานผ่าน Telegram</div>
                  {onSendTelegramMessage && (
                    <div className="czd__chips">
                      <button
                        type="button"
                        className="czd__chip"
                        disabled={tgSending}
                        onClick={() => void sendTelegram('/cmd')}
                      >
                        ส่ง /cmd ดูเมนูคำสั่ง
                      </button>
                    </div>
                  )}
                </div>
              )}

              {layer === 'tg' &&
                mergedFeedMessages.map((msg) => {
                  const isNotif =
                    msg.kind === 'notification' ||
                    (msg.direction !== 'incoming' &&
                      /^(?:🔔|reminder\/|activity\/|⚡\s*ข่าวด่วน:|⚠️\s*แจ้งเตือน|🚨\s*แจ้งเตือน)/u.test(
                        String(msg.text || '').trim()
                      ));
                  const isMine = msg.direction === 'incoming' && !isNotif;
                  const isUnread = !isMine && !msg.readAt;
                  const timeStr = formatTelegramTime(msg.createdAt);
                  const isActivityNotif = /^activity\//i.test(String(msg.text || '').trim());
                  const sourceLabel = isMine
                    ? 'คุณ'
                    : msg.localStandard
                      ? isActivityNotif
                        ? 'แจ้งเตือน · Activity'
                        : 'แจ้งเตือน · Reminder'
                      : isNotif
                        ? 'Telegram · แจ้งเตือน'
                        : 'Telegram';
                  return (
                    <div
                      key={`tg-${msg.id}`}
                      className={`czd__tg${isMine ? ' czd__tg--mine' : ''}${isNotif ? ' czd__tg--notif' : ''}${isUnread ? ' czd__tg--new' : ''}`}
                    >
                      <small>
                        {sourceLabel}
                        {timeStr ? ` · ${timeStr}` : ''}
                      </small>
                      {msg.text}
                    </div>
                  );
                })}

              {layer === 'tg' && combinedTgError && (
                <div className="czd__bubble czd__bubble--err" role="alert">
                  {combinedTgError}
                </div>
              )}

              {layer === 'drafts' && drafts.length === 0 && (
                <div className="czd__empty">
                  <div>ยังไม่มีดราฟต์ที่บันทึกไว้</div>
                  <div>กดปุ่มเก็บเป็นดราฟต์ใต้คำตอบของMR. Zettascale refacterเพื่อเก็บไว้ใช้งานต่อ</div>
                </div>
              )}

              {layer === 'drafts' &&
                drafts.map((draft) => {
                  const dateStr = new Date(draft.createdAt).toLocaleString('th-TH', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  return (
                    <article key={draft.id} className="czd__draft">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="truncate text-xs font-semibold text-[#3A2F29]">
                            {draft.title}
                          </h3>
                          <p className="text-[11px] tabular-nums text-[#85766B]">{dateStr}</p>
                        </div>
                        <button
                          type="button"
                          className="czd__ib"
                          onClick={() => onDeleteDraft(draft.id)}
                          aria-label="ลบดราฟต์"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="max-h-36 overflow-y-auto border-t border-[#EFE7DC] pt-2 text-xs leading-relaxed text-[#3A2F29]">
                        <StructuredResponse content={draft.content} />
                      </div>
                      <div className="czd__cbtns">
                        <button
                          type="button"
                          className="czd__btn"
                          onClick={() => onCopy(draft.id, draft.content)}
                        >
                          {copiedId === draft.id ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-[#2E7D4F]" />
                              <span>คัดลอกแล้ว</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              <span>คัดลอก</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          className="czd__btn"
                          onClick={() => onDownloadDraft(draft)}
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>.md</span>
                        </button>
                        {onSaveToDrive && (
                          <button
                            type="button"
                            className="czd__btn"
                            onClick={() =>
                              onSaveToDrive({
                                title: draft.title,
                                content: draft.content,
                                assistantName: 'MR. Zettascale refacter',
                              })
                            }
                          >
                            <HardDriveUpload className="h-3.5 w-3.5" />
                            <span>Drive</span>
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}

              {layer === 'general' && (
                <MinaShortcutsCard
                  compact
                  disabled={isStreaming}
                  onSelectQuestion={(question) => {
                    onCloseLayer();
                    onSelectGeneralQuestion(question);
                  }}
                />
              )}

              {layer === 'voice' && activityRoomVoice && (
                <div className="space-y-3 text-xs text-[#2E251F]">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DFD4C4] bg-[#FBF7F0] px-3 py-2.5">
                    <div>
                      <div className="font-semibold text-[#2B211A]">
                        เสียงพูดอัตโนมัติ ({activityRoomVoice.enabled ? 'เปิดอยู่' : 'ปิดอยู่'})
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#7A6A5B]">
                        เลือกเสียงสำหรับอ่านแจ้งเตือนและปุ่มฟังเสียงในแชท
                      </div>
                    </div>
                    <button
                      type="button"
                      className="czd__btn czd__btn--primary"
                      onClick={() => {
                        if (activityRoomVoice.isSpeaking) {
                          activityRoomVoice.onStop();
                        } else {
                          activityRoomVoice.onSpeak(
                            'activity/ทดสอบเสียง/สวัสดีครับ ผมพร้อมช่วยงานคุณใน Activity Mode แล้วครับ',
                            { id: 'voice-preview', source: 'voice-preview', force: true }
                          );
                        }
                      }}
                    >
                      {activityRoomVoice.isSpeaking ? 'หยุดทดสอบ' : 'ทดสอบเสียง'}
                    </button>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-[#6B5B4D]">
                      เสียงที่พร้อมใช้งาน
                    </div>
                    <div className="space-y-1.5">
                      {(activityRoomVoice.voiceOptions || [])
                        .filter((opt) => opt.available)
                        .map((opt) => {
                          const isSelected = activityRoomVoice.selectedVoiceId === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => activityRoomVoice.onSelectVoice?.(opt.id)}
                              className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                                isSelected
                                  ? 'border-[#2F6F6A] bg-[#EAF4F2] text-[#1D4C48]'
                                  : 'border-[#DFD4C4] bg-white/80 text-[#2E251F] hover:bg-[#F5EFE6]'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="font-semibold">{opt.label}</div>
                                <div className="mt-0.5 text-[10px] text-[#7A6A5B]">{opt.description}</div>
                              </div>
                              <span className="shrink-0 text-[10px] font-medium">
                                {isSelected ? '✓ ใช้งานอยู่' : opt.statusNote}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-[#8A7B6D]">
                      เสียงที่ยังไม่พร้อมใช้งาน (ปิดไว้ชั่วคราว)
                    </div>
                    <div className="space-y-1.5">
                      {(activityRoomVoice.voiceOptions || [])
                        .filter((opt) => !opt.available)
                        .map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            disabled
                            aria-disabled="true"
                            className="flex w-full cursor-not-allowed items-center justify-between gap-2 rounded-xl border border-dashed border-[#DFD4C4] bg-[#F5EFE6]/60 px-3 py-2 text-left text-[#8A7B6D] opacity-55"
                          >
                            <div className="min-w-0">
                              <div className="font-medium">{opt.label}</div>
                              <div className="mt-0.5 text-[10px]">{opt.description}</div>
                            </div>
                            <span className="shrink-0 rounded-full bg-[#E8DFD1] px-2 py-0.5 text-[10px]">
                              {opt.statusNote}
                            </span>
                          </button>
                        ))}
                    </div>
                  </div>
                </div>
              )}

              {layer === 'smarthome' && activityRoomSmartHome && (
                <div className="space-y-3 text-xs text-[#2E251F]">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DFD4C4] bg-[#FBF7F0] px-3 py-2.5">
                    <div>
                      <div className="font-semibold text-[#2B211A]">
                        Smart Home ในห้องทำงาน ({activityRoomSmartHome.enabled ? 'เปิดอยู่' : 'ปิดอยู่'})
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#7A6A5B]">
                        โหมด {activityRoomSmartHome.adapter === 'webhook' ? 'Webhook' : 'Virtual Simulator'} · AI ยังไม่สั่งเองอัตโนมัติ
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`czd__btn${activityRoomSmartHome.enabled ? ' czd__btn--primary' : ''}`}
                      onClick={activityRoomSmartHome.onToggle}
                    >
                      {activityRoomSmartHome.enabled ? 'ปิด' : 'เปิดใช้งาน'}
                    </button>
                  </div>

                  <div className="rounded-xl border border-[#DFD4C4] bg-white/80 px-3 py-2.5">
                    <div className="mb-1.5 text-[11px] font-semibold text-[#6B5B4D]">สถานะห้องจำลองตอนนี้</div>
                    <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                      <div className="rounded-lg bg-[#F5EFE6] px-2 py-1.5">
                        <div className="text-[10px] text-[#857566]">ไฟโต๊ะ</div>
                        <div className="font-medium text-[#2B211A]">{activityRoomSmartHome.devices.deskLamp}</div>
                      </div>
                      <div className="rounded-lg bg-[#F5EFE6] px-2 py-1.5">
                        <div className="text-[10px] text-[#857566]">แสงรอบห้อง</div>
                        <div className="font-medium text-[#2B211A]">{activityRoomSmartHome.devices.ambientLight}</div>
                      </div>
                      <div className="rounded-lg bg-[#F5EFE6] px-2 py-1.5">
                        <div className="text-[10px] text-[#857566]">ห้ามรบกวน</div>
                        <div className="font-medium text-[#2B211A]">
                          {activityRoomSmartHome.devices.doNotDisturb ? 'เปิด' : 'ปิด'}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 text-[11px] font-semibold text-[#6B5B4D]">
                      Safe Scenes (กดทดสอบด้วยมือ)
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      {activityRoomSmartHome.scenes.map((scene) => {
                        const isActive = activityRoomSmartHome.activeSceneId === scene.id;
                        return (
                          <button
                            key={scene.id}
                            type="button"
                            disabled={!activityRoomSmartHome.enabled}
                            onClick={() => void activityRoomSmartHome.onTriggerScene(scene.id, { source: 'manual', actor: 'user' })}
                            className={`rounded-xl border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                              isActive
                                ? 'border-[#2F6F6A] bg-[#EAF4F2] text-[#1D4C48]'
                                : 'border-[#DFD4C4] bg-white/80 text-[#2E251F] hover:bg-[#F5EFE6]'
                            }`}
                          >
                            <div className="font-semibold">{scene.label}</div>
                            <div className="mt-0.5 text-[10px] text-[#7A6A5B]">{scene.description}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#6B5B4D]">
                        Audit Log ({activityRoomSmartHome.auditLog.length})
                      </span>
                      {activityRoomSmartHome.auditLog.length > 0 && (
                        <button
                          type="button"
                          className="czd__btn"
                          onClick={activityRoomSmartHome.onClearLog}
                        >
                          ล้าง Log
                        </button>
                      )}
                    </div>
                    {activityRoomSmartHome.auditLog.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-[#DFD4C4] px-3 py-2 text-center text-[11px] text-[#857566]">
                        ยังไม่มีประวัติการสั่งงาน — เปิดใช้งานแล้วลองกดทดสอบ Safe Scene ได้เลย
                      </div>
                    ) : (
                      <div className="space-y-1">
                        {activityRoomSmartHome.auditLog.slice(0, 8).map((entry) => (
                          <div
                            key={entry.id}
                            className="flex items-center justify-between gap-2 rounded-lg border border-[#E8DFD1] bg-white/75 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-medium text-[#2B211A]">{entry.sceneLabel}</span>
                              <span className="ml-1.5 text-[10px] text-[#7A6A5B]">
                                · {entry.actor === 'user' ? 'คุณ' : 'ระบบห้อง'} ({entry.source})
                              </span>
                            </div>
                            <span className="shrink-0 text-[10px] text-[#857566]">
                              {formatTelegramTime(entry.timestamp)}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {layer === 'tg' && telegramConnected && (
              <form
                className="czd__lfoot"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendTelegram(tgInput);
                }}
              >
                <input
                  className="czd__in"
                  maxLength={1200}
                  placeholder="ตอบกลับหรือส่งข้อความไป Telegram..."
                  value={tgInput}
                  disabled={tgSending || !onSendTelegramMessage}
                  onChange={(e) => setTgInput(e.target.value)}
                />
                <button
                  type="submit"
                  className="czd__send"
                  disabled={!tgInput.trim() || tgSending || !onSendTelegramMessage}
                  aria-label="ส่งข้อความไป Telegram"
                >
                  {tgSending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </button>
              </form>
            )}
          </div>
        </>
      )}

      {confirm && (
        <div className="czd__confirm">
          <div className="czd__dlg" role="alertdialog">
            <div>
              {confirm === 'chat'
                ? 'ล้างประวัติแชทกับMR. Zettascale refacterทั้งหมด?'
                : 'ล้างสำเนาข้อความ Telegram ในลิ้นชัก? (ไม่ลบประวัติในแอป Telegram)'}
            </div>
            <div className="czd__cbtns" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="czd__btn"
                autoFocus
                onClick={() => onRequestConfirm(null)}
              >
                ยกเลิก
              </button>
              <button
                type="button"
                className="czd__btn czd__btn--danger"
                disabled={tgClearing}
                onClick={() => void handleConfirmAction()}
              >
                ล้าง
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
