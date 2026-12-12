import { createPortal } from "react-dom";
import { BookText, Calendar, Hourglass, MoreVertical, Timer, X } from "lucide-react";
import { getCozyReminderRoom } from "../lib/reminder-config.js";
import { getUpcomingDueAt } from "../lib/reminder-upcoming-time.js";

const THAI_WEEKDAY_THIS = [
  "อาทิตย์นี้",
  "จันทร์นี้",
  "อังคารนี้",
  "พุธนี้",
  "พฤหัสนี้",
  "ศุกร์นี้",
  "เสาร์นี้"
];

function formatBufferDuration(minutes) {
  if (minutes % 60 === 0) return `${minutes / 60} ชม.`;
  return `${minutes} นาที`;
}

function formatBufferClock(totalSeconds) {
  const safeSeconds = Math.max(0, Math.floor(totalSeconds));
  const hh = Math.floor(safeSeconds / 3600);
  const mm = Math.floor((safeSeconds % 3600) / 60);
  const ss = safeSeconds % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`;
}

function formatHHMM(timestamp) {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function isSameLocalDay(firstTimestamp, secondTimestamp) {
  const first = new Date(firstTimestamp);
  const second = new Date(secondTimestamp);
  return first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();
}

function formatWeeklyDayPrefix(targetMs, nowMs) {
  const targetStart = new Date(targetMs);
  targetStart.setHours(0, 0, 0, 0);
  const nowStart = new Date(nowMs);
  nowStart.setHours(0, 0, 0, 0);
  const diffDays = Math.round((targetStart.getTime() - nowStart.getTime()) / 86_400_000);
  if (diffDays === 0) return "วันนี้";
  if (diffDays === 1) return "พรุ่งนี้";
  return THAI_WEEKDAY_THIS[targetStart.getDay()] || "";
}

function formatRelativeDuration(remainingMs) {
  if (remainingMs <= 0) return "ถึงเวลาแล้ว";
  if (remainingMs < 60_000) {
    return `อีก ${Math.max(1, Math.ceil(remainingMs / 1000))} วินาที`;
  }
  const totalMinutes = Math.ceil(remainingMs / 60_000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const mins = totalMinutes % 60;
  if (days > 0) return hours > 0 ? `อีก ${days} วัน ${hours} ชม.` : `อีก ${days} วัน`;
  if (hours > 0) return mins > 0 ? `อีก ${hours} ชม. ${mins} นาที` : `อีก ${hours} ชม.`;
  return `อีก ${mins} นาที`;
}

function getWeeklyStatus(reminder, nowTick, hasRunningBuffer) {
  if (reminder.completedAt) return { label: "done", tone: "done" };
  if (!reminder.enabled) return { label: "paused", tone: "paused" };
  if (hasRunningBuffer) return { label: "active", tone: "active" };
  if (Number.isFinite(reminder.nextDueAt) && reminder.nextDueAt <= nowTick) {
    return { label: "due", tone: "due" };
  }
  return { label: "waiting", tone: "waiting" };
}

/** Square dual-buffer card layout specifically for Weekly reminders. */
export default function ReminderWeeklyCard({
  reminder,
  nowTick,
  t,
  groups,
  typeLabel,
  daysOfWeek,
  cardMenu,
  onFocusTimeline,
  onStartEdit,
  onToggleReminder,
  onToggleWeeklyDay,
  onToggleMenu,
  onCloseMenu,
  onDelete,
  onDismissEventAnchorBuffer,
  onRemoveEventAnchorBuffer
}) {
  const sourceReminder = reminder.sourceReminder || reminder;
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const cozyRoom = getCozyReminderRoom(reminder.cozyRoom);
  const isMenuOpen = cardMenu?.id === reminder.id;
  const activeEventAnchorSessions = reminder.activeEventAnchorSessions || [];
  const countdownSession = activeEventAnchorSessions.find((session) => session.eventAnchorPhase === "countdown");
  const stopwatchSession = activeEventAnchorSessions.find((session) => session.eventAnchorPhase === "stopwatch");

  const countdownMinutes = Number(sourceReminder.eventAnchorCountdownMinutes);
  const stopwatchMinutes = Number(sourceReminder.eventAnchorStopwatchMinutes);
  const hasCountdownBuffer = countdownMinutes > 0;
  const hasStopwatchBuffer = stopwatchMinutes > 0;

  const lastPrimaryAt = Number(sourceReminder.eventAnchorStartedAt);
  const isCurrentBufferDay = Number.isFinite(lastPrimaryAt) && isSameLocalDay(lastPrimaryAt, nowTick);
  const countdownCompleted = hasCountdownBuffer && !countdownSession && isCurrentBufferDay && nowTick >= lastPrimaryAt;
  const stopwatchCompleted = hasStopwatchBuffer && !stopwatchSession && isCurrentBufferDay && nowTick >= lastPrimaryAt + stopwatchMinutes * 60_000;

  const status = getWeeklyStatus(reminder, nowTick, activeEventAnchorSessions.length > 0);
  const isSnoozed = reminder.snoozedUntil === reminder.nextDueAt &&
    Number.isFinite(reminder.snoozedUntil) &&
    reminder.snoozedUntil > nowTick;
  const upcomingDueAt = getUpcomingDueAt(reminder, nowTick);

  const clockLabel = Number.isFinite(upcomingDueAt) ? formatHHMM(upcomingDueAt) : "--:--";

  let countdownLabel = "";
  if (reminder.completedAt) {
    countdownLabel = "✓ ทำเสร็จแล้ว";
  } else if (!reminder.enabled) {
    countdownLabel = t("reminder.status.paused");
  } else if (isSnoozed) {
    countdownLabel = `เลื่อนเตือน · ${formatRelativeDuration(reminder.snoozedUntil - nowTick)}`;
  } else if (!Array.isArray(reminder.days) || reminder.days.length === 0) {
    countdownLabel = "ยังไม่ได้เลือกวัน";
  } else if (Number.isFinite(upcomingDueAt)) {
    countdownLabel = `${formatWeeklyDayPrefix(upcomingDueAt, nowTick)} · ${formatRelativeDuration(upcomingDueAt - nowTick)}`;
  }

  const beforeBufferTitle = sourceReminder.eventAnchorCountdownTitle?.trim() || "ก่อน";
  const afterBufferTitle = sourceReminder.eventAnchorStopwatchTitle?.trim() || "หลัง";

  const beforeBufferText = countdownSession
    ? `${beforeBufferTitle} · ${formatBufferClock(Math.ceil((countdownSession.nextDueAt - nowTick) / 1000))}`
    : countdownCompleted
      ? `${beforeBufferTitle} · เสร็จแล้ว`
      : `${beforeBufferTitle} · ${formatBufferDuration(countdownMinutes)}`;

  const afterBufferText = stopwatchSession
    ? `${afterBufferTitle} · ${formatBufferClock(Math.floor((nowTick - stopwatchSession.startedAt) / 1000))}`
    : stopwatchCompleted
      ? `${afterBufferTitle} · เสร็จแล้ว`
      : `${afterBufferTitle} · ${formatBufferDuration(stopwatchMinutes)}`;

  const handleEditTrigger = () => onStartEdit(sourceReminder);

  return (
    <div
      className={`reminder-card reminder-card--weekly${reminder.enabled ? " active" : " is-paused"}${isMenuOpen ? " menu-open" : ""}`}
    >
      <div className="reminder-weekly-header">
        <div className="reminder-weekly-title-wrap">
          <button
            type="button"
            className="reminder-weekly-type-icon"
            onClick={() => onFocusTimeline(reminder)}
            title="เลื่อน Timeline มาที่เวลาของ Reminder"
            aria-label={`เลื่อน Timeline มาที่ ${reminder.title}`}
          >
            <Calendar size={10} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="reminder-weekly-title"
            onClick={handleEditTrigger}
            title={reminder.title}
          >
            {reminder.title}
          </button>
        </div>
        <span className={`reminder-weekly-status is-${status.tone}`}>
          {status.label}
        </span>
      </div>

      <div
        className="reminder-weekly-clock-wrap"
        role="button"
        tabIndex={0}
        onClick={handleEditTrigger}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleEditTrigger();
          }
        }}
        title="คลิกเพื่อแก้ไข Reminder"
      >
        <span className="reminder-weekly-clock">{clockLabel}</span>
        {countdownLabel && <span className="reminder-weekly-countdown">{countdownLabel}</span>}
      </div>

      {hasCountdownBuffer && (
        <div
          className={`reminder-weekly-buffer${countdownSession ? "" : " is-idle"}`}
          title={`${beforeBufferTitle} · ก่อน ${formatBufferDuration(countdownMinutes)}`}
        >
          <div className="reminder-weekly-buffer-left">
            <span className={`reminder-weekly-buffer-icon${countdownSession && reminder.enabled ? " is-pulsing" : ""}`}>
              <Hourglass size={10} aria-hidden="true" />
            </span>
            <span className="reminder-weekly-buffer-text">{beforeBufferText}</span>
          </div>
          <button
            type="button"
            className="reminder-weekly-buffer-close"
            aria-label={`ลบบัฟเฟอร์ ${beforeBufferTitle}`}
            title={`ลบบัฟเฟอร์ ${beforeBufferTitle}`}
            onClick={(event) => {
              event.stopPropagation();
              (onRemoveEventAnchorBuffer || onDismissEventAnchorBuffer)?.(sourceReminder.id, "countdown");
            }}
          >
            <X size={10} aria-hidden="true" />
          </button>
        </div>
      )}

      {hasStopwatchBuffer && (
        <div
          className={`reminder-weekly-buffer${stopwatchSession ? "" : " is-idle"}`}
          title={`${afterBufferTitle} · หลัง ${formatBufferDuration(stopwatchMinutes)}`}
        >
          <div className="reminder-weekly-buffer-left">
            <span className={`reminder-weekly-buffer-icon${stopwatchSession && reminder.enabled ? " is-pulsing" : ""}`}>
              <Timer size={10} aria-hidden="true" />
            </span>
            <span className="reminder-weekly-buffer-text">{afterBufferText}</span>
          </div>
          <button
            type="button"
            className="reminder-weekly-buffer-close"
            aria-label={`ลบบัฟเฟอร์ ${afterBufferTitle}`}
            title={`ลบบัฟเฟอร์ ${afterBufferTitle}`}
            onClick={(event) => {
              event.stopPropagation();
              (onRemoveEventAnchorBuffer || onDismissEventAnchorBuffer)?.(sourceReminder.id, "stopwatch");
            }}
          >
            <X size={10} aria-hidden="true" />
          </button>
        </div>
      )}

      {cozyRoom && (
        <div className="reminder-weekly-cozy" title={`แจ้งเตือนบนสมุดบันทึกใน${cozyRoom.label}`}>
          <BookText size={10} aria-hidden="true" />
          <span className="reminder-weekly-cozy-text">Cozy Desk · {cozyRoom.label}</span>
        </div>
      )}

      <div className="reminder-weekly-days" role="group" aria-label={t("reminder.weeklyDays")}>
        {daysOfWeek.map((day) => {
          const isSelected = Boolean(reminder.days?.includes(day.value));
          return (
            <button
              key={day.value}
              type="button"
              className={`reminder-weekly-day${isSelected ? " is-selected" : ""}`}
              aria-pressed={isSelected}
              onClick={(event) => {
                event.stopPropagation();
                onToggleWeeklyDay?.(sourceReminder.id, day.value);
              }}
            >
              {t(day.labelKey)}
            </button>
          );
        })}
      </div>

      <div className="reminder-weekly-footer">
        <div className="reminder-weekly-footer-badges">
          <span className="reminder-weekly-type-badge">{typeLabel}</span>
          {group && (
            <span className="reminder-weekly-group-badge" title={group.name}>
              <span className="reminder-weekly-group-dot" style={{ background: group.color }} />
              <span className="reminder-weekly-group-name">{group.name}</span>
            </span>
          )}
        </div>
        <div className="reminder-weekly-controls">
          <label
            className="reminder-weekly-switch"
            aria-label="เปิดหรือปิดการแจ้งเตือน"
            onClick={(event) => event.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={Boolean(reminder.enabled)}
              onChange={() => onToggleReminder(reminder.id)}
            />
            <span className="reminder-weekly-switch-track" />
            <span className="reminder-weekly-switch-thumb" />
          </label>
          <button
            type="button"
            className="reminder-weekly-menu-btn"
            aria-label="ตัวเลือกเพิ่มเติม"
            aria-haspopup="true"
            aria-expanded={isMenuOpen}
            onClick={(event) => onToggleMenu(event, reminder.id)}
          >
            <MoreVertical size={13} aria-hidden="true" />
          </button>
          {isMenuOpen && createPortal(
            <div
              className="card-dropdown-menu"
              role="menu"
              onPointerDown={(event) => event.stopPropagation()}
              style={{ "--card-menu-x": `${cardMenu.position.x}px`, "--card-menu-y": `${cardMenu.position.y}px` }}
            >
              <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onStartEdit(reminder); }}>
                ✏️ แก้ไข
              </button>
              <button type="button" role="menuitem" className="is-danger" onClick={() => { onCloseMenu(); onDelete(reminder.id); }}>
                🗑️ ลบ
              </button>
            </div>,
            document.body
          )}
        </div>
      </div>
    </div>
  );
}
