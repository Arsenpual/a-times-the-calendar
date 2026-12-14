import React, { useEffect, useMemo, useState } from "react";
import {
  formatTime,
  getWeekRange,
  getYearWeekRange,
  isSameDay,
  weekdayShortLabels
} from "../../../shared/lib/date-utils.js";
import { buildWeekSpineData } from "../lib/week-spine-data.js";
import WeekNameField from "./week-name-field.jsx";

function formatVisibleRange(start, end, language) {
  const locale = language === "th" ? "th-TH" : "en-US";
  const options = { day: "numeric", month: "short" };
  const startLabel = start.toLocaleDateString(locale, options);
  const endLabel = end.toLocaleDateString(locale, options);
  return startLabel === endLabel ? startLabel : `${startLabel} – ${endLabel}`;
}

export default function FourWeekOverview({
  calendarMode = "lonth",
  weeks: cycleWeeks = [],
  cycleStart,
  cycleEnd,
  focusedWeekDate,
  activities = [],
  categories = [],
  activityCategoryMap = {},
  lockedActivities,
  weekNames,
  editingWeekKey,
  weekNameDraft,
  onStartEditingWeekName,
  onWeekNameDraftChange,
  onCommitWeekName,
  onCancelWeekName,
  language = "th",
  onSelectWeek,
  onSelectDay,
  onNavigateCycle,
  onSelectLonthDate,
  onOpenWeekEditor,
  onOpenWeekView,
  onEditActivity,
  onAddActivity
}) {
  const isMonthMode = calendarMode === "month";
  const labels = weekdayShortLabels(language); // Starts with Sunday (อา, จ, อ, พ, พฤ, ศ, ส)
  const [focusedWeekStart] = getYearWeekRange(focusedWeekDate || cycleStart);

  const weeks = useMemo(() => cycleWeeks.map(({ start, end, days: providedDays }) => {
    const { timedSegments, allDayActivities } = buildWeekSpineData({
      activities,
      weekStart: start,
      weekEnd: end,
      activityCategoryMap,
      categories,
      lockedActivities
    });
    const days = !isMonthMode && Array.isArray(providedDays) && providedDays.length === 7
      ? providedDays
      : (() => {
          const [calendarWeekStart] = getWeekRange(start);
          return Array.from({ length: 7 }, (_, offset) => {
            const day = new Date(calendarWeekStart);
            day.setDate(day.getDate() + offset);
            return day;
          });
        })();
    return {
      start,
      end,
      visibleStart: isMonthMode && cycleStart ? cycleStart : start,
      visibleEnd: isMonthMode && cycleEnd ? cycleEnd : end,
      days,
      timedSegments,
      allDayActivities
    };
  }), [cycleWeeks, activities, activityCategoryMap, categories, lockedActivities, isMonthMode, cycleStart, cycleEnd]);

  const firstWeekday = !isMonthMode && weeks[0]?.days?.[0] ? weeks[0].days[0].getDay() : 0;
  const headerLabels = useMemo(
    () => labels.map((_, idx) => ({
      label: labels[(firstWeekday + idx) % 7],
      weekday: (firstWeekday + idx) % 7
    })),
    [labels, firstWeekday]
  );

  const [overflowDrawerOpen, setOverflowDrawerOpen] = useState(false);
  const cycleResetKey = `${calendarMode}:${cycleStart instanceof Date ? cycleStart.getTime() : ""}`;
  useEffect(() => {
    setOverflowDrawerOpen(false);
  }, [cycleResetKey]);

  const { primaryWeeks, overflowWeeks } = useMemo(() => {
    const targetWeekCount = isMonthMode ? 5 : 4;
    if (weeks.length === 0) return { primaryWeeks: [], overflowWeeks: [] };
    if (isMonthMode && weeks.length > targetWeekCount) {
      return {
        primaryWeeks: weeks.slice(0, targetWeekCount),
        overflowWeeks: weeks.slice(targetWeekCount)
      };
    }
    const result = [...weeks];
    while (result.length < targetWeekCount) {
      const prevWeek = result[result.length - 1];
      const lastDay = prevWeek.days[prevWeek.days.length - 1];
      const nextWeekStart = new Date(lastDay);
      nextWeekStart.setDate(nextWeekStart.getDate() + 1);
      nextWeekStart.setHours(0, 0, 0, 0);
      const days = Array.from({ length: 7 }, (_, offset) => {
        const day = new Date(nextWeekStart);
        day.setDate(day.getDate() + offset);
        return day;
      });
      result.push({
        start: nextWeekStart,
        end: days[6],
        visibleStart: prevWeek.visibleStart,
        visibleEnd: prevWeek.visibleEnd,
        days,
        timedSegments: [],
        allDayActivities: [],
        isOutsideCycleWeek: true
      });
    }
    return { primaryWeeks: result, overflowWeeks: [] };
  }, [weeks, isMonthMode]);

  const overflowDays = useMemo(() => {
    if (!isMonthMode || overflowWeeks.length === 0) return [];
    return overflowWeeks.flatMap((week) =>
      week.days.filter((day) => day >= week.visibleStart && day <= week.visibleEnd)
    );
  }, [isMonthMode, overflowWeeks]);

  const extraRangeLabel = overflowDays.length > 0
    ? formatVisibleRange(overflowDays[0], overflowDays[overflowDays.length - 1], language)
    : "";

  const renderWeekRow = (week, weekIndex, extraClassName = "") => (
    <section
      className={`week-spine-overview-week lonth-gcal-week-row${week.isOutsideCycleWeek ? " is-outside-cycle-week" : ""}${!week.isOutsideCycleWeek && isSameDay(week.start, focusedWeekStart) ? " is-focus-week" : ""}${extraClassName}`}
      key={week.start.toISOString()}
      aria-current={!week.isOutsideCycleWeek && isSameDay(week.start, focusedWeekStart) ? "true" : undefined}
      onDoubleClick={week.isOutsideCycleWeek ? undefined : () => onOpenWeekView?.(week.visibleStart, { start: week.visibleStart, end: week.visibleEnd })}
    >
      {!isMonthMode && (
      <header className="week-spine-overview-week-header lonth-gcal-week-header">
        {!week.isOutsideCycleWeek && (
          <>
            <button
              type="button"
              className="lonth-gcal-week-btn"
              onClick={(e) => { e.stopPropagation(); onSelectWeek?.(week.visibleStart); }}
              title="คลิกเพื่อเลือกสัปดาห์นี้"
            >
              <span className="lonth-gcal-week-tag">สัปดาห์ {weekIndex + 1}</span>
              <span className="lonth-gcal-week-dates">{formatVisibleRange(week.visibleStart, week.visibleEnd, language)}</span>
            </button>
            <WeekNameField
              className="week-spine-overview-week-name lonth-gcal-week-name"
              weekStart={week.start}
              weekNames={weekNames}
              editingWeekKey={editingWeekKey}
              weekNameDraft={weekNameDraft}
              onStartEditing={onStartEditingWeekName}
              onDraftChange={onWeekNameDraftChange}
              onCommit={onCommitWeekName}
              onCancel={onCancelWeekName}
            />
            <button
              type="button"
              className="week-spine-overview-fullscreen-btn lonth-gcal-fullscreen-btn"
              onClick={(e) => {
                e.stopPropagation();
                onOpenWeekEditor?.(week.visibleStart, { start: week.visibleStart, end: week.visibleEnd });
              }}
              aria-label={`เปิดและแก้ไขสัปดาห์ ${formatVisibleRange(week.visibleStart, week.visibleEnd, language)}`}
              title="เปิดสัปดาห์เพื่อแก้ไข"
            >
              ↗
            </button>
          </>
        )}
      </header>
      )}

      <div className="week-spine-overview-days lonth-gcal-days-row">
        {week.days.map((day) => {
          const isOutsideMonth = isMonthMode && (day < week.visibleStart || day > week.visibleEnd);
          const isOutsideCycle = !isMonthMode && (day < week.visibleStart || day > week.visibleEnd);
          const isOutsidePeriod = isOutsideCycle || isOutsideMonth;
          const isToday = isSameDay(day, new Date());

          // Timed activities
          const timedItems = week.timedSegments
            .filter((seg) => isSameDay(seg.day, day))
            .sort((a, b) => a.start - b.start);

          // All-day activities
          const nextDay = new Date(day);
          nextDay.setDate(nextDay.getDate() + 1);
          const allDayItems = week.allDayActivities.filter((item) => item.start < nextDay && item.end > day);

          // Combined list: all-day first, then timed
          const allEvents = [
            ...allDayItems.map((item) => ({
              id: item.calendarId || item.id,
              title: item.title,
              isAllDay: true,
              timeStr: "ทั้งวัน",
              color: item.color?.border || item.color?.bg || "#4285f4",
              raw: item.source || item
            })),
            ...timedItems.map((item) => ({
              id: item.calendarId || item.id,
              title: item.title,
              isAllDay: false,
              timeStr: formatTime(item.start, language),
              color: item.color?.border || item.color?.bg || "#4285f4",
              raw: item.source || item
            }))
          ];

          const maxDisplay = 3;
          const visibleEvents = allEvents.slice(0, maxDisplay);
          const overflowCount = allEvents.length - maxDisplay;

          return (
            <button
              type="button"
              disabled={isOutsidePeriod}
              className={`week-spine-overview-day lonth-gcal-day-cell${isOutsideCycle ? " is-outside-cycle" : ""}${isOutsideMonth ? " is-outside-month" : ""}${isToday ? " is-today" : ""}`}
              key={day.toISOString()}
              onClick={(e) => {
                e.stopPropagation();
                onSelectDay?.(day);
              }}
              aria-label={isOutsidePeriod ? (isMonthMode ? "อยู่นอกเดือนนี้" : "อยู่นอกขอบเขต Lonth") : `${labels[day.getDay()]} ${day.getDate()} (${allEvents.length} กิจกรรม)`}
            >
              <div className="lonth-gcal-day-top">
                {!isOutsidePeriod && day.getDate() === 1 && (
                  <span className="lonth-gcal-month-prefix">
                    {day.toLocaleDateString(language === "th" ? "th-TH" : "en-US", { month: "short" })}
                  </span>
                )}
                {!isOutsidePeriod && (
                  <span className={`lonth-gcal-day-num${isToday ? " is-today-badge" : ""}`}>
                    {day.getDate()}
                  </span>
                )}
              </div>

              {!isOutsidePeriod && allEvents.length > 0 && (
                <div className="lonth-gcal-events-wrap">
                  {visibleEvents.map((event) => (
                    <div
                      key={event.id}
                      className={`lonth-gcal-event-chip${event.isAllDay ? " is-all-day" : " is-timed"}`}
                      style={{
                        "--event-color": event.color,
                        backgroundColor: event.isAllDay ? event.color : undefined
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (onEditActivity && event.raw) {
                          onEditActivity(event.raw);
                        } else {
                          onSelectDay?.(day);
                        }
                      }}
                      title={`${event.isAllDay ? "[ทั้งวัน]" : event.timeStr} ${event.title}`}
                    >
                      {!event.isAllDay && <span className="lonth-gcal-event-dot" style={{ backgroundColor: event.color }} />}
                      {!event.isAllDay && <span className="lonth-gcal-event-time">{event.timeStr}</span>}
                      <span className="lonth-gcal-event-title">{event.title}</span>
                    </div>
                  ))}

                  {overflowCount > 0 && (
                    <span
                      className="lonth-gcal-more-link"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectDay?.(day);
                      }}
                    >
                      +{overflowCount} เพิ่มเติม
                    </span>
                  )}
                </div>
              )}

              {/* Hidden tabs for backward compatibility with tests */}
              <span className="week-spine-overview-tabs" aria-hidden="true" style={{ display: "none" }} />
            </button>
          );
        })}
      </div>
    </section>
  );

  return (
    <section
      className={`week-spine-four-week lonth-gcal-month-view${isMonthMode ? " is-standard-month" : ""}`}
      aria-label={isMonthMode ? "ปฏิทินแบบเดือน" : "ปฏิทิน Lonth แบบเดือน"}
    >
      <div className="week-spine-overview-cycle-nav" aria-label={isMonthMode ? "เปลี่ยนเดือน" : "เปลี่ยน Lonth"}>
        <button type="button" onClick={() => onNavigateCycle?.(-1)} aria-label={isMonthMode ? "เดือนก่อนหน้า" : "Lonth ก่อนหน้า"}>‹</button>
        <button type="button" onClick={() => onNavigateCycle?.(1)} aria-label={isMonthMode ? "เดือนถัดไป" : "Lonth ถัดไป"}>›</button>
      </div>

      {/* Weekday Header Bar (7 Columns: Sun - Sat) */}
      <div className="lonth-gcal-weekdays-bar" role="row" aria-hidden="true">
        {headerLabels.map(({ label, weekday }) => (
          <div key={label} className={`lonth-gcal-weekday-cell${weekday === 0 || weekday === 6 ? " is-weekend" : ""}`}>
            <span className="lonth-gcal-weekday-name">{label}</span>
          </div>
        ))}
      </div>

      {/* Calendar Grid (4 rows in Lonth, 5+1 drawer in Month) */}
      <div className="week-spine-four-week-grid lonth-gcal-grid">
        {primaryWeeks.map((week, weekIndex) => renderWeekRow(week, weekIndex))}

        {isMonthMode && (
          <div className={`month-overflow-drawer${overflowWeeks.length === 0 ? " is-empty" : ""}${overflowDrawerOpen ? " is-open" : ""}`}>
            {overflowWeeks.length > 0 ? (
              <>
                <button
                  type="button"
                  className="month-overflow-drawer-toggle"
                  onClick={() => setOverflowDrawerOpen((open) => !open)}
                  aria-expanded={overflowDrawerOpen}
                  aria-controls="month-overflow-drawer-panel"
                >
                  <span className="month-overflow-drawer-badge">+{overflowDays.length}</span>
                  <span className="month-overflow-drawer-label">
                    {overflowDrawerOpen
                      ? `ซ่อนวันเพิ่มเติม (${extraRangeLabel})`
                      : `วันเพิ่มเติมอีก ${overflowDays.length} วัน (${extraRangeLabel})`}
                  </span>
                  <span className="month-overflow-drawer-chevron" aria-hidden="true">
                    {overflowDrawerOpen ? "▴" : "▾"}
                  </span>
                </button>

                {overflowDrawerOpen && (
                  <div id="month-overflow-drawer-panel" className="month-overflow-drawer-panel">
                    {overflowWeeks.map((week, idx) => renderWeekRow(week, primaryWeeks.length + idx, " is-overflow-week"))}
                  </div>
                )}
              </>
            ) : (
              <div className="month-overflow-drawer-placeholder" aria-hidden="true" />
            )}
          </div>
        )}
      </div>
    </section>
  );
}
