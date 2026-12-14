import { useCallback } from "react";
import { REMINDER_TYPE, computeNextDueAt } from "../lib/reminder-due-logic.js";
import { logReminderEvent } from "../lib/reminder-telemetry.js";

/** Runtime commands for a reminder card. UI components only invoke these actions. */
export function useReminderActions({ updateReminders, onWarning }) {
  const triggerAnchorEvent = useCallback((reminderId) => {
    const now = Date.now();
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId) return reminder;
      const next = { ...reminder, lastTriggeredAt: now, enabled: true };
      return { ...next, nextDueAt: computeNextDueAt(next, now) };
    }));
  }, [updateReminders]);

  const advanceRoutine = useCallback((reminderId) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId) return reminder;
      const nextIndex = (reminder.currentIndex || 0) + 1;
      if (nextIndex < reminder.steps.length) return { ...reminder, currentIndex: nextIndex };
      logReminderEvent("reminder_completed", { reminder_type: reminder.type });
      return {
        ...reminder, currentIndex: 0, enabled: false, completedAt: Date.now(),
        completionCount: (Number.isInteger(reminder.completionCount) ? reminder.completionCount : 0) + 1
      };
    }));
  }, [updateReminders]);

  const toggleStopwatch = useCallback((reminderId) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.STOPWATCH) return reminder;
      if (!reminder.enabled) return { ...reminder, enabled: true, startedAt: Date.now() };
      const elapsed = reminder.startedAt ? Date.now() - reminder.startedAt : 0;
      return { ...reminder, enabled: false, accumulatedMs: (reminder.accumulatedMs || 0) + elapsed, startedAt: null };
    }));
  }, [updateReminders]);

  const resetStopwatch = useCallback((reminderId) => {
    updateReminders((previous) => previous.map((reminder) =>
      reminder.id === reminderId && reminder.type === REMINDER_TYPE.STOPWATCH
        ? { ...reminder, enabled: false, accumulatedMs: 0, startedAt: null }
        : reminder
    ));
  }, [updateReminders]);

  const toggleReminder = useCallback((reminderId) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId) return reminder;
      const now = Date.now();
      if (reminder.type === REMINDER_TYPE.COUNTDOWN) {
        if (reminder.enabled) {
          const targetMs = Number.isFinite(reminder.nextDueAt)
            ? reminder.nextDueAt
            : (Number.isFinite(reminder.startedAt) && Number.isFinite(reminder.durationMs)
              ? reminder.startedAt + reminder.durationMs
              : null);
          if (Number.isFinite(targetMs) && targetMs <= now) {
            const restarted = { ...reminder, enabled: true, startedAt: now, pausedRemainingMs: null, completedAt: null };
            return { ...restarted, nextDueAt: computeNextDueAt(restarted, now) };
          }
          const remainingMs = Number.isFinite(targetMs) ? Math.max(0, targetMs - now) : null;
          return { ...reminder, enabled: false, startedAt: null, nextDueAt: null, pausedRemainingMs: remainingMs };
        }
        if (Number.isFinite(reminder.pausedRemainingMs) && reminder.pausedRemainingMs > 0) {
          const durationMs = Number.isFinite(reminder.durationMs) ? reminder.durationMs : reminder.pausedRemainingMs;
          const resumedAt = now - Math.max(0, durationMs - reminder.pausedRemainingMs);
          return {
            ...reminder,
            enabled: true,
            startedAt: resumedAt,
            nextDueAt: now + reminder.pausedRemainingMs,
            pausedRemainingMs: null,
            completedAt: null
          };
        }
        const restarted = { ...reminder, enabled: true, startedAt: now, pausedRemainingMs: null, completedAt: null };
        return { ...restarted, nextDueAt: computeNextDueAt(restarted, now) };
      }
      if (reminder.enabled) return { ...reminder, enabled: false };
      if (reminder.type === REMINDER_TYPE.ONCE_AT && reminder.atMs && reminder.atMs <= now) {
        onWarning?.("เวลาที่ตั้งไว้ผ่านไปแล้ว กรุณาแก้ไขวันที่และเวลาใหม่ก่อนเปิดใช้งานอีกครั้ง");
        return reminder;
      }
      const reenabled = { ...reminder, enabled: true, completedAt: null };
      return reminder.type === REMINDER_TYPE.INTERVAL
        ? { ...reenabled, nextDueAt: null }
        : { ...reenabled, nextDueAt: computeNextDueAt(reenabled, now) };
    }));
  }, [onWarning, updateReminders]);

  const resetCountdown = useCallback((reminderId) => {
    updateReminders((previous) => previous.map((reminder) =>
      reminder.id === reminderId && reminder.type === REMINDER_TYPE.COUNTDOWN
        ? { ...reminder, enabled: false, startedAt: null, nextDueAt: null, pausedRemainingMs: null, completedAt: null }
        : reminder
    ));
  }, [updateReminders]);

  const updateUtilityReminder = useCallback((reminderId, patch) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId) return reminder;
      if (reminder.type !== REMINDER_TYPE.COUNTDOWN && reminder.type !== REMINDER_TYPE.STOPWATCH) {
        return reminder;
      }
      const next = { ...reminder, groupId: null };
      if (typeof patch?.title === "string" && patch.title.trim()) {
        next.title = patch.title.trim();
      }
      if (reminder.type === REMINDER_TYPE.COUNTDOWN && Number.isFinite(patch?.durationMs) && patch.durationMs >= 1000) {
        next.durationMs = Math.min(Math.round(patch.durationMs), 1000 * 24 * 60 * 60 * 1000);
        next.enabled = false;
        next.startedAt = null;
        next.nextDueAt = null;
        next.pausedRemainingMs = null;
        next.completedAt = null;
      }
      return next;
    }));
  }, [updateReminders]);

  const toggleWeeklyDay = useCallback((reminderId, dayValue) => {
    const now = Date.now();
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.WEEKLY) return reminder;
      const currentDays = Array.isArray(reminder.days) ? reminder.days : [];
      const exists = currentDays.includes(dayValue);
      if (exists && currentDays.length <= 1) return reminder;
      const nextDays = exists
        ? currentDays.filter((day) => day !== dayValue)
        : [...currentDays, dayValue].sort((a, b) => a - b);
      const updated = { ...reminder, days: nextDays };
      return { ...updated, nextDueAt: computeNextDueAt(updated, now) };
    }));
  }, [updateReminders]);

  return { triggerAnchorEvent, advanceRoutine, toggleStopwatch, resetStopwatch, resetCountdown, updateUtilityReminder, toggleReminder, toggleWeeklyDay };
}
