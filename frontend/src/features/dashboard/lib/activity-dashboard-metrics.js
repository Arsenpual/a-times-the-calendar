import { activityDate, formatTime, getWeekRange, isSameDay } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";

const SHORT_WEEKDAYS_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const FULL_WEEKDAYS_TH = [
  "วันอาทิตย์",
  "วันจันทร์",
  "วันอังคาร",
  "วันพุธ",
  "วันพฤหัสบดี",
  "วันศุกร์",
  "วันเสาร์"
];

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function nextDay(date) {
  const d = startOfDay(date);
  d.setDate(d.getDate() + 1);
  return d;
}

function durationHours(start, end) {
  if (!start || !end) return 0;
  const diffMs = end.getTime() - start.getTime();
  return diffMs > 0 ? diffMs / 3_600_000 : 0;
}

function buildWeekSegments(activities, weekStart, weekEnd, lockedActivities) {
  const firstDay = startOfDay(weekStart);
  const lastDayExclusive = nextDay(weekEnd);
  const timedSegments = [];
  const allDayActivities = [];

  for (const activity of activities) {
    const start = activityDate(activity?.start);
    const end = activityDate(activity?.end);
    if (!activity?.id || !start || !end || end <= start) continue;

    const id = normalizeActivityId(activity.id);
    const isAllDay = Boolean(activity?.start?.date && !activity?.start?.dateTime);
    const base = {
      id,
      calendarId: activity.id,
      title: activity.summary || "(ไม่มีชื่อกิจกรรม)",
      start,
      end,
      isAllDay,
      isLocked: Boolean(lockedActivities[id]),
      source: activity
    };

    if (isAllDay) {
      if (start < lastDayExclusive && end > firstDay) {
        allDayActivities.push(base);
      }
      continue;
    }

    const visibleStart = new Date(Math.max(start.getTime(), firstDay.getTime()));
    const visibleEnd = new Date(Math.min(end.getTime(), lastDayExclusive.getTime()));
    if (visibleEnd <= visibleStart) continue;

    for (let day = startOfDay(visibleStart); day < visibleEnd; day = nextDay(day)) {
      const endOfDay = nextDay(day);
      const segStart = new Date(Math.max(start.getTime(), day.getTime()));
      const segEnd = new Date(Math.min(end.getTime(), endOfDay.getTime()));
      if (segEnd <= segStart) continue;

      timedSegments.push({
        ...base,
        segmentId: `${base.calendarId}:${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`,
        day,
        start: segStart,
        end: segEnd
      });
    }
  }

  return { timedSegments, allDayActivities };
}

export function formatDurationCompact(hours) {
  if (!Number.isFinite(hours) || hours <= 0) return "0 ชม.";
  if (hours < 1) {
    return `${Math.max(1, Math.round(hours * 60))} น.`;
  }
  const rounded = Math.round(hours * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ชม.`;
}

export function formatWeekRangeLabel(weekStart, weekEnd) {
  const startFmt = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short" }).format(weekStart);
  const endFmt = new Intl.DateTimeFormat("th-TH", { day: "numeric", month: "short", year: "numeric" }).format(weekEnd);
  return `${startFmt} – ${endFmt}`;
}

/**
 * Computes real Activity Mode dashboard metrics for the visible week around `anchorDate`.
 */
export function buildActivityDashboardMetrics({
  activities = [],
  categories = [],
  activityCategoryMap = {},
  lockedActivities = {},
  anchorDate = new Date(),
  now = new Date()
}) {
  const [weekStart, weekEnd] = getWeekRange(anchorDate);
  const { timedSegments, allDayActivities } = buildWeekSegments(
    activities,
    weekStart,
    weekEnd,
    lockedActivities
  );

  const categoryLookup = new Map();
  for (const cat of categories) {
    if (cat?.id) categoryLookup.set(cat.id, cat);
  }

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = startOfDay(weekStart);
    date.setDate(weekStart.getDate() + index);
    const daySegments = timedSegments
      .filter((seg) => isSameDay(seg.day, date))
      .sort((a, b) => a.start.getTime() - b.start.getTime());

    const dayAllDay = allDayActivities.filter((item) => {
      const itemStart = startOfDay(item.start);
      const itemEnd = startOfDay(item.end);
      return date >= itemStart && date < itemEnd;
    });

    const totalHours = daySegments.reduce((sum, seg) => sum + durationHours(seg.start, seg.end), 0);
    return {
      index,
      key: `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`,
      date,
      dayNumber: date.getDate(),
      shortLabel: SHORT_WEEKDAYS_TH[date.getDay()],
      fullLabel: FULL_WEEKDAYS_TH[date.getDay()],
      isToday: isSameDay(date, now),
      totalHours,
      eventCount: daySegments.length + dayAllDay.length,
      segments: daySegments,
      allDay: dayAllDay
    };
  });

  const maxDayHours = Math.max(1, ...days.map((d) => d.totalHours));
  const weekTotalHours = days.reduce((sum, d) => sum + d.totalHours, 0);
  const activeDaysCount = days.filter((d) => d.totalHours > 0).length;
  const dailyAvgHours = weekTotalHours / 7;

  const uniqueEventIds = new Set();
  for (const seg of timedSegments) uniqueEventIds.add(seg.calendarId);
  for (const item of allDayActivities) uniqueEventIds.add(item.calendarId);
  const weekEventCount = uniqueEventIds.size;

  const busiestDay = days.reduce(
    (best, day) => (day.totalHours > (best?.totalHours ?? -1) ? day : best),
    null
  );

  // Category breakdown across timed segments in the visible week
  const catTotals = new Map();
  for (const seg of timedSegments) {
    const hours = durationHours(seg.start, seg.end);
    if (hours <= 0) continue;
    const normId = normalizeActivityId(seg.id || seg.calendarId);
    const catId = activityCategoryMap[normId] || "__uncategorized__";
    const catObj = categoryLookup.get(catId);
    const entry = catTotals.get(catId) || {
      id: catId,
      name: catObj?.name || "ไม่ระบุหมวดหมู่",
      hours: 0,
      count: 0
    };
    entry.hours += hours;
    entry.count += 1;
    catTotals.set(catId, entry);
  }

  const categoryBreakdown = Array.from(catTotals.values())
    .sort((a, b) => b.hours - a.hours)
    .slice(0, 6)
    .map((item) => ({
      ...item,
      percent: weekTotalHours > 0 ? Math.round((item.hours / weekTotalHours) * 100) : 0
    }));

  // Today's real now / next / upcoming timeline items
  const todayDay = days.find((d) => d.isToday) || null;
  const nowMs = now.getTime();
  const sortedAllSegments = [...timedSegments].sort((a, b) => a.start.getTime() - b.start.getTime());

  const nowActivity =
    sortedAllSegments.find((seg) => seg.start.getTime() <= nowMs && seg.end.getTime() > nowMs) || null;

  const upcomingSegments = sortedAllSegments
    .filter((seg) => seg.start.getTime() > nowMs)
    .slice(0, 6)
    .map((seg) => ({
      ...seg,
      timeRange: `${formatTime(seg.start)}–${formatTime(seg.end)}`,
      dayLabel: isSameDay(seg.day, now)
        ? "วันนี้"
        : `${SHORT_WEEKDAYS_TH[seg.day.getDay()]} ${seg.day.getDate()}`
    }));

  const nextActivity = upcomingSegments[0] || null;

  return {
    weekStart,
    weekEnd,
    weekLabel: formatWeekRangeLabel(weekStart, weekEnd),
    days,
    maxDayHours,
    weekTotalHours,
    weekEventCount,
    activeDaysCount,
    dailyAvgHours,
    busiestDay: busiestDay && busiestDay.totalHours > 0 ? busiestDay : null,
    todayCount: todayDay ? todayDay.eventCount : 0,
    todayHours: todayDay ? todayDay.totalHours : 0,
    categoryBreakdown,
    nowActivity,
    nextActivity,
    upcomingSegments
  };
}
