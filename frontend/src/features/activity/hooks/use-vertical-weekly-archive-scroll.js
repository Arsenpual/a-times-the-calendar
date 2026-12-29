import { useEffect, useLayoutEffect, useRef } from "react";
import { isSameDay } from "../../../shared/lib/date-utils.js";
import { isPointOverArchivePanel } from "../lib/archive-schedule-utils.js";

const EDGE_ZONE_X = 56;
const EDGE_ZONE_Y = 140;
const HOURS_GUTTER_OFFSET = 58;
const HEADER_OFFSET = 54;

/**
 * Computes the horizontal scrollLeft that places `colIndex` in the horizontal
 * center of the visible timeline area (clamped to [0, maxScrollLeft]).
 * Example with 3 visible columns (colWidth=280, visibleWidth=840):
 *   Day 1 (0) -> 0    ([1] 2 3)
 *   Day 2 (1) -> 0    (1 [2] 3)
 *   Day 3 (2) -> 280  (2 [3] 4)
 *   Day 4 (3) -> 560  (3 [4] 5)
 *   Day 5 (4) -> 840  (4 [5] 6)
 *   Day 6 (5) -> 1120 (5 [6] 7)
 *   Day 7 (6) -> 1120 (5 6 [7])
 */
export function computeCenteredColumnScrollLeft({ colIndex, colWidth = 280, clientWidth, scrollWidth }) {
  const visibleWidth = Math.max(0, clientWidth - HOURS_GUTTER_OFFSET);
  const maxScrollLeft = Math.max(0, scrollWidth - clientWidth);
  const rawTargetLeft = colIndex * colWidth - (visibleWidth - colWidth) / 2;
  return Math.max(0, Math.min(maxScrollLeft, Math.round(rawTargetLeft)));
}

/**
 * Matches Day View's 4-stage auto-scroll speed curve (3 -> 6 -> 16 -> 32 -> 60 px/frame).
 */
function speedForPenetration(penetration, zone) {
  if (penetration <= 0) return 0;
  const t = Math.min(1.4, penetration / zone);
  if (t < 0.3) return 3 + (t / 0.3) * 3;
  if (t < 0.62) return 8 + ((t - 0.3) / 0.32) * 8;
  if (t < 0.88) return 18 + ((t - 0.62) / 0.26) * 14;
  return 36 + ((t - 0.88) / 0.52) * 24;
}

/**
 * Coordinates two archive-drag scrolling behaviors on the 7-day vertical timeline:
 * 1. Centers the activity's target start-date column into the visible viewport once
 *    when its week is shown (never locked to a fixed day of the week).
 * 2. Smooth, responsive 2D edge auto-scroll matching Day View's speed curve, guarded
 *    so entering from the right-side archive panel never accidentally scrolls right.
 */
export function useVerticalWeeklyArchiveScroll({
  weekArchiveDrag,
  dayColumns,
  hourHeight = 64,
  colWidth = 280,
  scrollRef,
  userScrolledXRef = null,
  lastProgrammaticScrollLeftRef = null
}) {
  const scrolledTargetKeyRef = useRef(null);
  const hasEnteredInteriorXRef = useRef(false);
  const pointerRef = useRef({ x: null, y: null });
  const rafRef = useRef(null);

  const matchedCol = (() => {
    if (!weekArchiveDrag?.start) return null;
    const targetDate = new Date(weekArchiveDrag.start);
    if (Number.isNaN(targetDate.getTime())) return null;
    return dayColumns.find((col) => isSameDay(col.day, targetDate)) || null;
  })();
  const matchedColIndex = matchedCol ? matchedCol.index : -1;
  const matchedColKey = matchedCol ? matchedCol.dayKey : "";
  const dragArchiveId = weekArchiveDrag?.archiveId || "";

  // 1. Center the activity's own start-date column inside the visible timeline viewport.
  useLayoutEffect(() => {
    if (!dragArchiveId) {
      scrolledTargetKeyRef.current = null;
      hasEnteredInteriorXRef.current = false;
      return undefined;
    }
    if (matchedColIndex < 0 || !matchedColKey) return undefined;

    const focusKey = `${dragArchiveId}:${matchedColKey}`;
    if (scrolledTargetKeyRef.current === focusKey) return undefined;

    if (userScrolledXRef) userScrolledXRef.current = true;
    hasEnteredInteriorXRef.current = false;

    const applyCenterScroll = () => {
      const el = scrollRef.current;
      if (!el) return;
      if (userScrolledXRef) userScrolledXRef.current = true;
      const nextScrollLeft = computeCenteredColumnScrollLeft({
        colIndex: matchedColIndex,
        colWidth,
        clientWidth: el.clientWidth,
        scrollWidth: el.scrollWidth
      });
      if (lastProgrammaticScrollLeftRef) {
        lastProgrammaticScrollLeftRef.current = nextScrollLeft;
      }
      if (typeof el.scrollTo === "function") {
        el.scrollTo({ left: nextScrollLeft, behavior: "instant" });
      } else {
        el.scrollLeft = nextScrollLeft;
      }
    };

    applyCenterScroll();
    const frameId = window.requestAnimationFrame(() => {
      applyCenterScroll();
      scrolledTargetKeyRef.current = focusKey;
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [dragArchiveId, matchedColIndex, matchedColKey, colWidth, scrollRef, userScrolledXRef, lastProgrammaticScrollLeftRef]);

  // 2. Responsive Day-View-grade 2D edge auto-scroll while dragging an archive card.
  useEffect(() => {
    if (!weekArchiveDrag) {
      pointerRef.current = { x: null, y: null };
      hasEnteredInteriorXRef.current = false;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return undefined;
    }

    const zoomScaleY = Math.max(1, Math.min(3.5, hourHeight / 64));

    const computeDeltas = (x, y, rect) => {
      const visibleLeft = Math.max(rect.left + HOURS_GUTTER_OFFSET, 0);
      const visibleRight = Math.min(rect.right, window.innerWidth);
      const visibleTop = Math.max(rect.top + HEADER_OFFSET, 0);
      const visibleBottom = Math.min(rect.bottom, window.innerHeight);

      // Wait until the pointer has moved past the right entry edge (leaving the archive panel)
      // before enabling right-edge horizontal auto-scroll.
      if (x < visibleRight - EDGE_ZONE_X) {
        hasEnteredInteriorXRef.current = true;
      }

      let dx = 0;
      if (x < visibleLeft + EDGE_ZONE_X) {
        dx = -Math.round(speedForPenetration(visibleLeft + EDGE_ZONE_X - x, EDGE_ZONE_X));
      } else if (hasEnteredInteriorXRef.current && x > visibleRight - EDGE_ZONE_X) {
        dx = Math.round(speedForPenetration(x - (visibleRight - EDGE_ZONE_X), EDGE_ZONE_X));
      }

      let dy = 0;
      if (y < visibleTop + EDGE_ZONE_Y) {
        dy = -Math.round(speedForPenetration(visibleTop + EDGE_ZONE_Y - y, EDGE_ZONE_Y) * zoomScaleY);
      } else if (y > visibleBottom - EDGE_ZONE_Y) {
        dy = Math.round(speedForPenetration(y - (visibleBottom - EDGE_ZONE_Y), EDGE_ZONE_Y) * zoomScaleY);
      }

      return { dx, dy };
    };

    const step = () => {
      rafRef.current = null;
      const container = scrollRef.current;
      const { x, y } = pointerRef.current;
      if (!container || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (isPointOverArchivePanel(x, y)) return;

      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const { dx, dy } = computeDeltas(x, y, rect);
      if (dx === 0 && dy === 0) return;

      const prevLeft = container.scrollLeft;
      const prevTop = container.scrollTop;
      const nextLeft = prevLeft + dx;
      const nextTop = prevTop + dy;
      if (userScrolledXRef && dx !== 0) userScrolledXRef.current = true;
      if (typeof container.scrollTo === "function") {
        container.scrollTo({ left: nextLeft, top: nextTop, behavior: "instant" });
      } else {
        container.scrollLeft = nextLeft;
        container.scrollTop = nextTop;
      }
      if (container.scrollLeft !== prevLeft || container.scrollTop !== prevTop) {
        rafRef.current = window.requestAnimationFrame(step);
      }
    };

    const handleWindowDragOver = (event) => {
      if (event.clientX === 0 && event.clientY === 0) return;
      if (isPointOverArchivePanel(event.clientX, event.clientY)) {
        if (rafRef.current !== null) {
          window.cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
        return;
      }
      pointerRef.current = { x: event.clientX, y: event.clientY };
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(step);
      }
    };

    window.addEventListener("dragover", handleWindowDragOver);
    return () => {
      window.removeEventListener("dragover", handleWindowDragOver);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [weekArchiveDrag, hourHeight, scrollRef, userScrolledXRef]);
}
