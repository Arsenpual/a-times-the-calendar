import assert from "node:assert/strict";
import {
  activityDatePlusDays,
  activityDateTimeValue,
  buildActivityCalendarBody,
  canonicalAllDayDate,
  computeActivityStartEnd,
  normalizeActivityRepeatState
} from "./activity-modal-logic.js";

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

console.log("PASS: Activity modal dates, all-day payload, overnight payload and repeat normalization");
