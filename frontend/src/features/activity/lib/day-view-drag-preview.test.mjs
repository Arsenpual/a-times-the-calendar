import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_OVERLAP_STACKS,
  MAX_STAGING_OVERLAP_STACKS,
  exceedsOverlapLimit,
  layoutOverlaps
} from "../../../shared/lib/timeline-layout.js";
import {
  clampMinute,
  isPointInRect,
  intersectRects,
  getVisibleCanvasRect,
  isPointInTimelinePreview,
  getTimelinePreviewBoxRect,
  isPointInTimelinePreviewBox,
  computeArchiveCanvasMinutes,
  computeTimelineMoveMinutes
} from "./day-view-drag-preview.js";

test("clampMinute clamps values within [min, max]", () => {
  assert.equal(clampMinute(-10, 0, 1440), 0);
  assert.equal(clampMinute(540, 0, 1440), 540);
  assert.equal(clampMinute(1500, 0, 1440), 1440);
});

test("isPointInRect checks inclusive bounds and rejects empty or invalid rects", () => {
  const rect = { left: 100, right: 300, top: 50, bottom: 250, width: 200, height: 200 };
  assert.equal(isPointInRect(100, 50, rect), true);
  assert.equal(isPointInRect(300, 250, rect), true);
  assert.equal(isPointInRect(200, 150, rect), true);
  assert.equal(isPointInRect(99.9, 150, rect), false);
  assert.equal(isPointInRect(300.1, 150, rect), false);
  assert.equal(isPointInRect(200, 49.9, rect), false);
  assert.equal(isPointInRect(200, 250.1, rect), false);
  assert.equal(isPointInRect(100, 50, { left: 100, right: 100, top: 50, bottom: 250, width: 0, height: 200 }), false);
  assert.equal(isPointInRect(Number.NaN, 150, rect), false);
  assert.equal(isPointInRect(150, 150, null), false);
});

test("getVisibleCanvasRect clips timeline canvas against visible scroll viewport", () => {
  const canvasRect = { left: 120, right: 620, top: -200, bottom: 1144, width: 500, height: 1344 };
  const scrollRect = { left: 60, right: 560, top: 180, bottom: 720, width: 500, height: 540 };
  assert.deepEqual(getVisibleCanvasRect(canvasRect, scrollRect), {
    left: 120,
    right: 560,
    top: 180,
    bottom: 720,
    width: 440,
    height: 540
  });

  // No overlap returns null
  assert.equal(
    getVisibleCanvasRect(
      { left: 600, right: 900, top: 100, bottom: 400 },
      { left: 100, right: 500, top: 100, bottom: 400 }
    ),
    null
  );
});

test("isPointInTimelinePreview uses pointer coordinates rather than floating card bounds", () => {
  // Timeline canvas starts at x=200 while a 216px-wide ghost card extends +/-108px around the pointer.
  const canvasRect = { left: 200, right: 700, top: 100, bottom: 1444 };
  const scrollRect = { left: 140, right: 700, top: 150, bottom: 750 };
  const ghostWidth = 216;
  const ghostHeight = 192;

  // Pointer is at x=190 (outside canvas left edge 200), even though the card's right edge (190 + 108 = 298) overlaps canvas.
  const pointerOutsideLeft = 190;
  assert.equal(pointerOutsideLeft + ghostWidth / 2 > canvasRect.left, true);
  assert.equal(isPointInTimelinePreview(pointerOutsideLeft, 300, canvasRect, scrollRect), false);

  // Pointer crosses top scroll viewport boundary: at y=148 card bottom (148 + 96 = 244) overlaps visible preview,
  // but pointer itself is above scrollRect.top (150), so card must remain visible.
  const pointerAboveScroll = 148;
  assert.equal(pointerAboveScroll + ghostHeight / 2 > scrollRect.top, true);
  assert.equal(isPointInTimelinePreview(320, pointerAboveScroll, canvasRect, scrollRect), false);

  // Pointer moves right onto canvas and inside scroll viewport -> inside preview area -> hide floating card.
  assert.equal(isPointInTimelinePreview(200, 300, canvasRect, scrollRect), true);
  assert.equal(isPointInTimelinePreview(350, 150, canvasRect, scrollRect), true);

  // Pointer exits to archive/right side (x=701) or below scroll viewport (y=751) -> show card again immediately.
  assert.equal(isPointInTimelinePreview(701, 300, canvasRect, scrollRect), false);
  assert.equal(isPointInTimelinePreview(350, 751, canvasRect, scrollRect), false);
});

test("computeArchiveCanvasMinutes aligns directly with pointer time without dodging offset", () => {
  // hourHeight = 60px -> 1px per minute. canvasTop = 100.
  // Pointer at y=280 is 180px into canvas -> 03:00 (180 min). With 60m duration centered on pointer -> 02:30..03:30 (150..210).
  assert.deepEqual(
    computeArchiveCanvasMinutes({
      clientY: 280,
      canvasTop: 100,
      hourHeight: 60,
      durationMin: 60,
      snapMinutes: 15
    }),
    { startMinute: 150, endMinute: 210 }
  );

  // Clamps to day boundaries cleanly.
  assert.deepEqual(
    computeArchiveCanvasMinutes({
      clientY: 95,
      canvasTop: 100,
      hourHeight: 60,
      durationMin: 60,
      snapMinutes: 15
    }),
    { startMinute: 0, endMinute: 60 }
  );

  assert.deepEqual(
    computeArchiveCanvasMinutes({
      clientY: 1600,
      canvasTop: 100,
      hourHeight: 60,
      durationMin: 90,
      snapMinutes: 15
    }),
    { startMinute: 1350, endMinute: 1440 }
  );
});

test("computeTimelineMoveMinutes preserves grab offset and snaps cleanly within day bounds", () => {
  // hourHeight = 60px -> 1px/min. grabOffsetMin = 20m inside a 60m event.
  // Pointer at 320px below canvasTop (05:20 = 320m) -> raw start 300m (05:00) -> 05:00..06:00.
  assert.deepEqual(
    computeTimelineMoveMinutes({
      clientY: 420,
      canvasTop: 100,
      hourHeight: 60,
      durationMin: 60,
      grabOffsetMin: 20,
      snapMinutes: 15
    }),
    { startMin: 300, endMin: 360 }
  );

  // Falls back to durationMin / 2 when grabOffsetMin is omitted or non-finite.
  assert.deepEqual(
    computeTimelineMoveMinutes({
      clientY: 400,
      canvasTop: 100,
      hourHeight: 60,
      durationMin: 60,
      grabOffsetMin: Number.NaN,
      snapMinutes: 15
    }),
    { startMin: 270, endMin: 330 }
  );

  // Clamps at midnight boundaries while keeping full duration.
  assert.deepEqual(
    computeTimelineMoveMinutes({
      clientY: 1580,
      canvasTop: 100,
      hourHeight: 60,
      durationMin: 45,
      grabOffsetMin: 15,
      snapMinutes: 15
    }),
    { startMin: 1395, endMin: 1440 }
  );
});

test("intersectRects clips a preview box to its visible scroll container", () => {
  const slotRect = { left: 800, right: 1016, top: 640, bottom: 832, width: 216, height: 192 };
  const listRect = { left: 790, right: 1040, top: 200, bottom: 700, width: 250, height: 500 };
  assert.deepEqual(intersectRects(slotRect, listRect), {
    left: 800,
    right: 1016,
    top: 640,
    bottom: 700,
    width: 216,
    height: 60
  });
});

test("isPointInTimelinePreviewBox checks exact dashed preview box bounds, not the entire timeline canvas", () => {
  // Canvas x: 200..600 (width 400), y: 100..1540. Scroll viewport y: 150..750.
  const canvasRect = { left: 200, right: 600, top: 100, bottom: 1540, width: 400, height: 1440 };
  const scrollRect = { left: 140, right: 600, top: 150, bottom: 750, width: 460, height: 600 };

  // Dashed preview placed in column 2 of 2 (leftPct=50, colWidth=50, inset=4):
  // x: 200 + 200 + 4 = 404 .. 404 + (200 - 8) = 596
  // y: 100 + 240 = 340 .. 340 + 54 = 394
  const previewParams = {
    canvasRect,
    scrollRect,
    topPx: 240,
    heightPx: 54,
    leftPct: 50,
    colWidth: 50
  };
  assert.deepEqual(getTimelinePreviewBoxRect(previewParams), {
    left: 404,
    right: 596,
    top: 340,
    bottom: 394,
    width: 192,
    height: 54
  });

  // Pointer is inside timeline canvas (column 1, x=350, y=365), and a 216px floating card overlaps column 2 (350+108=458 > 404),
  // BUT the pointer itself is OUTSIDE the dashed preview box -> card must stay visible (false).
  assert.equal(isPointInTimelinePreviewBox(350, 365, previewParams), false);

  // Pointer is inside timeline canvas right above or below the dashed preview box (e.g. clamped or snapped) -> false.
  assert.equal(isPointInTimelinePreviewBox(500, 339, previewParams), false);
  assert.equal(isPointInTimelinePreviewBox(500, 395, previewParams), false);

  // Pointer enters the exact dashed preview box -> true (card hides immediately).
  assert.equal(isPointInTimelinePreviewBox(404, 340, previewParams), true);
  assert.equal(isPointInTimelinePreviewBox(500, 365, previewParams), true);
  assert.equal(isPointInTimelinePreviewBox(596, 394, previewParams), true);

  // Preview partially scrolled below scrollRect.bottom (750): y=720..780 -> visible only 720..750.
  const clippedParams = { ...previewParams, topPx: 620, heightPx: 60 };
  assert.equal(isPointInTimelinePreviewBox(500, 745, clippedParams), true);
  assert.equal(isPointInTimelinePreviewBox(500, 755, clippedParams), false);
});

test("layoutOverlaps expands entries and previews into non-overlapping space and empty adjacent columns", () => {
  const layout = layoutOverlaps([
    { id: "long", startMin: 540, endMin: 720 },     // 09:00-12:00 (col 2 in 3-col cluster)
    { id: "shortA", startMin: 540, endMin: 600 },   // 09:00-10:00 (col 0)
    { id: "shortB", startMin: 570, endMin: 630 },   // 09:30-10:30 (col 1)
    { id: "previewInGap", startMin: 660, endMin: 720 }, // 11:00-12:00 (col 0, col 1 is free -> span 2)
    { id: "previewOpen", startMin: 780, endMin: 840 }   // 13:00-14:00 (no overlap -> 1 col, span 1 = 100%)
  ]);

  assert.equal(layout.previewOpen.columns, 1);
  assert.equal(layout.previewOpen.span, 1);
  assert.equal(layout.previewOpen.stackIndex, 0);

  assert.equal(layout.previewInGap.columns, 3);
  assert.equal(layout.previewInGap.stackIndex, 0);
  assert.equal(layout.previewInGap.span, 2);

  assert.equal(layout.shortA.span, 1);
  assert.equal(layout.shortB.span, 1);
  assert.equal(layout.long.span, 1);
});

test("overlap rules: max 3 layers, longer duration always on the right, and zero visual intersection", () => {
  const mkDate = (min) => new Date(2026, 11, 3, Math.floor(min / 60), min % 60, 0, 0);

  // 1) Locked event, saved event, and preview all follow duration order (longer -> right)
  const items = [
    { id: "lockedLong", startMin: 540, endMin: 720, start: mkDate(540), end: mkDate(720) },   // 3h
    { id: "previewMid", startMin: 570, endMin: 660, start: mkDate(570), end: mkDate(660) },   // 1.5h
    { id: "savedShort", startMin: 585, endMin: 615, start: mkDate(585), end: mkDate(615) }    // 0.5h
  ];
  assert.equal(exceedsOverlapLimit(items), false);
  const layout = layoutOverlaps(items);
  assert.equal(layout.savedShort.column < layout.previewMid.column, true);
  assert.equal(layout.previewMid.column < layout.lockedLong.column, true);

  // Verify zero horizontal overlap between any two concurrent visible items
  for (let i = 0; i < items.length; i += 1) {
    for (let j = i + 1; j < items.length; j += 1) {
      const a = items[i];
      const b = items[j];
      const timeOverlaps = a.endMin > b.startMin && a.startMin < b.endMin;
      if (!timeOverlaps) continue;
      const pa = layout[a.id];
      const pb = layout[b.id];
      const aStart = pa.stackIndex;
      const aEnd = pa.stackIndex + pa.span;
      const bStart = pb.stackIndex;
      const bEnd = pb.stackIndex + pb.span;
      assert.equal(aEnd <= bStart || bEnd <= aStart, true);
    }
  }

  // 2) Adding a 4th overlapping preview (3+1 staging rule):
  //    - Exceeds save limit (MAX_OVERLAP_STACKS = 3) so saving is blocked
  //    - Stays within staging workspace limit (MAX_STAGING_OVERLAP_STACKS = 4)
  //    - All 4 entries remain visible (no "+N" hiding), and the 4th column is marked isStagingColumn
  const withFourthShortPreview = [
    ...items,
    { id: "fourthShortPreview", startMin: 590, endMin: 605, start: mkDate(590), end: mkDate(605) }
  ];
  assert.equal(exceedsOverlapLimit(withFourthShortPreview, MAX_OVERLAP_STACKS), true);
  assert.equal(exceedsOverlapLimit(withFourthShortPreview, MAX_STAGING_OVERLAP_STACKS), false);
  const fourColLayout = layoutOverlaps(withFourthShortPreview);
  assert.equal(Object.values(fourColLayout).every((p) => p.hidden === false && p.hiddenCount === 0), true);
  assert.equal(fourColLayout.lockedLong.column, 3);
  assert.equal(fourColLayout.lockedLong.isStagingColumn, true);
  assert.equal(fourColLayout.fourthShortPreview.isStagingColumn, false);
});

test("layoutOverlaps invariants: deterministic order, NaN resilience, zero overlap, and longer always right", () => {
  const schedule = [
    { id: "e1", startMin: 480, endMin: 720 }, // 08:00-12:00 (4h)
    { id: "e2", startMin: 510, endMin: 570 }, // 08:30-09:30 (1h)
    { id: "e3", startMin: 540, endMin: 630 }, // 09:00-10:30 (1.5h)
    { id: "e4", startMin: 630, endMin: 690 }, // 10:30-11:30 (1h, touches e3, overlaps e1)
    { id: "e5", startMin: 780, endMin: 840 }  // 13:00-14:00 (open space -> 100%)
  ];

  // Determinism: reversing input order yields identical layout
  const layoutForward = layoutOverlaps(schedule);
  const layoutReversed = layoutOverlaps([...schedule].reverse());
  assert.deepEqual(layoutForward, layoutReversed);

  // NaN / malformed entry resilience: invalid item never corrupts cluster layout
  const layoutWithMalformed = layoutOverlaps([
    ...schedule,
    { id: "broken", startMin: 500, endMin: undefined },
    { id: "zeroLen", startMin: 600, endMin: 600 }
  ]);
  assert.equal(layoutWithMalformed.broken, undefined);
  assert.equal(layoutWithMalformed.zeroLen, undefined);
  assert.deepEqual(layoutWithMalformed, layoutForward);

  // Open space expands to 100%
  assert.equal(layoutForward.e5.columns, 1);
  assert.equal(layoutForward.e5.span, 1);

  // Verify invariants for every overlapping pair
  for (let i = 0; i < schedule.length; i += 1) {
    for (let j = i + 1; j < schedule.length; j += 1) {
      const a = schedule[i];
      const b = schedule[j];
      if (!(a.endMin > b.startMin && a.startMin < b.endMin)) continue;
      const pa = layoutForward[a.id];
      const pb = layoutForward[b.id];
      const durA = a.endMin - a.startMin;
      const durB = b.endMin - b.startMin;
      if (durA < durB) assert.equal(pa.column < pb.column, true, `${a.id} shorter than ${b.id}`);
      if (durB < durA) assert.equal(pb.column < pa.column, true, `${b.id} shorter than ${a.id}`);
      assert.equal(pa.stackIndex + pa.span <= pb.stackIndex || pb.stackIndex + pb.span <= pa.stackIndex, true);
    }
  }
});
