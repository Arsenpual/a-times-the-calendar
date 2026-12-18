import { useCallback, useRef, useState } from "react";
import { REMINDER_TYPE } from "../lib/reminder-due-logic.js";

const DRAG_THRESHOLD_PX = 4;
const AUTO_SCROLL_EDGE_PX = 140;
const DRAG_IGNORE_SELECTOR = [
  ".reminder-routine-action",
  ".reminder-routine-switch",
  ".reminder-routine-menu-btn",
  ".reminder-once-switch",
  ".reminder-once-menu-btn",
  ".reminder-weekly-switch",
  ".reminder-weekly-menu-btn",
  ".reminder-weekly-day",
  "input",
  "select",
  "textarea",
  "a"
].join(", ");

/**
 * Progressive 4-tier auto-scroll curve adapted directly from Activity Mode Day View
 * (`use-day-view-schedule-drag.js`).
 */
function computeAutoScrollDelta(clientY, rect) {
  const visibleTop = Math.max(rect.top, 0);
  const visibleBottom = Math.min(rect.bottom, window.innerHeight);

  const speedForPenetration = (penetration) => {
    const t = Math.min(1.4, penetration / AUTO_SCROLL_EDGE_PX);
    let base;
    if (t < 0.3) base = 3 + (t / 0.3) * 3;
    else if (t < 0.62) base = 8 + ((t - 0.3) / 0.32) * 8;
    else if (t < 0.88) base = 18 + ((t - 0.62) / 0.26) * 14;
    else base = 36 + ((t - 0.88) / 0.52) * 24;
    return Math.round(base);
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

function isPointInRect(x, y, rect) {
  return Boolean(rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
}

function findMergeTargetAtPoint(clientX, clientY, expectedTargetKinds) {
  if (typeof document === "undefined" || typeof document.elementFromPoint !== "function") {
    return null;
  }
  const kinds = Array.isArray(expectedTargetKinds) ? expectedTargetKinds : [expectedTargetKinds];
  const selector = kinds.map((kind) => `[data-merge-target-kind="${kind}"]`).join(", ");
  const el = document.elementFromPoint(clientX, clientY);
  const target = el?.closest?.(selector);
  if (!target) return null;
  const id = target.getAttribute("data-merge-target-id");
  if (!id) return null;
  return { id, rect: target.getBoundingClientRect() };
}

/**
 * Bidirectional tactile pointer drag-and-drop for merging Routine <-> Once-At / Weekly cards.
 * Supports:
 * - Dragging a Routine card onto a Once-At, Weekly, or existing Hybrid card
 * - Dragging a Once-At or Weekly card onto a Routine card
 * - Progressive edge auto-scroll matching Activity Mode Day View
 * - Anti-flicker hysteresis when a 1x target card expands to 2x preview on hover
 */
export function useRoutineMergeDrag({ onMergeRoutine }) {
  const [activeDrag, setActiveDrag] = useState(null);
  const justDraggedRef = useRef(false);

  const consumeJustDragged = useCallback(() => {
    if (!justDraggedRef.current) return false;
    justDraggedRef.current = false;
    return true;
  }, []);

  const startMergeDrag = useCallback((event, sourceReminder) => {
    if (!sourceReminder) return;
    const isRoutineSource = sourceReminder.type === REMINDER_TYPE.ROUTINE;
    const isOnceSource =
      sourceReminder.type === REMINDER_TYPE.ONCE_AT &&
      !sourceReminder.routineId &&
      !sourceReminder.completedAt;
    const isWeeklySource =
      sourceReminder.type === REMINDER_TYPE.WEEKLY &&
      !sourceReminder.routineId;
    if (!isRoutineSource && !isOnceSource && !isWeeklySource) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (event.target?.closest?.(DRAG_IGNORE_SELECTOR)) return;

    const sourceKind = isRoutineSource ? "routine" : (isWeeklySource ? "weekly" : "once");
    const expectedTargetKinds = isRoutineSource ? ["once", "weekly"] : ["routine"];

    const startX = event.clientX;
    const startY = event.clientY;
    const scrollContainer = event.currentTarget?.closest?.(".reminders-scroll-area") || null;
    const sourceRect = event.currentTarget?.getBoundingClientRect?.();
    const width = sourceRect ? Math.min(264, Math.max(196, Math.round(sourceRect.width))) : 224;
    const height = sourceRect ? Math.min(180, Math.max(116, Math.round(sourceRect.height * 0.68))) : 140;

    let moved = false;
    let lastClientX = startX;
    let lastClientY = startY;
    let autoScrollRaf = null;
    let lockedTargetId = null;
    let lockedOriginRect = null;
    const prevUserSelect = document.body.style.userSelect;

    const cleanup = () => {
      if (autoScrollRaf !== null) {
        window.cancelAnimationFrame(autoScrollRaf);
        autoScrollRaf = null;
      }
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.userSelect = prevUserSelect;
    };

    const resolveHoveredTarget = (clientX, clientY) => {
      const hit = findMergeTargetAtPoint(clientX, clientY, expectedTargetKinds);
      if (hit) {
        if (hit.id !== lockedTargetId) {
          lockedTargetId = hit.id;
          lockedOriginRect = {
            left: hit.rect.left,
            right: hit.rect.right,
            top: hit.rect.top,
            bottom: hit.rect.bottom
          };
        }
        return lockedTargetId;
      }
      // Hysteresis: if the 1x target expanded to span 2 and reflowed onto another grid row,
      // keep it hovered while the pointer stays inside its original pre-expansion footprint.
      if (lockedTargetId && isPointInRect(clientX, clientY, lockedOriginRect)) {
        return lockedTargetId;
      }
      lockedTargetId = null;
      lockedOriginRect = null;
      return null;
    };

    const updateFromPointer = (clientX, clientY) => {
      const hoveredTargetId = resolveHoveredTarget(clientX, clientY);
      setActiveDrag({
        sourceKind,
        sourceId: sourceReminder.id,
        sourceReminder,
        clientX,
        clientY,
        width,
        height,
        hoveredTargetId
      });
    };

    const runAutoScroll = () => {
      autoScrollRaf = null;
      if (!moved || !scrollContainer) return;
      const rect = scrollContainer.getBoundingClientRect();
      const delta = computeAutoScrollDelta(lastClientY, rect);
      if (delta !== 0) {
        const prevTop = scrollContainer.scrollTop;
        if (typeof scrollContainer.scrollTo === "function") {
          scrollContainer.scrollTo({ top: prevTop + delta, behavior: "instant" });
        } else {
          scrollContainer.scrollTop = prevTop + delta;
        }
        const scrollDiff = scrollContainer.scrollTop - prevTop;
        if (scrollDiff !== 0) {
          if (lockedOriginRect) {
            lockedOriginRect = {
              ...lockedOriginRect,
              top: lockedOriginRect.top - scrollDiff,
              bottom: lockedOriginRect.bottom - scrollDiff
            };
          }
          updateFromPointer(lastClientX, lastClientY);
        }
        autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      }
    };

    const ensureAutoScroll = () => {
      if (autoScrollRaf !== null || !moved || !scrollContainer) return;
      const rect = scrollContainer.getBoundingClientRect();
      if (computeAutoScrollDelta(lastClientY, rect) !== 0) {
        autoScrollRaf = window.requestAnimationFrame(runAutoScroll);
      }
    };

    const handlePointerMove = (moveEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      if (!moved) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
        moved = true;
        document.body.style.userSelect = "none";
        window.getSelection?.()?.removeAllRanges?.();
      }
      moveEvent.preventDefault();
      lastClientX = moveEvent.clientX;
      lastClientY = moveEvent.clientY;
      updateFromPointer(lastClientX, lastClientY);
      ensureAutoScroll();
    };

    const finishDrag = (commitDrop) => {
      cleanup();
      if (moved) {
        justDraggedRef.current = true;
        window.setTimeout(() => {
          justDraggedRef.current = false;
        }, 0);
        if (commitDrop && lockedTargetId) {
          if (sourceKind === "routine") {
            onMergeRoutine?.(lockedTargetId, sourceReminder.id);
          } else {
            onMergeRoutine?.(sourceReminder.id, lockedTargetId);
          }
        }
      }
      setActiveDrag(null);
    };

    const handlePointerUp = () => finishDrag(true);
    const handlePointerCancel = () => finishDrag(false);
    const handleKeyDown = (keyEvent) => {
      if (keyEvent.key === "Escape") finishDrag(false);
    };

    window.addEventListener("pointermove", handlePointerMove, { passive: false });
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);
    window.addEventListener("keydown", handleKeyDown);
  }, [onMergeRoutine]);

  return {
    activeMergeDrag: activeDrag,
    startMergeDrag,
    consumeJustDragged
  };
}
