import { useCallback } from "react";
import { MAX_ROUTINE_STEPS } from "../lib/reminder-config.js";
import { REMINDER_TYPE, computeNextDueAt } from "../lib/reminder-due-logic.js";
import { findReminderTimeConflict, formatReminderConflictMessage } from "../lib/reminder-time-conflict.js";
import { logReminderEvent } from "../lib/reminder-telemetry.js";

/** Runtime commands for a reminder card. UI components only invoke these actions. */
export function useReminderActions({ updateReminders, onWarning }) {
  const triggerAnchorEvent = useCallback((reminderId) => {
    const now = Date.now();
    let conflictMessage = null;
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId) return reminder;
      const next = { ...reminder, lastTriggeredAt: now, enabled: true };
      const candidate = { ...next, nextDueAt: computeNextDueAt(next, now) };
      const conflict = findReminderTimeConflict(candidate, previous, { ignoreId: reminder.id });
      if (conflict) {
        conflictMessage = formatReminderConflictMessage(conflict);
        return reminder;
      }
      return candidate;
    }));
    if (conflictMessage) onWarning?.(conflictMessage);
  }, [onWarning, updateReminders]);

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
    let warningMessage = null;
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
            const candidate = { ...restarted, nextDueAt: computeNextDueAt(restarted, now) };
            const conflict = findReminderTimeConflict(candidate, previous, { ignoreId: reminder.id });
            if (conflict) {
              warningMessage = formatReminderConflictMessage(conflict);
              return reminder;
            }
            return candidate;
          }
          const remainingMs = Number.isFinite(targetMs) ? Math.max(0, targetMs - now) : null;
          return { ...reminder, enabled: false, startedAt: null, nextDueAt: null, pausedRemainingMs: remainingMs };
        }
        if (Number.isFinite(reminder.pausedRemainingMs) && reminder.pausedRemainingMs > 0) {
          const durationMs = Number.isFinite(reminder.durationMs) ? reminder.durationMs : reminder.pausedRemainingMs;
          const resumedAt = now - Math.max(0, durationMs - reminder.pausedRemainingMs);
          const candidate = {
            ...reminder,
            enabled: true,
            startedAt: resumedAt,
            nextDueAt: now + reminder.pausedRemainingMs,
            pausedRemainingMs: null,
            completedAt: null
          };
          const conflict = findReminderTimeConflict(candidate, previous, { ignoreId: reminder.id });
          if (conflict) {
            warningMessage = formatReminderConflictMessage(conflict);
            return reminder;
          }
          return candidate;
        }
        const restarted = { ...reminder, enabled: true, startedAt: now, pausedRemainingMs: null, completedAt: null };
        const candidate = { ...restarted, nextDueAt: computeNextDueAt(restarted, now) };
        const conflict = findReminderTimeConflict(candidate, previous, { ignoreId: reminder.id });
        if (conflict) {
          warningMessage = formatReminderConflictMessage(conflict);
          return reminder;
        }
        return candidate;
      }
      if (reminder.enabled) return { ...reminder, enabled: false };
      if (reminder.type === REMINDER_TYPE.ONCE_AT && reminder.atMs && reminder.atMs <= now) {
        warningMessage = "เวลาที่ตั้งไว้ผ่านไปแล้ว กรุณาแก้ไขวันที่และเวลาใหม่ก่อนเปิดใช้งานอีกครั้ง";
        return reminder;
      }
      const reenabled = { ...reminder, enabled: true, completedAt: null };
      const candidate = reminder.type === REMINDER_TYPE.INTERVAL
        ? { ...reenabled, nextDueAt: null }
        : { ...reenabled, nextDueAt: computeNextDueAt(reenabled, now) };
      const conflict = findReminderTimeConflict(candidate, previous, { ignoreId: reminder.id });
      if (conflict) {
        warningMessage = formatReminderConflictMessage(conflict);
        return reminder;
      }
      return candidate;
    }));
    if (warningMessage) onWarning?.(warningMessage);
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
    let conflictMessage = null;
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId || reminder.type !== REMINDER_TYPE.WEEKLY) return reminder;
      const currentDays = Array.isArray(reminder.days) ? reminder.days : [];
      const exists = currentDays.includes(dayValue);
      if (exists && currentDays.length <= 1) return reminder;
      const nextDays = exists
        ? currentDays.filter((day) => day !== dayValue)
        : [...currentDays, dayValue].sort((a, b) => a - b);
      const updated = { ...reminder, days: nextDays };
      const candidate = { ...updated, nextDueAt: computeNextDueAt(updated, now) };
      if (!exists) {
        const conflict = findReminderTimeConflict(candidate, previous, { ignoreId: reminder.id });
        if (conflict) {
          conflictMessage = formatReminderConflictMessage(conflict);
          return reminder;
        }
      }
      return candidate;
    }));
    if (conflictMessage) onWarning?.(conflictMessage);
  }, [onWarning, updateReminders]);

  const attachRoutineToOnce = useCallback((hostReminderId, routineReminderId) => {
    let trimmedByLimit = false;
    updateReminders((previous) => {
      const routine = previous.find((item) => item.id === routineReminderId && item.type === REMINDER_TYPE.ROUTINE);
      const targetHost = previous.find(
        (item) =>
          item.id === hostReminderId &&
          (item.type === REMINDER_TYPE.ONCE_AT || item.type === REMINDER_TYPE.WEEKLY)
      );
      if (!routine || !targetHost) return previous;
      const previousRoutineId = targetHost.routineId && targetHost.routineId !== routine.id
        ? targetHost.routineId
        : null;
      const previousHybridSteps = previousRoutineId && Array.isArray(targetHost.steps)
        ? [...targetHost.steps]
        : null;
      const rawSteps = Array.isArray(routine.steps)
        ? routine.steps.map((step) => String(step).trim()).filter(Boolean)
        : [];
      if (rawSteps.length > MAX_ROUTINE_STEPS) trimmedByLimit = true;
      const copiedSteps = rawSteps.slice(0, MAX_ROUTINE_STEPS);
      return previous.map((reminder) => {
        if (
          reminder.id === hostReminderId &&
          (reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY)
        ) {
          return {
            ...reminder,
            routineId: routine.id,
            steps: copiedSteps,
            currentIndex: 0,
            routineStarted: false
          };
        }
        if (previousRoutineId && reminder.id === previousRoutineId && reminder.type === REMINDER_TYPE.ROUTINE && previousHybridSteps) {
          return {
            ...reminder,
            steps: previousHybridSteps,
            currentIndex: previousHybridSteps.length > 0
              ? Math.min(reminder.currentIndex || 0, previousHybridSteps.length - 1)
              : 0
          };
        }
        return reminder;
      });
    });
    if (trimmedByLimit) {
      onWarning?.(`Routine จำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอน ระบบได้ตัดให้เหลือ ${MAX_ROUTINE_STEPS} ขั้นตอนแรก`);
    }
  }, [onWarning, updateReminders]);

  const detachRoutineFromOnce = useCallback((hostReminderId) => {
    updateReminders((previous) => {
      const targetHost = previous.find(
        (item) =>
          item.id === hostReminderId &&
          (item.type === REMINDER_TYPE.ONCE_AT || item.type === REMINDER_TYPE.WEEKLY)
      );
      if (!targetHost) return previous;
      const detachedRoutineId = targetHost.routineId || null;
      const syncedSteps = Array.isArray(targetHost.steps) ? [...targetHost.steps] : null;
      return previous.map((reminder) => {
        if (
          reminder.id === hostReminderId &&
          (reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY)
        ) {
          return {
            ...reminder,
            routineId: null,
            steps: [],
            currentIndex: 0,
            routineStarted: false
          };
        }
        if (detachedRoutineId && reminder.id === detachedRoutineId && reminder.type === REMINDER_TYPE.ROUTINE && syncedSteps) {
          return {
            ...reminder,
            steps: syncedSteps,
            currentIndex: syncedSteps.length > 0
              ? Math.min(reminder.currentIndex || 0, syncedSteps.length - 1)
              : 0
          };
        }
        return reminder;
      });
    });
  }, [updateReminders]);

  const startHybridRoutine = useCallback((reminderId) => {
    const now = Date.now();
    updateReminders((previous) => previous.map((reminder) => {
      const isHybridHost = reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY;
      if (reminder.id !== reminderId || !isHybridHost || !reminder.routineId) return reminder;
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
      const isHybridHost = reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY;
      if (reminder.id !== reminderId || !isHybridHost || !reminder.routineId) return reminder;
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
      if (reminder.type === REMINDER_TYPE.WEEKLY) {
        const now = Date.now();
        const nextRound = {
          ...reminder,
          routineStarted: true,
          currentIndex: steps.length,
          completedAt: null,
          enabled: true,
          completionCount: (Number.isInteger(reminder.completionCount) ? reminder.completionCount : 0) + 1,
          snoozedUntil: null,
          snoozeDurationMs: null
        };
        return {
          ...nextRound,
          nextDueAt: computeNextDueAt(nextRound, now + 60_000)
        };
      }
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
      const isHybridHost = reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY;
      if (reminder.id !== reminderId || !isHybridHost || !reminder.routineId) return reminder;
      const isSnoozed =
        reminder.snoozedUntil === reminder.nextDueAt &&
        Number.isFinite(reminder.snoozedUntil) &&
        reminder.snoozedUntil > now;
      if (reminder.type === REMINDER_TYPE.WEEKLY) {
        const resetWeekly = {
          ...reminder,
          completedAt: null,
          routineStarted: false,
          currentIndex: 0,
          enabled: true,
          snoozedUntil: isSnoozed ? reminder.snoozedUntil : null,
          snoozeDurationMs: isSnoozed ? reminder.snoozeDurationMs : null
        };
        return {
          ...resetWeekly,
          nextDueAt: isSnoozed ? reminder.snoozedUntil : computeNextDueAt(resetWeekly, now)
        };
      }
      const targetMs = isSnoozed
        ? reminder.snoozedUntil
        : (Number.isFinite(reminder.atMs) ? reminder.atMs : null);
      const hasReachedScheduledTime = Number.isFinite(targetMs) && targetMs <= now;
      const resetItem = {
        ...reminder,
        completedAt: null,
        routineStarted: hasReachedScheduledTime,
        currentIndex: 0,
        enabled: true,
        snoozedUntil: isSnoozed ? reminder.snoozedUntil : null,
        snoozeDurationMs: isSnoozed ? reminder.snoozeDurationMs : null
      };
      return {
        ...resetItem,
        nextDueAt: isSnoozed ? reminder.snoozedUntil : computeNextDueAt(resetItem, now)
      };
    }));
  }, [updateReminders]);

  const reorderHybridSteps = useCallback((reminderId, fromIndex, toIndex) => {
    updateReminders((previous) => {
      const target = previous.find(
        (item) =>
          item.id === reminderId &&
          (item.type === REMINDER_TYPE.ONCE_AT || item.type === REMINDER_TYPE.WEEKLY) &&
          Boolean(item.routineId)
      );
      if (!target) return previous;
      const steps = Array.isArray(target.steps) ? [...target.steps] : [];
      if (fromIndex < 0 || fromIndex >= steps.length || toIndex < 0 || toIndex > steps.length) return previous;
      const currentIdx = Math.min(Math.max(0, target.currentIndex || 0), Math.max(0, steps.length - 1));
      const currentLabel = steps[currentIdx];
      const [moved] = steps.splice(fromIndex, 1);
      let insertAt = toIndex;
      if (fromIndex < insertAt) insertAt -= 1;
      insertAt = Math.max(0, Math.min(insertAt, steps.length));
      if (insertAt === fromIndex) return previous;
      steps.splice(insertAt, 0, moved);
      let nextCurrentIndex = target.currentIndex || 0;
      if (target.routineStarted && !target.completedAt && nextCurrentIndex < steps.length && currentLabel !== undefined) {
        const relocated = steps.indexOf(currentLabel);
        if (relocated !== -1) nextCurrentIndex = relocated;
      }
      const linkedRoutineId = target.routineId;
      return previous.map((reminder) => {
        if (reminder.id === reminderId) {
          return { ...reminder, steps, currentIndex: nextCurrentIndex };
        }
        if (reminder.id === linkedRoutineId && reminder.type === REMINDER_TYPE.ROUTINE) {
          return {
            ...reminder,
            steps: [...steps],
            currentIndex: steps.length > 0 ? Math.min(reminder.currentIndex || 0, steps.length - 1) : 0
          };
        }
        return reminder;
      });
    });
  }, [updateReminders]);

  const insertHybridStep = useCallback((reminderId, insertIndex, rawLabel) => {
    const label = String(rawLabel || "").trim();
    if (!label) return;
    let limitReached = false;
    updateReminders((previous) => {
      const target = previous.find(
        (item) =>
          item.id === reminderId &&
          (item.type === REMINDER_TYPE.ONCE_AT || item.type === REMINDER_TYPE.WEEKLY) &&
          Boolean(item.routineId)
      );
      if (!target) return previous;
      const steps = Array.isArray(target.steps) ? [...target.steps] : [];
      if (steps.length >= MAX_ROUTINE_STEPS) {
        limitReached = true;
        return previous;
      }
      const wasRoundDone = Boolean(target.routineStarted) && steps.length > 0 && (target.currentIndex || 0) >= steps.length;
      const insertAt = Math.max(0, Math.min(Number(insertIndex) || 0, steps.length));
      steps.splice(insertAt, 0, label);
      let nextCompletedAt = target.completedAt ?? null;
      let nextEnabled = target.enabled;
      let nextRoutineStarted = Boolean(target.routineStarted);
      let nextCurrentIndex = target.currentIndex || 0;
      if (target.completedAt || wasRoundDone) {
        nextCompletedAt = null;
        nextEnabled = true;
        nextRoutineStarted = true;
        nextCurrentIndex = insertAt;
      } else if (nextRoutineStarted && insertAt <= nextCurrentIndex) {
        nextCurrentIndex = insertAt;
      }
      const linkedRoutineId = target.routineId;
      return previous.map((reminder) => {
        if (reminder.id === reminderId) {
          return {
            ...reminder,
            steps,
            completedAt: nextCompletedAt,
            enabled: nextEnabled,
            routineStarted: nextRoutineStarted,
            currentIndex: nextCurrentIndex
          };
        }
        if (reminder.id === linkedRoutineId && reminder.type === REMINDER_TYPE.ROUTINE) {
          return {
            ...reminder,
            steps: [...steps],
            currentIndex: steps.length > 0 ? Math.min(reminder.currentIndex || 0, steps.length - 1) : 0
          };
        }
        return reminder;
      });
    });
    if (limitReached) {
      onWarning?.(`Routine จำกัดสูงสุด ${MAX_ROUTINE_STEPS} ขั้นตอนแล้ว ไม่สามารถเพิ่มขั้นตอนได้อีก`);
    }
  }, [onWarning, updateReminders]);

  const removeHybridStep = useCallback((reminderId, stepIndex) => {
    updateReminders((previous) => {
      const target = previous.find(
        (item) =>
          item.id === reminderId &&
          (item.type === REMINDER_TYPE.ONCE_AT || item.type === REMINDER_TYPE.WEEKLY) &&
          Boolean(item.routineId)
      );
      if (!target) return previous;
      const steps = Array.isArray(target.steps) ? [...target.steps] : [];
      if (!Number.isInteger(stepIndex) || stepIndex < 0 || stepIndex >= steps.length) return previous;
      steps.splice(stepIndex, 1);
      let nextCurrentIndex = target.currentIndex || 0;
      let nextRoutineStarted = Boolean(target.routineStarted);
      if (steps.length === 0) {
        nextCurrentIndex = 0;
        nextRoutineStarted = false;
      } else if (stepIndex < nextCurrentIndex) {
        nextCurrentIndex = Math.max(0, nextCurrentIndex - 1);
      } else if (nextCurrentIndex >= steps.length) {
        nextCurrentIndex = steps.length - 1;
      }
      const linkedRoutineId = target.routineId;
      return previous.map((reminder) => {
        if (reminder.id === reminderId) {
          return {
            ...reminder,
            steps,
            currentIndex: nextCurrentIndex,
            routineStarted: nextRoutineStarted
          };
        }
        if (reminder.id === linkedRoutineId && reminder.type === REMINDER_TYPE.ROUTINE) {
          return {
            ...reminder,
            steps: [...steps],
            currentIndex: steps.length > 0 ? Math.min(reminder.currentIndex || 0, steps.length - 1) : 0
          };
        }
        return reminder;
      });
    });
  }, [updateReminders]);

  const toggleTelegramMute = useCallback((reminderId) => {
    updateReminders((previous) => previous.map((reminder) => {
      if (reminder.id !== reminderId) return reminder;
      return { ...reminder, telegramMuted: !reminder.telegramMuted };
    }));
  }, [updateReminders]);

  const snoozeHybridOnce = useCallback((reminderId, minutes = 15) => {
    const now = Date.now();
    const addMs = Math.max(1, Number(minutes) || 15) * 60 * 1000;
    let conflictMessage = null;
    updateReminders((previous) => previous.map((reminder) => {
      const isHybridHost = reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY;
      if (reminder.id !== reminderId || !isHybridHost) return reminder;
      const hasActiveSnooze =
        reminder.snoozedUntil === reminder.nextDueAt &&
        Number.isFinite(reminder.snoozedUntil) &&
        reminder.snoozedUntil > now;
      const baseMs = hasActiveSnooze ? reminder.snoozedUntil : now;
      const snoozedUntil = baseMs + addMs;
      const snoozeDurationMs = hasActiveSnooze
        ? (Number.isFinite(reminder.snoozeDurationMs) ? reminder.snoozeDurationMs : (reminder.snoozedUntil - now)) + addMs
        : addMs;
      const candidate = {
        ...reminder,
        enabled: true,
        routineStarted: false,
        nextDueAt: snoozedUntil,
        snoozedUntil,
        snoozeDurationMs
      };
      const conflict = findReminderTimeConflict(candidate, previous, { ignoreId: reminder.id });
      if (conflict) {
        conflictMessage = formatReminderConflictMessage(conflict);
        return reminder;
      }
      logReminderEvent("reminder_snoozed", { reminder_type: reminder.type, snooze_minutes: minutes });
      return candidate;
    }));
    if (conflictMessage) onWarning?.(conflictMessage);
  }, [onWarning, updateReminders]);

  const cancelHybridSnooze = useCallback((reminderId) => {
    const now = Date.now();
    updateReminders((previous) => previous.map((reminder) => {
      const isHybridHost = reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY;
      if (reminder.id !== reminderId || !isHybridHost) return reminder;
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
    removeHybridStep,
    toggleTelegramMute,
    snoozeHybridOnce,
    cancelHybridSnooze
  };
}
