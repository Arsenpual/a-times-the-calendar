import React, { useEffect, useRef, useState } from "react";
import { getYearWeekRange, weekOfYear } from "../../../shared/lib/date-utils.js";
import { weekNameKey } from "../hooks/use-week-names.js";
import WeekTabDatePicker from "./week-tab-date-picker.jsx";
import { fromDayTabKey, reorderDayTabKeys, toDayTabKey } from "./day-view-tabs.jsx";
import ActivityViewModeSwitch from "./activity-view-mode-switch.jsx";

export function toWeekTabKey(date) {
  const safe = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const [weekStart] = getYearWeekRange(safe);
  return toDayTabKey(weekStart);
}

export { reorderDayTabKeys as reorderWeekTabKeys };

function getWeekTabTitleSizeClass(text) {
  const len = String(text || "").trim().length;
  if (len <= 10) return "is-size-lg";
  if (len <= 18) return "is-size-md";
  return "is-size-sm";
}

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
  onSortTabs,
  weekNames = {},
  editingWeekKey = null,
  weekNameDraft = "",
  onStartEditingWeekName = null,
  onWeekNameDraftChange = null,
  onCommitWeekName = null,
  onCancelWeekNameEdit = null,
  allPlannersOpen = false,
  onToggleAllPlanners = null,
  onSelectAllPlanners = null,
  verticalWeeklyTimeline = false,
  onToggleVerticalWeeklyTimeline = null,
  onSelectWeeklyOrientation = null,
  showReminderChips = false,
  reminderChipsDisabled = false,
  reminderChipsDisabledReason = "",
  onToggleReminderChips = null,
  showAgendaPanel = true,
  onToggleAgendaPanel = null,
  showArchivePanel = false,
  archiveCount = null,
  onToggleArchivePanel = null,
  tagSearchOpen = false,
  onToggleTagSearch = null,
  viewMode = "week",
  onSelectViewMode = null,
  onSelectAppMode = null,
  lockedAppModes = [],
  cozyUnreadCount = 0,
  onOpenMoreMenu
}) {
  const [addingDate, setAddingDate] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [draggedKey, setDraggedKey] = useState(null);
  const [dropTarget, setDropTarget] = useState(null);
  const moreMenuRef = useRef(null);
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

  const handlePickWeek = (weekKey) => {
    if (!weekKey) return;
    onAddTab?.(weekKey);
    setAddingDate(false);
  };

  const canReorder = tabKeys.length > 1;

  return (
    <div className="activity-day-view-schedule-bar week-spine-schedule-bar" aria-live="polite">
      <div className="activity-day-view-tabs-row week-spine-tabs-split">
        <div className="activity-day-view-tabs-left-spacer week-spine-tabs-left">
          <ActivityViewModeSwitch
            viewMode={viewMode}
            onSelectViewMode={onSelectViewMode}
            verticalWeeklyTimeline={verticalWeeklyTimeline}
            onSelectWeeklyOrientation={onSelectWeeklyOrientation}
            allPlannersOpen={allPlannersOpen}
            onSelectAllPlanners={onSelectAllPlanners || onToggleAllPlanners}
            appMode="activity"
            onSelectAppMode={onSelectAppMode}
            lockedAppModes={lockedAppModes}
            cozyUnreadCount={cozyUnreadCount}
          />
        </div>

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
            const nameKey = weekNameKey(weekStart);
            const customName = String(weekNames?.[nameKey] || "").trim();
            const displayLabel = customName || `W${weekNum} · ${shortRange}`;
            const titleSizeClass = getWeekTabTitleSizeClass(displayLabel);
            const isEditingName = editingWeekKey === nameKey;
            const fullLabel = `W${weekNum} · ${weekStart.toLocaleDateString(locale, { day: "numeric", month: "long" })} – ${weekEnd.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" })}`;
            const canEditName = Boolean(onStartEditingWeekName);
            const tabTooltip = [
              customName ? `${customName} · ${fullLabel}` : fullLabel,
              isActive && canEditName ? "คลิกเพื่อเปลี่ยนชื่อสัปดาห์" : null,
              canReorder ? "ลากเพื่อจัดลำดับแท็บ" : null
            ].filter(Boolean).join(" · ");

            return (
              <div
                key={key}
                draggable={canReorder && !isEditingName}
                onDragStart={(event) => {
                  if (!canReorder || isEditingName) return;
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
                className={`activity-day-view-tab${isActive ? " is-active" : ""}${isCurrentWeekTab ? " is-today" : ""}${isDragging ? " is-dragging" : ""}${isEditingName ? " is-editing-name" : ""}${dropClass}`}
              >
                {isEditingName ? (
                  <input
                    type="text"
                    className={`activity-day-view-tab-name-input ${getWeekTabTitleSizeClass(weekNameDraft || displayLabel)}`}
                    value={weekNameDraft}
                    autoFocus
                    aria-label="ชื่อสัปดาห์"
                    draggable={false}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => onWeekNameDraftChange?.(event.target.value)}
                    onBlur={() => onCommitWeekName?.()}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key === "Enter") {
                        event.preventDefault();
                        event.currentTarget.blur();
                      } else if (event.key === "Escape") {
                        event.preventDefault();
                        onCancelWeekNameEdit?.();
                      }
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-current={isCurrentWeekTab ? "date" : undefined}
                    className={`activity-day-view-tab-btn ${titleSizeClass}`}
                    onClick={() => {
                      if (isActive && canEditName) {
                        onStartEditingWeekName(weekStart);
                        return;
                      }
                      onSelectTab?.(key);
                    }}
                    onDoubleClick={canEditName ? (event) => {
                      event.stopPropagation();
                      onStartEditingWeekName(weekStart);
                    } : undefined}
                    title={tabTooltip}
                  >
                    {isCurrentWeekTab && <span className="activity-day-view-tab-dot" aria-hidden="true" />}
                    <span className={`activity-day-view-tab-label ${titleSizeClass}`}>
                      {displayLabel}
                    </span>
                  </button>
                )}
                {tabKeys.length > 1 && (
                  <button
                    type="button"
                    className="activity-day-view-tab-close"
                    onClick={(event) => {
                      event.stopPropagation();
                      onCloseTab?.(key);
                    }}
                    aria-label={`ปิดแท็บ ${displayLabel}`}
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

        <div className="activity-day-view-schedule-bar-end week-spine-schedule-bar-end">
            <div ref={moreMenuRef} className="activity-day-view-schedule-bar-more-wrap">
              <button
                type="button"
                className={`activity-day-view-schedule-bar-more${moreMenuOpen ? " is-open" : ""}${(!verticalWeeklyTimeline && allPlannersOpen) || verticalWeeklyTimeline || (verticalWeeklyTimeline && !reminderChipsDisabled && showReminderChips) || tagSearchOpen ? " has-active" : ""}`}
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
                <div className="activity-day-view-schedule-bar-menu" role="menu" aria-label="ตัวเลือกมุมมองสัปดาห์">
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
                    {onToggleVerticalWeeklyTimeline && (
                      <button
                        type="button"
                        className={`activity-day-view-schedule-bar-icon-btn${verticalWeeklyTimeline ? " is-active" : ""}`}
                        onClick={() => onToggleVerticalWeeklyTimeline()}
                        aria-pressed={verticalWeeklyTimeline}
                        aria-label="Vertical Weekly Timeline"
                        title={verticalWeeklyTimeline ? "สลับกลับเป็น Horizontal Weekly Timeline" : "เปิด Vertical Weekly Timeline"}
                      >
                        <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="3" y="4" width="18" height="16" rx="2" />
                          {verticalWeeklyTimeline ? (
                            <path d="M9 4v16M15 4v16" />
                          ) : (
                            <path d="M3 9.5h18M3 14.5h18" />
                          )}
                        </svg>
                      </button>
                    )}
                    {onToggleReminderChips && (() => {
                      const isReminderDisabled = reminderChipsDisabled || !verticalWeeklyTimeline;
                      const isReminderActive = !isReminderDisabled && showReminderChips;
                      const disabledTitle = reminderChipsDisabled
                        ? (reminderChipsDisabledReason || "ต้องเข้าสู่ระบบเพื่อใช้งาน Reminder Mode")
                        : (!verticalWeeklyTimeline ? "แสดง Reminder บน Timeline (ใช้งานได้เฉพาะใน Vertical Weekly Timeline)" : "แสดง Reminder บน Timeline");
                      return (
                        <button
                          type="button"
                          disabled={isReminderDisabled}
                          aria-disabled={isReminderDisabled || undefined}
                          aria-pressed={isReminderActive}
                          aria-label="แสดง Reminder บน Timeline"
                          title={disabledTitle}
                          className={`activity-day-view-schedule-bar-icon-btn${isReminderActive ? " is-active" : ""}${isReminderDisabled ? " is-muted" : ""}`}
                          onClick={isReminderDisabled ? undefined : () => onToggleReminderChips()}
                        >
                          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9" fill={isReminderActive ? "currentColor" : "none"} />
                            <path d="M10 21h4" />
                          </svg>
                        </button>
                      );
                    })()}
                    <button
                      type="button"
                      disabled={verticalWeeklyTimeline}
                      aria-disabled={verticalWeeklyTimeline || undefined}
                      aria-pressed={verticalWeeklyTimeline ? false : allPlannersOpen}
                      aria-label="เปิด Planner ทั้งสัปดาห์"
                      title={verticalWeeklyTimeline ? "เปิด Planner ทั้งสัปดาห์ (ใช้งานได้เฉพาะใน Horizontal Weekly Timeline)" : "เปิด Planner ทั้งสัปดาห์"}
                      className={`activity-day-view-schedule-bar-icon-btn${!verticalWeeklyTimeline && allPlannersOpen ? " is-active" : ""}${verticalWeeklyTimeline ? " is-muted" : ""}`}
                      onClick={verticalWeeklyTimeline ? undefined : () => onToggleAllPlanners?.()}
                    >
                      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        {!verticalWeeklyTimeline && allPlannersOpen && (
                          <path d="M5 4h14a2 2 0 0 1 2 2v4H3V6a2 2 0 0 1 2-2Z" fill="currentColor" stroke="none" />
                        )}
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
