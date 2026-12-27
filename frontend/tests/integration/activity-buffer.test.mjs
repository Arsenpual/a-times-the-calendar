import assert from "node:assert/strict";
import {
  buildActivityBufferReminders,
  combineBufferDuration,
  formatBufferDuration,
  formatBufferSummary,
  getActivityBufferForId,
  hasActivityBuffer,
  MAX_ACTIVITY_BUFFER_MINUTES,
  normalizeActivityBuffer,
  splitBufferMinutes
} from "../../src/domains/schedule/activity-buffer.js";
import { REMINDER_TYPE } from "../../src/features/reminder/lib/reminder-due-logic.js";
import {
  FIXED_UTILITY_REMINDER_TYPES,
  REMINDER_COMPOSER_TYPE_OPTIONS
} from "../../src/features/reminder/lib/reminder-config.js";
import { reminderSlotsOnDate } from "../../src/features/reminder/lib/reminder-date-view.js";

// Normalization & multi-day duration helpers
assert.deepEqual(normalizeActivityBuffer(null), { beforeMinutes: 0, afterMinutes: 0 });
assert.deepEqual(normalizeActivityBuffer({ beforeMinutes: -5, afterMinutes: 9999999 }), {
  beforeMinutes: 0,
  afterMinutes: MAX_ACTIVITY_BUFFER_MINUTES
});
assert.equal(combineBufferDuration({ days: 3, hours: 2, minutes: 30 }), 3 * 1440 + 2 * 60 + 30);
assert.deepEqual(splitBufferMinutes(3 * 1440 + 2 * 60 + 30), { days: 3, hours: 2, minutes: 30 });
assert.equal(formatBufferDuration(2 * 1440 + 45), "2 วัน 45 นาที");
assert.equal(hasActivityBuffer({ beforeMinutes: 0, afterMinutes: 0 }), false);
assert.equal(hasActivityBuffer({ beforeMinutes: 15, afterMinutes: 0 }), true);
assert.equal(
  formatBufferSummary({ beforeMinutes: 15, afterMinutes: 10 }),
  "Timer ก่อนเริ่ม 15 นาที · Stopwatch หลังเริ่ม 10 นาที"
);

// Timer (countdown) and Stopwatch remain non-creatable in Reminder Composer
assert.deepEqual(FIXED_UTILITY_REMINDER_TYPES, [REMINDER_TYPE.COUNTDOWN, REMINDER_TYPE.STOPWATCH]);
assert.equal(
  REMINDER_COMPOSER_TYPE_OPTIONS.some((option) => option.type === REMINDER_TYPE.COUNTDOWN),
  false,
  "Timer (countdown) cannot be created directly in Reminder Composer"
);

// Self-contained buffer record (decoupled from Google Calendar activities list):
// Activity starts at 10:00, Timer buffer=15m (09:45–10:00), Stopwatch buffer=10m (10:00–10:10)
const actStart = new Date("2027-09-02T10:00:00+07:00");
const actEnd = new Date("2027-09-02T11:00:00+07:00");
const bufferMap = {
  evt_abc: {
    beforeMinutes: 15,
    afterMinutes: 10,
    activityTitle: "ประชุมทีม",
    activityStart: actStart.toISOString(),
    activityEnd: actEnd.toISOString()
  }
};

assert.deepEqual(getActivityBufferForId(bufferMap, "evt_abc_20270902T030000Z"), {
  beforeMinutes: 15,
  afterMinutes: 10
});

// 1) Before timer buffer starts (09:30) -> no card yet
const at0930 = new Date("2027-09-02T09:30:00+07:00").getTime();
assert.equal(buildActivityBufferReminders(bufferMap, { nowMs: at0930 }).length, 0);

// 2) During timer buffer (09:45..10:00) -> Timer (countdown) card runs independently
const at0950 = new Date("2027-09-02T09:50:00+07:00").getTime();
const duringTimer = buildActivityBufferReminders(bufferMap, { nowMs: at0950 });
assert.equal(duringTimer.length, 1);
assert.equal(duringTimer[0].type, REMINDER_TYPE.COUNTDOWN);
assert.equal(duringTimer[0].title, "ประชุมทีม");
assert.equal(duringTimer[0].startedAt, actStart.getTime() - 15 * 60_000);
assert.equal(duringTimer[0].nextDueAt, actStart.getTime());

// 3) At activity start (10:00..10:10) -> Timer auto-deleted, Stopwatch auto-created
const at1005 = new Date("2027-09-02T10:05:00+07:00").getTime();
const duringStopwatch = buildActivityBufferReminders(bufferMap, { nowMs: at1005 });
assert.equal(duringStopwatch.length, 1);
assert.equal(duringStopwatch[0].type, REMINDER_TYPE.STOPWATCH);
assert.equal(duringStopwatch[0].title, "ประชุมทีม");
assert.equal(duringStopwatch[0].startedAt, actStart.getTime());
assert.equal(duringStopwatch[0].bufferEndMs, actStart.getTime() + 10 * 60_000);

// 4) After Stopwatch window ends (10:10) -> Stopwatch auto-deleted
const at1010 = new Date("2027-09-02T10:10:00+07:00").getTime();
assert.equal(buildActivityBufferReminders(bufferMap, { nowMs: at1010 }).length, 0);

// 5) After activity ends (11:05) -> still 0
const at1105 = new Date("2027-09-02T11:05:00+07:00").getTime();
assert.equal(buildActivityBufferReminders(bufferMap, { nowMs: at1105 }).length, 0);

// 6) Deleting buffer -> immediately removed
assert.equal(buildActivityBufferReminders({}, { nowMs: at0950 }).length, 0);

// 7) Active Stopwatch Buffer and multi-day Timer Buffer stay visible on "today" date filter
assert.ok(reminderSlotsOnDate(duringStopwatch[0], new Date("2027-09-02T00:00:00+07:00")).length > 0);
const multiDayTimer = buildActivityBufferReminders(
  {
    evt_future: {
      beforeMinutes: 3 * 1440,
      afterMinutes: 0,
      activityTitle: "สอบปลายภาค",
      activityStart: actStart.toISOString(),
      activityEnd: actEnd.toISOString()
    }
  },
  { nowMs: new Date("2027-08-31T12:00:00+07:00").getTime() }
);
assert.equal(multiDayTimer.length, 1);
assert.equal(multiDayTimer[0].title, "สอบปลายภาค");
assert.ok(reminderSlotsOnDate(multiDayTimer[0], new Date("2027-08-31T00:00:00+07:00")).length > 0);

console.log("PASS: Decoupled Activity Buffer Timer -> Stopwatch lifecycle");
