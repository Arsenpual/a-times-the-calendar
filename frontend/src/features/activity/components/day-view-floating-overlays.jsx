import React from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import DayViewSheetPopover, { AttachmentLinkIcon } from "./day-view-sheet-popover.jsx";

export function DayViewTrashZoneOverlay({ scheduleDrag, onDeleteActivity, onDeleteSeries }) {
  return (
    scheduleDrag.activeDrag?.mode === "move" && scheduleDrag.activeDrag?.isInTrashZone && (onDeleteActivity || onDeleteSeries) ? (
              <div
                className={`activity-day-view-trash-zone${scheduleDrag.activeDrag?.isOverTrash ? " is-active" : ""}`}
                aria-live="polite"
              >
                <span className="activity-day-view-trash-edge-rail" aria-hidden="true" />
                <div className="activity-day-view-trash-icon-wrap" aria-hidden="true">
                  <svg viewBox="0 0 64 64" width="54" height="54" fill="none">
                    <g className="activity-day-view-trash-lid">
                      <path d="M24 14v-3.5A2.5 2.5 0 0 1 26.5 8h11A2.5 2.5 0 0 1 40 10.5V14" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
                      <path d="M12 16h40" stroke="currentColor" strokeWidth="3.8" strokeLinecap="round" />
                    </g>
                    <g className="activity-day-view-trash-body">
                      <path d="M17 21h30l-2.6 31.2A4 4 0 0 1 40.4 56H23.6a4 4 0 0 1-4-3.8L17 21Z" stroke="currentColor" strokeWidth="3.2" strokeLinejoin="round" />
                      <path d="M26 28v20M32 28v20M38 28v20" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" />
                    </g>
                  </svg>
                </div>
                <strong className="activity-day-view-trash-title">
                  {scheduleDrag.activeDrag?.isOverTrash
                    ? (scheduleDrag.activeDrag?.isRecurring ? "ปล่อยเพื่อเลือกลบ" : "ปล่อยเพื่อลบกิจกรรม")
                    : "← ลากไปซ้ายสุดเพื่อทิ้ง"}
                </strong>
                <span className="activity-day-view-trash-sub">
                  {scheduleDrag.activeDrag?.isOverTrash
                    ? (scheduleDrag.activeDrag?.isRecurring ? "เลือกได้: เฉพาะครั้งนี้ หรือทั้งหมด" : scheduleDrag.activeDrag.title)
                    : "ปล่อยตรงนี้จะยังไม่ลบ"}
                </span>
              </div>
            ) : null
  );
}

export function DayViewFloatingOverlays({
  activeSheetEntry,
  sheetPopover,
  setSheetPopover,
  onSetActivitySheets,
  scheduleDrag,
  hideTimelineDragGhost,
  language,
  linkDrag,
  dayTimedEntries,
  pendingTrashEntry,
  setPendingTrashEntry,
  isDeletingTrash,
  setIsDeletingTrash,
  onDeleteActivity,
  onDeleteSeries
}) {
  return (
    <>
      {activeSheetEntry && sheetPopover && (
        <DayViewSheetPopover
          entry={activeSheetEntry}
          anchorRect={sheetPopover.anchorRect}
          sheets={activeSheetEntry.sheets || []}
          onSaveSheets={(calendarId, nextSheets) => (
            onSetActivitySheets?.(calendarId, nextSheets)
          )}
          onClose={() => setSheetPopover(null)}
        />
      )}

      {scheduleDrag.activeDrag?.mode === "move" && (
        <div
          className={`activity-day-view-drag-ghost${hideTimelineDragGhost ? " is-hidden-in-preview" : ""}${scheduleDrag.activeDrag?.isOverTrash ? " is-over-trash" : ""}`}
          style={{
            left: `${scheduleDrag.activeDrag.clientX - scheduleDrag.activeDrag.dragCardWidth / 2}px`,
            top: `${scheduleDrag.activeDrag.clientY - scheduleDrag.activeDrag.dragCardHeight / 2}px`,
            width: `${scheduleDrag.activeDrag.dragCardWidth}px`,
            minHeight: `${scheduleDrag.activeDrag.dragCardHeight}px`,
            "--block-color": scheduleDrag.activeDrag.color || "#2d4fe8"
          }}
          aria-hidden="true"
        >
          <span className="activity-day-view-drag-ghost-time">
            {formatTime(scheduleDrag.activeDrag.origStart, language)} – {formatTime(scheduleDrag.activeDrag.origEnd, language)}
          </span>
          <strong className="activity-day-view-drag-ghost-title">
            {scheduleDrag.activeDrag.title}
          </strong>
        </div>
      )}
      {(linkDrag.draggingVaultLink || linkDrag.draggingEventLink) && (() => {
        const isVaultToTimeline = Boolean(linkDrag.draggingVaultLink);
        const ghostUrl = isVaultToTimeline
          ? linkDrag.draggingVaultLink.item?.url
          : linkDrag.draggingEventLink.sheet?.url;
        const ghostTitle = isVaultToTimeline
          ? linkDrag.draggingVaultLink.item?.title
          : linkDrag.draggingEventLink.sheet?.title;
        const ghostX = isVaultToTimeline ? linkDrag.draggingVaultLink.x : linkDrag.draggingEventLink.x;
        const ghostY = isVaultToTimeline ? linkDrag.draggingVaultLink.y : linkDrag.draggingEventLink.y;
        const hoveredEntry = linkDrag.hoveredEventId
          ? dayTimedEntries.find((entry) => entry.calendarId === linkDrag.hoveredEventId) || null
          : null;
        const hoveredStatus = hoveredEntry ? linkDrag.getEventLinkDropStatus(hoveredEntry) : null;
        const isGhostSnappedInPreview = Boolean(
          hoveredStatus === "ready" ||
          (!isVaultToTimeline && linkDrag.draggingEventLink.isOverVault)
        );
        const ghostHint = isVaultToTimeline
          ? (hoveredStatus === "ready" ? "ปล่อยเพื่อแนบลิ้งค์" : "ลากไปวางบนกิจกรรม หรือแท็บวันอื่น")
          : hoveredStatus === "ready"
            ? "ปล่อยเพื่อย้ายลิ้งค์"
            : linkDrag.draggingEventLink.isOverVault
              ? "ปล่อยเพื่อเก็บคืนคลัง"
              : "ลากไปวางบนกิจกรรม / แท็บวันอื่น หรือคลัง";
        if (!ghostUrl || (!ghostX && !ghostY)) return null;
        return (
          <div
            className={`activity-link-drag-ghost${isGhostSnappedInPreview ? " is-hidden-in-preview" : ""}`}
            style={{ left: `${Math.round(ghostX)}px`, top: `${Math.round(ghostY)}px` }}
            aria-hidden="true"
          >
            <AttachmentLinkIcon url={ghostUrl} size={15} />
            <span className="activity-link-drag-ghost-text">
              <strong>{ghostTitle}</strong>
              <small>{ghostHint}</small>
            </span>
          </div>
        );
      })()}
      {pendingTrashEntry && (
        <div
          className="activity-day-view-trash-confirm-backdrop"
          role="presentation"
          onClick={() => { if (!isDeletingTrash) setPendingTrashEntry(null); }}
        >
          <div
            className="activity-day-view-trash-confirm"
            role="dialog"
            aria-modal="true"
            aria-label="เลือกรูปแบบการลบกิจกรรมทำซ้ำ"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="activity-day-view-trash-confirm-head">
              <span className="activity-day-view-trash-confirm-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6" />
                </svg>
              </span>
              <div>
                <h3>ลบกิจกรรมทำซ้ำ</h3>
                <p title={pendingTrashEntry.title}>“{pendingTrashEntry.title}”</p>
              </div>
            </div>
            <div className="activity-day-view-trash-confirm-actions">
              <button
                type="button"
                className="activity-day-view-trash-choice-btn is-single"
                disabled={isDeletingTrash}
                onClick={async () => {
                  const targetId = pendingTrashEntry.calendarId;
                  setIsDeletingTrash(true);
                  try {
                    await onDeleteActivity?.(targetId);
                    setPendingTrashEntry(null);
                  } finally {
                    setIsDeletingTrash(false);
                  }
                }}
              >
                <strong>ลบเฉพาะครั้งนี้</strong>
                <span>ลบเฉพาะวันและเวลานี้ คงครั้งอื่นไว้</span>
              </button>
              <button
                type="button"
                className="activity-day-view-trash-choice-btn is-series"
                disabled={isDeletingTrash}
                onClick={async () => {
                  const seriesId = pendingTrashEntry.source?.recurringEventId;
                  if (!seriesId) return;
                  setIsDeletingTrash(true);
                  try {
                    await onDeleteSeries?.(seriesId);
                    setPendingTrashEntry(null);
                  } finally {
                    setIsDeletingTrash(false);
                  }
                }}
              >
                <strong>ลบทั้งหมดในชุดทำซ้ำ</strong>
                <span>ลบทุกครั้งของกิจกรรมทำซ้ำนี้</span>
              </button>
              <button
                type="button"
                className="activity-day-view-trash-cancel-btn"
                disabled={isDeletingTrash}
                onClick={() => setPendingTrashEntry(null)}
              >
                ยกเลิก
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
