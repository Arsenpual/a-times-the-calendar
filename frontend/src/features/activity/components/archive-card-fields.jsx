import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DayTabDatePicker from "./day-tab-date-picker.jsx";
import { toDateInputValue } from "../lib/archive-schedule-utils.js";

const POPOVER_WIDTH = 244;
const POPOVER_ESTIMATED_HEIGHT = 276;
const VIEWPORT_MARGIN = 10;

function getPortalTarget() {
  if (typeof document === "undefined") return null;
  return document.fullscreenElement || document.webkitFullscreenElement || document.body;
}

export function formatArchiveStartDate(value, language = "th") {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-GB";
  return date.toLocaleDateString(locale, { day: "numeric", month: "short", year: "numeric" });
}

function computePopoverStyle(triggerRect) {
  if (!triggerRect || typeof window === "undefined") return undefined;
  const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - POPOVER_WIDTH - VIEWPORT_MARGIN);
  const left = Math.max(VIEWPORT_MARGIN, Math.min(maxLeft, triggerRect.left));
  const spaceBelow = window.innerHeight - triggerRect.bottom - VIEWPORT_MARGIN;
  const openAbove = spaceBelow < POPOVER_ESTIMATED_HEIGHT && triggerRect.top > POPOVER_ESTIMATED_HEIGHT;
  const top = openAbove
    ? Math.max(VIEWPORT_MARGIN, triggerRect.top - POPOVER_ESTIMATED_HEIGHT - 4)
    : Math.min(window.innerHeight - VIEWPORT_MARGIN - 120, triggerRect.bottom + 4);
  return {
    position: "fixed",
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    right: "auto",
    bottom: "auto",
    zIndex: 1200
  };
}

/**
 * Compact start-date picker for cards inside `.activity-day-view-archive`.
 * Stores only the target date (no fixed time) so dragging onto any timeline
 * auto-opens that day/week and starts with a flexible 1-hour block.
 */
export default function ArchiveCardFields({
  item,
  language = "th",
  onUpdateSchedule,
  onUpdateItem
}) {
  const dateValue = toDateInputValue(item.start);
  const dateLabel = formatArchiveStartDate(item.start, language);
  const dateTriggerRef = useRef(null);
  const [datePickerStyle, setDatePickerStyle] = useState(null);

  useEffect(() => {
    if (!datePickerStyle) return undefined;
    const handleViewportChange = () => setDatePickerStyle(null);
    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);
    document.addEventListener("fullscreenchange", handleViewportChange);
    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
      document.removeEventListener("fullscreenchange", handleViewportChange);
    };
  }, [datePickerStyle]);

  const commitSchedule = (nextSchedule) => {
    if (onUpdateSchedule) {
      onUpdateSchedule(item.archiveId, nextSchedule);
      return;
    }
    onUpdateItem?.(item.archiveId, "start", nextSchedule.start || "");
    onUpdateItem?.(item.archiveId, "end", nextSchedule.end || "");
  };

  const handleToggleDatePicker = (event) => {
    event.stopPropagation();
    if (datePickerStyle) {
      setDatePickerStyle(null);
      return;
    }
    const rect = dateTriggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDatePickerStyle(computePopoverStyle(rect));
  };

  const handlePickDate = (pickedDateKey) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(pickedDateKey || "").trim());
    if (!match) return;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const startDate = new Date(year, month - 1, day, 9, 0, 0, 0);
    if (Number.isNaN(startDate.getTime())) return;
    commitSchedule({ start: startDate.toISOString(), end: null });
    setDatePickerStyle(null);
  };

  const handleClearDate = (event) => {
    event.stopPropagation();
    setDatePickerStyle(null);
    commitSchedule({ start: null, end: null });
  };

  const todayKey = toDateInputValue(new Date());
  const initialDate = item.start ? new Date(item.start) : new Date();
  const portalTarget = datePickerStyle ? getPortalTarget() : null;

  return (
    <div className="activity-day-view-archive-fields">
      <div className="activity-day-view-archive-field is-date">
        <span>วัน</span>
        <button
          ref={dateTriggerRef}
          type="button"
          className={`activity-day-view-archive-date-trigger${dateValue ? "" : " is-empty"}${datePickerStyle ? " is-open" : ""}`}
          onClick={handleToggleDatePicker}
          aria-haspopup="dialog"
          aria-expanded={Boolean(datePickerStyle)}
          aria-label="เลือกวันเริ่มกิจกรรม"
        >
          <span className="activity-day-view-archive-date-trigger-text">
            {dateLabel || "เลือกวันเริ่ม"}
          </span>
          <svg
            className="activity-day-view-archive-date-trigger-icon"
            width="12"
            height="12"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="2" y="3" width="12" height="11" rx="2" />
            <path d="M5 1.5v3M11 1.5v3M2 6.5h12" />
          </svg>
        </button>
        {item.start ? (
          <button
            type="button"
            className="activity-day-view-archive-clear-btn"
            onClick={handleClearDate}
            aria-label="ล้างวันที่เริ่ม"
            title="ล้างวันที่เริ่ม"
          >
            ✕
          </button>
        ) : (
          <span className="activity-day-view-archive-field-spacer" aria-hidden="true" />
        )}
      </div>

      {datePickerStyle && portalTarget && createPortal(
        <DayTabDatePicker
          initialDate={initialDate}
          hasSelectedDate={Boolean(dateValue)}
          todayKey={todayKey}
          language={language}
          ariaLabel="เลือกวันเริ่มกิจกรรมในคลัง"
          ignoreOutsideSelector=".activity-day-view-archive-date-trigger"
          className="is-archive-date-popover"
          style={datePickerStyle}
          onPickDate={handlePickDate}
          onClose={() => setDatePickerStyle(null)}
        />,
        portalTarget
      )}
    </div>
  );
}
