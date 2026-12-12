import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";

function pad2(value) {
  return String(value).padStart(2, "0");
}

function pad3(value) {
  return String(value).padStart(3, "0");
}

function splitDigitalCountdown(remainingMs) {
  const clamped = Math.max(0, Math.floor(remainingMs));
  const totalSeconds = Math.floor(clamped / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const millis = clamped % 1000;
  return {
    hms: `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`,
    ms: `.${pad3(millis)}`,
    isTripleHour: hours >= 100
  };
}

function getCountdownTargetMs(reminder) {
  if (Number.isFinite(reminder.nextDueAt)) return reminder.nextDueAt;
  if (Number.isFinite(reminder.startedAt) && Number.isFinite(reminder.durationMs)) {
    return reminder.startedAt + reminder.durationMs;
  }
  return null;
}

function getCountdownStatus(reminder, targetMs, nowMs) {
  if (reminder.completedAt) return { label: "done", tone: "done" };
  if (!reminder.enabled) return { label: "paused", tone: "paused" };
  if (Number.isFinite(targetMs) && targetMs <= nowMs) return { label: "due", tone: "due" };
  return { label: "next", tone: "next" };
}

/** Compact digital millisecond countdown card for Countdown (Timer) reminders. */
export default function ReminderCountdownCard({
  reminder,
  nowTick,
  groups,
  typeLabel,
  cardMenu,
  onStartEdit,
  onToggleReminder,
  onToggleMenu,
  onCloseMenu,
  onMarkCompleted,
  onDelete
}) {
  const sourceReminder = reminder.sourceReminder || reminder;
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const isCompleted = Boolean(reminder.completedAt);
  const targetMs = getCountdownTargetMs(reminder);
  const isRunning = Boolean(reminder.enabled && !isCompleted && Number.isFinite(targetMs) && targetMs > nowTick);

  const [liveNow, setLiveNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return undefined;
    let rafId = 0;
    const tick = () => {
      const current = Date.now();
      setLiveNow(current);
      if (targetMs > current) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isRunning, targetMs]);

  const effectiveNow = isRunning ? liveNow : nowTick;
  const status = getCountdownStatus(reminder, targetMs, effectiveNow);

  let displayMs = 0;
  if (isCompleted) {
    displayMs = 0;
  } else if (!reminder.enabled) {
    displayMs = Number.isFinite(reminder.durationMs) ? Math.max(0, reminder.durationMs) : 0;
  } else if (Number.isFinite(targetMs)) {
    displayMs = Math.max(0, targetMs - effectiveNow);
  }

  const { hms, ms, isTripleHour } = splitDigitalCountdown(displayMs);
  const handleEditTrigger = () => onStartEdit(sourceReminder);

  return (
    <div
      className={`reminder-card reminder-card--countdown${isCompleted ? " is-completed" : reminder.enabled ? " active" : " is-paused"}${status.tone === "due" ? " is-due" : ""}${isMenuOpen ? " menu-open" : ""}`}
    >
      <div className="reminder-countdown-header">
        <button
          type="button"
          className="reminder-countdown-title"
          onClick={handleEditTrigger}
          title={reminder.title}
        >
          {reminder.title}
        </button>
        <span className={`reminder-countdown-status is-${status.tone}`}>
          {status.label}
        </span>
      </div>

      <div
        className="reminder-countdown-screen-area"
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
        <div className="reminder-countdown-screen">
          <div className={`reminder-countdown-digits${isTripleHour ? " is-triple-hour" : ""}`} aria-label={`เหลือเวลา ${hms}${ms}`}>
            <span className="reminder-countdown-hms">{hms}</span>
            <span className="reminder-countdown-ms">{ms}</span>
          </div>
          <div className="reminder-countdown-units" aria-hidden="true">
            <span>ชม.</span>
            <span>นาที</span>
            <span>วินาที</span>
            <span className="is-ms">ms</span>
          </div>
        </div>
      </div>

      <div className="reminder-countdown-footer">
        <div className="reminder-countdown-footer-badges">
          <span className="reminder-countdown-chip">{typeLabel}</span>
          {group && (
            <span className="reminder-countdown-chip reminder-countdown-group-chip" title={group.name}>
              <span className="reminder-countdown-group-dot" style={{ background: group.color }} />
              <span className="reminder-countdown-group-name">{group.name}</span>
            </span>
          )}
        </div>
        <div className="reminder-countdown-controls">
          <label
            className="reminder-countdown-switch"
            aria-label="เปิดหรือปิดการแจ้งเตือน"
            onClick={(event) => event.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={Boolean(reminder.enabled)}
              onChange={() => onToggleReminder(reminder.id)}
            />
            <span className="reminder-countdown-switch-track" />
            <span className="reminder-countdown-switch-thumb" />
          </label>
          <button
            type="button"
            className="reminder-countdown-menu-btn"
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
              {!isCompleted && (
                <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onMarkCompleted(reminder.id); }}>
                  ✓ ทำเสร็จแล้ว
                </button>
              )}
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
