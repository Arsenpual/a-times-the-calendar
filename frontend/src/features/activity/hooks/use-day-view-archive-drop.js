import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toDayTabKey } from "../components/day-view-tabs.jsx";

const ONE_HOUR_MS = 60 * 60 * 1000;
const STAGED_PREFIX = "archive-staged:";
const INTERACTIVE_DRAG_IGNORE = 'button, select, textarea, input[type="datetime-local"], .activity-day-view-archive-tag-input';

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

export function useDayViewArchiveDrop({ archive, activeTabKey, onOpenTargetTab, onScrollToMinute }) {
  const draggingItemRef = useRef(null);
  const dragDepthRef = useRef(0);
  const autoOpenedKeyRef = useRef(null);
  const [draggingArchiveId, setDraggingArchiveId] = useState(null);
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

  const resetDragState = () => {
    draggingItemRef.current = null;
    dragDepthRef.current = 0;
    autoOpenedKeyRef.current = null;
    setDraggingArchiveId(null);
    setIsScheduleDropActive(false);
    setDropPreview(null);
  };

  const handleCardDragStart = (event, item) => {
    if (event.target?.closest?.(INTERACTIVE_DRAG_IGNORE)) {
      event.preventDefault();
      return;
    }
    draggingItemRef.current = item;
    dragDepthRef.current = 0;
    autoOpenedKeyRef.current = null;
    setDraggingArchiveId(item.archiveId);
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-times-archive-id", item.archiveId);
      event.dataTransfer.setData("text/plain", item.title || "");
      const cardEl = event.currentTarget;
      if (cardEl && typeof event.dataTransfer.setDragImage === "function") {
        const rect = cardEl.getBoundingClientRect();
        event.dataTransfer.setDragImage(cardEl, Math.round(rect.width / 2), Math.round(rect.height / 2));
      }
    }
  };

  const handleCardDragEnd = () => {
    resetDragState();
  };

  const handleScheduleDragEnter = (event) => {
    const item = draggingItemRef.current;
    if (!item) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    const resolved = resolveArchiveDropSchedule(item);
    setIsScheduleDropActive(true);
    setDropPreview({ title: item.title, ...resolved });
    const targetKey = toDayTabKey(resolved.targetDate);
    if (autoOpenedKeyRef.current !== targetKey) {
      autoOpenedKeyRef.current = targetKey;
      if (targetKey !== activeTabKey) {
        onOpenTargetTab?.(targetKey);
      }
    }
  };

  const handleScheduleDragOver = (event) => {
    if (!draggingItemRef.current) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  };

  const handleScheduleDragLeave = () => {
    if (!draggingItemRef.current) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsScheduleDropActive(false);
      setDropPreview(null);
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
    resetDragState();

    const resolved = resolveArchiveDropSchedule(item);
    const stagedId = `${STAGED_PREFIX}${item.archiveId}`;
    setStagedDrops((current) => {
      const next = new Map(current);
      next.set(stagedId, {
        stagedId,
        archiveId: item.archiveId,
        item,
        start: resolved.start,
        end: resolved.end
      });
      return next;
    });
    onOpenTargetTab?.(toDayTabKey(resolved.targetDate));
    onScrollToMinute?.(resolved.start.getHours() * 60 + resolved.start.getMinutes());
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
        const next = new Map(current);
        next.delete(stagedId);
        return next;
      });
    }
  }, [stagedDrops, savingStagedIds, archive]);

  return {
    draggingArchiveId,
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
