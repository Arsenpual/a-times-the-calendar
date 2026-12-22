import { useCallback, useRef, useState } from "react";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../shared/lib/timeline-layout.js";
import { computeTimelineMoveMinutes } from "../lib/day-view-drag-preview.js";

const MIN_DURATION_MIN = 5;
const DEFAULT_RESIZE_SNAP_MIN = 5;
const DRAG_THRESHOLD_PX = 4;
const RESIZE_DRAG_THRESHOLD_PX = 2;
const AUTO_SCROLL_EDGE_PX = 140;

export function computeScheduleDragMinutes({
  mode = "move",
  origStartMin,
  origEndMin,
  effectiveDy,
  hourHeight,
  moveSnapMinutes = 15,
  resizeSnapMinutes = DEFAULT_RESIZE_SNAP_MIN,
  minDurationMin = MIN_DURATION_MIN
}) {
  const safeHourHeight = Math.max(1, Number(hourHeight) || 56);
  const rawDeltaMin = (effectiveDy / safeHourHeight) * 60;

  if (mode === "resize-top") {
    const snap = Math.max(1, Number(resizeSnapMinutes) || DEFAULT_RESIZE_SNAP_MIN);
    const snappedStart = Math.round((origStartMin + rawDeltaMin) / snap) * snap;
    return {
      startMin: clamp(snappedStart, 0, Math.max(0, origEndMin - minDurationMin)),
      endMin: origEndMin
    };
  }

  if (mode === "resize-bottom") {
    const snap = Math.max(1, Number(resizeSnapMinutes) || DEFAULT_RESIZE_SNAP_MIN);
    const snappedEnd = Math.round((origEndMin + rawDeltaMin) / snap) * snap;
    return {
      startMin: origStartMin,
      endMin: clamp(snappedEnd, Math.min(1440, origStartMin + minDurationMin), 1440)
    };
  }

  const origDuration = Math.max(1, origEndMin - origStartMin);
  const snap = Math.max(1, Number(moveSnapMinutes) || 15);
  const snappedDelta = Math.round(rawDeltaMin / snap) * snap;
  const startMin = clamp(origStartMin + snappedDelta, 0, Math.max(0, 1440 - origDuration));
  return {
    startMin,
    endMin: startMin + origDuration
  };
}

function computeAutoScrollDelta(clientY, rect, hourHeight = 64) {
  const visibleTop = Math.max(rect.top, 0);
  const visibleBottom = Math.min(rect.bottom, window.innerHeight);
  const zoomScale = Math.max(1, Math.min(3.5, hourHeight / 64));

  const speedForPenetration = (penetration) => {
    const t = Math.min(1.4, penetration / AUTO_SCROLL_EDGE_PX);
    let base;
    if (t < 0.3) base = 3 + (t / 0.3) * 3;
    else if (t < 0.62) base = 8 + ((t - 0.3) / 0.32) * 8;
    else if (t < 0.88) base = 18 + ((t - 0.62) / 0.26) * 14;
    else base = 36 + ((t - 0.88) / 0.52) * 24;
    return Math.round(base * zoomScale);
  };

  if (clientY < visibleTop + AUTO_SCROLL_EDGE_PX) {
    const penetration = visibleTop + AUTO_SCROLL_EDGE_PX - clientY;
    return penetration > 0 ? -speedForPenetration(penetration) : 0;
  }
  if (clientY > visibleBottom - AUTO_SCROLL_EDGE_PX) {
    const penetration = clientY - (visibleBottom - AUTO_SCROLL_EDGE_PX);
    return penetration > 0 ? speedForPenetration(penetration) : 0;
  }
  return 0;
}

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
  resizeSnapMinutes = DEFAULT_RESIZE_SNAP_MIN,
  dayTimedEntries = [],
  gridScrollRef = null,
  canvasRef = null,
  bodyRef = null,
  archivePanelRef = null,
  trashZoneRef = null,
  archiveItemCount = 0,
  onArchiveActivity = null,
  onTrashActivity = null,
  onSaveTimes,
  onShowWarning,
  onRequireSaveSharedActivity = null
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
    const startX = event.clientX;
    const startY = event.clientY;
    const startScrollTop = gridScrollRef?.current?.scrollTop || 0;
    const sourceRect = event.currentTarget?.getBoundingClientRect?.();
    const dragCardWidth = sourceRect ? Math.min(260, Math.max(160, sourceRect.width)) : 216;
    const dragCardHeight = sourceRect ? Math.min(120, Math.max(48, sourceRect.height)) : 64;
    const origStartMin = entry.startMin;
    const origEndMin = entry.endMin;
    const origDuration = Math.max(1, origEndMin - origStartMin);
    const startCanvasRect = canvasRef?.current?.getBoundingClientRect?.();
    const grabOffsetMin = startCanvasRect && startCanvasRect.height > 0
      ? clamp(((startY - startCanvasRect.top) / Math.max(1, hourHeight)) * 60 - origStartMin, 0, origDuration)
      : origDuration / 2;
    const isResizeMode = mode === "resize-top" || mode === "resize-bottom";
    const dragThresholdPx = isResizeMode ? RESIZE_DRAG_THRESHOLD_PX : DRAG_THRESHOLD_PX;
    const prevBodyUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    window.getSelection?.()?.removeAllRanges?.();
    let moved = false;
    let latestStartMin = origStartMin;
    let latestEndMin = origEndMin;
    let latestOverArchive = false;
    let latestInTrashZone = false;
    let latestOverTrash = false;
    let latestArchiveIndex = 0;
    let lastClientX = startX;
    let lastClientY = startY;
    let autoScrollRaf = null;

    const getTrashColumnRect = () => {
      const rect = trashZoneRef?.current?.getBoundingClientRect?.();
      if (rect && rect.width > 0 && rect.height > 0) return rect;
      const bodyRect = bodyRef?.current?.getBoundingClientRect?.();
      if (!bodyRect || bodyRect.width <= 0) return null;
      return {
        left: bodyRect.left,
        right: bodyRect.left + 120,
        top: bodyRect.top,
        bottom: bodyRect.bottom,
        width: 120,
        height: bodyRect.height
      };
    };

    const isPointInTrashZone = (clientX, clientY) => {
      if (mode !== "move" || !onTrashActivity) return false;
      const rect = getTrashColumnRect();
      if (!rect) return false;
      return clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    };

    const isPointOverFarLeftTrash = (clientX, clientY) => {
      if (mode !== "move" || !onTrashActivity) return false;
      const rect = getTrashColumnRect();
      if (!rect) return false;
      const farLeftThreshold = rect.left + Math.min(76, Math.max(48, rect.width * 0.34));
      return clientX <= farLeftThreshold && clientY >= rect.top && clientY <= rect.bottom;
    };

    const isPointOverArchive = (clientX, clientY) => {
      if (mode !== "move" || !onArchiveActivity) return false;
      const rect = archivePanelRef?.current?.getBoundingClientRect?.();
      if (rect && rect.width > 0 && rect.height > 0) {
        return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
      }
      const bodyRect = bodyRef?.current?.getBoundingClientRect?.();
      if (!bodyRect || bodyRect.width <= 0) return false;
      return (
        clientX >= bodyRect.right - 72 &&
        clientX <= bodyRect.right + 24 &&
        clientY >= bodyRect.top &&
        clientY <= bodyRect.bottom
      );
    };

    const computeArchiveInsertIndex = (clientX, clientY) => {
      const listEl = archivePanelRef?.current?.querySelector?.(".activity-day-view-archive-list");
      if (!listEl) return 0;
      const rect = listEl.getBoundingClientRect();
      const pad = 10;
      const gap = 8;
      const cardW = 216;
      const cardH = 192;
      const innerWidth = Math.max(cardW, rect.width - pad * 2);
      const cols = Math.max(1, Math.floor((innerWidth + gap) / (cardW + gap)));
      const relX = Math.max(0, clientX - rect.left - pad);
      const relY = Math.max(0, clientY - rect.top - pad + listEl.scrollTop);
      const col = Math.max(0, Math.min(cols - 1, Math.floor((relX + gap / 2) / (cardW + gap))));
      const row = Math.max(0, Math.floor((relY + gap / 2) / (cardH + gap)));
      return Math.max(0, Math.min(archiveItemCount, row * cols + col));
    };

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

    const updateFromPointer = (clientX, clientY) => {
      const scrollDelta = (gridScrollRef?.current?.scrollTop || 0) - startScrollTop;
      const dy = (clientY - startY) + scrollDelta;
      latestInTrashZone = isPointInTrashZone(clientX, clientY);
      latestOverTrash = latestInTrashZone && isPointOverFarLeftTrash(clientX, clientY);
      latestOverArchive = latestInTrashZone ? false : isPointOverArchive(clientX, clientY);
      if (latestOverArchive) {
        latestArchiveIndex = computeArchiveInsertIndex(clientX, clientY);
      }

      const canvasRect = canvasRef?.current?.getBoundingClientRect?.();

      if (mode === "move" && canvasRect && canvasRect.height > 0) {
        const computed = computeTimelineMoveMinutes({
          clientY,
          canvasTop: canvasRect.top,
          hourHeight,
          durationMin: origDuration,
          grabOffsetMin,
          snapMinutes
        });
        latestStartMin = computed.startMin;
        latestEndMin = computed.endMin;
      } else {
        const computed = computeScheduleDragMinutes({
          mode,
          origStartMin,
          origEndMin,
          effectiveDy: dy,
          hourHeight,
          moveSnapMinutes: snapMinutes,
          resizeSnapMinutes,
          minDurationMin: MIN_DURATION_MIN
        });
        latestStartMin = computed.startMin;
        latestEndMin = computed.endMin;
      }

      const nextStart = dateFromMinute(dayStart, latestStartMin);
      const nextEnd = dateFromMinute(dayStart, latestEndMin);
      const violation = (latestOverArchive || latestInTrashZone) ? null : buildCandidateCheck(nextStart, nextEnd);

      setActiveDrag({
        id: entry.calendarId,
        title: entry.title,
        color: entry.color?.border || "#16a34a",
        origStart: entry.start,
        origEnd: entry.end,
        isRecurring: Boolean(entry.source?.recurringEventId),
        mode,
        start: nextStart,
        end: nextEnd,
        startMin: latestStartMin,
        endMin: latestEndMin,
        clientX,
        clientY,
        dragCardWidth,
        dragCardHeight,
        isDetachedToCursor: mode === "move" && (latestOverArchive || latestInTrashZone),
        isOverArchive: latestOverArchive,
        isInTrashZone: latestInTrashZone,
        isOverTrash: latestOverTrash,
        archiveInsertIndex: latestArchiveIndex,
        isConflicting: Boolean(violation)
      });
    };

    const runAutoScroll = () => {
      autoScrollRaf = null;
      if (!moved || latestOverArchive || latestInTrashZone) return;
      const scroller = gridScrollRef?.current;
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      const delta = computeAutoScrollDelta(lastClientY, rect, hourHeight);
      if (delta !== 0) {
        const prevTop = scroller.scrollTop;
        if (typeof scroller.scrollTo === "function") {
          scroller.scrollTo({ top: prevTop + delta, behavior: "instant" });
        } else {
          scroller.scrollTop = prevTop + delta;
        }
        if (scroller.scrollTop !== prevTop) {
          updateFromPointer(lastClientX, lastClientY);
        }
        autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      }
    };

    const ensureAutoScroll = () => {
      if (autoScrollRaf !== null || !moved || latestOverArchive || latestInTrashZone) return;
      const scroller = gridScrollRef?.current;
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      if (computeAutoScrollDelta(lastClientY, rect, hourHeight) !== 0) {
        autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      }
    };

    const handlePointerMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < dragThresholdPx) return;
      moved = true;
      lastClientX = moveEvent.clientX;
      lastClientY = moveEvent.clientY;
      updateFromPointer(lastClientX, lastClientY);
      ensureAutoScroll();
    };

    const cleanup = () => {
      if (autoScrollRaf !== null) {
        window.cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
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

      if (latestOverTrash) {
        setDraftTimes((current) => {
          if (!current.has(entry.calendarId)) return current;
          const next = new Map(current);
          next.delete(entry.calendarId);
          return next;
        });
        onTrashActivity?.(entry);
        return;
      }

      if (latestInTrashZone) {
        // Released inside the left column but not at the far-left edge: cancel safely without deleting.
        return;
      }

      if (latestOverArchive) {
        setDraftTimes((current) => {
          if (!current.has(entry.calendarId)) return current;
          const next = new Map(current);
          next.delete(entry.calendarId);
          return next;
        });
        onArchiveActivity?.(entry, latestArchiveIndex);
        return;
      }

      if (latestStartMin === origStartMin && latestEndMin === origEndMin) return;
      const nextStart = dateFromMinute(dayStart, latestStartMin);
      const nextEnd = dateFromMinute(dayStart, latestEndMin);
      const violation = buildCandidateCheck(nextStart, nextEnd);
      if (violation) {
        onShowWarning?.(formatScheduleConstraintError(violation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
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
  }, [dayStart, hourHeight, snapMinutes, resizeSnapMinutes, dayTimedEntries, draftTimes, gridScrollRef, canvasRef, bodyRef, archivePanelRef, trashZoneRef, archiveItemCount, onArchiveActivity, onTrashActivity, onShowWarning]);

  const discardDraft = useCallback((calendarId) => {
    setDraftTimes((current) => {
      if (!current.has(calendarId)) return current;
      const next = new Map(current);
      next.delete(calendarId);
      return next;
    });
  }, []);

  const stageDraftTime = useCallback((entry, nextStart, nextEnd) => {
    if (!entry || entry.isLocked) {
      onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข");
      return false;
    }
    if (!(nextStart instanceof Date) || !(nextEnd instanceof Date)) return false;
    const durationMin = Math.round((nextEnd.getTime() - nextStart.getTime()) / 60000);
    if (!Number.isFinite(durationMin) || durationMin < MIN_DURATION_MIN) {
      onShowWarning?.(`เวลาสิ้นสุดต้องมากกว่าเวลาเริ่มอย่างน้อย ${MIN_DURATION_MIN} นาที`);
      return false;
    }
    const origStartMs = (entry.origStart || entry.start)?.getTime?.();
    const origEndMs = (entry.origEnd || entry.end)?.getTime?.();
    if (nextStart.getTime() === origStartMs && nextEnd.getTime() === origEndMs) {
      discardDraft(entry.calendarId);
      return true;
    }
    const existingEntries = dayTimedEntries.map((item) => ({
      id: item.calendarId,
      title: item.title,
      start: item.origStart || item.start,
      end: item.origEnd || item.end
    }));
    const candidateEntries = existingEntries.map((item) => (
      item.id === entry.calendarId ? { ...item, start: nextStart, end: nextEnd } : item
    ));
    const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
    if (violation) {
      onShowWarning?.(formatScheduleConstraintError(violation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
    }
    setDraftTimes((current) => {
      const next = new Map(current);
      next.set(entry.calendarId, { start: nextStart, end: nextEnd });
      return next;
    });
    return true;
  }, [dayTimedEntries, discardDraft, onShowWarning]);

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

    const targetEntry = dayTimedEntries.find((item) => item.calendarId === calendarId);
    if (targetEntry?.source?.isSharedPreview) {
      onRequireSaveSharedActivity?.("บันทึกการแก้ไข");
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
  }, [draftTimes, savingIds, onSaveTimes, dayTimedEntries, onShowWarning, onRequireSaveSharedActivity]);

  return {
    draftTimes,
    activeDrag,
    savingIds,
    justDraggedRef,
    startDrag,
    stageDraftTime,
    saveDraft,
    discardDraft
  };
}
