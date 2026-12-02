import React from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import { durationLabel } from "../lib/daily-planner-layout.js";

export default function DayViewEventBlock({
  entry,
  placement,
  hourHeight,
  language,
  isSelected,
  isDirty,
  isDragging,
  dragMode = null,
  isConflicting,
  isSaving,
  onOpen,
  onContextMenu,
  onStartDrag,
  onSaveDraft,
  onDiscardDraft
}) {
  const visibleCols = Math.min(Math.max(placement.columns, 1), 3);
  const colWidth = 100 / visibleCols;
  const leftPct = placement.stackIndex * colWidth;
  const topPx = (entry.startMin / 60) * hourHeight;
  const heightPx = Math.max(24, ((entry.endMin - entry.startMin) / 60) * hourHeight - 2);
  const isCompact = heightPx < 44;
  const canDrag = !entry.isLocked && !entry.source?.isOnboardingSample;

  return (
    <div
      role="button"
      tabIndex={0}
      className={`activity-day-view-event${isCompact ? " is-compact" : ""}${entry.isLocked ? " is-locked" : ""}${isSelected ? " is-series-selected" : ""}${isDirty ? " is-dirty" : ""}${isDragging ? " is-dragging" : ""}${isConflicting ? " is-conflicting" : ""}${canDrag ? " is-draggable" : ""}`}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        left: `calc(${leftPct}% + 4px)`,
        width: `calc(${colWidth}% - 8px)`,
        zIndex: isDragging ? 20 : isDirty ? 12 + placement.stackIndex : 2 + placement.stackIndex,
        "--block-color": entry.color.border
      }}
      onPointerDown={(event) => onStartDrag?.(event, entry, "move")}
      onClick={(event) => onOpen?.(event, entry)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen?.(event, entry);
        }
      }}
      onContextMenu={(event) => onContextMenu?.(event, entry)}
      title={`${entry.title} · ${formatTime(entry.start, language)}–${formatTime(entry.end, language)} (${durationLabel(entry.durationMin)})`}
    >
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
        {isDirty && (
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
        )}
      </span>

      <span className="activity-day-view-event-body">
        <strong className="activity-day-view-event-title">
          {entry.isLocked ? "🔒 " : ""}
          {entry.continuesFromPreviousDay ? "↳ " : ""}
          {entry.title}
          {entry.continuesIntoNextDay ? " ↳" : ""}
        </strong>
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
