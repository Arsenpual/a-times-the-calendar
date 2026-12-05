import { activityDate, isSameDay } from "../../../shared/lib/date-utils.js";

const pad2 = (n) => String(n).padStart(2, "0");

export function minutesToTime(minutes) {
  const normalized = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(normalized / 60))}:${pad2(normalized % 60)}`;
}

export function timeToMinutes(timeStr, fallback = 540) {
  const match = String(timeStr || "").match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return fallback;
  }
  return h * 60 + m;
}

export function clampNumber(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Parses quick inline tokens from the activity title input:
 *   e.g. "ประชุมทีม 10-11 #งาน" -> { title: "ประชุมทีม", tags: ["งาน"], startTime: "10:00", endTime: "11:00" }
 */
export function parseQuickActivityTitle(rawText) {
  const text = String(rawText || "");
  const tags = [];
  let startMinutes = null;
  let endMinutes = null;

  let cleaned = text.replace(/#([^\s#]+)/g, (_, tag) => {
    const trimmed = tag.trim();
    if (trimmed) tags.push(trimmed);
    return "";
  });

  cleaned = cleaned.replace(
    /(?:^|\s)(\d{1,2})(?:[:.](\d{2}))?\s*-\s*(\d{1,2})(?:[:.](\d{2}))?(?=\s|$)/,
    (match, sh, sm, eh, em) => {
      const startH = Number(sh);
      const startM = Number(sm || 0);
      const endH = Number(eh);
      const endM = Number(em || 0);
      if (
        startH >= 0 && startH < 24 &&
        startM >= 0 && startM < 60 &&
        endH >= 0 && endH <= 24 &&
        endM >= 0 && endM < 60 &&
        !(endH === 24 && endM > 0)
      ) {
        startMinutes = startH * 60 + startM;
        endMinutes = (endH * 60 + endM) % 1440;
        return " ";
      }
      return match;
    }
  );

  return {
    title: cleaned.replace(/\s+/g, " ").trim(),
    tags,
    time: startMinutes !== null && endMinutes !== null
      ? {
          startMinutes,
          endMinutes,
          startTime: minutesToTime(startMinutes),
          endTime: minutesToTime(endMinutes)
        }
      : null
  };
}

/**
 * Extracts real busy time blocks for a given YYYY-MM-DD date from the user's
 * actual calendar activities (excluding archived entries and the event being edited).
 */
export function extractDayBusyBlocks({
  activities = [],
  archivedActivityIds = null,
  excludeActivityId = null,
  dateStr = ""
}) {
  if (!dateStr || !Array.isArray(activities) || activities.length === 0) return [];
  const dayStart = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(dayStart.getTime())) return [];
  const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60000);

  const blocks = [];
  for (const item of activities) {
    if (!item || !item.id) continue;
    if (excludeActivityId && (item.id === excludeActivityId || item.recurringEventId === excludeActivityId)) continue;
    if (archivedActivityIds?.has?.(item.id)) continue;
    // Skip all-day events without dateTime
    if (!item.start?.dateTime || !item.end?.dateTime) continue;

    const start = activityDate(item.start);
    const end = activityDate(item.end);
    if (!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;
    if (end <= dayStart || start >= dayEnd) continue;

    const clippedStart = start < dayStart ? dayStart : start;
    const clippedEnd = end > dayEnd ? dayEnd : end;
    const startMin = Math.round((clippedStart.getTime() - dayStart.getTime()) / 60000);
    const endMin = Math.max(startMin + 15, Math.round((clippedEnd.getTime() - dayStart.getTime()) / 60000));

    blocks.push({
      id: item.id,
      title: item.summary || "(ไม่มีชื่อ)",
      startMin,
      endMin,
      actualStartTime: isSameDay(start, dayStart) ? minutesToTime(startMin) : "00:00",
      actualEndTime: end <= dayEnd ? minutesToTime(endMin) : "24:00"
    });
  }

  return blocks.sort((a, b) => a.startMin - b.startMin);
}
