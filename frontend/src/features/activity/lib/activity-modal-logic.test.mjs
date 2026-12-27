import assert from "node:assert/strict";
import {
  activityDatePlusDays,
  activityDateTimeValue,
  buildActivityCalendarBody,
  canonicalAllDayDate,
  computeActivityStartEnd,
  normalizeActivityRepeatState
} from "./activity-modal-logic.js";
import {
  describeRepeat,
  MAX_DAILY_OFF_DAYS,
  MAX_DAILY_ON_OFF_DAYS,
  parseRRule,
  resolveDailyOnOff
} from "./rrule-utils.js";

assert.equal(activityDateTimeValue("2027-09-02", "11:21"), "2027-09-02T11:21");
assert.equal(activityDateTimeValue("", "11:21"), "");
assert.equal(activityDatePlusDays("2027-12-31", 1), "2028-01-01");
assert.equal(canonicalAllDayDate("2027-09-02"), "2027-09-02");
assert.equal(canonicalAllDayDate("2027-02-30"), "");

assert.deepEqual(
  normalizeActivityRepeatState({ end: "never", count: 40 }, 28),
  { end: "count", count: 28 }
);
assert.deepEqual(
  normalizeActivityRepeatState({ end: "count", count: 60 }, 28),
  { end: "count", count: 28 }
);

const overnight = computeActivityStartEnd({
  date: "2027-09-02",
  startTime: "23:00",
  endDate: "2027-09-02",
  endTime: "01:00"
});
assert.equal((overnight.end - overnight.start) / 3600000, 2);

const repeatNone = { mode: "none", freq: "DAILY", interval: 1, end: "count", count: 1, byDay: [], until: "" };
assert.deepEqual(buildActivityCalendarBody({
  title: " ทั้งวัน ",
  notes: "",
  isAllDay: true,
  date: "2027-09-02",
  endDate: "2027-09-03",
  startTime: "00:00",
  endTime: "00:00",
  recurrenceEditable: true,
  repeat: repeatNone,
  isEditing: false,
  initialRecurrence: null,
  timeZone: "Asia/Bangkok"
}), {
  summary: "ทั้งวัน",
  description: null,
  start: { date: "2027-09-02" },
  end: { date: "2027-09-03" }
});

const timed = buildActivityCalendarBody({
  title: "กลางคืน",
  notes: "note",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "23:00",
  endTime: "01:00",
  recurrenceEditable: true,
  repeat: repeatNone,
  isEditing: false,
  initialRecurrence: null,
  timeZone: "Asia/Bangkok"
});
assert.equal(timed.summary, "กลางคืน");
assert.equal(timed.description, "note");
assert.equal(timed.start.timeZone, "Asia/Bangkok");
assert.equal((new Date(timed.end.dateTime) - new Date(timed.start.dateTime)) / 3600000, 2);

// Strict 28-occurrence cap and EXDATE preservation
const intentionalRepeatEdit = buildActivityCalendarBody({
  title: "แก้กฎทำซ้ำ",
  notes: "",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "MONTHLY", interval: 1, byDay: [], end: "count", count: 40, until: "" },
  isEditing: true,
  initialRecurrence: ["RRULE:FREQ=MONTHLY;COUNT=10", "EXDATE;TZID=Asia/Bangkok:20271002T090000"],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(
  intentionalRepeatEdit.recurrence,
  ["RRULE:FREQ=MONTHLY;COUNT=28", "EXDATE;TZID=Asia/Bangkok:20271002T090000"],
  "Repeat caps COUNT at 28 and preserves EXDATE lines"
);

// Created on Sunday (2026-11-29 is Sunday), but repeat details specify Mon–Fri (MO,TU,WE,TH,FR) every week:
// start date MUST align to Monday (2026-11-30), never Sunday, and strictly cap at 28 occurrences.
const createdOnSundayForMonFri = buildActivityCalendarBody({
  title: "ทำงาน จ-ศ",
  notes: "",
  isAllDay: false,
  date: "2026-11-29",
  endDate: "2026-11-29",
  startTime: "09:00",
  endTime: "17:00",
  recurrenceEditable: true,
  repeat: {
    mode: "custom",
    freq: "WEEKLY",
    interval: 1,
    byDay: ["FR", "MO", "WE", "TU", "TH"],
    end: "count",
    count: 50,
    until: ""
  },
  isEditing: false,
  initialRecurrence: null,
  timeZone: "Asia/Bangkok"
});
const alignedStart = new Date(createdOnSundayForMonFri.start.dateTime);
const alignedEnd = new Date(createdOnSundayForMonFri.end.dateTime);
assert.equal(alignedStart.getDay(), 1, "Start day must align from Sunday (0) to Monday (1)");
assert.equal(alignedStart.getDate(), 30, "2026-11-29 (Sun) aligns to 2026-11-30 (Mon)");
assert.equal((alignedEnd - alignedStart) / 3600000, 8, "Duration (8h) is preserved when aligning start date");
assert.deepEqual(
  createdOnSundayForMonFri.recurrence,
  ["RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;COUNT=28"],
  "BYDAY is ordered canonically and COUNT is strictly capped at 28"
);

// Option 1: editing whole series with resetSeriesExceptions strips old EXDATE lines
const seriesResetBody = buildActivityCalendarBody({
  title: "รีเซ็ตทั้งชุด",
  notes: "",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "WEEKLY", interval: 1, byDay: ["TH"], end: "count", count: 10, until: "" },
  isEditing: true,
  resetSeriesExceptions: true,
  initialRecurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TH;COUNT=10", "EXDATE;TZID=Asia/Bangkok:20270909T090000"],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(
  seriesResetBody.recurrence,
  ["RRULE:FREQ=WEEKLY;BYDAY=TH;COUNT=10"],
  "Series edit with resetSeriesExceptions drops old EXDATE lines to restore unified series"
);

// New rule: a recurring activity must have at least 2 occurrences.
// Creating with count=1 produces a normal single (non-recurring) activity.
const createdCountOne = buildActivityCalendarBody({
  title: "ทำครั้งเดียว",
  notes: "",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 1, byDay: [], end: "count", count: 1, until: "" },
  isEditing: false,
  initialRecurrence: null,
  timeZone: "Asia/Bangkok"
});
assert.equal(createdCountOne.recurrence, undefined, "New activity with count=1 must not emit recurrence");

// Editing a previously recurring activity and reducing count to 1 clears recurrence automatically.
const reducedCountToOne = buildActivityCalendarBody({
  title: "ลดเหลือครั้งเดียว",
  notes: "",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 1, byDay: [], end: "count", count: 1, until: "" },
  isEditing: true,
  resetSeriesExceptions: false,
  initialRecurrence: ["RRULE:FREQ=DAILY;COUNT=5"],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(reducedCountToOne.recurrence, [], "Reducing recurring activity to count=1 clears recurrence");

// Editing a whole series (resetSeriesExceptions=true) and shortening until so only 1 occurrence remains omits recurrence so it recreates as a single event.
const reducedUntilToSingle = buildActivityCalendarBody({
  title: "ลดวันที่สิ้นสุดเหลือครั้งเดียว",
  notes: "",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 1, byDay: [], end: "until", count: 5, until: "2027-09-02" },
  isEditing: true,
  resetSeriesExceptions: true,
  initialRecurrence: ["RRULE:FREQ=DAILY;COUNT=5"],
  timeZone: "Asia/Bangkok"
});
assert.equal(reducedUntilToSingle.recurrence, undefined, "Series reduced to 1 occurrence via until must detach from recurrence");

// Daily on/off pattern reduced to 1 occurrence must also detach from recurrence.
const reducedDailyRdateToSingle = buildActivityCalendarBody({
  title: "ทำเว้นลดเหลือครั้งเดียว",
  notes: "",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 1, onDays: 2, offDays: 2, byDay: [], end: "count", count: 1, until: "" },
  isEditing: true,
  resetSeriesExceptions: false,
  initialRecurrence: ["RRULE:FREQ=DAILY;COUNT=4"],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(reducedDailyRdateToSingle.recurrence, [], "Daily on/off reduced to 1 occurrence clears recurrence");

// Count=2 remains a valid recurring activity.
const validTwoOccurrences = buildActivityCalendarBody({
  title: "ทำซ้ำ 2 ครั้ง",
  notes: "",
  isAllDay: false,
  date: "2027-09-02",
  endDate: "2027-09-02",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 1, byDay: [], end: "count", count: 2, until: "" },
  isEditing: true,
  resetSeriesExceptions: true,
  initialRecurrence: ["RRULE:FREQ=DAILY;COUNT=5"],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(validTwoOccurrences.recurrence, ["RRULE:FREQ=DAILY;COUNT=2"], "Count=2 stays a valid recurring series");

// Daily offDays supports up to 31 days (e.g. offDays=29 -> every 30 days strictly, offDays=31 -> every 32 days).
assert.equal(MAX_DAILY_OFF_DAYS, 31, "MAX_DAILY_OFF_DAYS allows up to 31 skipped days");
assert.deepEqual(
  resolveDailyOnOff({ onDays: 1, offDays: 29 }),
  { onDays: 1, offDays: 29 },
  "resolveDailyOnOff preserves 29 offDays for exact 30-day repeat"
);
assert.deepEqual(
  resolveDailyOnOff({ onDays: 1, offDays: 31 }),
  { onDays: 1, offDays: 31 },
  "resolveDailyOnOff preserves 31 offDays"
);
assert.deepEqual(
  resolveDailyOnOff({ onDays: MAX_DAILY_ON_OFF_DAYS + 5, offDays: 40 }),
  { onDays: MAX_DAILY_ON_OFF_DAYS, offDays: 31 },
  "resolveDailyOnOff clamps onDays to MAX_DAILY_ON_OFF_DAYS and offDays to 31"
);

const exactEvery30Days = buildActivityCalendarBody({
  title: "ทำซ้ำทุกๆ 30 วัน",
  notes: "",
  isAllDay: false,
  date: "2027-01-31",
  endDate: "2027-01-31",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 30, onDays: 1, offDays: 29, byDay: [], end: "count", count: 4, until: "" },
  isEditing: false,
  resetSeriesExceptions: false,
  initialRecurrence: [],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(
  exactEvery30Days.recurrence,
  ["RRULE:FREQ=DAILY;INTERVAL=30;COUNT=4"],
  "onDays=1, offDays=29 emits exact INTERVAL=30 RRULE"
);

const maxOffDaysSeries = buildActivityCalendarBody({
  title: "เว้นสูงสุด 31 วัน",
  notes: "",
  isAllDay: false,
  date: "2027-01-31",
  endDate: "2027-01-31",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 32, onDays: 1, offDays: 31, byDay: [], end: "count", count: 3, until: "" },
  isEditing: false,
  resetSeriesExceptions: false,
  initialRecurrence: [],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(
  maxOffDaysSeries.recurrence,
  ["RRULE:FREQ=DAILY;INTERVAL=32;COUNT=3"],
  "onDays=1, offDays=31 emits INTERVAL=32 RRULE"
);

const parsedEvery30 = parseRRule(["RRULE:FREQ=DAILY;INTERVAL=30;COUNT=4"], new Date("2027-01-31T09:00:00"));
assert.equal(parsedEvery30.onDays, 1);
assert.equal(parsedEvery30.offDays, 29);

const parsedMaxOff = parseRRule(["RRULE:FREQ=DAILY;INTERVAL=32;COUNT=3"], new Date("2027-01-31T09:00:00"));
assert.equal(parsedMaxOff.onDays, 1);
assert.equal(parsedMaxOff.offDays, 31);

// Choosing `end: "until"` converts cleanly to exact formula-verified COUNT
// (avoiding UTC UNTIL off-by-1 mismatches) and reports actual last occurrence date.
const untilBody = buildActivityCalendarBody({
  title: "วันเว้นวันถึงวันที่ 6",
  notes: "",
  isAllDay: false,
  date: "2027-01-01",
  endDate: "2027-01-01",
  startTime: "09:00",
  endTime: "10:00",
  recurrenceEditable: true,
  repeat: { mode: "custom", freq: "DAILY", interval: 2, onDays: 1, offDays: 1, byDay: [], end: "until", count: 10, until: "2027-01-06" },
  isEditing: false,
  resetSeriesExceptions: false,
  initialRecurrence: [],
  timeZone: "Asia/Bangkok"
});
assert.deepEqual(
  untilBody.recurrence,
  ["RRULE:FREQ=DAILY;INTERVAL=2;COUNT=3"],
  "end=until on Jan 1,3,5 (until Jan 6) must emit exact COUNT=3"
);
const untilSummary = describeRepeat(
  { mode: "custom", freq: "DAILY", interval: 2, onDays: 1, offDays: 1, byDay: [], end: "until", count: 10, until: "2027-01-06" },
  new Date("2027-01-01T09:00:00")
);
assert.ok(untilSummary.includes("รวม 3 ครั้ง"), "summary must include exact occurrence count");
assert.ok(untilSummary.includes("5 ม.ค."), "summary must include actual last occurrence date");

console.log("PASS: Activity modal dates, all-day payload, overnight payload and repeat normalization");
