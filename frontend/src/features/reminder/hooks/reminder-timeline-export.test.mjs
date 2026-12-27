import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import assert from "node:assert/strict";
import { reminderSlotsOnDate, localDateKey } from "../lib/reminder-date-view.js";
import { REMINDER_TYPE } from "../lib/reminder-due-logic.js";
import { getDisplayColor } from "../../../domains/schedule/activity-colors.js";
import { layoutOverlaps } from "../../../domains/schedule/timeline-layout.js";

// Load the real date parser without the unrelated JSX localization module.
const dateContext = vm.createContext({});
vm.runInContext(readFileSync(new URL("../../../shared/lib/date-utils.js", import.meta.url), "utf8")
  .replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "")
  + "\nthis.parseActivityDate = activityDate;", dateContext);
const activityDate = dateContext.parseActivityDate;

// Exercise the actual hook bodies with controlled state/effects, without a browser
// or Telegram/network calls. Browser layout is still a separate manual check.
function harness(file, name, dependencies = {}) {
  const state = [], effects = [];
  let cursor = 0;
  const context = vm.createContext({
    ...dependencies,
    useState(initial) {
      const index = cursor++;
      if (!(index in state)) state[index] = typeof initial === "function" ? initial() : initial;
      return [state[index], (value) => { state[index] = value; }];
    },
    useRef(value) {
      const index = cursor++;
      if (!(index in state)) state[index] = { current: value };
      return state[index];
    },
    useMemo: (fn) => fn(),
    useEffect: (fn) => effects.push(fn)
  });
  const source = readFileSync(new URL(file, import.meta.url), "utf8")
    .replace(/^import .*;\r?\n/gm, "").replace(/^export /gm, "");
  vm.runInContext(source + "\nthis.runHook = " + name + ";", context);
  return { effects, render(props) { cursor = 0; return context.runHook(props); } };
}

test("timeline filters, all-day exclusion, spans, zoom and viewport cleanup", () => {
  const day = new Date(2026, 8, 12, 10);
  const weekly = { id: "weekly", title: "Work", type: "weekly", days: [day.getDay()], time: "10:00", enabled: true, groupId: "work" };
  let frame, cancelled = false, timeoutCleared = false, scrolled;
  const h = harness("./use-reminder-timeline.js", "useReminderTimeline", {
    reminderSlotsOnDate, localDateKey, REMINDER_TYPE, activityDate, getDisplayColor, layoutOverlaps,
    requestAnimationFrame: (fn) => { frame = fn; return 1; },
    cancelAnimationFrame: () => { cancelled = true; },
    setTimeout: () => 2, clearTimeout: () => { timeoutCleared = true; }
  });
  const props = {
    reminders: [weekly, { ...weekly, id: "paused", enabled: false }, { ...weekly, id: "done", completedAt: 1 },
      { ...weekly, id: "other-group", groupId: "home" },
      { id: "timer", type: "countdown", title: "Timer", enabled: true, startedAt: day.getTime() - 60000, durationMs: 3600000, groupId: "work" }],
    activities: [
      { id: "all-day", start: { date: "2026-09-12" }, end: { date: "2026-09-13" } },
      { id: "timed", summary: "Activity", start: { dateTime: new Date(day.getTime() - 60000).toISOString() }, end: { dateTime: new Date(day.getTime() + 3600000).toISOString() } }
    ],
    categories: [], activityCategoryMap: {}, selectedDate: day, selectedDateKey: localDateKey(day),
    activeTypeFilter: "weekly", activeGroupFilter: "work", nowTick: day.getTime(),
    defaultLineColor: "#123456", formatDurationClock: String
  };
  let result = h.render(props);
  assert.equal(result.tapeRows.length, 96);
  assert.deepEqual(Array.from(result.tapeRows.flatMap(row => row.flags), item => item.id), ["weekly"]);
  assert.equal(result.calendarTimelineBlocks.length, 1);
  assert.equal(result.calendarTimelineBlocks[0].id, "timed");
  assert.equal(result.activityNowStatus.title, "Activity");
  assert.equal(result.runningReminderSpans.length, 0);
  result = h.render({ ...props, activeTypeFilter: null });
  assert.equal(result.runningReminderSpans.length, 1);
  result.tapeScrollRef.current = { clientHeight: 400, scrollTop: 0, scrollTo: (value) => { scrolled = value; } };
  result.focusReminderOnTimeline(weekly);
  assert.equal(scrolled.behavior, "smooth");
  assert.ok(scrolled.top >= 0);
  result.zoomOut(); result = h.render(props); assert.equal(result.minutesPerRow, 60);
  result.zoomOut(); result = h.render(props); assert.equal(result.minutesPerRow, 60);
  for (let i = 0; i < 5; i++) { result.zoomIn(); result = h.render(props); }
  assert.equal(result.minutesPerRow, 1);
  const cleanups = h.effects.map(effect => effect());
  assert.equal(typeof frame, "function");
  cleanups.forEach(cleanup => cleanup?.());
  assert.equal(cancelled, true);
  assert.equal(timeoutCleared, true);
});

test("export uses fresh reminders and filters; resets busy state on success/failure", async () => {
  let received, fail = false, alertMessage;
  const latest = [{ id: "latest" }];
  const h = harness("./use-reminder-export.js", "useReminderExport", {
    downloadReminderTimelineImage: async (payload) => { received = payload; if (fail) throw new Error("offline"); },
    window: { alert: (message) => { alertMessage = message; } }
  });
  const props = { getExportReminders: async () => latest, selectedDate: new Date(2026, 8, 12), activities: [],
    categories: [], activityCategoryMap: {}, groups: [], activeTypeFilter: "weekly", activeGroupFilter: "work" };
  const pending = h.render(props).exportTimelineImage();
  assert.equal(h.render(props).isExporting, true);
  await pending;
  assert.equal(received.reminders, latest);
  assert.equal(received.date, props.selectedDate);
  assert.equal(received.activeTypeFilter, "weekly");
  assert.equal(received.activeGroupFilter, "work");
  assert.equal(h.render(props).isExporting, false);
  fail = true;
  await h.render(props).exportTimelineImage();
  assert.match(alertMessage, /offline/);
  assert.equal(h.render(props).isExporting, false);
});

test("now-indicator aligns to exact real time across 60m, 15m, 5m, and 1m scales including visibility and programmatic scroll", () => {
  const RealDate = Date;
  let fakeNow = new RealDate(2026, 8, 12, 1, 30, 0, 0).getTime(); // 01:30:00 (early morning edge case on tall 800px viewport)
  class FakeDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fakeNow]));
    }
    static now() {
      return fakeNow;
    }
  }
  let rafCallback = null;
  let idleCallback = null;
  const h = harness("./use-reminder-timeline.js", "useReminderTimeline", {
    Date: FakeDate,
    reminderSlotsOnDate, localDateKey, REMINDER_TYPE, activityDate, getDisplayColor, layoutOverlaps,
    requestAnimationFrame: (fn) => { rafCallback = fn; return 1; },
    cancelAnimationFrame: () => {},
    setTimeout: (fn) => { idleCallback = fn; return 2; },
    clearTimeout: () => {}
  });

    const day = new Date(fakeNow);
    const baseProps = {
      reminders: [],
      activities: [],
      categories: [],
      activityCategoryMap: {},
      selectedDate: day,
      selectedDateKey: localDateKey(day),
      activeTypeFilter: null,
      activeGroupFilter: null,
      nowTick: fakeNow,
      defaultLineColor: "#123456",
      formatDurationClock: String,
      nowIndicatorResetSeconds: 3,
      isVisible: false
    };

    // Simulate integer-quantized DOM scrollTop on a tall 800px viewport
    let rawScrollTop = 0;
    const container = {
      clientHeight: 0,
      offsetHeight: 0,
      get scrollTop() { return rawScrollTop; },
      set scrollTop(value) { rawScrollTop = Math.round(value); }
    };

    // 1) Mounted hidden (Activity Mode active): must not lock scrollTop at 0
    let result = h.render(baseProps);
    result.tapeScrollRef.current = container;
    h.effects.splice(0).forEach((effect) => effect());
    assert.equal(container.scrollTop, 0);

    // 2) Switch to Reminder Mode (visible, 800px viewport): measure updates spacer and snaps
    container.clientHeight = 800;
    container.offsetHeight = 800;
    result = h.render({ ...baseProps, isVisible: true });
    h.effects.splice(0).forEach((effect) => effect());
    result = h.render({ ...baseProps, isVisible: true }); // apply measured viewportHeight -> spacerHeight
    h.effects.splice(0).forEach((effect) => effect());
    assert.ok(result.SPACER_HEIGHT_PX >= 416, `expected dynamic spacer >= 416, got ${result.SPACER_HEIGHT_PX}`);

    const assertAlignedAtCurrentScale = (label) => {
      const minutes = (new Date(fakeNow).getHours() * 60) + new Date(fakeNow).getMinutes() + (new Date(fakeNow).getSeconds() / 60);
      const singleDayHeight = (1440 / result.minutesPerRow) * 32;
      const expectedScrollTop = Math.round(result.SPACER_HEIGHT_PX + (minutes / 1440) * singleDayHeight - 400);
      assert.ok(
        Math.abs(container.scrollTop - expectedScrollTop) <= 1,
        `${label} (${result.minutesPerRow}m): scrollTop=${container.scrollTop}, expected=${expectedScrollTop}`
      );
    };

    // Default 15m scale
    assert.equal(result.minutesPerRow, 15);
    assertAlignedAtCurrentScale("initial-visible-15m");

    // 3) Programmatic scroll event must NOT pause auto-follow
    result.handleTapeScroll();
    fakeNow += 5 * 60 * 1000; // +5 minutes -> 01:35:00
    rafCallback();
    assertAlignedAtCurrentScale("after-programmatic-scroll-15m");

    // 4) Zoom out to 60m (early morning 01:35 must still center cleanly without clamping!)
    result.zoomOut();
    result = h.render({ ...baseProps, isVisible: true, nowTick: fakeNow });
    h.effects.splice(0).forEach((effect) => effect());
    assert.equal(result.minutesPerRow, 60);
    assertAlignedAtCurrentScale("zoom-60m-early-morning");

    // Late night 23:40 at 60m must also center cleanly without clamping!
    fakeNow = new Date(2026, 8, 12, 23, 40, 0, 0).getTime();
    rafCallback();
    assertAlignedAtCurrentScale("zoom-60m-late-night");

    // 5) Zoom in through 15m -> 5m -> 1m: each scale must immediately point to exact real time
    for (const expectedScale of [15, 5, 1]) {
      result.zoomIn();
      result = h.render({ ...baseProps, isVisible: true, nowTick: fakeNow });
      h.effects.splice(0).forEach((effect) => effect());
      assert.equal(result.minutesPerRow, expectedScale);
      assertAlignedAtCurrentScale(`zoom-${expectedScale}m`);
    }

    // 6) Real user scroll pauses tracking, then returns to real time after idle timeout
    const realScrollBeforeUser = container.scrollTop;
    container.scrollTop = realScrollBeforeUser - 500;
    result.handleTapeScroll();
    rafCallback();
    assert.equal(container.scrollTop, realScrollBeforeUser - 500, "auto-scroll must stay paused during user scroll");

    idleCallback();
    for (let i = 0; i < 60; i++) rafCallback();
    assertAlignedAtCurrentScale("returned-after-user-scroll-1m");

    // 7) Zooming out from 1m -> 5m -> 15m -> 60m with a simulated browser layout-clamp scroll event
    // firing before effects commit must still snap immediately to exact real time.
    for (const expectedScale of [5, 15, 60]) {
      result.zoomOut();
      container.scrollTop = 0; // browser layout clamp before effect runs
      result.handleTapeScroll();
      result = h.render({ ...baseProps, isVisible: true, nowTick: fakeNow });
      h.effects.splice(0).forEach((effect) => effect());
      assert.equal(result.minutesPerRow, expectedScale);
      assertAlignedAtCurrentScale(`zoom-out-clamp-${expectedScale}m`);
    }
});

test("timeline snaps immediately to realtime after 2-hour sleep/background pause using DOM geometry and wake listeners", () => {
  const RealDate = Date;
  let fakeNow = new RealDate(2026, 8, 12, 12, 0, 0, 0).getTime(); // 12:00:00
  class FakeDate extends RealDate {
    constructor(...args) {
      super(...(args.length ? args : [fakeNow]));
    }
    static now() {
      return fakeNow;
    }
  }

  let backupIntervalFn = null;
  let clearedInterval = false;
  const docListeners = new Map();
  const winListeners = new Map();
  const fakeDocument = {
    visibilityState: "visible",
    addEventListener: (event, fn) => docListeners.set(event, fn),
    removeEventListener: (event) => docListeners.delete(event)
  };
  const fakeWindow = {
    addEventListener: (event, fn) => winListeners.set(event, fn),
    removeEventListener: (event) => winListeners.delete(event)
  };

  const h = harness("./use-reminder-timeline.js", "useReminderTimeline", {
    Date: FakeDate,
    document: fakeDocument,
    window: fakeWindow,
    reminderSlotsOnDate, localDateKey, REMINDER_TYPE, activityDate, getDisplayColor, layoutOverlaps,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setInterval: (fn) => { backupIntervalFn = fn; return 9; },
    clearInterval: () => { clearedInterval = true; },
    setTimeout: () => 2,
    clearTimeout: () => {}
  });

  const day = new Date(fakeNow);
  const props = {
    reminders: [], activities: [], categories: [], activityCategoryMap: {},
    selectedDate: day, selectedDateKey: localDateKey(day),
    activeTypeFilter: null, activeGroupFilter: null, nowTick: fakeNow,
    defaultLineColor: "#123456", formatDurationClock: String,
    nowIndicatorResetSeconds: 3, isVisible: true
  };

  // DOM container with real-like measured row offsets (e.g., 125% zoom -> 3078px 24h track)
  let rawScrollTop = 0;
  const indicatorEl = {
    hidden: false,
    getBoundingClientRect: () => ({ top: 449, height: 2, width: 240 })
  };
  const container = {
    clientHeight: 700,
    offsetHeight: 700,
    scrollHeight: 3878,
    get scrollTop() { return rawScrollTop; },
    set scrollTop(value) { rawScrollTop = Math.round(value); },
    getBoundingClientRect: () => ({ top: 100, bottom: 800, height: 700 }),
    querySelector: (selector) => {
      if (selector === ".time-row") return { offsetTop: 400 };
      if (selector === ".tape-spacer-bottom") return { offsetTop: 3478 };
      return null;
    },
    parentElement: {
      querySelector: (selector) => (selector === ".now-indicator" ? indicatorEl : null)
    }
  };

  const result = h.render(props);
  result.tapeScrollRef.current = container;
  const cleanups = h.effects.splice(0).map((effect) => effect());

  // At 12:00:00 -> dayStartY(400) + 0.5 * dayHeight(3078) - indicatorOffsetY(350) = 1589
  assert.equal(container.scrollTop, 1589);

  // Simulate 2 hours passing while rAF was paused, then tab wakes up via visibilitychange
  fakeNow = new RealDate(2026, 8, 12, 14, 0, 0, 0).getTime(); // 14:00:00 (+2h)
  docListeners.get("visibilitychange")();
  const expectedAt14 = Math.round(400 + (14 / 24) * 3078 - 350);
  assert.equal(container.scrollTop, expectedAt14);

  // Backup 1s interval keeps tracking realtime even if rAF stays throttled
  fakeNow = new RealDate(2026, 8, 12, 14, 30, 0, 0).getTime(); // 14:30:00
  backupIntervalFn();
  const expectedAt1430 = Math.round(400 + (14.5 / 24) * 3078 - 350);
  assert.equal(container.scrollTop, expectedAt1430);

  cleanups.forEach((cleanup) => cleanup?.());
  assert.equal(clearedInterval, true);
  assert.equal(docListeners.size, 0);
  assert.equal(winListeners.size, 0);
});

test("timeline viewport supports Ctrl/Meta + mouse wheel zoom with passive:false", () => {
  const day = new Date(2026, 8, 12, 10, 0, 0, 0);
  let zoomToastCallback = null;
  let zoomToastDelay = null;
  const h = harness("./use-reminder-timeline.js", "useReminderTimeline", {
    reminderSlotsOnDate, localDateKey, REMINDER_TYPE, activityDate, getDisplayColor, layoutOverlaps,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    setTimeout: (fn, delay) => { zoomToastCallback = fn; zoomToastDelay = delay; return 2; },
    clearTimeout: () => {}
  });
  const props = {
    reminders: [], activities: [], categories: [], activityCategoryMap: {},
    selectedDate: day, selectedDateKey: localDateKey(day),
    activeTypeFilter: null, activeGroupFilter: null, nowTick: day.getTime(),
    defaultLineColor: "#123456", formatDurationClock: String, isVisible: true
  };

  let wheelHandler = null;
  let wheelOptions = null;
  let removed = false;
  const viewportEl = {
    addEventListener(type, fn, options) {
      if (type === "wheel") {
        wheelHandler = fn;
        wheelOptions = options;
      }
    },
    removeEventListener(type, fn) {
      if (type === "wheel" && fn === wheelHandler) {
        wheelHandler = null;
        removed = true;
      }
    }
  };

  let result = h.render(props);
  result.timelineViewportRef.current = viewportEl;
  result.tapeScrollRef.current = { clientHeight: 600, offsetHeight: 600, scrollTop: 0 };
  const cleanups = h.effects.splice(0).map((effect) => effect());

  assert.equal(typeof wheelHandler, "function");
  assert.equal(wheelOptions?.passive, false);
  assert.equal(result.minutesPerRow, 15);
  assert.equal(result.zoomMultiplier, "×4");
  assert.equal(result.showZoomIndicator, false);

  const makeWheelEvent = (overrides = {}) => ({
    ctrlKey: false,
    metaKey: false,
    deltaY: -100,
    prevented: false,
    stopped: false,
    preventDefault() { this.prevented = true; },
    stopPropagation() { this.stopped = true; },
    ...overrides
  });

  // Plain wheel without Ctrl/Meta must not zoom or preventDefault
  const plain = makeWheelEvent({ deltaY: -100 });
  wheelHandler(plain);
  result = h.render(props);
  assert.equal(plain.prevented, false);
  assert.equal(result.minutesPerRow, 15);
  assert.equal(result.showZoomIndicator, false);

  // Ctrl + wheel up zooms in: 15 (×4) -> 5 (×12) -> 1 (×60) -> 1 (×60 clamped)
  for (const [expectedMin, expectedMult] of [[5, "×12"], [1, "×60"], [1, "×60"]]) {
    const evt = makeWheelEvent({ ctrlKey: true, deltaY: -120 });
    wheelHandler(evt);
    result = h.render(props);
    assert.equal(evt.prevented, true);
    assert.equal(evt.stopped, true);
    assert.equal(result.minutesPerRow, expectedMin);
    assert.equal(result.zoomMultiplier, expectedMult);
    assert.equal(result.showZoomIndicator, true);
    assert.equal(zoomToastDelay, 1400);
  }

  // Ctrl + wheel down zooms out: 1 (×60) -> 5 (×12) -> 15 (×4) -> 60 (×1) -> 60 (×1 clamped)
  for (const [expectedMin, expectedMult] of [[5, "×12"], [15, "×4"], [60, "×1"], [60, "×1"]]) {
    const evt = makeWheelEvent({ ctrlKey: true, deltaY: 120 });
    wheelHandler(evt);
    result = h.render(props);
    assert.equal(evt.prevented, true);
    assert.equal(evt.stopped, true);
    assert.equal(result.minutesPerRow, expectedMin);
    assert.equal(result.zoomMultiplier, expectedMult);
    assert.equal(result.showZoomIndicator, true);
  }

  // Meta + wheel up also zooms in: 60 (×1) -> 15 (×4)
  const metaEvt = makeWheelEvent({ metaKey: true, deltaY: -100 });
  wheelHandler(metaEvt);
  result = h.render(props);
  assert.equal(metaEvt.prevented, true);
  assert.equal(result.minutesPerRow, 15);
  assert.equal(result.zoomMultiplier, "×4");
  assert.equal(result.showZoomIndicator, true);

  // Overlay hides automatically after 1400ms
  zoomToastCallback();
  result = h.render(props);
  assert.equal(result.showZoomIndicator, false);

  cleanups.forEach((cleanup) => cleanup?.());
  assert.equal(removed, true);
});



