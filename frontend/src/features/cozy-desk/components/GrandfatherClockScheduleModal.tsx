import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  RefreshCw,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ClockDayActivityItem,
  ClockNextActivityCountdown,
} from '../hooks/useGrandfatherClockActivities';

interface GrandfatherClockScheduleModalProps {
  isOpen: boolean;
  nowMs: number;
  todayActivities: ClockDayActivityItem[];
  upcomingWeekActivities: ClockDayActivityItem[];
  ongoingActivity: ClockDayActivityItem | null;
  lastStartedTodayActivity: ClockDayActivityItem | null;
  nextActivityCountdown: ClockNextActivityCountdown | null;
  isSyncingToday?: boolean;
  canSyncToday?: boolean;
  onRefreshToday?: () => void;
  onPreviewActivityChime: (activity: ClockDayActivityItem) => void;
  onSwitchToActivityMode?: () => void;
  onClose: () => void;
}

const THAI_WEEKDAYS = [
  'วันอาทิตย์',
  'วันจันทร์',
  'วันอังคาร',
  'วันพุธ',
  'วันพฤหัสบดี',
  'วันศุกร์',
  'วันเสาร์',
];

const THAI_FULL_MONTHS = [
  'มกราคม',
  'กุมภาพันธ์',
  'มีนาคม',
  'เมษายน',
  'พฤษภาคม',
  'มิถุนายน',
  'กรกฎาคม',
  'สิงหาคม',
  'กันยายน',
  'ตุลาคม',
  'พฤศจิกายน',
  'ธันวาคม',
];

function formatFullThaiDate(ms: number): string {
  const d = new Date(ms);
  const weekday = THAI_WEEKDAYS[d.getDay()] ?? '';
  const day = d.getDate();
  const month = THAI_FULL_MONTHS[d.getMonth()] ?? '';
  const buddhistYear = d.getFullYear() + 543;
  return `${weekday}ที่ ${day} ${month} ${buddhistYear}`;
}

function formatFullDigitalClock(ms: number): string {
  const d = new Date(ms);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss} น.`;
}

export function GrandfatherClockScheduleModal({
  isOpen,
  nowMs,
  todayActivities,
  upcomingWeekActivities,
  ongoingActivity,
  lastStartedTodayActivity,
  nextActivityCountdown,
  isSyncingToday = false,
  canSyncToday = false,
  onRefreshToday,
  onPreviewActivityChime,
  onSwitchToActivityMode,
  onClose,
}: GrandfatherClockScheduleModalProps) {
  if (!isOpen) return null;

  const fullDateLabel = formatFullThaiDate(nowMs);
  const liveClockLabel = formatFullDigitalClock(nowMs);

  const completedCount = todayActivities.filter((a) => a.status === 'completed').length;
  const remainingCount = todayActivities.filter(
    (a) => a.status === 'next' || a.status === 'upcoming'
  ).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="ตารางกิจกรรมทั้งวันจาก Activity Mode · นาฬิกาลูกตุ้มโบราณ"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#463932] bg-[#1E1916] text-[#F5EFE6] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#342B26] bg-[#251F1B] px-5 py-4">
          <div className="flex min-w-0 items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#524338] bg-[#2E251F]">
              <svg viewBox="0 0 28 34" className="h-7 w-6" aria-hidden="true">
                <circle cx="14" cy="10" r="7" fill="#FAF6F0" stroke="#D97736" strokeWidth="1.8" />
                <line x1="14" y1="10" x2="14" y2="6.2" stroke="#251F1B" strokeWidth="1.5" strokeLinecap="round" />
                <line x1="14" y1="10" x2="17.2" y2="10.8" stroke="#251F1B" strokeWidth="1.2" strokeLinecap="round" />
                <circle cx="14" cy="10" r="1.1" fill="#B45309" />
                <g className="cozy-clock-pendulum">
                  <line x1="14" y1="17" x2="14" y2="28" stroke="#E6B17E" strokeWidth="1.6" />
                  <circle cx="14" cy="29" r="3" fill="#FBBF24" stroke="#B45309" strokeWidth="1" />
                </g>
              </svg>
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-semibold tracking-tight text-[#FAF6F0]">
                  นาฬิกาลูกตุ้มโบราณ · กิจกรรมทั้งวัน
                </h2>
                <span className="rounded-md border border-[#453A33] bg-[#191512] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#E6B17E]">
                  {liveClockLabel}
                </span>
              </div>
              <p className="mt-0.5 truncate text-xs text-[#A89C90]">
                {fullDateLabel} · เชื่อมต่อตารางเวลาจาก Activity Mode
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างตารางกิจกรรมทั้งวัน"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#3E332C] bg-[#2B2420] text-[#B8ABA0] transition-colors hover:border-[#5D4C42] hover:text-[#FAF6F0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="cozy-sleep-scroll min-h-0 flex-1 space-y-5 overflow-y-auto bg-[#1E1916] px-5 py-4 text-[#F5EFE6]">
          {/* Hero Grid: Next Activity Countdown & Current/Latest Activity Status */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Next Activity Countdown Card */}
            <div className="rounded-xl border border-[#78531B] bg-[#2B2214] p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#FBBF24]">
                <span className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 shrink-0" />
                  <span>นับถอยหลังสู่กิจกรรมถัดไป</span>
                </span>
                {nextActivityCountdown && (
                  <span className="rounded border border-[#92651E] bg-[#3B2E18] px-1.5 py-0.5 font-mono text-[11px] text-[#FEF3C7]">
                    {!nextActivityCountdown.isToday
                      ? `${nextActivityCountdown.activity.dateLabel} `
                      : ''}
                    {nextActivityCountdown.activity.startTimeLabel}
                  </span>
                )}
              </div>

              {nextActivityCountdown ? (
                <div className="mt-2">
                  <div className="font-mono text-2xl font-bold tracking-tight tabular-nums text-[#FAF6F0]">
                    อีก {nextActivityCountdown.hmsLabel}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#FDE68A]/85">
                    ({nextActivityCountdown.thaiLabel})
                  </div>
                  <div className="mt-2 truncate rounded-lg border border-[#54463C] bg-[#1A1512] px-2.5 py-1.5 text-sm font-semibold text-[#FAF6F0]">
                    {nextActivityCountdown.activity.title}
                  </div>
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-[#453A33] bg-[#1A1512] px-3 py-3 text-xs text-[#A89C90]">
                  ไม่มีกิจกรรมถัดไปที่รอเริ่มในวันนี้แล้ว
                </div>
              )}
            </div>

            {/* Ongoing / Most Recently Started Activity Status Card */}
            <div className="rounded-xl border border-[#3B312B] bg-[#241E1A] p-3.5">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[#D6CBC0]">
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#D97736]" />
                  <span>
                    {ongoingActivity
                      ? 'กิจกรรมที่กำลังดำเนินอยู่'
                      : 'สถานะการแจ้งเตือนวันนี้'}
                  </span>
                </span>
                <span className="text-[11px] tabular-nums text-[#A89C90]">
                  รวม {todayActivities.length} กิจกรรม
                </span>
              </div>

              {ongoingActivity ? (
                <div className="mt-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-md border border-[#2C4438] bg-[#1A2922] px-2 py-0.5 text-[11px] font-semibold text-[#6EE7B7]">
                      กำลังดำเนินอยู่
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#C6B9AC]">
                      {ongoingActivity.timeRangeLabel}
                    </span>
                  </div>
                  <div className="mt-2 truncate rounded-lg border border-[#382F29] bg-[#1A1512] px-2.5 py-1.5 text-sm font-semibold text-[#FAF6F0]">
                    {ongoingActivity.title}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onPreviewActivityChime(ongoingActivity);
                      onClose();
                    }}
                    className="mt-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#E6B17E] transition-colors hover:text-[#FAF6F0] hover:underline"
                  >
                    <Bell className="h-3 w-3" />
                    <span>ตีระฆังโชว์ชื่อบนนาฬิกาอีกครั้ง</span>
                  </button>
                </div>
              ) : lastStartedTodayActivity ? (
                <div className="mt-2 space-y-1.5">
                  <div className="text-xs text-[#C6B9AC]">
                    เลยช่วงถึงเวลาเริ่มกิจกรรมล่าสุดแล้ว ({lastStartedTodayActivity.startTimeLabel})
                  </div>
                  <div className="truncate rounded-lg border border-[#382F29] bg-[#1A1512] px-2.5 py-1.5 text-xs font-medium text-[#E5DDD3]">
                    ล่าสุด: {lastStartedTodayActivity.title}
                  </div>
                  <div className="text-[11px] tabular-nums text-[#9C9084]">
                    เสร็จสิ้นแล้ว {completedCount} · รอเริ่มอีก {remainingCount} กิจกรรม
                  </div>
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-[#382F29] bg-[#1A1512] px-3 py-3 text-xs text-[#A89C90]">
                  {todayActivities.length > 0
                    ? `วันนี้มี ${todayActivities.length} กิจกรรม · รอถึงเวลาเริ่มกิจกรรมแรก`
                    : 'วันนี้ยังไม่มีกิจกรรมที่ตั้งเวลาไว้ใน Activity Mode'}
                </div>
              )}
            </div>
          </div>

          {/* Full-Day Schedule List from Activity Mode */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-4 w-4 text-[#D97736]" />
                <h3 className="text-xs font-semibold tracking-wide text-[#FAF6F0]">
                  รายการกิจกรรมทั้งวัน ({todayActivities.length} รายการ)
                </h3>
              </div>

              {canSyncToday && onRefreshToday && (
                <button
                  type="button"
                  onClick={onRefreshToday}
                  disabled={isSyncingToday}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#453A33] bg-[#2D2621] px-2.5 py-1 text-xs font-medium text-[#D6CBC0] transition-colors hover:border-[#66564B] hover:text-[#FAF6F0] disabled:opacity-50"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isSyncingToday ? 'animate-spin' : ''}`}
                  />
                  <span>{isSyncingToday ? 'กำลังซิงก์...' : 'ซิงก์ล่าสุด'}</span>
                </button>
              )}
            </div>

            {todayActivities.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#4A3E36] bg-[#241E1A] px-4 py-7 text-center">
                <p className="text-sm font-medium text-[#E8DFD4]">
                  วันนี้ยังไม่มีตารางกิจกรรมใน Activity Mode
                </p>
                <p className="mt-1 text-xs text-[#A89C90]">
                  เมื่อคุณเพิ่มกิจกรรมใน Activity Mode นาฬิกาลูกตุ้มโบราณในห้องนั่งเล่นจะเชื่อมต่อและตีระฆังแจ้งเตือนให้อัตโนมัติ
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {todayActivities.map((item) => {
                  const isNext = item.status === 'next';
                  const isOngoing = item.status === 'ongoing';
                  const isCompleted = item.status === 'completed';

                  return (
                    <div
                      key={`${item.id}-${item.startMs}`}
                      className={`flex flex-col justify-between gap-2.5 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center ${
                        isNext
                          ? 'border-[#78531B] bg-[#2B2214]'
                          : isOngoing
                            ? 'border-[#2C4438] bg-[#1A2922]'
                            : isCompleted
                              ? 'border-[#342B26] bg-[#1A1512] opacity-75'
                              : 'border-[#3B312B] bg-[#241E1A]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="rounded border border-[#453A33] bg-[#1A1512] px-2 py-0.5 font-mono text-xs font-semibold tabular-nums text-[#FAF6F0]">
                            {item.timeRangeLabel}
                          </span>

                          {item.categoryName && (
                            <span className="inline-flex items-center gap-1.5 rounded border border-[#453A33] bg-[#1A1512] px-2 py-0.5 text-[11px] font-medium text-[#C6B9AC]">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{
                                  backgroundColor: item.categoryColor || '#D97736',
                                }}
                              />
                              <span>{item.categoryName}</span>
                            </span>
                          )}

                          {isOngoing && (
                            <span className="inline-flex items-center gap-1 rounded border border-[#2C4438] bg-[#1A2922] px-2 py-0.5 text-[11px] font-semibold text-[#6EE7B7]">
                              {item.isAllDay ? 'กิจกรรมทั้งวัน' : 'กำลังดำเนินอยู่'}
                            </span>
                          )}

                          {isNext && item.countdownLabel && (
                            <span className="inline-flex items-center gap-1 rounded border border-[#92651E] bg-[#3B2E18] px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#FEF3C7]">
                              <Clock className="h-3 w-3" />
                              <span>กิจกรรมถัดไป · อีก {item.countdownLabel}</span>
                            </span>
                          )}

                          {item.status === 'upcoming' && item.countdownLabel && (
                            <span className="font-mono text-[11px] tabular-nums text-[#A89C90]">
                              รอเริ่ม · อีก {item.countdownLabel}
                            </span>
                          )}

                          {isCompleted && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-[#8E8277]">
                              <CheckCircle2 className="h-3 w-3" />
                              <span>ผ่านช่วงเวลาเริ่มแล้ว</span>
                            </span>
                          )}
                        </div>

                        <div className="mt-1.5 break-words text-sm font-semibold text-[#FAF6F0]">
                          {item.title}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onPreviewActivityChime(item);
                            onClose();
                          }}
                          title="ตีระฆังนาฬิกาลูกตุ้มและโชว์ชื่อกิจกรรมนี้บนป้ายวิ่ง 3 รอบ"
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#54463C] bg-[#2D2621] px-2.5 py-1.5 text-xs font-medium text-[#E5DDD3] transition-colors hover:border-[#D97736] hover:bg-[#D97736] hover:text-[#FAF6F0]"
                        >
                          <Bell className="h-3.5 w-3.5 shrink-0" />
                          <span>โชว์บนนาฬิกา</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Upcoming activities on other days in the week (if any) */}
          {upcomingWeekActivities.length > 0 && (
            <section className="space-y-2 border-t border-[#342B26] pt-4">
              <h4 className="text-xs font-semibold tracking-wide text-[#FAF6F0]">
                กิจกรรมถัดไปในสัปดาห์นี้
              </h4>
              <div className="space-y-1.5">
                {upcomingWeekActivities.map((item) => (
                  <div
                    key={`future-${item.id}-${item.startMs}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#382F29] bg-[#241E1A] px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="shrink-0 rounded border border-[#453A33] bg-[#1A1512] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#E6B17E]">
                        {item.dateLabel} · {item.startTimeLabel}
                      </span>
                      <span className="truncate font-medium text-[#FAF6F0]">
                        {item.title}
                      </span>
                    </div>
                    {item.countdownLabel && (
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-[#A89C90]">
                        อีก {item.countdownLabel}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#342B26] bg-[#251F1B] px-5 py-3">
          <span className="text-[11px] text-[#9C9084]">
            เมื่อถึงเวลาเริ่มกิจกรรม นาฬิกาลูกตุ้มจะตีระฆังและแสดงชื่อกิจกรรมอัตโนมัติ
          </span>
          <div className="flex items-center gap-2">
            {onSwitchToActivityMode && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onSwitchToActivityMode();
                }}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#453A33] bg-[#2D2621] px-3 py-1.5 text-xs font-medium text-[#D6CBC0] transition-colors hover:border-[#66564B] hover:text-[#FAF6F0]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>เปิด Activity Mode</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg bg-[#D97736] px-3.5 py-1.5 text-xs font-semibold text-[#FAF6F0] transition-colors hover:bg-[#C6682A]"
            >
              ปิดหน้าต่าง
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
