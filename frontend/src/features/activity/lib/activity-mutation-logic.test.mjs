import assert from "node:assert/strict";
import {
  detectScheduleConstraintDetail,
  detectScheduleConstraintViolation,
  formatScheduleConstraintError,
  introducesOverlapLimitViolation,
  introducesSameStartTimeViolation,
  isReminderModeSuggestedError,
  layoutOverlaps
} from "../../../domains/schedule/timeline-layout.js";
import * as logic from "./activity-mutation-logic.js";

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

// Same-start-time rule and combined constraint checks (MAX_OVERLAP_STACKS = 2).
const staggeredOne = [interval("14:00", "15:30")];
assert.equal(detectScheduleConstraintViolation(staggeredOne, [...staggeredOne, interval("14:15", "15:30")]), null,
  "up to 2 overlapping activities with distinct start times are allowed");
const staggeredTwo = [interval("14:00", "15:30"), interval("14:15", "15:30")];
assert.equal(detectScheduleConstraintViolation(staggeredTwo, [...staggeredTwo, interval("14:30", "15:30")]), "overlap-limit",
  "a third overlapping activity must be rejected");
assert.equal(detectScheduleConstraintViolation(staggeredOne, [...staggeredOne, interval("14:00", "15:00")]), "same-start-time",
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
assert.equal(logic.buildActivityDuplicateBody({
  activity: allDay,
  summary: "All day (copy)",
  timeOverride: { start: { dateTime: "2027-10-01T09:00:00Z" }, end: { dateTime: "2027-10-01T10:00:00Z" } }
}), null, "all-day activities must not be duplicatable");

// Same-day duplicate slot search: late-night event searches backward on the same day, never jumps to next day.
const localIso = (year, monthIndex, day, hours, minutes = 0) =>
  new Date(year, monthIndex, day, hours, minutes, 0, 0).toISOString();

const lateEvent = {
  id: "late",
  summary: "Late Work",
  start: { dateTime: localIso(2027, 8, 2, 23, 0) },
  end: { dateTime: localIso(2027, 8, 3, 0, 0) }
};
const lateSlot = logic.findNextAvailableDuplicateSlot({ activities: [lateEvent], activity: lateEvent });
assert.ok(lateSlot, "late-night activity should find an earlier slot on the same day");
assert.equal(
  new Date(lateSlot.start.dateTime).getDate(),
  new Date(lateEvent.start.dateTime).getDate(),
  "duplicate slot must stay on the same day"
);

// Full-day blocked (3 concurrent 24h events) must return null rather than jumping to next day.
const fullDayBlockers = [
  { id: "f1", start: { dateTime: localIso(2027, 8, 2, 0, 0) }, end: { dateTime: localIso(2027, 8, 3, 0, 0) } },
  { id: "f2", start: { dateTime: localIso(2027, 8, 2, 0, 15) }, end: { dateTime: localIso(2027, 8, 3, 0, 0) } },
  { id: "f3", start: { dateTime: localIso(2027, 8, 2, 0, 30) }, end: { dateTime: localIso(2027, 8, 3, 0, 0) } }
];
const blockedTarget = {
  id: "f4",
  start: { dateTime: localIso(2027, 8, 2, 10, 0) },
  end: { dateTime: localIso(2027, 8, 2, 11, 0) }
};
assert.equal(
  logic.findNextAvailableDuplicateSlot({ activities: fullDayBlockers, activity: blockedTarget }),
  null,
  "full day must return null instead of jumping to another day"
);

// layoutOverlaps with maxVisibleCols >= 4 keeps a 4th staged duplicate visible in Day View.
const fourOverlap = [
  { id: "e1", startMin: 600, endMin: 720 },
  { id: "e2", startMin: 615, endMin: 720 },
  { id: "e3", startMin: 630, endMin: 720 },
  { id: "duplicate-draft:1", startMin: 600, endMin: 720 }
];
const expandedLayout = layoutOverlaps(fourOverlap, { maxVisibleCols: 4 });
assert.equal(Object.values(expandedLayout).every((p) => !p.hidden), true, "all 4 entries must stay visible when maxVisibleCols is 4");
assert.equal(expandedLayout["duplicate-draft:1"].visibleCols, 4);

const timed = activities[0];
const movedTimed = logic.buildActivityMoveBody({ activity: timed, dateStr: "2027-09-10" });
assert.equal((new Date(movedTimed.end.dateTime) - new Date(movedTimed.start.dateTime)) / 3600000, 1);

// Step 3 Gate: recurring event expansion checks future occurrences (up to 28) for collisions
// and excludes existing occurrences of the same series when editing.
const futureOccupiedActivities = [
  { id: "future-busy", summary: "Future Meeting", start: { dateTime: "2027-09-04T09:00:00+07:00" }, end: { dateTime: "2027-09-04T10:00:00+07:00" } }
];
const recurringCandidates = logic.activitySaveCandidateEntries({
  activities: futureOccupiedActivities,
  existingId: null,
  activityBody: {
    start: { dateTime: "2027-09-02T09:00:00+07:00" },
    end: { dateTime: "2027-09-02T10:00:00+07:00" },
    recurrence: ["RRULE:FREQ=DAILY;COUNT=5"]
  }
});
assert.equal(recurringCandidates.length, 6, "1 existing + 5 expanded recurring occurrences");
assert.equal(
  detectScheduleConstraintViolation(
    logic.overlapEntriesFromActivities(futureOccupiedActivities),
    recurringCandidates
  ),
  "same-start-time",
  "Occurrence #3 on 2027-09-04 colliding with existing event at 09:00 must be detected"
);

// Editing an existing series must not collide with its own existing occurrences
const existingSeriesOccurrences = [
  { id: "series1_20270902", recurringEventId: "series1", start: { dateTime: "2027-09-02T09:00:00+07:00" }, end: { dateTime: "2027-09-02T10:00:00+07:00" } },
  { id: "series1_20270903", recurringEventId: "series1", start: { dateTime: "2027-09-03T09:00:00+07:00" }, end: { dateTime: "2027-09-03T10:00:00+07:00" } }
];
const editSeriesCandidates = logic.activitySaveCandidateEntries({
  activities: existingSeriesOccurrences,
  existingId: "series1",
  activityBody: {
    start: { dateTime: "2027-09-02T09:00:00+07:00" },
    end: { dateTime: "2027-09-02T10:00:00+07:00" },
    recurrence: ["RRULE:FREQ=DAILY;COUNT=2"]
  }
});
assert.equal(
  detectScheduleConstraintViolation(
    logic.overlapEntriesFromActivities(existingSeriesOccurrences),
    editSeriesCandidates
  ),
  null,
  "Editing a series must exclude its own occurrences from conflict checks"
);

// Detailed violation reporting includes rule, date, time, and conflicting activity titles
const existingNamed = [
  { id: "a", title: "ประชุมทีม", start: new Date("2026-12-19T09:00:00"), end: new Date("2026-12-19T11:00:00") },
  { id: "b", title: "รีวิวงาน", start: new Date("2026-12-19T09:15:00"), end: new Date("2026-12-19T11:00:00") }
];
const overlapDetail = detectScheduleConstraintDetail(existingNamed, [
  ...existingNamed,
  { id: "d", title: "งานใหม่", start: new Date("2026-12-19T09:45:00"), end: new Date("2026-12-19T10:30:00") }
]);
assert.equal(overlapDetail.rule, "overlap-limit");
assert.equal(overlapDetail.count, 3);
const overlapMsg = formatScheduleConstraintError(overlapDetail, "บันทึกไม่ได้");
assert.ok(overlapMsg.includes("ซ้อนกันเกิน 2 ชั้น"), "Message should name the overlap rule");
assert.ok(overlapMsg.includes("19") && overlapMsg.includes("09:45"), "Message should include date and time");
assert.ok(overlapMsg.includes("ประชุมทีม"), "Message should include conflicting activity title");

const sameStartDetail = detectScheduleConstraintDetail([existingNamed[0]], [
  existingNamed[0],
  { id: "e", title: "ชนเวลาเริ่ม", start: new Date("2026-12-19T09:00:00"), end: new Date("2026-12-19T09:10:00") }
]);
const sameStartMsg = formatScheduleConstraintError(sameStartDetail, "บันทึกไม่ได้");
assert.ok(sameStartMsg.includes("เวลาเริ่มพร้อมกัน"), "Message should name same-start-time rule");
assert.ok(sameStartMsg.includes("19") && sameStartMsg.includes("09:00"), "Message should include date and time");
assert.ok(sameStartMsg.includes("ประชุมทีม"), "Message should include conflicting activity title");

console.log("PASS: Activity mutation overlap, same-start-time, copy naming, duplicate and timed/all-day move payloads");
