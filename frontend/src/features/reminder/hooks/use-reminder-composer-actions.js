import { applyReminderTypeFields, buildReminderBase } from "../lib/reminder-composer-payload.js";
import { REMINDER_TYPE, initializeEventAnchorSchedule } from "../lib/reminder-due-logic.js";
import { logReminderEvent } from "../lib/reminder-telemetry.js";
import { findEventBufferOverlap } from "../lib/event-buffer-overlap.js";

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
    const weeklyDraft = { ...draft, type: REMINDER_TYPE.WEEKLY };
    const newReminder = buildReminderBase({ draft: weeklyDraft, editingId, existingReminder });

    applyReminderTypeFields(newReminder, { draft: weeklyDraft, editingId, existingReminder, defaultLineColor: DEFAULT_LINE_COLOR });

    const bufferOverlap = findEventBufferOverlap(newReminder, reminders);
    if (bufferOverlap) {
      const target = bufferOverlap.sameReminder ? "เวลาอื่นของ Reminder เดียวกัน" : `Reminder “${bufferOverlap.conflict.title}”`;
      alert(`ช่วงเวลา Countdown / Stopwatch ทับซ้อนกับ ${target}\nกรุณาลดระยะ buffer หรือปรับเวลา Reminder ก่อนบันทึก`);
      return;
    }

    const scheduleNow = Date.now();
    Object.assign(newReminder, initializeEventAnchorSchedule(newReminder, scheduleNow));
    newReminder.completedAt = editingId ? (existingReminder?.completedAt ?? null) : null;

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
    updateReminders((prev) => prev.filter((r) => r.id !== reminderId));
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
    setDraft({
      title: reminder.title,
      type: REMINDER_TYPE.WEEKLY,
      days: reminder.days?.length ? reminder.days : [1, 3, 5],
      time: reminder.time || "08:00",
      times: reminder.times?.length ? reminder.times : [reminder.time || "08:00"],
      eventAnchorCountdownEnabled: Number.isFinite(reminder.eventAnchorCountdownMinutes ?? reminder.notificationBufferBeforeMinutes),
      eventAnchorCountdownAmount: String(reminder.eventAnchorCountdownMinutes ?? reminder.notificationBufferBeforeMinutes ?? 10),
      eventAnchorCountdownUnit: "minutes",
      eventAnchorCountdownTitle: reminder.eventAnchorCountdownTitle || "",
      eventAnchorStopwatchEnabled: Number.isFinite(reminder.eventAnchorStopwatchMinutes ?? reminder.notificationBufferAfterMinutes),
      eventAnchorStopwatchAmount: String(reminder.eventAnchorStopwatchMinutes ?? reminder.notificationBufferAfterMinutes ?? 10),
      eventAnchorStopwatchUnit: "minutes",
      eventAnchorStopwatchTitle: reminder.eventAnchorStopwatchTitle || "",
      lineColor: reminder.lineColor || DEFAULT_LINE_COLOR,
      groupId: reminder.groupId ?? null,
      cozyRoom: reminder.cozyRoom ?? null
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
