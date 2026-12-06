import React, { useEffect, useRef, useState } from "react";
import { toDateInputValue, weekdayShortLabels } from "../../../shared/lib/date-utils.js";
import DayTabDatePicker from "./day-tab-date-picker.jsx";

export function toDayTabKey(date) {
  const safe = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  return toDateInputValue(safe);
}

export function fromDayTabKey(key) {
  const [year, month, day] = String(key).split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1);
}

export function reorderDayTabKeys(keys, sourceKey, targetKey, position = "before") {
  if (!sourceKey || !targetKey || sourceKey === targetKey) return keys;
  const fromIdx = keys.indexOf(sourceKey);
  if (fromIdx === -1 || !keys.includes(targetKey)) return keys;
  const next = keys.filter((item) => item !== sourceKey);
  const targetIdx = next.indexOf(targetKey);
  const insertAt = position === "after" ? targetIdx + 1 : targetIdx;
  next.splice(insertAt, 0, sourceKey);
  return next;
}

export default function DayViewTabs({
  barRef = null,
  tabKeys,
  activeKey,
  todayKey,
  language = "th",
  showZoomIndicator = false,
  zoomLabel = "",
  isExternalLinkDrag = false,
  onSelectTab,
  onCloseTab,
  onAddTab,
  onReorderTabs,
  onSortTabs
}) {
  const [addingDate, setAddingDate] = useState(false);
  const [draggedKey, setDraggedKey] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [linkHoverKey, setLinkHoverKey] = useState(null);
  const linkHoverTimerRef = useRef(null);
  const weekdayLabels = weekdayShortLabels(language);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";

  const clearLinkHover = () => {
    if (linkHoverTimerRef.current) {
      window.clearTimeout(linkHoverTimerRef.current);
      linkHoverTimerRef.current = null;
    }
    setLinkHoverKey(null);
  };

  useEffect(() => {
    if (!isExternalLinkDrag) clearLinkHover();
    return () => {
      if (linkHoverTimerRef.current) {
        window.clearTimeout(linkHoverTimerRef.current);
        linkHoverTimerRef.current = null;
      }
    };
  }, [isExternalLinkDrag]);

  const handlePickDate = (key) => {
    if (!key) return;
    onAddTab?.(key);
    setAddingDate(false);
  };

  const canReorder = tabKeys.length > 1;

  return (
    <div ref={barRef} className="activity-day-view-schedule-bar" aria-live="polite">
      <div className="activity-day-view-tabs-row">
        <div className="activity-day-view-tabs" role="tablist" aria-label="แท็บวันที่เปิดอยู่">
          {tabKeys.map((key) => {
          const tabDate = fromDayTabKey(key);
          const isActive = key === activeKey;
          const isTodayTab = key === todayKey;
          const isDragging = draggedKey === key;
          const dropClass = dropTarget?.key === key
            ? dropTarget.position === "after"
              ? " is-drop-after"
              : " is-drop-before"
            : "";
          const shortWeekday = weekdayLabels[tabDate.getDay()];
          const shortMonth = tabDate.toLocaleDateString(locale, { month: "short" });
          const fullLabel = tabDate.toLocaleDateString(locale, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
          });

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
                if (isExternalLinkDrag && !draggedKey) {
                  event.preventDefault();
                  event.stopPropagation();
                  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
                  if (key !== activeKey && linkHoverKey !== key) {
                    if (linkHoverTimerRef.current) window.clearTimeout(linkHoverTimerRef.current);
                    setLinkHoverKey(key);
                    linkHoverTimerRef.current = window.setTimeout(() => {
                      linkHoverTimerRef.current = null;
                      onSelectTab?.(key);
                      setLinkHoverKey(null);
                    }, 260);
                  }
                  return;
                }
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
                  if (linkHoverKey === key) clearLinkHover();
                  setDropTarget((current) => (current?.key === key ? null : current));
                }
              }}
              onDrop={(event) => {
                if (isExternalLinkDrag && !draggedKey) {
                  event.preventDefault();
                  event.stopPropagation();
                  clearLinkHover();
                  if (key !== activeKey) onSelectTab?.(key);
                  return;
                }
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
              className={`activity-day-view-tab${isActive ? " is-active" : ""}${isTodayTab ? " is-today" : ""}${isDragging ? " is-dragging" : ""}${linkHoverKey === key ? " is-link-hover" : ""}${dropClass}`}
            >
              <button
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-current={isTodayTab ? "date" : undefined}
                className="activity-day-view-tab-btn"
                onClick={() => onSelectTab?.(key)}
                title={`${fullLabel}${canReorder ? " · ลากเพื่อจัดลำดับแท็บ" : ""}`}
              >
                {isTodayTab && <span className="activity-day-view-tab-dot" aria-hidden="true" />}
                <span className="activity-day-view-tab-label">
                  {shortWeekday} {tabDate.getDate()} {shortMonth}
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
                  aria-label={`ปิดแท็บ ${shortWeekday} ${tabDate.getDate()} ${shortMonth}`}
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
              aria-label="เพิ่มแท็บวันใหม่"
              title="เพิ่มแท็บวันใหม่"
            >
              +
            </button>
            {addingDate && (
              <DayTabDatePicker
                initialDate={fromDayTabKey(activeKey || todayKey)}
                todayKey={todayKey}
                openTabKeys={tabKeys}
                language={language}
                onPickDate={handlePickDate}
                onClose={() => setAddingDate(false)}
              />
            )}
          </div>

          {canReorder && (
            <button
              type="button"
              className="activity-day-view-tab-sort"
              onClick={() => onSortTabs?.()}
              aria-label="เรียงแท็บตามวันที่"
              title="เรียงแท็บตามวันที่"
            >
              ⇅
            </button>
          )}
        </div>
      </div>

      {showZoomIndicator && (
        <span className="activity-day-view-zoom-indicator" role="status">
          {zoomLabel}
        </span>
      )}
    </div>
  );
}
