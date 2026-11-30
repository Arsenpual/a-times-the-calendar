import { useCallback, useRef, useState } from "react";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../shared/lib/timeline-layout.js";

const MIN_DURATION_MIN = 15;
const DRAG_THRESHOLD_PX = 4;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function dateFromMinute(dayStart, minute) {
  const next = new Date(dayStart);
  next.setMinutes(minute, 0, 0);
  return next;
}

export function useDayViewScheduleDrag({
  dayStart,
  hourHeight,
  snapMinutes = 15,
  dayTimedEntries = [],
  onSaveTimes,
  onShowWarning
}) {
  const [draftTimes, setDraftTimes] = useState(() => new Map());
  const [activeDrag, setActiveDrag] = useState(null);
  const [savingIds, setSavingIds] = useState(() => new Set());
  const justDraggedRef = useRef(false);

  const startDrag = useCallback((event, entry, mode = "move") => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (entry.source?.isOnboardingSample) return;
    if (entry.isLocked) {
      if (mode !== "move") {
        event.stopPropagation();
        onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนปรับเวลา");
      }
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    const startY = event.clientY;
    const origStartMin = entry.startMin;
    const origEndMin = entry.endMin;
    const origDuration = Math.max(MIN_DURATION_MIN, origEndMin - origStartMin);
    const prevBodyUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    window.getSelection?.()?.removeAllRanges?.();
    let moved = false;
    let latestStartMin = origStartMin;
    let latestEndMin = origEndMin;

    const buildCandidateCheck = (nextStart, nextEnd) => {
      const existingEntries = dayTimedEntries.map((item) => {
        const draft = item.calendarId === entry.calendarId ? null : draftTimes.get(item.calendarId);
        return {
          id: item.calendarId,
          title: item.title,
          start: draft?.start || item.origStart || item.start,
          end: draft?.end || item.origEnd || item.end
        };
      });
      const candidateEntries = existingEntries.map((item) => (
        item.id === entry.calendarId ? { ...item, start: nextStart, end: nextEnd } : item
      ));
      return detectScheduleConstraintViolation(existingEntries, candidateEntries);
    };

    const handlePointerMove = (moveEvent) => {
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.abs(dy) < DRAG_THRESHOLD_PX) return;
      moved = true;
      const rawDeltaMin = (dy / hourHeight) * 60;
      const snappedDelta = Math.round(rawDeltaMin / snapMinutes) * snapMinutes;

      if (mode === "move") {
        latestStartMin = clamp(origStartMin + snappedDelta, 0, 1440 - origDuration);
        latestEndMin = latestStartMin + origDuration;
      } else if (mode === "resize-top") {
        latestStartMin = clamp(origStartMin + snappedDelta, 0, origEndMin - MIN_DURATION_MIN);
        latestEndMin = origEndMin;
      } else if (mode === "resize-bottom") {
        latestStartMin = origStartMin;
        latestEndMin = clamp(origEndMin + snappedDelta, origStartMin + MIN_DURATION_MIN, 1440);
      }

      const nextStart = dateFromMinute(dayStart, latestStartMin);
      const nextEnd = dateFromMinute(dayStart, latestEndMin);
      const violation = buildCandidateCheck(nextStart, nextEnd);

      setActiveDrag({
        id: entry.calendarId,
        mode,
        start: nextStart,
        end: nextEnd,
        startMin: latestStartMin,
        endMin: latestEndMin,
        isConflicting: Boolean(violation)
      });
    };

    const cleanup = () => {
      document.body.style.userSelect = prevBodyUserSelect;
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
    };

    const handlePointerUp = () => {
      cleanup();
      setActiveDrag(null);
      if (!moved) return;
      justDraggedRef.current = true;
      window.setTimeout(() => { justDraggedRef.current = false; }, 120);

      if (latestStartMin === origStartMin && latestEndMin === origEndMin) return;
      const nextStart = dateFromMinute(dayStart, latestStartMin);
      const nextEnd = dateFromMinute(dayStart, latestEndMin);
      const violation = buildCandidateCheck(nextStart, nextEnd);
      if (violation) {
        onShowWarning?.(formatScheduleConstraintError(violation, "ปรับเวลาไม่ได้"));
        return;
      }
      setDraftTimes((current) => {
        const next = new Map(current);
        next.set(entry.calendarId, { start: nextStart, end: nextEnd });
        return next;
      });
    };

    const handlePointerCancel = () => {
      cleanup();
      setActiveDrag(null);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
  }, [dayStart, hourHeight, snapMinutes, dayTimedEntries, draftTimes, onShowWarning]);

  const discardDraft = useCallback((calendarId) => {
    setDraftTimes((current) => {
      if (!current.has(calendarId)) return current;
      const next = new Map(current);
      next.delete(calendarId);
      return next;
    });
  }, []);

  const saveDraft = useCallback(async (calendarId) => {
    const draft = draftTimes.get(calendarId);
    if (!draft || savingIds.has(calendarId)) return false;
    if (!onSaveTimes) {
      onShowWarning?.("ไม่พบคำสั่งบันทึกกิจกรรม");
      return false;
    }

    const existingEntries = dayTimedEntries.map((item) => ({
      id: item.calendarId,
      title: item.title,
      start: item.origStart || item.start,
      end: item.origEnd || item.end
    }));
    const candidateEntries = existingEntries.map((item) => (
      item.id === calendarId ? { ...item, start: draft.start, end: draft.end } : item
    ));
    const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
    if (violation) {
      onShowWarning?.(formatScheduleConstraintError(violation, "บันทึกไม่ได้"));
      return false;
    }

    setSavingIds((current) => new Set(current).add(calendarId));
    try {
      const saved = await onSaveTimes([{ id: calendarId, start: draft.start, end: draft.end }]);
      if (saved === false) {
        onShowWarning?.("บันทึกการปรับเวลาไม่สำเร็จ — กรุณาลองใหม่อีกครั้ง");
        return false;
      }
      setDraftTimes((current) => {
        const next = new Map(current);
        next.delete(calendarId);
        return next;
      });
      return true;
    } catch (error) {
      onShowWarning?.(error?.message || "บันทึกการปรับเวลาไม่สำเร็จ");
      return false;
    } finally {
      setSavingIds((current) => {
        const next = new Set(current);
        next.delete(calendarId);
        return next;
      });
    }
  }, [draftTimes, savingIds, onSaveTimes, dayTimedEntries, onShowWarning]);

  return {
    draftTimes,
    activeDrag,
    savingIds,
    justDraggedRef,
    startDrag,
    saveDraft,
    discardDraft
  };
}
