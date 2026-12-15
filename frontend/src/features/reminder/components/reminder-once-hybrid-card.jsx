import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MAX_ROUTINE_STEPS } from "../lib/reminder-config.js";
import ReminderHybridMergePreview from "./reminder-hybrid-merge-preview.jsx";
import {
  Bell,
  BellOff,
  BellPlus,
  Calendar,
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

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

const MAX_VISIBLE_DOTS = 10;
const SNOOZE_PRESET_MINUTES = [5, 10, 15, 30];

function formatHHMM(timestamp) {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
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

/** Hybrid Once-At + Routine card (2-column span, adapted from merged_card_with_hybrid_badge.html). */
export default function ReminderOnceHybridCard({
  reminder,
  nowTick,
  groups,
  routineReminders = [],
  cardMenu,
  onFocusTimeline,
  onStartEdit,
  onToggleMenu,
  onCloseMenu,
  onMarkCompleted,
  onDelete,
  onOpenRoutinePicker,
  onDetachRoutine,
  onStartHybridRoutine,
  onAdvanceHybridStep,
  onResetHybridRoutine,
  onReorderHybridSteps,
  onInsertHybridStep,
  onToggleTelegramMute,
  onSnoozeHybrid,
  onCancelHybridSnooze,
  activeMergeDrag = null
}) {
  const [dragFromIdx, setDragFromIdx] = useState(null);
  const [dragOver, setDragOver] = useState(null);
  const [insertAtIdx, setInsertAtIdx] = useState(null);
  const [newStepLabel, setNewStepLabel] = useState("");
  const [snoozePopover, setSnoozePopover] = useState(null);
  const inputRef = useRef(null);
  const snoozePopoverRef = useRef(null);

  const steps = Array.isArray(reminder.steps) ? reminder.steps : [];
  const totalSteps = steps.length;
  const isCompleted = Boolean(reminder.completedAt);
  const isInProgress = !isCompleted && Boolean(reminder.routineStarted) && totalSteps > 0;
  const phase = isCompleted ? "completed" : (isInProgress ? "in-progress" : "waiting");

  const currentIndex = totalSteps > 0
    ? Math.min(Math.max(0, reminder.currentIndex || 0), totalSteps - 1)
    : 0;

  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const linkedRoutine = reminder.routineId
    ? routineReminders.find((item) => item.id === reminder.routineId)
    : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const muted = Boolean(reminder.telegramMuted);

  const isSnoozed = reminder.snoozedUntil === reminder.nextDueAt &&
    Number.isFinite(reminder.snoozedUntil) &&
    reminder.snoozedUntil > nowTick;
  const targetMs = isSnoozed
    ? reminder.snoozedUntil
    : (Number.isFinite(reminder.atMs) ? reminder.atMs : (Number.isFinite(reminder.nextDueAt) ? reminder.nextDueAt : null));

  const targetDate = Number.isFinite(targetMs) ? new Date(targetMs) : null;
  const monthLabel = targetDate ? THAI_MONTHS_SHORT[targetDate.getMonth()] : "--";
  const dayLabel = targetDate ? String(targetDate.getDate()) : "--";
  const timeShort = targetDate ? formatHHMM(targetMs) : "--:--";
  const originalTimeShort = Number.isFinite(reminder.atMs) ? formatHHMM(reminder.atMs) : timeShort;
  const remainingMs = !isCompleted && Number.isFinite(targetMs) ? targetMs - nowTick : null;
  const isDue = !isCompleted && remainingMs !== null && remainingMs <= 0;
  const snoozeTotalMs = isSnoozed && Number.isFinite(reminder.snoozeDurationMs) && reminder.snoozeDurationMs > 0
    ? reminder.snoozeDurationMs
    : null;
  const snoozeRemainingPct = snoozeTotalMs && remainingMs !== null
    ? Math.max(0, Math.min(100, Math.round((remainingMs / snoozeTotalMs) * 100)))
    : null;

  const completedStepsCount = phase === "completed"
    ? totalSteps
    : (phase === "in-progress" ? currentIndex : 0);
  const progressPct = totalSteps > 0
    ? Math.round((completedStepsCount / totalSteps) * 100)
    : (phase === "completed" ? 100 : 0);

  const visibleDotCount = Math.min(totalSteps, MAX_VISIBLE_DOTS);
  const dotWindowStart = totalSteps > MAX_VISIBLE_DOTS
    ? Math.max(0, Math.min(currentIndex - Math.floor(MAX_VISIBLE_DOTS / 2), totalSteps - MAX_VISIBLE_DOTS))
    : 0;

  useEffect(() => {
    if (insertAtIdx !== null) {
      inputRef.current?.focus();
    }
  }, [insertAtIdx]);

  useEffect(() => {
    if (!snoozePopover) return undefined;
    const handlePointerDown = (event) => {
      if (snoozePopoverRef.current?.contains(event.target)) return;
      setSnoozePopover(null);
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setSnoozePopover(null);
    };
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [snoozePopover]);

  const handleToggleSnoozePopover = (event) => {
    event.stopPropagation();
    if (snoozePopover) {
      setSnoozePopover(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const popoverWidth = 224;
    const popoverHeight = isSnoozed ? 112 : 76;
    const x = Math.max(8, Math.min(rect.right - popoverWidth, window.innerWidth - popoverWidth - 8));
    const preferTop = rect.top - popoverHeight - 6;
    const y = preferTop >= 8 ? preferTop : Math.min(rect.bottom + 6, window.innerHeight - popoverHeight - 8);
    setSnoozePopover({ x, y });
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

  const tgNote = muted ? " · ปิด Telegram" : "";

  let heroKicker = "เริ่มในอีก (Once-At)";
  let heroMain = formatThaiCountdown(remainingMs);
  let heroSub = `เริ่ม ${timeShort} น. · พร้อมทำ ${totalSteps} ขั้น${tgNote}`;

  if (phase === "waiting") {
    if (isSnoozed) {
      heroKicker = `Snooze Timer · เตือนเวลา ${timeShort} น.`;
      heroMain = formatSnoozeClock(remainingMs);
      heroSub = `เวลาเดิม ${originalTimeShort} น. · พร้อมทำ ${totalSteps} ขั้น${tgNote}`;
    } else if (isDue) {
      heroKicker = "ถึงเวลาเริ่มแล้ว (Once-At)";
      heroMain = "พร้อมเริ่มทำ";
      heroSub = `กำหนด ${timeShort} น. · ${totalSteps} ขั้นตอน${tgNote}`;
    } else if (!reminder.enabled) {
      heroKicker = "หยุดชั่วคราว (Once-At)";
    }
  } else if (phase === "in-progress") {
    heroKicker = `ขั้นที่ ${currentIndex + 1} จาก ${totalSteps}`;
    heroMain = steps[currentIndex] || reminder.title;
    heroSub = muted
      ? `เริ่มแล้ว ${timeShort} น. · ปิด Telegram`
      : `เริ่มแล้ว ${timeShort} น. · เหลือ ${totalSteps - currentIndex} ขั้น`;
  } else {
    heroKicker = "สถานะ Routine";
    heroMain = "เสร็จสิ้น ✓";
    heroSub = `ทำครบทั้ง ${totalSteps} ขั้นตอนแล้ว`;
  }

  const handleEditTrigger = () => onStartEdit(reminder);
  const isMergeEligible = Boolean(
    activeMergeDrag?.sourceKind === "routine" &&
    !isCompleted &&
    activeMergeDrag.sourceId !== reminder.routineId
  );
  const isMergeHovered = isMergeEligible && activeMergeDrag.hoveredTargetId === reminder.id;

  if (isMergeHovered) {
    return (
      <ReminderHybridMergePreview
        onceReminder={reminder}
        routineReminder={activeMergeDrag.sourceReminder}
        groups={groups}
        isSwap
        targetKind="once"
        targetId={reminder.id}
      />
    );
  }

  return (
    <article
      data-merge-target-kind={!isCompleted && activeMergeDrag?.sourceId !== reminder.routineId ? "once" : undefined}
      data-merge-target-id={!isCompleted && activeMergeDrag?.sourceId !== reminder.routineId ? reminder.id : undefined}
      className={`reminder-card reminder-card--once-hybrid hybrid-card${!reminder.enabled && !isCompleted ? " is-paused" : ""}${isMenuOpen ? " menu-open" : ""}${isMergeEligible ? " is-merge-drop-candidate" : ""}`}
      data-phase={phase}
    >
      <button
        type="button"
        className="stub"
        onClick={() => onFocusTimeline(reminder)}
        title="เลื่อน Timeline มาที่เวลาของ Reminder"
        aria-label={`เลื่อน Timeline มาที่ ${reminder.title}`}
      >
        <span className="stub-month">{monthLabel}</span>
        <span className="stub-day">{dayLabel}</span>
        <span className="stub-time">{timeShort}</span>
        <span className="stub-state">
          {phase === "waiting" && (
            isSnoozed ? (
              <>
                <span className="pulse-dot" aria-hidden="true" />
                <span>Snooze</span>
              </>
            ) : (
              <>
                <Clock size={10} aria-hidden="true" />
                <span>{isDue ? "ถึงเวลา" : "รอเริ่ม"}</span>
              </>
            )
          )}
          {phase === "in-progress" && (
            <>
              <span className="pulse-dot" aria-hidden="true" />
              <span>กำลังทำ</span>
            </>
          )}
          {phase === "completed" && (
            <>
              <Check size={10} aria-hidden="true" />
              <span>ครบแล้ว</span>
            </>
          )}
        </span>
      </button>

      <div className="hybrid-body">
        {/* Left half: Once-At info */}
        <div className="pane-left">
          <div className="head-row">
            <span
              className="hybrid-badge"
              title={linkedRoutine ? `ครั้งเดียว + กิจวัตร (${linkedRoutine.title})` : "ครั้งเดียว"}
            >
              <Calendar size={11} className="ic-once" aria-hidden="true" />
            </span>
            <button
              type="button"
              className="card-title"
              onClick={handleEditTrigger}
              title={`แก้ไข: ${reminder.title}`}
            >
              {reminder.title}
            </button>
          </div>

          <div
            className={`hero-box${phase === "waiting" && isSnoozed ? " is-snooze-timer" : ""}`}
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
            <span className="hero-kicker">{heroKicker}</span>
            <span className={`hero-main${phase === "waiting" && isSnoozed ? " is-mono" : ""}`} title={heroMain}>{heroMain}</span>
            {phase === "waiting" && snoozeRemainingPct !== null && (
              <div className="hybrid-snooze-track" aria-hidden="true">
                <div className="hybrid-snooze-fill" style={{ width: `${snoozeRemainingPct}%` }} />
              </div>
            )}
            <span className="hero-sub" title={heroSub}>{heroSub}</span>
          </div>

          <div className="left-footer">
            <span
              className="group-indicator"
              title={group ? `กลุ่ม: ${group.name}` : (linkedRoutine ? `Routine: ${linkedRoutine.title}` : "Hybrid Routine")}
            >
              <span
                className="group-indicator-dot"
                style={group?.color ? { background: group.color } : undefined}
                aria-hidden="true"
              />
              <span className="group-indicator-name">
                {group ? group.name : (linkedRoutine ? linkedRoutine.title : "Hybrid Routine")}
              </span>
            </span>

            <div className="left-actions">
              {phase !== "completed" && (
                <button
                  type="button"
                  className={`tiny-icon-btn${isSnoozed ? " is-active" : ""}`}
                  onClick={handleToggleSnoozePopover}
                  aria-haspopup="true"
                  aria-expanded={Boolean(snoozePopover)}
                  title={isSnoozed
                    ? `Snooze Timer เหลือ ${formatSnoozeClock(remainingMs)} (คลิกเพื่อเพิ่มเวลาหรือยกเลิก)`
                    : "ตั้ง Snooze Timer เลื่อนเตือนชั่วคราว"}
                  aria-label="ตั้ง Snooze Timer"
                >
                  <BellPlus size={12} aria-hidden="true" />
                </button>
              )}

              {snoozePopover && createPortal(
                <div
                  ref={snoozePopoverRef}
                  className="hybrid-snooze-popover"
                  role="dialog"
                  aria-label="ตั้งเวลา Snooze Timer"
                  onPointerDown={(event) => event.stopPropagation()}
                  style={{ left: `${snoozePopover.x}px`, top: `${snoozePopover.y}px` }}
                >
                  <div className="hybrid-snooze-popover-head">
                    <span className="hybrid-snooze-popover-title">
                      <Clock size={12} aria-hidden="true" />
                      <span>{isSnoozed ? `Snooze เหลือ ${formatSnoozeClock(remainingMs)}` : "Snooze Timer"}</span>
                    </span>
                  </div>
                  <div className="hybrid-snooze-presets">
                    {SNOOZE_PRESET_MINUTES.map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        className="hybrid-snooze-preset-btn"
                        onClick={() => {
                          onSnoozeHybrid(reminder.id, mins);
                          setSnoozePopover(null);
                        }}
                      >
                        +{mins} น.
                      </button>
                    ))}
                  </div>
                  {isSnoozed && onCancelHybridSnooze && (
                    <button
                      type="button"
                      className="hybrid-snooze-cancel-btn"
                      onClick={() => {
                        onCancelHybridSnooze(reminder.id);
                        setSnoozePopover(null);
                      }}
                    >
                      ยกเลิก Snooze Timer
                    </button>
                  )}
                </div>,
                document.body
              )}

              {phase !== "completed" && (
                <button
                  type="button"
                  className={`tiny-icon-btn${muted ? " is-muted" : ""}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleTelegramMute(reminder.id);
                  }}
                  aria-pressed={muted}
                  aria-label={muted ? "เปิดเสียงแจ้งเตือนผ่าน Telegram" : "ปิดเสียงแจ้งเตือนผ่าน Telegram"}
                  title={muted
                    ? "ปิดแจ้งเตือนผ่าน Telegram อยู่ (Reminder และป้ายบน Timeline ยังทำงานปกติ)"
                    : "ปิดแจ้งเตือนผ่าน Telegram (ไม่กระทบ Reminder และป้ายบน Timeline)"}
                >
                  {muted ? <BellOff size={12} aria-hidden="true" /> : <Bell size={12} aria-hidden="true" />}
                </button>
              )}

              <button
                type="button"
                className="hybrid-menu-btn"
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
                    ✏️ แก้ไข
                  </button>
                  <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onOpenRoutinePicker(reminder.id); }}>
                    📋 เปลี่ยน Routine Reminder
                  </button>
                  <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onDetachRoutine(reminder.id); }}>
                    ✂️ แยก Routine ออก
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

        {/* Right half: Routine checklist */}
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
            {totalSteps === 0 ? (
              <div className="hybrid-steps-empty">
                ยังไม่มีขั้นตอน — กด + เพื่อเพิ่ม
              </div>
            ) : (
              steps.map((stepLabel, idx) => {
                const stepState = phase === "completed"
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
                    <button
                      type="button"
                      className="step-insert-btn"
                      title={totalSteps >= MAX_ROUTINE_STEPS
                        ? `ครบจำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอนแล้ว`
                        : "แทรกขั้นตอนต่อจากขั้นนี้"}
                      aria-label={`แทรกขั้นตอนต่อจาก ${stepLabel}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        handleOpenInsert(idx + 1);
                      }}
                    >
                      +
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {insertAtIdx !== null ? (
            <form className="hybrid-inline-add-step" onSubmit={handleSubmitInsert}>
              <input
                ref={inputRef}
                type="text"
                className="hybrid-inline-add-input"
                value={newStepLabel}
                onChange={(event) => setNewStepLabel(event.target.value)}
                placeholder={`เพิ่มที่ขั้นที่ ${Math.min(insertAtIdx, totalSteps) + 1}...`}
                maxLength={200}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.stopPropagation();
                    handleCloseInsert();
                  }
                }}
              />
              <button type="submit" className="hybrid-inline-add-submit" title="เพิ่มขั้นตอน">
                <Plus size={12} aria-hidden="true" />
              </button>
              <button type="button" className="hybrid-inline-add-cancel" onClick={handleCloseInsert} title="ยกเลิก">
                <X size={12} aria-hidden="true" />
              </button>
            </form>
          ) : (
            <div className="right-footer">
              <div className="step-dots" aria-hidden="true">
                {Array.from({ length: visibleDotCount }, (_, offset) => {
                  const stepIdx = dotWindowStart + offset;
                  const cls = phase === "completed" || (phase === "in-progress" && stepIdx < currentIndex)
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
              )}

              {phase === "completed" && (
                <button
                  type="button"
                  className="cta-btn"
                  onClick={(event) => {
                    event.stopPropagation();
                    onResetHybridRoutine(reminder.id);
                  }}
                >
                  <RotateCcw size={11} aria-hidden="true" />
                  <span>รีเซ็ต</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {isCompleted && (
        <div className="reminder-once-stamp" aria-hidden="true">
          เสร็จสิ้น ✓
        </div>
      )}
    </article>
  );
}
