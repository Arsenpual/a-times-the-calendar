import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import { intersectRects, isPointInRect } from "../lib/day-view-drag-preview.js";
import ArchiveCardFields from "./archive-card-fields.jsx";
import LinkVaultSection from "./link-vault-section.jsx";

export const DEFAULT_ARCHIVE_WIDTH = 292;
export const MIN_ARCHIVE_WIDTH = 240;
export const ARCHIVE_COLLAPSE_THRESHOLD = 140;
export const MAX_ARCHIVE_WIDTH = 720;
export const ARCHIVE_CARD_WIDTH = 216;
export const ARCHIVE_CARD_HEIGHT = 192;

const INTERACTIVE_DRAG_IGNORE = 'button, select, textarea, input[type="datetime-local"], input[type="date"], input[type="time"], input[type="number"], .activity-day-view-archive-tag-input';
const TRANSPARENT_DRAG_IMAGE = (() => {
  if (typeof Image === "undefined") return null;
  const img = new Image();
  img.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  return img;
})();

const SORT_OPTIONS = [
  { key: "manual", label: "จัดเอง" },
  { key: "newest", label: "ล่าสุด" },
  { key: "date", label: "วันเวลา" },
  { key: "title", label: "ก-ฮ" },
  { key: "category", label: "หมวดหมู่" }
];

export function readInitialArchiveWidth(storageKey) {
  if (typeof window === "undefined" || !storageKey) return DEFAULT_ARCHIVE_WIDTH;
  try {
    const raw = Number(window.localStorage.getItem(storageKey));
    if (Number.isFinite(raw) && raw >= MIN_ARCHIVE_WIDTH && raw <= MAX_ARCHIVE_WIDTH) {
      return Math.round(raw);
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return DEFAULT_ARCHIVE_WIDTH;
}

/**
 * Single unified Activity Archive panel & card list shared by both Day View (1-day)
 * and Week Spine (7-day).
 */
export default function ActivityArchivePanel({
  panelId = "activity-day-view-archive-panel",
  panelClassName = "",
  panelRef: externalPanelRef = null,
  widthStorageKey = "times-day-view-archive-width",
  bodyRef = null,
  archive,
  linkVault = null,
  itemsOverride = null,
  categories = [],
  language = "th",
  // Dragging an archive card out (to timeline or week day) or internally to reorder
  draggingArchiveId = null,
  dragCursor: externalDragCursor = null,
  hideGhost = false,
  ghostPlacement = "pointer",
  ghostAccentFallback = "#16a34a",
  onCardDragStart,
  onCardDragEnd,
  onArchiveDragEnterPanel,
  // Incoming drag from timeline / week summary / daily planner into the archive
  externalIncomingDrag = null,
  onDropSlotPointerChange = null,
  summaryDrag = null,
  plannerArchiveHover = null,
  onClearSummaryDrag,
  // Bidirectional Link Vault drag-and-drop with timeline event blocks
  draggingVaultLinkId = null,
  onVaultLinkDragStart = null,
  onVaultLinkDragEnd = null,
  incomingLinkDrag = null,
  onReceiveEventLinkDrop = null,
  // Layout & panel controls
  minMainWidth = 360,
  expandOnReceive = false,
  activeTab: controlledActiveTab = null,
  onActiveTabChange = null,
  sortMode: controlledSortMode = null,
  onSortModeChange = null,
  onWidthChange,
  onResizingChange,
  onClose
}) {
  const internalPanelRef = useRef(null);
  const dropSlotRef = useRef(null);
  const cardElsRef = useRef(new Map());
  const cardRectsRef = useRef(new Map());
  const dragDepthRef = useRef(0);

  const [internalSortMode, setInternalSortMode] = useState("newest");
  const [internalActiveTab, setInternalActiveTab] = useState("activities");
  const archiveSortMode = controlledSortMode ?? internalSortMode;
  const setArchiveSortMode = (next) => {
    const resolved = typeof next === "function" ? next(archiveSortMode) : next;
    if (onSortModeChange) onSortModeChange(resolved);
    else setInternalSortMode(resolved);
  };
  const activeTab = controlledActiveTab ?? internalActiveTab;
  const setActiveTab = (next) => {
    const resolved = typeof next === "function" ? next(activeTab) : next;
    if (onActiveTabChange) onActiveTabChange(resolved);
    else setInternalActiveTab(resolved);
  };
  const [linkComposerOpen, setLinkComposerOpen] = useState(false);
  const [archiveWidth, setArchiveWidth] = useState(() => readInitialArchiveWidth(widthStorageKey));
  const [isResizing, setIsResizing] = useState(false);
  const [isClosingByDrag, setIsClosingByDrag] = useState(false);
  const [dropInsertIndex, setDropInsertIndex] = useState(-1);
  const [reorderTargetIndex, setReorderTargetIndex] = useState(-1);
  const [internalDragCursor, setInternalDragCursor] = useState(null);
  const [isPointerInDropSlot, setIsPointerInDropSlot] = useState(false);

  const setPanelNode = (node) => {
    internalPanelRef.current = node;
    if (typeof externalPanelRef === "function") {
      externalPanelRef(node);
    } else if (externalPanelRef) {
      externalPanelRef.current = node;
    }
  };

  useEffect(() => {
    if (externalDragCursor !== null) return undefined;
    if (!draggingArchiveId) {
      setInternalDragCursor(null);
      return undefined;
    }
    const handleWindowDragOver = (event) => {
      if (event.clientX === 0 && event.clientY === 0) return;
      setInternalDragCursor((current) => (
        current && current.x === event.clientX && current.y === event.clientY
          ? current
          : { ...(current || {}), x: event.clientX, y: event.clientY }
      ));
    };
    window.addEventListener("dragover", handleWindowDragOver);
    return () => window.removeEventListener("dragover", handleWindowDragOver);
  }, [draggingArchiveId, externalDragCursor]);

  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories]
  );

  const rawItems = itemsOverride || archive?.items || [];

  const sortedItems = useMemo(() => {
    if (archiveSortMode === "manual") return rawItems;
    const list = [...rawItems];
    if (archiveSortMode === "newest") {
      return list.sort((a, b) => String(b.archivedAt || "").localeCompare(String(a.archivedAt || "")));
    }
    if (archiveSortMode === "date") {
      return list.sort((a, b) => {
        const aTime = a.start ? new Date(a.start).getTime() : Number.POSITIVE_INFINITY;
        const bTime = b.start ? new Date(b.start).getTime() : Number.POSITIVE_INFINITY;
        return aTime - bTime || String(a.title || "").localeCompare(String(b.title || ""), "th");
      });
    }
    if (archiveSortMode === "title") {
      return list.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "th"));
    }
    if (archiveSortMode === "category") {
      const catName = (item) => categoryById.get(item.categoryId)?.name || "\uffff";
      return list.sort((a, b) => catName(a).localeCompare(catName(b), "th") || String(a.title || "").localeCompare(String(b.title || ""), "th"));
    }
    return list;
  }, [rawItems, archiveSortMode, categoryById]);

  const clampWidth = (candidateWidth) => {
    const bodyWidth = bodyRef?.current?.getBoundingClientRect?.().width || 0;
    const dynamicMax = bodyWidth > 0
      ? Math.max(MIN_ARCHIVE_WIDTH, Math.min(MAX_ARCHIVE_WIDTH, Math.floor(bodyWidth - minMainWidth)))
      : MAX_ARCHIVE_WIDTH;
    return Math.round(Math.max(MIN_ARCHIVE_WIDTH, Math.min(dynamicMax, candidateWidth)));
  };

  useEffect(() => {
    if (!widthStorageKey) return;
    try {
      window.localStorage.setItem(widthStorageKey, String(archiveWidth));
    } catch {
      // Ignore storage errors.
    }
  }, [archiveWidth, widthStorageKey]);

  useEffect(() => {
    const isReceivingExternal = Boolean(
      externalIncomingDrag || dropInsertIndex >= 0
    );
    const effective = expandOnReceive && isReceivingExternal
      ? clampWidth(MAX_ARCHIVE_WIDTH)
      : archiveWidth;
    onWidthChange?.(effective);
  }, [archiveWidth, dropInsertIndex, externalIncomingDrag, expandOnReceive]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    onResizingChange?.(isResizing);
    return () => {
      onResizingChange?.(false);
    };
  }, [isResizing, onResizingChange]);

  const computeInsertIndex = (clientX, clientY) => {
    const listEl = internalPanelRef.current?.querySelector?.(".activity-day-view-archive-list");
    if (!listEl) return 0;
    const rect = listEl.getBoundingClientRect();
    const pad = 10;
    const gap = 8;
    const innerWidth = Math.max(ARCHIVE_CARD_WIDTH, rect.width - pad * 2);
    const cols = Math.max(1, Math.floor((innerWidth + gap) / (ARCHIVE_CARD_WIDTH + gap)));
    const relX = Math.max(0, clientX - rect.left - pad);
    const relY = Math.max(0, clientY - rect.top - pad + listEl.scrollTop);
    const col = Math.max(0, Math.min(cols - 1, Math.floor((relX + gap / 2) / (ARCHIVE_CARD_WIDTH + gap))));
    const row = Math.max(0, Math.floor((relY + gap / 2) / (ARCHIVE_CARD_HEIGHT + gap)));
    return Math.max(0, Math.min(sortedItems.length, row * cols + col));
  };

  useEffect(() => {
    if (!summaryDrag && !plannerArchiveHover) {
      dragDepthRef.current = 0;
      setDropInsertIndex(-1);
      return;
    }
    if (plannerArchiveHover) {
      setDropInsertIndex(computeInsertIndex(plannerArchiveHover.clientX, plannerArchiveHover.clientY));
    }
  }, [summaryDrag, plannerArchiveHover]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!draggingArchiveId) {
      dragDepthRef.current = 0;
      setReorderTargetIndex(-1);
    }
  }, [draggingArchiveId]);

  const draggedArchiveItem = draggingArchiveId
    ? sortedItems.find((entry) => entry.archiveId === draggingArchiveId) || null
    : null;
  const isReorderingInternal = Boolean(draggedArchiveItem && reorderTargetIndex >= 0);

  const incomingSlot = isReorderingInternal
    ? {
      title: draggedArchiveItem.title || "กิจกรรมใหม่",
      color: categoryById.get(draggedArchiveItem.categoryId)?.color || draggedArchiveItem.color || ghostAccentFallback,
      start: draggedArchiveItem.start ? new Date(draggedArchiveItem.start) : null,
      end: draggedArchiveItem.end ? new Date(draggedArchiveItem.end) : null,
      isReorder: true
    }
    : externalIncomingDrag
      ? {
        title: externalIncomingDrag.title,
        color: externalIncomingDrag.color || ghostAccentFallback,
        start: externalIncomingDrag.start || null,
        end: externalIncomingDrag.end || null,
        isReorder: false
      }
      : (plannerArchiveHover?.activity || summaryDrag?.activity)
        ? {
          title: (plannerArchiveHover?.activity || summaryDrag?.activity).title,
          color: (plannerArchiveHover?.activity || summaryDrag?.activity).color?.border || ghostAccentFallback,
          start: (plannerArchiveHover?.activity || summaryDrag?.activity).start || null,
          end: (plannerArchiveHover?.activity || summaryDrag?.activity).end || null,
          isAllDay: Boolean((plannerArchiveHover?.activity || summaryDrag?.activity).isAllDay),
          isReorder: false
        }
        : null;

  const activeSlotIndex = isReorderingInternal
    ? reorderTargetIndex
    : externalIncomingDrag
      ? Math.max(0, Math.min(sortedItems.length, externalIncomingDrag.insertIndex ?? 0))
      : dropInsertIndex;

  const isReceiving = Boolean(incomingSlot && activeSlotIndex >= 0);

  useEffect(() => {
    if (isReceiving || externalIncomingDrag || summaryDrag || plannerArchiveHover) {
      setActiveTab("activities");
    }
  }, [isReceiving, externalIncomingDrag, summaryDrag, plannerArchiveHover]);

  useEffect(() => {
    if (incomingLinkDrag && linkVault) {
      setActiveTab("links");
    }
  }, [incomingLinkDrag, linkVault]); // eslint-disable-line react-hooks/exhaustive-deps

  const effectiveTab = linkVault && activeTab === "links" ? "links" : "activities";
  const linkCount = linkVault?.items?.length || 0;

  const listForRender = isReorderingInternal
    ? sortedItems.filter((item) => item.archiveId !== draggingArchiveId)
    : sortedItems;

  const orderSignature = sortedItems.map((item) => item.archiveId).join("|");
  useLayoutEffect(() => {
    const els = cardElsRef.current;
    const prevRects = cardRectsRef.current;
    const nextRects = new Map();
    const toAnimate = [];

    for (const [archiveId, el] of els.entries()) {
      if (!el || !el.isConnected) continue;
      const prevTransition = el.style.transition;
      const prevTransform = el.style.transform;
      el.style.transition = "none";
      el.style.transform = "";
      const rect = el.getBoundingClientRect();
      nextRects.set(archiveId, { left: rect.left, top: rect.top });
      const prev = prevRects.get(archiveId);
      if (prev) {
        const dx = prev.left - rect.left;
        const dy = prev.top - rect.top;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
          el.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
          toAnimate.push(el);
        } else {
          el.style.transition = prevTransition;
          el.style.transform = prevTransform;
        }
      }
    }

    cardRectsRef.current = nextRects;
    if (toAnimate.length === 0) return;

    void toAnimate[0].offsetWidth;
    for (const el of toAnimate) {
      el.style.transition = "transform 340ms cubic-bezier(0.22, 1, 0.36, 1)";
      el.style.transform = "translate3d(0, 0, 0)";
    }
  }, [activeSlotIndex, reorderTargetIndex, orderSignature]);

  const handleResizeStart = (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = archiveWidth;
    let shouldCloseOnRelease = false;
    setIsResizing(true);
    setIsClosingByDrag(false);

    const handleMove = (moveEvent) => {
      const rawWidth = startWidth + (startX - moveEvent.clientX);
      shouldCloseOnRelease = Boolean(onClose) && rawWidth < ARCHIVE_COLLAPSE_THRESHOLD;
      setIsClosingByDrag(shouldCloseOnRelease);
      if (!shouldCloseOnRelease) {
        setArchiveWidth(clampWidth(rawWidth));
      }
    };
    const handleEnd = () => {
      setIsResizing(false);
      setIsClosingByDrag(false);
      onResizingChange?.(false);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
      if (shouldCloseOnRelease) {
        onClose?.();
      }
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
  };

  const handleResizeKeyDown = (event) => {
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      setArchiveWidth((current) => clampWidth(current + 24));
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      setArchiveWidth((current) => clampWidth(current - 24));
    } else if (event.key === "Home") {
      event.preventDefault();
      setArchiveWidth(clampWidth(DEFAULT_ARCHIVE_WIDTH));
    }
  };

  const isIncomingEventLink = (event) => Boolean(
    incomingLinkDrag ||
    event?.dataTransfer?.types?.includes?.("application/x-times-event-link")
  );

  const handlePanelDragEnter = (event) => {
    if (isIncomingEventLink(event)) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      return;
    }
    if (!summaryDrag && !draggingArchiveId) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    if (draggingArchiveId) {
      onArchiveDragEnterPanel?.();
      if (archiveSortMode === "manual") {
        const nextIdx = Math.min(Math.max(0, sortedItems.length - 1), computeInsertIndex(event.clientX, event.clientY));
        setReorderTargetIndex(nextIdx);
      }
      return;
    }
    setDropInsertIndex(computeInsertIndex(event.clientX, event.clientY));
  };

  const handlePanelDragOver = (event) => {
    if (isIncomingEventLink(event)) {
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      return;
    }
    if (!summaryDrag && !draggingArchiveId) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    if (draggingArchiveId) {
      if (archiveSortMode === "manual") {
        const nextIdx = Math.min(Math.max(0, sortedItems.length - 1), computeInsertIndex(event.clientX, event.clientY));
        setReorderTargetIndex((current) => (current === nextIdx ? current : nextIdx));
      }
      return;
    }
    const nextIdx = computeInsertIndex(event.clientX, event.clientY);
    setDropInsertIndex((current) => (current === nextIdx ? current : nextIdx));
  };

  const handlePanelDragLeave = () => {
    if (!summaryDrag && !draggingArchiveId) return;
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDropInsertIndex(-1);
      setReorderTargetIndex(-1);
    }
  };

  const handlePanelDrop = (event) => {
    if (isIncomingEventLink(event)) {
      event.preventDefault();
      onReceiveEventLinkDrop?.(event);
      return;
    }
    if (draggingArchiveId) {
      event.preventDefault();
      const targetIndex = reorderTargetIndex >= 0 ? reorderTargetIndex : 0;
      dragDepthRef.current = 0;
      setReorderTargetIndex(-1);
      if (archiveSortMode === "manual") {
        archive?.onReorderItem?.(draggingArchiveId, targetIndex, sortedItems.map((it) => it.archiveId));
      }
      onCardDragEnd?.();
      return;
    }
    if (!summaryDrag) return;
    event.preventDefault();
    const insertIndex = dropInsertIndex >= 0 ? dropInsertIndex : 0;
    dragDepthRef.current = 0;
    setDropInsertIndex(-1);
    archive?.onArchiveItem?.(summaryDrag.activity, { insertIndex });
    onClearSummaryDrag?.();
  };

  const handleLocalCardDragStart = (event, item) => {
    if (event.target?.closest?.(INTERACTIVE_DRAG_IGNORE)) {
      event.preventDefault();
      return;
    }
    if (externalDragCursor === null) {
      setInternalDragCursor({ item, x: event.clientX, y: event.clientY });
    }
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-times-archive-id", item.archiveId);
      event.dataTransfer.setData("text/plain", item.title || "");
      if (typeof event.dataTransfer.setDragImage === "function" && TRANSPARENT_DRAG_IMAGE) {
        event.dataTransfer.setDragImage(TRANSPARENT_DRAG_IMAGE, 0, 0);
      }
    }
    onCardDragStart?.(event, item);
  };

  const displayNodes = [];
  listForRender.forEach((item, index) => {
    if (isReceiving && index === activeSlotIndex) displayNodes.push({ type: "drop-slot" });
    displayNodes.push({ type: "item", item });
  });
  if (isReceiving && activeSlotIndex >= listForRender.length) {
    displayNodes.push({ type: "drop-slot" });
  }

  const activeGhostCursor = externalDragCursor || (draggingArchiveId && internalDragCursor?.item ? internalDragCursor : null);
  const activePointerX = externalIncomingDrag?.clientX ?? activeGhostCursor?.x ?? null;
  const activePointerY = externalIncomingDrag?.clientY ?? activeGhostCursor?.y ?? null;

  useLayoutEffect(() => {
    if (!isReceiving || !dropSlotRef.current || !Number.isFinite(activePointerX) || !Number.isFinite(activePointerY)) {
      setIsPointerInDropSlot((prev) => (prev ? false : prev));
      return;
    }
    const slotRect = dropSlotRef.current.getBoundingClientRect();
    const containerRect = dropSlotRef.current.parentElement?.getBoundingClientRect?.() || null;
    const visibleSlotRect = containerRect ? intersectRects(slotRect, containerRect) : slotRect;
    const inside = isPointInRect(activePointerX, activePointerY, visibleSlotRect);
    setIsPointerInDropSlot((prev) => (prev === inside ? prev : inside));
  }, [isReceiving, activeSlotIndex, activePointerX, activePointerY]);

  useEffect(() => {
    onDropSlotPointerChange?.(isPointerInDropSlot);
  }, [isPointerInDropSlot, onDropSlotPointerChange]);

  const isReceivingLink = Boolean(incomingLinkDrag?.isOverVault);

  return (
    <aside
      ref={setPanelNode}
      id={panelId}
      className={`activity-day-view-archive${panelClassName ? ` ${panelClassName}` : ""}${isReceiving || isReceivingLink ? " is-timeline-drop-target" : ""}${isClosingByDrag ? " is-closing-by-drag" : ""}`}
      aria-label="คลัง"
      onDragEnter={handlePanelDragEnter}
      onDragOver={handlePanelDragOver}
      onDragLeave={handlePanelDragLeave}
      onDrop={handlePanelDrop}
    >
      {externalIncomingDrag?.showReceiveHint && (
        <div className="activity-day-view-archive-receive-hint" role="status" aria-live="polite">
          ปล่อยเพื่อเก็บ “{externalIncomingDrag.title}” เข้าคลัง
        </div>
      )}
      {isReceivingLink && incomingLinkDrag?.sheet?.title && (
        <div className="activity-day-view-archive-receive-hint" role="status" aria-live="polite">
          ปล่อยเพื่อเก็บลิ้งค์ “{incomingLinkDrag.sheet.title}” คืนคลัง
        </div>
      )}

      <div
        className={`activity-day-view-archive-resizer${isResizing ? " is-resizing" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="ลากเพื่อปรับขนาดคลัง"
        aria-valuemin={MIN_ARCHIVE_WIDTH}
        aria-valuemax={MAX_ARCHIVE_WIDTH}
        aria-valuenow={archiveWidth}
        tabIndex={0}
        title="ลากเพื่อย่อ/ขยาย หรือลากไปทางขวาสุดเพื่อปิดคลัง (ดับเบิลคลิกเพื่อรีเซ็ต)"
        onPointerDown={handleResizeStart}
        onDoubleClick={() => setArchiveWidth(clampWidth(DEFAULT_ARCHIVE_WIDTH))}
        onKeyDown={handleResizeKeyDown}
      />

      <div className="activity-day-view-archive-head">
        {linkVault ? (
          <div className="activity-vault-switch" role="tablist" aria-label="สลับคลังกิจกรรมและคลังลิ้งค์">
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === "activities"}
              className={`activity-vault-switch-tab${effectiveTab === "activities" ? " is-active" : ""}`}
              onClick={() => setActiveTab("activities")}
            >
              <span>กิจกรรม</span>
              <em>{sortedItems.length}</em>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={effectiveTab === "links"}
              className={`activity-vault-switch-tab${effectiveTab === "links" ? " is-active" : ""}`}
              onClick={() => setActiveTab("links")}
            >
              <span>ลิ้งค์</span>
              <em>{linkCount}</em>
            </button>
          </div>
        ) : (
          <div className="activity-day-view-archive-head-title">
            <h3>คลัง</h3>
            <span>{sortedItems.length}</span>
          </div>
        )}
        <div className="activity-day-view-archive-head-actions">
          <button
            type="button"
            className="activity-day-view-archive-add"
            onClick={effectiveTab === "links"
              ? () => setLinkComposerOpen((open) => !open)
              : archive?.onAddDraft}
            aria-expanded={effectiveTab === "links" ? linkComposerOpen : undefined}
          >
            + เพิ่ม
          </button>
          <button
            type="button"
            className="activity-day-view-archive-close"
            onClick={onClose}
            aria-label="ปิดคลัง"
            title="ปิดคลัง"
          >
            ×
          </button>
        </div>
      </div>

      {effectiveTab === "links" ? (
        <LinkVaultSection
          linkVault={linkVault}
          composerOpen={linkComposerOpen}
          onToggleComposer={setLinkComposerOpen}
          draggingLinkId={draggingVaultLinkId}
          onLinkDragStart={onVaultLinkDragStart}
          onLinkDragEnd={onVaultLinkDragEnd}
          incomingLinkDrop={incomingLinkDrag ? {
            url: incomingLinkDrag.sheet?.url,
            title: incomingLinkDrag.sheet?.title,
            isOverVault: Boolean(incomingLinkDrag.isOverVault)
          } : null}
        />
      ) : (
        <>
          <div className="activity-day-view-archive-toolbar" role="group" aria-label="จัดระเบียบคลังกิจกรรม">
            {SORT_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                className={`activity-day-view-archive-sort-btn${archiveSortMode === option.key ? " is-active" : ""}`}
                aria-pressed={archiveSortMode === option.key}
                onClick={() => setArchiveSortMode(option.key)}
              >
                {option.label}
              </button>
            ))}
          </div>

          {sortedItems.length === 0 && !isReceiving ? (
            <div className="activity-day-view-empty">
              <p>ยังไม่มีกิจกรรมที่เก็บไว้</p>
              <button type="button" onClick={archive?.onAddDraft}>
                + เพิ่มกิจกรรมลงคลัง
              </button>
            </div>
          ) : (
            <ol className="activity-day-view-archive-list">
          {displayNodes.map((node) => {
            if (node.type === "drop-slot") {
              const hasTime = incomingSlot?.start && incomingSlot?.end && !incomingSlot?.isAllDay &&
                !Number.isNaN(new Date(incomingSlot.start).getTime()) &&
                !Number.isNaN(new Date(incomingSlot.end).getTime());
              return (
                <li
                  ref={dropSlotRef}
                  key="__archive-drop-slot__"
                  className="activity-day-view-archive-drop-slot"
                  style={{ "--slot-color": incomingSlot.color }}
                  aria-live="polite"
                >
                  <span className="activity-day-view-archive-drop-slot-badge">
                    {incomingSlot.isReorder ? "ย้ายมาตำแหน่งนี้" : "พร้อมเก็บเข้าคลัง"}
                  </span>
                  <strong className="activity-day-view-archive-drop-slot-title">
                    {incomingSlot.title}
                  </strong>
                  {hasTime && (
                    <span className="activity-day-view-archive-drop-slot-time">
                      {formatTime(incomingSlot.start, language)} – {formatTime(incomingSlot.end, language)}
                    </span>
                  )}
                  <span className="activity-day-view-archive-drop-slot-hint">
                    {incomingSlot.isReorder ? "ปล่อยเพื่อจัดลำดับ" : "ปล่อยเพื่อเก็บ · ลากออกเพื่อยกเลิก"}
                  </span>
                </li>
              );
            }

            const { item } = node;
            const categoryColor = categoryById.get(item.categoryId)?.color || "transparent";
            const isAddingTag = Object.hasOwn(archive?.tagDrafts || {}, item.archiveId);
            const cardTitleTooltip = [
              item.title?.trim() || "กิจกรรมใหม่",
              (item.tags || []).length > 0 ? (item.tags || []).map((tag) => `#${tag}`).join(" ") : ""
            ].filter(Boolean).join("\n");

            return (
              <li
                key={item.archiveId}
                ref={(el) => {
                  if (el) cardElsRef.current.set(item.archiveId, el);
                  else cardElsRef.current.delete(item.archiveId);
                }}
                className={`activity-day-view-archive-card${draggingArchiveId === item.archiveId ? " is-dragging" : ""}`}
                draggable
                onDragStart={(event) => handleLocalCardDragStart(event, item)}
                onDragEnd={() => onCardDragEnd?.()}
                title={cardTitleTooltip}
              >
                <div className="activity-day-view-archive-card-top">
                  <input
                    className="activity-day-view-archive-title"
                    autoFocus={archive?.titleToFocus === item.archiveId}
                    value={item.title}
                    onFocus={() => {
                      if (archive?.titleToFocus === item.archiveId) archive.setTitleToFocus(null);
                    }}
                    onChange={(event) => archive?.onUpdateItem(item.archiveId, "title", event.target.value)}
                    aria-label="ชื่อกิจกรรม"
                  />
                  <div className="activity-day-view-archive-card-actions">
                    <button
                      type="button"
                      className="is-delete"
                      onClick={() => archive?.onDeleteItem(item.archiveId)}
                      aria-label={`ลบ ${item.title} ออกจากคลัง`}
                      title="ลบจากคลัง"
                    >
                      ×
                    </button>
                  </div>
                </div>

                <div className="activity-day-view-archive-meta-row">
                  {(item.tags || []).map((tag) => (
                    <small className="activity-day-view-archive-tag" key={tag}>
                      #{tag}
                      <button
                        type="button"
                        onClick={() => archive?.onUpdateItem(
                          item.archiveId,
                          "tags",
                          (item.tags || []).filter((savedTag) => savedTag !== tag)
                        )}
                        aria-label={`ลบ tag ${tag}`}
                      >
                        ✕
                      </button>
                    </small>
                  ))}
                  {isAddingTag ? (
                    <input
                      className="activity-day-view-archive-tag-input"
                      autoFocus
                      value={archive.tagDrafts[item.archiveId]}
                      placeholder="tag"
                      onChange={(event) => archive.setTagDrafts((current) => ({ ...current, [item.archiveId]: event.target.value }))}
                      onBlur={() => archive.setTagDrafts((current) => {
                        const next = { ...current };
                        delete next[item.archiveId];
                        return next;
                      })}
                      onKeyDown={(event) => {
                        if (event.key !== "Enter") return;
                        event.preventDefault();
                        const tag = archive.tagDrafts[item.archiveId]?.trim();
                        if (tag) archive.onUpdateItem(item.archiveId, "tags", [...(item.tags || []), tag]);
                        archive.setTagDrafts((current) => {
                          const next = { ...current };
                          delete next[item.archiveId];
                          return next;
                        });
                      }}
                    />
                  ) : (
                    <button
                      type="button"
                      className="activity-day-view-archive-tag-add"
                      onClick={() => archive?.setTagDrafts((current) => ({ ...current, [item.archiveId]: "" }))}
                      aria-label="ใส่ tag"
                      title="เพิ่ม tag"
                    >
                      + Tag
                    </button>
                  )}
                  {item.start && (
                    <span className="activity-day-view-archive-date">
                      {new Date(item.start).toLocaleDateString(language === "th" ? "th-TH" : "en-GB", { day: "numeric", month: "short" })}
                    </span>
                  )}
                </div>

                <ArchiveCardFields
                  item={item}
                  categories={categories}
                  categoryColor={categoryColor}
                  language={language}
                  onUpdateSchedule={archive?.onUpdateSchedule}
                  onUpdateItem={archive?.onUpdateItem}
                  onUpdateCategory={archive?.onUpdateCategory}
                />
              </li>
            );
          })}
            </ol>
          )}
        </>
      )}

      {activeGhostCursor && (() => {
        const isGhostHidden = Boolean(hideGhost || isPointerInDropSlot);
        const { item, x, y } = activeGhostCursor;
        const category = categoryById.get(item.categoryId);
        const accentColor = category?.color || item.color || ghostAccentFallback;
        const startDate = item.start ? new Date(item.start) : null;
        const endDate = item.end ? new Date(item.end) : null;
        const hasValidTime = startDate && endDate && !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime());

        let leftPx;
        let topPx;
        if (ghostPlacement === "below-pointer") {
          const margin = 12;
          const viewportW = typeof window !== "undefined" ? window.innerWidth : 1280;
          const viewportH = typeof window !== "undefined" ? window.innerHeight : 800;
          leftPx = Math.max(margin, Math.min(viewportW - ARCHIVE_CARD_WIDTH - margin, x - ARCHIVE_CARD_WIDTH / 2));
          const belowTop = y + 22;
          topPx = belowTop + ARCHIVE_CARD_HEIGHT <= viewportH - margin
            ? belowTop
            : Math.max(margin, y - ARCHIVE_CARD_HEIGHT - 18);
        } else {
          leftPx = x - ARCHIVE_CARD_WIDTH / 2;
          topPx = y - ARCHIVE_CARD_HEIGHT / 2;
        }

        return (
          <div
            className={`activity-day-view-archive-drag-ghost${isGhostHidden ? " is-hidden-in-preview" : ""}`}
            style={{
              left: `${Math.round(leftPx)}px`,
              top: `${Math.round(topPx)}px`,
              "--archive-accent": accentColor
            }}
            aria-hidden="true"
          >
            <div className="activity-day-view-archive-drag-ghost-top">
              <strong className="activity-day-view-archive-drag-ghost-title">{item.title || "กิจกรรมใหม่"}</strong>
            </div>
            {(item.tags || []).length > 0 && (
              <div className="activity-day-view-archive-drag-ghost-tags">
                {(item.tags || []).slice(0, 3).map((tag) => (
                  <small className="activity-day-view-archive-tag" key={tag}>#{tag}</small>
                ))}
              </div>
            )}
            <div className="activity-day-view-archive-drag-ghost-fields">
              <div className="activity-day-view-archive-drag-ghost-row">
                <span>เวลา</span>
                <em>{hasValidTime ? `${formatTime(startDate, language)} – ${formatTime(endDate, language)}` : "-- --"}</em>
              </div>
              <div className="activity-day-view-archive-drag-ghost-row">
                <span className="activity-day-view-archive-category-dot" style={{ backgroundColor: category?.color || "transparent" }} />
                <em>{category?.name || "ไม่กำหนดหมวดหมู่"}</em>
              </div>
            </div>
          </div>
        );
      })()}
    </aside>
  );
}
