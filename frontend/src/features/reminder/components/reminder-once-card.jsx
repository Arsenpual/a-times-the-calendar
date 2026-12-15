import { createPortal } from "react-dom";
import { MoreVertical } from "lucide-react";
import ReminderHybridMergePreview from "./reminder-hybrid-merge-preview.jsx";

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

const THAI_WEEKDAYS = [
  "อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"
];

function formatHHMM(timestamp) {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function splitRemainingDHM(remainingMs) {
  const totalMinutes = Math.max(0, Math.ceil(remainingMs / 60_000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  return {
    days: String(days),
    hours: String(hours).padStart(2, "0"),
    minutes: String(minutes).padStart(2, "0")
  };
}

function getOnceStatus(reminder, targetMs, nowTick) {
  if (reminder.completedAt) return { label: "completed", tone: "completed" };
  if (!reminder.enabled) return { label: "paused", tone: "paused" };
  if (Number.isFinite(targetMs) && targetMs <= nowTick) return { label: "due", tone: "due" };
  return { label: "waiting", tone: "waiting" };
}

/** Ticket-stub hybrid card layout for Once-At reminders (adapted from onetime-card-hybrid.html). */
export default function ReminderOnceCard({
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
  onMarkCompleted,
  onDelete,
  onOpenRoutinePicker,
  onStartMergeDrag,
  activeMergeDrag = null,
  consumeJustDragged
}) {
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const isCompleted = Boolean(reminder.completedAt);

  const isSnoozed = reminder.snoozedUntil === reminder.nextDueAt &&
    Number.isFinite(reminder.snoozedUntil) &&
    reminder.snoozedUntil > nowTick;
  const targetMs = isSnoozed
    ? reminder.snoozedUntil
    : (Number.isFinite(reminder.atMs) ? reminder.atMs : (Number.isFinite(reminder.nextDueAt) ? reminder.nextDueAt : null));

  const targetDate = Number.isFinite(targetMs) ? new Date(targetMs) : null;
  const monthLabel = targetDate ? THAI_MONTHS_SHORT[targetDate.getMonth()] : "--";
  const dayLabel = targetDate ? String(targetDate.getDate()) : "--";
  const weekdayLabel = targetDate ? THAI_WEEKDAYS[targetDate.getDay()] : "";
  const timeLabel = targetDate ? `${formatHHMM(targetMs)} น.` : "--:--";

  const status = getOnceStatus(reminder, targetMs, nowTick);
  const remainingMs = !isCompleted && Number.isFinite(targetMs) ? targetMs - nowTick : null;
  const showCountdown = !isCompleted && remainingMs !== null && remainingMs > 0;
  const dhm = showCountdown ? splitRemainingDHM(remainingMs) : null;

  const isDraggingOnce = activeMergeDrag?.sourceKind === "once" && activeMergeDrag.sourceId === reminder.id;
  const isMergeEligible = Boolean(activeMergeDrag?.sourceKind === "routine" && !isCompleted);
  const isMergeHovered = isMergeEligible && activeMergeDrag.hoveredTargetId === reminder.id;

  if (isMergeHovered) {
    return (
      <ReminderHybridMergePreview
        onceReminder={reminder}
        routineReminder={activeMergeDrag.sourceReminder}
        groups={groups}
        targetKind="once"
        targetId={reminder.id}
      />
    );
  }

  const handleEditTrigger = () => {
    if (consumeJustDragged?.()) return;
    onStartEdit(reminder);
  };

  const handleFocusTimeline = () => {
    if (consumeJustDragged?.()) return;
    onFocusTimeline(reminder);
  };

  return (
    <div
      data-merge-target-kind={!isCompleted ? "once" : undefined}
      data-merge-target-id={!isCompleted ? reminder.id : undefined}
      className={`reminder-card reminder-card--once${isCompleted ? " is-completed" : reminder.enabled ? " active" : " is-paused"}${isMenuOpen ? " menu-open" : ""}${isDraggingOnce ? " is-dragging" : ""}${isMergeEligible ? " is-merge-drop-candidate" : ""}`}
      onPointerDown={!isCompleted && onStartMergeDrag ? (event) => onStartMergeDrag(event, reminder) : undefined}
    >
      <button
        type="button"
        className="reminder-once-stub"
        onClick={handleFocusTimeline}
        title="เลื่อน Timeline มาที่เวลาของ Reminder"
        aria-label={`เลื่อน Timeline มาที่ ${reminder.title}`}
      >
        <span className="reminder-once-month">{monthLabel}</span>
        <span className="reminder-once-day">{dayLabel}</span>
        <span className="reminder-once-weekday">{weekdayLabel}</span>
        <span className="reminder-once-notch reminder-once-notch--top" aria-hidden="true" />
        <span className="reminder-once-notch reminder-once-notch--bottom" aria-hidden="true" />
      </button>

      <div className="reminder-once-body">
        <div className="reminder-once-header">
          <span className={`reminder-once-status is-${status.tone}`}>
            {status.label}
          </span>
        </div>

        <div
          className="reminder-once-main"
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
          <span className="reminder-once-title" title={reminder.title}>{reminder.title}</span>
          <span className="reminder-once-time">{timeLabel}</span>
        </div>

        {dhm && (
          <div className="reminder-once-dhm" aria-label={`เหลืออีก ${dhm.days} วัน ${dhm.hours} ชั่วโมง ${dhm.minutes} นาที`}>
            <div className="reminder-once-dhm-box">
              <div className="reminder-once-dhm-value">{dhm.days}</div>
              <div className="reminder-once-dhm-unit">วัน</div>
            </div>
            <div className="reminder-once-dhm-box">
              <div className="reminder-once-dhm-value">{dhm.hours}</div>
              <div className="reminder-once-dhm-unit">ชม.</div>
            </div>
            <div className="reminder-once-dhm-box">
              <div className="reminder-once-dhm-value">{dhm.minutes}</div>
              <div className="reminder-once-dhm-unit">นาที</div>
            </div>
          </div>
        )}

        <div className="reminder-once-footer">
          <div className="reminder-once-footer-badges">
            <span className="reminder-once-chip">{typeLabel}</span>
            {group && (
              <span className="reminder-once-chip reminder-once-group-chip" title={group.name}>
                <span className="reminder-once-group-dot" style={{ background: group.color }} />
                <span className="reminder-once-group-name">{group.name}</span>
              </span>
            )}
          </div>
          <div className="reminder-once-controls">
            <label
              className="reminder-once-switch"
              aria-label="เปิดหรือปิดการแจ้งเตือน"
              onClick={(event) => event.stopPropagation()}
            >
              <input
                type="checkbox"
                checked={Boolean(reminder.enabled)}
                onChange={() => onToggleReminder(reminder.id)}
              />
              <span className="reminder-once-switch-track" />
              <span className="reminder-once-switch-thumb" />
            </label>
            <button
              type="button"
              className="reminder-once-menu-btn"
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
                {onOpenRoutinePicker && (
                  <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onOpenRoutinePicker(reminder.id); }}>
                    📋 เพิ่ม Routine Reminder
                  </button>
                )}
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

      {isCompleted && (
        <div className="reminder-once-stamp" aria-hidden="true">
          เสร็จสิ้น ✓
        </div>
      )}
    </div>
  );
}
