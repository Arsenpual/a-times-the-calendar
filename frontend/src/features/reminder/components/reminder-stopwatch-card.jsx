import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { MoreVertical, Pause, Play, RotateCcw, Timer } from "lucide-react";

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

/** Interactive live digital Stopwatch card — built-in utility, cannot be disabled or deleted. */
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
  onCloseMenu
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
  const isPausedWithTime = !isRunning && elapsedMs > 0;

  const { hms, ms, isTripleHour } = splitDigitalElapsed(elapsedMs);
  const handleEditTrigger = () => onStartEdit(sourceReminder);

  return (
    <div
      className={`reminder-card reminder-card--countdown reminder-card--stopwatch${isRunning ? " active" : ""}${isMenuOpen ? " menu-open" : ""}`}
    >
      <div className="reminder-countdown-header">
        <span className={`reminder-countdown-dot ${isRunning ? "is-running" : "is-idle"}`} aria-hidden="true" />
        <button
          type="button"
          className="reminder-countdown-title"
          onClick={handleEditTrigger}
          title={reminder.title}
        >
          {reminder.title}
        </button>
      </div>

      <div
        className="reminder-countdown-screen"
        role="button"
        tabIndex={0}
        onClick={handleEditTrigger}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleEditTrigger();
          }
        }}
        title="คลิกเพื่อเปลี่ยนชื่อหรือสีเส้น"
      >
        <div
          className={`reminder-countdown-digits${isTripleHour ? " is-triple-hour" : ""}`}
          aria-label={`จับเวลาแล้ว ${hms}${ms}`}
        >
          <span className="reminder-countdown-hms">{hms}</span>
          <span className="reminder-countdown-ms">{ms}</span>
        </div>
        <div className="reminder-countdown-sub">{isPausedWithTime ? "หยุดพักอยู่" : ""}</div>
      </div>

      <div className="reminder-countdown-bottom">
        <div className="reminder-countdown-action-row">
          <button
            type="button"
            className="reminder-countdown-play-btn"
            aria-label={isRunning ? "หยุดจับเวลาชั่วคราว" : "เริ่มจับเวลา"}
            title={isRunning ? "หยุดชั่วคราว" : "เริ่มจับเวลา"}
            onClick={(event) => {
              event.stopPropagation();
              onToggleStopwatch(reminder.id);
            }}
          >
            {isRunning ? (
              <Pause size={18} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={18} fill="currentColor" className="reminder-countdown-play-icon" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="reminder-countdown-reset-circle"
            aria-label="รีเซ็ตเป็นศูนย์"
            title="รีเซ็ตเป็น 0"
            disabled={!canReset}
            onClick={(event) => {
              event.stopPropagation();
              onResetStopwatch(reminder.id);
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="reminder-countdown-footer">
          <div className="reminder-countdown-footer-badges">
            <span className="reminder-countdown-chip">
              <Timer size={11} aria-hidden="true" />
              <span>{typeLabel}</span>
            </span>
            {group && (
              <span className="reminder-countdown-group-text" title={group.name}>
                <span className="reminder-countdown-group-dot" style={{ background: group.color }} />
                <span className="reminder-countdown-group-name">{group.name}</span>
              </span>
            )}
          </div>
          <button
            type="button"
            className="reminder-countdown-menu-btn"
            aria-label="ตัวเลือกเพิ่มเติม"
            aria-haspopup="true"
            aria-expanded={isMenuOpen}
            onClick={(event) => onToggleMenu(event, reminder.id)}
          >
            <MoreVertical size={16} aria-hidden="true" />
          </button>
          {isMenuOpen && createPortal(
            <div
              className="card-dropdown-menu"
              role="menu"
              onPointerDown={(event) => event.stopPropagation()}
              style={{ "--card-menu-x": `${cardMenu.position.x}px`, "--card-menu-y": `${cardMenu.position.y}px` }}
            >
              <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onStartEdit(reminder); }}>
                ✏️ แก้ไขชื่อ
              </button>
            </div>,
            document.body
          )}
        </div>
      </div>
    </div>
  );
}
