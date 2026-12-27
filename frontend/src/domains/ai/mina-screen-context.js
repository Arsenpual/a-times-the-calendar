import { toDateInputValue } from "../../shared/lib/date-utils.js";

const VIEW_MODE_LABELS = {
  day: "มุมมอง 1 วัน",
  week: "มุมมองสัปดาห์",
  month: "มุมมองเดือน",
  "four-weeks": "มุมมอง 4 สัปดาห์",
  "cycle-zero": "มุมมอง Cycle",
};

function toLocalIso(value) {
  if (!value) return "";
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}/.test(value)) {
    return value.slice(0, 10);
  }
  const dt = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(dt.getTime())) return "";
  return toDateInputValue(dt);
}

function addDaysLocal(isoDate, deltaDays) {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return toDateInputValue(dt);
}

function formatHm(rawIso) {
  if (!rawIso || typeof rawIso !== "string") return "";
  const dt = new Date(rawIso);
  if (Number.isNaN(dt.getTime())) return "";
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
}

function resolveViewDateRange(viewMode, cursorDate, monthAnchorDate, cycleAnchorDate, weekRangeOverride) {
  const focusIso = toLocalIso(cursorDate) || toLocalIso(new Date());
  if (viewMode === "day") {
    return { focusedDate: focusIso, startDate: focusIso, endDate: focusIso };
  }
  if (viewMode === "week") {
    if (weekRangeOverride?.start && weekRangeOverride?.end) {
      return {
        focusedDate: focusIso,
        startDate: toLocalIso(weekRangeOverride.start) || focusIso,
        endDate: toLocalIso(weekRangeOverride.end) || focusIso,
      };
    }
    const [y, m, d] = focusIso.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const sunday = new Date(y, m - 1, d - dt.getDay());
    const startDate = toDateInputValue(sunday);
    return { focusedDate: focusIso, startDate, endDate: addDaysLocal(startDate, 6) };
  }
  if (viewMode === "month") {
    const anchorIso = toLocalIso(monthAnchorDate) || focusIso;
    const [y, m] = anchorIso.split("-").map(Number);
    const startDate = toDateInputValue(new Date(y, m - 1, 1));
    const endDate = toDateInputValue(new Date(y, m, 0));
    return { focusedDate: focusIso, startDate, endDate };
  }
  if (viewMode === "four-weeks" || viewMode === "cycle-zero") {
    const anchorIso = toLocalIso(cycleAnchorDate) || focusIso;
    return { focusedDate: focusIso, startDate: anchorIso, endDate: addDaysLocal(anchorIso, 27) };
  }
  return { focusedDate: focusIso, startDate: focusIso, endDate: focusIso };
}

function eventOverlapsDateRange(activity, startIso, endIso) {
  const allDay = Boolean(activity?.start?.date && !activity?.start?.dateTime);
  if (allDay) {
    const sDate = String(activity.start.date).slice(0, 10);
    // Google Calendar all-day end.date is exclusive
    const rawEnd = String(activity.end?.date || sDate).slice(0, 10);
    const eDate = rawEnd > sDate ? addDaysLocal(rawEnd, -1) : sDate;
    return sDate <= endIso && eDate >= startIso;
  }
  const startRaw = activity?.start?.dateTime;
  const endRaw = activity?.end?.dateTime || startRaw;
  if (!startRaw) return false;
  const sDate = toLocalIso(startRaw);
  const eDate = toLocalIso(endRaw) || sDate;
  return sDate <= endIso && eDate >= startIso;
}

function formatThaiShortDate(isoDate) {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate || "";
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
}

/**
 * Builds a sanitized, compact snapshot of what the user is currently looking at
 * in Activity Mode so Mina (inside `mina-activity-portal`) can focus immediately
 * on the active day/week/month view.
 */
export function buildActivityScreenContext({
  active,
  viewMode,
  cursorDate,
  monthAnchorDate,
  cycleAnchorDate,
  weekRangeOverride,
  headerTitle,
  activities = [],
  archivedActivityIds,
  categories = [],
  activityCategoryMap = {},
  activityTagMap = {},
  lockedActivities,
}) {
  if (!active) return null;

  const safeViewMode = VIEW_MODE_LABELS[viewMode] ? viewMode : "day";
  const { focusedDate, startDate, endDate } = resolveViewDateRange(
    safeViewMode,
    cursorDate,
    monthAnchorDate,
    cycleAnchorDate,
    weekRangeOverride
  );

  const categoryNameById = new Map();
  for (const cat of Array.isArray(categories) ? categories : []) {
    if (cat?.id && cat?.name) categoryNameById.set(String(cat.id), String(cat.name));
  }

  const archivedSet = archivedActivityIds instanceof Set ? archivedActivityIds : new Set();
  const lockedSet = lockedActivities instanceof Set ? lockedActivities : new Set();

  const matched = (Array.isArray(activities) ? activities : [])
    .filter((act) => act && act.id && !archivedSet.has(act.id) && eventOverlapsDateRange(act, startDate, endDate))
    .sort((a, b) => {
      const aKey = a.start?.dateTime || `${a.start?.date || ""}T00:00:00`;
      const bKey = b.start?.dateTime || `${b.start?.date || ""}T00:00:00`;
      return String(aKey).localeCompare(String(bKey));
    })
    .slice(0, safeViewMode === "day" ? 50 : 60)
    .map((act) => {
      const allDay = Boolean(act.start?.date && !act.start?.dateTime);
      const catId = activityCategoryMap?.[act.id];
      const categoryName = catId ? categoryNameById.get(String(catId)) || null : null;
      const tags = Array.isArray(activityTagMap?.[act.id]) ? activityTagMap[act.id].slice(0, 8) : [];
      const startTime = allDay ? "ทั้งวัน" : formatHm(act.start?.dateTime);
      const endTime = allDay ? "" : formatHm(act.end?.dateTime);
      const dateIso = allDay
        ? String(act.start?.date || "").slice(0, 10)
        : toLocalIso(act.start?.dateTime);
      return {
        title: String(act.summary || "(ไม่มีชื่อกิจกรรม)").trim().slice(0, 140),
        date: dateIso,
        start: allDay ? `${dateIso}T00:00:00` : String(act.start?.dateTime || ""),
        end: allDay ? `${dateIso}T24:00:00` : String(act.end?.dateTime || ""),
        timeLabel: allDay ? "ทั้งวัน" : `${startTime}-${endTime}`,
        allDay,
        locked: lockedSet.has(act.id),
        ...(categoryName ? { category: categoryName.slice(0, 50) } : {}),
        ...(tags.length ? { tags } : {}),
        ...(act.location ? { location: String(act.location).trim().slice(0, 100) } : {}),
        ...(act.description ? { notesSnippet: String(act.description).replace(/\s+/g, " ").trim().slice(0, 180) } : {}),
      };
    });

  const viewLabel = VIEW_MODE_LABELS[safeViewMode];
  const dateLabel =
    safeViewMode === "day"
      ? formatThaiShortDate(focusedDate)
      : headerTitle || `${formatThaiShortDate(startDate)} – ${formatThaiShortDate(endDate)}`;

  return {
    surface: "activity-mode",
    viewMode: safeViewMode,
    viewLabel,
    focusedDate,
    startDate,
    endDate,
    summaryLabel: `${viewLabel} · ${dateLabel}`,
    totalActivities: matched.length,
    activities: matched,
  };
}
