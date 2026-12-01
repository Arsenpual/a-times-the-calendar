import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";

const ARCHIVE_WIDTH_STORAGE_KEY = "times-week-view-archive-width";
const DEFAULT_ARCHIVE_WIDTH = 292;
const MIN_ARCHIVE_WIDTH = 240;
const MAX_ARCHIVE_WIDTH = 720;

function readInitialArchiveWidth() {
  if (typeof window === "undefined") return DEFAULT_ARCHIVE_WIDTH;
  try {
    const raw = Number(window.localStorage.getItem(ARCHIVE_WIDTH_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= MIN_ARCHIVE_WIDTH && raw <= MAX_ARCHIVE_WIDTH) {
      return Math.round(raw);
    }
  } catch {
    // Ignore storage errors in restricted contexts.
  }
  return DEFAULT_ARCHIVE_WIDTH;
}

function toDateTimeLocalValue(value) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const INTERACTIVE_DRAG_IGNORE = 'button, select, textarea, input[type="datetime-local"], .activity-day-view-archive-tag-input';

export default function WeekArchivePanel({
  archive,
  categories = [],
  language = "th",
  bodyRef,
  summaryDrag = null,
  plannerArchiveHover = null,
  onClearSummaryDrag,
  draggingArchiveId = null,
  onStartArchiveDrag,
  onEndArchiveDrag,
  onArchiveDragEnterPanel,
  onWidthChange,
  onResizingChange,
  onClose
}) {
  const panelRef = useRef(null);
  const cardElsRef = useRef(new Map());
  const cardRectsRef = useRef(new Map());
  const dragDepthRef = useRef(0);
  const [archiveSortMode, setArchiveSortMode] = useState("manual");
  const [archiveWidth, setArchiveWidth] = useState(readInitialArchiveWidth);
  const [isResizing, setIsResizing] = useState(false);
  const [dropInsertIndex, setDropInsertIndex] = useState(-1);
  const [reorderTargetIndex, setReorderTargetIndex] = useState(-1);
  const [dragCursor, setDragCursor] = useState(null);

  useEffect(() => {
    if (!draggingArchiveId) {
      setDragCursor(null);
      return undefined;
    }
    const handleWindowDragOver = (event) => {
      if (event.clientX === 0 && event.clientY === 0) return;
      setDragCursor((current) => (
        current && current.x === event.clientX && current.y === event.clientY
          ? current
          : { ...(current || {}), x: event.clientX, y: event.clientY }
      ));
    };
    window.addEventListener("dragover", handleWindowDragOver);
    return () => window.removeEventListener("dragover", handleWindowDragOver);
  }, [draggingArchiveId]);

  const categoryById = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories]
  );

  const sortedItems = useMemo(() => {
    const items = archive?.items || [];
    if (archiveSortMode === "manual") return items;
    const list = [...items];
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
  }, [archive?.items, archiveSortMode, categoryById]);

  const clampWidth = (candidateWidth) => {
    const bodyWidth = bodyRef?.current?.getBoundingClientRect?.().width || 0;
    const minWeekWidth = 360;
    const dynamicMax = bodyWidth > 0
      ? Math.max(MIN_ARCHIVE_WIDTH, Math.min(MAX_ARCHIVE_WIDTH, Math.floor(bodyWidth - minWeekWidth)))
      : MAX_ARCHIVE_WIDTH;
    return Math.round(Math.max(MIN_ARCHIVE_WIDTH, Math.min(dynamicMax, candidateWidth)));
  };

  useEffect(() => {
    try {
      window.localStorage.setItem(ARCHIVE_WIDTH_STORAGE_KEY, String(archiveWidth));
    } catch {
      // Ignore storage errors.
    }
  }, [archiveWidth]);

  useEffect(() => {
    const effective = dropInsertIndex >= 0 ? clampWidth(MAX_ARCHIVE_WIDTH) : archiveWidth;
    onWidthChange?.(effective);
  }, [archiveWidth, dropInsertIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    onResizingChange?.(isResizing);
  }, [isResizing, onResizingChange]);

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
    if (!draggingArchiveId) setReorderTargetIndex(-1);
  }, [draggingArchiveId]);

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
  }, [dropInsertIndex, reorderTargetIndex, orderSignature]);

  const computeInsertIndex = (clientX, clientY) => {
    const listEl = panelRef.current?.querySelector?.(".activity-day-view-archive-list");
    if (!listEl) return 0;
    const rect = listEl.getBoundingClientRect();
    const pad = 10;
    const gap = 8;
    const cardW = 216;
    const cardH = 164;
    const innerWidth = Math.max(cardW, rect.width - pad * 2);
    const cols = Math.max(1, Math.floor((innerWidth + gap) / (cardW + gap)));
    const relX = Math.max(0, clientX - rect.left - pad);
    const relY = Math.max(0, clientY - rect.top - pad + listEl.scrollTop);
    const col = Math.max(0, Math.min(cols - 1, Math.floor((relX + gap / 2) / (cardW + gap))));
    const row = Math.max(0, Math.floor((relY + gap / 2) / (cardH + gap)));
    return Math.max(0, Math.min(sortedItems.length, row * cols + col));
  };

  const handleResizeStart = (event) => {
    if (event.button !== 0 && event.pointerType === "mouse") return;
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = archiveWidth;
    setIsResizing(true);

    const handleMove = (moveEvent) => {
      setArchiveWidth(clampWidth(startWidth + (startX - moveEvent.clientX)));
    };
    const handleEnd = () => {
      setIsResizing(false);
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleEnd);
      window.removeEventListener("pointercancel", handleEnd);
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleEnd);
    window.addEventListener("pointercancel", handleEnd);
  };

  const handlePanelDragEnter = (event) => {
    if (!summaryDrag && !draggingArchiveId) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    if (draggingArchiveId) {
      onArchiveDragEnterPanel?.();
      const nextIdx = Math.min(Math.max(0, sortedItems.length - 1), computeInsertIndex(event.clientX, event.clientY));
      setReorderTargetIndex(nextIdx);
      return;
    }
    setDropInsertIndex(computeInsertIndex(event.clientX, event.clientY));
  };

  const handlePanelDragOver = (event) => {
    if (!summaryDrag && !draggingArchiveId) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
    if (draggingArchiveId) {
      const nextIdx = Math.min(Math.max(0, sortedItems.length - 1), computeInsertIndex(event.clientX, event.clientY));
      setReorderTargetIndex((current) => (current === nextIdx ? current : nextIdx));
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
    if (draggingArchiveId) {
      event.preventDefault();
      const targetIndex = reorderTargetIndex >= 0 ? reorderTargetIndex : 0;
      dragDepthRef.current = 0;
      setReorderTargetIndex(-1);
      setArchiveSortMode("manual");
      archive?.onReorderItem?.(draggingArchiveId, targetIndex);
      onEndArchiveDrag?.();
      return;
    }
    if (!summaryDrag) return;
    event.preventDefault();
    const insertIndex = dropInsertIndex >= 0 ? dropInsertIndex : 0;
    dragDepthRef.current = 0;
    setDropInsertIndex(-1);
    setArchiveSortMode("manual");
    archive?.onArchiveItem?.(summaryDrag.activity, { insertIndex });
    onClearSummaryDrag?.();
  };

  const handleCardDragStart = (event, item) => {
    if (event.target?.closest?.(INTERACTIVE_DRAG_IGNORE)) {
      event.preventDefault();
      return;
    }
    setDragCursor({ item, x: event.clientX, y: event.clientY });
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("application/x-times-archive-id", item.archiveId);
      event.dataTransfer.setData("text/plain", item.title || "");
      if (typeof event.dataTransfer.setDragImage === "function" && typeof document !== "undefined") {
        const blank = document.createElement("canvas");
        blank.width = 1;
        blank.height = 1;
        event.dataTransfer.setDragImage(blank, 0, 0);
      }
    }
    onStartArchiveDrag?.(item);
  };

  const draggedArchiveItem = draggingArchiveId
    ? sortedItems.find((entry) => entry.archiveId === draggingArchiveId) || null
    : null;
  const isReorderingInternal = Boolean(draggedArchiveItem && reorderTargetIndex >= 0);
  const incomingDragActivity = isReorderingInternal
    ? {
      title: draggedArchiveItem.title,
      color: { border: categoryById.get(draggedArchiveItem.categoryId)?.color || draggedArchiveItem.color || "#ea580c" },
      start: draggedArchiveItem.start ? new Date(draggedArchiveItem.start) : null,
      end: draggedArchiveItem.end ? new Date(draggedArchiveItem.end) : null,
      isAllDay: false,
      isReorder: true
    }
    : (plannerArchiveHover?.activity || summaryDrag?.activity || null);
  const activeSlotIndex = isReorderingInternal ? reorderTargetIndex : dropInsertIndex;
  const isReceivingFromWeek = Boolean(incomingDragActivity && activeSlotIndex >= 0);
  const listForRender = isReorderingInternal
    ? sortedItems.filter((item) => item.archiveId !== draggingArchiveId)
    : sortedItems;
  const displayNodes = [];
  listForRender.forEach((item, index) => {
    if (isReceivingFromWeek && index === activeSlotIndex) displayNodes.push({ type: "drop-slot" });
    displayNodes.push({ type: "item", item });
  });
  if (isReceivingFromWeek && activeSlotIndex >= listForRender.length) {
    displayNodes.push({ type: "drop-slot" });
  }

  return (
    <aside
      ref={panelRef}
      id="week-spine-archive-panel"
      className={`activity-day-view-archive week-spine-archive-panel${isReceivingFromWeek ? " is-timeline-drop-target" : ""}`}
      aria-label="คลังกิจกรรม"
      onDragEnter={handlePanelDragEnter}
      onDragOver={handlePanelDragOver}
      onDragLeave={handlePanelDragLeave}
      onDrop={handlePanelDrop}
    >
      <div
        className={`activity-day-view-archive-resizer${isResizing ? " is-resizing" : ""}`}
        role="separator"
        aria-orientation="vertical"
        aria-label="ลากเพื่อปรับขนาดคลังกิจกรรม"
        aria-valuemin={MIN_ARCHIVE_WIDTH}
        aria-valuemax={MAX_ARCHIVE_WIDTH}
        aria-valuenow={archiveWidth}
        tabIndex={0}
        title="ลากเพื่อย่อ/ขยายความกว้าง (ดับเบิลคลิกเพื่อรีเซ็ต)"
        onPointerDown={handleResizeStart}
        onDoubleClick={() => setArchiveWidth(clampWidth(DEFAULT_ARCHIVE_WIDTH))}
      />

      <div className="activity-day-view-archive-head">
        <div className="activity-day-view-archive-head-title">
          <h3>คลังกิจกรรม</h3>
          <span>{sortedItems.length}</span>
        </div>
        <div className="activity-day-view-archive-head-actions">
          <button
            type="button"
            className="activity-day-view-archive-add"
            onClick={archive.onAddDraft}
          >
            + เพิ่ม
          </button>
          <button
            type="button"
            className="activity-day-view-archive-close"
            onClick={onClose}
            aria-label="ปิดคลังกิจกรรม"
            title="ปิดคลังกิจกรรม"
          >
            ×
          </button>
        </div>
      </div>

      <div className="activity-day-view-archive-toolbar" role="group" aria-label="จัดระเบียบคลังกิจกรรม">
        {[
          { key: "manual", label: "จัดเอง" },
          { key: "newest", label: "ล่าสุด" },
          { key: "date", label: "วันเวลา" },
          { key: "title", label: "ก-ฮ" },
          { key: "category", label: "หมวดหมู่" }
        ].map((option) => (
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

      {sortedItems.length === 0 && !isReceivingFromWeek ? (
        <div className="activity-day-view-empty">
          <p>ยังไม่มีกิจกรรมที่เก็บไว้</p>
          <button type="button" onClick={archive.onAddDraft}>
            + เพิ่มกิจกรรมลงคลัง
          </button>
        </div>
      ) : (
        <ol className="activity-day-view-archive-list">
          {displayNodes.map((node) => {
            if (node.type === "drop-slot") {
              const incoming = incomingDragActivity;
              return (
                <li
                  key="__week-archive-drop-slot__"
                  className="activity-day-view-archive-drop-slot"
                  style={{ "--slot-color": incoming.color?.border || "#ea580c" }}
                  aria-live="polite"
                >
                  <span className="activity-day-view-archive-drop-slot-badge">พร้อมเก็บเข้าคลัง</span>
                  <strong className="activity-day-view-archive-drop-slot-title">{incoming.title}</strong>
                  {!incoming.isAllDay && incoming.start && incoming.end && (
                    <span className="activity-day-view-archive-drop-slot-time">
                      {formatTime(incoming.start, language)} – {formatTime(incoming.end, language)}
                    </span>
                  )}
                  <span className="activity-day-view-archive-drop-slot-hint">ปล่อยเพื่อเก็บ · ลากออกเพื่อยกเลิก</span>
                </li>
              );
            }
            const { item } = node;
            const categoryColor = categoryById.get(item.categoryId)?.color || "transparent";
            const isAddingTag = Object.hasOwn(archive.tagDrafts, item.archiveId);
            return (
              <li
                key={item.archiveId}
                ref={(el) => {
                  if (el) cardElsRef.current.set(item.archiveId, el);
                  else cardElsRef.current.delete(item.archiveId);
                }}
                className={`activity-day-view-archive-card${draggingArchiveId === item.archiveId ? " is-dragging" : ""}`}
                draggable
                onDragStart={(event) => handleCardDragStart(event, item)}
                onDragEnd={() => onEndArchiveDrag?.()}
                title="ลากไปวางบนวันใดก็ได้ในมุมมอง 7 วัน"
              >
                <div className="activity-day-view-archive-card-top">
                  <input
                    className="activity-day-view-archive-title"
                    autoFocus={archive.titleToFocus === item.archiveId}
                    value={item.title}
                    onFocus={() => {
                      if (archive.titleToFocus === item.archiveId) archive.setTitleToFocus(null);
                    }}
                    onChange={(event) => archive.onUpdateItem(item.archiveId, "title", event.target.value)}
                    aria-label="ชื่อกิจกรรม"
                  />
                  <div className="activity-day-view-archive-card-actions">
                    <button
                      type="button"
                      className="is-edit"
                      onClick={() => archive.onEditItem(item)}
                      aria-label={`แก้ไข ${item.title}`}
                      title="แก้ไขกิจกรรม"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="is-restore"
                      onClick={() => archive.onRestoreItem(item)}
                      aria-label={`ส่ง ${item.title} กลับไป Timeline`}
                      title="ส่งไป Timeline"
                    >
                      ↗
                    </button>
                    <button
                      type="button"
                      className="is-delete"
                      onClick={() => archive.onDeleteItem(item.archiveId)}
                      aria-label={`ลบ ${item.title} ออกจากคลัง`}
                      title="ลบจากคลัง"
                    >
                      🗑
                    </button>
                  </div>
                </div>

                <div className="activity-day-view-archive-meta-row">
                  {(item.tags || []).map((tag) => (
                    <small className="activity-day-view-archive-tag" key={tag}>
                      #{tag}
                      <button
                        type="button"
                        onClick={() => archive.onUpdateItem(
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
                      onClick={() => archive.setTagDrafts((current) => ({ ...current, [item.archiveId]: "" }))}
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

                <div className="activity-day-view-archive-fields">
                  <label className="activity-day-view-archive-field">
                    <span>เริ่ม</span>
                    <span className="activity-day-view-archive-time-wrap">
                      <input
                        type="datetime-local"
                        value={toDateTimeLocalValue(item.start)}
                        onChange={(event) => archive.onUpdateItem(item.archiveId, "start", event.target.value)}
                      />
                      {!item.start && <em>-- --</em>}
                    </span>
                    <button type="button" onClick={() => archive.onUpdateItem(item.archiveId, "start", "")} aria-label="ล้างเวลาเริ่ม">✕</button>
                  </label>
                  <label className="activity-day-view-archive-field">
                    <span>จบ</span>
                    <span className="activity-day-view-archive-time-wrap">
                      <input
                        type="datetime-local"
                        value={toDateTimeLocalValue(item.end)}
                        onChange={(event) => archive.onUpdateItem(item.archiveId, "end", event.target.value)}
                      />
                      {!item.end && <em>-- --</em>}
                    </span>
                    <button type="button" onClick={() => archive.onUpdateItem(item.archiveId, "end", "")} aria-label="ล้างเวลาจบ">✕</button>
                  </label>
                  <label className="activity-day-view-archive-category">
                    <span
                      className="activity-day-view-archive-category-dot"
                      style={{ backgroundColor: categoryColor }}
                    />
                    <select
                      value={item.categoryId || ""}
                      onChange={(event) => archive.onUpdateCategory(item, event.target.value || null)}
                    >
                      <option value="">ไม่กำหนดหมวดหมู่</option>
                      {categories.map((category) => (
                        <option key={category.id} value={category.id}>{category.name}</option>
                      ))}
                    </select>
                    {item.categoryId && (
                      <button
                        type="button"
                        onClick={() => archive.onUpdateCategory(item, null)}
                        aria-label="ลบหมวดหมู่"
                      >
                        ✕
                      </button>
                    )}
                  </label>
                </div>
              </li>
            );
          })}
        </ol>
      )}
      {draggingArchiveId && dragCursor?.item && (() => {
        const { item, x, y } = dragCursor;
        const category = categoryById.get(item.categoryId);
        const accentColor = category?.color || item.color || "#ea580c";
        const startDate = item.start ? new Date(item.start) : null;
        const endDate = item.end ? new Date(item.end) : null;
        const hasValidTime = startDate && endDate && !Number.isNaN(startDate.getTime()) && !Number.isNaN(endDate.getTime());
        return (
          <div
            className="activity-day-view-archive-drag-ghost"
            style={{
              left: `${x - 108}px`,
              top: `${y + 22}px`,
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
