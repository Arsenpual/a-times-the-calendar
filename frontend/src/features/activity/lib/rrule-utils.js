// Small helper for converting between the repeat UI's plain state and the
// RRULE / RDATE (iCal, RFC 5545) strings Google Calendar's API expects in an
// event's `recurrence` array. Standard DAILY/WEEKLY/MONTHLY series emit an
// RRULE; multi-day consecutive on/off daily rhythms (e.g. do 2 days, skip 2
// days) emit a bounded standalone RDATE line so Google Calendar stores the
// entire schedule as a single native recurring series.
import { getYearWeekRange } from "../../../shared/lib/date-utils.js";

const RRULE_WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export const MIN_REPEAT_OCCURRENCES = 2;
export const MAX_REPEAT_OCCURRENCES = 28;
export const MAX_DAILY_ON_OFF_DAYS = 14;
export const MAX_DAILY_OFF_DAYS = 31;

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

function clampInt(value, min, max, fallback) {
  const parsed = parseInt(value, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

/**
 * Resolves `{ onDays, offDays }` for a DAILY repeat state.
 * Falls back gracefully to legacy `{ interval }` when onDays/offDays are omitted.
 */
export function resolveDailyOnOff(state) {
  if (state?.onDays !== undefined || state?.offDays !== undefined) {
    return {
      onDays: clampInt(state?.onDays, 1, MAX_DAILY_ON_OFF_DAYS, 1),
      offDays: clampInt(state?.offDays, 0, MAX_DAILY_OFF_DAYS, 0)
    };
  }
  const interval = Math.max(1, Number(state?.interval) || 1);
  return {
    onDays: 1,
    offDays: Math.min(MAX_DAILY_OFF_DAYS, interval - 1)
  };
}

function usesDailyRdate(state) {
  if (state?.freq !== "DAILY") return false;
  const { onDays, offDays } = resolveDailyOnOff(state);
  return onDays > 1 && offDays > 0;
}

function formatUtcTimestamp(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function formatCompactDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}`;
}

function parseRDateTokenToLocalDate(token) {
  const clean = String(token || "").trim().toUpperCase();
  const utcMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, m, d, hh, mm, ss] = utcMatch.map(Number);
    return new Date(Date.UTC(y, m - 1, d, hh, mm, ss));
  }
  const localMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})$/);
  if (localMatch) {
    const [, y, m, d, hh, mm, ss] = localMatch.map(Number);
    return new Date(y, m - 1, d, hh, mm, ss, 0);
  }
  const dateMatch = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateMatch) {
    const [, y, m, d] = dateMatch.map(Number);
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  return null;
}

function inferOnOffFromDayOffsets(offsets) {
  const uniqueSorted = [...new Set(offsets.filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  if (uniqueSorted.length <= 1 || uniqueSorted[0] !== 0) {
    return { onDays: 1, offDays: 0 };
  }
  for (let onDays = 1; onDays <= MAX_DAILY_ON_OFF_DAYS; onDays += 1) {
    for (let offDays = 1; offDays <= MAX_DAILY_OFF_DAYS; offDays += 1) {
      const period = onDays + offDays;
      const generated = [];
      for (let day = 0; generated.length < uniqueSorted.length && day < 2000; day += 1) {
        if (day % period < onDays) generated.push(day);
      }
      if (
        generated.length === uniqueSorted.length &&
        generated.every((val, idx) => val === uniqueSorted[idx])
      ) {
        return { onDays, offDays };
      }
    }
  }
  return { onDays: 1, offDays: 0 };
}

function maxOnOffRepeatUntil(onDays, offDays, startDateOnly, limit = MAX_REPEAT_OCCURRENCES) {
  const period = onDays + offDays;
  let count = 0;
  for (let dayOffset = 0; dayOffset < 2000; dayOffset += 1) {
    if (dayOffset % period < onDays) {
      count += 1;
      if (count === limit) {
        const end = new Date(startDateOnly);
        end.setDate(end.getDate() + dayOffset);
        return toDateInputValue(end);
      }
    }
  }
  return toDateInputValue(startDateOnly);
}

/**
 * Computes active day offsets (e.g. 0, 1, 4, 5, ...) for DAILY onDays/offDays,
 * respecting `count`, `until`, and `limit` (default MAX_REPEAT_OCCURRENCES).
 */
export function computeDailyOnOffOffsets(state, startDate, limit = MAX_REPEAT_OCCURRENCES) {
  const { onDays, offDays } = resolveDailyOnOff(state);
  const start = toDateOnly(startDate);
  if (Number.isNaN(start.getTime())) return [0];

  const period = onDays + offDays;
  const maxCount = state?.end === "count" && Number(state?.count) > 0
    ? Math.min(limit, Math.max(1, Number(state.count)))
    : limit;
  const permittedUntil = maxOnOffRepeatUntil(onDays, offDays, start, limit);
  const untilDateStr = state?.end === "until" && state?.until
    ? (state.until > permittedUntil ? permittedUntil : state.until)
    : permittedUntil;

  const offsets = [];
  for (let dayOffset = 0; offsets.length < maxCount && dayOffset < 2000; dayOffset += 1) {
    if (dayOffset % period >= onDays) continue;
    const candidate = new Date(start);
    candidate.setDate(candidate.getDate() + dayOffset);
    if (toDateInputValue(candidate) > untilDateStr) break;
    offsets.push(dayOffset);
  }
  return offsets.length > 0 ? offsets : [0];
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
  return formatUtcTimestamp(localEndOfDay);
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
  if (state?.freq === "DAILY") {
    const { onDays, offDays } = resolveDailyOnOff(state);
    if (onDays > 1 && offDays > 0) {
      return maxOnOffRepeatUntil(onDays, offDays, start, limit);
    }
    const effectiveInterval = offDays === 0 ? 1 : 1 + offDays;
    const end = new Date(start);
    end.setDate(end.getDate() + (limit - 1) * effectiveInterval);
    return toDateInputValue(end);
  }
  const interval = Math.max(1, Number(state?.interval) || 1);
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

const THAI_WEEKDAY_FULL = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

/**
 * @typedef {object} RepeatState
 * @property {"none"|"custom"} mode
 * @property {"DAILY"|"WEEKLY"|"MONTHLY"} freq
 * @property {number} interval e.g. every 2 weeks
 * @property {number} onDays consecutive active days for DAILY (default 1)
 * @property {number} offDays rest days between active runs for DAILY (default 0)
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
    onDays: 1,
    offDays: 0,
    byDay: [RRULE_WEEKDAYS[startDate.getDay()]],
    end: "count",
    count: 12,
    until: ""
  };
}

/**
 * Counts how many concrete occurrences a RepeatState produces from `startDate`.
 * A recurring activity must have at least MIN_REPEAT_OCCURRENCES (2) occurrences.
 */
export function countRepeatOccurrences(state, startDate = new Date()) {
  if (!state || state.mode !== "custom") return 1;
  const start = startDate instanceof Date && !Number.isNaN(startDate.getTime()) ? startDate : new Date();
  const end = new Date(start.getTime() + 60 * 60000);
  return expandRepeatOccurrences(state, start, end, MAX_REPEAT_OCCURRENCES).length;
}

/**
 * Builds a single RRULE or standalone RDATE string from a RepeatState,
 * strictly bounded to MIN_REPEAT_OCCURRENCES (2) .. MAX_REPEAT_OCCURRENCES (28).
 * Returns null if the repeat rule resolves to fewer than 2 occurrences.
 */
export function buildRRule(state, startDate = new Date(), options = {}) {
  if (!state || state.mode !== "custom") return null;
  if (countRepeatOccurrences(state, startDate) < MIN_REPEAT_OCCURRENCES) return null;
  const { isAllDay = false } = options;
  const alignedStart = alignStartToRepeatRule(state, startDate);

  if (usesDailyRdate(state)) {
    const offsets = computeDailyOnOffOffsets(state, alignedStart, MAX_REPEAT_OCCURRENCES);
    if (offsets.length < MIN_REPEAT_OCCURRENCES) {
      return null;
    }
    const extraDates = offsets.slice(1).map((dayOffset) => {
      const occ = new Date(alignedStart);
      occ.setDate(occ.getDate() + dayOffset);
      return isAllDay ? formatCompactDate(occ) : formatUtcTimestamp(occ);
    });
    return isAllDay
      ? `RDATE;VALUE=DATE:${extraDates.join(",")}`
      : `RDATE;VALUE=DATE-TIME:${extraDates.join(",")}`;
  }

  const parts = [`FREQ=${state.freq}`];
  const effectiveInterval = state.freq === "DAILY"
    ? (() => {
        const { offDays } = resolveDailyOnOff(state);
        return offDays === 0 ? 1 : 1 + offDays;
      })()
    : Math.max(1, Number(state.interval) || 1);

  if (effectiveInterval > 1) {
    parts.push(`INTERVAL=${effectiveInterval}`);
  }
  if (state.freq === "WEEKLY") {
    const byDay = normalizeByDayList(state.byDay);
    if (byDay.length > 0) {
      parts.push(`BYDAY=${byDay.join(",")}`);
    }
  }
  if (state.end === "until" && state.until) {
    // Convert `until` into the exact formula-verified occurrence COUNT so Google
    // Calendar never drifts by ±1 day due to UTC UNTIL boundaries or WKST differences.
    const exactCount = Math.min(MAX_REPEAT_OCCURRENCES, countRepeatOccurrences(state, alignedStart));
    if (exactCount < MIN_REPEAT_OCCURRENCES) return null;
    parts.push(`COUNT=${exactCount}`);
  } else {
    const safeCount = Math.min(MAX_REPEAT_OCCURRENCES, Math.max(1, Number(state.count) || MAX_REPEAT_OCCURRENCES));
    if (safeCount < MIN_REPEAT_OCCURRENCES) return null;
    parts.push(`COUNT=${safeCount}`);
  }
  return `RRULE:${parts.join(";")}`;
}

/**
 * Parses the first RRULE or standalone RDATE found in a Google Calendar
 * event's `recurrence` array back into a RepeatState, for prefilling edits.
 */
export function parseRRule(recurrence, startDate) {
  const base = defaultRepeatState(startDate);
  if (!Array.isArray(recurrence) || recurrence.length === 0) return base;

  const ruleLine = recurrence.find((line) => typeof line === "string" && /^RRULE:/i.test(line.trim()));
  if (ruleLine) {
    const fields = Object.fromEntries(
      ruleLine
        .trim()
        .slice("RRULE:".length)
        .split(";")
        .map((pair) => pair.trim())
        .filter(Boolean)
        .map((pair) => {
          const eqIdx = pair.indexOf("=");
          if (eqIdx <= 0) return [pair.toUpperCase(), ""];
          return [pair.slice(0, eqIdx).trim().toUpperCase(), pair.slice(eqIdx + 1).trim().toUpperCase()];
        })
    );

    const state = { ...base, mode: "custom" };
    if (fields.FREQ) state.freq = fields.FREQ;
    if (fields.INTERVAL) state.interval = parseInt(fields.INTERVAL, 10) || 1;
    if (state.freq === "DAILY") {
      state.onDays = 1;
      state.offDays = Math.min(MAX_DAILY_OFF_DAYS, Math.max(0, state.interval - 1));
    }
    if (fields.BYDAY) state.byDay = fields.BYDAY.split(",").map((d) => d.trim()).filter(Boolean);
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

  const rdateLine = recurrence.find((line) => typeof line === "string" && /^RDATE[:;]/i.test(line));
  if (rdateLine) {
    const colonIdx = rdateLine.indexOf(":");
    const rawValues = colonIdx >= 0 ? rdateLine.slice(colonIdx + 1) : "";
    const baseDay = toDateOnly(startDate);
    const offsets = [0];
    for (const token of rawValues.split(",").map((t) => t.trim()).filter(Boolean)) {
      const parsed = parseRDateTokenToLocalDate(token);
      if (!parsed || Number.isNaN(parsed.getTime())) continue;
      const dayDiff = Math.round((toDateOnly(parsed).getTime() - baseDay.getTime()) / 86400000);
      if (dayDiff >= 0) offsets.push(dayDiff);
    }
    const uniqueOffsets = [...new Set(offsets)].sort((a, b) => a - b);
    const inferred = inferOnOffFromDayOffsets(uniqueOffsets);
    return {
      ...base,
      mode: "custom",
      freq: "DAILY",
      interval: inferred.onDays === 1 ? 1 + inferred.offDays : 1,
      onDays: inferred.onDays,
      offDays: inferred.offDays,
      end: "count",
      count: Math.min(MAX_REPEAT_OCCURRENCES, Math.max(1, uniqueOffsets.length))
    };
  }

  return base;
}

/**
 * True if we can safely round-trip this event's recurrence through our UI.
 * Supports either 1 RRULE (+ optional EXDATE/RDATE) or 1 standalone RDATE.
 */
export function isRuleEditable(recurrence) {
  if (!Array.isArray(recurrence) || recurrence.length === 0) return true;
  const rruleLines = [];
  const rdateLines = [];
  for (const line of recurrence) {
    if (typeof line !== "string") return false;
    const trimmed = line.trim();
    if (/^RRULE:/i.test(trimmed)) {
      rruleLines.push(trimmed);
    } else if (/^RDATE[:;]/i.test(trimmed)) {
      rdateLines.push(trimmed);
    } else if (!/^EXDATE[:;]/i.test(trimmed)) {
      return false;
    }
  }
  if (rruleLines.length > 1) return false;
  if (rruleLines.length === 0) {
    return rdateLines.length <= 1;
  }
  const supportedKeys = ["FREQ", "INTERVAL", "BYDAY", "COUNT", "UNTIL", "WKST"];
  const supportedFreqs = ["DAILY", "WEEKLY", "MONTHLY"];
  const pairs = rruleLines[0]
    .slice("RRULE:".length)
    .split(";")
    .map((pair) => pair.trim())
    .filter(Boolean);
  let freq = "";
  for (const pair of pairs) {
    const eqIdx = pair.indexOf("=");
    if (eqIdx <= 0) return false;
    const key = pair.slice(0, eqIdx).trim().toUpperCase();
    const val = pair.slice(eqIdx + 1).trim().toUpperCase();
    if (!supportedKeys.includes(key)) return false;
    if (key === "FREQ") freq = val;
  }
  return supportedFreqs.includes(freq);
}

/**
 * Merges a newly built RRULE or standalone RDATE (or null when repeat is off)
 * with preserved EXDATE lines from `initialRecurrence`. Never emits both RRULE
 * and RDATE together.
 */
export function mergeRecurrenceWithPreservedLines(ruleLine, initialRecurrence) {
  if (!ruleLine) return [];
  const isRdate = /^RDATE[:;]/i.test(ruleLine);
  const preserved = Array.isArray(initialRecurrence)
    ? initialRecurrence.filter((line) => (
      typeof line === "string" &&
      !line.startsWith("RRULE:") &&
      !/^RDATE[:;]/i.test(line) &&
      (!isRdate || !/^EXDATE[:;]/i.test(line))
    ))
    : [];
  return [ruleLine, ...preserved];
}

/**
 * Expands a RepeatState or Google Calendar `recurrence` array into concrete
 * `{ start: Date, end: Date }` occurrences, bounded by `limit` (default 28).
 */
export function expandRepeatOccurrences(repeatOrRecurrence, start, end, limit = MAX_REPEAT_OCCURRENCES) {
  if (!(start instanceof Date) || !(end instanceof Date) || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return [];
  }

  if (Array.isArray(repeatOrRecurrence)) {
    const hasRrule = repeatOrRecurrence.some((line) => typeof line === "string" && line.startsWith("RRULE:"));
    const rdateLine = !hasRrule
      ? repeatOrRecurrence.find((line) => typeof line === "string" && /^RDATE[:;]/i.test(line))
      : null;
    if (rdateLine) {
      const durationMs = Math.max(0, end.getTime() - start.getTime());
      const occurrences = [{ start, end }];
      const colonIdx = rdateLine.indexOf(":");
      const rawValues = colonIdx >= 0 ? rdateLine.slice(colonIdx + 1) : "";
      const seenKeys = new Set([start.getTime()]);
      for (const token of rawValues.split(",").map((t) => t.trim()).filter(Boolean)) {
        if (occurrences.length >= limit) break;
        const parsed = parseRDateTokenToLocalDate(token);
        if (!parsed || Number.isNaN(parsed.getTime())) continue;
        if (seenKeys.has(parsed.getTime())) continue;
        seenKeys.add(parsed.getTime());
        occurrences.push({ start: parsed, end: new Date(parsed.getTime() + durationMs) });
      }
      return occurrences.sort((a, b) => a.start.getTime() - b.start.getTime());
    }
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

  if (state.freq === "DAILY") {
    if (usesDailyRdate(state)) {
      const offsets = computeDailyOnOffOffsets(state, alignedStart, limit);
      return offsets.map((dayOffset) => {
        const occStart = new Date(alignedStart);
        occStart.setDate(occStart.getDate() + dayOffset);
        return { start: occStart, end: new Date(occStart.getTime() + durationMs) };
      });
    }
    const { offDays } = resolveDailyOnOff(state);
    const effectiveInterval = offDays === 0 ? 1 : 1 + offDays;
    const maxCount = state.end === "count" && Number(state.count) > 0
      ? Math.min(limit, Number(state.count))
      : limit;
    const permittedUntil = maxRepeatUntil(state, alignedStart, limit);
    const untilDateStr = state.end === "until" && state.until
      ? (state.until > permittedUntil ? permittedUntil : state.until)
      : permittedUntil;

    const occurrences = [];
    for (let i = 0; i < maxCount; i += 1) {
      const occStart = new Date(alignedStart);
      occStart.setDate(occStart.getDate() + i * effectiveInterval);
      if (toDateInputValue(occStart) > untilDateStr) break;
      occurrences.push({ start: occStart, end: new Date(occStart.getTime() + durationMs) });
    }
    return occurrences.length > 0 ? occurrences : [{ start: alignedStart, end: alignedEnd }];
  }

  const interval = Math.max(1, Number(state.interval) || 1);
  const maxCount = state.end === "count" && Number(state.count) > 0
    ? Math.min(limit, Number(state.count))
    : limit;
  const permittedUntil = maxRepeatUntil(state, alignedStart, limit);
  const untilDateStr = state.end === "until" && state.until
    ? (state.until > permittedUntil ? permittedUntil : state.until)
    : permittedUntil;

  const occurrences = [];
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
  const safeStart = startDate instanceof Date && !Number.isNaN(startDate.getTime()) ? startDate : new Date();
  const occurrences = expandRepeatOccurrences(
    state,
    safeStart,
    new Date(safeStart.getTime() + 60 * 60000),
    MAX_REPEAT_OCCURRENCES
  );
  if (occurrences.length < MIN_REPEAT_OCCURRENCES) {
    return "ℹ เหลือเพียง 1 ครั้ง — จะยกเลิกการทำซ้ำและบันทึกเป็นกิจกรรมเดี่ยวอัตโนมัติ (ต้องทำซ้ำอย่างน้อย 2 ครั้ง)";
  }

  const effectiveStart = occurrences[0].start;
  const lastDateStr = toIsoDate(occurrences[occurrences.length - 1].start);
  const startLabel = formatThaiDate(toIsoDate(effectiveStart));
  let whenPart;

  if (state.freq === "DAILY") {
    const { onDays, offDays } = resolveDailyOnOff(state);
    if (offDays === 0) {
      whenPart = "ทุกวัน";
    } else {
      whenPart = `ทำ ${onDays} วัน เว้น ${offDays} วัน`;
    }
  } else {
    const orderedByDay = normalizeByDayList(state.byDay);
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
  }

  let endPart = "";
  if (state.end === "until" && state.until) {
    endPart = lastDateStr === state.until
      ? ` — รวม ${occurrences.length} ครั้ง · สิ้นสุดวันที่ ${formatThaiDate(lastDateStr)}`
      : ` — รวม ${occurrences.length} ครั้ง · ครั้งสุดท้ายจริงวันที่ ${formatThaiDate(lastDateStr)} (เลือกถึง ${formatThaiDate(state.until)})`;
  } else {
    endPart = ` — รวม ${occurrences.length} ครั้ง · ครั้งสุดท้ายวันที่ ${formatThaiDate(lastDateStr)}`;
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
