import React, { useEffect, useMemo, useState } from "react";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import { isCozyDeskLocalhostAllowed } from "../../../shared/lib/cozy-availability.js";
import { formatTime } from "../../../shared/lib/date-utils.js";
import {
  buildActivityDashboardMetrics,
  formatDurationCompact
} from "../lib/activity-dashboard-metrics.js";
import DashboardCozyPanel, {
  extractSleepMinutes,
  formatSleepMinutesShort
} from "./dashboard-cozy-panel.jsx";
import "../styles/dashboard-mode.css";
import "../styles/dashboard-mini-calendar.css";

export default function DashboardMode({
  activities = [],
  categories = [],
  activityCategoryMap = {},
  lockedActivities = {},
  loading = false,
  cursorDate = new Date(),
  onNavigateWeek = null,
  onGoToday = null,
  onOpenAddActivity = null,
  onEditActivity = null,
  onOpenDayInActivity = null,
  onSelectMode = null,
  lockedModes = [],
  unreadCount = 0,
  darkMode = false,
  onToggleDarkMode = null,
  onSyncGoogleCalendar = null,
  onOpenSettings = null,
  miniCalendarSlot = null,
  sleepLogs = [],
  reminderBridge = null,
  isGuest = false
}) {
  const cozyAllowed = isCozyDeskLocalhostAllowed();
  const [now, setNow] = useState(() => new Date());
  const [selectedDayIndex, setSelectedDayIndex] = useState(() => new Date().getDay());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const metrics = useMemo(
    () =>
      buildActivityDashboardMetrics({
        activities,
        categories,
        activityCategoryMap,
        lockedActivities,
        anchorDate: cursorDate,
        now
      }),
    [activities, categories, activityCategoryMap, lockedActivities, cursorDate, now]
  );

  useEffect(() => {
    const cursorIdx = metrics.days.findIndex(
      (d) =>
        d.date.getFullYear() === cursorDate.getFullYear() &&
        d.date.getMonth() === cursorDate.getMonth() &&
        d.date.getDate() === cursorDate.getDate()
    );
    if (cursorIdx >= 0) {
      setSelectedDayIndex(cursorIdx);
      return;
    }
    const todayIdx = metrics.days.findIndex((d) => d.isToday);
    if (todayIdx >= 0) setSelectedDayIndex(todayIdx);
  }, [metrics.weekStart.getTime(), cursorDate.getTime()]);

  const selectedDay = metrics.days[selectedDayIndex] || metrics.days[0];

  const clock = useMemo(() => {
    const dateText = new Intl.DateTimeFormat("th-TH", {
      weekday: "short",
      day: "numeric",
      month: "short"
    }).format(now);
    const timeText = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(now);
    return { dateText, timeText };
  }, [now]);

  const latestSleepMinutes = useMemo(() => {
    const first = Array.isArray(sleepLogs) ? sleepLogs[0] : null;
    return extractSleepMinutes(first);
  }, [sleepLogs]);

  const reminderSummary = useMemo(() => {
    const all = Array.isArray(reminderBridge?.reminders) ? reminderBridge.reminders : [];
    const due = Array.isArray(reminderBridge?.dueReminders) ? reminderBridge.dueReminders : [];
    const active = all.filter((r) => !r.completedAt && r.enabled).length;
    return { active, due: due.length };
  }, [reminderBridge]);

  const selectedDayTitle = useMemo(() => {
    if (!selectedDay?.date) return "";
    return new Intl.DateTimeFormat("th-TH", {
      weekday: "long",
      day: "numeric",
      month: "short"
    }).format(selectedDay.date);
  }, [selectedDay]);

  return (
    <div className={`dash-hybrid${darkMode ? " is-dark" : ""}`}>
      {/* LEFT ZONE: ANALYTICAL DASHBOARD (Activity Mode + Cozy Desk) */}
      <main
        className="db-main-pane db-scroll"
        aria-label={cozyAllowed ? "Dashboard · Activity & Cozy Desk" : "Dashboard · Activity & Reminder"}
      >
        <header className="db-masthead">
          <div className="db-masthead-left">
            <BrandWordmark className="db-brand" />
            <div className="db-masthead-clock" aria-label="วันและเวลาปัจจุบัน">
              <time dateTime={now.toISOString()}>{clock.timeText}</time>
              <span>{clock.dateText}</span>
            </div>
          </div>

          <div className="db-masthead-right">
            <nav className="db-mode-tabs" aria-label="สลับโหมดหลัก">
              {[
                { id: "dashboard", label: "Dashboard" },
                { id: "activity", label: "Activity" },
                { id: "reminder", label: "Reminder" },
                ...(cozyAllowed ? [{ id: "cozy", label: "Cozy Desk" }] : [])
              ].map((item) => {
                const isActive = item.id === "dashboard";
                const isLocked = lockedModes.includes(item.id);
                const showUnread = !isLocked && item.id === "cozy" && unreadCount > 0;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`db-mode-tab${isActive ? " is-active" : ""}${isLocked ? " is-locked" : ""}`}
                    aria-current={isActive ? "page" : undefined}
                    aria-disabled={isLocked || undefined}
                    onClick={() => onSelectMode?.(item.id)}
                  >
                    <span>{item.label}</span>
                    {showUnread && <span className="db-mode-dot">{unreadCount > 99 ? "99+" : unreadCount}</span>}
                  </button>
                );
              })}
            </nav>
            {onOpenSettings && (
              <button type="button" className="db-tool-btn" onClick={onOpenSettings} title="การตั้งค่า" aria-label="การตั้งค่า">
                ⚙
              </button>
            )}
            {onToggleDarkMode && (
              <button
                type="button"
                className="db-tool-btn"
                onClick={onToggleDarkMode}
                title={darkMode ? "โหมดสว่าง" : "โหมดมืด"}
                aria-label={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              >
                {darkMode ? "☀" : "☾"}
              </button>
            )}
          </div>
        </header>

        {/* KPI RIBBON */}
        <section className="db-kpi-row" aria-label="ตัวชี้วัดหลัก">
          <div className="db-kpi-card is-accent">
            <span className="db-kpi-label">สัปดาห์นี้ (Activity)</span>
            <strong className="db-kpi-value">{metrics.weekTotalHours.toFixed(1)} ชม.</strong>
            <span className="db-kpi-sub">{metrics.weekEventCount} กิจกรรม · เฉลี่ย {formatDurationCompact(metrics.dailyAvgHours)}/วัน</span>
          </div>
          <div className="db-kpi-card">
            <span className="db-kpi-label">วันนี้</span>
            <strong className="db-kpi-value">{metrics.todayCount} รายการ</strong>
            <span className="db-kpi-sub">รวมเวลา {formatDurationCompact(metrics.todayHours)}</span>
          </div>
          {cozyAllowed && (
            <div className="db-kpi-card">
              <span className="db-kpi-label">การนอนล่าสุด (Cozy)</span>
              <strong className="db-kpi-value">{isGuest ? "–" : formatSleepMinutesShort(latestSleepMinutes)}</strong>
              <span className="db-kpi-sub">{unreadCount > 0 ? `ข้อความใหม่ ${unreadCount}` : "Cozy Desk"}</span>
            </div>
          )}
          <div className="db-kpi-card">
            <span className="db-kpi-label">Reminder เปิดอยู่</span>
            <strong className="db-kpi-value">{isGuest ? "–" : reminderSummary.active}</strong>
            <span className="db-kpi-sub">
              {isGuest ? "เข้าสู่ระบบเพื่อใช้งาน" : `ถึงกำหนดตอนนี้ ${reminderSummary.due} รายการ`}
            </span>
          </div>
        </section>

        {/* ACTIVITY MODE DASHBOARD SECTION */}
        <section className="db-activity-grid" aria-label="Activity Mode Dashboard">
          <div className="db-activity-left">
            {/* 7-Day Week Spine Chart */}
            <article className="db-panel db-week-panel">
              {onNavigateWeek && (
                <>
                  <button
                    type="button"
                    className="db-side-arrow is-prev"
                    onClick={() => onNavigateWeek(-1)}
                    aria-label="สัปดาห์ก่อนหน้า"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    className="db-side-arrow is-next"
                    onClick={() => onNavigateWeek(1)}
                    aria-label="สัปดาห์ถัดไป"
                  >
                    ›
                  </button>
                </>
              )}
              <div className="db-panel-head">
                <div className="db-panel-title-group">
                  <h2 className="db-panel-title">Activity · สัปดาห์นี้</h2>
                  <span className="db-panel-meta">{metrics.weekLabel}</span>
                </div>
                <div className="db-panel-actions">
                  {onGoToday && (
                    <button type="button" className="db-btn" onClick={onGoToday}>
                      วันนี้
                    </button>
                  )}
                  {onSyncGoogleCalendar && (
                    <button type="button" className="db-btn" onClick={onSyncGoogleCalendar} disabled={loading}>
                      {loading ? "กำลังซิงก์..." : "ซิงก์"}
                    </button>
                  )}
                  <button type="button" className="db-btn" onClick={() => onSelectMode?.("activity")}>
                    เปิดเต็มจอ →
                  </button>
                </div>
              </div>

              <div className="db-week-bars" role="group" aria-label="กราฟชั่วโมง 7 วัน">
                {metrics.days.map((day) => {
                  const isSelected = day.index === selectedDayIndex;
                  const pct = day.totalHours > 0
                    ? Math.max(12, Math.round((day.totalHours / metrics.maxDayHours) * 100))
                    : 6;
                  return (
                    <button
                      key={day.key}
                      type="button"
                      className={`db-week-bar-btn${isSelected ? " is-selected" : ""}${day.isToday ? " is-today" : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedDayIndex(day.index)}
                    >
                      <span className="db-week-bar-hrs">{day.totalHours > 0 ? day.totalHours.toFixed(1) : "–"}</span>
                      <span className="db-week-bar-track" aria-hidden="true">
                        <span className="db-week-bar-fill" style={{ height: `${pct}%` }} />
                      </span>
                      <span className="db-week-bar-lbl">{day.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </article>

            {/* Selected Day Timeline */}
            <article className="db-panel">
              <div className="db-panel-head">
                <div className="db-panel-title-group">
                  <h2 className="db-panel-title">{selectedDayTitle}</h2>
                  <span className="db-panel-meta">{formatDurationCompact(selectedDay?.totalHours || 0)}</span>
                </div>
                <div className="db-panel-actions">
                  {onOpenAddActivity && selectedDay?.date && (
                    <button type="button" className="db-btn is-primary" onClick={() => onOpenAddActivity(selectedDay.date)}>
                      + เพิ่มกิจกรรม
                    </button>
                  )}
                  {onOpenDayInActivity && selectedDay?.date && (
                    <button type="button" className="db-btn" onClick={() => onOpenDayInActivity(selectedDay.date)}>
                      มุมมองวัน →
                    </button>
                  )}
                </div>
              </div>

              {selectedDay?.segments?.length > 0 ? (
                <ul className="db-day-list db-scroll">
                  {selectedDay.segments.map((seg) => {
                    const durHrs = (seg.end.getTime() - seg.start.getTime()) / 3_600_000;
                    return (
                      <li key={seg.segmentId}>
                        <button type="button" className="db-day-item" onClick={() => onEditActivity?.(seg.source)}>
                          <span className="db-day-stripe" aria-hidden="true" />
                          <time className="db-day-time">
                            {formatTime(seg.start)}–{formatTime(seg.end)}
                          </time>
                          <span className="db-day-title">
                            {seg.isLocked ? "🔒 " : ""}
                            {seg.title}
                          </span>
                          <span className="db-day-dur">{formatDurationCompact(durHrs)}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="db-empty-inline">
                  ยังไม่มีกิจกรรมในวัน{selectedDay?.fullLabel?.replace(/^วัน/, "")}
                </div>
              )}
            </article>
          </div>

          <div className="db-activity-right">
            {/* Native Mini Calendar (Month + Cycle / Year) */}
            {miniCalendarSlot}

            {/* Category Breakdown */}
            <article className="db-panel">
              <div className="db-panel-head">
                <h2 className="db-panel-title">สัดส่วนตามหมวดหมู่</h2>
                <span className="db-panel-meta">{metrics.categoryBreakdown.length} หมวด</span>
              </div>
              {metrics.categoryBreakdown.length > 0 ? (
                <ul className="db-cat-list">
                  {metrics.categoryBreakdown.slice(0, 4).map((cat) => (
                    <li key={cat.id} className="db-cat-row">
                      <div className="db-cat-top">
                        <strong>{cat.name}</strong>
                        <span>{formatDurationCompact(cat.hours)} · {cat.percent}%</span>
                      </div>
                      <div className="db-cat-track" aria-hidden="true">
                        <div className="db-cat-fill" style={{ width: `${Math.max(4, cat.percent)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="db-empty-inline">ยังไม่มีข้อมูลหมวดหมู่ในสัปดาห์นี้</div>
              )}
            </article>
          </div>
        </section>

        {/* COZY DESK DASHBOARD SECTION (Localhost only) */}
        {cozyAllowed && (
          <DashboardCozyPanel
            sleepLogs={sleepLogs}
            unreadCount={unreadCount}
            isGuest={isGuest}
            onOpenCozyDesk={() => onSelectMode?.("cozy")}
          />
        )}
      </main>
    </div>
  );
}
