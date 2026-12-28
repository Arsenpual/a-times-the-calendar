import { activityDate } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  MAX_OVERLAP_STACKS,
  detectScheduleConstraintDetail
} from "../../../domains/schedule/timeline-layout.js";
import {
  defaultAttachmentLinkTitle,
  normalizeAttachmentUrl
} from "./google-sheet-links.js";
import { describeRepeat, parseRRule } from "./rrule-utils.js";

const SHARE_ID_RE = /^[A-Za-z0-9_-]{8,32}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAY_CODE_TO_INDEX = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
const MAX_EXPANDED_OCCURRENCES = 60;

const THAI_WEEKDAYS_FULL = [
  "วันอาทิตย์",
  "วันจันทร์",
  "วันอังคาร",
  "วันพุธ",
  "วันพฤหัสบดี",
  "วันศุกร์",
  "วันเสาร์"
];

const THAI_MONTHS_FULL = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม"
];

export function isValidShareId(value) {
  return typeof value === "string" && SHARE_ID_RE.test(value.trim());
}

/**
 * Parses a public share ID from either `?share=<id>` (GitHub Pages / static-host safe)
 * or `/share/<id>` (SPA path).
 */
export function parseShareIdFromLocation(loc = typeof window !== "undefined" ? window.location : null) {
  if (!loc) return null;
  try {
    const params = new URLSearchParams(loc.search || "");
    const queryShare = (params.get("share") || "").trim();
    if (isValidShareId(queryShare)) return queryShare;
  } catch {
    // ignore malformed query string
  }
  const pathname = String(loc.pathname || "");
  const pathMatch = pathname.match(/(?:^|\/)share\/([A-Za-z0-9_-]{8,32})\/?$/);
  if (pathMatch && isValidShareId(pathMatch[1])) {
    return pathMatch[1];
  }
  return null;
}

/**
 * Builds a shareable URL that works on both custom root domains and GitHub Pages subpaths.
 */
export function buildSharePageUrl(
  shareId,
  loc = typeof window !== "undefined" ? window.location : null,
  { shareOrigin = "" } = {}
) {
  const cleanId = String(shareId || "").trim();
  const cleanShareOrigin = String(shareOrigin || "").trim().replace(/\/+$/, "");
  if (cleanShareOrigin && /^https?:\/\//i.test(cleanShareOrigin)) {
    return `${cleanShareOrigin}/share/${encodeURIComponent(cleanId)}`;
  }
  if (!loc) return `?share=${encodeURIComponent(cleanId)}`;
  const origin = loc.origin || "";
  const rawPath = loc.pathname || "/";
  const basePath = rawPath.replace(/share\/[A-Za-z0-9_-]{8,32}\/?$/, "");
  const normalizedPath = basePath || "/";
  return `${origin}${normalizedPath}?share=${encodeURIComponent(cleanId)}`;
}

function addDaysToIsoDate(isoDate, deltaDays) {
  if (!ISO_DATE_RE.test(String(isoDate || ""))) return isoDate;
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function formatUtcCompactTimestamp(dateInput) {
  const dt = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(dt.getTime())) return "";
  const yyyy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  const hh = String(dt.getUTCHours()).padStart(2, "0");
  const mi = String(dt.getUTCMinutes()).padStart(2, "0");
  const ss = String(dt.getUTCSeconds()).padStart(2, "0");
  return `${yyyy}${mm}${dd}T${hh}${mi}${ss}Z`;
}

function formatCompactIsoDate(isoDate) {
  return String(isoDate || "").replace(/-/g, "");
}

function localDateToIsoDate(date) {
  const dt = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(dt.getTime())) return "";
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function sanitizePublicShareCategory(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : "";
  if (!name) return null;
  const rawColor = typeof raw.color === "string" ? raw.color.trim() : "";
  const color = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? rawColor : "#2f5bd8";
  return { name, color };
}

function sanitizePublicShareLinks(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const item of raw) {
    const rawUrl = typeof item === "string" ? item : item?.url;
    const url = normalizeAttachmentUrl(rawUrl);
    if (!url || seen.has(url)) continue;
    seen.add(url);
    const rawTitle = typeof item === "object" && typeof item?.title === "string" ? item.title.trim() : "";
    const title = (rawTitle || defaultAttachmentLinkTitle(url)).slice(0, 120);
    out.push({ url, title });
    if (out.length >= 10) break;
  }
  return out;
}

function buildDescriptionWithLinks(share) {
  const baseDesc = typeof share?.description === "string" ? share.description.trim() : "";
  const links = sanitizePublicShareLinks(Array.isArray(share?.links) ? share.links : share?.sheets);
  if (links.length === 0) return baseDesc;
  const linkLines = links.map((item) => (item.title && item.title !== item.url ? `- ${item.title}: ${item.url}` : `- ${item.url}`));
  const linksBlock = `ลิงก์แนบ:\n${linkLines.join("\n")}`;
  return baseDesc ? `${baseDesc}\n\n${linksBlock}` : linksBlock;
}

/**
 * Extracts public-safe fields of an Activity Mode event for sharing:
 * summary, start/end date-time, location, description, recurrence, and safe web links.
 * Explicitly excludes private tags and account metadata.
 */
export function extractSharePayloadFromActivity(activity, start, end, options = {}) {
  const isAllDay = Boolean(activity?.start?.date && !activity?.start?.dateTime);
  const rawId = options.activityId ?? activity?.id ?? "";
  const activityId = rawId ? normalizeActivityId(rawId) : null;
  const summary = String(activity?.summary || "").trim() || "(ไม่มีชื่อกิจกรรม)";
  const description = typeof activity?.description === "string" ? activity.description.trim() : "";
  const location = typeof activity?.location === "string" ? activity.location.trim() : "";
  const timeZone =
    activity?.start?.timeZone ||
    (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : null) ||
    "Asia/Bangkok";
  const rawRecurrence = Array.isArray(options.recurrence)
    ? options.recurrence
    : Array.isArray(activity?.recurrence)
      ? activity.recurrence
      : [];
  const recurrence = rawRecurrence
    .filter((line) => typeof line === "string" && /^(RRULE:|RDATE[;:]|EXDATE[;:])/i.test(line.trim()))
    .map((line) => line.trim())
    .slice(0, 4);
  const rawLinks = Array.isArray(options.links)
    ? options.links
    : Array.isArray(options.sheets)
      ? options.sheets
      : Array.isArray(activity?.links)
        ? activity.links
        : Array.isArray(activity?.sheets)
          ? activity.sheets
          : [];
  const links = sanitizePublicShareLinks(rawLinks);
  const category = sanitizePublicShareCategory(options.category ?? activity?.category ?? null);

  if (isAllDay) {
    const startDate =
      (typeof activity?.start?.date === "string" && ISO_DATE_RE.test(activity.start.date)
        ? activity.start.date
        : localDateToIsoDate(start)) || localDateToIsoDate(new Date());
    const rawEndDate =
      typeof activity?.end?.date === "string" && ISO_DATE_RE.test(activity.end.date)
        ? activity.end.date
        : addDaysToIsoDate(startDate, 1);
    const endDate = rawEndDate > startDate ? rawEndDate : addDaysToIsoDate(startDate, 1);
    return {
      activityId,
      summary,
      description,
      location,
      isAllDay: true,
      startDate,
      endDate,
      startDateTime: null,
      endDateTime: null,
      timeZone,
      recurrence,
      links,
      category
    };
  }

  const startObj = start instanceof Date ? start : new Date(activity?.start?.dateTime || start);
  const endObj = end instanceof Date ? end : new Date(activity?.end?.dateTime || end);
  const safeStart = Number.isNaN(startObj.getTime()) ? new Date() : startObj;
  const safeEnd =
    Number.isNaN(endObj.getTime()) || endObj.getTime() <= safeStart.getTime()
      ? new Date(safeStart.getTime() + 60 * 60 * 1000)
      : endObj;

  return {
    activityId,
    summary,
    description,
    location,
    isAllDay: false,
    startDate: null,
    endDate: null,
    startDateTime: safeStart.toISOString(),
    endDateTime: safeEnd.toISOString(),
    timeZone,
    recurrence,
    links,
    category
  };
}

/**
 * Builds an official Google Calendar "Add Event" template URL so a friend can save
 * the activity to their Google Calendar in one click without signing up for T.i.M.E.S.
 */
export function buildGoogleCalendarAddUrl(share) {
  if (!share || typeof share !== "object") return "https://calendar.google.com/calendar/render?action=TEMPLATE";

  const params = new URLSearchParams();
  params.set("action", "TEMPLATE");
  params.set("text", String(share.summary || "กิจกรรม"));

  if (share.isAllDay && ISO_DATE_RE.test(String(share.startDate || ""))) {
    const startCompact = formatCompactIsoDate(share.startDate);
    const endIso =
      share.endDate && ISO_DATE_RE.test(share.endDate) && share.endDate > share.startDate
        ? share.endDate
        : addDaysToIsoDate(share.startDate, 1);
    params.set("dates", `${startCompact}/${formatCompactIsoDate(endIso)}`);
  } else if (share.startDateTime && share.endDateTime) {
    const startCompact = formatUtcCompactTimestamp(share.startDateTime);
    const endCompact = formatUtcCompactTimestamp(share.endDateTime);
    if (startCompact && endCompact) {
      params.set("dates", `${startCompact}/${endCompact}`);
    }
  }

  const detailsText = buildDescriptionWithLinks(share);
  if (detailsText) {
    params.set("details", detailsText);
  }
  if (share.location) {
    params.set("location", String(share.location));
  }
  if (share.timeZone) {
    params.set("ctz", String(share.timeZone));
  }

  if (Array.isArray(share.recurrence)) {
    const rruleLine = share.recurrence.find(
      (line) => typeof line === "string" && /^RRULE:/i.test(line.trim())
    );
    if (rruleLine) {
      params.set("recur", rruleLine.trim());
    }
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcsText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/**
 * Generates an RFC 5545 .ics calendar file for Apple Calendar / Outlook / other calendar apps.
 */
export function buildIcsFileContent(share) {
  const uid = `${share?.shareId || Date.now()}@timesapp.online`;
  const dtStamp = formatUtcCompactTimestamp(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//T.i.M.E.S.//Activity Share//TH",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${dtStamp}`
  ];

  if (share?.isAllDay && ISO_DATE_RE.test(String(share.startDate || ""))) {
    const startCompact = formatCompactIsoDate(share.startDate);
    const endIso =
      share.endDate && ISO_DATE_RE.test(share.endDate) && share.endDate > share.startDate
        ? share.endDate
        : addDaysToIsoDate(share.startDate, 1);
    lines.push(`DTSTART;VALUE=DATE:${startCompact}`);
    lines.push(`DTEND;VALUE=DATE:${formatCompactIsoDate(endIso)}`);
  } else if (share?.startDateTime && share?.endDateTime) {
    lines.push(`DTSTART:${formatUtcCompactTimestamp(share.startDateTime)}`);
    lines.push(`DTEND:${formatUtcCompactTimestamp(share.endDateTime)}`);
  }

  lines.push(`SUMMARY:${escapeIcsText(share?.summary || "กิจกรรม")}`);
  if (share?.location) {
    lines.push(`LOCATION:${escapeIcsText(share.location)}`);
  }
  const icsDesc = buildDescriptionWithLinks(share);
  if (icsDesc) {
    lines.push(`DESCRIPTION:${escapeIcsText(icsDesc)}`);
  }
  if (Array.isArray(share?.recurrence)) {
    for (const line of share.recurrence) {
      if (typeof line === "string" && /^(RRULE:|RDATE[;:]|EXDATE[;:])/i.test(line.trim())) {
        lines.push(line.trim());
      }
    }
  }

  lines.push("END:VEVENT", "END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function downloadIcsFile(share) {
  if (typeof document === "undefined" || typeof URL === "undefined") return;
  const content = buildIcsFileContent(share);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const safeName = String(share?.summary || "activity")
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .slice(0, 60) || "activity";
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safeName}.ics`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function buildGoogleMapsSearchUrl(location) {
  const clean = String(location || "").trim();
  if (!clean) return null;
  if (/^https?:\/\/(www\.)?(google\.com\/maps|maps\.google\.com|maps\.app\.goo\.gl)\//i.test(clean)) {
    return clean;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(clean)}`;
}

function formatThaiDateFromDateObj(date) {
  const wd = THAI_WEEKDAYS_FULL[date.getDay()];
  const day = date.getDate();
  const month = THAI_MONTHS_FULL[date.getMonth()];
  const buddhistYear = date.getFullYear() + 543;
  return `${wd}ที่ ${day} ${month} ${buddhistYear}`;
}

function formatClock24(date) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatDurationThai(diffMinutes) {
  if (!Number.isFinite(diffMinutes) || diffMinutes <= 0) return "";
  const total = Math.round(diffMinutes);
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (hours > 0 && mins > 0) return `${hours} ชม. ${mins} นาที`;
  if (hours > 0) return `${hours} ชม.`;
  return `${mins} นาที`;
}

export function formatSharedActivitySchedule(share) {
  if (!share) return { dateText: "", timeText: "", durationText: "" };

  if (share.isAllDay && ISO_DATE_RE.test(String(share.startDate || ""))) {
    const [sy, sm, sd] = share.startDate.split("-").map(Number);
    const startObj = new Date(sy, sm - 1, sd);
    let dateText = formatThaiDateFromDateObj(startObj);
    if (share.endDate && ISO_DATE_RE.test(share.endDate)) {
      const inclusiveEndIso = addDaysToIsoDate(share.endDate, -1);
      if (inclusiveEndIso > share.startDate) {
        const [ey, em, ed] = inclusiveEndIso.split("-").map(Number);
        const endObj = new Date(ey, em - 1, ed);
        dateText = `${dateText} – ${formatThaiDateFromDateObj(endObj)}`;
      }
    }
    return { dateText, timeText: "ตลอดวัน", durationText: "" };
  }

  const startObj = new Date(share.startDateTime);
  const endObj = new Date(share.endDateTime);
  if (Number.isNaN(startObj.getTime()) || Number.isNaN(endObj.getTime())) {
    return { dateText: "", timeText: "", durationText: "" };
  }

  const sameDay =
    startObj.getFullYear() === endObj.getFullYear() &&
    startObj.getMonth() === endObj.getMonth() &&
    startObj.getDate() === endObj.getDate();

  const dateText = sameDay
    ? formatThaiDateFromDateObj(startObj)
    : `${formatThaiDateFromDateObj(startObj)} – ${formatThaiDateFromDateObj(endObj)}`;
  const timeText = `${formatClock24(startObj)} – ${formatClock24(endObj)} น.`;
  const durationText = formatDurationThai((endObj.getTime() - startObj.getTime()) / 60000);
  return { dateText, timeText, durationText };
}

/**
 * Computes the single-day timeline positioning metrics for a shared activity
 * so Guest Mode can render it accurately on the 24-hour Activity Day Timeline.
 */
export function computeSharedTimelineSegment(share) {
  if (!share || typeof share !== "object") {
    return {
      isAllDay: false,
      startMinutes: 9 * 60,
      endMinutes: 10 * 60,
      isOvernight: false,
      scrollToHour: 8,
      timeLabel: "",
      durationLabel: ""
    };
  }

  if (share.isAllDay) {
    return {
      isAllDay: true,
      startMinutes: 0,
      endMinutes: 0,
      isOvernight: false,
      scrollToHour: 8,
      timeLabel: "ตลอดวัน",
      durationLabel: ""
    };
  }

  const startObj = new Date(share.startDateTime);
  const endObj = new Date(share.endDateTime);
  if (Number.isNaN(startObj.getTime()) || Number.isNaN(endObj.getTime())) {
    return {
      isAllDay: false,
      startMinutes: 9 * 60,
      endMinutes: 10 * 60,
      isOvernight: false,
      scrollToHour: 8,
      timeLabel: "",
      durationLabel: ""
    };
  }

  const startMinutes = startObj.getHours() * 60 + startObj.getMinutes();
  const sameDay =
    startObj.getFullYear() === endObj.getFullYear() &&
    startObj.getMonth() === endObj.getMonth() &&
    startObj.getDate() === endObj.getDate();

  const rawEndMinutes = sameDay
    ? endObj.getHours() * 60 + endObj.getMinutes()
    : 24 * 60;
  const endMinutes = Math.min(24 * 60, Math.max(startMinutes + 15, rawEndMinutes));
  const scrollToHour = Math.max(0, Math.min(18, Math.floor(startMinutes / 60) - 2));
  const totalDiffMins = Math.max(1, Math.round((endObj.getTime() - startObj.getTime()) / 60000));

  return {
    isAllDay: false,
    startMinutes,
    endMinutes,
    isOvernight: !sameDay,
    scrollToHour,
    timeLabel: `${formatClock24(startObj)} – ${formatClock24(endObj)}`,
    durationLabel: formatDurationThai(totalDiffMins)
  };
}

/**
 * Returns the local Date representing the start day of a shared activity,
 * used to anchor the real ActivityModeWeekSpine (both 1-day and 7-day views).
 */
export function getSharedActivityAnchorDate(share) {
  if (!share || typeof share !== "object") return new Date();
  if (share.isAllDay && ISO_DATE_RE.test(String(share.startDate || ""))) {
    const [y, m, d] = share.startDate.split("-").map(Number);
    return new Date(y, m - 1, d, 12, 0, 0, 0);
  }
  const dt = new Date(share.startDateTime);
  if (Number.isNaN(dt.getTime())) return new Date();
  return new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), 12, 0, 0, 0);
}

/**
 * Converts a public shared activity payload into the Google Calendar event shape
 * consumed by the real ActivityModeWeekSpine (Day View & Week View).
 */
export function shareToGuestCalendarEvent(share) {
  if (!share || typeof share !== "object") return null;
  const id = `shared_${share.shareId || "preview"}`;
  const timeZone = share.timeZone || "Asia/Bangkok";
  const isAllDay = Boolean(share.isAllDay);
  const start = isAllDay
    ? { date: share.startDate }
    : { dateTime: share.startDateTime, timeZone };
  const end = isAllDay
    ? {
        date:
          share.endDate && ISO_DATE_RE.test(share.endDate) && share.endDate > share.startDate
            ? share.endDate
            : addDaysToIsoDate(share.startDate, 1)
      }
    : { dateTime: share.endDateTime, timeZone };

  return {
    id,
    summary: share.summary || "(ไม่มีชื่อกิจกรรม)",
    description: share.description || "",
    location: share.location || "",
    start,
    end,
    recurrence: Array.isArray(share.recurrence) ? share.recurrence : [],
    htmlLink: buildGoogleCalendarAddUrl(share)
  };
}

function parseUntilToken(raw) {
  const clean = String(raw || "").trim().toUpperCase();
  const utc = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utc) {
    const [, y, m, d, hh, mm, ss] = utc.map(Number);
    return new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  }
  const dateOnly = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    const [, y, m, d] = dateOnly.map(Number);
    return new Date(y, m - 1, d, 23, 59, 59, 999);
  }
  return null;
}

function parseRDateToken(raw) {
  const clean = String(raw || "").trim().toUpperCase();
  const utc = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utc) {
    const [, y, m, d, hh, mm, ss] = utc.map(Number);
    return new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  }
  const local = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (local) {
    const [, y, m, d, hh, mm, ss] = local.map(Number);
    return new Date(y, m - 1, d, hh, mm, ss, 0);
  }
  const dateOnly = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    const [, y, m, d] = dateOnly.map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  return null;
}

function expandOccurrenceDates(share, maxOccurrences = MAX_EXPANDED_OCCURRENCES) {
  const recLines = Array.isArray(share?.recurrence) ? share.recurrence : [];
  if (recLines.length === 0) return null;

  const isAllDay = Boolean(share.isAllDay);
  const startBase = isAllDay
    ? getSharedActivityAnchorDate(share)
    : new Date(share.startDateTime);
  if (Number.isNaN(startBase.getTime())) return null;

  // 1. Support standalone RDATE lines (used by T.i.M.E.S. for multi-day on/off rhythms)
  const rdateLine = recLines.find((line) => typeof line === "string" && /^RDATE[;:]/i.test(line.trim()));
  if (rdateLine) {
    const colonIdx = rdateLine.indexOf(":");
    const rawList = colonIdx >= 0 ? rdateLine.slice(colonIdx + 1).split(",") : [];
    const dates = [new Date(startBase)];
    const seen = new Set([startBase.getTime()]);
    for (const token of rawList) {
      const parsed = parseRDateToken(token);
      if (!parsed || Number.isNaN(parsed.getTime())) continue;
      if (!isAllDay) {
        parsed.setHours(startBase.getHours(), startBase.getMinutes(), startBase.getSeconds(), 0);
      }
      if (!seen.has(parsed.getTime())) {
        seen.add(parsed.getTime());
        dates.push(parsed);
      }
      if (dates.length >= maxOccurrences) break;
    }
    return dates.sort((a, b) => a.getTime() - b.getTime());
  }

  // 2. Support standard RRULE lines (DAILY / WEEKLY / MONTHLY / YEARLY)
  const rruleLine = recLines.find((line) => typeof line === "string" && /^RRULE:/i.test(line.trim()));
  if (!rruleLine) return null;

  const parts = {};
  for (const seg of rruleLine.trim().replace(/^RRULE:/i, "").split(";")) {
    const [k, v] = seg.split("=");
    if (k && v) parts[k.trim().toUpperCase()] = v.trim();
  }

  const freq = parts.FREQ;
  if (!freq) return null;
  const interval = Math.max(1, parseInt(parts.INTERVAL || "1", 10) || 1);
  const count = parts.COUNT ? Math.min(maxOccurrences, Math.max(1, parseInt(parts.COUNT, 10) || 1)) : maxOccurrences;
  const until = parts.UNTIL ? parseUntilToken(parts.UNTIL) : null;
  const results = [];

  if (freq === "DAILY") {
    for (let i = 0; results.length < count && i < maxOccurrences * 2; i += 1) {
      const candidate = new Date(startBase);
      candidate.setDate(startBase.getDate() + i * interval);
      if (until && candidate.getTime() > until.getTime()) break;
      results.push(candidate);
    }
    return results;
  }

  if (freq === "WEEKLY") {
    const byDays = parts.BYDAY
      ? parts.BYDAY.split(",")
          .map((d) => WEEKDAY_CODE_TO_INDEX[d.trim().toUpperCase()])
          .filter((n) => n !== undefined)
      : [startBase.getDay()];
    const daySet = new Set(byDays.length > 0 ? byDays : [startBase.getDay()]);
    const startMidnight = new Date(startBase.getFullYear(), startBase.getMonth(), startBase.getDate());
    const startWeekSunday = new Date(startMidnight);
    startWeekSunday.setDate(startMidnight.getDate() - startMidnight.getDay());

    for (let offset = 0; results.length < count && offset < 366 * 2; offset += 1) {
      const candidate = new Date(startBase);
      candidate.setDate(startBase.getDate() + offset);
      if (until && candidate.getTime() > until.getTime()) break;
      const candMidnight = new Date(candidate.getFullYear(), candidate.getMonth(), candidate.getDate());
      const daysSinceSunday = Math.floor((candMidnight.getTime() - startWeekSunday.getTime()) / 86400000);
      const weekIndex = Math.floor(daysSinceSunday / 7);
      if (weekIndex % interval === 0 && daySet.has(candidate.getDay())) {
        results.push(candidate);
      }
    }
    return results;
  }

  if (freq === "MONTHLY") {
    const targetDay = parts.BYMONTHDAY ? parseInt(parts.BYMONTHDAY, 10) || startBase.getDate() : startBase.getDate();
    for (let i = 0; results.length < count && i < maxOccurrences * 2; i += 1) {
      const totalMonths = startBase.getMonth() + i * interval;
      const y = startBase.getFullYear() + Math.floor(totalMonths / 12);
      const m = ((totalMonths % 12) + 12) % 12;
      const lastDayOfMonth = new Date(y, m + 1, 0).getDate();
      const d = Math.min(targetDay, lastDayOfMonth);
      const candidate = new Date(
        y,
        m,
        d,
        startBase.getHours(),
        startBase.getMinutes(),
        startBase.getSeconds(),
        0
      );
      if (candidate.getTime() < startBase.getTime()) continue;
      if (until && candidate.getTime() > until.getTime()) break;
      results.push(candidate);
    }
    return results;
  }

  if (freq === "YEARLY") {
    for (let i = 0; results.length < count && i < maxOccurrences; i += 1) {
      const candidate = new Date(startBase);
      candidate.setFullYear(startBase.getFullYear() + i * interval);
      if (until && candidate.getTime() > until.getTime()) break;
      results.push(candidate);
    }
    return results;
  }

  return null;
}

/**
 * Expands a shared activity (including recurring RRULE/RDATE series) into
 * Google-Calendar-shaped event instances so BOTH 1-day and 7-day timelines
 * display every recurring occurrence.
 */
export function expandSharedActivityEvents(share, { maxOccurrences = MAX_EXPANDED_OCCURRENCES } = {}) {
  const baseEvent = shareToGuestCalendarEvent(share);
  if (!baseEvent) return [];
  const occurrenceDates = expandOccurrenceDates(share, maxOccurrences);
  if (!occurrenceDates || occurrenceDates.length <= 1) {
    return [baseEvent];
  }

  const timeZone = share.timeZone || "Asia/Bangkok";
  const isAllDay = Boolean(share.isAllDay);
  const seriesId = baseEvent.id;

  if (isAllDay) {
    const startMs = getSharedActivityAnchorDate(share).getTime();
    const endIso =
      share.endDate && ISO_DATE_RE.test(share.endDate) && share.endDate > share.startDate
        ? share.endDate
        : addDaysToIsoDate(share.startDate, 1);
    const [ey, em, ed] = endIso.split("-").map(Number);
    const spanDays = Math.max(1, Math.round((new Date(ey, em - 1, ed, 12).getTime() - startMs) / 86400000));

    return occurrenceDates.map((dt, idx) => {
      const sIso = localDateToIsoDate(dt);
      const eIso = addDaysToIsoDate(sIso, spanDays);
      return {
        ...baseEvent,
        id: `${seriesId}_${idx}`,
        recurringEventId: seriesId,
        start: { date: sIso },
        end: { date: eIso }
      };
    });
  }

  const startMs = Date.parse(share.startDateTime);
  const endMs = Date.parse(share.endDateTime);
  const durationMs = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
    ? endMs - startMs
    : 60 * 60 * 1000;

  return occurrenceDates.map((dt, idx) => ({
    ...baseEvent,
    id: `${seriesId}_${idx}`,
    recurringEventId: seriesId,
    start: { dateTime: dt.toISOString(), timeZone },
    end: { dateTime: new Date(dt.getTime() + durationMs).toISOString(), timeZone }
  }));
}

export function formatSharedRecurrenceSummary(share) {
  if (!share || !Array.isArray(share.recurrence) || share.recurrence.length === 0) {
    return "";
  }
  try {
    const startDate = getSharedActivityAnchorDate(share);
    const parsed = parseRRule(share.recurrence, startDate);
    if (!parsed || parsed.freq === "NONE") return "ทำซ้ำ";
    return describeRepeat(parsed, startDate) || "ทำซ้ำ";
  } catch {
    return "ทำซ้ำ";
  }
}

function toScheduleEntries(items) {
  return (Array.isArray(items) ? items : []).map((activity) => ({
    id: activity?.id,
    title: activity?.summary || activity?.title || "",
    start: activityDate(activity?.start),
    end: activityDate(activity?.end),
    isAllDay: Boolean(activity?.start?.date && !activity?.start?.dateTime)
  }));
}

/**
 * Validates whether saving a shared activity onto the user's existing timeline
 * (both Guest Mode and signed-in Google Calendar) violates Activity Mode rules:
 *  - Overlapping more than `MAX_OVERLAP_STACKS` (2) concurrent layers
 *  - Sharing the exact same start minute with an existing timed activity
 * Ignores unsaved `isSharedPreview` items so the preview doesn't conflict with itself.
 */
export function validateSharedActivityForTimeline(share, existingActivities = [], limit = MAX_OVERLAP_STACKS) {
  if (!share || typeof share !== "object" || share.isAllDay) return { ok: true, violation: null, errorMessage: "" };
  const candidateEvents = expandSharedActivityEvents(share);
  if (candidateEvents.length === 0) return { ok: true, violation: null, errorMessage: "" };

  const existingReal = (Array.isArray(existingActivities) ? existingActivities : []).filter((item) => !item?.isSharedPreview);
  const existingEntries = toScheduleEntries(existingReal);
  const candidateEntries = toScheduleEntries(candidateEvents);
  const detail = detectScheduleConstraintDetail(existingEntries, [...existingEntries, ...candidateEntries], limit);
  if (!detail) return { ok: true, violation: null, errorMessage: "" };

  let whenText = "";
  if (detail.at instanceof Date && Number.isFinite(detail.at.getTime())) {
    const dateLabel = detail.at.toLocaleDateString("th-TH-u-ca-gregory", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const timeLabel = detail.at.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", hour12: false });
    whenText = ` ใน${dateLabel} เวลา ${timeLabel}`;
  }
  const conflictText = detail.conflictingTitles?.length ? ` (ชนกับ: ${detail.conflictingTitles.join(", ")})` : "";
  const reason = detail.rule === "same-start-time"
    ? `เวลาเริ่มกิจกรรมซ้อนกับกิจกรรมที่มีอยู่แล้วบน Timeline${whenText}${conflictText}`
    : `กิจกรรมซ้อนทับเกิน ${limit} ชั้น${whenText}${conflictText}`;
  return {
    ok: false,
    violation: detail,
    errorMessage: `ไม่สามารถบันทึกลง Timeline ได้: ${reason} — กรุณาเคลียร์กิจกรรมในวันที่เกี่ยวข้องออกก่อนแล้วลองบันทึกใหม่`
  };
}
