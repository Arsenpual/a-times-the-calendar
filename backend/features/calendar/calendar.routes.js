const express = require("express");
const {
  getFreshAccessToken: defaultGetFreshAccessToken,
  clearAccessTokenCache: defaultClearAccessTokenCache,
  CalendarReauthRequiredError
} = require("./calendar-oauth.js");
const { lockedActivitiesCol: defaultLockedActivitiesCol } = require("../../shared/db/firestore-db.js");
const { isPlainObject, isActivityLocked } = require("../../shared/security/validation.js");

const EVENTS_BASE = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const MAX_REPEAT_OCCURRENCES = 28;
const MAX_RRULE_INTERVAL = 52;
const MAX_RRULE_SPAN_MS = 5 * 366 * 24 * 60 * 60 * 1000;
const MAX_RRULE_ITERATIONS = 2000;
const MAX_RECURRENCE_LINES = 20;
const MAX_RECURRENCE_LINE_LENGTH = 640;
const RRULE_WEEKDAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const RRULE_WEEKDAY_SET = new Set(RRULE_WEEKDAYS);
const ALLOWED_RRULE_FREQS = new Set(["DAILY", "WEEKLY", "MONTHLY"]);
const ALLOWED_LIST_QUERY_PARAMS = new Set([
  "timeMin",
  "timeMax",
  "singleEvents",
  "orderBy",
  "maxResults",
  "pageToken",
  "q",
  "timeZone",
  "showDeleted"
]);
const ALLOWED_INSTANCES_QUERY_PARAMS = new Set([
  "timeMin",
  "timeMax",
  "singleEvents",
  "orderBy",
  "maxResults",
  "pageToken",
  "timeZone",
  "showDeleted",
  "originalStart"
]);
const ALLOWED_EVENT_BODY_FIELDS = [
  "summary",
  "description",
  "start",
  "end",
  "recurrence",
  "location",
  "colorId",
  "reminders",
  "extendedProperties",
  "transparency",
  "visibility",
  "status"
];
const ALLOWED_EVENT_TIME_FIELDS = ["date", "dateTime", "timeZone"];
const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;

function badRequest(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function isValidCalendarEventId(eventId) {
  if (typeof eventId !== "string") return false;
  if (!eventId || eventId.trim() !== eventId || eventId.length > 1024) return false;
  if (eventId === "." || eventId === "..") return false;
  if (eventId.includes("/") || eventId.includes("\\")) return false;
  if (CONTROL_CHAR_RE.test(eventId)) return false;
  return true;
}

function buildAllowedQueryParams(rawQuery, allowedSet) {
  const params = new URLSearchParams();
  if (!rawQuery || typeof rawQuery !== "object") return params;
  for (const [key, rawValue] of Object.entries(rawQuery)) {
    if (!allowedSet.has(key)) continue;
    const value = Array.isArray(rawValue) ? rawValue[0] : rawValue;
    if (typeof value !== "string" || value.length === 0 || value.length > 256 || CONTROL_CHAR_RE.test(value)) continue;
    if (key === "maxResults") {
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1) continue;
      params.set(key, String(Math.min(parsed, 250)));
      continue;
    }
    params.set(key, value);
  }
  return params;
}

function sanitizeEventTimeObject(rawTime, label) {
  if (rawTime === undefined) return undefined;
  if (!isPlainObject(rawTime)) throw badRequest(`${label} ไม่ถูกต้อง`);
  const cleaned = {};
  for (const key of ALLOWED_EVENT_TIME_FIELDS) {
    if (!Object.hasOwn(rawTime, key)) continue;
    const value = rawTime[key];
    if (value !== null && (typeof value !== "string" || value.length > 128 || CONTROL_CHAR_RE.test(value))) {
      throw badRequest(`${label}.${key} ไม่ถูกต้อง`);
    }
    cleaned[key] = value;
  }
  return cleaned;
}

function sanitizeCalendarEventBody(rawBody) {
  if (!isPlainObject(rawBody)) {
    throw badRequest("ข้อมูลกิจกรรมไม่ถูกต้อง");
  }
  const cleaned = {};
  for (const key of ALLOWED_EVENT_BODY_FIELDS) {
    if (!Object.hasOwn(rawBody, key)) continue;
    cleaned[key] = rawBody[key];
  }
  if (cleaned.summary !== undefined && cleaned.summary !== null && (typeof cleaned.summary !== "string" || cleaned.summary.length > 1024)) {
    throw badRequest("ชื่อกิจกรรมต้องเป็นข้อความยาวไม่เกิน 1024 ตัวอักษร");
  }
  if (cleaned.description !== undefined && cleaned.description !== null && (typeof cleaned.description !== "string" || cleaned.description.length > 10000)) {
    throw badRequest("รายละเอียดกิจกรรมยาวเกินกำหนด");
  }
  if (cleaned.location !== undefined && cleaned.location !== null && (typeof cleaned.location !== "string" || cleaned.location.length > 1024)) {
    throw badRequest("สถานที่ยาวเกินกำหนด");
  }
  if (cleaned.colorId !== undefined && cleaned.colorId !== null && (typeof cleaned.colorId !== "string" || cleaned.colorId.length > 32)) {
    throw badRequest("colorId ไม่ถูกต้อง");
  }
  if (Object.hasOwn(cleaned, "start")) {
    cleaned.start = sanitizeEventTimeObject(cleaned.start, "start");
  }
  if (Object.hasOwn(cleaned, "end")) {
    cleaned.end = sanitizeEventTimeObject(cleaned.end, "end");
  }
  return cleaned;
}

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
  const clean = String(rawUntil || "").trim().toUpperCase();
  const utcMatch = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/);
  if (utcMatch) {
    const [, y, m, d, hh, mm, ss] = utcMatch.map(Number);
    if (m < 1 || m > 12 || d < 1 || d > 31 || hh > 23 || mm > 59 || ss > 59) return null;
    return dateOnly(new Date(Date.UTC(y, m - 1, d, hh, mm, ss)));
  }
  if (!/^\d{8}$/.test(clean)) return null;
  const year = Number(clean.slice(0, 4));
  const month = Number(clean.slice(4, 6));
  const day = Number(clean.slice(6, 8));
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return new Date(year, month - 1, day);
}

function parseRruleFields(rruleBody) {
  const fields = Object.create(null);
  const parts = String(rruleBody || "").split(";").map((part) => part.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > 20) {
    throw badRequest("รูปแบบกฎการทำซ้ำ (RRULE) ไม่ถูกต้อง");
  }
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0 || eqIndex === part.length - 1) {
      throw badRequest("รูปแบบกฎการทำซ้ำ (RRULE) ไม่ถูกต้อง");
    }
    const key = part.slice(0, eqIndex).trim().toUpperCase();
    const val = part.slice(eqIndex + 1).trim().toUpperCase();
    if (!/^[A-Z0-9_-]{1,32}$/.test(key) || !val) {
      throw badRequest("รูปแบบกฎการทำซ้ำ (RRULE) ไม่ถูกต้อง");
    }
    if (key in fields) {
      throw badRequest("กฎการทำซ้ำ (RRULE) มีพารามิเตอร์ซ้ำกัน");
    }
    fields[key] = val;
  }
  return fields;
}

function parseAndValidateRruleInterval(rawInterval) {
  if (rawInterval === undefined) return 1;
  if (!/^\d+$/.test(String(rawInterval))) {
    throw badRequest(`INTERVAL ของกิจกรรมทำซ้ำต้องเป็นจำนวนเต็ม 1 ถึง ${MAX_RRULE_INTERVAL}`);
  }
  const interval = Number(rawInterval);
  if (!Number.isInteger(interval) || interval < 1 || interval > MAX_RRULE_INTERVAL) {
    throw badRequest(`INTERVAL ของกิจกรรมทำซ้ำต้องอยู่ระหว่าง 1 ถึง ${MAX_RRULE_INTERVAL}`);
  }
  return interval;
}

function parseAndValidateByDay(rawByDay, fallbackWeekday) {
  if (rawByDay === undefined) {
    return new Set([fallbackWeekday]);
  }
  const tokens = String(rawByDay).split(",").map((item) => item.trim().toUpperCase());
  if (tokens.length === 0 || tokens.length > RRULE_WEEKDAYS.length) {
    throw badRequest("BYDAY ของกิจกรรมทำซ้ำไม่ถูกต้อง");
  }
  const weekdays = new Set();
  for (const token of tokens) {
    if (!RRULE_WEEKDAY_SET.has(token)) {
      throw badRequest(`BYDAY ของกิจกรรมทำซ้ำไม่ถูกต้อง (${token || "ว่าง"})`);
    }
    weekdays.add(token);
  }
  return weekdays;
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
  if (until < rawStart) return limit + 1;
  if (until.getTime() - rawStart.getTime() > MAX_RRULE_SPAN_MS) return limit + 1;
  const interval = parseAndValidateRruleInterval(fields.INTERVAL);
  const frequency = fields.FREQ;

  if (frequency === "DAILY") {
    let count = 0;
    let iterations = 0;
    const cursor = new Date(rawStart);
    while (cursor <= until && count <= limit) {
      iterations += 1;
      if (iterations > MAX_RRULE_ITERATIONS) return limit + 1;
      count += 1;
      cursor.setDate(cursor.getDate() + interval);
    }
    return count;
  }

  if (frequency === "MONTHLY") {
    let count = 0;
    for (let i = 0; count <= limit; i += 1) {
      if (i >= MAX_RRULE_ITERATIONS) return limit + 1;
      const cursor = addMonthsClamped(rawStart, i * interval);
      if (cursor > until) break;
      count += 1;
    }
    return count;
  }

  if (frequency !== "WEEKLY") return limit + 1;
  const weekdays = parseAndValidateByDay(fields.BYDAY, RRULE_WEEKDAYS[rawStart.getDay()]);
  const start = alignWeeklyStart(rawStart, weekdays);
  const initialWeek = activityWeekStart(start);
  const cursor = new Date(start);
  let count = 0;
  let iterations = 0;
  while (cursor <= until && count <= limit) {
    iterations += 1;
    if (iterations > MAX_RRULE_ITERATIONS) return limit + 1;
    const cursorWeek = activityWeekStart(cursor);
    const weeksApart = Math.round((cursorWeek - initialWeek) / (7 * 24 * 60 * 60 * 1000));
    if (weeksApart % interval === 0 && weekdays.has(RRULE_WEEKDAYS[cursor.getDay()])) count += 1;
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

function parseAndValidateStandaloneRdate(rdateLine, event) {
  const colonIdx = rdateLine.indexOf(":");
  if (colonIdx <= 0 || colonIdx === rdateLine.length - 1) {
    throw badRequest("รูปแบบ RDATE ของกิจกรรมทำซ้ำไม่ถูกต้อง");
  }
  const header = rdateLine.slice(0, colonIdx).trim().toUpperCase();
  const valuePart = rdateLine.slice(colonIdx + 1).trim().toUpperCase();
  if (header !== "RDATE" && header !== "RDATE;VALUE=DATE-TIME" && header !== "RDATE;VALUE=DATE") {
    throw badRequest("รูปแบบพารามิเตอร์ RDATE ไม่ถูกต้อง");
  }
  const isDateOnly = header === "RDATE;VALUE=DATE";
  const tokens = valuePart.split(",").map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0 || tokens.length > MAX_REPEAT_OCCURRENCES - 1) {
    throw badRequest(`กิจกรรมทำซ้ำได้สูงสุด ${MAX_REPEAT_OCCURRENCES} ครั้งต่อชุด`);
  }
  const startValue = event?.start?.dateTime || event?.start?.date;
  const rawStart = dateOnly(startValue);
  if (!rawStart) {
    throw badRequest("วันเริ่มต้นของกิจกรรมทำซ้ำไม่ถูกต้อง");
  }
  const seen = new Set();
  for (const token of tokens) {
    if (isDateOnly) {
      if (!/^\d{8}$/.test(token)) {
        throw badRequest("รูปแบบวันที่ใน RDATE ไม่ถูกต้อง");
      }
    } else if (!/^\d{8}T\d{6}Z$/.test(token)) {
      throw badRequest("รูปแบบวันเวลาใน RDATE ไม่ถูกต้อง");
    }
    const parsedDate = parseUntilDateOnly(token);
    if (!parsedDate || parsedDate < rawStart) {
      throw badRequest("วันที่ใน RDATE ต้องไม่น้อยกว่าวันเริ่มต้น");
    }
    if (parsedDate.getTime() - rawStart.getTime() > MAX_RRULE_SPAN_MS) {
      throw badRequest("ช่วงเวลาของกิจกรรมทำซ้ำต้องไม่เกิน 5 ปี");
    }
    seen.add(token);
  }
  if (seen.size + 1 > MAX_REPEAT_OCCURRENCES) {
    throw badRequest(`กิจกรรมทำซ้ำได้สูงสุด ${MAX_REPEAT_OCCURRENCES} ครั้งต่อชุด`);
  }
}

function assertRepeatOccurrenceLimit(event) {
  if (event?.recurrence === undefined || event?.recurrence === null) return;
  if (!Array.isArray(event.recurrence)) {
    throw badRequest("recurrence ต้องเป็น array ของกฎการทำซ้ำ");
  }
  if (event.recurrence.length > MAX_RECURRENCE_LINES) {
    throw badRequest(`recurrence มีได้สูงสุด ${MAX_RECURRENCE_LINES} รายการ`);
  }
  const rruleLines = [];
  const rdateLines = [];
  for (const rule of event.recurrence) {
    if (typeof rule !== "string" || rule.trim().length === 0 || rule.length > MAX_RECURRENCE_LINE_LENGTH || CONTROL_CHAR_RE.test(rule)) {
      throw badRequest("รูปแบบกฎการทำซ้ำไม่ถูกต้อง");
    }
    const trimmed = rule.trim();
    if (/^exrule[:;]/i.test(trimmed)) {
      throw badRequest("ไม่รองรับ EXRULE ในกิจกรรมทำซ้ำ");
    }
    if (/^rdate[:;]/i.test(trimmed)) {
      rdateLines.push(trimmed);
    } else if (/^rrule:/i.test(trimmed)) {
      rruleLines.push(trimmed);
    } else if (!/^exdate[:;]/i.test(trimmed)) {
      throw badRequest("รองรับเฉพาะ RRULE, RDATE และ EXDATE ใน recurrence");
    }
  }
  if (rruleLines.length > 0 && rdateLines.length > 0) {
    throw badRequest("ไม่รองรับการใช้ RDATE ร่วมกับ RRULE ในกิจกรรมทำซ้ำ");
  }
  if (rdateLines.length > 1) {
    throw badRequest("กิจกรรมทำซ้ำระบุ RDATE ได้เพียง 1 รายการต่อชุด");
  }
  if (rdateLines.length === 1) {
    parseAndValidateStandaloneRdate(rdateLines[0], event);
    return;
  }
  if (rruleLines.length === 0) return;
  if (rruleLines.length > 1) {
    throw badRequest("กิจกรรมทำซ้ำระบุ RRULE ได้เพียง 1 รายการต่อชุด");
  }
  const fields = parseRruleFields(rruleLines[0].slice("RRULE:".length));
  if (!ALLOWED_RRULE_FREQS.has(fields.FREQ)) {
    throw badRequest("รองรับเฉพาะความถี่ DAILY, WEEKLY หรือ MONTHLY");
  }
  parseAndValidateRruleInterval(fields.INTERVAL);
  if (fields.BYDAY !== undefined) {
    parseAndValidateByDay(fields.BYDAY, "MO");
  }
  if (!fields.COUNT && !fields.UNTIL) {
    throw badRequest(`กิจกรรมทำซ้ำได้สูงสุด ${MAX_REPEAT_OCCURRENCES} ครั้งต่อชุด`);
  }
  if (fields.COUNT !== undefined) {
    if (!/^\d+$/.test(fields.COUNT)) {
      throw badRequest(`กิจกรรมทำซ้ำได้สูงสุด ${MAX_REPEAT_OCCURRENCES} ครั้งต่อชุด`);
    }
    const count = Number(fields.COUNT);
    if (!Number.isInteger(count) || count < 1 || count > MAX_REPEAT_OCCURRENCES) {
      throw badRequest(`กิจกรรมทำซ้ำได้สูงสุด ${MAX_REPEAT_OCCURRENCES} ครั้งต่อชุด`);
    }
  }
  if (fields.UNTIL !== undefined) {
    const startValue = event?.start?.dateTime || event?.start?.date;
    const rawStart = dateOnly(startValue);
    const until = parseUntilDateOnly(fields.UNTIL);
    if (!rawStart || !until || until < rawStart) {
      throw badRequest("วันที่สิ้นสุด (UNTIL) ของกิจกรรมทำซ้ำไม่ถูกต้อง");
    }
    if (until.getTime() - rawStart.getTime() > MAX_RRULE_SPAN_MS) {
      throw badRequest("ช่วงเวลาของกิจกรรมทำซ้ำต้องไม่เกิน 5 ปี");
    }
    if (occurrenceCountUntil(fields, startValue, MAX_REPEAT_OCCURRENCES) > MAX_REPEAT_OCCURRENCES) {
      throw badRequest(`วันที่สิ้นสุดนี้ทำให้กิจกรรมเกิดเกิน ${MAX_REPEAT_OCCURRENCES} ครั้ง`);
    }
  }
}

function assertAllDayEventShape(event) {
  const isAllDay = Boolean(event?.start?.date || event?.end?.date);
  if (!isAllDay) return;
  const startDate = event?.start?.date;
  const endDate = event?.end?.date;
  const datePattern = /^\d{4}-\d{2}-\d{2}$/;
  if (!datePattern.test(startDate || "") || !datePattern.test(endDate || "") || endDate <= startDate) {
    throw badRequest("กิจกรรมทั้งวันต้องมีวันเริ่มและวันสิ้นสุดที่มากกว่าวันเริ่มอย่างน้อย 1 วัน");
  }
  if (event.start?.dateTime || event.end?.dateTime) {
    throw badRequest("กิจกรรมทั้งวันต้องใช้ start.date และ end.date เท่านั้น");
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

function createCalendarRouter({
  getFreshAccessToken = defaultGetFreshAccessToken,
  clearAccessTokenCache = defaultClearAccessTokenCache,
  lockedActivitiesCol = defaultLockedActivitiesCol,
  fetchImpl = fetch
} = {}) {
  const router = express.Router();

  async function calendarRequest(userId, url, options = {}) {
    const accessToken = await getFreshAccessToken(userId);
    const response = await fetchImpl(url, {
      ...options,
      headers: { Authorization: `Bearer ${accessToken}`, ...(options.body ? { "Content-Type": "application/json" } : {}) }
    });
    if (response.status === 401 || response.status === 403) {
      clearAccessTokenCache(userId);
      throw new CalendarReauthRequiredError();
    }
    const text = await response.text();
    if (!response.ok) {
      let detail = "";
      try {
        const parsed = text ? JSON.parse(text) : null;
        const gErr = parsed?.error;
        if (gErr) {
          const reasons = Array.isArray(gErr.errors)
            ? gErr.errors.map((item) => [item.reason, item.location, item.message].filter(Boolean).join(":")).filter(Boolean).join("; ")
            : "";
          detail = [gErr.message, reasons].filter(Boolean).join(" | ");
        }
      } catch {
        detail = "";
      }
      if (response.status >= 400 && response.status < 500) {
        const safePath = String(url).replace(/^https:\/\/www\.googleapis\.com\/calendar\/v3\/calendars\/primary/, "").split("?")[0];
        console.warn(`[calendar] ${options.method || "GET"} ${safePath} -> ${response.status}${detail ? ` (${detail})` : ""}`);
      }
      const error = new Error(
        response.status >= 500
          ? "บริการ Google Calendar ขัดข้องชั่วคราว กรุณาลองใหม่ภายหลัง"
          : `Google Calendar API error (${response.status})${detail ? `: ${detail}` : ""}`
      );
      error.status = response.status;
      error.service = "google-calendar";
      throw error;
    }
    return text ? JSON.parse(text) : null;
  }

  router.get("/events", async (req, res, next) => {
    try {
      const params = buildAllowedQueryParams(req.query, ALLOWED_LIST_QUERY_PARAMS);
      res.json(await calendarRequest(req.userId, `${EVENTS_BASE}?${params}`));
    } catch (error) { next(error); }
  });

  router.get("/events/:eventId/instances", async (req, res, next) => {
    try {
      if (!isValidCalendarEventId(req.params.eventId)) {
        return res.status(400).json({ error: "eventId ไม่ถูกต้อง" });
      }
      const params = buildAllowedQueryParams(req.query, ALLOWED_INSTANCES_QUERY_PARAMS);
      const id = encodeURIComponent(req.params.eventId);
      res.json(await calendarRequest(req.userId, `${EVENTS_BASE}/${id}/instances?${params}`));
    } catch (error) { next(error); }
  });

  router.get("/events/:eventId", async (req, res, next) => {
    try {
      if (!isValidCalendarEventId(req.params.eventId)) {
        return res.status(400).json({ error: "eventId ไม่ถูกต้อง" });
      }
      res.json(await calendarRequest(req.userId, `${EVENTS_BASE}/${encodeURIComponent(req.params.eventId)}`));
    } catch (error) { next(error); }
  });

  router.post("/events", async (req, res, next) => {
    try {
      const event = sanitizeCalendarEventBody(req.body);
      assertAllDayEventShape(event);
      assertRepeatOccurrenceLimit(event);
      res.status(201).json(await calendarRequest(req.userId, EVENTS_BASE, { method: "POST", body: JSON.stringify(event) }));
    } catch (error) { next(error); }
  });

  router.patch("/events/:eventId", async (req, res, next) => {
    try {
      if (!isValidCalendarEventId(req.params.eventId)) {
        return res.status(400).json({ error: "eventId ไม่ถูกต้อง" });
      }
      if (await isActivityLocked(req.userId, req.params.eventId, lockedActivitiesCol)) {
        return res.status(423).json({
          code: "ACTIVITY_LOCKED",
          error: "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข"
        });
      }
      const sanitized = sanitizeCalendarEventBody(req.body);
      const event = clearAllDayFieldsForTimedPatch(clearTimedFieldsForAllDayPatch(sanitized));
      assertAllDayEventShape(event);
      assertRepeatOccurrenceLimit(event);
      res.json(await calendarRequest(req.userId, `${EVENTS_BASE}/${encodeURIComponent(req.params.eventId)}`, { method: "PATCH", body: JSON.stringify(event) }));
    } catch (error) { next(error); }
  });

  router.delete("/events/:eventId", async (req, res, next) => {
    try {
      if (!isValidCalendarEventId(req.params.eventId)) {
        return res.status(400).json({ error: "eventId ไม่ถูกต้อง" });
      }
      if (await isActivityLocked(req.userId, req.params.eventId, lockedActivitiesCol)) {
        return res.status(423).json({
          code: "ACTIVITY_LOCKED",
          error: "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนลบ"
        });
      }
      await calendarRequest(req.userId, `${EVENTS_BASE}/${encodeURIComponent(req.params.eventId)}`, { method: "DELETE" });
      res.status(204).end();
    } catch (error) { next(error); }
  });

  return router;
}

const defaultRouter = createCalendarRouter();
defaultRouter.createCalendarRouter = createCalendarRouter;
defaultRouter.isValidCalendarEventId = isValidCalendarEventId;
defaultRouter.buildAllowedQueryParams = buildAllowedQueryParams;
defaultRouter.sanitizeCalendarEventBody = sanitizeCalendarEventBody;
defaultRouter.assertRepeatOccurrenceLimit = assertRepeatOccurrenceLimit;
defaultRouter.occurrenceCountUntil = occurrenceCountUntil;

module.exports = defaultRouter;
