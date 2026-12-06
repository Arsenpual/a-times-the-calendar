import React, { useState } from "react";
import { getYearWeekRange, weekOfYear } from "../../../shared/lib/date-utils.js";
import WeekTabDatePicker from "./week-tab-date-picker.jsx";
import { fromDayTabKey, reorderDayTabKeys, toDayTabKey } from "./day-view-tabs.jsx";

export function toWeekTabKey(date) {
  const safe = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const [weekStart] = getYearWeekRange(safe);
  return toDayTabKey(weekStart);
}

export { reorderDayTabKeys as reorderWeekTabKeys };

function formatWeekTabLabel(weekStart, weekEnd, locale) {
  const sameMonth = weekStart.getMonth() === weekEnd.getMonth()
    && weekStart.getFullYear() === weekEnd.getFullYear();
  if (sameMonth) {
    const monthShort = weekEnd.toLocaleDateString(locale, { month: "short" });
    return `${weekStart.getDate()}–${weekEnd.getDate()} ${monthShort}`;
  }
  const startText = weekStart.toLocaleDateString(locale, { day: "numeric", month: "short" });
  const endText = weekEnd.toLocaleDateString(locale, { day: "numeric", month: "short" });
  return `${startText}–${endText}`;
}

export default function WeekViewTabs({
  tabKeys,
  activeKey,
  currentWeekKey,
  todayKey,
  language = "th",
  onSelectTab,
  onCloseTab,
  onAddTab,
  onReorderTabs,
  onSortTabs
}) {
  const [addingDate, setAddingDate] = useState(false);
  const [draggedKey, setDraggedKey] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";

  const handlePickWeek = (weekKey) => {
    if (!weekKey) return;
    onAddTab?.(weekKey);
    setAddingDate(false);
  };

  const canReorder = tabKeys.length > 1;

  return (
    <div className="activity-day-view-schedule-bar week-spine-schedule-bar" aria-live="polite">
      <div className="activity-day-view-tabs-row week-spine-tabs-split">
        <div className="week-spine-tabs-left" aria-hidden="true" />

        <div className="week-spine-tabs-right">
          <div className="activity-day-view-tabs" role="tablist" aria-label="แท็บสัปดาห์ที่เปิดอยู่">
          {tabKeys.map((key) => {
            const tabDate = fromDayTabKey(key);
            const [weekStart, weekEnd] = getYearWeekRange(tabDate);
            const weekNum = weekOfYear(weekStart);
            const isActive = key === activeKey;
            const isCurrentWeekTab = key === currentWeekKey;
            const isDragging = draggedKey === key;
            const dropClass = dropTarget?.key === key
              ? dropTarget.position === "after"
                ? " is-drop-after"
                : " is-drop-before"
              : "";
            const shortRange = formatWeekTabLabel(weekStart, weekEnd, locale);
            const fullLabel = `W${weekNum} · ${weekStart.toLocaleDateString(locale, { day: "numeric", month: "long" })} – ${weekEnd.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}`;

            return (
              <div
                key={key}
                draggable={canReorder}
                onDragStart={(event) => {
                  if (!canReorder) return;
                  setDraggedKey(key);
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", key);
                }}
                onDragOver={(event) => {
                  if (!draggedKey || draggedKey === key) return;
                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  const rect = event.currentTarget.getBoundingClientRect();
                  const position = event.clientX >= rect.left + rect.width / 2 ? "after" : "before";
                  setDropTarget((current) => (
                    current?.key === key && current?.position === position ? current : { key, position }
                  ));
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setDropTarget((current) => (current?.key === key ? null : current));
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const source = draggedKey || event.dataTransfer.getData("text/plain");
                  const position = dropTarget?.key === key ? dropTarget.position : "before";
                  if (source && source !== key) {
                    onReorderTabs?.(source, key, position);
                  }
                  setDraggedKey(null);
                  setDropTarget(null);
                }}
                onDragEnd={() => {
                  setDraggedKey(null);
                  setDropTarget(null);
                }}
                className={`activity-day-view-tab${isActive ? " is-active" : ""}${isCurrentWeekTab ? " is-today" : ""}${isDragging ? " is-dragging" : ""}${dropClass}`}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-current={isCurrentWeekTab ? "date" : undefined}
                  className="activity-day-view-tab-btn"
                  onClick={() => onSelectTab?.(key)}
                  title={`${fullLabel}${canReorder ? " · ลากเพื่อจัดลำดับแท็บ" : ""}`}
                >
                  {isCurrentWeekTab && <span className="activity-day-view-tab-dot" aria-hidden="true" />}
                  <span className="activity-day-view-tab-label">
                    W{weekNum} · {shortRange}
                  </span>
                </button>
                {tabKeys.length > 1 && (
                  <button
                    type="button"
                    className="activity-day-view-tab-close"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCloseTab?.(key);
                    }}
                    aria-label={`ปิดแท็บ W${weekNum} ${shortRange}`}
                    title="ปิดแท็บ"
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })}
          </div>

          <div className="activity-day-view-tab-tools">
            <div className="activity-day-view-tab-add-wrap">
              <button
                type="button"
                className={`activity-day-view-tab-add${addingDate ? " is-open" : ""}`}
                onClick={() => setAddingDate((open) => !open)}
                aria-expanded={addingDate}
                aria-label="เพิ่มแท็บสัปดาห์ใหม่"
                title="เพิ่มแท็บสัปดาห์ใหม่"
              >
                +
              </button>
              {addingDate && (
                <WeekTabDatePicker
                  initialDate={fromDayTabKey(activeKey || currentWeekKey)}
                  activeKey={activeKey}
                  currentWeekKey={currentWeekKey}
                  openTabKeys={tabKeys}
                  language={language}
                  onPickWeek={handlePickWeek}
                  onClose={() => setAddingDate(false)}
                />
              )}
            </div>

            {canReorder && (
              <button
                type="button"
                className="activity-day-view-tab-sort"
                onClick={() => onSortTabs?.()}
                aria-label="เรียงแท็บตามสัปดาห์"
                title="เรียงแท็บตามสัปดาห์"
              >
                ⇅
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
