import { useCallback } from "react";
import { MAX_ROUTINE_STEPS } from "../lib/reminder-config.js";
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

  const attachRoutineToOnce = useCallback((onceReminderId, routineReminderId) => {
    let trimmedByLimit = false;
    updateReminders((previous) => {
      const routine = previous.find((item) => item.id === routineReminderId && item.type === REMINDER_TYPE.ROUTINE);
      if (!routine) return previous;
      const rawSteps = Array.isArray(routine.steps)
        ? routine.steps.map((step) => String(step).trim()).filter(Boolean)
        : [];
      if (rawSteps.length > MAX_ROUTINE_STEPS) trimmedByLimit = true;
      const copiedSteps = rawSteps.slice(0, MAX_ROUTINE_STEPS);
      return previous.map((reminder) => {
        if (reminder.id !== onceReminderId || reminder.type !== REMINDER_TYPE.ONCE_AT) return reminder;
        return {
          ...reminder,
          routineId: routine.id,
          steps: copiedSteps,
          currentIndex: 0,
          routineStarted: false
        };
      });
    });
    if (trimmedByLimit) {
      onWarning?.(`Routine จำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอน ระบบได้ตัดให้เหลือ ${MAX_ROUTINE_STEPS} ขั้นตอนแรก`);
    }
  }, [onWarning, updateReminders]);

  const detachRoutineFromOnce = useCallback((onceReminderId) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== onceReminderId || reminder.type !== REMINDER_TYPE.ONCE_AT) return reminder;
      return {
        ...reminder,
        routineId: null,
        steps: [],
        currentIndex: 0,
        routineStarted: false
      };
    }));
  }, [updateReminders]);

  const startHybridRoutine = useCallback((reminderId) => {
    const now = Date.now();
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.ONCE_AT || !reminder.routineId) return reminder;
      const next = {
        ...reminder,
        routineStarted: true,
        currentIndex: 0,
        completedAt: null,
        enabled: true,
        snoozedUntil: null,
        snoozeDurationMs: null
      };
      return {
        ...next,
        nextDueAt: computeNextDueAt(next, now)
      };
    }));
  }, [updateReminders]);

  const advanceHybridStep = useCallback((reminderId, targetStepIndex = null) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.ONCE_AT || !reminder.routineId) return reminder;
      const steps = Array.isArray(reminder.steps) ? reminder.steps : [];
      if (steps.length === 0) return reminder;
      if (typeof targetStepIndex === "number" && Number.isInteger(targetStepIndex)) {
        const clamped = Math.max(0, Math.min(targetStepIndex, steps.length - 1));
        return {
          ...reminder,
          routineStarted: true,
          currentIndex: clamped,
          completedAt: null,
          enabled: true
        };
      }
      const nextIndex = (reminder.currentIndex || 0) + 1;
      if (nextIndex < steps.length) {
        return { ...reminder, routineStarted: true, currentIndex: nextIndex };
      }
      logReminderEvent("reminder_completed", { reminder_type: reminder.type });
      return {
        ...reminder,
        routineStarted: true,
        currentIndex: steps.length,
        completedAt: Date.now(),
        enabled: false,
        nextDueAt: Infinity,
        snoozedUntil: null
      };
    }));
  }, [updateReminders]);

  const resetHybridRoutine = useCallback((reminderId) => {
    const now = Date.now();
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.ONCE_AT || !reminder.routineId) return reminder;
      const resetItem = {
        ...reminder,
        completedAt: null,
        routineStarted: false,
        currentIndex: 0,
        enabled: true,
        snoozedUntil: null
      };
      return {
        ...resetItem,
        nextDueAt: computeNextDueAt(resetItem, now)
      };
    }));
  }, [updateReminders]);

  const reorderHybridSteps = useCallback((reminderId, fromIndex, toIndex) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.ONCE_AT || !reminder.routineId) return reminder;
      const steps = Array.isArray(reminder.steps) ? [...reminder.steps] : [];
      if (fromIndex < 0 || fromIndex >= steps.length || toIndex < 0 || toIndex > steps.length) return reminder;
      const currentIdx = Math.min(Math.max(0, reminder.currentIndex || 0), Math.max(0, steps.length - 1));
      const currentLabel = steps[currentIdx];
      const [moved] = steps.splice(fromIndex, 1);
      let insertAt = toIndex;
      if (fromIndex < insertAt) insertAt -= 1;
      insertAt = Math.max(0, Math.min(insertAt, steps.length));
      if (insertAt === fromIndex) return reminder;
      steps.splice(insertAt, 0, moved);
      let nextCurrentIndex = reminder.currentIndex || 0;
      if (reminder.routineStarted && !reminder.completedAt && currentLabel !== undefined) {
        const relocated = steps.indexOf(currentLabel);
        if (relocated !== -1) nextCurrentIndex = relocated;
      }
      return { ...reminder, steps, currentIndex: nextCurrentIndex };
    }));
  }, [updateReminders]);

  const insertHybridStep = useCallback((reminderId, insertIndex, rawLabel) => {
    const label = String(rawLabel || "").trim();
    if (!label) return;
    let limitReached = false;
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.ONCE_AT || !reminder.routineId) return reminder;
      const steps = Array.isArray(reminder.steps) ? [...reminder.steps] : [];
      if (steps.length >= MAX_ROUTINE_STEPS) {
        limitReached = true;
        return reminder;
      }
      const insertAt = Math.max(0, Math.min(Number(insertIndex) || 0, steps.length));
      steps.splice(insertAt, 0, label);
      let nextCompletedAt = reminder.completedAt ?? null;
      let nextEnabled = reminder.enabled;
      let nextRoutineStarted = Boolean(reminder.routineStarted);
      let nextCurrentIndex = reminder.currentIndex || 0;
      if (reminder.completedAt) {
        nextCompletedAt = null;
        nextEnabled = true;
        nextRoutineStarted = true;
        nextCurrentIndex = insertAt;
      } else if (nextRoutineStarted && insertAt <= nextCurrentIndex) {
        nextCurrentIndex = insertAt;
      }
      return {
        ...reminder,
        steps,
        completedAt: nextCompletedAt,
        enabled: nextEnabled,
        routineStarted: nextRoutineStarted,
        currentIndex: nextCurrentIndex
      };
    }));
    if (limitReached) {
      onWarning?.(`Routine จำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอนแล้ว ไม่สามารถเพิ่มขั้นตอนได้อีก`);
    }
  }, [onWarning, updateReminders]);

  const toggleTelegramMute = useCallback((reminderId) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId) return reminder;
      return { ...reminder, telegramMuted: !reminder.telegramMuted };
    }));
  }, [updateReminders]);

  const snoozeHybridOnce = useCallback((reminderId, minutes = 15) => {
    const now = Date.now();
    const addMs = Math.max(1, Number(minutes) || 15) * 60 * 1000;
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.ONCE_AT) return reminder;
      const hasActiveSnooze =
        reminder.snoozedUntil === reminder.nextDueAt &&
        Number.isFinite(reminder.snoozedUntil) &&
        reminder.snoozedUntil > now;
      const baseMs = hasActiveSnooze ? reminder.snoozedUntil : now;
      const snoozedUntil = baseMs + addMs;
      const snoozeDurationMs = hasActiveSnooze
        ? (Number.isFinite(reminder.snoozeDurationMs) ? reminder.snoozeDurationMs : (reminder.snoozedUntil - now)) + addMs
        : addMs;
      logReminderEvent("reminder_snoozed", { reminder_type: reminder.type, snooze_minutes: minutes });
      return {
        ...reminder,
        enabled: true,
        routineStarted: false,
        nextDueAt: snoozedUntil,
        snoozedUntil,
        snoozeDurationMs
      };
    }));
  }, [updateReminders]);

  const cancelHybridSnooze = useCallback((reminderId) => {
    const now = Date.now();
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.ONCE_AT) return reminder;
      const restored = {
        ...reminder,
        snoozedUntil: null,
        snoozeDurationMs: null
      };
      return {
        ...restored,
        nextDueAt: computeNextDueAt(restored, now)
      };
    }));
  }, [updateReminders]);

  return {
    triggerAnchorEvent,
    advanceRoutine,
    toggleStopwatch,
    resetStopwatch,
    resetCountdown,
    updateUtilityReminder,
    toggleReminder,
    toggleWeeklyDay,
    attachRoutineToOnce,
    detachRoutineFromOnce,
    startHybridRoutine,
    advanceHybridStep,
    resetHybridRoutine,
    reorderHybridSteps,
    insertHybridStep,
    toggleTelegramMute,
    snoozeHybridOnce,
    cancelHybridSnooze
  };
}
