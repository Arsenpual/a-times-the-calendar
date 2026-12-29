import React from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";

export function buildArchiveColumnPreview({ event, col, weekArchiveDrag, gridHeight, hourHeight, snapStep = 15 }) {
  const rect = event.currentTarget.getBoundingClientRect();
  const rawStart = weekArchiveDrag?.start ? new Date(weekArchiveDrag.start) : null;
  const rawEnd = weekArchiveDrag?.end ? new Date(weekArchiveDrag.end) : null;
  const durationMin = (rawStart && rawEnd && rawEnd > rawStart)
    ? Math.max(15, Math.min(1440, Math.round((rawEnd - rawStart) / 60000)))
    : 60;
  const offsetY = Math.max(0, Math.min(gridHeight - snapStep, event.clientY - rect.top));
  const rawMin = Math.round((offsetY / hourHeight) * 60 - durationMin / 2);
  const startMinute = Math.max(0, Math.min(1440 - durationMin, Math.round(rawMin / snapStep) * snapStep));
  const endMinute = Math.min(1440, startMinute + durationMin);
  const start = new Date(col.day);
  start.setHours(Math.floor(startMinute / 60), startMinute % 60, 0, 0);
  const end = new Date(start.getTime() + durationMin * 60000);
  return { dayKey: col.dayKey, startMinute, endMinute, start, end, title: weekArchiveDrag.title || "กิจกรรมใหม่", color: weekArchiveDrag.color || "#16a34a" };
}

/**
 * Dashed drop-preview block rendered inside a 7-day vertical timeline column
 * while dragging an activity from the archive panel.
 */
export default function VerticalWeeklyArchivePreview({ preview, hourHeight, language = "th" }) {
  if (!preview) return null;
  const topPx = (preview.startMinute / 60) * hourHeight;
  const heightPx = Math.max(24, ((preview.endMinute - preview.startMinute) / 60) * hourHeight);
  const isCompact = heightPx < 48;

  return (
    <>
      <div
        className="activity-day-view-archive-drop-guide"
        style={{ top: `${topPx}px` }}
        aria-hidden="true"
      />
      <div
        className={`activity-day-view-event is-archive-drop-preview${isCompact ? " is-compact" : ""}`}
        style={{
          top: `${topPx}px`,
          height: `${heightPx}px`,
          left: "4px",
          width: "calc(100% - 8px)",
          zIndex: 19,
          "--block-color": preview.color || "#16a34a"
        }}
        aria-live="polite"
      >
        <span className="activity-day-view-event-time">
          <span>{formatTime(preview.start, language)} – {formatTime(preview.end, language)}</span>
          <span className="activity-day-view-archive-preview-badge">รอบันทึก</span>
        </span>
        <span className="activity-day-view-event-body">
          <strong className="activity-day-view-event-title">{preview.title}</strong>
        </span>
      </div>
    </>
  );
}
