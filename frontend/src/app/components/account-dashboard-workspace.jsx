import React, { useMemo, useState } from "react";
import DashboardMode from "../../features/dashboard/components/dashboard-mode.jsx";
import DayTabDatePicker from "../../features/activity/components/day-tab-date-picker.jsx";
import CycleYearDatePicker from "../../features/activity/components/cycle-year-date-picker.jsx";
import { loadLocalSleepLogs } from "@cozy-desk";
import { isCozyDeskLocalhostAllowed } from "../../shared/lib/cozy-availability.js";
import { createCalendarDate, getWeekRange, toDateInputValue } from "../../shared/lib/date-utils.js";

function parseYmdDateKey(dateKey) {
  const match = /^(\d+)-(\d{1,2})-(\d{1,2})$/.exec(String(dateKey || "").trim());
  if (!match) return null;
  return createCalendarDate(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export default function AccountDashboardWorkspace({
  firebaseUser,
  isGuestShareMode,
  effectiveTimelineActivities,
  effectiveTimelineCategories,
  effectiveTimelineCategoryMap,
  effectiveLockedActivities,
  sharedActivityStatus,
  loading,
  cursorDate,
  navigateWeek,
  goToday,
  openAddActivity,
  isUnsavedSharedTarget,
  notifySaveSharedRequired,
  openEditActivity,
  selectDayDate,
  setWeekSpineView,
  setMode,
  handleSelectAppMode,
  telegramChat,
  darkMode,
  toggleDarkMode,
  handleManualCalendarSync,
  setSettingsOpen,
  reminderBridge = null
}) {
  const [calendarType, setCalendarType] = useState("standard");

  const today = useMemo(() => new Date(), []);
  const todayKey = useMemo(() => toDateInputValue(today), [today]);
  const cozyAllowed = isCozyDeskLocalhostAllowed();
  const sleepLogs = useMemo(
    () => (cozyAllowed && firebaseUser ? loadLocalSleepLogs() : []),
    [cozyAllowed, firebaseUser]
  );

  const highlightedWeekDays = useMemo(() => {
    const [weekStart] = getWeekRange(cursorDate || today);
    return Array.from({ length: 7 }, (_, index) => {
      const d = new Date(weekStart);
      d.setDate(weekStart.getDate() + index);
      return d;
    });
  }, [cursorDate, today]);

  if (!firebaseUser && !isGuestShareMode) return null;

  const miniCalendarSlot = (
    <article className="db-panel db-panel--calendar" aria-label="ปฏิทินเลือกวัน">
      <div className="activity-day-view-agenda-calendar-body">
        <div className="activity-day-view-agenda-calendar-inner">
          <div className="activity-day-view-agenda-calendar-switch" role="group" aria-label="รูปแบบปฏิทินเลือกวัน">
            <button
              type="button"
              className={`activity-day-view-agenda-calendar-switch-btn${calendarType === "standard" ? " is-active" : ""}`}
              aria-pressed={calendarType === "standard"}
              onClick={() => setCalendarType("standard")}
            >
              ปฏิทินปกติ
            </button>
            <button
              type="button"
              className={`activity-day-view-agenda-calendar-switch-btn${calendarType === "cycle" ? " is-active" : ""}`}
              aria-pressed={calendarType === "cycle"}
              onClick={() => setCalendarType("cycle")}
            >
              Cycle / Year
            </button>
          </div>
          {calendarType === "cycle" ? (
            <CycleYearDatePicker
              inline
              selectedDate={cursorDate}
              highlightedWeekDays={highlightedWeekDays}
              today={today}
              language="th"
              onPickDate={(pickedDate) => {
                if (pickedDate instanceof Date && !Number.isNaN(pickedDate.getTime())) {
                  selectDayDate(pickedDate);
                }
              }}
            />
          ) : (
            <DayTabDatePicker
              inline
              initialDate={cursorDate}
              highlightedWeekDays={highlightedWeekDays}
              todayKey={todayKey}
              language="th"
              ariaLabel="เลือกวันที่ในปฏิทิน"
              onPickDate={(dateKey) => {
                const parsed = parseYmdDateKey(dateKey);
                if (parsed) selectDayDate(parsed);
              }}
            />
          )}
        </div>
      </div>
    </article>
  );

  return (
    <DashboardMode
      activities={effectiveTimelineActivities}
      categories={effectiveTimelineCategories}
      activityCategoryMap={effectiveTimelineCategoryMap}
      lockedActivities={effectiveLockedActivities}
      loading={isGuestShareMode ? sharedActivityStatus === "loading" : loading}
      cursorDate={cursorDate}
      onSelectDate={selectDayDate}
      onNavigateWeek={navigateWeek}
      onGoToday={goToday}
      onOpenAddActivity={openAddActivity}
      onEditActivity={(activity) => {
        if (isUnsavedSharedTarget(activity)) {
          notifySaveSharedRequired("แก้ไข");
        }
        openEditActivity(activity);
      }}
      onOpenDayInActivity={(date) => {
        selectDayDate(date);
        setWeekSpineView("day");
        setMode("activity");
      }}
      onSelectMode={handleSelectAppMode}
      lockedModes={isGuestShareMode ? ["reminder", "cozy"] : []}
      unreadCount={firebaseUser ? telegramChat.unreadCount : 0}
      darkMode={darkMode}
      onToggleDarkMode={toggleDarkMode}
      onSyncGoogleCalendar={firebaseUser ? handleManualCalendarSync : null}
      onOpenSettings={() => setSettingsOpen(true)}
      miniCalendarSlot={miniCalendarSlot}
      sleepLogs={sleepLogs}
      reminderBridge={reminderBridge}
      isGuest={isGuestShareMode}
    />
  );
}
