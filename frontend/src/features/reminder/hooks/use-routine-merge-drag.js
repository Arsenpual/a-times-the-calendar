import { useCallback, useRef, useState } from "react";
import { REMINDER_TYPE } from "../lib/reminder-due-logic.js";

const DRAG_THRESHOLD_PX = 4;
const DRAG_IGNORE_SELECTOR = [
  ".reminder-routine-action",
  ".reminder-routine-switch",
  ".reminder-routine-menu-btn",
  ".reminder-once-switch",
  ".reminder-once-menu-btn",
  "input",
  "select",
  "textarea",
  "a"
].join(", ");

function isPointInRect(x, y, rect) {
  return Boolean(rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom);
}

function findMergeTargetAtPoint(clientX, clientY, expectedTargetKind) {
  if (typeof document === "undefined" || typeof document.elementFromPoint !== "function") {
    return null;
  }
  const el = document.elementFromPoint(clientX, clientY);
  const target = el?.closest?.(`[data-merge-target-kind="${expectedTargetKind}"]`);
  if (!target) return null;
  const id = target.getAttribute("data-merge-target-id");
  if (!id) return null;
  return { id, rect: target.getBoundingClientRect() };
}

/**
 * Bidirectional tactile pointer drag-and-drop for merging Routine <-> Once-At cards.
 * Supports:
 * - Dragging a Routine card onto a Once-At (or Hybrid) card
 * - Dragging a Once-At card onto a Routine card
 * Includes anti-flicker hysteresis when a 1x target card expands to 2x preview on hover.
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
    if (!isRoutineSource && !isOnceSource) return;
    if (event.button !== 0 && event.pointerType === "mouse") return;
    if (event.target?.closest?.(DRAG_IGNORE_SELECTOR)) return;

    const sourceKind = isRoutineSource ? "routine" : "once";
    const expectedTargetKind = isRoutineSource ? "once" : "routine";

    const startX = event.clientX;
    const startY = event.clientY;
    const sourceRect = event.currentTarget?.getBoundingClientRect?.();
    const width = sourceRect ? Math.min(264, Math.max(196, Math.round(sourceRect.width))) : 224;
    const height = sourceRect ? Math.min(180, Math.max(116, Math.round(sourceRect.height * 0.68))) : 140;

    let moved = false;
    let lockedTargetId = null;
    let lockedOriginRect = null;
    const prevUserSelect = document.body.style.userSelect;

    const cleanup = () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerCancel);
      window.removeEventListener("keydown", handleKeyDown);
      document.body.style.userSelect = prevUserSelect;
    };

    const resolveHoveredTarget = (clientX, clientY) => {
      const hit = findMergeTargetAtPoint(clientX, clientY, expectedTargetKind);
      if (hit) {
        if (hit.id !== lockedTargetId) {
          lockedTargetId = hit.id;
          lockedOriginRect = hit.rect;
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
      const hoveredTargetId = resolveHoveredTarget(moveEvent.clientX, moveEvent.clientY);
      setActiveDrag({
        sourceKind,
        sourceId: sourceReminder.id,
        sourceReminder,
        clientX: moveEvent.clientX,
        clientY: moveEvent.clientY,
        width,
        height,
        hoveredTargetId
      });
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
