import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_ROUTINE_STEPS, getCozyReminderRoom } from "../lib/reminder-config.js";
import { isCozyDeskLocalhostAllowed } from "../../../shared/lib/cozy-availability.js";
import { getUpcomingDueAt } from "../lib/reminder-upcoming-time.js";
import ReminderHybridMergePreview from "./reminder-hybrid-merge-preview.jsx";
import {
  Bell,
  BellOff,
  BookText,
  CalendarSync,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  GripVertical,
  ListChecks,
  MoreVertical,
  Play,
  Plus,
  RotateCcw,
  X
} from "lucide-react";

const THAI_WEEKDAY_THIS = [
  "อาทิตย์นี้",
  "จันทร์นี้",
  "อังคารนี้",
  "พุธนี้",
  "พฤหัสนี้",
  "ศุกร์นี้",
  "เสาร์นี้"
];

const MAX_VISIBLE_DOTS = 10;
const SNOOZE_PRESET_MINUTES = [5, 10, 15, 30];

function formatHHMM(timestamp) {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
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

function formatSnoozeClock(remainingMs) {
  const totalSeconds = Math.max(0, Math.ceil((remainingMs || 0) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatThaiCountdown(remainingMs) {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return "ถึงเวลาแล้ว";
  const totalMinutes = Math.max(1, Math.ceil(remainingMs / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) {
    return hours > 0 ? `${days} วัน ${hours} ชม.` : `${days} วัน`;
  }
  if (hours > 0) {
    return minutes > 0 ? `${hours} ชม. ${minutes} น.` : `${hours} ชม.`;
  }
  return `${minutes} น.`;
}

/** Hybrid Weekly + Routine card (Calendar silhouette, 2-column span × 232px). */
export default function ReminderWeeklyHybridCard({
  reminder,
  nowTick,
  t,
  groups,
  routineReminders = [],
  daysOfWeek = [],
  cardMenu,
  onFocusTimeline,
  onStartEdit,
  onToggleReminder,
  onToggleWeeklyDay,
  onToggleMenu,
  onCloseMenu,
  onDelete,
  onOpenRoutinePicker,
  onDetachRoutine,
  onStartHybridRoutine,
  onAdvanceHybridStep,
  onResetHybridRoutine,
  onReorderHybridSteps,
  onInsertHybridStep,
  onRemoveHybridStep,
  onToggleTelegramMute,
  onSnoozeHybrid,
  onCancelHybridSnooze,
  activeMergeDrag = null
}) {
  const [dragFromIdx, setDragFromIdx] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [insertAtIdx, setInsertAtIdx] = useState(null);
  const [newStepLabel, setNewStepLabel] = useState("");
  const [cardNotice, setCardNotice] = useState("");
  const inputRef = useRef(null);
  const noticeTimerRef = useRef(null);

  const steps = Array.isArray(reminder.steps) ? reminder.steps : [];
  const totalSteps = steps.length;
  const isRoundDone = Boolean(reminder.routineStarted) && totalSteps > 0 && (reminder.currentIndex || 0) >= totalSteps;
  const isInProgress = !isRoundDone && Boolean(reminder.routineStarted) && totalSteps > 0;
  const phase = isRoundDone ? "round-done" : (isInProgress ? "in-progress" : "waiting");

  const currentIndex = totalSteps > 0
    ? Math.min(Math.max(0, reminder.currentIndex || 0), totalSteps - 1)
    : 0;

  const completionCount = Number.isInteger(reminder.completionCount) ? reminder.completionCount : 0;
  const cozyRoom = isCozyDeskLocalhostAllowed() ? getCozyReminderRoom(reminder.cozyRoom) : null;
  const linkedRoutine = reminder.routineId
    ? routineReminders.find((item) => item.id === reminder.routineId)
    : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const muted = Boolean(reminder.telegramMuted);

  const isSnoozed = reminder.snoozedUntil === reminder.nextDueAt &&
    Number.isFinite(reminder.snoozedUntil) &&
    reminder.snoozedUntil > nowTick;
  const upcomingDueAt = getUpcomingDueAt(reminder, nowTick);
  const targetMs = isSnoozed
    ? reminder.snoozedUntil
    : (Number.isFinite(reminder.nextDueAt) ? reminder.nextDueAt : upcomingDueAt);
  const remainingMs = Number.isFinite(targetMs) ? targetMs - nowTick : null;
  const isDue = Boolean(reminder.enabled) && !isRoundDone && remainingMs !== null && remainingMs <= 0;

  const clockLabel = Number.isFinite(targetMs)
    ? formatHHMM(targetMs)
    : (reminder.time || reminder.times?.[0] || "--:--");
  const originalTimeShort = reminder.time || reminder.times?.[0] || clockLabel;

  const snoozeTotalMs = isSnoozed && Number.isFinite(reminder.snoozeDurationMs) && reminder.snoozeDurationMs > 0
    ? reminder.snoozeDurationMs
    : null;
  const snoozeRemainingPct = snoozeTotalMs && remainingMs !== null
    ? Math.max(0, Math.min(100, Math.round((remainingMs / snoozeTotalMs) * 100)))
    : null;

  const completedStepsCount = phase === "round-done"
    ? totalSteps
    : (phase === "in-progress" ? currentIndex : 0);
  const progressPct = totalSteps > 0
    ? Math.round((completedStepsCount / totalSteps) * 100)
    : (phase === "round-done" ? 100 : 0);

  const visibleDotCount = Math.min(totalSteps, MAX_VISIBLE_DOTS);
  const dotWindowStart = totalSteps > MAX_VISIBLE_DOTS
    ? Math.max(0, Math.min(currentIndex - Math.floor(MAX_VISIBLE_DOTS / 2), totalSteps - MAX_VISIBLE_DOTS))
    : 0;
  const todayDayVal = new Date(nowTick).getDay();

  useEffect(() => {
    if (insertAtIdx !== null) {
      inputRef.current?.focus();
      inputRef.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [insertAtIdx]);

  useEffect(() => () => {
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
  }, []);

  const showCardNotice = (message) => {
    setCardNotice(message);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setCardNotice("");
      noticeTimerRef.current = null;
    }, 2000);
  };

  const handleOpenInsert = (index) => {
    if (totalSteps >= MAX_ROUTINE_STEPS) {
      window.alert(`Routine จำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอนแล้ว ไม่สามารถเพิ่มขั้นตอนได้อีก`);
      return;
    }
    setInsertAtIdx(index);
    setNewStepLabel("");
  };

  const handleCloseInsert = () => {
    setInsertAtIdx(null);
    setNewStepLabel("");
  };

  const handleSubmitInsert = (event) => {
    event.preventDefault();
    const trimmed = newStepLabel.trim();
    if (!trimmed) return;
    onInsertHybridStep(reminder.id, insertAtIdx ?? totalSteps, trimmed);
    handleCloseInsert();
  };

  const dayPrefix = Number.isFinite(targetMs) ? formatWeeklyDayPrefix(targetMs, nowTick) : "";
  const showInlineSnooze = !isRoundDone && (isDue || isSnoozed);

  let heroKicker = dayPrefix ? `${dayPrefix} · เริ่มในอีก` : "เริ่มในอีก";
  let heroMain = formatThaiCountdown(remainingMs);
  let heroSub = `วนซ้ำรายสัปดาห์ · ${totalSteps} ขั้น${muted ? " · ปิด Telegram" : ""}`;

  if (phase === "waiting") {
    if (isSnoozed) {
      heroKicker = `เลื่อนถึง ${clockLabel}`;
      heroMain = formatSnoozeClock(remainingMs);
      heroSub = `เดิม ${originalTimeShort} น.${muted ? " · ปิด Telegram" : ""}`;
    } else if (isDue) {
      heroKicker = dayPrefix ? `ถึงเวลาแล้ว · ${dayPrefix}` : "ถึงเวลาแล้ว";
      heroMain = "พร้อมเริ่ม Routine";
      heroSub = `${clockLabel} น. · ${totalSteps} ขั้น${muted ? " · ปิด Telegram" : ""}`;
    } else if (!reminder.enabled) {
      heroKicker = "พักไว้ชั่วคราว";
      heroMain = "ปิดแจ้งเตือนอยู่";
    } else if (!Array.isArray(reminder.days) || reminder.days.length === 0) {
      heroKicker = "ยังไม่ได้เลือกวัน";
      heroMain = "เลือกวันด้านล่าง";
    }
  } else if (phase === "in-progress") {
    heroKicker = `ขั้น ${currentIndex + 1}/${totalSteps}`;
    heroMain = steps[currentIndex] || reminder.title;
    heroSub = `เหลือ ${totalSteps - currentIndex} ขั้น${muted ? " · ปิด Telegram" : ""}`;
  } else {
    heroKicker = `ทำครบ ${completionCount} รอบสะสม`;
    heroMain = dayPrefix ? `รอบถัดไป ${dayPrefix}` : "ครบรอบวันนี้ ✓";
    heroSub = `${clockLabel} น. (วนซ้ำรายสัปดาห์)${muted ? " · ปิด Telegram" : ""}`;
  }

  const handleEditTrigger = () => onStartEdit(reminder);
  const isMergeEligible = Boolean(
    activeMergeDrag?.sourceKind === "routine" &&
    activeMergeDrag.sourceId !== reminder.routineId
  );
  const isMergeHovered = isMergeEligible && activeMergeDrag.hoveredTargetId === reminder.id;

  if (isMergeHovered) {
    return (
      <ReminderHybridMergePreview
        weeklyReminder={reminder}
        routineReminder={activeMergeDrag.sourceReminder}
        groups={groups}
        daysOfWeek={daysOfWeek}
        t={t}
        isSwap
        targetKind="weekly"
        targetId={reminder.id}
      />
    );
  }

  return (
    <article
      data-merge-target-kind={activeMergeDrag?.sourceId !== reminder.routineId ? "weekly" : undefined}
      data-merge-target-id={activeMergeDrag?.sourceId !== reminder.routineId ? reminder.id : undefined}
      className={`reminder-card reminder-card--weekly-hybrid cal-hybrid-card${!reminder.enabled ? " is-paused" : ""}${isMenuOpen ? " menu-open" : ""}${isMergeEligible ? " is-merge-drop-candidate" : ""}`}
      data-phase={phase}
      data-snoozed={String(isSnoozed)}
    >
      {/* Top Calendar Header Bar */}
      <header className="cal-header">
        <div className="cal-rings" aria-hidden="true">
          <span className="cal-ring" />
          <span className="cal-ring" />
        </div>

        <div className="cal-header-left">
          <button
            type="button"
            className="cal-icon-btn"
            onClick={() => onFocusTimeline(reminder)}
            title="เลื่อน Timeline มาที่เวลาของ Reminder"
            aria-label={`เลื่อน Timeline มาที่ ${reminder.title}`}
          >
            <CalendarSync size={13} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="card-title"
            onClick={handleEditTrigger}
            title={`แก้ไข: ${reminder.title}`}
          >
            {reminder.title}
          </button>
          <span
            className="hybrid-badge"
            title={linkedRoutine ? `รายสัปดาห์ + กิจวัตร (${linkedRoutine.title})` : "รายสัปดาห์ + กิจวัตร"}
          >
            <CalendarSync size={10} aria-hidden="true" />
            <span className="ic-plus">+</span>
            <ListChecks size={10} aria-hidden="true" />
          </span>
        </div>

        <div className="cal-header-right">
          <span className="rounds-pill" title={`ทำครบแล้ว ${completionCount} รอบ`}>
            {completionCount} รอบ
          </span>
          <span className="status-pill">
            {phase === "waiting" && (
              isSnoozed ? (
                <>
                  <span className="pulse-dot" aria-hidden="true" />
                  <span>Snooze</span>
                </>
              ) : (
                <>
                  <Clock size={10} aria-hidden="true" />
                  <span>{!reminder.enabled ? "พักไว้" : isDue ? "ถึงเวลา" : "รอเริ่ม"}</span>
                </>
              )
            )}
            {phase === "in-progress" && (
              <>
                <span className="pulse-dot" aria-hidden="true" />
                <span>กำลังทำ</span>
              </>
            )}
            {phase === "round-done" && (
              <>
                <Check size={10} aria-hidden="true" />
                <span>ครบแล้ว</span>
              </>
            )}
          </span>
        </div>
      </header>

      {/* Calendar Page 2-Column Body */}
      <div className="cal-body">
        {/* Left Column: Weekly Schedule + 7-Day Calendar Row */}
        <div className="pane-left">
          <div className="hero-stack">
            <div
              className={`hero-box${showInlineSnooze ? " is-compact" : ""}${phase === "waiting" && isSnoozed ? " is-snooze-timer" : ""}`}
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
              <div className="hero-top-line">
                <span className="hero-kicker">{heroKicker}</span>
                <span className="hero-clock-badge">{clockLabel}</span>
              </div>
              <span
                className={`hero-main${phase === "waiting" && isSnoozed ? " is-mono" : ""}`}
                title={heroMain}
              >
                {heroMain}
              </span>
              {phase === "waiting" && snoozeRemainingPct !== null && (
                <div className="hybrid-snooze-track" aria-hidden="true">
                  <div className="hybrid-snooze-fill" style={{ width: `${snoozeRemainingPct}%` }} />
                </div>
              )}
              <span className="hero-sub" title={heroSub}>{heroSub}</span>
            </div>

            {showInlineSnooze && (
              <div className="hybrid-snooze-bar" role="group" aria-label="เลื่อนเวลา Snooze Timer">
                {SNOOZE_PRESET_MINUTES.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    className="hybrid-snooze-preset-btn"
                    onClick={(event) => {
                      event.stopPropagation();
                      onSnoozeHybrid(reminder.id, mins);
                    }}
                  >
                    +{mins}น.
                  </button>
                ))}
                {isSnoozed && onCancelHybridSnooze && (
                  <button
                    type="button"
                    className="hybrid-snooze-cancel-btn"
                    title="ยกเลิก Snooze Timer"
                    aria-label="ยกเลิก Snooze Timer"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCancelHybridSnooze(reminder.id);
                    }}
                  >
                    <X size={11} aria-hidden="true" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="cal-week-grid" role="group" aria-label={t?.("reminder.weeklyDays") || "เลือกวันในสัปดาห์"}>
            {daysOfWeek.map((day) => {
              const isSelected = Boolean(reminder.days?.includes(day.value));
              const isToday = day.value === todayDayVal;
              return (
                <button
                  key={day.value}
                  type="button"
                  className={`day-cell${isSelected ? " is-on" : ""}${isToday ? " is-today" : ""}`}
                  aria-pressed={isSelected}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleWeeklyDay?.(reminder.id, day.value);
                  }}
                >
                  {t ? t(day.labelKey) : day.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="left-footer">
            <div className="meta-left">
              {cozyRoom && (
                <span className="cozy-pill" title={`แจ้งเตือนบนสมุดบันทึกใน${cozyRoom.label}`}>
                  <BookText size={10} aria-hidden="true" />
                  <span>{cozyRoom.label}</span>
                </span>
              )}
            </div>

            <div className="left-actions">
              <button
                type="button"
                className={`tiny-icon-btn${muted ? " is-muted" : ""}`}
                onClick={(event) => {
                  event.stopPropagation();
                  const nextMuted = !muted;
                  onToggleTelegramMute(reminder.id);
                  showCardNotice(
                    nextMuted ? "ปิดการแจ้งเตือน Telegram แล้ว" : "เปิดการแจ้งเตือน Telegram แล้ว"
                  );
                }}
                aria-pressed={muted}
                aria-label={muted ? "เปิดเสียงแจ้งเตือนผ่าน Telegram" : "ปิดเสียงแจ้งเตือนผ่าน Telegram"}
                title={muted
                  ? "ปิดแจ้งเตือนผ่าน Telegram อยู่ (Reminder และป้ายบน Timeline ยังทำงานปกติ)"
                  : "ปิดแจ้งเตือนผ่าน Telegram (ไม่กระทบ Reminder และป้ายบน Timeline)"}
              >
                {muted ? <BellOff size={12} aria-hidden="true" /> : <Bell size={12} aria-hidden="true" />}
              </button>

              <button
                type="button"
                className="tiny-icon-btn"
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
                  <label
                    className="card-dropdown-toggle-row"
                    title="เปิดหรือปิดการแจ้งเตือน"
                    onClick={(event) => event.stopPropagation()}
                  >
                    <span>เปิดการแจ้งเตือน</span>
                    <span className="cal-menu-switch">
                      <input
                        type="checkbox"
                        checked={Boolean(reminder.enabled)}
                        onChange={() => {
                          const nextEnabled = !reminder.enabled;
                          onToggleReminder(reminder.id);
                          showCardNotice(nextEnabled ? "เปิดการแจ้งเตือนรายสัปดาห์แล้ว" : "พักการแจ้งเตือนชั่วคราว");
                        }}
                      />
                      <span className="cal-menu-switch-track" />
                      <span className="cal-menu-switch-thumb" />
                    </span>
                  </label>
                  <div className="card-dropdown-divider" aria-hidden="true" />
                  <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onStartEdit(reminder); }}>
                    ✏️ แก้ไข
                  </button>
                  <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onOpenRoutinePicker(reminder.id); }}>
                    📋 เปลี่ยน Routine Reminder
                  </button>
                  <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onDetachRoutine(reminder.id); }}>
                    ✂️ แยก Routine ออก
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

        {/* Right Column: Routine Checklist (exact match to ReminderOnceHybridCard) */}
        <div className="pane-right">
          <div className="right-head">
            <span className="right-title" title={linkedRoutine?.title || "ขั้นตอน Routine"}>
              <ListChecks size={12} aria-hidden="true" />
              <span>{linkedRoutine ? linkedRoutine.title : "ขั้นตอน Routine"}</span>
            </span>
            <div className="right-head-meta">
              <span className="right-progress-text">{completedStepsCount}/{totalSteps}</span>
            </div>
          </div>

          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${progressPct}%` }} />
          </div>

          <div className={`steps-list${dragFromIdx !== null ? " is-dragging-active" : ""}`}>
            {steps.map((stepLabel, idx) => {
              const stepState = phase === "round-done"
                ? "done"
                : phase === "in-progress"
                  ? (idx < currentIndex ? "done" : idx === currentIndex ? "current" : "todo")
                  : "todo";
              const isDragging = dragFromIdx === idx;
              const isOverTop = dragOver?.idx === idx && dragOver.position === "top";
              const isOverBottom = dragOver?.idx === idx && dragOver.position === "bottom";

              return (
                <div
                  key={`${idx}-${stepLabel}`}
                  className={`step-item${stepState === "current" ? " is-current" : ""}${stepState === "done" ? " is-done" : ""}${isDragging ? " is-dragging" : ""}${isOverTop ? " is-drag-over-top" : ""}${isOverBottom ? " is-drag-over-bottom" : ""}`}
                  draggable
                  onDragStart={(event) => {
                    setDragFromIdx(idx);
                    event.dataTransfer.effectAllowed = "move";
                    event.dataTransfer.setData("text/plain", String(idx));
                  }}
                  onDragOver={(event) => {
                    if (dragFromIdx === null || dragFromIdx === idx) return;
                    event.preventDefault();
                    const rect = event.currentTarget.getBoundingClientRect();
                    const position = event.clientY < rect.top + rect.height / 2 ? "top" : "bottom";
                    setDragOver({ idx, position });
                  }}
                  onDragLeave={() => {
                    setDragOver((prev) => (prev?.idx === idx ? null : prev));
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragFromIdx === null || dragFromIdx === idx) {
                      setDragFromIdx(null);
                      setDragOver(null);
                      return;
                    }
                    const rect = event.currentTarget.getBoundingClientRect();
                    const insertBefore = event.clientY < rect.top + rect.height / 2;
                    const toIndex = idx + (insertBefore ? 0 : 1);
                    onReorderHybridSteps(reminder.id, dragFromIdx, toIndex);
                    setDragFromIdx(null);
                    setDragOver(null);
                  }}
                  onDragEnd={() => {
                    setDragFromIdx(null);
                    setDragOver(null);
                  }}
                  onClick={() => {
                    if (phase !== "in-progress") return;
                    if (idx === currentIndex) onAdvanceHybridStep(reminder.id);
                    else if (idx < currentIndex) onAdvanceHybridStep(reminder.id, idx);
                  }}
                >
                  <GripVertical size={11} className="step-grip" aria-hidden="true" />
                  {stepState === "done" ? (
                    <CheckCircle2 size={12} className="step-icon-done" aria-hidden="true" />
                  ) : stepState === "current" ? (
                    <Play size={10} className="step-icon-current" fill="currentColor" aria-hidden="true" />
                  ) : (
                    <Circle size={12} className="step-icon-todo" aria-hidden="true" />
                  )}
                  <span className="step-item-label" title={stepLabel}>
                    {phase === "waiting" ? `${idx + 1}. ${stepLabel}` : stepLabel}
                  </span>
                  {stepState === "current" && (
                    <span className="step-now-dot">ตอนนี้</span>
                  )}
                  {onRemoveHybridStep && (
                    <button
                      type="button"
                      className="step-delete-btn"
                      title={`ลบขั้นตอน "${stepLabel}"`}
                      aria-label={`ลบขั้นตอน ${stepLabel}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onRemoveHybridStep(reminder.id, idx);
                      }}
                    >
                      <X size={10} aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
            {insertAtIdx !== null && (
              <form
                className="hybrid-inline-add-step"
                onSubmit={handleSubmitInsert}
                onClick={(event) => event.stopPropagation()}
              >
                <input
                  ref={inputRef}
                  type="text"
                  className="hybrid-inline-add-input"
                  value={newStepLabel}
                  onChange={(event) => setNewStepLabel(event.target.value)}
                  placeholder={`เพิ่มขั้นตอนที่ ${Math.min(insertAtIdx, totalSteps) + 1}...`}
                  maxLength={200}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      event.stopPropagation();
                      handleCloseInsert();
                    }
                  }}
                />
                <button type="submit" className="hybrid-inline-add-submit" title="เพิ่มขั้นตอน" aria-label="เพิ่มขั้นตอน">
                  <Plus size={12} aria-hidden="true" />
                </button>
                <button type="button" className="hybrid-inline-add-cancel" onClick={handleCloseInsert} title="ยกเลิก" aria-label="ยกเลิก">
                  <X size={12} aria-hidden="true" />
                </button>
              </form>
            )}
            <button
              type="button"
              className="steps-list-add-btn"
              onClick={(event) => {
                event.stopPropagation();
                if (insertAtIdx !== null) {
                  inputRef.current?.focus();
                } else {
                  handleOpenInsert(totalSteps);
                }
              }}
              title={totalSteps >= MAX_ROUTINE_STEPS
                ? `ครบจำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอนแล้ว`
                : "เพิ่มขั้นตอนใหม่"}
            >
              <Plus size={11} aria-hidden="true" />
              <span>เพิ่มขั้นตอน</span>
            </button>
          </div>

          <div className="right-footer">
            <div className="step-dots" aria-hidden="true">
              {Array.from({ length: visibleDotCount }, (_, offset) => {
                const stepIdx = dotWindowStart + offset;
                const cls = phase === "round-done" || (phase === "in-progress" && stepIdx < currentIndex)
                  ? "step-dot is-done"
                  : (phase === "in-progress" && stepIdx === currentIndex ? "step-dot is-current" : "step-dot");
                return <span key={stepIdx} className={cls} />;
              })}
            </div>

            {phase === "waiting" && (
              <button
                type="button"
                className="cta-btn"
                disabled={totalSteps === 0}
                onClick={(event) => {
                  event.stopPropagation();
                  onStartHybridRoutine(reminder.id);
                }}
              >
                <Play size={11} fill="currentColor" aria-hidden="true" />
                <span>เริ่มทำ</span>
              </button>
            )}

            {phase === "in-progress" && (
              <div className="right-cta-group">
                <button
                  type="button"
                  className="cta-reset-btn"
                  title="กลับเข้าสู่โหมดรอ"
                  aria-label="กลับเข้าสู่โหมดรอ"
                  onClick={(event) => {
                    event.stopPropagation();
                    onResetHybridRoutine(reminder.id);
                  }}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="cta-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    onAdvanceHybridStep(reminder.id);
                  }}
                >
                  <Check size={12} aria-hidden="true" />
                  <span>ทำขั้นนี้แล้ว</span>
                </button>
              </div>
            )}

            {phase === "round-done" && (
              <button
                type="button"
                className="cta-btn"
                title="เริ่มรอบถัดไป"
                onClick={(event) => {
                  event.stopPropagation();
                  onResetHybridRoutine(reminder.id);
                }}
              >
                <RotateCcw size={11} aria-hidden="true" />
                <span>รอบถัดไป</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {isRoundDone && (
        <div className="weekly-round-stamp" aria-hidden="true">
          ครบรอบวันนี้ ✓
        </div>
      )}

      {cardNotice && (
        <div className="hybrid-card-notice" role="status" aria-live="polite">
          {cardNotice}
        </div>
      )}
    </article>
  );
}
