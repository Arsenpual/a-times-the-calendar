import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const reactUrl = import.meta.resolve("react");
const { default: React } = await import(reactUrl);
const { default: Renderer } = await import("react-test-renderer");
const { act } = Renderer;
const asDataUrl = (value) => "data:text/javascript;base64," + Buffer.from(value).toString("base64");
const conflictUrl = new URL("../../src/features/reminder/lib/reminder-time-conflict.js", import.meta.url).href;
const source = readFileSync(new URL("../../src/features/reminder/hooks/use-reminder-actions.js", import.meta.url), "utf8")
  .replace('from "react"', `from "${reactUrl}"`)
  .replace('import { MAX_ROUTINE_STEPS } from "../lib/reminder-config.js";', 'const MAX_ROUTINE_STEPS = 15;')
  .replace('import { REMINDER_TYPE, computeNextDueAt } from "../lib/reminder-due-logic.js";', 'const REMINDER_TYPE = { INTERVAL: "interval", WEEKLY: "weekly", COUNTDOWN: "countdown", ONCE_AT: "once-at", ROUTINE: "routine", STOPWATCH: "stopwatch" }; const computeNextDueAt = (_, now) => now + 60000;')
  .replace('from "../lib/reminder-time-conflict.js"', `from "${conflictUrl}"`)
  .replace('import { logReminderEvent } from "../lib/reminder-telemetry.js";', 'const logReminderEvent = (...event) => globalThis.events.push(event);');
const { useReminderActions } = await import(asDataUrl(source));
globalThis.events = [];
const originalNow = Date.now;
Date.now = () => 1_000_000;
let reminders = [
  { id: "routine", type: "routine", enabled: true, steps: ["first", "last"], currentIndex: 0, completionCount: 2 },
  { id: "watch", type: "stopwatch", enabled: false, accumulatedMs: 50 },
  { id: "count", type: "countdown", enabled: false, durationMs: 30000, completedAt: 1 },
  { id: "past", type: "once-at", enabled: false, atMs: 999999 },
  { id: "interval", type: "interval", enabled: false, completedAt: 1 },
  { id: "weekly", type: "weekly", enabled: true, days: [1, 3], time: "09:00", nextDueAt: 1_000_000 }
];
let actions, warnings = [];
function Fixture() {
  const [, rerender] = React.useState(0);
  const updateReminders = (update) => { reminders = typeof update === "function" ? update(reminders) : update; rerender((value) => value + 1); };
  actions = useReminderActions({ updateReminders, onWarning: (message) => warnings.push(message) });
  return null;
}
let view;
await act(async () => { view = Renderer.create(React.createElement(Fixture)); });
await act(async () => actions.advanceRoutine("routine"));
assert.equal(reminders.find((item) => item.id === "routine").currentIndex, 1);
await act(async () => actions.advanceRoutine("routine"));
const routine = reminders.find((item) => item.id === "routine");
assert.equal(routine.enabled, false);
assert.equal(routine.completionCount, 3);
await act(async () => actions.toggleStopwatch("watch"));
assert.equal(reminders.find((item) => item.id === "watch").startedAt, 1_000_000);
Date.now = () => 1_000_250;
await act(async () => actions.toggleStopwatch("watch"));
assert.deepEqual(reminders.find((item) => item.id === "watch"), { id: "watch", type: "stopwatch", enabled: false, accumulatedMs: 300, startedAt: null });
await act(async () => actions.resetStopwatch("watch"));
assert.equal(reminders.find((item) => item.id === "watch").accumulatedMs, 0);
await act(async () => actions.toggleReminder("count"));
const countdown = reminders.find((item) => item.id === "count");
assert.equal(countdown.enabled, true);
assert.equal(countdown.completedAt, null);
assert.equal(countdown.nextDueAt, 1_000_250 + 60000);
await act(async () => actions.toggleReminder("past"));
assert.equal(reminders.find((item) => item.id === "past").enabled, false);
assert.equal(warnings.length, 1);
await act(async () => actions.toggleReminder("interval"));
assert.equal(reminders.find((item) => item.id === "interval").nextDueAt, null);
await act(async () => actions.toggleWeeklyDay("weekly", 5));
assert.deepEqual(reminders.find((item) => item.id === "weekly").days, [1, 3, 5]);
await act(async () => actions.toggleWeeklyDay("weekly", 1));
await act(async () => actions.toggleWeeklyDay("weekly", 3));
assert.deepEqual(reminders.find((item) => item.id === "weekly").days, [5]);
await act(async () => actions.toggleWeeklyDay("weekly", 5));
assert.deepEqual(reminders.find((item) => item.id === "weekly").days, [5]);

// Hybrid Once-At + Routine actions
await act(async () => actions.attachRoutineToOnce("past", "routine"));
let hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.routineId, "routine");
assert.deepEqual(hybrid.steps, ["first", "last"]);
assert.equal(hybrid.routineStarted, false);
assert.equal(hybrid.currentIndex, 0);

await act(async () => actions.startHybridRoutine("past"));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.routineStarted, true);
assert.equal(hybrid.currentIndex, 0);

await act(async () => actions.insertHybridStep("past", 1, "middle"));
hybrid = reminders.find((item) => item.id === "past");
assert.deepEqual(hybrid.steps, ["first", "middle", "last"]);

await act(async () => actions.reorderHybridSteps("past", 2, 0));
hybrid = reminders.find((item) => item.id === "past");
assert.deepEqual(hybrid.steps, ["last", "first", "middle"]);
assert.equal(hybrid.currentIndex, 1);

await act(async () => actions.toggleTelegramMute("past"));
assert.equal(reminders.find((item) => item.id === "past").telegramMuted, true);

await act(async () => actions.snoozeHybridOnce("past", 15));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.routineStarted, false);
assert.equal(hybrid.snoozedUntil, 1_000_250 + 15 * 60 * 1000);
assert.equal(hybrid.snoozeDurationMs, 15 * 60 * 1000);

await act(async () => actions.snoozeHybridOnce("past", 5));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.snoozedUntil, 1_000_250 + 20 * 60 * 1000);
assert.equal(hybrid.snoozeDurationMs, 20 * 60 * 1000);

await act(async () => actions.cancelHybridSnooze("past"));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.snoozedUntil, null);
assert.equal(hybrid.snoozeDurationMs, null);

await act(async () => actions.snoozeHybridOnce("past", 10));
await act(async () => actions.startHybridRoutine("past"));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.snoozedUntil, null);
assert.equal(hybrid.routineStarted, true);
await act(async () => actions.advanceHybridStep("past"));
await act(async () => actions.advanceHybridStep("past"));
await act(async () => actions.advanceHybridStep("past"));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.enabled, false);
assert.ok(Number.isFinite(hybrid.completedAt));

await act(async () => actions.resetHybridRoutine("past"));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.completedAt, null);
// Because past.atMs (999999) <= now (1_000_250), reset restarts from step 1 (in-progress)
assert.equal(hybrid.routineStarted, true);
assert.equal(hybrid.currentIndex, 0);

// When scheduled time is still in the future, reset returns to waiting mode
reminders = reminders.map((item) => (item.id === "past" ? { ...item, atMs: 2_000_000 } : item));
await act(async () => actions.resetHybridRoutine("past"));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.routineStarted, false);
assert.equal(hybrid.currentIndex, 0);

// Enforce MAX_ROUTINE_STEPS (15) limit with warning on 16th step
const warningsBeforeLimit = warnings.length;
for (let stepNum = hybrid.steps.length + 1; stepNum <= 15; stepNum += 1) {
  await act(async () => actions.insertHybridStep("past", stepNum, `step-${stepNum}`));
}
assert.equal(reminders.find((item) => item.id === "past").steps.length, 15);
assert.equal(warnings.length, warningsBeforeLimit);
await act(async () => actions.insertHybridStep("past", 15, "step-16"));
assert.equal(reminders.find((item) => item.id === "past").steps.length, 15);
assert.equal(warnings.length, warningsBeforeLimit + 1);

await act(async () => actions.removeHybridStep("past", 0));
assert.equal(reminders.find((item) => item.id === "past").steps.length, 14);
assert.deepEqual(
  reminders.find((item) => item.id === "routine").steps,
  reminders.find((item) => item.id === "past").steps
);

const stepsBeforeDetach = [...reminders.find((item) => item.id === "past").steps];
await act(async () => actions.detachRoutineFromOnce("past"));
hybrid = reminders.find((item) => item.id === "past");
assert.equal(hybrid.routineId, null);
assert.deepEqual(hybrid.steps, []);
assert.deepEqual(reminders.find((item) => item.id === "routine").steps, stepsBeforeDetach);

await act(async () => view.unmount());
Date.now = originalNow;
console.log("PASS: reminder actions retain routine stats, stopwatch accumulation, countdown restart and one-shot safeguards");
