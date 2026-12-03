import assert from "node:assert/strict";
import test from "node:test";
import { getNowIndicatorMetrics } from "./daily-planner-layout.js";

test("getNowIndicatorMetrics returns null for non-matching dates or invalid inputs", () => {
  const now = new Date(2026, 11, 3, 7, 30, 0);
  const yesterday = new Date(2026, 11, 2, 0, 0, 0);
  assert.equal(getNowIndicatorMetrics(now, yesterday), null);
  assert.equal(getNowIndicatorMetrics(null, now), null);
  assert.equal(getNowIndicatorMetrics(now, new Date("invalid")), null);
});

test("getNowIndicatorMetrics computes exact minutes, percentage, label, and edge alignment", () => {
  const day = new Date(2026, 11, 3, 0, 0, 0);

  const midDay = getNowIndicatorMetrics(new Date(2026, 11, 3, 12, 0, 0), day);
  assert.deepEqual(
    { minutes: midDay.minutes, percent: midDay.percent, label: midDay.label, edge: midDay.edge },
    { minutes: 720, percent: 50, label: "12:00", edge: "center" }
  );

  const earlyMorning = getNowIndicatorMetrics(new Date(2026, 11, 3, 0, 15, 0), day);
  assert.equal(earlyMorning.label, "00:15");
  assert.equal(earlyMorning.edge, "start");

  const lateNight = getNowIndicatorMetrics(new Date(2026, 11, 3, 23, 45, 0), day);
  assert.equal(lateNight.label, "23:45");
  assert.equal(lateNight.edge, "end");
});
