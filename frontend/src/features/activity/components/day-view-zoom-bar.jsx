import React from "react";

export const DAY_VIEW_ZOOM_SCALES = [
  { minutes: 60, label: "1 ชม.", multiplier: "×1", slotHeight: 56 },
  { minutes: 30, label: "30 น.", multiplier: "×2", slotHeight: 48 },
  { minutes: 15, label: "15 น.", multiplier: "×4", slotHeight: 44 },
  { minutes: 5, label: "5 น.", multiplier: "×12", slotHeight: 36 },
];

export function getHourHeightForZoom(zoomIndex) {
  const scale = DAY_VIEW_ZOOM_SCALES[zoomIndex] || DAY_VIEW_ZOOM_SCALES[0];
  return (60 / scale.minutes) * scale.slotHeight;
}

export function buildTimeSlots(stepMinutes) {
  const count = Math.floor(1440 / stepMinutes);
  return Array.from({ length: count }, (_, idx) => idx * stepMinutes);
}

export default function DayViewZoomBar({ zoomIndex, onChangeZoom }) {
  const canZoomOut = zoomIndex > 0;
  const canZoomIn = zoomIndex < DAY_VIEW_ZOOM_SCALES.length - 1;

  return (
    <div className="activity-day-view-zoom-bar" role="toolbar" aria-label="ปรับขนาดช่วงเวลาตารางรายวัน">
      <span className="activity-day-view-zoom-title">ช่วงเวลา</span>
      <div className="activity-day-view-zoom-controls">
        <button
          type="button"
          className="activity-day-view-zoom-step"
          disabled={!canZoomOut}
          onClick={() => onChangeZoom(zoomIndex - 1)}
          aria-label="ซูมออก"
          title="ซูมออก"
        >
          −
        </button>
        <div className="activity-day-view-zoom-pills" role="group" aria-label="ระดับความละเอียดเวลา">
          {DAY_VIEW_ZOOM_SCALES.map((scale, index) => (
            <button
              key={scale.minutes}
              type="button"
              className={`activity-day-view-zoom-pill${index === zoomIndex ? " is-active" : ""}`}
              aria-pressed={index === zoomIndex}
              onClick={() => onChangeZoom(index)}
            >
              {scale.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="activity-day-view-zoom-step"
          disabled={!canZoomIn}
          onClick={() => onChangeZoom(zoomIndex + 1)}
          aria-label="ซูมเข้า"
          title="ซูมเข้า"
        >
          +
        </button>
      </div>
    </div>
  );
}
