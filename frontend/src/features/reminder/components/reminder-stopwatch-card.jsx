import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical, RotateCcw } from "lucide-react";

function pad2(value) {
  return String(value).padStart(2, "0");
}

function pad3(value) {
  return String(value).padStart(3, "0");
}

function splitDigitalElapsed(elapsedMs) {
  const clamped = Math.max(0, Math.floor(elapsedMs));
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

/** Compact digital millisecond Stopwatch card counting up continuously. */
export default function ReminderStopwatchCard({
  reminder,
  nowTick,
  groups,
  typeLabel,
  cardMenu,
  onStartEdit,
  onToggleStopwatch,
  onResetStopwatch,
  onToggleMenu,
  onCloseMenu,
  onDelete
}) {
  const sourceReminder = reminder.sourceReminder || reminder;
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const isRunning = Boolean(reminder.enabled && Number.isFinite(reminder.startedAt));
  const accumulatedMs = Number.isFinite(reminder.accumulatedMs) ? Math.max(0, reminder.accumulatedMs) : 0;

  const [liveNow, setLiveNow] = useState(() => Date.now());

  useEffect(() => {
    if (!isRunning) return undefined;
    let rafId = 0;
    const tick = () => {
      setLiveNow(Date.now());
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isRunning]);

  const effectiveNow = isRunning ? liveNow : nowTick;
  const elapsedMs = isRunning
    ? accumulatedMs + Math.max(0, effectiveNow - reminder.startedAt)
    : accumulatedMs;
  const canReset = elapsedMs > 0 || isRunning;
  const status = isRunning
    ? { label: "active", tone: "next" }
    : { label: "paused", tone: "paused" };

  const { hms, ms, isTripleHour } = splitDigitalElapsed(elapsedMs);
  const handleEditTrigger = () => onStartEdit(sourceReminder);

  return (
    <div
      className={`reminder-card reminder-card--countdown reminder-card--stopwatch${isRunning ? " active" : " is-paused"}${isMenuOpen ? " menu-open" : ""}`}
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
          <div className={`reminder-countdown-digits${isTripleHour ? " is-triple-hour" : ""}`} aria-label={`จับเวลาแล้ว ${hms}${ms}`}>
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
          <button
            type="button"
            className="reminder-countdown-reset-btn"
            aria-label="รีเซ็ตเป็น 0"
            title="รีเซ็ตเป็น 0"
            disabled={!canReset}
            onClick={(event) => {
              event.stopPropagation();
              onResetStopwatch(reminder.id);
            }}
          >
            <RotateCcw size={11} aria-hidden="true" />
          </button>
          <label
            className="reminder-countdown-switch"
            aria-label={isRunning ? "หยุดจับเวลา" : "เริ่มจับเวลา"}
            onClick={(event) => event.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={Boolean(reminder.enabled)}
              onChange={() => onToggleStopwatch(reminder.id)}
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
