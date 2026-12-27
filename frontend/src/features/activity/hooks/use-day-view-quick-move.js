import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
import { computeArchiveCanvasMinutes } from "../lib/day-view-drag-preview.js";

const AUTO_SCROLL_EDGE_PX = 96;

function dateFromMinute(dayStart, minute) {
  const next = new Date(dayStart);
  next.setMinutes(minute, 0, 0);
  return next;
}

function computeAutoScrollDelta(clientY, rect, hourHeight = 64) {
  const visibleTop = Math.max(rect.top, 0);
  const visibleBottom = Math.min(rect.bottom, window.innerHeight);
  const zoomScale = Math.max(1, Math.min(3, hourHeight / 64));

  if (clientY < visibleTop + AUTO_SCROLL_EDGE_PX) {
    const t = Math.min(1, (visibleTop + AUTO_SCROLL_EDGE_PX - clientY) / AUTO_SCROLL_EDGE_PX);
    return -Math.round((3 + t * 14) * zoomScale);
  }
  if (clientY > visibleBottom - AUTO_SCROLL_EDGE_PX) {
    const t = Math.min(1, (clientY - (visibleBottom - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX);
    return Math.round((3 + t * 14) * zoomScale);
  }
  return 0;
}

/**
 * Handles immediate drag/click placement and automatic Save #2 on the
 * destination day right after a user triggers "ย้ายวัน" or "พรุ่งนี้".
 */
export function useDayViewQuickMove({
  pendingQuickMove = null,
  activeTabKey,
  dayStart,
  hourHeight,
  snapMinutes = 15,
  dayTimedEntriesRef,
  gridScrollRef,
  canvasRef,
  onSaveTimes,
  onShowWarning,
  onClearPendingQuickMove
}) {
  const isActive = Boolean(pendingQuickMove && pendingQuickMove.targetDateStr === activeTabKey);
  const [previewSlot, setPreviewSlot] = useState(null);
  const [isPointerPressed, setIsPointerPressed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [optimisticPlaced, setOptimisticPlaced] = useState(null);

  const enteredTokenRef = useRef(null);
  const latestPreviewRef = useRef(null);
  const justCommittedRef = useRef(false);
  const autoScrollRafRef = useRef(null);
  const lastClientYRef = useRef(null);
  const lastClientXRef = useRef(null);
  const activePressCleanupRef = useRef(null);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
    lastClientXRef.current = null;
    lastClientYRef.current = null;
  }, []);

  // Auto-clear if user navigates away after already landing on the destination day.
  useEffect(() => {
    if (!pendingQuickMove) {
      enteredTokenRef.current = null;
      setPreviewSlot(null);
      setIsPointerPressed(false);
      stopAutoScroll();
      return;
    }
    if (pendingQuickMove.targetDateStr === activeTabKey) {
      if (enteredTokenRef.current !== pendingQuickMove.token) {
        enteredTokenRef.current = pendingQuickMove.token;
        setPreviewSlot(null);
        setIsPointerPressed(false);
        setOptimisticPlaced(null);
        const start = pendingQuickMove.initialStart;
        const container = gridScrollRef?.current;
        if (container && start instanceof Date && !Number.isNaN(start.getTime())) {
          const focusMin = Math.max(0, start.getHours() * 60 + start.getMinutes() - 90);
          const top = Math.max(0, (focusMin / 60) * hourHeight);
          container.scrollTo({ top, behavior: "smooth" });
        }
      }
      return;
    }
    if (enteredTokenRef.current === pendingQuickMove.token) {
      enteredTokenRef.current = null;
      setPreviewSlot(null);
      setIsPointerPressed(false);
      stopAutoScroll();
      onClearPendingQuickMove?.();
    }
  }, [pendingQuickMove, activeTabKey, gridScrollRef, hourHeight, onClearPendingQuickMove, stopAutoScroll]);

  // Escape key cancels quick-move mode cleanly (Save #1 remains saved).
  useEffect(() => {
    if (!isActive || isSaving) return undefined;
    const handleKeyDown = (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      stopAutoScroll();
      setPreviewSlot(null);
      setIsPointerPressed(false);
      onClearPendingQuickMove?.();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isActive, isSaving, onClearPendingQuickMove, stopAutoScroll]);

  // Cleanup on unmount
  useEffect(() => () => {
    stopAutoScroll();
    activePressCleanupRef.current?.();
  }, [stopAutoScroll]);

  const computeSlotAt = useCallback((clientX, clientY) => {
    if (!pendingQuickMove || !canvasRef?.current || !Number.isFinite(clientY)) return null;
    const rect = canvasRef.current.getBoundingClientRect();
    if (!(rect.height > 0)) return null;
    const { startMinute, endMinute } = computeArchiveCanvasMinutes({
      clientY,
      canvasTop: rect.top,
      hourHeight,
      durationMin: pendingQuickMove.durationMin,
      snapMinutes
    });
    const start = dateFromMinute(dayStart, startMinute);
    const end = dateFromMinute(dayStart, endMinute);
    return {
      startMinute,
      endMinute,
      start,
      end,
      clientX,
      clientY
    };
  }, [pendingQuickMove, canvasRef, hourHeight, snapMinutes, dayStart]);

  const startAutoScrollIfNeeded = useCallback(() => {
    if (autoScrollRafRef.current !== null) return;
    const step = () => {
      autoScrollRafRef.current = null;
      const scroller = gridScrollRef?.current;
      const clientY = lastClientYRef.current;
      if (!scroller || !Number.isFinite(clientY)) return;
      const rect = scroller.getBoundingClientRect();
      const delta = computeAutoScrollDelta(clientY, rect, hourHeight);
      if (delta !== 0) {
        const prevTop = scroller.scrollTop;
        if (typeof scroller.scrollTo === "function") {
          scroller.scrollTo({ top: prevTop + delta, behavior: "instant" });
        } else {
          scroller.scrollTop = prevTop + delta;
        }
        if (scroller.scrollTop !== prevTop) {
          const next = computeSlotAt(lastClientXRef.current, clientY);
          if (next) {
            latestPreviewRef.current = next;
            setPreviewSlot((current) => (
              current &&
              current.startMinute === next.startMinute &&
              current.endMinute === next.endMinute
                ? current
                : next
            ));
          }
        }
        autoScrollRafRef.current = window.requestAnimationFrame(step);
      }
    };
    const scroller = gridScrollRef?.current;
    const clientY = lastClientYRef.current;
    if (scroller && Number.isFinite(clientY)) {
      const rect = scroller.getBoundingClientRect();
      if (computeAutoScrollDelta(clientY, rect, hourHeight) !== 0) {
        autoScrollRafRef.current = window.requestAnimationFrame(step);
      }
    }
  }, [gridScrollRef, hourHeight, computeSlotAt]);

  const matchesTargetEntry = useCallback((entry) => {
    if (!pendingQuickMove || !entry) return false;
    return (
      entry.calendarId === pendingQuickMove.calendarId ||
      normalizeActivityId(entry.calendarId) === pendingQuickMove.normalizedId
    );
  }, [pendingQuickMove]);

  const commitSlot = useCallback(async (slot) => {
    if (!pendingQuickMove || !slot || isSaving) return false;
    const entries = dayTimedEntriesRef?.current || [];
    const targetEntry = entries.find(matchesTargetEntry) || null;
    const resolvedCalendarId = targetEntry?.calendarId || pendingQuickMove.calendarId;
    const currentStart = targetEntry?.origStart || pendingQuickMove.initialStart;
    const currentEnd = targetEntry?.origEnd || pendingQuickMove.initialEnd;

    // Validate against all other entries on the destination day.
    const existingEntries = entries
      .filter((entry) => !matchesTargetEntry(entry))
      .map((entry) => ({
        id: entry.calendarId,
        title: entry.title,
        start: entry.origStart || entry.start,
        end: entry.origEnd || entry.end
      }));
    const candidateEntries = [
      ...existingEntries,
      {
        id: resolvedCalendarId,
        title: pendingQuickMove.title,
        start: slot.start,
        end: slot.end
      }
    ];
    const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
    if (violation) {
      onShowWarning?.(formatScheduleConstraintError(violation, "วางไม่ได้ — กรุณาเลือกเวลาอื่น"));
      return false;
    }

    // If dropped at the exact same minute already saved in Save #1, finish immediately.
    const sameStart = currentStart instanceof Date &&
      Math.floor(currentStart.getTime() / 60000) === Math.floor(slot.start.getTime() / 60000);
    const sameEnd = currentEnd instanceof Date &&
      Math.floor(currentEnd.getTime() / 60000) === Math.floor(slot.end.getTime() / 60000);
    if (sameStart && sameEnd) {
      setPreviewSlot(null);
      onClearPendingQuickMove?.();
      return true;
    }

    if (!onSaveTimes) {
      onShowWarning?.("ไม่พบคำสั่งบันทึกกิจกรรม");
      return false;
    }

    setIsSaving(true);
    setOptimisticPlaced({
      calendarId: resolvedCalendarId,
      normalizedId: pendingQuickMove.normalizedId,
      start: slot.start,
      end: slot.end
    });
    setPreviewSlot(null);
    try {
      const saved = await onSaveTimes([{ id: resolvedCalendarId, start: slot.start, end: slot.end }]);
      if (saved === false) {
        setOptimisticPlaced(null);
        onShowWarning?.("บันทึกเวลาใหม่ไม่สำเร็จ — กรุณาลองวางอีกครั้ง");
        return false;
      }
      setOptimisticPlaced(null);
      onClearPendingQuickMove?.();
      return true;
    } catch (error) {
      setOptimisticPlaced(null);
      onShowWarning?.(error?.message || "บันทึกเวลาใหม่ไม่สำเร็จ");
      return false;
    } finally {
      setIsSaving(false);
    }
  }, [pendingQuickMove, isSaving, dayTimedEntriesRef, matchesTargetEntry, onShowWarning, onClearPendingQuickMove, onSaveTimes]);

  const handleCanvasPointerMove = useCallback((event) => {
    if (!isActive || isSaving) return;
    lastClientXRef.current = event.clientX;
    lastClientYRef.current = event.clientY;
    const next = computeSlotAt(event.clientX, event.clientY);
    if (!next) return;
    latestPreviewRef.current = next;
    setPreviewSlot((current) => (
      current &&
      current.startMinute === next.startMinute &&
      current.endMinute === next.endMinute
        ? current
        : next
    ));
    startAutoScrollIfNeeded();
  }, [isActive, isSaving, computeSlotAt, startAutoScrollIfNeeded]);

  const handleCanvasPointerLeave = useCallback(() => {
    if (!isActive || isPointerPressed) return;
    stopAutoScroll();
    latestPreviewRef.current = null;
    setPreviewSlot(null);
  }, [isActive, isPointerPressed, stopAutoScroll]);

  const handleCanvasPointerDown = useCallback((event) => {
    if (!isActive || isSaving) return;
    // Right click cancels quick-move mode cleanly.
    if (event.button === 2) {
      event.preventDefault();
      event.stopPropagation();
      stopAutoScroll();
      setPreviewSlot(null);
      setIsPointerPressed(false);
      onClearPendingQuickMove?.();
      return;
    }
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    event.stopPropagation();

    setIsPointerPressed(true);
    lastClientXRef.current = event.clientX;
    lastClientYRef.current = event.clientY;
    const initialSlot = computeSlotAt(event.clientX, event.clientY);
    if (initialSlot) {
      latestPreviewRef.current = initialSlot;
      setPreviewSlot(initialSlot);
    }

    const handleWindowMove = (moveEvent) => {
      lastClientXRef.current = moveEvent.clientX;
      lastClientYRef.current = moveEvent.clientY;
      const next = computeSlotAt(moveEvent.clientX, moveEvent.clientY);
      if (next) {
        latestPreviewRef.current = next;
        setPreviewSlot((current) => (
          current &&
          current.startMinute === next.startMinute &&
          current.endMinute === next.endMinute
            ? current
            : next
        ));
      }
      startAutoScrollIfNeeded();
    };

    const cleanup = () => {
      stopAutoScroll();
      setIsPointerPressed(false);
      window.removeEventListener("pointermove", handleWindowMove);
      window.removeEventListener("pointerup", handleWindowUp);
      window.removeEventListener("pointercancel", handleWindowCancel);
      activePressCleanupRef.current = null;
    };

    const handleWindowUp = (upEvent) => {
      cleanup();
      justCommittedRef.current = true;
      window.setTimeout(() => { justCommittedRef.current = false; }, 180);
      const finalSlot = computeSlotAt(upEvent.clientX, upEvent.clientY) || latestPreviewRef.current;
      if (finalSlot) {
        void commitSlot(finalSlot);
      }
    };

    const handleWindowCancel = () => {
      cleanup();
    };

    activePressCleanupRef.current?.();
    activePressCleanupRef.current = cleanup;
    window.addEventListener("pointermove", handleWindowMove);
    window.addEventListener("pointerup", handleWindowUp);
    window.addEventListener("pointercancel", handleWindowCancel);
  }, [isActive, isSaving, computeSlotAt, startAutoScrollIfNeeded, stopAutoScroll, commitSlot, onClearPendingQuickMove]);

  const cancelQuickMove = useCallback(() => {
    stopAutoScroll();
    activePressCleanupRef.current?.();
    setPreviewSlot(null);
    setIsPointerPressed(false);
    onClearPendingQuickMove?.();
  }, [stopAutoScroll, onClearPendingQuickMove]);

  return {
    isActive,
    isPointerPressed,
    isSaving,
    previewSlot,
    optimisticPlaced,
    justCommittedRef,
    matchesTargetEntry,
    handleCanvasPointerMove,
    handleCanvasPointerLeave,
    handleCanvasPointerDown,
    cancelQuickMove
  };
}
