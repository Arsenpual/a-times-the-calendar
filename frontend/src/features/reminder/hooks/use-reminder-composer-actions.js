import { applyReminderTypeFields, buildReminderBase } from "../lib/reminder-composer-payload.js";
import { REMINDER_TYPE, initializeEventAnchorSchedule } from "../lib/reminder-due-logic.js";
import { logReminderEvent } from "../lib/reminder-telemetry.js";
import { findEventBufferOverlap } from "../lib/event-buffer-overlap.js";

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

    const existingReminder = editingId
      ? reminders.find((reminder) => reminder.id === editingId)
      : null;
    const newReminder = buildReminderBase({ draft, editingId, existingReminder });

    if (draft.type === REMINDER_TYPE.ONCE_AT) {
      if (!draft.atDate || !draft.atTime) {
        alert("กรุณากำหนดวันที่และเวลา");
        return;
      }
      const atMs = new Date(`${draft.atDate}T${draft.atTime}:00`).getTime();
      if (!editingId && atMs <= Date.now()) {
        alert("เวลาที่เลือกผ่านไปแล้ว กรุณาเลือกวันที่และเวลาในอนาคต");
        return;
      }
    }

    applyReminderTypeFields(newReminder, { draft, editingId, existingReminder, defaultLineColor: DEFAULT_LINE_COLOR });

    const bufferOverlap = findEventBufferOverlap(newReminder, reminders);
    if (bufferOverlap) {
      const target = bufferOverlap.sameReminder ? "เวลาอื่นของ Reminder เดียวกัน" : `Reminder “${bufferOverlap.conflict.title}”`;
      alert(`ช่วงเวลา Countdown / Stopwatch ทับซ้อนกับ ${target}\nกรุณาลดระยะ buffer หรือปรับเวลา Reminder ก่อนบันทึก`);
      return;
    }

    const scheduleNow = Date.now();
    if (newReminder.type === REMINDER_TYPE.INTERVAL) {
      newReminder.nextDueAt = null;
    } else {
      Object.assign(newReminder, initializeEventAnchorSchedule(newReminder, scheduleNow));
    }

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

    if (editingId) {
      updateReminders((prev) => prev.map((r) => (r.id === editingId ? { ...r, ...newReminder } : r)));
      setEditingId(null);
    } else {
      updateReminders((prev) => [...prev, newReminder]);
      logReminderEvent("reminder_created", { reminder_type: newReminder.type });
    }

    setDraft(createBlankDraft());
    setIsComposerOpen(false);
  };

  const deleteReminder = (reminderId) => {
    updateReminders((prev) => prev.filter((r) => r.id !== reminderId && r.sourceReminderId !== reminderId));
    if (editingId === reminderId) {
      setEditingId(null);
      setDraft(createBlankDraft());
      setIsComposerOpen(false);
    }
  };

  const deleteEditingReminder = () => {
    if (!editingId) return;
    const reminder = reminders.find((item) => item.id === editingId);
    if (!window.confirm(`ลบ reminder “${reminder?.title || "รายการนี้"}” ใช่หรือไม่?`)) return;
    deleteReminder(editingId);
    cancelEditing();
  };

  const startEdit = (reminder) => {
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
      eventAnchorCountdownEnabled: Number.isFinite(reminder.eventAnchorCountdownMinutes ?? reminder.notificationBufferBeforeMinutes),
      eventAnchorCountdownAmount: String(reminder.eventAnchorCountdownMinutes ?? reminder.notificationBufferBeforeMinutes ?? 10),
      eventAnchorCountdownUnit: "minutes",
      eventAnchorCountdownTitle: reminder.eventAnchorCountdownTitle || "",
      eventAnchorStopwatchEnabled: Number.isFinite(reminder.eventAnchorStopwatchMinutes ?? reminder.notificationBufferAfterMinutes),
      eventAnchorStopwatchAmount: String(reminder.eventAnchorStopwatchMinutes ?? reminder.notificationBufferAfterMinutes ?? 10),
      eventAnchorStopwatchUnit: "minutes",
      eventAnchorStopwatchTitle: reminder.eventAnchorStopwatchTitle || "",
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
