import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import { extractSharePayloadFromActivity } from "./activity-share-utils.js";

const BACKUP_VERSION = 1;
const MAX_BACKUP_ACTIVITIES = 1000;
const MAX_BACKUP_CATEGORIES = 100;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function todayStamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function triggerFileDownload(content, filename, mimeType) {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildGuestBackupPayload({
  activities = [],
  categories = [],
  activityCategoryMap = {},
  activityTagMap = {},
  activitySheetMap = {},
  activityBufferMap = {},
  lockedActivities = {}
} = {}) {
  return {
    app: "times-the-calendar",
    kind: "guest-backup",
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      activities: Array.isArray(activities) ? activities : [],
      categories: Array.isArray(categories) ? categories : [],
      activityCategoryMap: activityCategoryMap && typeof activityCategoryMap === "object" ? activityCategoryMap : {},
      activityTagMap: activityTagMap && typeof activityTagMap === "object" ? activityTagMap : {},
      activitySheetMap: activitySheetMap && typeof activitySheetMap === "object" ? activitySheetMap : {},
      activityBufferMap: activityBufferMap && typeof activityBufferMap === "object" ? activityBufferMap : {},
      lockedActivities: lockedActivities && typeof lockedActivities === "object" ? lockedActivities : {}
    }
  };
}

export function downloadGuestBackupJson(state) {
  const payload = buildGuestBackupPayload(state);
  triggerFileDownload(
    JSON.stringify(payload, null, 2),
    `times-guest-backup-${todayStamp()}.json`,
    "application/json;charset=utf-8"
  );
}

function isPlainRecord(val) {
  return Boolean(val && typeof val === "object" && !Array.isArray(val));
}

export function parseGuestBackupJson(rawText) {
  let parsed;
  try {
    parsed = JSON.parse(String(rawText || ""));
  } catch {
    throw new Error("ไฟล์สำรองไม่ใช่รูปแบบ JSON ที่ถูกต้อง");
  }
  const source = isPlainRecord(parsed?.data) ? parsed.data : parsed;
  if (!isPlainRecord(source) || !Array.isArray(source.activities)) {
    throw new Error("ไม่พบข้อมูลกิจกรรมในไฟล์สำรองนี้");
  }

  const activities = source.activities
    .filter((item) => isPlainRecord(item) && typeof item.id === "string" && item.id.trim() && isPlainRecord(item.start) && isPlainRecord(item.end))
    .slice(0, MAX_BACKUP_ACTIVITIES);

  const categories = Array.isArray(source.categories)
    ? source.categories
        .filter((cat) => isPlainRecord(cat) && typeof cat.id === "string" && cat.id.trim() && typeof cat.name === "string" && cat.name.trim())
        .slice(0, MAX_BACKUP_CATEGORIES)
        .map((cat) => ({
          id: cat.id.trim(),
          name: cat.name.trim().slice(0, 60),
          color: typeof cat.color === "string" && /^#[0-9a-fA-F]{6}$/.test(cat.color.trim()) ? cat.color.trim() : "#2f5bd8"
        }))
    : null;

  return {
    activities,
    categories,
    activityCategoryMap: isPlainRecord(source.activityCategoryMap) ? source.activityCategoryMap : {},
    activityTagMap: isPlainRecord(source.activityTagMap) ? source.activityTagMap : {},
    activitySheetMap: isPlainRecord(source.activitySheetMap) ? source.activitySheetMap : {},
    activityBufferMap: isPlainRecord(source.activityBufferMap) ? source.activityBufferMap : {},
    lockedActivities: isPlainRecord(source.lockedActivities) ? source.lockedActivities : {}
  };
}

function formatUtcCompact(dateInput) {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${dt.getUTCFullYear()}${pad(dt.getUTCMonth() + 1)}${pad(dt.getUTCDate())}T` +
    `${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}${pad(dt.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildGuestCalendarIcs(activities = [], activitySheetMap = {}) {
  const dtStamp = formatUtcCompact(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//T.i.M.E.S.//Guest Calendar Export//TH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH"
  ];

  const seenSeries = new Set();
  for (const act of Array.isArray(activities) ? activities : []) {
    if (!act || typeof act !== "object") continue;
    const isSeries = Boolean(act.recurringEventId && Array.isArray(act.recurrence) && act.recurrence.length > 0);
    if (isSeries) {
      if (seenSeries.has(act.recurringEventId)) continue;
      seenSeries.add(act.recurringEventId);
    }

    const normId = normalizeActivityId(act.id);
    const links = Array.isArray(activitySheetMap?.[normId]) ? activitySheetMap[normId] : [];
    const payload = extractSharePayloadFromActivity(act, act.start?.dateTime || act.start?.date, act.end?.dateTime || act.end?.date, {
      links
    });

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${(act.recurringEventId || act.id || Date.now()).replace(/[^A-Za-z0-9_.-]/g, "")}@timesapp.online`);
    lines.push(`DTSTAMP:${dtStamp}`);

    if (payload.isAllDay && ISO_DATE_RE.test(String(payload.startDate || ""))) {
      lines.push(`DTSTART;VALUE=DATE:${payload.startDate.replace(/-/g, "")}`);
      if (payload.endDate && ISO_DATE_RE.test(payload.endDate)) {
        lines.push(`DTEND;VALUE=DATE:${payload.endDate.replace(/-/g, "")}`);
      }
    } else if (payload.startDateTime && payload.endDateTime) {
      lines.push(`DTSTART:${formatUtcCompact(payload.startDateTime)}`);
      lines.push(`DTEND:${formatUtcCompact(payload.endDateTime)}`);
    }

    lines.push(`SUMMARY:${escapeIcsText(payload.summary || "กิจกรรม")}`);
    if (payload.location) {
      lines.push(`LOCATION:${escapeIcsText(payload.location)}`);
    }
    const descParts = [];
    if (payload.description) descParts.push(payload.description);
    if (Array.isArray(payload.links) && payload.links.length > 0) {
      descParts.push(
        `ลิงก์แนบ:\n${payload.links.map((l) => `- ${l.title ? `${l.title}: ` : ""}${l.url}`).join("\n")}`
      );
    }
    if (descParts.length > 0) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n\n"))}`);
    }
    if (isSeries) {
      for (const rline of payload.recurrence || []) {
        lines.push(rline);
      }
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function downloadGuestCalendarIcs(activities = [], activitySheetMap = {}) {
  const ics = buildGuestCalendarIcs(activities, activitySheetMap);
  triggerFileDownload(
    ics,
    `times-guest-calendar-${todayStamp()}.ics`,
    "text/calendar;charset=utf-8"
  );
}
