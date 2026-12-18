import test from "node:test";
import assert from "node:assert/strict";
import {
  findReminderTimeConflict,
  formatReminderConflictMessage,
  resolveIntervalSlotsOnDate
} from "./reminder-time-conflict.js";

test("once-at vs once-at detects exact same date and minute conflict", () => {
  const atMs = new Date(2026, 11, 20, 9, 30, 0).getTime();
  const existing = [{ id: "r1", title: "กินยา", type: "once-at", enabled: true, atMs }];
  const sameTime = { id: "r2", title: "ประชุม", type: "once-at", enabled: true, atMs };
  const differentMin = { id: "r3", title: "โทรหาลูกค้า", type: "once-at", enabled: true, atMs: atMs + 60_000 };
  const differentDay = { id: "r4", title: "นัดหมอ", type: "once-at", enabled: true, atMs: new Date(2026, 11, 21, 9, 30, 0).getTime() };

  const conflict = findReminderTimeConflict(sameTime, existing);
  assert.ok(conflict);
  assert.equal(conflict.conflictReminder.id, "r1");
  assert.equal(conflict.minute, 9 * 60 + 30);
  assert.match(formatReminderConflictMessage(conflict), /09:30/);

  assert.equal(findReminderTimeConflict(differentMin, existing), null);
  assert.equal(findReminderTimeConflict(differentDay, existing), null);
  assert.equal(findReminderTimeConflict(sameTime, existing, { ignoreId: "r1" }), null);
});

test("weekly vs weekly conflicts only when sharing both weekday and time", () => {
  const existing = [{ id: "w1", title: "ออกกำลังกาย", type: "weekly", enabled: true, days: [1, 3, 5], times: ["08:00", "18:00"] }];
  const sameDaySameTime = { id: "w2", title: "ดื่มน้ำ", type: "weekly", enabled: true, days: [3], times: ["18:00"] };
  const otherDaySameTime = { id: "w3", title: "อ่านหนังสือ", type: "weekly", enabled: true, days: [2, 4], times: ["08:00"] };
  const sameDayOtherTime = { id: "w4", title: "ยืดเส้น", type: "weekly", enabled: true, days: [1], times: ["08:15"] };

  assert.ok(findReminderTimeConflict(sameDaySameTime, existing));
  assert.equal(findReminderTimeConflict(otherDaySameTime, existing), null);
  assert.equal(findReminderTimeConflict(sameDayOtherTime, existing), null);
});

test("once-at vs weekly detects conflict while interval reminders are exempt from creation block", () => {
  // 2026-12-21 is Monday (day 1)
  const mon9am = new Date(2026, 11, 21, 9, 0, 0).getTime();
  const tue9am = new Date(2026, 11, 22, 9, 0, 0).getTime();
  const weeklyMon = { id: "w1", title: "Standup", type: "weekly", enabled: true, days: [1], times: ["09:00"] };
  const intervalHourly = { id: "i1", title: "พักสายตา", type: "interval", enabled: true, amount: 1, unit: "hours", windowStart: "09:00", windowEnd: "17:00" };

  assert.ok(findReminderTimeConflict({ id: "o1", title: "ส่งงาน", type: "once-at", enabled: true, atMs: mon9am }, [weeklyMon]));
  assert.equal(findReminderTimeConflict({ id: "o2", title: "ส่งงาน", type: "once-at", enabled: true, atMs: tue9am }, [weeklyMon]), null);
  // Interval is exempt in both directions
  assert.equal(findReminderTimeConflict(weeklyMon, [intervalHourly]), null);
  assert.equal(findReminderTimeConflict(intervalHourly, [weeklyMon]), null);
});

test("interval rule 1 (5 min): shifts colliding occurrence <= 5 min without shifting next interval slot", () => {
  const day = new Date(2026, 11, 21, 0, 0, 0); // Monday
  const interval5m = {
    id: "i5",
    title: "ยืดเส้น",
    type: "interval",
    enabled: true,
    amount: 5,
    unit: "minutes",
    windowStart: "09:00",
    windowEnd: "09:15"
  };
  const weeklyAt900 = { id: "w1", title: "Standup", type: "weekly", enabled: true, days: [1], times: ["09:00"] };
  const activityAt910 = { id: "a1", summary: "Sync", start: { dateTime: new Date(2026, 11, 21, 9, 10, 0).toISOString() } };

  const slots = resolveIntervalSlotsOnDate(interval5m, day, {
    reminders: [interval5m, weeklyAt900],
    activities: [activityAt910]
  });
  // Base slots: 540 (09:00), 545 (09:05), 550 (09:10), 555 (09:15)
  // 09:00 collides with weekly -> shifted to 09:01 (541); 09:05 stays at 09:05 (545)
  // 09:10 collides with activity -> shifted to 09:11 (551); 09:15 stays at 09:15 (555)
  assert.deepEqual(slots, [541, 545, 551, 555]);
});

test("interval rule 2 (1 or 2 min): skips colliding occurrence and resumes once clear", () => {
  const day = new Date(2026, 11, 21, 0, 0, 0); // Monday
  const interval2m = {
    id: "i2",
    title: "เช็คสถานะ",
    type: "interval",
    enabled: true,
    amount: 2,
    unit: "minutes",
    windowStart: "09:00",
    windowEnd: "09:06"
  };
  const interval1m = {
    id: "i1",
    title: "ชีพจร",
    type: "interval",
    enabled: true,
    amount: 1,
    unit: "minutes",
    windowStart: "09:00",
    windowEnd: "09:03"
  };
  const weeklyAt902 = { id: "w1", title: "Standup", type: "weekly", enabled: true, days: [1], times: ["09:02"] };
  const activityAt901 = { id: "a1", summary: "Call", start: { dateTime: new Date(2026, 11, 21, 9, 1, 0).toISOString() } };

  // 2-min base: 540, 542, 544, 546 -> 542 skipped, resumes at 544
  assert.deepEqual(
    resolveIntervalSlotsOnDate(interval2m, day, { reminders: [interval2m, weeklyAt902], activities: [] }),
    [540, 544, 546]
  );

  // 1-min base: 540, 541, 542, 543 -> 541 (activity) & 542 (weekly) skipped, resumes at 543
  assert.deepEqual(
    resolveIntervalSlotsOnDate(interval1m, day, { reminders: [interval1m, weeklyAt902], activities: [activityAt901] }),
    [540, 543]
  );
});

test("paused, completed, stopwatch, and routine reminders do not conflict", () => {
  const atMs = new Date(2026, 11, 20, 10, 0, 0).getTime();
  const existing = [
    { id: "paused", title: "พักไว้", type: "once-at", enabled: false, atMs },
    { id: "done", title: "เสร็จแล้ว", type: "once-at", enabled: true, completedAt: atMs - 1000, atMs },
    { id: "rt", title: "รูทีน", type: "routine", enabled: true, steps: ["a"] },
    { id: "sw", title: "จับเวลา", type: "stopwatch", enabled: true }
  ];
  assert.equal(findReminderTimeConflict({ id: "o1", title: "ใหม่", type: "once-at", enabled: true, atMs }, existing), null);
});
