import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import DayTabDatePicker from "./day-tab-date-picker.jsx";
import {
  computeScheduleFromDateChange,
  computeScheduleFromDurationChange,
  computeScheduleFromStartTimeChange,
  formatArchiveEndPreview,
  getArchiveDurationParts,
  toDateInputValue,
  toTimeInputValue
} from "../lib/archive-schedule-utils.js";

const POPOVER_WIDTH = 244;
const POPOVER_ESTIMATED_HEIGHT = 276;
const VIEWPORT_MARGIN = 10;

function getPortalTarget() {
  if (typeof document === "undefined") return null;
  const fsEl = document.fullscreenElement || document.webkitFullscreenElement || null;
  if (!fsEl || fsEl === document.documentElement || fsEl === document.body || !fsEl.isConnected) {
    return document.body;
  }
  return fsEl;
}

function formatArchiveDateTrigger(value, language) {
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
    zIndex: "var(--activity-z-popover, 2100)"
  };
}

/**
 * Compact schedule & category editor for cards inside `.activity-day-view-archive`.
 * Uses DayTabDatePicker (Date) + Start Time + Duration (capped at 1 day / 24h) while keeping Category prominent.
 */
export default function ArchiveCardFields({
  item,
  categories = [],
  categoryColor = "transparent",
  language = "th",
  onUpdateSchedule,
  onUpdateItem,
  onUpdateCategory
}) {
  const dateValue = toDateInputValue(item.start);
  const dateLabel = formatArchiveDateTrigger(item.start, language);
  const timeValue = toTimeInputValue(item.start);
  const durationParts = getArchiveDurationParts(item.start, item.end);
  const endPreview = formatArchiveEndPreview(item.start, item.end);

  const dateTriggerRef = useRef(null);
  const [datePickerStyle, setDatePickerStyle] = useState(null);
  const [hoursDraft, setHoursDraft] = useState(durationParts ? String(durationParts.hours) : "");
  const [minutesDraft, setMinutesDraft] = useState(durationParts ? String(durationParts.minutes) : "");

  const syncedHours = durationParts ? String(durationParts.hours) : "";
  const syncedMinutes = durationParts ? String(durationParts.minutes) : "";

  useEffect(() => {
    setHoursDraft(syncedHours);
    setMinutesDraft(syncedMinutes);
  }, [item.archiveId, syncedHours, syncedMinutes]);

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
    if (!nextSchedule) return;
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
    const next = computeScheduleFromDateChange(item, pickedDateKey);
    commitSchedule(next);
    setDatePickerStyle(null);
  };

  const handleClearSchedule = () => {
    setDatePickerStyle(null);
    setHoursDraft("");
    setMinutesDraft("");
    commitSchedule({ start: null, end: null });
  };

  const handleStartTimeChange = (event) => {
    const next = computeScheduleFromStartTimeChange(item, event.target.value);
    commitSchedule(next);
  };

  const handleHoursChange = (event) => {
    const raw = event.target.value;
    if (raw === "") {
      setHoursDraft("");
      return;
    }
    const parsedHours = Math.max(0, Math.min(24, Math.floor(Number(raw) || 0)));
    const currentMinutes = parsedHours >= 24 ? 0 : Math.max(0, Math.min(59, Math.floor(Number(minutesDraft) || 0)));
    setHoursDraft(String(parsedHours));
    setMinutesDraft(String(currentMinutes));
    if (parsedHours === 0 && currentMinutes === 0) return;
    commitSchedule(computeScheduleFromDurationChange(item, parsedHours, currentMinutes));
  };

  const handleMinutesChange = (event) => {
    const raw = event.target.value;
    if (raw === "") {
      setMinutesDraft("");
      return;
    }
    const currentHours = Math.max(0, Math.min(24, Math.floor(Number(hoursDraft) || 0)));
    const parsedMinutes = currentHours >= 24 ? 0 : Math.max(0, Math.min(59, Math.floor(Number(raw) || 0)));
    setMinutesDraft(String(parsedMinutes));
    if (currentHours === 0 && parsedMinutes === 0) return;
    commitSchedule(computeScheduleFromDurationChange(item, currentHours, parsedMinutes));
  };

  const handleDurationBlur = () => {
    if (!item.start && hoursDraft === "" && minutesDraft === "") return;
    const h = Math.max(0, Math.min(24, Math.floor(Number(hoursDraft) || 0)));
    const m = h >= 24 ? 0 : Math.max(0, Math.min(59, Math.floor(Number(minutesDraft) || 0)));
    const next = computeScheduleFromDurationChange(item, h, m);
    const nextParts = getArchiveDurationParts(next.start, next.end);
    setHoursDraft(nextParts ? String(nextParts.hours) : "1");
    setMinutesDraft(nextParts ? String(nextParts.minutes) : "0");
    commitSchedule(next);
  };

  const isAtMaxDay = Number(hoursDraft) >= 24;
  const hasCategory = Boolean(item.categoryId);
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
          aria-label="เลือกวันของกิจกรรม"
        >
          <span className="activity-day-view-archive-date-trigger-text">
            {dateLabel || "เลือกวัน"}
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
            onClick={handleClearSchedule}
            aria-label="ล้างวันและเวลา"
            title="ล้างวันและเวลา"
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
          ariaLabel="เลือกวันของกิจกรรมในคลัง"
          ignoreOutsideSelector=".activity-day-view-archive-date-trigger"
          className="is-archive-date-popover"
          style={datePickerStyle}
          onPickDate={handlePickDate}
          onClose={() => setDatePickerStyle(null)}
        />,
        portalTarget
      )}

      <label className="activity-day-view-archive-field is-start-time">
        <span>เริ่ม</span>
        <span className="activity-day-view-archive-time-row">
          <span className="activity-day-view-archive-time-wrap">
            <input
              type="time"
              value={timeValue}
              onChange={handleStartTimeChange}
              aria-label="เวลาเริ่มกิจกรรม"
            />
          </span>
          {endPreview && (
            <small className="activity-day-view-archive-end-preview" title="เวลาสิ้นสุดโดยคำนวณจากระยะเวลา">
              → {endPreview}
            </small>
          )}
        </span>
      </label>

      <div
        className="activity-day-view-archive-field is-duration"
        title="ระยะเวลาของกิจกรรม (สูงสุดไม่เกิน 1 วัน / 24 ชม.)"
      >
        <span>นาน</span>
        <div className="activity-day-view-archive-duration-inputs">
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={24}
            step={1}
            value={hoursDraft}
            placeholder="1"
            onChange={handleHoursChange}
            onBlur={handleDurationBlur}
            aria-label="ระยะเวลา (ชั่วโมง สูงสุด 24)"
          />
          <small>ชม.</small>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={59}
            step={5}
            value={isAtMaxDay ? "0" : minutesDraft}
            placeholder="0"
            disabled={isAtMaxDay}
            onChange={handleMinutesChange}
            onBlur={handleDurationBlur}
            aria-label="ระยะเวลา (นาที)"
          />
          <small>น.</small>
        </div>
      </div>

      <label className={`activity-day-view-archive-category${hasCategory ? "" : " is-missing"}`}>
        <span
          className="activity-day-view-archive-category-dot"
          style={{ backgroundColor: categoryColor }}
        />
        <select
          value={item.categoryId || ""}
          onChange={(event) => onUpdateCategory(item, event.target.value || null)}
          aria-label="หมวดหมู่กิจกรรม"
        >
          <option value="">เลือกหมวดหมู่ *</option>
          {categories.map((category) => (
            <option key={category.id} value={category.id}>{category.name}</option>
          ))}
        </select>
        {hasCategory ? (
          <button
            type="button"
            onClick={() => onUpdateCategory(item, null)}
            aria-label="ลบหมวดหมู่"
          >
            ✕
          </button>
        ) : (
          <span className="activity-day-view-archive-field-spacer" aria-hidden="true" />
        )}
      </label>
    </div>
  );
}
