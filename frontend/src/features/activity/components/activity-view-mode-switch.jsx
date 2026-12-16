import React, { useEffect, useMemo, useRef, useState } from "react";
import "../styles/activity-view-mode-switch.css";
import CycleYearDatePicker from "./cycle-year-date-picker.jsx";
import { getCycleYearFromDate } from "../../../shared/lib/cycle-year-engine.js";

const VIEW_MODES = [
  { id: "day", label: "วัน" },
  { id: "week", label: "1 สัปดาห์" },
  { id: "month", label: "เดือน" },
  { id: "four-weeks", label: "Lonth" }
];

export default function ActivityViewModeSwitch({
  viewMode,
  onSelectViewMode,
  selectedDate,
  onPickCycleDate,
  className = ""
}) {
  const [open, setOpen] = useState(false);
  const [cyclePickerOpen, setCyclePickerOpen] = useState(false);
  const containerRef = useRef(null);
  const triggerRef = useRef(null);
  const normalizedMode = viewMode === "lonth" ? "four-weeks" : viewMode;
  const isLonthView = normalizedMode === "four-weeks";
  const activeCycleInfo = useMemo(
    () => (isLonthView && onPickCycleDate ? getCycleYearFromDate(selectedDate || new Date()) : null),
    [isLonthView, onPickCycleDate, selectedDate]
  );

  useEffect(() => {
    if (!isLonthView && cyclePickerOpen) {
      setCyclePickerOpen(false);
    }
  }, [isLonthView, cyclePickerOpen]);

  useEffect(() => {
    if (!open) return undefined;
    const handlePointerDown = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (!onSelectViewMode) return null;
  const activeOption = VIEW_MODES.find((option) => option.id === normalizedMode) || VIEW_MODES[1];

  const switchControl = (
    <div
      ref={containerRef}
      className={`activity-view-mode-switch${open ? " is-open" : ""}${className ? ` ${className}` : ""}`}
    >
      <button
        ref={triggerRef}
        type="button"
        className="activity-view-mode-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`มุมมอง Activity Mode: ${activeOption.label}`}
        onClick={() => setOpen((prev) => !prev)}
      >
        <svg className="activity-view-mode-trigger-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="4" width="18" height="17" rx="3" />
          <path d="M8 2v4M16 2v4M3 10h18" />
        </svg>
        <span>{activeOption.label}</span>
        <svg className="activity-view-mode-trigger-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div
          className="activity-view-mode-menu"
          role="listbox"
          aria-label="มุมมอง Activity Mode"
        >
          {VIEW_MODES.map((option) => {
            const isActive = normalizedMode === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`activity-view-mode-option${isActive ? " is-active" : ""}`}
                onClick={() => {
                  onSelectViewMode(option.id);
                  setOpen(false);
                }}
              >
                <span>{option.label}</span>
                {isActive && (
                  <svg className="activity-view-mode-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="m5 12 5 5L20 7" />
                  </svg>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );

  if (!isLonthView || !onPickCycleDate || !activeCycleInfo) return switchControl;

  return (
    <div className="activity-view-mode-cluster">
      <div className="cycle-year-picker-wrap">
        <button
          type="button"
          className={`cycle-year-picker-trigger is-monochrome${cyclePickerOpen ? " is-open" : ""}`}
          onClick={() => {
            setOpen(false);
            setCyclePickerOpen((prev) => !prev);
          }}
          aria-expanded={cyclePickerOpen}
          aria-haspopup="dialog"
          title="เลือกวัน Cycle / Year (ระบบฐาน 0)"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          <span>Y{activeCycleInfo.cycleYear}·C{activeCycleInfo.cycle}·D{activeCycleInfo.dayOfCycle}</span>
        </button>
        {cyclePickerOpen && (
          <CycleYearDatePicker
            selectedDate={selectedDate}
            onPickDate={(date) => onPickCycleDate(date)}
            onClose={() => setCyclePickerOpen(false)}
          />
        )}
      </div>
      {switchControl}
    </div>
  );
}
