import { useEffect, useState } from "react";
import { Hourglass, Pause, Pencil, Play, Repeat, RotateCcw } from "lucide-react";

const MAX_TIMER_DAYS = 999;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function pad3(value) {
  return String(value).padStart(3, "0");
}

function splitDigitalCountdown(remainingMs) {
  const clamped = Math.max(0, Math.floor(remainingMs));
  const totalSeconds = Math.floor(clamped / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const millis = clamped % 1000;
  return {
    days: String(Math.min(MAX_TIMER_DAYS, days)),
    hh: pad2(hours),
    mm: pad2(minutes),
    ss: pad2(seconds),
    ms: `.${pad3(millis)}`
  };
}

function getCountdownTargetMs(reminder) {
  if (Number.isFinite(reminder.nextDueAt)) return reminder.nextDueAt;
  if (Number.isFinite(reminder.startedAt) && Number.isFinite(reminder.durationMs)) {
    return reminder.startedAt + reminder.durationMs;
  }
  return null;
}

function sanitizePart(raw, max) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  return String(Math.min(max, Number(digits)));
}

/** Interactive live digital Timer (Countdown) card — click title or days/HH:MM:SS directly to edit in place (up to 999 days). */
export default function ReminderCountdownCard({
  reminder,
  nowTick,
  typeLabel,
  onToggleReminder,
  onResetCountdown,
  onUpdateUtilityReminder,
  onEditActivity
}) {
  const isActivityBuffer = Boolean(reminder.isActivityBuffer);
  const durationMs = Number.isFinite(reminder.durationMs) ? Math.max(0, reminder.durationMs) : 0;
  const targetMs = getCountdownTargetMs(reminder);
  const isRunning = Boolean(reminder.enabled && Number.isFinite(targetMs) && targetMs > nowTick);

  const defaultTitle = "นับถอยหลัง";
  const effectiveTitle = reminder.title?.trim() || defaultTitle;
  const [liveNow, setLiveNow] = useState(() => Date.now());
  const [titleDraft, setTitleDraft] = useState(effectiveTitle);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [timeDraft, setTimeDraft] = useState(null);

  useEffect(() => {
    if (!isEditingTitle) setTitleDraft(effectiveTitle);
  }, [effectiveTitle, isEditingTitle]);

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
  const { days, hh, mm, ss, ms } = splitDigitalCountdown(displayMs);
  const subtitle = isActivityBuffer
    ? `${reminder.bufferPhase === "active" ? "กำลังอยู่ใน Buffer" : "รอเริ่ม Buffer"} · ${reminder.bufferRangeLabel || ""}`
    : isDue
      ? "ครบเวลาแล้ว"
      : hasPausedProgress
        ? "หยุดพักอยู่"
        : "";

  const dotClass = isDue
    ? "is-due"
    : isRunning
      ? "is-running"
      : "is-idle";

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== reminder.title) {
      onUpdateUtilityReminder?.(reminder.id, { title: trimmed });
    } else {
      setTitleDraft(effectiveTitle);
    }
    setIsEditingTitle(false);
  };

  const beginTimeEdit = (event) => {
    if (!timeDraft) {
      setTimeDraft({ days, hh, mm, ss });
    }
    event.target.select();
  };

  const commitTimeDraft = (draftToCommit) => {
    if (!draftToCommit) return;
    const nextD = Math.max(0, Math.min(MAX_TIMER_DAYS, Number(draftToCommit.days) || 0));
    const nextH = Math.max(0, Math.min(23, Number(draftToCommit.hh) || 0));
    const nextM = Math.max(0, Math.min(59, Number(draftToCommit.mm) || 0));
    const nextS = Math.max(0, Math.min(59, Number(draftToCommit.ss) || 0));
    const nextDurationMs = (nextD * 86400 + nextH * 3600 + nextM * 60 + nextS) * 1000;
    setTimeDraft(null);
    if (nextDurationMs >= 1000 && nextDurationMs !== durationMs) {
      onUpdateUtilityReminder?.(reminder.id, { durationMs: nextDurationMs });
    }
  };

  const handleTimeKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitTimeDraft(timeDraft);
      event.target.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      setTimeDraft(null);
      event.target.blur();
    }
  };

  const shownDays = timeDraft ? timeDraft.days : days;
  const shownHH = timeDraft ? timeDraft.hh : hh;
  const shownMM = timeDraft ? timeDraft.mm : mm;
  const shownSS = timeDraft ? timeDraft.ss : ss;
  const shownMs = timeDraft ? ".000" : ms;
  const daysWidth = Math.max(1, String(shownDays || "0").length);
  const hasDays = Number(shownDays) > 0;

  const isLongTitle = (isActivityBuffer ? effectiveTitle : titleDraft).trim().length > 22;

  return (
    <div
      className={`reminder-card reminder-card--countdown${isDue ? " is-due" : isRunning ? " active" : ""}`}
    >
      <div className="reminder-countdown-header">
        <span className={`reminder-countdown-dot ${dotClass}`} aria-hidden="true" />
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
            aria-label="ชื่อ Timer"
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

      <div
        className={`reminder-countdown-screen${isDue ? " is-due" : ""}`}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            commitTimeDraft(timeDraft);
          }
        }}
      >
        <div className={`reminder-countdown-days-row${hasDays ? " has-days" : ""}`}>
          <input
            type="text"
            inputMode="numeric"
            className="reminder-countdown-days-seg"
            style={{ width: `${daysWidth}ch` }}
            value={shownDays}
            readOnly={isActivityBuffer}
            aria-label="จำนวนวัน"
            title={isActivityBuffer ? "ปรับเวลา Buffer ได้ใน Activity Popup" : "คลิกเพื่อแก้จำนวนวัน (สูงสุด 999 วัน)"}
            onFocus={isActivityBuffer ? undefined : beginTimeEdit}
            onChange={(event) => { if (!isActivityBuffer) setTimeDraft((prev) => ({ ...(prev || { days, hh, mm, ss }), days: sanitizePart(event.target.value, MAX_TIMER_DAYS) })); }}
            onKeyDown={handleTimeKeyDown}
          />
          <span className="reminder-countdown-days-unit">วัน</span>
        </div>
        <div
          className="reminder-countdown-digits"
          aria-label={`เหลือเวลา ${days} วัน ${hh}:${mm}:${ss}${ms}`}
        >
          <input
            type="text"
            inputMode="numeric"
            className="reminder-countdown-seg"
            style={{ width: "2ch" }}
            value={shownHH}
            readOnly={isActivityBuffer}
            aria-label="ชั่วโมง"
            title={isActivityBuffer ? "ปรับเวลา Buffer ได้ใน Activity Popup" : "คลิกเพื่อแก้ชั่วโมง (0–23)"}
            onFocus={isActivityBuffer ? undefined : beginTimeEdit}
            onChange={(event) => { if (!isActivityBuffer) setTimeDraft((prev) => ({ ...(prev || { days, hh, mm, ss }), hh: sanitizePart(event.target.value, 23) })); }}
            onKeyDown={handleTimeKeyDown}
          />
          <span className="reminder-countdown-colon">:</span>
          <input
            type="text"
            inputMode="numeric"
            className="reminder-countdown-seg"
            style={{ width: "2ch" }}
            value={shownMM}
            readOnly={isActivityBuffer}
            aria-label="นาที"
            title={isActivityBuffer ? "ปรับเวลา Buffer ได้ใน Activity Popup" : "คลิกเพื่อแก้นาที (0–59)"}
            onFocus={isActivityBuffer ? undefined : beginTimeEdit}
            onChange={(event) => { if (!isActivityBuffer) setTimeDraft((prev) => ({ ...(prev || { days, hh, mm, ss }), mm: sanitizePart(event.target.value, 59) })); }}
            onKeyDown={handleTimeKeyDown}
          />
          <span className="reminder-countdown-colon">:</span>
          <input
            type="text"
            inputMode="numeric"
            className="reminder-countdown-seg"
            style={{ width: "2ch" }}
            value={shownSS}
            readOnly={isActivityBuffer}
            aria-label="วินาที"
            title={isActivityBuffer ? "ปรับเวลา Buffer ได้ใน Activity Popup" : "คลิกเพื่อแก้วินาที (0–59)"}
            onFocus={isActivityBuffer ? undefined : beginTimeEdit}
            onChange={(event) => { if (!isActivityBuffer) setTimeDraft((prev) => ({ ...(prev || { days, hh, mm, ss }), ss: sanitizePart(event.target.value, 59) })); }}
            onKeyDown={handleTimeKeyDown}
          />
          <span className="reminder-countdown-ms">{shownMs}</span>
        </div>
        <div className="reminder-countdown-sub">{subtitle}</div>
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
                aria-label={isDue ? "เริ่มนับถอยหลังซ้ำ" : isRunning ? "หยุดชั่วคราว" : "เริ่มนับถอยหลัง"}
                title={isDue ? "เริ่มนับซ้ำ" : isRunning ? "หยุดชั่วคราว" : "เริ่มนับถอยหลัง"}
                onClick={(event) => {
                  event.stopPropagation();
                  if (timeDraft) setTimeDraft(null);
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
                  if (timeDraft) setTimeDraft(null);
                  onResetCountdown?.(reminder.id);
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
              <Hourglass size={11} aria-hidden="true" />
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
