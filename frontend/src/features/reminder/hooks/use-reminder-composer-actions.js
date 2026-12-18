import { applyReminderTypeFields, buildReminderBase } from "../lib/reminder-composer-payload.js";
import { MAX_ROUTINE_STEPS } from "../lib/reminder-config.js";
import { REMINDER_TYPE, computeNextDueAt } from "../lib/reminder-due-logic.js";
import { findReminderTimeConflict, formatReminderConflictMessage } from "../lib/reminder-time-conflict.js";
import { logReminderEvent } from "../lib/reminder-telemetry.js";
import { isBeforeMinCalendarDate } from "../../../shared/lib/date-utils.js";

function toLocalDateInputValue(ms) {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Composer commands; persistence goes through the existing reminder store. */
export function useReminderComposerActions({
  draft, setDraft, editingId, setEditingId, isComposerOpen, setIsComposerOpen,
  reminders, updateReminders, createBlankDraft, defaultLineColor
}) {
  const DEFAULT_LINE_COLOR = defaultLineColor;
  const toggleDayInDraft = (dayVal) => {
    setDraft((prev) => {
      const exists = prev.days.includes(dayVal);
      if (exists && prev.days.length <= 1) return prev;
      return {
        ...prev,
        days: exists ? prev.days.filter((d) => d !== dayVal) : [...prev.days, dayVal]
      };
    });
  };

  const submitReminderForm = (event) => {
    event.preventDefault();
    if (!draft.title.trim()) return;
    if (!editingId && (draft.type === REMINDER_TYPE.COUNTDOWN || draft.type === REMINDER_TYPE.STOPWATCH)) return;

    const existingReminder = editingId
      ? reminders.find((reminder) => reminder.id === editingId)
      : null;
    const newReminder = buildReminderBase({ draft, editingId, existingReminder });

    if (draft.type === REMINDER_TYPE.ROUTINE) {
      const parsedSteps = String(draft.routineSteps || "")
        .split(",")
        .map((step) => step.trim())
        .filter(Boolean);
      if (parsedSteps.length > MAX_ROUTINE_STEPS) {
        alert(`Routine จำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอน (ตอนนี้มี ${parsedSteps.length} ขั้นตอน) กรุณาลดจำนวนขั้นตอนก่อนบันทึก`);
        return;
      }
    }

    if (draft.type === REMINDER_TYPE.ONCE_AT) {
      if (!draft.atDate || !draft.atTime) {
        alert("กรุณากำหนดวันที่และเวลา");
        return;
      }
      if (isBeforeMinCalendarDate(draft.atDate)) {
        alert("ไม่สามารถตั้งเตือนในวันที่ถูกล็อก (0 ม.ค. ค.ศ. 0 / ก่อน ค.ศ. 1)");
        return;
      }
      const atMs = new Date(`${draft.atDate}T${draft.atTime}:00`).getTime();
      if (!editingId && atMs <= Date.now()) {
        alert("เวลาที่เลือกผ่านไปแล้ว กรุณาเลือกวันที่และเวลาในอนาคต");
        return;
      }
    }

    applyReminderTypeFields(newReminder, { draft, editingId, existingReminder, defaultLineColor: DEFAULT_LINE_COLOR });

    const scheduleNow = Date.now();
    newReminder.nextDueAt = newReminder.type === REMINDER_TYPE.INTERVAL
      ? null
      : computeNextDueAt(newReminder, scheduleNow);

    if (
      editingId &&
      existingReminder?.completedAt &&
      newReminder.type !== REMINDER_TYPE.ONCE_AT &&
      newReminder.type !== REMINDER_TYPE.COUNTDOWN
    ) {
      newReminder.completedAt = existingReminder.completedAt;
    } else {
      newReminder.completedAt = null;
    }

    const timeConflict = findReminderTimeConflict(newReminder, reminders, { ignoreId: editingId });
    if (timeConflict) {
      alert(formatReminderConflictMessage(timeConflict));
      return;
    }

    if (editingId) {
      updateReminders((prev) => prev.map((r) => {
        if (r.id === editingId) return { ...r, ...newReminder };
        if (
          newReminder.type === REMINDER_TYPE.ROUTINE &&
          (r.type === REMINDER_TYPE.ONCE_AT || r.type === REMINDER_TYPE.WEEKLY) &&
          r.routineId === editingId
        ) {
          const syncedSteps = Array.isArray(newReminder.steps) ? [...newReminder.steps] : [];
          return {
            ...r,
            steps: syncedSteps,
            currentIndex: syncedSteps.length > 0 ? Math.min(r.currentIndex || 0, syncedSteps.length - 1) : 0
          };
        }
        return r;
      }));
      setEditingId(null);
    } else {
      updateReminders((prev) => [...prev, newReminder]);
      logReminderEvent("reminder_created", { reminder_type: newReminder.type });
    }

    setDraft(createBlankDraft());
    setIsComposerOpen(false);
  };

  const deleteReminder = (reminderId) => {
    const target = reminders.find((item) => item.id === reminderId);
    if (target && (target.type === REMINDER_TYPE.COUNTDOWN || target.type === REMINDER_TYPE.STOPWATCH)) return;
    updateReminders((prev) => prev.filter((r) => r.id !== reminderId));
    if (editingId === reminderId) {
      setEditingId(null);
      setDraft(createBlankDraft());
      setIsComposerOpen(false);
    }
  };

  const deleteEditingReminder = () => {
    if (!editingId) return;
    const reminder = reminders.find((item) => item.id === editingId);
    if (reminder && (reminder.type === REMINDER_TYPE.COUNTDOWN || reminder.type === REMINDER_TYPE.STOPWATCH)) return;
    if (!window.confirm(`ลบ reminder “${reminder?.title || "รายการนี้"}” ใช่หรือไม่?`)) return;
    deleteReminder(editingId);
    cancelEditing();
  };

  const startEdit = (reminder) => {
    if (!reminder || reminder.type === REMINDER_TYPE.COUNTDOWN || reminder.type === REMINDER_TYPE.STOPWATCH) return;
    setIsComposerOpen(true);
    setEditingId(reminder.id);
    const fallbackNow = Date.now();
    const atSource = reminder.atMs || fallbackNow;
    const hasIntervalWindow = Boolean(reminder.windowStart && reminder.windowEnd);
    setDraft({
      title: reminder.title,
      type: reminder.type,
      amount: String(reminder.amount || 30),
      unit: reminder.unit || "minutes",
      runAllDay: !hasIntervalWindow,
      windowStart: reminder.windowStart || "",
      windowEnd: reminder.windowEnd || "",
      atTime: new Date(atSource).toTimeString().slice(0, 5),
      atDate: toLocalDateInputValue(atSource),
      countdownMinutes: String(Math.max(1, Math.round((reminder.durationMs || 1200000) / 60000))),
      days: reminder.days?.length ? reminder.days : [1, 3, 5],
      time: reminder.time || "08:00",
      times: reminder.times?.length ? reminder.times : [reminder.time || "08:00"],
      eventName: reminder.eventName || "",
      afterAmount: String(reminder.afterAmount || 2),
      afterUnit: reminder.afterUnit || "hours",
      routineSteps: (reminder.steps || []).join(", "),
      lineColor: reminder.lineColor || DEFAULT_LINE_COLOR,
      groupId: reminder.groupId ?? null,
      cozyRoom: reminder.type === REMINDER_TYPE.WEEKLY ? (reminder.cozyRoom ?? null) : null
    });
  };

  const cancelEditing = () => {
    setEditingId(null);
    setDraft(createBlankDraft());
    setIsComposerOpen(false);
  };

  const toggleComposer = () => {
    if (isComposerOpen) {
      cancelEditing();
    } else {
      setDraft(createBlankDraft());
      setIsComposerOpen(true);
    }
  };

  return { toggleDayInDraft, submitReminderForm, deleteReminder, deleteEditingReminder, startEdit, cancelEditing, toggleComposer };
}
