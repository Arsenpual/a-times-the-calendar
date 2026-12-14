import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBase0CycleGrid,
  buildBase0CycleYearSummary,
  cycleYearToDayIndex,
  dayIndexToCycleYear,
  dayIndexToGregorian,
  gregorianToDayIndex
} from "./cycle-year-engine.js";
import { clampToMinCalendarDate, createCalendarDate, getYearWeekBlock, isBeforeMinCalendarDate } from "./date-utils.js";

test("Week 1 has 7 days (0..6), with Day 0 bound to codename F (First) and never linked to 1", () => {
  const day0 = dayIndexToCycleYear(0);
  assert.equal(day0.code, "F");
  assert.equal(day0.codeName, "First");
  assert.equal(day0.cycleYear, 0);
  assert.equal(day0.cycle, 0);
  assert.equal(day0.dayOfCycle, 0);
  assert.equal(day0.locked, true);

  const grid = buildBase0CycleGrid(1, 1);
  assert.equal(grid.dayCount, 28);
  assert.equal(grid.weeks.length, 4);

  const week1 = grid.weeks[0].days;
  assert.equal(week1.length, 7);
  assert.equal(week1[0].dayIndex, 0);
  assert.equal(week1[0].code, "F");
  assert.equal(week1[0].codeName, "First");
  assert.equal(week1[0].cycleYear, 0);
  assert.equal(week1[0].cycle, 0);
  assert.equal(week1[0].dayOfCycle, 0);
  assert.equal(week1[0].displayDay, "F");
  assert.equal(week1[0].locked, true);
  assert.equal(week1[0].weekday, 0); // Sunday

  for (let d = 1; d <= 6; d += 1) {
    assert.equal(week1[d].dayIndex, d);
    assert.equal(week1[d].dayOfCycle, d);
    assert.equal(week1[d].displayDay, String(d));
    assert.equal(week1[d].locked, false);
    assert.equal(week1[d].isoDate, `0001-01-0${d}`);
    assert.equal(week1[d].weekday, d); // Mon..Sat
  }
});

test("2026-12-15 maps to dayIndex 739965 (CY2033, C12, D10, Tuesday)", () => {
  const dayIndex = gregorianToDayIndex(2026, 12, 15);
  assert.equal(dayIndex, 739965);
  const cy = dayIndexToCycleYear(dayIndex);
  assert.equal(cy.cycleYear, 2033);
  assert.equal(cy.cycle, 12);
  assert.equal(cy.dayOfCycle, 10);
  assert.equal(cy.weekday, 2);
  assert.equal(cy.locked, false);
  assert.deepEqual(dayIndexToGregorian(dayIndex), { year: 2026, month: 12, day: 15 });
});

test("CY1+ boundaries roll cleanly at 28 days (Sun–Sat) and 364 days", () => {
  const c1End = dayIndexToCycleYear(27);
  assert.equal(c1End.cycleYear, 1);
  assert.equal(c1End.cycle, 1);
  assert.equal(c1End.dayOfCycle, 27);
  assert.equal(c1End.weekday, 6);

  const c2Start = dayIndexToCycleYear(28);
  assert.equal(c2Start.cycleYear, 1);
  assert.equal(c2Start.cycle, 2);
  assert.equal(c2Start.dayOfCycle, 1);
  assert.equal(c2Start.weekday, 0);

  const y1End = dayIndexToCycleYear(363);
  assert.equal(y1End.cycleYear, 1);
  assert.equal(y1End.cycle, 13);
  assert.equal(y1End.dayOfCycle, 28);
  assert.equal(y1End.weekday, 6);

  const y2Start = dayIndexToCycleYear(364);
  assert.equal(y2Start.cycleYear, 2);
  assert.equal(y2Start.cycle, 1);
  assert.equal(y2Start.dayOfCycle, 1);
  assert.equal(y2Start.weekday, 0);
});

test("Bijection holds across 1500 days from dayIndex 0", () => {
  for (let i = 0; i < 1500; i += 1) {
    const g = dayIndexToGregorian(i);
    assert.equal(gregorianToDayIndex(g.year, g.month, g.day), i);
    const cy = dayIndexToCycleYear(i);
    assert.equal(cycleYearToDayIndex(cy), i);
  }
});

test("buildBase0CycleYearSummary(2033) has 13 cycles (C1..C13) = 364 days Sunday–Saturday", () => {
  const summary = buildBase0CycleYearSummary(2033);
  assert.equal(summary.totalCycles, 13);
  assert.equal(summary.totalDays, 364);
  assert.equal(summary.cycles.length, 13);
  assert.equal(summary.startIso, "2026-02-01");
  assert.equal(summary.endIso, "2027-01-30");
  assert.equal(summary.cycles[11].startIso, "2026-12-06");
  assert.equal(summary.cycles[11].endIso, "2027-01-02");
});

test("isBeforeMinCalendarDate and clampToMinCalendarDate block locked 0000-12-31 / 0000-01-00 dates", () => {
  assert.equal(isBeforeMinCalendarDate("0000-12-31"), true);
  assert.equal(isBeforeMinCalendarDate("0000-01-00"), true);
  assert.equal(isBeforeMinCalendarDate(createCalendarDate(0, 11, 31)), true);
  assert.equal(isBeforeMinCalendarDate("0001-01-01"), false);
  assert.equal(isBeforeMinCalendarDate(createCalendarDate(1, 0, 1)), false);

  const clamped = clampToMinCalendarDate(createCalendarDate(0, 11, 31));
  assert.equal(clamped.getFullYear(), 1);
  assert.equal(clamped.getMonth(), 0);
  assert.equal(clamped.getDate(), 1);
});

test("Year 1900 non-leap Feb 28 -> Mar 1 and 1920 LMT timezone transition week blocks are exact", () => {
  const feb28 = gregorianToDayIndex(1900, 2, 28);
  const mar1 = gregorianToDayIndex(1900, 3, 1);
  assert.equal(mar1 - feb28, 1);
  assert.deepEqual(dayIndexToGregorian(feb28), { year: 1900, month: 2, day: 28 });
  assert.deepEqual(dayIndexToGregorian(mar1), { year: 1900, month: 3, day: 1 });

  const aug15 = createCalendarDate(1920, 7, 15);
  const wb = getYearWeekBlock(aug15);
  assert.ok(wb.start <= aug15 && wb.end >= aug15, "getYearWeekBlock must contain 1920-08-15 across LMT change");
});
