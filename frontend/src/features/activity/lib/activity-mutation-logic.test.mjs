import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError,
  introducesOverlapLimitViolation,
  introducesSameStartTimeViolation,
  isReminderModeSuggestedError
} from "../../../shared/lib/timeline-layout.js";

const timelineLayoutUrl = new URL("../../../shared/lib/timeline-layout.js", import.meta.url).href;
const source = readFileSync(new URL("./activity-mutation-logic.js", import.meta.url), "utf8")
  .replace(
    'import { activityDate } from "../../../shared/lib/date-utils.js";',
    'const activityDate = (value) => new Date(value?.dateTime || `${value?.date}T00:00:00`);'
  )
  .replace(
    '"../../../shared/lib/timeline-layout.js"',
    JSON.stringify(timelineLayoutUrl)
  );
const logic = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);

const activities = [
  { id: "a", summary: "Work", start: { dateTime: "2027-09-02T09:00:00+07:00" }, end: { dateTime: "2027-09-02T10:00:00+07:00" } },
  { id: "b", summary: "Work (copy)", start: { dateTime: "2027-09-02T10:00:00+07:00" }, end: { dateTime: "2027-09-02T11:00:00+07:00" } },
  { id: "c", summary: "Work (copy 3)", start: { dateTime: "2027-09-02T11:00:00+07:00" }, end: { dateTime: "2027-09-02T12:00:00+07:00" } }
];

assert.equal(logic.nextActivityCopySummary(activities, "Work"), "Work (copy 4)");
assert.equal(logic.nextActivityCopySummary(activities, "Plan [A]"), "Plan [A] (copy)");

const candidates = logic.activitySaveCandidateEntries({
  activities,
  existingId: "a",
  activityBody: { start: { dateTime: "2027-09-02T12:00:00+07:00" }, end: { dateTime: "2027-09-02T13:00:00+07:00" } }
});
assert.equal(candidates.length, 3);
assert.equal(candidates.at(-1).id, "a");

const interval = (start, end, extra = {}) => ({ start: new Date(`2027-09-02T${start}:00Z`), end: new Date(`2027-09-02T${end}:00Z`), ...extra });
const crowdedMorning = Array.from({ length: 4 }, () => interval("08:00", "09:00"));
assert.equal(introducesOverlapLimitViolation(crowdedMorning, [...crowdedMorning, interval("14:00", "15:00")]), false,
  "existing overcrowding elsewhere must not block an empty slot");
assert.equal(introducesOverlapLimitViolation(crowdedMorning, [...crowdedMorning, interval("09:00", "10:00")]), false,
  "touching endpoints are not an overlap");
assert.equal(introducesOverlapLimitViolation(crowdedMorning, [...crowdedMorning, interval("08:30", "09:30")]), true,
  "a newly introduced fifth activity in a crowded interval must be blocked");
const threeAfternoon = Array.from({ length: 3 }, () => interval("14:00", "15:00"));
assert.equal(introducesOverlapLimitViolation(threeAfternoon, [...threeAfternoon, interval("14:30", "15:30")]), true,
  "the fourth concurrent activity must be blocked");
assert.equal(introducesOverlapLimitViolation(crowdedMorning, [...crowdedMorning, interval("14:00", "15:00"), interval("14:30", "15:30")]), false,
  "a plan with two new activities can use an unrelated empty slot");
assert.equal(introducesOverlapLimitViolation(crowdedMorning, [...crowdedMorning, ...threeAfternoon, interval("14:30", "15:30")]), true,
  "a plan must reject new overcrowding");

// Same-start-time rule and combined constraint checks.
const staggeredTwo = [interval("14:00", "15:30"), interval("14:15", "15:30")];
assert.equal(detectScheduleConstraintViolation(staggeredTwo, [...staggeredTwo, interval("14:30", "15:30")]), null,
  "up to 3 overlapping activities with distinct start times are allowed");
assert.equal(detectScheduleConstraintViolation(staggeredTwo, [...staggeredTwo, interval("14:15", "15:00")]), "same-start-time",
  "sharing a start time with an existing timed activity must be rejected");
assert.equal(introducesSameStartTimeViolation(crowdedMorning, [...crowdedMorning, interval("14:00", "15:00")]), false,
  "pre-existing same-start-time collisions elsewhere must not block an unrelated slot");
const allDayEntry = interval("00:00", "23:59", { isAllDay: true });
assert.equal(introducesSameStartTimeViolation([allDayEntry], [allDayEntry, interval("00:00", "01:00")]), false,
  "all-day activities must not trigger same-start-time collisions for timed activities");
assert.equal(isReminderModeSuggestedError(formatScheduleConstraintError("same-start-time")), true);
assert.equal(isReminderModeSuggestedError(formatScheduleConstraintError("overlap-limit")), true);

const nextDuplicateSlot = logic.findNextAvailableDuplicateSlot({ activities, activity: activities[0] });
assert.equal(new Date(nextDuplicateSlot.start.dateTime).getTime(), new Date("2027-09-02T10:15:00+07:00").getTime(),
  "duplicate slot must advance past the occupied 10:00 start time to the first valid 15-minute slot");

const allDay = { id: "all", start: { date: "2027-09-02" }, end: { date: "2027-09-04" } };
assert.deepEqual(logic.buildActivityMoveBody({ activity: allDay, dateStr: "2027-10-31" }), {
  start: { date: "2027-10-31" },
  end: { date: "2027-11-02" }
});
assert.deepEqual(logic.buildActivityDuplicateBody({
  activity: allDay,
  summary: "All day (copy)",
  timeOverride: { start: { dateTime: "2027-10-01T09:00:00Z" }, end: { dateTime: "2027-10-01T10:00:00Z" } }
}), {
  summary: "All day (copy)",
  start: allDay.start,
  end: allDay.end
});

const timed = activities[0];
const movedTimed = logic.buildActivityMoveBody({ activity: timed, dateStr: "2027-09-10" });
assert.equal((new Date(movedTimed.end.dateTime) - new Date(movedTimed.start.dateTime)) / 3600000, 1);

console.log("PASS: Activity mutation overlap, same-start-time, copy naming, duplicate and timed/all-day move payloads");
