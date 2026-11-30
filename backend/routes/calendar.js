const express = require("express");
const { getFreshAccessToken, CalendarReauthRequiredError } = require("../lib/calendar-oauth.js");

const router = express.Router();
const EVENTS_BASE = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const MAX_REPEAT_OCCURRENCES = 28;
const RRULE_WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function dateOnly(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  date.setHours(0, 0, 0, 0);
  return date;
}

// Matches the frontend's Activity Week: seven-day blocks beginning 1 Jan,
// rather than the old Sunday-start calculation.
function activityWeekStart(value) {
  const date = dateOnly(value);
  if (!date) return null;
  const yearStart = new Date(date.getFullYear(), 0, 1);
  const dayIndex = Math.max(0, Math.floor((date - yearStart) / (24 * 60 * 60 * 1000)));
  const start = new Date(yearStart);
  start.setDate(start.getDate() + Math.floor(dayIndex / 7) * 7);
  return start;
}

function addMonthsClamped(value, months) {
  const source = new Date(value);
  const result = new Date(source.getFullYear(), source.getMonth() + months, 1);
  const daysInTargetMonth = new Date(result.getFullYear(), result.getMonth() + 1, 0).getDate();
  result.setDate(Math.min(source.getDate(), daysInTargetMonth));
  return result;
}

function parseUntilDateOnly(rawUntil) {
  const clean = String(rawUntil || "").trim();
  const utcMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, m, d, hh, mm, ss] = utcMatch.map(Number);
    return dateOnly(new Date(Date.UTC(y, m - 1, d, hh, mm, ss)));
  }
  const untilDigits = clean.slice(0, 8);
  if (!/^\d{8}$/.test(untilDigits)) return null;
  return new Date(Number(untilDigits.slice(0, 4)), Number(untilDigits.slice(4, 6)) - 1, Number(untilDigits.slice(6, 8)));
}

function alignWeeklyStart(start, weekdays) {
  if (weekdays.has(RRULE_WEEKDAYS[start.getDay()])) return new Date(start);
  const aligned = new Date(start);
  for (let offset = 1; offset <= 7; offset += 1) {
    aligned.setDate(aligned.getDate() + 1);
    if (weekdays.has(RRULE_WEEKDAYS[aligned.getDay()])) return aligned;
  }
  return new Date(start);
}

function occurrenceCountUntil(fields, startValue, limit) {
  const rawStart = dateOnly(startValue);
  const until = parseUntilDateOnly(fields.UNTIL);
  if (!rawStart || !until) return limit + 1;
  const interval = Math.max(1, Number(fields.INTERVAL) || 1);
  const frequency = fields.FREQ;

  if (frequency === "DAILY") {
    let count = 0;
    const cursor = new Date(rawStart);
    while (cursor <= until && count <= limit) {
      count += 1;
      cursor.setDate(cursor.getDate() + interval);
    }
    return count;
  }

  if (frequency === "MONTHLY") {
    let count = 0;
    for (let i = 0; count <= limit; i += 1) {
      const cursor = addMonthsClamped(rawStart, i * interval);
      if (cursor > until) break;
      count += 1;
    }
    return count;
  }

  if (frequency !== "WEEKLY") return limit + 1;
  const weekdays = new Set((fields.BYDAY || RRULE_WEEKDAYS[rawStart.getDay()]).split(",").filter(Boolean));
  const start = alignWeeklyStart(rawStart, weekdays);
  const initialWeek = activityWeekStart(start);
  const cursor = new Date(start);
  let count = 0;
  while (cursor <= until && count <= limit) {
    const cursorWeek = activityWeekStart(cursor);
    const weeksApart = Math.round((cursorWeek - initialWeek) / (7 * 24 * 60 * 60 * 1000));
    if (weeksApart % interval === 0 && weekdays.has(RRULE_WEEKDAYS[cursor.getDay()])) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

function assertRepeatOccurrenceLimit(event) {
  if (!Array.isArray(event?.recurrence)) return;
  const line = event.recurrence.find((rule) => typeof rule === "string" && rule.startsWith("RRULE:"));
  if (!line) return;
  const fields = Object.fromEntries(line.slice("RRULE:".length).split(";").map((part) => part.split("=")));
  if (!fields.COUNT && !fields.UNTIL) {
    const error = new Error(`กิจกรรมทำซ้ำได้สูงสุด ${MAX_REPEAT_OCCURRENCES} ครั้งต่อชุด`);
    error.status = 400;
    throw error;
  }
  const count = Number(fields.COUNT);
  if (fields.COUNT !== undefined && (!Number.isFinite(count) || count < 1 || count > MAX_REPEAT_OCCURRENCES)) {
    const error = new Error(`กิจกรรมทำซ้ำได้สูงสุด ${MAX_REPEAT_OCCURRENCES} ครั้งต่อชุด`);
    error.status = 400;
    throw error;
  }
  if (fields.UNTIL && occurrenceCountUntil(fields, event?.start?.dateTime || event?.start?.date, MAX_REPEAT_OCCURRENCES) > MAX_REPEAT_OCCURRENCES) {
    const error = new Error(`วันที่สิ้นสุดนี้ทำให้กิจกรรมเกิดเกิน ${MAX_REPEAT_OCCURRENCES} ครั้ง`);
    error.status = 400;
    throw error;
  }
}

function assertAllDayEventShape(event) {
  const isAllDay = Boolean(event?.start?.date || event?.end?.date);
  if (!isAllDay) return;
  const startDate = event?.start?.date;
  const endDate = event?.end?.date;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(startDate || "") || !datePattern.test(endDate || "") || endDate <= startDate) {
    const error = new Error("กิจกรรมทั้งวันต้องมีวันเริ่มและวันสิ้นสุดที่มากกว่าวันเริ่มอย่างน้อย 1 วัน");
    error.status = 400;
    throw error;
  }
  if (event.start?.dateTime || event.end?.dateTime) {
    const error = new Error("กิจกรรมทั้งวันต้องใช้ start.date และ end.date เท่านั้น");
    error.status = 400;
    throw error;
  }
}

function clearTimedFieldsForAllDayPatch(event) {
  if (!event?.start?.date || !event?.end?.date) return event;
  // PATCH merges nested EventDateTime objects. When a timed event is being
  // converted to all-day, omitting dateTime can leave the old dateTime and
  // timeZone attached to the nested object, which Calendar rejects as an
  // invalid start. Null explicitly clears those timed-only fields.
  return {
    ...event,
    start: { ...event.start, dateTime: null, timeZone: null },
    end: { ...event.end, dateTime: null, timeZone: null }
  };
}

function clearAllDayFieldsForTimedPatch(event) {
  if (!event?.start?.dateTime || !event?.end?.dateTime) return event;
  // The inverse conversion needs the same treatment: remove the old
  // date-only value before Calendar validates the new RFC3339 dateTime.
  return {
    ...event,
    start: { ...event.start, date: null },
    end: { ...event.end, date: null }
  };
}

async function calendarRequest(userId, url, options = {}) {
  const accessToken = await getFreshAccessToken(userId);
  const response = await fetch(url, {
    ...options,
    headers: { Authorization: `Bearer ${accessToken}`, ...(options.body ? { "Content-Type": "application/json" } : {}) }
  });
  if (response.status === 401 || response.status === 403) {
    throw new CalendarReauthRequiredError();
  }
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(`Google Calendar API error (${response.status}): ${text || "ไม่มีรายละเอียด"}`);
    error.status = response.status;
    throw error;
  }
  return text ? JSON.parse(text) : null;
}

router.get("/events", async (req, res, next) => {
  try {
    const params = new URLSearchParams(req.query);
    res.json(await calendarRequest(req.userId, `${EVENTS_BASE}?${params}`));
  } catch (error) { next(error); }
});

router.get("/events/:eventId/instances", async (req, res, next) => {
  try {
    const params = new URLSearchParams(req.query);
    const id = encodeURIComponent(req.params.eventId);
    res.json(await calendarRequest(req.userId, `${EVENTS_BASE}/${id}/instances?${params}`));
  } catch (error) { next(error); }
});

router.get("/events/:eventId", async (req, res, next) => {
  try { res.json(await calendarRequest(req.userId, `${EVENTS_BASE}/${encodeURIComponent(req.params.eventId)}`)); } catch (error) { next(error); }
});

router.post("/events", async (req, res, next) => {
  try { assertAllDayEventShape(req.body); assertRepeatOccurrenceLimit(req.body); res.status(201).json(await calendarRequest(req.userId, EVENTS_BASE, { method: "POST", body: JSON.stringify(req.body) })); } catch (error) { next(error); }
});

router.patch("/events/:eventId", async (req, res, next) => {
  try {
    const event = clearAllDayFieldsForTimedPatch(clearTimedFieldsForAllDayPatch(req.body));
    assertAllDayEventShape(event);
    assertRepeatOccurrenceLimit(event);
    res.json(await calendarRequest(req.userId, `${EVENTS_BASE}/${encodeURIComponent(req.params.eventId)}`, { method: "PATCH", body: JSON.stringify(event) }));
  } catch (error) { next(error); }
});

router.delete("/events/:eventId", async (req, res, next) => {
  try { await calendarRequest(req.userId, `${EVENTS_BASE}/${encodeURIComponent(req.params.eventId)}`, { method: "DELETE" }); res.status(204).end(); } catch (error) { next(error); }
});

module.exports = router;
