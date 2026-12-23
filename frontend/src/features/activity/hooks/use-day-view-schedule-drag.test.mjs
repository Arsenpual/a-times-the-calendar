import test from "node:test";
import assert from "node:assert/strict";
import {
  buildLayer1ScheduleEntries,
  computeScheduleDragMinutes,
  resolveLayer2CommitBatch
} from "./use-day-view-schedule-drag.js";

const ZOOM_HOUR_HEIGHTS = [
  { label: "1h (60m)", hourHeight: 56 },
  { label: "30m", hourHeight: 96 },
  { label: "15m", hourHeight: 176 },
  { label: "5m", hourHeight: 432 }
];

test("resize-bottom snaps in 5-minute steps across every zoom level (including 1h and 30m)", () => {
  for (const { label, hourHeight } of ZOOM_HOUR_HEIGHTS) {
    const pxPer5Min = (5 / 60) * hourHeight;

    const expanded5 = computeScheduleDragMinutes({
      mode: "resize-bottom",
      origStartMin: 540, // 09:00
      origEndMin: 600,   // 10:00
      effectiveDy: pxPer5Min,
      hourHeight,
      moveSnapMinutes: 15,
      resizeSnapMinutes: 5
    });
    assert.deepEqual(expanded5, { startMin: 540, endMin: 605 }, `${label}: +5 min`);

    const shrunk5 = computeScheduleDragMinutes({
      mode: "resize-bottom",
      origStartMin: 540,
      origEndMin: 600,
      effectiveDy: -pxPer5Min,
      hourHeight,
      moveSnapMinutes: 15,
      resizeSnapMinutes: 5
    });
    assert.deepEqual(shrunk5, { startMin: 540, endMin: 595 }, `${label}: -5 min`);

    const shrunkToMin = computeScheduleDragMinutes({
      mode: "resize-bottom",
      origStartMin: 540,
      origEndMin: 600,
      effectiveDy: -hourHeight * 2,
      hourHeight,
      moveSnapMinutes: 15,
      resizeSnapMinutes: 5
    });
    assert.deepEqual(shrunkToMin, { startMin: 540, endMin: 545 }, `${label}: clamped to 5-min minimum`);
  }
});

test("resize-top snaps in 5-minute steps across every zoom level and clamps to day start and min duration", () => {
  for (const { label, hourHeight } of ZOOM_HOUR_HEIGHTS) {
    const pxPer5Min = (5 / 60) * hourHeight;

    const movedEarlier = computeScheduleDragMinutes({
      mode: "resize-top",
      origStartMin: 540,
      origEndMin: 600,
      effectiveDy: -pxPer5Min,
      hourHeight,
      moveSnapMinutes: 15,
      resizeSnapMinutes: 5
    });
    assert.deepEqual(movedEarlier, { startMin: 535, endMin: 600 }, `${label}: start -5 min`);

    const movedLater = computeScheduleDragMinutes({
      mode: "resize-top",
      origStartMin: 540,
      origEndMin: 600,
      effectiveDy: pxPer5Min * 2,
      hourHeight,
      moveSnapMinutes: 15,
      resizeSnapMinutes: 5
    });
    assert.deepEqual(movedLater, { startMin: 550, endMin: 600 }, `${label}: start +10 min`);

    const clampedToMin = computeScheduleDragMinutes({
      mode: "resize-top",
      origStartMin: 540,
      origEndMin: 600,
      effectiveDy: hourHeight * 2,
      hourHeight,
      moveSnapMinutes: 15,
      resizeSnapMinutes: 5
    });
    assert.deepEqual(clampedToMin, { startMin: 595, endMin: 600 }, `${label}: clamped to 5-min minimum`);
  }

  const clampedToMidnight = computeScheduleDragMinutes({
    mode: "resize-top",
    origStartMin: 10,
    origEndMin: 60,
    effectiveDy: -100,
    hourHeight: 56,
    resizeSnapMinutes: 5
  });
  assert.deepEqual(clampedToMidnight, { startMin: 0, endMin: 60 });
});

test("move preserves 5-minute and 10-minute event durations", () => {
  const movedShort = computeScheduleDragMinutes({
    mode: "move",
    origStartMin: 540,
    origEndMin: 545, // 5-minute event
    effectiveDy: (15 / 60) * 56,
    hourHeight: 56,
    moveSnapMinutes: 15,
    resizeSnapMinutes: 5
  });
  assert.deepEqual(movedShort, { startMin: 555, endMin: 560 });

  const clampedEndOfDay = computeScheduleDragMinutes({
    mode: "resize-bottom",
    origStartMin: 1430,
    origEndMin: 1435,
    effectiveDy: 100,
    hourHeight: 56,
    resizeSnapMinutes: 5
  });
  assert.deepEqual(clampedEndOfDay, { startMin: 1430, endMin: 1440 });
});

function atTime(hour, minute = 0) {
  return new Date(2026, 11, 23, hour, minute, 0, 0);
}

function makeTimedEntry(id, startHour, endHour, startMin = 0, endMin = 0) {
  const start = atTime(startHour, startMin);
  const end = atTime(endHour, endMin);
  return {
    calendarId: id,
    title: `Activity ${id}`,
    start,
    end,
    origStart: start,
    origEnd: end
  };
}

test("Layer 1 schedule entries reflect staged draft positions immediately", () => {
  const entries = [makeTimedEntry("A", 9, 10), makeTimedEntry("B", 10, 11)];
  const drafts = new Map([["A", { start: atTime(11), end: atTime(12) }]]);
  const layer1 = buildLayer1ScheduleEntries(entries, drafts);
  assert.equal(layer1[0].start.getHours(), 11);
  assert.equal(layer1[1].start.getHours(), 10);
});

test("Layer 2 commit auto-batches vacated slot dependency when saving B moved into A's old slot", () => {
  const entries = [makeTimedEntry("A", 9, 10), makeTimedEntry("B", 10, 11)];
  const drafts = new Map([
    ["A", { start: atTime(11), end: atTime(12) }],
    ["B", { start: atTime(9), end: atTime(10) }]
  ]);

  const result = resolveLayer2CommitBatch({ targetId: "B", dayTimedEntries: entries, draftTimes: drafts });
  assert.equal(result.violation, null);
  assert.deepEqual(new Set(result.batchIds), new Set(["B", "A"]));
  assert.equal(result.changes.length, 2);
});

test("Layer 2 commit handles A <-> B swap cleanly", () => {
  const entries = [makeTimedEntry("A", 9, 10), makeTimedEntry("B", 10, 11)];
  const drafts = new Map([
    ["A", { start: atTime(10), end: atTime(11) }],
    ["B", { start: atTime(9), end: atTime(10) }]
  ]);

  const result = resolveLayer2CommitBatch({ targetId: "B", dayTimedEntries: entries, draftTimes: drafts });
  assert.equal(result.violation, null);
  assert.deepEqual(new Set(result.batchIds), new Set(["B", "A"]));
});

test("Layer 2 commit keeps unrelated drafts separate when saving a single non-conflicting card", () => {
  const entries = [makeTimedEntry("A", 9, 10), makeTimedEntry("B", 14, 15)];
  const drafts = new Map([
    ["A", { start: atTime(11), end: atTime(12) }],
    ["B", { start: atTime(15), end: atTime(16) }]
  ]);

  const result = resolveLayer2CommitBatch({ targetId: "B", dayTimedEntries: entries, draftTimes: drafts });
  assert.equal(result.violation, null);
  assert.deepEqual(result.batchIds, ["B"]);
});

test("Layer 2 commit blocks unresolved Layer 1 conflict even after dependency expansion", () => {
  const entries = [makeTimedEntry("A", 9, 10), makeTimedEntry("B", 10, 11)];
  const drafts = new Map([
    ["A", { start: atTime(12), end: atTime(13) }],
    ["B", { start: atTime(12), end: atTime(13) }]
  ]);

  const result = resolveLayer2CommitBatch({ targetId: null, dayTimedEntries: entries, draftTimes: drafts });
  assert.ok(result.violation);
});
