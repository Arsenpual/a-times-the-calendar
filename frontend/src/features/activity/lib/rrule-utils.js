// Small helper for converting between the repeat UI's plain state and the
// RRULE (iCal, RFC 5545) string Google Calendar's API expects in an event's
// `recurrence` array. We only build/parse the small subset of RRULE our UI
// exposes (FREQ, INTERVAL, BYDAY, COUNT, UNTIL) — Google is the source of
// truth for actually expanding the series, we never store occurrences
// ourselves.
import { getYearWeekRange } from "../../../shared/lib/date-utils.js";

const RRULE_WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export const MAX_REPEAT_OCCURRENCES = 28;

function toDateOnly(value) {
  const date = new Date(value);
  date.setHours(0, 0, 0, 0);
  return date;
}

function toDateInputValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Adds `months` to `date` without overflowing month-end days (e.g. Jan 31 + 1
 * month -> Feb 28/29 instead of Mar 3), preserving time-of-day.
 */
export function addMonthsClamped(value, months) {
  const source = new Date(value);
  const targetYear = source.getFullYear();
  const targetMonthIndex = source.getMonth() + months;
  const originalDay = source.getDate();
  const result = new Date(
    targetYear,
    targetMonthIndex,
    1,
    source.getHours(),
    source.getMinutes(),
    source.getSeconds(),
    source.getMilliseconds()
  );
  const daysInTargetMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(originalDay, daysInTargetMonth));
  return result;
}

/**
 * Formats an `UNTIL` date string ("YYYY-MM-DD") per RFC 5545:
 * - All-day (`VALUE=DATE`): bare `YYYYMMDD`
 * - Timed (`DATE-TIME`): UTC end-of-day (`23:59:59` local converted to `YYYYMMDDTHHMMSSZ`)
 */
export function formatRRuleUntil(dateStr, { isAllDay = false } = {}) {
  const match = String(dateStr || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  if (isAllDay) return `${match[1]}${match[2]}${match[3]}`;
  const [, y, m, d] = match.map(Number);
  const localEndOfDay = new Date(y, m - 1, d, 23, 59, 59, 0);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${localEndOfDay.getUTCFullYear()}` +
    `${pad(localEndOfDay.getUTCMonth() + 1)}` +
    `${pad(localEndOfDay.getUTCDate())}T` +
    `${pad(localEndOfDay.getUTCHours())}` +
    `${pad(localEndOfDay.getUTCMinutes())}` +
    `${pad(localEndOfDay.getUTCSeconds())}Z`
  );
}

function parseRRuleUntilToDateInput(rawUntil) {
  const clean = String(rawUntil || "").trim();
  const utcMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, m, d, hh, mm, ss] = utcMatch.map(Number);
    const localDate = new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
    return toDateInputValue(localDate);
  }
  const digits = clean.slice(0, 8);
  if (/^\d{8}$/.test(digits)) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
  }
  return "";
}

function normalizeByDayList(byDay, fallbackDayCode = null) {
  const list = Array.isArray(byDay) ? byDay : [];
  const ordered = RRULE_WEEKDAYS.filter((code) => list.includes(code));
  if (ordered.length > 0) return ordered;
  return fallbackDayCode && RRULE_WEEKDAYS.includes(fallbackDayCode) ? [fallbackDayCode] : [];
}

/**
 * Aligns `startDate` to the first calendar date on or after `startDate` that
 * matches `state`'s repeat rule (specifically `WEEKLY` `byDay`).
 * Example: if the activity is created on Sunday (`startDate` = Sunday) while
 * the repeat details specify Mon–Fri (`byDay: ["MO","TU","WE","TH","FR"]`),
 * returns Monday at the same time-of-day so Sunday is never counted as an
 * occurrence.
 */
export function alignStartToRepeatRule(state, startDate) {
  const start = new Date(startDate);
  if (Number.isNaN(start.getTime())) return start;
  if (!state || state.mode !== "custom" || state.freq !== "WEEKLY") return start;
  const byDay = normalizeByDayList(state.byDay);
  if (byDay.length === 0) return start;
  const weekdays = new Set(byDay);
  if (weekdays.has(RRULE_WEEKDAYS[start.getDay()])) return start;
  const aligned = new Date(start);
  for (let offset = 1; offset <= 7; offset += 1) {
    aligned.setDate(aligned.getDate() + 1);
    if (weekdays.has(RRULE_WEEKDAYS[aligned.getDay()])) {
      return aligned;
    }
  }
  return start;
}

/** Last permitted date for an UNTIL rule, so it cannot bypass COUNT's 28-occurrence cap. */
export function maxRepeatUntil(state, startDate, limit = MAX_REPEAT_OCCURRENCES) {
  const alignedStart = alignStartToRepeatRule(state, startDate);
  const start = toDateOnly(alignedStart);
  const interval = Math.max(1, Number(state?.interval) || 1);
  if (state?.freq === "DAILY") {
    const end = new Date(start);
    end.setDate(end.getDate() + (limit - 1) * interval);
    return toDateInputValue(end);
  }
  if (state?.freq === "MONTHLY") {
    const end = addMonthsClamped(start, (limit - 1) * interval);
    return toDateInputValue(end);
  }

  const weekdays = new Set(normalizeByDayList(state?.byDay, RRULE_WEEKDAYS[start.getDay()]));
  const [initialWeek] = getYearWeekRange(start);
  const cursor = new Date(start);
  let occurrences = 0;
  for (let guard = 0; guard < 10000; guard += 1) {
    const [cursorWeek] = getYearWeekRange(cursor);
    const weeksApart = Math.round((cursorWeek - initialWeek) / (7 * 24 * 60 * 60 * 1000));
    if (weeksApart % interval === 0 && weekdays.has(RRULE_WEEKDAYS[cursor.getDay()])) {
      occurrences += 1;
      if (occurrences === limit) return toDateInputValue(cursor);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return toDateInputValue(start);
}

const THAI_WEEKDAY_SHORT = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const THAI_WEEKDAY_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

/**
 * @typedef {object} RepeatState
 * @property {"none"|"custom"} mode
 * @property {"DAILY"|"WEEKLY"|"MONTHLY"} freq
 * @property {number} interval e.g. every 2 weeks
 * @property {string[]} byDay RRULE weekday codes, e.g. ["MO","WE"] (WEEKLY only)
 * @property {"never"|"count"|"until"} end
 * @property {number} count used when end === "count"
 * @property {string} until "YYYY-MM-DD" used when end === "until"
 */

/** @returns {RepeatState} */
export function defaultRepeatState(startDate) {
  return {
    mode: "none",
    freq: "WEEKLY",
    interval: 1,
    byDay: [RRULE_WEEKDAYS[startDate.getDay()]],
    end: "count",
    count: 12,
    until: ""
  };
}

/** Builds a single RRULE string from a RepeatState, strictly capped at MAX_REPEAT_OCCURRENCES (28). */
export function buildRRule(state, startDate = new Date(), options = {}) {
  if (!state || state.mode !== "custom") return null;
  const { isAllDay = false } = options;
  const alignedStart = alignStartToRepeatRule(state, startDate);

  const parts = [`FREQ=${state.freq}`];
  if (state.interval && state.interval > 1) {
    parts.push(`INTERVAL=${state.interval}`);
  }
  if (state.freq === "WEEKLY") {
    const byDay = normalizeByDayList(state.byDay);
    if (byDay.length > 0) {
      parts.push(`BYDAY=${byDay.join(",")}`);
    }
  }
  if (state.end === "until" && state.until) {
    const permittedUntil = maxRepeatUntil(state, alignedStart);
    const safeUntil = state.until > permittedUntil ? permittedUntil : state.until;
    const formattedUntil = formatRRuleUntil(safeUntil, { isAllDay });
    if (formattedUntil) parts.push(`UNTIL=${formattedUntil}`);
    else parts.push(`COUNT=${MAX_REPEAT_OCCURRENCES}`);
  } else {
    const safeCount = Math.min(MAX_REPEAT_OCCURRENCES, Math.max(1, Number(state.count) || MAX_REPEAT_OCCURRENCES));
    parts.push(`COUNT=${safeCount}`);
  }
  return `RRULE:${parts.join(";")}`;
}

/**
 * Parses the first RRULE found in a Google Calendar event's `recurrence`
 * array back into a RepeatState, for prefilling the form when editing.
 */
export function parseRRule(recurrence, startDate) {
  const base = defaultRepeatState(startDate);
  if (!Array.isArray(recurrence) || recurrence.length === 0) return base;

  const ruleLine = recurrence.find((line) => typeof line === "string" && line.startsWith("RRULE:"));
  if (!ruleLine) return base;

  const fields = Object.fromEntries(
    ruleLine
      .slice("RRULE:".length)
      .split(";")
      .map((pair) => pair.split("="))
  );

  const state = { ...base, mode: "custom" };
  if (fields.FREQ) state.freq = fields.FREQ;
  if (fields.INTERVAL) state.interval = parseInt(fields.INTERVAL, 10) || 1;
  if (fields.BYDAY) state.byDay = fields.BYDAY.split(",");
  if (fields.COUNT) {
    state.end = "count";
    state.count = parseInt(fields.COUNT, 10) || 1;
  } else if (fields.UNTIL) {
    state.end = "until";
    state.until = parseRRuleUntilToDateInput(fields.UNTIL);
  } else {
    state.end = "never";
  }
  return state;
}

/**
 * True if we can safely round-trip this event's RRULE through our simple UI.
 * Companion EXDATE / RDATE lines are allowed and preserved on save.
 */
export function isRuleEditable(recurrence) {
  if (!Array.isArray(recurrence) || recurrence.length === 0) return true;
  const rruleLines = [];
  for (const line of recurrence) {
    if (typeof line !== "string") return false;
    if (line.startsWith("RRULE:")) {
      rruleLines.push(line);
    } else if (!line.startsWith("EXDATE") && !line.startsWith("RDATE")) {
      return false;
    }
  }
  if (rruleLines.length > 1) return false;
  if (rruleLines.length === 0) return true;
  const supportedKeys = ["FREQ", "INTERVAL", "BYDAY", "COUNT", "UNTIL"];
  const keys = rruleLines[0]
    .slice("RRULE:".length)
    .split(";")
    .map((pair) => pair.split("=")[0]);
  return keys.every((k) => supportedKeys.includes(k));
}

/**
 * Merges a newly built RRULE (or null when repeat is turned off) with any
 * existing non-RRULE lines (such as EXDATE / RDATE) from `initialRecurrence`.
 */
export function mergeRecurrenceWithPreservedLines(rrule, initialRecurrence) {
  const preserved = Array.isArray(initialRecurrence)
    ? initialRecurrence.filter((line) => typeof line === "string" && !line.startsWith("RRULE:"))
    : [];
  if (!rrule) return [];
  return [rrule, ...preserved];
}

/**
 * Expands a RepeatState or Google Calendar `recurrence` array into concrete
 * `{ start: Date, end: Date }` occurrences, bounded by `limit` (default 28).
 */
export function expandRepeatOccurrences(repeatOrRecurrence, start, end, limit = MAX_REPEAT_OCCURRENCES) {
  if (!(start instanceof Date) || !(end instanceof Date) || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return [];
  }
  const state = Array.isArray(repeatOrRecurrence)
    ? parseRRule(repeatOrRecurrence, start)
    : repeatOrRecurrence;

  if (!state || state.mode !== "custom") {
    return [{ start, end }];
  }

  const durationMs = Math.max(0, end.getTime() - start.getTime());
  const alignedStart = alignStartToRepeatRule(state, start);
  const alignedEnd = new Date(alignedStart.getTime() + durationMs);
  const interval = Math.max(1, Number(state.interval) || 1);
  const maxCount = state.end === "count" && Number(state.count) > 0
    ? Math.min(limit, Number(state.count))
    : limit;
  const permittedUntil = maxRepeatUntil(state, alignedStart, limit);
  const untilDateStr = state.end === "until" && state.until
    ? (state.until > permittedUntil ? permittedUntil : state.until)
    : permittedUntil;

  const occurrences = [];
  if (state.freq === "DAILY") {
    for (let i = 0; i < maxCount; i += 1) {
      const occStart = new Date(alignedStart);
      occStart.setDate(occStart.getDate() + i * interval);
      if (toDateInputValue(occStart) > untilDateStr) break;
      occurrences.push({ start: occStart, end: new Date(occStart.getTime() + durationMs) });
    }
    return occurrences.length > 0 ? occurrences : [{ start: alignedStart, end: alignedEnd }];
  }

  if (state.freq === "MONTHLY") {
    for (let i = 0; i < maxCount; i += 1) {
      const occStart = addMonthsClamped(alignedStart, i * interval);
      if (toDateInputValue(occStart) > untilDateStr) break;
      occurrences.push({ start: occStart, end: new Date(occStart.getTime() + durationMs) });
    }
    return occurrences.length > 0 ? occurrences : [{ start: alignedStart, end: alignedEnd }];
  }

  // WEEKLY
  const weekdays = new Set(normalizeByDayList(state.byDay, RRULE_WEEKDAYS[alignedStart.getDay()]));
  const [initialWeek] = getYearWeekRange(toDateOnly(alignedStart));
  const cursor = new Date(alignedStart);
  for (let guard = 0; guard < 10000 && occurrences.length < maxCount; guard += 1) {
    const cursorDateStr = toDateInputValue(cursor);
    if (cursorDateStr > untilDateStr) break;
    const [cursorWeek] = getYearWeekRange(toDateOnly(cursor));
    const weeksApart = Math.round((cursorWeek - initialWeek) / (7 * 24 * 60 * 60 * 1000));
    if (weeksApart % interval === 0 && weekdays.has(RRULE_WEEKDAYS[cursor.getDay()])) {
      const occStart = new Date(cursor);
      occurrences.push({ start: occStart, end: new Date(occStart.getTime() + durationMs) });
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return occurrences.length > 0 ? occurrences : [{ start: alignedStart, end: alignedEnd }];
}

const FREQ_LABEL_TH = { DAILY: "วัน", WEEKLY: "สัปดาห์", MONTHLY: "เดือน" };

function formatThaiDate(dateStr) {
  const THAI_MONTHS_SHORT = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
  ];
  const [y, m, d] = dateStr.split("-").map(Number);
  return `${d} ${THAI_MONTHS_SHORT[m - 1]} ${y + 543}`;
}

/**
 * Human-readable Thai summary of a RepeatState + start date, for the
 * "🔁 เกิดซ้ำ..." preview line under the custom-repeat panel.
 */
export function describeRepeat(state, startDate) {
  if (!state || state.mode !== "custom") return "";

  const effectiveStart = alignStartToRepeatRule(state, startDate);
  const startLabel = formatThaiDate(toIsoDate(effectiveStart));
  const orderedByDay = normalizeByDayList(state.byDay);
  let whenPart;
  if (state.freq === "WEEKLY" && orderedByDay.length > 0) {
    const dayNames = orderedByDay
      .map((code) => THAI_WEEKDAY_FULL[RRULE_WEEKDAYS.indexOf(code)])
      .filter(Boolean);
    const dayList = dayNames.length > 1
      ? `${dayNames.slice(0, -1).join(", ")}และ${dayNames[dayNames.length - 1]}`
      : dayNames[0] || "";
    whenPart = state.interval > 1
      ? `ทุก ${state.interval} สัปดาห์ ในวัน${dayList}`
      : `ทุกวัน${dayList}`;
  } else {
    const unit = FREQ_LABEL_TH[state.freq] || state.freq;
    whenPart = state.interval > 1 ? `ทุก ${state.interval} ${unit}` : `ทุก${unit}`;
  }

  let endPart = "";
  if (state.end === "count" && state.count > 0) {
    endPart = ` — รวม ${Math.min(MAX_REPEAT_OCCURRENCES, state.count)} ครั้ง`;
  } else if (state.end === "until" && state.until) {
    endPart = ` — สิ้นสุดในวันที่ ${formatThaiDate(state.until)}`;
  }

  return `🔁 เกิดซ้ำ${whenPart} เริ่ม ${startLabel}${endPart}`;
}

function toIsoDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export { RRULE_WEEKDAYS };
