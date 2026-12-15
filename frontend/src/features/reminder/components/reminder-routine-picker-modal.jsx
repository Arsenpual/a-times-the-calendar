import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Check, ClipboardList, Plus, X } from "lucide-react";

/** Modal to pick an existing Routine Reminder to merge with a Once-At reminder. */
export default function ReminderRoutinePickerModal({
  open,
  targetReminder,
  routineReminders = [],
  groups = [],
  onSelectRoutine,
  onCreateRoutine,
  onClose
}) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open || !targetReminder) return null;

  return createPortal(
    <div
      className="routine-picker-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <div
        className="routine-picker-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="routine-picker-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="routine-picker-header">
          <div className="routine-picker-heading">
            <span className="routine-picker-icon" aria-hidden="true">
              <ClipboardList size={16} />
            </span>
            <div>
              <h3 id="routine-picker-title" className="routine-picker-title">
                เพิ่ม Routine Reminder
              </h3>
              <p className="routine-picker-subtitle">
                เลือก Routine เพื่อรวมร่างกับ “{targetReminder.title}”
              </p>
            </div>
          </div>
          <button
            type="button"
            className="routine-picker-close"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="routine-picker-body">
          {routineReminders.length === 0 ? (
            <div className="routine-picker-empty">
              <p className="routine-picker-empty-title">ยังไม่มี Routine Reminder ที่สร้างไว้</p>
              <p className="routine-picker-empty-desc">
                สร้าง Routine Reminder ที่มีขั้นตอนก่อน แล้วค่อยนำมารวมร่างกับ Once-At Reminder นี้
              </p>
              {onCreateRoutine && (
                <button
                  type="button"
                  className="routine-picker-create-btn"
                  onClick={() => {
                    onClose();
                    onCreateRoutine();
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>สร้าง Routine Reminder ใหม่</span>
                </button>
              )}
            </div>
          ) : (
            <div className="routine-picker-list" role="listbox" aria-label="รายการ Routine Reminder">
              {routineReminders.map((routine) => {
                const steps = Array.isArray(routine.steps) ? routine.steps : [];
                const group = routine.groupId ? groups.find((g) => g.id === routine.groupId) : null;
                const isSelected = targetReminder.routineId === routine.id;
                const previewSteps = steps.slice(0, 4).join(" · ");
                const remainingCount = Math.max(0, steps.length - 4);

                return (
                  <button
                    key={routine.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`routine-picker-item${isSelected ? " is-selected" : ""}`}
                    onClick={() => onSelectRoutine(routine.id)}
                  >
                    <div className="routine-picker-item-top">
                      <span className="routine-picker-item-title">{routine.title}</span>
                      <div className="routine-picker-item-badges">
                        <span className="routine-picker-step-count">
                          {steps.length} ขั้นตอน
                        </span>
                        {isSelected && (
                          <span className="routine-picker-selected-tag">
                            <Check size={11} aria-hidden="true" />
                            <span>ใช้อยู่</span>
                          </span>
                        )}
                      </div>
                    </div>
                    {steps.length > 0 && (
                      <p className="routine-picker-item-steps">
                        {previewSteps}
                        {remainingCount > 0 ? ` +${remainingCount}` : ""}
                      </p>
                    )}
                    {group && (
                      <span className="routine-picker-item-group">
                        <span className="routine-picker-item-group-dot" style={{ background: group.color }} />
                        <span>{group.name}</span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
