import { createPortal } from "react-dom";
import { Check, ClipboardList, MoreVertical } from "lucide-react";
import ReminderHybridMergePreview from "./reminder-hybrid-merge-preview.jsx";

const MAX_VISIBLE_DOTS = 10;

/** Compact step-focused card layout for Routine reminders (adapted from routine-card-v2.html). */
export default function ReminderRoutineCard({
  reminder,
  groups,
  typeLabel,
  cardMenu,
  onStartEdit,
  onAdvanceRoutine,
  onToggleReminder,
  onToggleMenu,
  onCloseMenu,
  onDelete,
  onStartMergeDrag,
  activeMergeDrag = null,
  consumeJustDragged
}) {
  const sourceReminder = reminder.sourceReminder || reminder;
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const steps = Array.isArray(reminder.steps) ? reminder.steps : [];
  const totalSteps = steps.length;
  const currentIndex = totalSteps > 0
    ? Math.min(Math.max(0, reminder.currentIndex || 0), totalSteps - 1)
    : 0;
  const completionCount = Number.isInteger(reminder.completionCount) ? reminder.completionCount : 0;
  const isCompleted = Boolean(reminder.completedAt);

  const stepCounterLabel = isCompleted
    ? "✓ ทำครบแล้ว"
    : totalSteps > 0
      ? `ขั้นที่ ${currentIndex + 1} จาก ${totalSteps}`
      : "ยังไม่มีขั้นตอน";

  const currentStepName = isCompleted
    ? "เสร็จสิ้นทุกขั้นตอน"
    : (steps[currentIndex] || reminder.title);

  const visibleDotCount = Math.min(totalSteps, MAX_VISIBLE_DOTS);
  const dotWindowStart = totalSteps > MAX_VISIBLE_DOTS
    ? Math.max(0, Math.min(currentIndex - Math.floor(MAX_VISIBLE_DOTS / 2), totalSteps - MAX_VISIBLE_DOTS))
    : 0;

  const isDraggingRoutine = activeMergeDrag?.sourceKind === "routine" && activeMergeDrag.sourceId === reminder.id;
  const isMergeEligible = activeMergeDrag?.sourceKind === "once" || activeMergeDrag?.sourceKind === "weekly";
  const isMergeHovered = isMergeEligible && activeMergeDrag.hoveredTargetId === reminder.id;

  if (isMergeHovered) {
    return (
      <ReminderHybridMergePreview
        onceReminder={activeMergeDrag.sourceKind === "once" ? activeMergeDrag.sourceReminder : null}
        weeklyReminder={activeMergeDrag.sourceKind === "weekly" ? activeMergeDrag.sourceReminder : null}
        routineReminder={sourceReminder}
        groups={groups}
        targetKind="routine"
        targetId={reminder.id}
      />
    );
  }

  const handleEditTrigger = () => {
    if (consumeJustDragged?.()) return;
    onStartEdit(sourceReminder);
  };

  return (
    <div
      data-merge-target-kind="routine"
      data-merge-target-id={reminder.id}
      className={`reminder-card reminder-card--routine${reminder.enabled ? " active" : " is-paused"}${isMenuOpen ? " menu-open" : ""}${isDraggingRoutine ? " is-dragging" : ""}${isMergeEligible ? " is-merge-drop-candidate" : ""}`}
      onPointerDown={onStartMergeDrag ? (event) => onStartMergeDrag(event, sourceReminder) : undefined}
    >
      <div className="reminder-routine-header">
        <div className="reminder-routine-title-wrap">
          <span className="reminder-routine-type-icon" aria-hidden="true">
            <ClipboardList size={13} />
          </span>
          <button
            type="button"
            className="reminder-routine-title"
            onClick={handleEditTrigger}
            title={reminder.title}
          >
            {reminder.title}
          </button>
        </div>
        <div className="reminder-routine-count" title={`ทำครบแล้ว ${completionCount} ครั้ง`}>
          <div className="reminder-routine-count-value">{completionCount}</div>
          <div className="reminder-routine-count-label">ครั้งสะสม</div>
        </div>
      </div>

      <div
        className="reminder-routine-hero"
        role="button"
        tabIndex={0}
        onClick={handleEditTrigger}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            handleEditTrigger();
          }
        }}
        title={currentStepName}
      >
        <span className="reminder-routine-step-meta">{stepCounterLabel}</span>
        <span className="reminder-routine-step-name">{currentStepName}</span>
      </div>

      {visibleDotCount > 0 && (
        <div className="reminder-routine-dots" aria-label={stepCounterLabel}>
          {Array.from({ length: visibleDotCount }, (_, offset) => {
            const stepIdx = dotWindowStart + offset;
            const stateClass = isCompleted || stepIdx < currentIndex
              ? "is-done"
              : stepIdx === currentIndex
                ? "is-current"
                : "is-pending";
            return (
              <span
                key={stepIdx}
                className={`reminder-routine-dot ${stateClass}`}
                title={steps[stepIdx]}
              />
            );
          })}
        </div>
      )}

      {reminder.enabled && !isCompleted && totalSteps > 0 && (
        <button
          type="button"
          className="reminder-routine-action"
          onClick={(event) => {
            event.stopPropagation();
            onAdvanceRoutine(reminder.id);
          }}
        >
          <Check size={14} aria-hidden="true" />
          <span>ทำขั้นนี้แล้ว</span>
        </button>
      )}

      <div className="reminder-routine-footer">
        <span
          className="reminder-routine-chip"
          title={group ? `${typeLabel} · ${group.name}` : typeLabel}
        >
          {group ? `${typeLabel} · ${group.name}` : typeLabel}
        </span>
        <div className="reminder-routine-controls">
          <label
            className="reminder-routine-switch"
            aria-label="เปิดหรือปิดการแจ้งเตือน"
            onClick={(event) => event.stopPropagation()}
          >
            <input
              type="checkbox"
              checked={Boolean(reminder.enabled)}
              onChange={() => onToggleReminder(reminder.id)}
            />
            <span className="reminder-routine-switch-track" />
            <span className="reminder-routine-switch-thumb" />
          </label>
          <button
            type="button"
            className="reminder-routine-menu-btn"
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
