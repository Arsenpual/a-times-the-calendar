import { useMemo, useState } from 'react';
import {
  Bell,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  ExternalLink,
  Plus,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ROOM_NOTEBOOK_IDS, ROOM_NOTEBOOK_META } from '../game/houseLayout';
import { soundEngine } from '../lib/sound';
import type {
  CozyReminderBridge,
  CozyReminderItem,
  RoomNotebookRoomId,
  RoomNotebookStatusSummary,
} from '../types/game';

interface RoomNotebookModalProps {
  roomId: RoomNotebookRoomId | null;
  roomNotebookStatuses: Record<RoomNotebookRoomId, RoomNotebookStatusSummary>;
  cozyReminderBridge: CozyReminderBridge | null;
  nowMs: number;
  onAcknowledgeIntervalAlert: (alertKey: string) => void;
  onSelectRoom: (roomId: RoomNotebookRoomId) => void;
  onSwitchToReminderMode?: () => void;
  onClose: () => void;
}

const REMINDER_TYPE_LABELS: Record<string, string> = {
  weekly: 'เตือนประจำสัปดาห์',
};

function formatClockSeconds(totalSeconds: number): string {
  const hh = Math.floor(totalSeconds / 3600);
  const mm = Math.floor((totalSeconds % 3600) / 60);
  const ss = totalSeconds % 60;
  if (hh > 0) {
    return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
  return `${mm}:${String(ss).padStart(2, '0')}`;
}

function formatReminderFallback(reminder: CozyReminderItem, nowMs: number): string {
  if (
    reminder.snoozedUntil === reminder.nextDueAt &&
    typeof reminder.snoozedUntil === 'number' &&
    Number.isFinite(reminder.snoozedUntil)
  ) {
    const remainingMs = reminder.snoozedUntil - nowMs;
    if (remainingMs > 0) {
      return `เลื่อนเตือน · เหลือ ${formatClockSeconds(Math.ceil(remainingMs / 1000))}`;
    }
  }
  return `วนสัปดาห์ · เวลา ${reminder.time ?? ''}`;
}

export function RoomNotebookModal({
  roomId,
  roomNotebookStatuses,
  cozyReminderBridge,
  nowMs,
  onSelectRoom,
  onSwitchToReminderMode,
  onClose,
}: RoomNotebookModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [isDueDrawerOpen, setIsDueDrawerOpen] = useState(true);
  const [isAssignedDrawerOpen, setIsAssignedDrawerOpen] = useState(true);

  const allReminders = useMemo(
    () => (cozyReminderBridge?.reminders ?? []).filter((r) => r.type === 'weekly'),
    [cozyReminderBridge?.reminders]
  );

  const otherReminders = useMemo(() => {
    if (!roomId) return [];
    const q = searchTerm.trim().toLowerCase();
    return allReminders
      .filter((r) => r.cozyRoom !== roomId && !r.completedAt)
      .filter((r) => {
        if (!q) return true;
        return r.title.toLowerCase().includes(q);
      })
      .sort((a, b) => {
        // Put unassigned reminders first, then enabled reminders
        const aUnassigned = a.cozyRoom ? 1 : 0;
        const bUnassigned = b.cozyRoom ? 1 : 0;
        if (aUnassigned !== bUnassigned) return aUnassigned - bUnassigned;
        if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
        return a.title.localeCompare(b.title, 'th');
      });
  }, [allReminders, roomId, searchTerm]);

  if (!roomId) return null;

  const meta = ROOM_NOTEBOOK_META[roomId];
  const status = roomNotebookStatuses[roomId];
  const dueIds = new Set(status.dueItems.map((entry) => entry.reminder.id));
  const formatReminderDescription = (reminder: CozyReminderItem) =>
    cozyReminderBridge?.describeReminder?.(reminder, nowMs) ??
    formatReminderFallback(reminder, nowMs);

  const handleAssign = (reminder: CozyReminderItem, targetRoom: RoomNotebookRoomId | null) => {
    if (!cozyReminderBridge) return;
    soundEngine.playInteract();
    cozyReminderBridge.assignRoom(reminder.id, targetRoom);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          soundEngine.playInteract();
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`สมุดบันทึกแจ้งเตือน ${meta.label}`}
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#463932] bg-[#1E1916] text-[#F5EFE6] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#342B26] bg-[#251F1B] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#524338] bg-[#2E251F] text-[#E6B17E]">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-[#FAF6F0]">
                  สมุดบันทึก · {meta.label}
                </h2>
                {status.dueCount > 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#78531B] bg-[#2B2214] px-2 py-0.5 text-[11px] font-semibold text-[#FDE68A]">
                    <Bell className="h-3 w-3 text-[#FBBF24]" />
                    ถึงเวลา {status.dueCount} รายการ
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#3E332C] bg-[#191512] px-2 py-0.5 text-[11px] font-medium text-[#C6B9AC]">
                    {status.activeCount} รายการที่เปิดใช้งาน
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#A89C90]">
                วางอยู่บน{meta.furnitureHint} · เชื่อมต่อกับ Reminder Mode แบบเรียลไทม์
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playInteract();
              onClose();
            }}
            aria-label="ปิดสมุดบันทึก"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#3E332C] bg-[#2B2420] text-[#B8ABA0] transition-colors hover:border-[#5D4C42] hover:text-[#FAF6F0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Room Switcher Bar */}
        <div className="cozy-sleep-scroll flex items-center gap-1.5 overflow-x-auto border-b border-[#342B26] bg-[#191512] px-4 py-2.5">
          {ROOM_NOTEBOOK_IDS.map((rid) => {
            const rMeta = ROOM_NOTEBOOK_META[rid];
            const rStatus = roomNotebookStatuses[rid];
            const isCurrent = rid === roomId;
            return (
              <button
                key={rid}
                type="button"
                onClick={() => {
                  soundEngine.playInteract();
                  onSelectRoom(rid);
                }}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  isCurrent
                    ? 'border-[#6A5546] bg-[#332922] text-[#FAF6F0]'
                    : 'border-transparent text-[#B5A89C] hover:bg-[#251F1B] hover:text-[#FAF6F0]'
                }`}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/25"
                  style={{ backgroundColor: rMeta.accentColor }}
                />
                <span>{rMeta.label}</span>
                {rStatus.dueCount > 0 ? (
                  <span className="rounded bg-[#D97736] px-1.5 py-0.2 text-[10px] font-bold text-[#FAF6F0]">
                    {rStatus.dueCount}
                  </span>
                ) : rStatus.activeCount > 0 ? (
                  <span
                    className={`text-[10px] tabular-nums ${
                      isCurrent ? 'text-[#D6CBC0]' : 'text-[#8E8277]'
                    }`}
                  >
                    ({rStatus.activeCount})
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Body Content */}
        <div className="cozy-sleep-scroll min-h-0 flex-1 space-y-5 overflow-y-auto bg-[#1E1916] px-5 py-4 text-[#F5EFE6]">
          {!cozyReminderBridge ? (
            <div className="rounded-xl border border-[#342B26] bg-[#241E1A] p-5 text-center text-sm text-[#A89C90]">
              กำลังซิงก์ข้อมูลจาก Reminder Mode...
            </div>
          ) : (
            <>
              {/* Section 1: Currently Due Alerts in this Room (Collapsible Drawer) */}
              {status.dueItems.length > 0 && (
                <section className="overflow-hidden rounded-xl border border-[#78531B]/80 bg-[#231B12]">
                  <button
                    type="button"
                    aria-expanded={isDueDrawerOpen}
                    onClick={() => {
                      soundEngine.playInteract();
                      setIsDueDrawerOpen((open) => !open);
                    }}
                    className="flex w-full cursor-pointer items-center justify-between gap-2 bg-[#2B2214] px-3.5 py-2.5 text-left transition-colors hover:bg-[#342918]"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-[#FBBF24]">
                      <Bell className="h-3.5 w-3.5 shrink-0" />
                      <span>แจ้งเตือนถึงเวลาใน{meta.label} ({status.dueItems.length})</span>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#FDE68A]/85">
                      <span>{isDueDrawerOpen ? 'ปิดลิ้นชัก' : 'เปิดลิ้นชัก'}</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform duration-150 ${
                          isDueDrawerOpen ? 'rotate-0' : '-rotate-90'
                        }`}
                      />
                    </span>
                  </button>
                  {isDueDrawerOpen && (
                    <div className="space-y-2 border-t border-[#78531B]/50 p-3">
                      {status.dueItems.map((entry) => {
                        const r = entry.reminder;
                        return (
                          <div
                            key={entry.alertKey}
                            className="rounded-xl border border-[#78531B] bg-[#2B2214] p-3.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="h-2 w-2 animate-pulse rounded-full bg-[#FBBF24]" />
                                  <h3 className="text-sm font-semibold text-[#FAF6F0]">{r.title}</h3>
                                </div>
                                <p className="mt-0.5 text-xs text-[#FDE68A]/85">
                                  {formatReminderDescription(r)}
                                </p>
                              </div>
                              <span className="rounded border border-[#92651E] bg-[#3B2E18] px-2 py-0.5 text-[10px] font-semibold text-[#FEF3C7]">
                                {REMINDER_TYPE_LABELS.weekly}
                              </span>
                            </div>

                            <div className="mt-3 flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  soundEngine.playInteract();
                                  cozyReminderBridge.scheduleNext(r.id);
                                }}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#D97736] px-3 py-1.5 text-xs font-semibold text-[#FAF6F0] transition-colors hover:bg-[#C6682A]"
                              >
                                <Check className="h-3.5 w-3.5" />
                                รับทราบ (รอบถัดไป)
                              </button>
                              {[5, 10, 15].map((mins) => (
                                <button
                                  key={mins}
                                  type="button"
                                  onClick={() => {
                                    soundEngine.playInteract();
                                    cozyReminderBridge.scheduleNext(r.id, mins);
                                  }}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#54463C] bg-[#241E1A] px-2.5 py-1.5 text-xs font-medium text-[#E5DDD3] transition-colors hover:border-[#78531B] hover:bg-[#352A22] hover:text-[#FAF6F0]"
                                >
                                  <Clock className="h-3 w-3" />+{mins} น.
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* Section 2: Reminders Assigned to this Room (Collapsible Drawer) */}
              <section className="overflow-hidden rounded-xl border border-[#3B312B] bg-[#211C18]">
                <button
                  type="button"
                  aria-expanded={isAssignedDrawerOpen}
                  onClick={() => {
                    soundEngine.playInteract();
                    setIsAssignedDrawerOpen((open) => !open);
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-2 bg-[#251F1B] px-3.5 py-2.5 text-left transition-colors hover:bg-[#2E2621]"
                >
                  <h3 className="text-xs font-semibold tracking-wide text-[#FAF6F0]">
                    Reminder ที่ผูกกับ{meta.label} ({status.assignedItems.length})
                  </h3>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#A89C90]">
                    <span>{isAssignedDrawerOpen ? 'ปิดลิ้นชัก' : 'เปิดลิ้นชัก'}</span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform duration-150 ${
                        isAssignedDrawerOpen ? 'rotate-0' : '-rotate-90'
                      }`}
                    />
                  </span>
                </button>

                {isAssignedDrawerOpen && (
                  <div className="border-t border-[#342B26] p-3">
                    {status.assignedItems.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#4A3E36] bg-[#241E1A] px-4 py-5 text-center text-xs text-[#A89C90]">
                        ยังไม่มี Reminder ที่ผูกกับ{meta.label} — เลือกจากรายการด้านล่างได้เลย
                        หรือเลือกห้องได้ทันทีตอนสร้าง/แก้ไขใน Reminder Mode
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {status.assignedItems.map((r) => {
                          const isDue = dueIds.has(r.id);
                          const isCompleted = Boolean(r.completedAt);
                          return (
                            <div
                              key={r.id}
                              className={`rounded-xl border p-3 transition-colors ${
                                isDue
                                  ? 'border-[#78531B] bg-[#2B2214]'
                                  : 'border-[#3B312B] bg-[#241E1A]'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span
                                      className={`text-sm font-semibold ${
                                        isCompleted
                                          ? 'text-[#8E8277] line-through'
                                          : r.enabled
                                            ? 'text-[#FAF6F0]'
                                            : 'text-[#A89C90]'
                                      }`}
                                    >
                                      {r.title}
                                    </span>
                                    <span className="rounded border border-[#453A33] bg-[#1A1512] px-1.5 py-0.5 text-[10px] font-medium text-[#C6B9AC]">
                                      {REMINDER_TYPE_LABELS[r.type] || r.type}
                                    </span>
                                    {isCompleted ? (
                                      <span className="rounded border border-[#2C4438] bg-[#1A2922] px-1.5 py-0.5 text-[10px] font-medium text-[#6EE7B7]">
                                        ทำเสร็จแล้ว
                                      </span>
                                    ) : !r.enabled ? (
                                      <span className="rounded border border-[#3E352F] bg-[#1A1512] px-1.5 py-0.5 text-[10px] font-medium text-[#9C9084]">
                                        พักไว้
                                      </span>
                                    ) : null}
                                  </div>
                                  <p className="mt-1 text-xs text-[#A89C90]">
                                    {formatReminderDescription(r)}
                                  </p>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {!isCompleted && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        soundEngine.playInteract();
                                        cozyReminderBridge.toggleReminder(r.id);
                                      }}
                                      className={`cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-medium transition-colors ${
                                        r.enabled
                                          ? 'border-[#453A33] bg-[#2D2621] text-[#D6CBC0] hover:border-[#66564B] hover:text-[#FAF6F0]'
                                          : 'border-[#2C4438] bg-[#1A2922] text-[#6EE7B7] hover:border-[#3D6B55] hover:text-[#A7F3D0]'
                                      }`}
                                    >
                                      {r.enabled ? 'พักไว้' : 'เปิดใช้'}
                                    </button>
                                  )}
                                  <select
                                    aria-label={`เปลี่ยนห้องสำหรับ ${r.title}`}
                                    value={r.cozyRoom ?? ''}
                                    onChange={(e) =>
                                      handleAssign(
                                        r,
                                        (e.target.value || null) as RoomNotebookRoomId | null
                                      )
                                    }
                                    className="cursor-pointer rounded-lg border border-[#423730] bg-[#1A1512] px-2 py-1 text-[11px] font-medium text-[#FAF6F0] focus:border-[#D97736] focus:outline-none"
                                  >
                                    <option value="">เอาออกจากสมุด</option>
                                    {ROOM_NOTEBOOK_IDS.map((rid) => (
                                      <option key={rid} value={rid}>
                                        {ROOM_NOTEBOOK_META[rid].label}
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </section>

              {/* Section 3: Assign Reminders from Reminder Mode into this Room */}
              <section className="space-y-2.5 border-t border-[#342B26] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-[#D97736]" />
                    <h3 className="text-xs font-semibold tracking-wide text-[#FAF6F0]">
                      เลือก Reminder จาก Reminder Mode มาแจ้งเตือนที่{meta.label}
                    </h3>
                  </div>
                  {allReminders.length > 5 && (
                    <div className="relative">
                      <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8277]" />
                      <input
                        type="text"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="ค้นหา Reminder..."
                        className="w-44 rounded-lg border border-[#423730] bg-[#1A1512] py-1 pr-2.5 pl-8 text-xs text-[#FAF6F0] placeholder:text-[#7D7268] focus:border-[#D97736] focus:outline-none"
                      />
                    </div>
                  )}
                </div>

                {otherReminders.length === 0 ? (
                  <p className="rounded-xl border border-[#342B26] bg-[#231D1A] px-4 py-3 text-xs text-[#A89C90]">
                    {searchTerm.trim()
                      ? 'ไม่พบ Reminder ที่ตรงกับคำค้นหา'
                      : allReminders.length === 0
                        ? 'ยังไม่มีรายการใน Reminder Mode'
                        : 'Reminder ที่ยังเปิดอยู่ทั้งหมดถูกผูกกับห้องนี้แล้ว'}
                  </p>
                ) : (
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {otherReminders.map((r) => {
                      const prevRoom = r.cozyRoom ? ROOM_NOTEBOOK_META[r.cozyRoom] : null;
                      return (
                        <div
                          key={r.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-[#382F29] bg-[#241E1A] px-3 py-2 transition-colors hover:border-[#4D4139]"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-[#FAF6F0]">{r.title}</p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#9C9084]">
                              <span className="truncate">{formatReminderDescription(r)}</span>
                              {prevRoom && (
                                <span
                                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.2 text-[10px] font-medium text-[#FAF6F0]"
                                  style={{ backgroundColor: prevRoom.accentColor }}
                                >
                                  อยู่{prevRoom.label}
                                </span>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleAssign(r, roomId)}
                            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-[#54463C] bg-[#2D2621] px-2.5 py-1 text-[11px] font-semibold text-[#FAF6F0] transition-colors hover:border-[#D97736] hover:bg-[#D97736] hover:text-[#FAF6F0]"
                          >
                            <Plus className="h-3 w-3" />
                            <span>{prevRoom ? 'ย้ายมาห้องนี้' : 'ผูกห้องนี้'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#342B26] bg-[#251F1B] px-5 py-3">
          <span className="text-[11px] text-[#9C9084]">
            การเลือกห้องจะบันทึกซิงก์กับ Reminder Mode อัตโนมัติ
          </span>
          <div className="flex items-center gap-2">
            {onSwitchToReminderMode && (
              <button
                type="button"
                onClick={() => {
                  soundEngine.playInteract();
                  onClose();
                  onSwitchToReminderMode();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#453A33] bg-[#2D2621] px-3 py-1.5 text-xs font-medium text-[#D6CBC0] transition-colors hover:border-[#66564B] hover:text-[#FAF6F0]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>เปิด Reminder Mode</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundEngine.playInteract();
                onClose();
              }}
              className="cursor-pointer rounded-lg bg-[#D97736] px-3.5 py-1.5 text-xs font-semibold text-[#FAF6F0] transition-colors hover:bg-[#C6682A]"
            >
              ปิดสมุด
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
