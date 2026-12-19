import { useEffect, useState } from "react";
import { Pause, Pencil, Play, RotateCcw, Timer } from "lucide-react";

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

/** Interactive live digital Stopwatch card — click title directly to edit in place. */
export default function ReminderStopwatchCard({
  reminder,
  nowTick,
  typeLabel,
  onToggleStopwatch,
  onResetStopwatch,
  onUpdateUtilityReminder,
  onEditActivity
}) {
  const isActivityBuffer = Boolean(reminder.isActivityBuffer);
  const isRunning = Boolean(reminder.enabled && Number.isFinite(reminder.startedAt));
  const accumulatedMs = Number.isFinite(reminder.accumulatedMs) ? Math.max(0, reminder.accumulatedMs) : 0;

  const defaultTitle = "จับเวลา";
  const effectiveTitle = reminder.title?.trim() || defaultTitle;
  const [liveNow, setLiveNow] = useState(() => Date.now());
  const [titleDraft, setTitleDraft] = useState(effectiveTitle);
  const [isEditingTitle, setIsEditingTitle] = useState(false);

  useEffect(() => {
    if (!isEditingTitle) setTitleDraft(effectiveTitle);
  }, [effectiveTitle, isEditingTitle]);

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

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== reminder.title) {
      onUpdateUtilityReminder?.(reminder.id, { title: trimmed });
    } else {
      setTitleDraft(effectiveTitle);
    }
    setIsEditingTitle(false);
  };

  const isLongTitle = (isActivityBuffer ? effectiveTitle : titleDraft).trim().length > 22;

  return (
    <div
      className={`reminder-card reminder-card--countdown reminder-card--stopwatch${isRunning ? " active" : ""}`}
    >
      <div className="reminder-countdown-header">
        <span className={`reminder-countdown-dot ${isRunning ? "is-running" : "is-idle"}`} aria-hidden="true" />
        {isActivityBuffer ? (
          <button
            type="button"
            className={`reminder-countdown-title-seamless is-buffer-title${isLongTitle ? " is-long-title" : ""}`}
            aria-label={effectiveTitle}
            title={`${effectiveTitle} (คลิกเพื่อแก้ไขใน Activity Popup)`}
            onClick={() => {
              if (reminder.activity) onEditActivity?.(reminder.activity);
            }}
          >
            {effectiveTitle}
          </button>
        ) : (
          <input
            type="text"
            className={`reminder-countdown-title-seamless${isLongTitle ? " is-long-title" : ""}`}
            value={titleDraft}
            placeholder={defaultTitle}
            maxLength={200}
            aria-label="ชื่อ Stopwatch"
            title="คลิกเพื่อแก้ไขชื่อ"
            onFocus={() => setIsEditingTitle(true)}
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={commitTitle}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.target.blur();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setTitleDraft(effectiveTitle);
                setIsEditingTitle(false);
                event.target.blur();
              }
            }}
          />
        )}
      </div>

      <div className="reminder-countdown-screen is-static">
        <div
          className={`reminder-countdown-digits${isTripleHour ? " is-triple-hour" : ""}`}
          aria-label={`จับเวลาแล้ว ${hms}${ms}`}
        >
          <span className="reminder-countdown-hms">{hms}</span>
          <span className="reminder-countdown-ms">{ms}</span>
        </div>
        <div className="reminder-countdown-sub">
          {isActivityBuffer
            ? `Stopwatch Buffer · ${reminder.bufferRangeLabel || ""}`
            : (isPausedWithTime ? "หยุดพักอยู่" : "")}
        </div>
      </div>

      <div className="reminder-countdown-bottom">
        <div className="reminder-countdown-action-row">
          {isActivityBuffer ? (
            <button
              type="button"
              className="reminder-countdown-reset-circle"
              aria-label={`แก้ไขเวลา Buffer ของ ${reminder.activityTitle || effectiveTitle}`}
              title="แก้ไขเวลา Buffer ใน Activity Popup"
              onClick={(event) => {
                event.stopPropagation();
                if (reminder.activity) onEditActivity?.(reminder.activity);
              }}
            >
              <Pencil size={15} aria-hidden="true" />
            </button>
          ) : (
            <>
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
            </>
          )}
        </div>

        <div className="reminder-countdown-footer">
          <div className="reminder-countdown-footer-badges">
            <span className="reminder-countdown-chip">
              <Timer size={11} aria-hidden="true" />
              <span>{typeLabel}</span>
            </span>
            {isActivityBuffer && reminder.bufferBadgeLabel && (
              <span className="reminder-countdown-chip">
                <span>{reminder.bufferBadgeLabel}</span>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
