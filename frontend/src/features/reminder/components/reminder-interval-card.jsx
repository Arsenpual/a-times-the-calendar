import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";
import { formatDurationClock } from "../lib/reminder-formatters.js";
import { intervalMs } from "../lib/reminder-due-logic.js";
import { getUpcomingDueAt } from "../lib/reminder-upcoming-time.js";

const RING_RADIUS = 32;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

function parseHHMM(value) {
  if (!/^\d{2}:\d{2}$/.test(value || "")) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return hours < 24 && minutes < 60 ? hours * 60 + minutes : null;
}

function getWindowProgress(reminder, nowTick) {
  const start = parseHHMM(reminder.windowStart);
  const end = parseHHMM(reminder.windowEnd);
  const allDay = start === null || end === null || start === end;
  const now = new Date(nowTick);
  const nowMin = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;

  if (allDay) {
    return {
      startLabel: "00:00",
      endLabel: "24:00",
      percent: Math.min(100, Math.max(0, (nowMin / 1440) * 100))
    };
  }

  const duration = (end - start + 1440) % 1440;
  const elapsed = (nowMin - start + 1440) % 1440;
  let percent = 0;
  if (elapsed <= duration) {
    percent = (elapsed / duration) * 100;
  } else if (start < end && nowMin > end) {
    percent = 100;
  }

  return {
    startLabel: reminder.windowStart,
    endLabel: reminder.windowEnd,
    percent: Math.min(100, Math.max(0, percent))
  };
}

function getIntervalStatus(reminder, upcomingDueAt, nowTick) {
  if (reminder.completedAt) return { label: "done", tone: "done" };
  if (!reminder.enabled) return { label: "paused", tone: "paused" };
  if (Number.isFinite(reminder.nextDueAt) && reminder.nextDueAt <= nowTick) {
    return { label: "due", tone: "due" };
  }
  if (Number.isFinite(upcomingDueAt)) return { label: "next", tone: "next" };
  return { label: "active", tone: "next" };
}

/** Compact countdown-ring card layout for Interval reminders. */
export default function ReminderIntervalCard({
  reminder,
  nowTick,
  groups,
  typeLabel,
  cardMenu,
  onFocusTimeline,
  onStartEdit,
  onToggleReminder,
  onToggleMenu,
  onCloseMenu,
  onDelete
}) {
  const sourceReminder = reminder.sourceReminder || reminder;
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const upcomingDueAt = getUpcomingDueAt(reminder, nowTick);
  const status = getIntervalStatus(reminder, upcomingDueAt, nowTick);
  const windowInfo = getWindowProgress(reminder, nowTick);

  const stepMs = intervalMs(reminder);
  const remainingMs = reminder.enabled && Number.isFinite(upcomingDueAt)
    ? Math.max(0, upcomingDueAt - nowTick)
    : null;
  const remainingSeconds = remainingMs !== null ? Math.ceil(remainingMs / 1000) : null;
  const clockLabel = remainingSeconds !== null ? formatDurationClock(remainingSeconds) : "--:--";

  let ringFraction = 0;
  if (reminder.enabled && remainingMs !== null && Number.isFinite(stepMs) && stepMs > 0 && remainingMs <= stepMs) {
    ringFraction = Math.min(1, Math.max(0, remainingMs / stepMs));
  }
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - ringFraction);

  const frequencyLabel = `ทุก ${reminder.amount} ${reminder.unit === "hours" ? "ชม." : "นาที"}`;
  const handleEditTrigger = () => onStartEdit(sourceReminder);

  return (
    <div
      className={`reminder-card reminder-card--interval${reminder.enabled ? " active" : " is-paused"}${isMenuOpen ? " menu-open" : ""}`}
    >
      <div className="reminder-interval-header">
        <button
          type="button"
          className="reminder-interval-title"
          onClick={handleEditTrigger}
          title={reminder.title}
        >
          {reminder.title}
        </button>
        <span className={`reminder-interval-status is-${status.tone}`}>
          {status.label}
        </span>
      </div>

      <div
        className="reminder-interval-ring-area"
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
        <div className="reminder-interval-ring-box">
          <svg className="reminder-interval-ring-svg" viewBox="0 0 80 80" aria-hidden="true">
            <circle
              className="reminder-interval-ring-track"
              cx="40"
              cy="40"
              r={RING_RADIUS}
            />
            <circle
              className="reminder-interval-ring-progress"
              cx="40"
              cy="40"
              r={RING_RADIUS}
              strokeDasharray={RING_CIRCUMFERENCE}
              strokeDashoffset={strokeDashoffset}
            />
          </svg>
          <div className="reminder-interval-ring-center">
            <span className="reminder-interval-clock">{clockLabel}</span>
          </div>
        </div>
      </div>

      <div className="reminder-interval-window">
        <div className="reminder-interval-window-bar">
          <div
            className="reminder-interval-window-fill"
            style={{ width: `${windowInfo.percent}%` }}
          />
        </div>
        <div className="reminder-interval-window-labels">
          <span>{windowInfo.startLabel}</span>
          <span>{frequencyLabel}</span>
          <span>{windowInfo.endLabel}</span>
        </div>
      </div>

      <div className="reminder-interval-footer">
        <div className="reminder-interval-footer-badges">
          <span className="reminder-interval-chip">{typeLabel}</span>
          {group && (
            <span className="reminder-interval-chip reminder-interval-group-chip" title={group.name}>
              <span className="reminder-interval-group-dot" style={{ background: group.color }} />
              <span className="reminder-interval-group-name">{group.name}</span>
            </span>
          )}
        </div>
        <div className="reminder-interval-controls">
          <label
            className="reminder-interval-switch"
            aria-label="เปิดหรือปิดการแจ้งเตือน"
            onClick={(event) => event.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={Boolean(reminder.enabled)}
              onChange={() => onToggleReminder(reminder.id)}
            />
            <span className="reminder-interval-switch-track" />
            <span className="reminder-interval-switch-thumb" />
          </label>
          <button
            type="button"
            className="reminder-interval-menu-btn"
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
