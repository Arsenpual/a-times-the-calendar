import test from "node:test";
import assert from "node:assert/strict";
import { compareRemindersByUpcomingTime, getUpcomingDueAt } from "./reminder-upcoming-time.js";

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

test("sorting orders multi-time reminders by their next upcoming time and pushes passed one-shots to the end", () => {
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
  assert.deepEqual(farthest.map((r) => r.id), ["multi-later", "sooner", "passed-once"]);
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
