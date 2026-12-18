import test from "node:test";
import assert from "node:assert/strict";
import {
  REMINDER_SORT_MODE,
  compareRemindersByUpcomingTime,
  getNextReminderSortMode,
  getUpcomingDueAt,
  normalizeReminderSort
} from "./reminder-upcoming-time.js";

function localTs(year, month, day, hour, minute = 0) {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

test("multi-time weekly reminder ignores passed times and picks only the next upcoming time", () => {
  // 2026-12-14 is Monday (day 1)
  const now = localTs(2026, 12, 14, 9, 0);
  const reminder = {
    id: "w1",
    type: "weekly",
    enabled: true,
    days: [1, 3, 5],
    time: "08:00",
    times: ["08:00", "14:30", "20:00"],
    nextDueAt: localTs(2026, 12, 14, 8, 0) // stale passed time
  };

  assert.equal(getUpcomingDueAt(reminder, now), localTs(2026, 12, 14, 14, 30));
});

test("sorting orders multi-time reminders by their next upcoming time", () => {
  // 2026-12-14 is Monday (day 1)
  const now = localTs(2026, 12, 14, 9, 0);
  const multiLater = {
    id: "multi-later",
    type: "weekly",
    enabled: true,
    days: [1],
    times: ["08:00", "16:00"],
    nextDueAt: localTs(2026, 12, 14, 8, 0)
  };
  const upcomingSooner = {
    id: "sooner",
    type: "weekly",
    enabled: true,
    days: [1],
    times: ["10:30"],
    nextDueAt: localTs(2026, 12, 14, 10, 30)
  };
  const passedOnce = {
    id: "passed-once",
    type: "once-at",
    enabled: true,
    atMs: localTs(2026, 12, 14, 8, 30),
    nextDueAt: localTs(2026, 12, 14, 8, 30)
  };

  const nearest = [multiLater, passedOnce, upcomingSooner].sort((a, b) =>
    compareRemindersByUpcomingTime(a, b, now, "nearest")
  );
  assert.deepEqual(nearest.map((r) => r.id), ["sooner", "multi-later", "passed-once"]);

  const farthest = [multiLater, passedOnce, upcomingSooner].sort((a, b) =>
    compareRemindersByUpcomingTime(a, b, now, "farthest")
  );
  assert.deepEqual(farthest.map((r) => r.id), ["passed-once", "multi-later", "sooner"]);
});

test("snoozed time is used only while still in the future", () => {
  const now = localTs(2026, 12, 14, 9, 0);
  const futureSnooze = localTs(2026, 12, 14, 9, 15);
  const reminder = {
    id: "snoozed",
    type: "weekly",
    enabled: true,
    days: [1],
    times: ["08:00", "15:00"],
    nextDueAt: futureSnooze,
    snoozedUntil: futureSnooze
  };
  assert.equal(getUpcomingDueAt(reminder, now), futureSnooze);

  const pastSnooze = localTs(2026, 12, 14, 8, 45);
  const expiredSnoozeReminder = { ...reminder, nextDueAt: pastSnooze, snoozedUntil: pastSnooze };
  assert.equal(getUpcomingDueAt(expiredSnoozeReminder, now), localTs(2026, 12, 14, 15, 0));
});

test("3-pattern direct sort cycle orders upcoming-bottom, upcoming-top, and unscheduled-top correctly", () => {
  const now = localTs(2026, 12, 14, 9, 0);
  const soonest = {
    id: "soonest",
    type: "weekly",
    enabled: true,
    days: [1],
    times: ["10:00"],
    nextDueAt: localTs(2026, 12, 14, 10, 0)
  };
  const later = {
    id: "later",
    type: "weekly",
    enabled: true,
    days: [1],
    times: ["16:00"],
    nextDueAt: localTs(2026, 12, 14, 16, 0)
  };
  const passedOnce = {
    id: "passed-once",
    type: "once-at",
    enabled: true,
    atMs: localTs(2026, 12, 14, 8, 0),
    nextDueAt: localTs(2026, 12, 14, 8, 0)
  };
  const routine = {
    id: "routine",
    type: "routine",
    enabled: true,
    steps: ["Step 1"]
  };
  const stopwatch = {
    id: "stopwatch",
    type: "stopwatch",
    enabled: false
  };
  const sample = [routine, later, passedOnce, stopwatch, soonest];

  const orderOf = (mode) =>
    [...sample]
      .sort((a, b) => compareRemindersByUpcomingTime(a, b, now, mode))
      .map((r) => r.id);

  // 1) Soonest upcoming timed at bottom
  assert.deepEqual(
    orderOf(REMINDER_SORT_MODE.UPCOMING_BOTTOM),
    ["routine", "stopwatch", "passed-once", "later", "soonest"]
  );

  // 2) Soonest upcoming timed at top
  assert.deepEqual(
    orderOf(REMINDER_SORT_MODE.UPCOMING_TOP),
    ["soonest", "later", "passed-once", "routine", "stopwatch"]
  );

  // 3) Keep soonest upcoming timed first, move no-date/time reminders above them
  assert.deepEqual(
    orderOf(REMINDER_SORT_MODE.UNSCHEDULED_TOP),
    ["routine", "stopwatch", "soonest", "later", "passed-once"]
  );

  // Direct click cycle order: 1 -> 2 -> 3 -> 4 -> 1
  assert.equal(getNextReminderSortMode(REMINDER_SORT_MODE.UPCOMING_BOTTOM), REMINDER_SORT_MODE.UPCOMING_TOP);
  assert.equal(getNextReminderSortMode(REMINDER_SORT_MODE.UPCOMING_TOP), REMINDER_SORT_MODE.UNSCHEDULED_TOP);
  assert.equal(getNextReminderSortMode(REMINDER_SORT_MODE.UNSCHEDULED_TOP), REMINDER_SORT_MODE.HYBRID_TOP);
  assert.equal(getNextReminderSortMode(REMINDER_SORT_MODE.HYBRID_TOP), REMINDER_SORT_MODE.UPCOMING_BOTTOM);

  // Legacy object configs normalize cleanly
  assert.equal(normalizeReminderSort({ upcomingPosition: "bottom", unscheduledPosition: "bottom" }), REMINDER_SORT_MODE.UPCOMING_BOTTOM);
  assert.equal(normalizeReminderSort({ upcomingPosition: "top", unscheduledPosition: "top" }), REMINDER_SORT_MODE.UNSCHEDULED_TOP);
  assert.equal(normalizeReminderSort({ upcomingPosition: "top", unscheduledPosition: "bottom" }), REMINDER_SORT_MODE.UPCOMING_TOP);
});


test("due countdown stays in the same sort position as when it was running", () => {
  const beforeDue = localTs(2026, 12, 14, 9, 4);
  const afterDue = localTs(2026, 12, 14, 9, 6);
  const timer = {
    id: "timer",
    type: "countdown",
    enabled: true,
    startedAt: localTs(2026, 12, 14, 9, 0),
    durationMs: 5 * 60 * 1000,
    nextDueAt: localTs(2026, 12, 14, 9, 5)
  };
  const weekly = {
    id: "weekly",
    type: "weekly",
    enabled: true,
    days: [1],
    times: ["10:00"],
    nextDueAt: localTs(2026, 12, 14, 10, 0)
  };
  const stopwatch = { id: "stopwatch", type: "stopwatch", enabled: false };

  for (const mode of ["upcoming-top", "upcoming-bottom", "unscheduled-top", "hybrid-top"]) {
    const orderBefore = [stopwatch, weekly, timer]
      .sort((a, b) => compareRemindersByUpcomingTime(a, b, beforeDue, mode))
      .map((r) => r.id);
    const orderAfter = [stopwatch, weekly, timer]
      .sort((a, b) => compareRemindersByUpcomingTime(a, b, afterDue, mode))
      .map((r) => r.id);
    assert.deepEqual(orderAfter, orderBefore);
  }
});

test("hybrid-top sort mode moves merged Once-At and Weekly reminders above regular reminders", () => {
  const now = localTs(2026, 12, 14, 9, 0);
  const regularSooner = {
    id: "regular-sooner",
    type: "weekly",
    enabled: true,
    days: [1],
    times: ["09:30"],
    nextDueAt: localTs(2026, 12, 14, 9, 30)
  };
  const hybridWeeklyLater = {
    id: "hybrid-weekly",
    type: "weekly",
    routineId: "rt-1",
    enabled: true,
    days: [1],
    times: ["15:00"],
    nextDueAt: localTs(2026, 12, 14, 15, 0)
  };
  const hybridOnceSooner = {
    id: "hybrid-once",
    type: "once-at",
    routineId: "rt-2",
    enabled: true,
    atMs: localTs(2026, 12, 14, 11, 0),
    nextDueAt: localTs(2026, 12, 14, 11, 0)
  };
  const routine = { id: "routine", type: "routine", enabled: true, steps: ["A"] };

  const ordered = [routine, regularSooner, hybridWeeklyLater, hybridOnceSooner]
    .sort((a, b) => compareRemindersByUpcomingTime(a, b, now, REMINDER_SORT_MODE.HYBRID_TOP))
    .map((r) => r.id);

  assert.deepEqual(ordered, ["hybrid-once", "hybrid-weekly", "regular-sooner", "routine"]);
});
