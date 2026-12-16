import { useCallback, useMemo } from "react";
import { toDateInputValue } from "../../shared/lib/date-utils.js";
import { fetchActivities } from "../../shared/api/google-calendar.js";
import { buildDailySummaryChat } from "../../shared/lib/daily-summary-chat.js";
import { fetchDailySummary } from "../../features/activity/api/summary.js";

/**
 * Owns the lightweight bridge between Activity Mode / Google Calendar and
 * Mina's workspace in Cozy Desk (daily summary chat, manual new-activity form,
 * and Calendar re-authentication).
 */
export function useCozyActivityBridge({
  calendarAccessToken,
  archivedActivityIds,
  openAddActivity,
  handleReauthCalendar
}) {
  const openNewActivityForm = useCallback(() => {
    openAddActivity(new Date());
  }, [openAddActivity]);

  const fetchDailySummaryChat = useCallback(async () => {
    if (!calendarAccessToken) {
      const error = new Error("กรุณาเชื่อม Google Calendar ก่อนดูสรุปกิจกรรมวันนี้ครับ");
      error.code = "CALENDAR_REAUTH_REQUIRED";
      throw error;
    }
    const now = new Date();
    const date = toDateInputValue(now);
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    const dayActivities = await fetchActivities(calendarAccessToken, dayStart, dayEnd);
    const payload = dayActivities
      .filter((activity) => !archivedActivityIds.has(activity.id))
      .map((activity) => {
        const allDay = Boolean(activity.start?.date && !activity.start?.dateTime);
        return {
          id: activity.id,
          summary: activity.summary,
          start: allDay ? `${activity.start.date}T00:00:00` : activity.start?.dateTime,
          end: allDay ? `${activity.end?.date || activity.start.date}T00:00:00` : activity.end?.dateTime,
          allDay
        };
      })
      .filter((activity) => activity.start && activity.end);
    const summary = await fetchDailySummary(date, payload);
    return buildDailySummaryChat(summary);
  }, [calendarAccessToken, archivedActivityIds]);

  const cozyActivityAssistantBridge = useMemo(() => ({
    fetchDailySummaryChat,
    openNewActivityForm,
    reauthCalendar: handleReauthCalendar
  }), [
    fetchDailySummaryChat,
    handleReauthCalendar,
    openNewActivityForm
  ]);

  return {
    cozyActivityAssistantBridge
  };
}
