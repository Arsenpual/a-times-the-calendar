import { useCallback, useMemo, useState } from "react";
import { toDateInputValue } from "../../shared/lib/date-utils.js";
import { fetchActivities } from "../../shared/api/google-calendar.js";
import {
  continueActivityAssistant,
  getActivityAssistantStatus
} from "../../shared/api/activity-assistant-api.js";
import {
  buildAssistantScheduleContext,
  collectUserTags
} from "../../shared/lib/activity-schedule-context.js";
import { collectPreferenceCorrections } from "../../shared/lib/preference-corrections.js";
import { buildDailySummaryChat } from "../../shared/lib/daily-summary-chat.js";
import { fetchDailySummary } from "../../features/activity/api/summary.js";

/**
 * Owns the bridge between Activity Mode / Google Calendar saves and Mina's
 * workspace in Cozy Desk (activity drafting, planning, Calendar queries,
 * daily summary chat, preference learning, and Data Lab insight context).
 */
export function useCozyActivityBridge({
  calendarAccessToken,
  archivedActivityIds,
  calendarActivities,
  visibleActivities,
  categories,
  activityTagMap,
  lockedActivities,
  assistantPreferences,
  openAddActivity,
  handleSaveActivity,
  handleSaveActivityPlan,
  handleReauthCalendar
}) {
  const [assistantInsight, setAssistantInsight] = useState(null);

  const saveActivityWithAssistantLearning = useCallback(async (payload) => {
    const saved = await handleSaveActivity(payload);
    const corrections = collectPreferenceCorrections(payload);
    // Preference learning is never allowed to make a Calendar save look as if
    // it failed. It is an optional follow-up and has its own visible UI.
    if (corrections.length) assistantPreferences.recordCorrections(corrections).catch(() => {});
    return saved;
  }, [assistantPreferences, handleSaveActivity]);

  const saveAssistantPlan = useCallback(async (drafts) => {
    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const items = drafts.map((draft) => {
      const start = new Date(draft.startLocal || "");
      const end = new Date(draft.endLocal || "");
      if (!draft.title?.trim() || !Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) {
        throw new Error("แผนมีชื่อหรือวันเวลาที่ไม่ถูกต้อง");
      }
      const categoryId = categories.find((category) => category.name === draft.categoryName)?.id || null;
      return {
        activityBody: {
          summary: draft.title.trim(),
          description: draft.notes?.trim() || null,
          start: { dateTime: start.toISOString(), timeZone },
          end: { dateTime: end.toISOString(), timeZone }
        },
        categoryId,
        tags: Array.isArray(draft.tags) ? draft.tags : []
      };
    });
    return handleSaveActivityPlan(items);
  }, [categories, handleSaveActivityPlan]);

  const openActivityDraftForm = useCallback((draft) => {
    const start = new Date(draft.startLocal || new Date());
    const end = new Date(draft.endLocal || start.getTime() + 60 * 60000);
    openAddActivity(start, {
      preserveTime: true,
      end,
      title: draft.title || "",
      initialDraft: { ...draft, assistantOrigin: "mr-zettascale" }
    });
  }, [openAddActivity]);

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
    continueActivityConversation: (text, history) => {
      const referenceDate = toDateInputValue(new Date());
      const userTags = collectUserTags(activityTagMap).slice(0, 60);
      return continueActivityAssistant({
        text,
        history,
        referenceDate,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        categories: categories.map((category) => category.name),
        userTags,
        assistantPreferences: assistantPreferences.values,
        ...(assistantInsight?.assistantContext ? { insightContext: assistantInsight.assistantContext } : {}),
        scheduleContext: buildAssistantScheduleContext(
          calendarActivities.length > 0 ? calendarActivities : visibleActivities,
          lockedActivities,
          referenceDate
        )
      });
    },
    getAssistantStatus: () => getActivityAssistantStatus(),
    fetchDailySummaryChat,
    openNewActivityForm,
    openActivityDraftForm,
    confirmActivityPlan: saveAssistantPlan,
    reauthCalendar: handleReauthCalendar
  }), [
    activityTagMap,
    assistantInsight,
    assistantPreferences.values,
    calendarActivities,
    categories,
    fetchDailySummaryChat,
    handleReauthCalendar,
    lockedActivities,
    openActivityDraftForm,
    openNewActivityForm,
    saveAssistantPlan,
    visibleActivities
  ]);

  return {
    assistantInsight,
    setAssistantInsight,
    saveActivityWithAssistantLearning,
    cozyActivityAssistantBridge
  };
}
