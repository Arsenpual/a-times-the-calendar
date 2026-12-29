import React, { useEffect, useRef, useState } from "react";
import { toDateInputValue, weekdayShortLabels } from "../../../shared/lib/date-utils.js";
import DayTabDatePicker from "./day-tab-date-picker.jsx";
import ActivityViewModeSwitch from "./activity-view-mode-switch.jsx";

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
  onSortTabs,
  showReminderChips = false,
  reminderChipsDisabled = false,
  onToggleReminderChips = null,
  showAgendaPanel = true,
  onToggleAgendaPanel = null,
  showArchivePanel = false,
  archiveCount = null,
  onToggleArchivePanel = null,
  tagSearchOpen = false,
  onToggleTagSearch = null,
  viewMode = "day",
  onSelectViewMode = null,
  verticalWeeklyTimeline = true,
  onSelectWeeklyOrientation = null,
  allPlannersOpen = false,
  onSelectAllPlanners = null,
  onSelectAppMode = null,
  lockedAppModes = [],
  cozyUnreadCount = 0,
  onOpenMoreMenu
}) {
  const [addingDate, setAddingDate] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [draggedKey, setDraggedKey] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const [linkHoverKey, setLinkHoverKey] = useState(null);
  const linkHoverTimerRef = useRef(null);
  const moreMenuRef = useRef(null);
  const weekdayLabels = weekdayShortLabels(language);
  const locale = language === "th" ? "th-TH-u-ca-gregory" : "en-US";

  useEffect(() => {
    if (!moreMenuOpen) return undefined;
    const handlePointerDown = (event) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target)) {
        setMoreMenuOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setMoreMenuOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [moreMenuOpen]);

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
      <div className="activity-day-view-tabs-row activity-day-view-tabs-split">
        <div className="activity-day-view-tabs-left-spacer">
          <ActivityViewModeSwitch
            viewMode={viewMode}
            onSelectViewMode={onSelectViewMode}
            verticalWeeklyTimeline={verticalWeeklyTimeline}
            onSelectWeeklyOrientation={onSelectWeeklyOrientation}
            allPlannersOpen={allPlannersOpen}
            onSelectAllPlanners={onSelectAllPlanners}
            appMode="activity"
            onSelectAppMode={onSelectAppMode}
            lockedAppModes={lockedAppModes}
            cozyUnreadCount={cozyUnreadCount}
          />
        </div>

        <div className="activity-day-view-tabs-right">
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

        <div className="activity-day-view-schedule-bar-end">
        {showZoomIndicator && (
          <span className="activity-day-view-zoom-indicator" role="status">
            {zoomLabel}
          </span>
        )}
        <div ref={moreMenuRef} className="activity-day-view-schedule-bar-more-wrap">
          <button
            type="button"
            className={`activity-day-view-schedule-bar-more${moreMenuOpen ? " is-open" : ""}${showReminderChips || tagSearchOpen ? " has-active" : ""}`}
            onClick={() => {
              setMoreMenuOpen((prev) => !prev);
              onOpenMoreMenu?.();
            }}
            aria-haspopup="menu"
            aria-expanded={moreMenuOpen}
            aria-label="ตัวเลือกเพิ่มเติม"
            title="ตัวเลือกเพิ่มเติม"
          >
            <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
              <circle cx="8" cy="3" r="1.35" />
              <circle cx="8" cy="8" r="1.35" />
              <circle cx="8" cy="13" r="1.35" />
            </svg>
          </button>
          {moreMenuOpen && (
            <div className="activity-day-view-schedule-bar-menu" role="menu" aria-label="ตัวเลือก Timeline">
              <div className="activity-day-view-schedule-bar-menu-icons" role="group" aria-label="การจัดวางหน้าจอ">
                {onToggleAgendaPanel && (
                  <button
                    type="button"
                    className={`activity-day-view-schedule-bar-icon-btn${showAgendaPanel ? " is-active" : ""}`}
                    onClick={() => onToggleAgendaPanel()}
                    aria-pressed={showAgendaPanel}
                    aria-label={showAgendaPanel ? "ซ่อนคอลัมน์กำหนดการซ้าย" : "แสดงคอลัมน์กำหนดการซ้าย"}
                    title={showAgendaPanel ? "ซ่อนคอลัมน์กำหนดการซ้าย" : "แสดงคอลัมน์กำหนดการซ้าย"}
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {showAgendaPanel && (
                        <path d="M5 4h4v16H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" fill="currentColor" stroke="none" />
                      )}
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M9 4v16" />
                    </svg>
                  </button>
                )}
                {onToggleArchivePanel && (
                  <button
                    type="button"
                    className={`activity-day-view-schedule-bar-icon-btn${showArchivePanel ? " is-active" : ""}`}
                    onClick={() => onToggleArchivePanel()}
                    aria-pressed={showArchivePanel}
                    aria-label={showArchivePanel ? "ซ่อนคอลัมน์คลังขวา" : "แสดงคอลัมน์คลังขวา"}
                    title={typeof archiveCount === "number"
                      ? `${showArchivePanel ? "ซ่อน" : "แสดง"}คลัง (${archiveCount})`
                      : (showArchivePanel ? "ซ่อนคอลัมน์คลังขวา" : "แสดงคอลัมน์คลังขวา")}
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {showArchivePanel && (
                        <path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4V4Z" fill="currentColor" stroke="none" />
                      )}
                      <rect x="3" y="4" width="18" height="16" rx="2" />
                      <path d="M15 4v16" />
                    </svg>
                  </button>
                )}
                {onToggleTagSearch && (
                  <button
                    type="button"
                    className={`activity-day-view-schedule-bar-icon-btn${tagSearchOpen ? " is-active" : ""}`}
                    aria-pressed={tagSearchOpen}
                    aria-label="ค้นหาด้วย tag"
                    title="ค้นหาด้วย tag"
                    onClick={() => {
                      onToggleTagSearch();
                      setMoreMenuOpen(false);
                    }}
                  >
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <circle cx="10.5" cy="10.5" r="6.5" fill={tagSearchOpen ? "currentColor" : "none"} fillOpacity={tagSearchOpen ? "0.28" : undefined} />
                      <path d="m16 16 4.5 4.5" />
                    </svg>
                  </button>
                )}
              </div>
              <div className="activity-day-view-schedule-bar-menu-icons is-secondary" role="group" aria-label="เครื่องมือเพิ่มเติม">
                <button
                  type="button"
                  className="activity-day-view-schedule-bar-icon-btn is-muted"
                  disabled
                  aria-disabled="true"
                  aria-label="Vertical Weekly Timeline (ใช้งานได้เฉพาะในมุมมอง 7 วัน)"
                  title="Vertical Weekly Timeline (ใช้งานได้เฉพาะในมุมมอง 7 วัน)"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M9 4v16M15 4v16" />
                  </svg>
                </button>
                <button
                  type="button"
                  disabled={reminderChipsDisabled}
                  aria-disabled={reminderChipsDisabled || undefined}
                  aria-pressed={reminderChipsDisabled ? false : showReminderChips}
                  aria-label="แสดง Reminder บน Timeline"
                  title={reminderChipsDisabled ? "ต้องเข้าสู่ระบบเพื่อใช้งาน Reminder Mode" : "แสดง Reminder บน Timeline"}
                  className={`activity-day-view-schedule-bar-icon-btn${!reminderChipsDisabled && showReminderChips ? " is-active" : ""}${reminderChipsDisabled ? " is-muted" : ""}`}
                  onClick={() => {
                    if (reminderChipsDisabled) return;
                    onToggleReminderChips?.();
                  }}
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" fill={!reminderChipsDisabled && showReminderChips ? "currentColor" : "none"} />
                    <path d="M10 21h4" />
                  </svg>
                </button>
                <button
                  type="button"
                  disabled
                  aria-disabled="true"
                  aria-label="เปิด Planner ทั้งสัปดาห์ (ใช้งานได้เฉพาะในมุมมอง 7 วัน)"
                  title="เปิด Planner ทั้งสัปดาห์ (ใช้งานได้เฉพาะในมุมมอง 7 วัน)"
                  className="activity-day-view-schedule-bar-icon-btn is-muted"
                >
                  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="2" />
                    <path d="M3 10h18M9 4v16" />
                  </svg>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
      </div>
    </div>
  );
}
