import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Hourglass, MoreVertical, Pause, Play, Repeat, RotateCcw } from "lucide-react";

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

/** Interactive live digital Timer (Countdown) card — built-in utility, cannot be disabled or deleted. */
export default function ReminderCountdownCard({
  reminder,
  nowTick,
  groups,
  typeLabel,
  cardMenu,
  onStartEdit,
  onToggleReminder,
  onResetCountdown,
  onToggleMenu,
  onCloseMenu
}) {
  const sourceReminder = reminder.sourceReminder || reminder;
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const durationMs = Number.isFinite(reminder.durationMs) ? Math.max(0, reminder.durationMs) : 0;
  const targetMs = getCountdownTargetMs(reminder);
  const isRunning = Boolean(reminder.enabled && Number.isFinite(targetMs) && targetMs > nowTick);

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
  const isDue = Boolean(reminder.enabled && Number.isFinite(targetMs) && targetMs <= effectiveNow);
  const hasPausedProgress = !reminder.enabled && Number.isFinite(reminder.pausedRemainingMs) && reminder.pausedRemainingMs < durationMs;

  let displayMs = durationMs;
  if (isDue) {
    displayMs = 0;
  } else if (isRunning && Number.isFinite(targetMs)) {
    displayMs = Math.max(0, targetMs - effectiveNow);
  } else if (Number.isFinite(reminder.pausedRemainingMs)) {
    displayMs = Math.max(0, reminder.pausedRemainingMs);
  }

  const canReset = isRunning || isDue || hasPausedProgress;
  const { hms, ms, isTripleHour } = splitDigitalCountdown(displayMs);
  const subtitle = isDue
    ? "ครบเวลาแล้ว"
    : hasPausedProgress
      ? "หยุดพักอยู่"
      : "";

  const dotClass = isDue
    ? "is-due"
    : isRunning
      ? "is-running"
      : "is-idle";

  const handleEditTrigger = () => onStartEdit(sourceReminder);

  return (
    <div
      className={`reminder-card reminder-card--countdown${isDue ? " is-due" : isRunning ? " active" : ""}${isMenuOpen ? " menu-open" : ""}`}
    >
      <div className="reminder-countdown-header">
        <span className={`reminder-countdown-dot ${dotClass}`} aria-hidden="true" />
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
        className={`reminder-countdown-screen${isDue ? " is-due" : ""}`}
        role="button"
        tabIndex={0}
        onClick={handleEditTrigger}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleEditTrigger();
          }
        }}
        title="คลิกเพื่อเปลี่ยนชื่อหรือเวลาที่นับ"
      >
        <div
          className={`reminder-countdown-digits${isTripleHour ? " is-triple-hour" : ""}`}
          aria-label={`เหลือเวลา ${hms}${ms}`}
        >
          <span className="reminder-countdown-hms">{hms}</span>
          <span className="reminder-countdown-ms">{ms}</span>
        </div>
        <div className="reminder-countdown-sub">{subtitle}</div>
      </div>

      <div className="reminder-countdown-bottom">
        <div className="reminder-countdown-action-row">
          <button
            type="button"
            className="reminder-countdown-play-btn"
            aria-label={isDue ? "เริ่มนับถอยหลังซ้ำ" : isRunning ? "หยุดชั่วคราว" : "เริ่มนับถอยหลัง"}
            title={isDue ? "เริ่มนับซ้ำ" : isRunning ? "หยุดชั่วคราว" : "เริ่มนับถอยหลัง"}
            onClick={(event) => {
              event.stopPropagation();
              onToggleReminder(reminder.id);
            }}
          >
            {isDue ? (
              <Repeat size={19} aria-hidden="true" />
            ) : isRunning ? (
              <Pause size={18} fill="currentColor" aria-hidden="true" />
            ) : (
              <Play size={18} fill="currentColor" className="reminder-countdown-play-icon" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="reminder-countdown-reset-circle"
            aria-label="รีเซ็ตเวลาที่ตั้งไว้"
            title="รีเซ็ตเวลา"
            disabled={!canReset}
            onClick={(event) => {
              event.stopPropagation();
              onResetCountdown?.(reminder.id);
            }}
          >
            <RotateCcw size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="reminder-countdown-footer">
          <div className="reminder-countdown-footer-badges">
            <span className="reminder-countdown-chip">
              <Hourglass size={11} aria-hidden="true" />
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
                ✏️ แก้ไขชื่อ / เวลา
              </button>
            </div>,
            document.body
          )}
        </div>
      </div>
    </div>
  );
}
