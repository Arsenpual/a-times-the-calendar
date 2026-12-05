import React, { useState } from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import { durationLabel } from "../lib/daily-planner-layout.js";
import { attachmentLinkServiceLabel, detectAttachmentLinkType } from "../lib/google-sheet-links.js";
import { AttachmentLinkIcon, LinkAttachIcon } from "./day-view-sheet-popover.jsx";

export default function DayViewEventBlock({
  entry,
  placement,
  hourHeight,
  language,
  isSelected,
  isDirty,
  isDragging,
  isDragOrigin = false,
  dragMode = null,
  isConflicting,
  isSaving,
  onOpen,
  onContextMenu,
  onStartDrag,
  onSaveDraft,
  onDiscardDraft,
  onOpenSheetAttach
}) {
  const [shimmerKey, setShimmerKey] = useState(0);
  const triggerLockShimmer = () => {
    if (entry.isLocked) {
      setShimmerKey((current) => current + 1);
    }
  };
  const visibleCols = Math.min(Math.max(placement.columns, 1), 3);
  const baseColWidth = 100 / visibleCols;
  const colSpan = Math.min(visibleCols - placement.stackIndex, Math.max(1, placement.span || 1));
  const colWidth = baseColWidth * colSpan;
  const leftPct = placement.stackIndex * baseColWidth;
  const topPx = (entry.startMin / 60) * hourHeight;
  const heightPx = Math.max(24, ((entry.endMin - entry.startMin) / 60) * hourHeight - 2);
  const isCompact = heightPx < 44;
  const canDrag = !entry.isLocked && !entry.source?.isOnboardingSample;
  const sheets = Array.isArray(entry.sheets) ? entry.sheets : [];
  const canAttachSheet =
    Boolean(onOpenSheetAttach) &&
    !entry.isStagedArchive &&
    !entry.isStagedDuplicate &&
    !entry.source?.isOnboardingSample &&
    (!entry.isLocked || sheets.length > 0);
  const maxVisibleSheets = isCompact ? 1 : (heightPx >= 96 ? 3 : 2);
  const visibleSheets = sheets.slice(0, maxVisibleSheets);
  const extraSheetCount = Math.max(0, sheets.length - visibleSheets.length);

  return (
    <div
      role="button"
      tabIndex={0}
      className={`activity-day-view-event${isCompact ? " is-compact" : ""}${entry.isLocked ? " is-locked" : ""}${isSelected ? " is-series-selected" : ""}${isDirty ? " is-dirty" : ""}${isDragging ? " is-dragging" : ""}${isDragOrigin ? " is-drag-origin" : ""}${isConflicting ? " is-conflicting" : ""}${canDrag ? " is-draggable" : ""}`}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        left: `calc(${leftPct}% + 4px)`,
        width: `calc(${colWidth}% - 8px)`,
        zIndex: isDragging ? 20 : isDirty ? 12 + placement.stackIndex : 2 + placement.stackIndex,
        "--block-color": entry.color.border
      }}
      onPointerDown={(event) => {
        if (entry.isLocked && (event.button === 0 || event.pointerType !== "mouse")) {
          triggerLockShimmer();
        }
        onStartDrag?.(event, entry, "move");
      }}
      onClick={(event) => onOpen?.(event, entry)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          triggerLockShimmer();
          onOpen?.(event, entry);
        }
      }}
      onContextMenu={(event) => onContextMenu?.(event, entry)}
      title={`${entry.title} · ${formatTime(entry.start, language)}–${formatTime(entry.end, language)} (${durationLabel(entry.durationMin)})`}
    >
      {entry.isLocked && shimmerKey > 0 && (
        <span
          key={shimmerKey}
          className="activity-day-view-lock-shimmer"
          onAnimationEnd={() => setShimmerKey(0)}
          aria-hidden="true"
        />
      )}
      {canDrag && (
        <span
          className={`activity-day-view-resize-handle is-top${dragMode === "resize-top" ? " is-active" : ""}`}
          onPointerDown={(event) => onStartDrag?.(event, entry, "resize-top")}
          onClick={(event) => event.stopPropagation()}
          aria-hidden="true"
          title="ลากเพื่อปรับเวลาเริ่ม (ทีละ 5 นาที)"
        />
      )}

      <span className="activity-day-view-event-time">
        <span>{formatTime(entry.start, language)} – {formatTime(entry.end, language)}</span>
        {isDirty ? (
          <span className="activity-day-view-event-draft-actions">
            <button
              type="button"
              className="activity-day-view-event-save"
              disabled={isSaving}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onSaveDraft?.(entry.calendarId);
              }}
            >
              {isSaving ? "กำลังบันทึก…" : "บันทึก"}
            </button>
            <button
              type="button"
              className="activity-day-view-event-discard"
              disabled={isSaving}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onDiscardDraft?.(entry.calendarId);
              }}
              aria-label="ยกเลิกการปรับเวลา"
              title="ยกเลิกการปรับเวลา"
            >
              ✕
            </button>
          </span>
        ) : canAttachSheet ? (
          <button
            type="button"
            className={`activity-day-view-event-sheet-btn${sheets.length > 0 ? " has-sheets" : ""}`}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpenSheetAttach?.(event, entry);
            }}
            aria-label={sheets.length > 0 ? `จัดการลิ้งค์แนบ (${sheets.length})` : "แนบลิ้งค์"}
            title={sheets.length > 0 ? `จัดการลิ้งค์แนบ (${sheets.length})` : "แนบลิ้งค์"}
          >
            <LinkAttachIcon size={11} />
            {sheets.length > 0 && <span>{sheets.length}</span>}
          </button>
        ) : null}
      </span>

      <span className="activity-day-view-event-body">
        <strong className="activity-day-view-event-title">
          {entry.isLocked ? "🔒 " : ""}
          {entry.continuesFromPreviousDay ? "↳ " : ""}
          {entry.title}
          {entry.continuesIntoNextDay ? " ↳" : ""}
        </strong>
        {sheets.length > 0 && (
          <span className="activity-day-view-event-sheets">
            {visibleSheets.map((sheet) => {
              const linkType = detectAttachmentLinkType(sheet.url) || "web";
              const serviceLabel = attachmentLinkServiceLabel(sheet.url);
              const linkTooltip = sheet.title && sheet.title !== serviceLabel
                ? `เปิด ${serviceLabel}: ${sheet.title}`
                : `เปิด ${sheet.title || serviceLabel}`;
              return (
                <a
                  key={sheet.url}
                  href={sheet.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`activity-day-view-event-sheet-chip is-${linkType}`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                  aria-label={linkTooltip}
                  title={linkTooltip}
                >
                  <AttachmentLinkIcon url={sheet.url} size={isCompact ? 11 : 12} />
                  <span className="activity-day-view-event-sheet-title">{sheet.title}</span>
                </a>
              );
            })}
            {extraSheetCount > 0 && (
              <button
                type="button"
                className="activity-day-view-event-sheet-more"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenSheetAttach?.(event, entry);
                }}
                aria-label={`ดูลิ้งค์แนบอีก ${extraSheetCount} ลิ้งค์`}
                title={`ดูลิ้งค์แนบอีก ${extraSheetCount} ลิ้งค์`}
              >
                +{extraSheetCount}
              </button>
            )}
          </span>
        )}
        {!isCompact && heightPx >= 76 && (
          <span className="activity-day-view-event-meta">
            <span>{durationLabel(entry.durationMin)}</span>
          </span>
        )}
      </span>

      {placement.hiddenCount > 0 && (
        <span className="activity-day-view-overflow-badge">+{placement.hiddenCount}</span>
      )}

      {canDrag && (
        <span
          className={`activity-day-view-resize-handle is-bottom${dragMode === "resize-bottom" ? " is-active" : ""}`}
          onPointerDown={(event) => onStartDrag?.(event, entry, "resize-bottom")}
          onClick={(event) => event.stopPropagation()}
          aria-hidden="true"
          title="ลากเพื่อปรับเวลาจบ (ทีละ 5 นาที)"
        />
      )}
    </div>
  );
}
