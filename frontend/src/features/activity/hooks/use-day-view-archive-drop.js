import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toDayTabKey } from "../components/day-view-tabs.jsx";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
import { computeArchiveCanvasMinutes } from "../lib/day-view-drag-preview.js";

const ONE_HOUR_MS = 60 * 60 * 1000;
const STAGED_PREFIX = "archive-staged:";
const INTERACTIVE_DRAG_IGNORE = 'button, select, textarea, input[type="datetime-local"], input[type="date"], input[type="time"], input[type="number"], .activity-day-view-archive-tag-input';
const AUTO_SCROLL_EDGE_PX = 140;
const TRANSPARENT_DRAG_IMAGE = (() => {
  if (typeof Image === "undefined") return null;
  const img = new Image();
  img.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  return img;
})();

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

function parseValidDate(value) {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function isStagedArchiveId(id) {
  return typeof id === "string" && id.startsWith(STAGED_PREFIX);
}

/**
 * Resolves the target date and start/end times when an archived activity is
 * dropped onto the Day View timeline:
 * - No date/time -> today, starting at current time, 1 hour duration.
 * - Has start & end -> keep scheduled date and times.
 * - Has only start or only end -> keep that date and fill 1 hour duration.
 */
export function resolveArchiveDropSchedule(item, now = new Date()) {
  const rawStart = parseValidDate(item?.start);
  const rawEnd = parseValidDate(item?.end);

  if (rawStart && rawEnd) {
    return {
      start: rawStart,
      end: rawEnd,
      targetDate: rawStart,
      hasDefinedDate: true,
      usesCurrentTime: false
    };
  }

  if (rawStart) {
    return {
      start: rawStart,
      end: new Date(rawStart.getTime() + ONE_HOUR_MS),
      targetDate: rawStart,
      hasDefinedDate: true,
      usesCurrentTime: false
    };
  }

  if (rawEnd) {
    const start = new Date(rawEnd.getTime() - ONE_HOUR_MS);
    return {
      start,
      end: rawEnd,
      targetDate: start,
      hasDefinedDate: true,
      usesCurrentTime: false
    };
  }

  const start = new Date(now.getTime());
  start.setSeconds(0, 0);
  const end = new Date(start.getTime() + ONE_HOUR_MS);
  return {
    start,
    end,
    targetDate: start,
    hasDefinedDate: false,
    usesCurrentTime: true
  };
}

export function useDayViewArchiveDrop({
  archive,
  day,
  hourHeight = 64,
  snapMinutes = 15,
  gridScrollRef = null,
  canvasRef = null,
  scheduleBarRef = null,
  archivePanelRef = null,
  categoryById = null,
  dayTimedEntriesRef = null,
  activeTabKey,
  onOpenTargetTab,
  onScrollToMinute,
  onShowWarning = null
}) {
  const draggingItemRef = useRef(null);
  const dragDepthRef = useRef(0);
  const autoOpenedKeyRef = useRef(null);
  const latestPreviewRef = useRef(null);
  const autoScrollRafRef = useRef(null);
  const lastDragXRef = useRef(null);
  const lastDragYRef = useRef(null);
  const [draggingArchiveId, setDraggingArchiveId] = useState(null);
  const [dragCursor, setDragCursor] = useState(null);
  const [isScheduleDropActive, setIsScheduleDropActive] = useState(false);
  const [dropPreview, setDropPreview] = useState(null);
  const [stagedDrops, setStagedDrops] = useState(() => new Map());
  const [savingStagedIds, setSavingStagedIds] = useState(() => new Set());

  // Prune staged drops if the source item was removed from the archive externally.
  useEffect(() => {
    const validIds = new Set((archive?.items || []).map((entry) => entry.archiveId));
    setStagedDrops((current) => {
      if (current.size === 0) return current;
      let changed = false;
      const next = new Map();
      for (const [stagedId, entry] of current.entries()) {
        if (validIds.has(entry.archiveId)) {
          next.set(stagedId, entry);
        } else {
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [archive?.items]);

  const stagedArchiveIds = useMemo(() => {
    const ids = new Set();
    for (const entry of stagedDrops.values()) ids.add(entry.archiveId);
    return ids;
  }, [stagedDrops]);

  const stopAutoScroll = () => {
    if (autoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
    lastDragXRef.current = null;
    lastDragYRef.current = null;
  };

  const resetDragState = () => {
    stopAutoScroll();
    draggingItemRef.current = null;
    dragDepthRef.current = 0;
    autoOpenedKeyRef.current = null;
    latestPreviewRef.current = null;
    setDraggingArchiveId(null);
    setDragCursor(null);
    setIsScheduleDropActive(false);
    setDropPreview(null);
  };

  const computeCanvasDropPreview = (event, item) => {
    const resolved = resolveArchiveDropSchedule(item);
    const durationMin = Math.max(15, Math.min(1440, Math.round((resolved.end.getTime() - resolved.start.getTime()) / 60000)));
    const accentColor = categoryById?.get?.(item.categoryId)?.color || item.color || "#16a34a";
    const canvasEl = canvasRef?.current;
    const step = Math.max(5, Math.min(60, snapMinutes || 15));

    const canvasRect = canvasEl?.getBoundingClientRect?.();
    if (canvasRect && canvasRect.height > 0 && day instanceof Date && Number.isFinite(event?.clientY)) {
      const { startMinute, endMinute } = computeArchiveCanvasMinutes({
        clientY: event.clientY,
        canvasTop: canvasRect.top,
        hourHeight,
        durationMin,
        snapMinutes: step
      });
      const start = new Date(day);
      start.setHours(Math.floor(startMinute / 60), startMinute % 60, 0, 0);
      const end = new Date(start.getTime() + durationMin * 60000);
      return {
        title: item.title || "กิจกรรมใหม่",
        start,
        end,
        startMinute,
        endMinute,
        targetDate: day,
        hasDefinedDate: true,
        usesCurrentTime: false,
        color: accentColor,
        isLiveCanvas: true
      };
    }

    const startMinute = resolved.start.getHours() * 60 + resolved.start.getMinutes();
    const endMinute = Math.min(1440, startMinute + durationMin);
    return {
      title: item.title || "กิจกรรมใหม่",
      ...resolved,
      startMinute,
      endMinute,
      color: accentColor,
      isLiveCanvas: false
    };
  };

  const handleCardDragStart = (event, item) => {
    if (event.target?.closest?.(INTERACTIVE_DRAG_IGNORE)) {
      event.preventDefault();
      return;
    }
    draggingItemRef.current = item;
    dragDepthRef.current = 0;
    autoOpenedKeyRef.current = null;
    latestPreviewRef.current = null;
    setDraggingArchiveId(item.archiveId);
    setDragCursor({ item, x: event.clientX, y: event.clientY });
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-times-archive-id", item.archiveId);
      event.dataTransfer.setData("text/plain", item.title || "");
      if (typeof event.dataTransfer.setDragImage === "function" && TRANSPARENT_DRAG_IMAGE) {
        // Hide browser's native faded/clipped ghost so only our crisp React
        // archive card ghost renders cleanly at the pointer.
        event.dataTransfer.setDragImage(TRANSPARENT_DRAG_IMAGE, 0, 0);
      }
    }
  };

  const handleCardDragEnd = () => {
    resetDragState();
  };

  const startAutoScrollIfNeeded = () => {
    if (autoScrollRafRef.current !== null) return;
    const stepScroll = () => {
      autoScrollRafRef.current = null;
      const item = draggingItemRef.current;
      const scroller = gridScrollRef?.current;
      const clientY = lastDragYRef.current;
      if (!item || !scroller || !Number.isFinite(clientY)) return;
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
          const nextPreview = computeCanvasDropPreview({ clientX: lastDragXRef.current, clientY }, item);
          latestPreviewRef.current = nextPreview;
          if (!nextPreview) {
            setIsScheduleDropActive(false);
            setDropPreview(null);
          } else {
            setIsScheduleDropActive(true);
            setDropPreview((current) => (
              current &&
              current.startMinute === nextPreview.startMinute &&
              current.endMinute === nextPreview.endMinute &&
              current.isLiveCanvas === nextPreview.isLiveCanvas
                ? current
                : nextPreview
            ));
          }
        }
        autoScrollRafRef.current = window.requestAnimationFrame(stepScroll);
      }
    };
    const scroller = gridScrollRef?.current;
    const clientY = lastDragYRef.current;
    if (scroller && Number.isFinite(clientY)) {
      const rect = scroller.getBoundingClientRect();
      if (computeAutoScrollDelta(clientY, rect, hourHeight) !== 0) {
        autoScrollRafRef.current = window.requestAnimationFrame(stepScroll);
      }
    }
  };

  // Keep auto-scrolling at max speed even when the pointer reaches the very top
  // or bottom edge of the screen (outside .activity-day-view-schedule).
  useEffect(() => {
    if (!draggingArchiveId) return undefined;
    const isOverArchivePanel = (clientX, clientY) => {
      const rect = archivePanelRef?.current?.getBoundingClientRect?.();
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
    };
    const applyPreviewFromEvent = (event, item) => {
      lastDragXRef.current = event.clientX;
      lastDragYRef.current = event.clientY;
      const nextPreview = computeCanvasDropPreview(event, item);
      latestPreviewRef.current = nextPreview;
      if (!nextPreview) {
        setIsScheduleDropActive(false);
        setDropPreview(null);
      } else {
        setIsScheduleDropActive(true);
        setDropPreview((current) => (
          current &&
          current.startMinute === nextPreview.startMinute &&
          current.endMinute === nextPreview.endMinute &&
          current.isLiveCanvas === nextPreview.isLiveCanvas
            ? current
            : nextPreview
        ));
      }
      startAutoScrollIfNeeded();
      return nextPreview;
    };

    const autoOpenTargetDayIfNeeded = (item) => {
      const targetStartDate = parseValidDate(item?.start);
      if (!targetStartDate) return;
      const targetKey = toDayTabKey(targetStartDate);
      if (autoOpenedKeyRef.current !== targetKey) {
        autoOpenedKeyRef.current = targetKey;
        if (targetKey !== activeTabKey) {
          onOpenTargetTab?.(targetKey);
        }
      }
    };

    const handleWindowDragOver = (event) => {
      const item = draggingItemRef.current;
      if (!item) return;
      if (event.clientX !== 0 || event.clientY !== 0) {
        setDragCursor((current) => (
          current && current.x === event.clientX && current.y === event.clientY
            ? current
            : { item, x: event.clientX, y: event.clientY }
        ));
      }
      if (isOverArchivePanel(event.clientX, event.clientY)) {
        stopAutoScroll();
        latestPreviewRef.current = null;
        setIsScheduleDropActive(false);
        setDropPreview(null);
        return;
      }
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      autoOpenTargetDayIfNeeded(item);
      applyPreviewFromEvent(event, item);
    };
    window.addEventListener("dragover", handleWindowDragOver);
    return () => {
      window.removeEventListener("dragover", handleWindowDragOver);
    };
  });

  const handleScheduleDragEnter = (event) => {
    const item = draggingItemRef.current;
    if (!item) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    lastDragXRef.current = event.clientX;
    lastDragYRef.current = event.clientY;
    const preview = computeCanvasDropPreview(event, item);
    latestPreviewRef.current = preview;
    if (!preview) {
      setIsScheduleDropActive(false);
      setDropPreview(null);
      startAutoScrollIfNeeded();
      return;
    }
    setIsScheduleDropActive(true);
    setDropPreview(preview);
    startAutoScrollIfNeeded();
    const targetStartDate = parseValidDate(item?.start);
    if (targetStartDate) {
      const targetKey = toDayTabKey(targetStartDate);
      if (autoOpenedKeyRef.current !== targetKey) {
        autoOpenedKeyRef.current = targetKey;
        if (targetKey !== activeTabKey) {
          onOpenTargetTab?.(targetKey);
        }
      }
    }
  };

  const handleScheduleDragOver = (event) => {
    const item = draggingItemRef.current;
    if (!item) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    lastDragXRef.current = event.clientX;
    lastDragYRef.current = event.clientY;
    const nextPreview = computeCanvasDropPreview(event, item);
    latestPreviewRef.current = nextPreview;
    if (!nextPreview) {
      setIsScheduleDropActive(false);
      setDropPreview(null);
      startAutoScrollIfNeeded();
      return;
    }
    setIsScheduleDropActive(true);
    setDropPreview((current) => (
      current &&
      current.startMinute === nextPreview.startMinute &&
      current.endMinute === nextPreview.endMinute &&
      current.isLiveCanvas === nextPreview.isLiveCanvas
        ? current
        : nextPreview
    ));
    startAutoScrollIfNeeded();
  };

  const handleScheduleDragLeave = (event) => {
    if (!draggingItemRef.current) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      const archiveRect = archivePanelRef?.current?.getBoundingClientRect?.();
      const enteringArchive = Boolean(
        archiveRect &&
        archiveRect.width > 0 &&
        Number.isFinite(event?.clientX) &&
        event.clientX >= archiveRect.left
      );
      if (enteringArchive) {
        stopAutoScroll();
        latestPreviewRef.current = null;
        setIsScheduleDropActive(false);
        setDropPreview(null);
      }
    }
  };

  const handleScheduleDrop = (event) => {
    let item = draggingItemRef.current;
    if (!item && event.dataTransfer) {
      const archiveId = event.dataTransfer.getData("application/x-times-archive-id");
      if (archiveId) {
        item = archive?.items?.find((entry) => entry.archiveId === archiveId) || null;
      }
    }
    if (!item) return;
    event.preventDefault();
    const finalPreview = latestPreviewRef.current || computeCanvasDropPreview(event, item);
    resetDragState();
    if (!finalPreview) return;

    const stagedId = `${STAGED_PREFIX}${item.archiveId}`;
    const currentEntries = dayTimedEntriesRef?.current || [];
    const existingEntries = currentEntries
      .filter((entry) => entry.calendarId !== stagedId)
      .map((entry) => ({
        id: entry.calendarId,
        title: entry.title,
        start: entry.start,
        end: entry.end
      }));
    const violation = detectScheduleConstraintViolation(existingEntries, [
      ...existingEntries,
      { id: stagedId, title: item.title, start: finalPreview.start, end: finalPreview.end }
    ]);
    if (violation) {
      onShowWarning?.(formatScheduleConstraintError(violation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
    }

    setStagedDrops((current) => {
      const next = new Map(current);
      next.set(stagedId, {
        stagedId,
        archiveId: item.archiveId,
        item,
        start: finalPreview.start,
        end: finalPreview.end
      });
      return next;
    });
    onOpenTargetTab?.(toDayTabKey(finalPreview.targetDate));
    if (!finalPreview.isLiveCanvas) {
      onScrollToMinute?.(finalPreview.start.getHours() * 60 + finalPreview.start.getMinutes());
    }
  };

  const discardStagedDrop = useCallback((stagedId) => {
    setStagedDrops((current) => {
      if (!current.has(stagedId)) return current;
      const next = new Map(current);
      next.delete(stagedId);
      return next;
    });
  }, []);

  const saveStagedDrop = useCallback(async (stagedId, overrideTimes = null) => {
    const staged = stagedDrops.get(stagedId);
    if (!staged || savingStagedIds.has(stagedId)) return false;
    const latestItem = archive?.items?.find((entry) => entry.archiveId === staged.archiveId) || staged.item;
    const start = overrideTimes?.start || staged.start;
    const end = overrideTimes?.end || staged.end;

    setSavingStagedIds((current) => new Set(current).add(stagedId));
    try {
      const ok = await archive?.onRestoreItem?.({
        ...latestItem,
        start: start.toISOString(),
        end: end.toISOString()
      });
      if (ok === false) return false;
      setStagedDrops((current) => {
        if (!current.has(stagedId)) return current;
        const next = new Map(current);
        next.delete(stagedId);
        return next;
      });
      return true;
    } finally {
      setSavingStagedIds((current) => {
        if (!current.has(stagedId)) return current;
        const next = new Set(current);
        next.delete(stagedId);
        return next;
      });
    }
  }, [stagedDrops, savingStagedIds, archive]);

  return {
    draggingArchiveId,
    dragCursor,
    isScheduleDropActive,
    dropPreview,
    stagedDrops,
    stagedArchiveIds,
    savingStagedIds,
    handleCardDragStart,
    handleCardDragEnd,
    handleScheduleDragEnter,
    handleScheduleDragOver,
    handleScheduleDragLeave,
    handleScheduleDrop,
    saveStagedDrop,
    discardStagedDrop
  };
}
