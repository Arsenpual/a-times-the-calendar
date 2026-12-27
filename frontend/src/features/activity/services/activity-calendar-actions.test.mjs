import assert from "node:assert/strict";
import { createActivityCalendarActions } from "./activity-calendar-actions.js";

const state = {
  activities: [],
  categoryMap: {},
  tagMap: {},
  locks: {},
  errors: [],
  calls: []
};
const setter = (key) => (updater) => {
  state[key] = typeof updater === "function" ? updater(state[key]) : updater;
};
const common = {
  calendarAccessToken: "token",
  activities: state.activities,
  setActivities: setter("activities"),
  activityCategoryMap: state.categoryMap,
  setActivityCategoryMap: setter("categoryMap"),
  activityTagMap: state.tagMap,
  setActivityTagMap: setter("tagMap"),
  lockedActivities: state.locks,
  setLockedActivities: setter("locks"),
  getActivity: async () => null,
  createActivity: async (_token, body) => ({ id: "created", ...body }),
  updateActivity: async (_token, id, body) => ({ id, summary: "updated", ...body }),
  deleteActivity: async (_token, id) => { state.calls.push(["delete", id]); },
  fetchRecurringInstances: async () => [{}, {}],
  assignActivityCategory: async (id, categoryId) => { state.calls.push(["category", id, categoryId]); },
  setActivityTags: async (id, tags) => { state.calls.push(["tags", id, tags]); },
  setActivityLocked: async (id, locked) => { state.calls.push(["lock", id, locked]); },
  deleteActivityNotification: async (id) => { state.calls.push(["delete-notification", id]); },
  syncActivityNotification: async (activity) => { state.calls.push(["notification", activity.id]); },
  clearTokenIfExpired: () => {},
  checkConflict: async () => false,
  isCalendarAuthExpiredError: () => false,
  setCalendarAccessToken: () => {},
  setError: (message) => state.errors.push(message),
  loadActivities: async () => { state.calls.push(["reload"]); },
  refreshTagSearchIfActive: () => { state.calls.push(["refresh-tags"]); }
};

const actions = createActivityCalendarActions(common);
await actions.handleSaveActivity({
  activityBody: { summary: "Focus", start: { dateTime: "2027-09-02T09:00:00Z" }, end: { dateTime: "2027-09-02T10:00:00Z" } },
  categoryId: "work",
  tags: ["deep"],
  existingId: null,
  knownUpdated: null
});
assert.equal(state.categoryMap.created, "work");
assert.deepEqual(state.tagMap.created, ["deep"]);
assert.deepEqual(state.calls.slice(0, 3), [
  ["notification", "created"],
  ["category", "created", "work"],
  ["tags", "created", ["deep"]]
]);
assert.deepEqual(state.calls.slice(-2), [["reload"], ["refresh-tags"]]);

const occurrenceState = {
  ...state,
  activities: [{ id: "occurrence", recurringEventId: "series" }],
  categoryMap: { occurrence: "work" },
  tagMap: { occurrence: ["deep"] },
  locks: {},
  calls: []
};
const occurrenceActions = createActivityCalendarActions({
  ...common,
  activities: occurrenceState.activities,
  setActivities: (updater) => { occurrenceState.activities = updater(occurrenceState.activities); },
  activityCategoryMap: occurrenceState.categoryMap,
  setActivityCategoryMap: (updater) => { occurrenceState.categoryMap = updater(occurrenceState.categoryMap); },
  activityTagMap: occurrenceState.tagMap,
  setActivityTagMap: (updater) => { occurrenceState.tagMap = updater(occurrenceState.tagMap); },
  deleteActivity: async () => {},
  deleteActivityNotification: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await occurrenceActions.handleDeleteActivity("occurrence");
assert.equal(occurrenceState.activities.length, 0);
assert.equal(occurrenceState.categoryMap.occurrence, "work", "occurrence delete must retain series metadata");
assert.deepEqual(occurrenceState.tagMap.occurrence, ["deep"]);

let planCreateAttempts = 0;
const planCalls = [];
const planActions = createActivityCalendarActions({
  ...common,
  activityCategoryMap: {},
  activityTagMap: {},
  createActivity: async (_token, body) => {
    planCreateAttempts += 1;
    if (planCreateAttempts === 2) throw new Error("Calendar temporarily unavailable");
    return { id: `plan-${planCreateAttempts}`, ...body };
  },
  setActivityCategoryMap: () => {},
  setActivityTagMap: () => {},
  syncActivityNotification: async () => {},
  assignActivityCategory: async () => {},
  setActivityTags: async () => {},
  loadActivities: async () => { planCalls.push("reload"); },
  refreshTagSearchIfActive: () => { planCalls.push("refresh"); }
});
const planResult = await planActions.handleSaveActivityPlan([
  { activityBody: { summary: "อ่านหนังสือ", start: { dateTime: "2027-09-02T09:00:00Z" }, end: { dateTime: "2027-09-02T10:00:00Z" } }, categoryId: null, tags: [] },
  { activityBody: { summary: "ออกกำลังกาย", start: { dateTime: "2027-09-02T10:00:00Z" }, end: { dateTime: "2027-09-02T11:00:00Z" } }, categoryId: null, tags: [] }
]);
assert.deepEqual(planResult.created, [{ id: "plan-1", title: "อ่านหนังสือ" }]);
assert.deepEqual(planResult.failed, [{ title: "ออกกำลังกาย", error: "Calendar temporarily unavailable" }]);
assert.deepEqual(planCalls, ["reload", "refresh"]);

let createdBeforePostSaveFailure = 0;
const postSaveActions = createActivityCalendarActions({
  ...common,
  createActivity: async (_token, body) => { createdBeforePostSaveFailure += 1; return { id: "saved-on-google", ...body }; },
  setActivityCategoryMap: () => { throw new Error("metadata state unavailable"); },
  loadActivities: async () => { throw new Error("reload unavailable"); },
  refreshTagSearchIfActive: () => {}
});
const postSaveResult = await postSaveActions.handleSaveActivityPlan([
  { activityBody: { summary: "นัดที่บันทึกแล้ว", start: { dateTime: "2027-09-03T09:00:00Z" }, end: { dateTime: "2027-09-03T10:00:00Z" } }, categoryId: null, tags: [] }
]);
assert.equal(createdBeforePostSaveFailure, 1);
assert.deepEqual(postSaveResult.created, [{ id: "saved-on-google", title: "นัดที่บันทึกแล้ว" }], "a later metadata or refresh failure must not mark a created event as failed");
assert.deepEqual(postSaveResult.failed, []);
assert.equal(postSaveResult.warnings.length, 2);

let attemptedAfterExpiredAuth = 0;
const expiredAuthActions = createActivityCalendarActions({
  ...common,
  createActivity: async () => { attemptedAfterExpiredAuth += 1; throw new Error("token expired"); },
  isCalendarAuthExpiredError: () => true
});
const expiredAuthResult = await expiredAuthActions.handleSaveActivityPlan([
  { activityBody: { summary: "รายการแรก", start: { dateTime: "2027-09-04T09:00:00Z" }, end: { dateTime: "2027-09-04T10:00:00Z" } }, categoryId: null, tags: [] },
  { activityBody: { summary: "รายการที่สอง", start: { dateTime: "2027-09-04T10:00:00Z" }, end: { dateTime: "2027-09-04T11:00:00Z" } }, categoryId: null, tags: [] }
]);
assert.equal(attemptedAfterExpiredAuth, 1, "later plan items must not be sent after Calendar auth expires");
assert.equal(expiredAuthResult.failed.length, 2, "unsent plan items must remain visible in the result");

const calendarEvent = (id, start, end) => ({
  id,
  summary: id,
  start: { dateTime: `2027-09-02T${start}:00Z` },
  end: { dateTime: `2027-09-02T${end}:00Z` }
});
const overcrowdedElsewhere = [1, 2, 3, 4].map(id => calendarEvent(`morning-${id}`, "08:00", "09:00"));
let createdInEmptySlot = 0;
const overlapActions = createActivityCalendarActions({
  ...common,
  activities: overcrowdedElsewhere,
  createActivity: async (_token, body) => { createdInEmptySlot += 1; return { id: `new-${createdInEmptySlot}`, ...body }; },
  syncActivityNotification: async () => {},
  assignActivityCategory: async () => {},
  setActivityTags: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
const emptySlotBody = calendarEvent("draft", "14:00", "15:00");
await overlapActions.handleSaveActivity({ activityBody: emptySlotBody, categoryId: null, tags: [], existingId: null });
assert.equal(createdInEmptySlot, 1, "saving in an empty slot must ignore overcrowding elsewhere");
await assert.rejects(
  overlapActions.handleSaveActivity({ activityBody: calendarEvent("draft", "08:30", "09:30"), categoryId: null, tags: [], existingId: null }),
  /ซ้อนกันเกิน 2/
);
assert.equal(createdInEmptySlot, 1, "a new conflict must be rejected before writing to Calendar");
const planInEmptySlot = await overlapActions.handleSaveActivityPlan([
  { activityBody: calendarEvent("plan-one", "14:00", "15:00"), categoryId: null, tags: [] },
  { activityBody: calendarEvent("plan-two", "14:30", "15:30"), categoryId: null, tags: [] }
]);
assert.equal(planInEmptySlot.created.length, 2, "a plan in an empty slot must ignore overcrowding elsewhere");
const crowdedWithMovable = [...overcrowdedElsewhere, calendarEvent("movable", "12:00", "13:00")];
let moved = 0;
const moveActions = createActivityCalendarActions({
  ...common,
  activities: crowdedWithMovable,
  updateActivity: async (_token, id, body) => { moved += 1; return { id, ...body }; },
  syncActivityNotification: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
assert.equal(await moveActions.handleSaveTimes([{ id: "movable", start: new Date("2027-09-02T14:00:00Z"), end: new Date("2027-09-02T15:00:00Z") }]), true);
assert.equal(moved, 1, "moving into an empty slot must ignore overcrowding elsewhere");

console.log("PASS: Activity calendar save ordering, overlap boundaries, and recurring occurrence metadata retention");

// A deliberate Save may persist a draft made before locking; ordinary writes keep the lock guard.
const lockedWrites = [];
const lockedDraftActions = createActivityCalendarActions({ ...common,
  activities: [{ id: "locked-draft", start: { dateTime: "2026-09-07T09:00:00Z" }, end: { dateTime: "2026-09-07T10:00:00Z" } }],
  lockedActivities: { "locked-draft": true },
  updateActivity: async (_token, id, body) => { lockedWrites.push({ id, ...body }); return { id, ...body }; }
});
const lockedDraft = [{ id: "locked-draft", start: new Date("2026-09-07T11:00:00Z"), end: new Date("2026-09-07T12:00:00Z") }];
assert.equal(await lockedDraftActions.handleSaveTimes(lockedDraft), false);
assert.equal(lockedWrites.length, 0);
assert.equal(await lockedDraftActions.handleSaveTimes(lockedDraft, { allowLockedDrafts: true }), true);
assert.equal(lockedWrites.length, 1);
assert.equal(lockedWrites[0].start.dateTime, lockedDraft[0].start.toISOString());

// Deleting a 28-occurrence series batches notification cleanup into a single request
// and skips metadata deletes when no category, tag, or lock exists.
const seriesCalls = [];
const twentyEightOccurrences = Array.from({ length: 28 }, (_, index) => ({
  id: `series1_202611${String(index + 1).padStart(2, "0")}T090000Z`,
  recurringEventId: "series1",
  start: { dateTime: "2026-11-01T09:00:00Z" },
  end: { dateTime: "2026-11-01T10:00:00Z" }
}));
const seriesActions = createActivityCalendarActions({
  ...common,
  activities: twentyEightOccurrences,
  activityCategoryMap: {},
  activityTagMap: {},
  lockedActivities: {},
  deleteActivity: async (_token, id) => { seriesCalls.push(["delete", id]); },
  deleteActivityNotification: async (id) => { seriesCalls.push(["delete-notification", id]); },
  deleteActivityNotificationsBatch: async (ids) => { seriesCalls.push(["batch-delete-notifications", ids.length]); },
  assignActivityCategory: async (id, cat) => { seriesCalls.push(["category", id, cat]); },
  setActivityTags: async (id, tags) => { seriesCalls.push(["tags", id, tags]); },
  setActivityLocked: async (id, locked) => { seriesCalls.push(["lock", id, locked]); },
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await seriesActions.handleDeleteSeries("series1");
assert.deepEqual(seriesCalls, [
  ["delete", "series1"],
  ["batch-delete-notifications", 29]
]);

// Single delete skips unused category/tag/lock cleanups and all-day notification delete.
const singleDeleteCalls = [];
const singleDeleteActions = createActivityCalendarActions({
  ...common,
  activities: [{ id: "all-day-1", start: { date: "2026-11-01" }, end: { date: "2026-11-02" } }],
  activityCategoryMap: {},
  activityTagMap: {},
  lockedActivities: {},
  deleteActivity: async (_token, id) => { singleDeleteCalls.push(["delete", id]); },
  deleteActivityNotification: async (id) => { singleDeleteCalls.push(["delete-notification", id]); },
  assignActivityCategory: async (id, cat) => { singleDeleteCalls.push(["category", id, cat]); },
  setActivityTags: async (id, tags) => { singleDeleteCalls.push(["tags", id, tags]); },
  setActivityLocked: async (id, locked) => { singleDeleteCalls.push(["lock", id, locked]); },
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await singleDeleteActions.handleDeleteActivity("all-day-1");
assert.deepEqual(singleDeleteCalls, [["delete", "all-day-1"]]);

// Same-start-time rule, max 2 staggered overlaps, duplicate shifting, and move validation.
const staggeredActivities = [
  calendarEvent("slot-1", "10:00", "11:30")
];
const ruleCreated = [];
const ruleActions = createActivityCalendarActions({
  ...common,
  activities: staggeredActivities,
  createActivity: async (_token, body) => { ruleCreated.push(body); return { id: `rule-${ruleCreated.length}`, ...body }; },
  updateActivity: async (_token, id, body) => ({ id, ...body }),
  syncActivityNotification: async () => {},
  assignActivityCategory: async () => {},
  setActivityTags: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await ruleActions.handleSaveActivity({
  activityBody: calendarEvent("slot-2", "10:15", "11:30"),
  categoryId: null,
  tags: [],
  existingId: null
});
assert.equal(ruleCreated.length, 1, "2 overlapping activities with distinct start times must be allowed");
await assert.rejects(
  ruleActions.handleSaveActivity({
    activityBody: calendarEvent("same-start", "10:00", "11:00"),
    categoryId: null,
    tags: [],
    existingId: null
  }),
  /เวลาเริ่มพร้อมกัน.*Reminder Mode/
);
const twoStaggeredActions = createActivityCalendarActions({
  ...common,
  activities: [
    calendarEvent("slot-1", "10:00", "11:30"),
    calendarEvent("slot-2", "10:15", "11:30")
  ],
  createActivity: async (_token, body) => ({ id: "unexpected", ...body }),
  syncActivityNotification: async () => {},
  assignActivityCategory: async () => {},
  setActivityTags: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await assert.rejects(
  twoStaggeredActions.handleSaveActivity({
    activityBody: calendarEvent("slot-3", "10:30", "11:30"),
    categoryId: null,
    tags: [],
    existingId: null
  }),
  /ซ้อนกันเกิน 2/
);
await ruleActions.handleDuplicateActivity(staggeredActivities[0]);
assert.equal(ruleCreated.length, 2, "duplicate without explicit timeOverride must pick a non-conflicting slot");
assert.notEqual(ruleCreated[1].start.dateTime, staggeredActivities[0].start.dateTime);
const moveConflictActions = createActivityCalendarActions({
  ...common,
  activities: [
    { id: "day1", summary: "Day 1", start: { dateTime: "2027-09-02T09:00:00" }, end: { dateTime: "2027-09-02T10:00:00" } },
    { id: "day2", summary: "Day 2", start: { dateTime: "2027-09-03T09:00:00" }, end: { dateTime: "2027-09-03T10:00:00" } }
  ],
  syncActivityNotification: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await assert.rejects(
  moveConflictActions.handleMoveActivityToDay("day1", "2027-09-03"),
  /เวลาเริ่มพร้อมกัน.*Reminder Mode/
);

// Step 3 Gate: handleSaveActivity rejects a recurring series whose future occurrence collides
await assert.rejects(
  moveConflictActions.handleSaveActivity({
    activityBody: {
      summary: "Daily Standup",
      start: { dateTime: "2027-09-01T09:00:00" },
      end: { dateTime: "2027-09-01T10:00:00" },
      recurrence: ["RRULE:FREQ=DAILY;COUNT=4"]
    },
    categoryId: null,
    tags: [],
    existingId: null
  }),
  /เวลาเริ่มพร้อมกัน.*Reminder Mode/,
  "Recurring series whose 2nd/3rd occurrence collides on 2027-09-02 / 2027-09-03 must be blocked"
);

// Option 1: handleSaveActivity with resetSeriesExceptions stages #3 off-calendar,
// deletes old series (#2) first, then saves fresh series (#3) and migrates metadata.
const resetLog = [];
const resetState = {
  activities: [
    { id: "old-series_20271001T090000Z", recurringEventId: "old-series", start: { dateTime: "2027-10-01T09:00:00Z" }, end: { dateTime: "2027-10-01T10:00:00Z" } }
  ],
  categoryMap: { "old-series": "work" },
  tagMap: { "old-series": ["weekly"] }
};
const resetActions = createActivityCalendarActions({
  ...common,
  activities: resetState.activities,
  setActivities: (updater) => { resetState.activities = typeof updater === "function" ? updater(resetState.activities) : updater; },
  activityCategoryMap: resetState.categoryMap,
  setActivityCategoryMap: (updater) => { resetState.categoryMap = updater(resetState.categoryMap); },
  activityTagMap: resetState.tagMap,
  setActivityTagMap: (updater) => { resetState.tagMap = updater(resetState.tagMap); },
  createActivity: async (_token, body) => { resetLog.push(["create", body.summary]); return { id: "fresh-series", ...body }; },
  updateActivity: async () => { throw new Error("should not PATCH when resetSeriesExceptions is true"); },
  deleteActivity: async (_token, id) => { resetLog.push(["delete", id]); },
  assignActivityCategory: async (id, cat) => { resetLog.push(["category", id, cat]); },
  setActivityTags: async (id, tags) => { resetLog.push(["tags", id, tags]); },
  syncActivityNotification: async (activity) => { resetLog.push(["sync-notif", activity.id]); },
  deleteActivityNotification: async (id) => { resetLog.push(["del-notif", id]); },
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await resetActions.handleSaveActivity({
  activityBody: {
    summary: "ชุดใหม่สะอาด",
    start: { dateTime: "2027-10-01T09:00:00Z" },
    end: { dateTime: "2027-10-01T10:00:00Z" },
    recurrence: ["RRULE:FREQ=WEEKLY;COUNT=5"]
  },
  categoryId: "work",
  tags: ["weekly"],
  existingId: "old-series",
  resetSeriesExceptions: true
});
assert.equal(resetLog[0][0], "delete", "Old series (#2) must be deleted before creating fresh series (#3)");
assert.equal(resetLog[0][1], "old-series");
assert.ok(resetLog.findIndex(([op]) => op === "create") > 0, "Fresh series (#3) must be created only after deleting #2");
assert.equal(resetState.categoryMap["fresh-series"], "work");
assert.equal(resetState.categoryMap["old-series"], undefined);
assert.deepEqual(resetState.tagMap["fresh-series"], ["weekly"]);
assert.equal(resetState.tagMap["old-series"], undefined);

// 2-layer overlap replacement:
//   #1 partner-b (unrelated overlapping activity)
//   #2 old-overlap (series being edited & deleted)
//   #3 new-overlap (staged draft -> saved only after #2 is deleted)
const twoStackLog = [];
const twoStackState = {
  activities: [
    { id: "old-overlap_20271001T090000Z", recurringEventId: "old-overlap", summary: "Series A", start: { dateTime: "2027-10-01T09:00:00Z" }, end: { dateTime: "2027-10-01T11:00:00Z" } },
    { id: "partner-b", summary: "Partner B", start: { dateTime: "2027-10-01T09:30:00Z" }, end: { dateTime: "2027-10-01T10:30:00Z" } }
  ]
};
const twoStackActions = createActivityCalendarActions({
  ...common,
  activities: twoStackState.activities,
  setActivities: (updater) => {
    twoStackState.activities = typeof updater === "function" ? updater(twoStackState.activities) : updater;
    twoStackLog.push(["setActivities", twoStackState.activities.map((item) => item.id)]);
  },
  activityCategoryMap: {},
  activityTagMap: {},
  createActivity: async (_token, body) => {
    twoStackLog.push(["create", twoStackState.activities.map((item) => item.id)]);
    return { id: "new-overlap", ...body };
  },
  updateActivity: async () => { throw new Error("should not PATCH when resetSeriesExceptions is true"); },
  deleteActivity: async (_token, id) => {
    twoStackLog.push(["delete", id, twoStackState.activities.map((item) => item.id)]);
  },
  syncActivityNotification: async () => {},
  deleteActivityNotification: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await twoStackActions.handleSaveActivity({
  activityBody: {
    summary: "Series A (moved)",
    start: { dateTime: "2027-10-01T09:15:00Z" },
    end: { dateTime: "2027-10-01T11:15:00Z" },
    recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"]
  },
  categoryId: null,
  tags: [],
  existingId: "old-overlap",
  resetSeriesExceptions: true
});
assert.deepEqual(twoStackLog, [
  ["delete", "old-overlap", ["old-overlap_20271001T090000Z", "partner-b"]],
  ["setActivities", ["partner-b"]],
  ["create", ["partner-b"]],
  ["setActivities", ["partner-b", "new-overlap"]]
], "must delete #2 first, leave only #1, then create and commit #3 (never 3 saved layers)");

// Safety net: if creating #3 fails after deleting #2, #3 must be handed to onStageFailedReplacement with all metadata preserved.
const stagedRecoveries = [];
const recoveryActions = createActivityCalendarActions({
  ...common,
  activities: [
    { id: "old-r_20271001T090000Z", recurringEventId: "old-r", summary: "Series R", start: { dateTime: "2027-10-01T09:00:00Z" }, end: { dateTime: "2027-10-01T10:00:00Z" } }
  ],
  setActivities: () => {},
  activityCategoryMap: { "old-r": "work" },
  setActivityCategoryMap: () => {},
  activityTagMap: { "old-r": ["focus"] },
  setActivityTagMap: () => {},
  deleteActivity: async () => {},
  createActivity: async () => { throw new Error("network down"); },
  deleteActivityNotification: async () => {},
  onStageFailedReplacement: (draft) => stagedRecoveries.push(draft),
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await assert.rejects(
  recoveryActions.handleSaveActivity({
    activityBody: {
      summary: "Series R (new)",
      start: { dateTime: "2027-10-01T09:15:00Z" },
      end: { dateTime: "2027-10-01T10:15:00Z" },
      recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"]
    },
    categoryId: "work",
    tags: ["focus"],
    sheets: [{ url: "https://example.com", title: "Ref" }],
    existingId: "old-r",
    resetSeriesExceptions: true
  }),
  /เก็บฉบับร่างไว้ในพื้นที่สำรอง/
);
assert.equal(stagedRecoveries.length, 1);
assert.equal(stagedRecoveries[0].isStagedReplacement, true);
assert.equal(stagedRecoveries[0].summary, "Series R (new)");
assert.equal(stagedRecoveries[0].categoryId, "work");
assert.deepEqual(stagedRecoveries[0].tags, ["focus"]);
assert.deepEqual(stagedRecoveries[0].sheets, [{ url: "https://example.com", title: "Ref" }]);

// Pre-flight future-week span check: when replacing a recurring series collides
// with two unrelated activities in a future week (loaded via fetchActivities),
// handleSaveActivity must abort upfront BEFORE deleting #2 or creating #3,
// naming the exact rule, date/time, and unrelated conflicting titles (never #2 itself).
let preflightDeleteCalled = false;
let preflightCreateCalled = false;
const preflightActions = createActivityCalendarActions({
  ...common,
  activities: [
    { id: "old-preflight_20271001T090000Z", recurringEventId: "old-preflight", summary: "My Series", start: { dateTime: "2027-10-01T09:00:00Z" }, end: { dateTime: "2027-10-01T11:00:00Z" } }
  ],
  fetchActivities: async () => [
    { id: "future-1", summary: "ประชุมทีมใหญ่", start: { dateTime: "2027-10-08T09:00:00Z" }, end: { dateTime: "2027-10-08T11:00:00Z" } },
    { id: "future-2", summary: "ตรวจงานลูกค้า", start: { dateTime: "2027-10-08T09:30:00Z" }, end: { dateTime: "2027-10-08T10:30:00Z" } }
  ],
  deleteActivity: async () => { preflightDeleteCalled = true; },
  createActivity: async () => { preflightCreateCalled = true; return { id: "should-not-create" }; },
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await assert.rejects(
  preflightActions.handleSaveActivity({
    activityBody: {
      summary: "My Series",
      start: { dateTime: "2027-10-01T09:15:00Z" },
      end: { dateTime: "2027-10-01T11:15:00Z" },
      recurrence: ["RRULE:FREQ=WEEKLY;COUNT=2"]
    },
    categoryId: null,
    tags: [],
    existingId: "old-preflight",
    resetSeriesExceptions: true
  }),
  (err) => {
    assert.match(err.message, /ซ้อนกันเกิน 2 ชั้น/);
    assert.match(err.message, /ประชุมทีมใหญ่/);
    assert.match(err.message, /ตรวจงานลูกค้า/);
    assert.ok(!err.message.includes("My Series"), "Conflict list must exclude #2 itself");
    return true;
  }
);
assert.equal(preflightDeleteCalled, false, "must NOT delete #2 when pre-flight detects a violation");
assert.equal(preflightCreateCalled, false, "must NOT create #3 when pre-flight detects a violation");

// Duplicate must never share the same start time and must append (copy).
const dupCreated = [];
const dupOriginal = {
  id: "day-orig",
  summary: "Deep Work",
  start: { dateTime: "2027-10-05T09:00:00Z" },
  end: { dateTime: "2027-10-05T10:30:00Z" }
};
const dupActions = createActivityCalendarActions({
  ...common,
  activities: [dupOriginal],
  createActivity: async (_token, body) => {
    dupCreated.push(body);
    return { id: "day-copy-1", ...body };
  },
  syncActivityNotification: async () => {},
  assignActivityCategory: async () => {},
  setActivityTags: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await assert.rejects(
  dupActions.handleDuplicateActivity(dupOriginal, {
    start: dupOriginal.start,
    end: dupOriginal.end
  }),
  /เวลาเริ่ม/
);
assert.equal(dupCreated.length, 0, "duplicate sharing the same start time must be rejected");
await dupActions.handleDuplicateActivity(dupOriginal);
assert.equal(dupCreated.length, 1);
assert.equal(dupCreated[0].summary, "Deep Work (copy)");
assert.equal(new Date(dupCreated[0].start.dateTime).getTime(), new Date("2027-10-05T10:30:00Z").getTime());
assert.equal(new Date(dupCreated[0].end.dateTime).getTime(), new Date("2027-10-05T12:00:00Z").getTime());

// Duplicate must reject locked activities and all-day activities.
const lockedDupActions = createActivityCalendarActions({
  ...common,
  activities: [dupOriginal],
  lockedActivities: { "day-orig": true },
  createActivity: async (_token, body) => ({ id: "should-not-create", ...body }),
  syncActivityNotification: async () => {},
  assignActivityCategory: async () => {},
  setActivityTags: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
await assert.rejects(
  lockedDupActions.handleDuplicateActivity(dupOriginal),
  /ถูกล็อก/,
  "locked activities must not be duplicatable"
);
await assert.rejects(
  dupActions.handleDuplicateActivity({
    id: "all-day-orig",
    summary: "Holiday",
    start: { date: "2027-10-05" },
    end: { date: "2027-10-06" }
  }),
  /ทั้งวัน/,
  "all-day activities must not be duplicatable"
);

// Batch duplicate supports summaryOverride and referenceActivities (avoiding stale closure collisions/naming).
const batchDupCreated = await dupActions.handleDuplicateActivity(
  dupOriginal,
  { start: dupOriginal.start, end: dupOriginal.end },
  {
    summaryOverride: "Deep Work (copy 2)",
    referenceActivities: [
      { ...dupOriginal, start: { dateTime: "2027-10-05T12:00:00Z" }, end: { dateTime: "2027-10-05T13:30:00Z" } }
    ]
  }
);
assert.equal(batchDupCreated?.summary, "Deep Work (copy 2)", "summaryOverride must be preserved");

// Move-to-day with allowAutoSlotOnConflict auto-picks a conflict-free slot on the destination day and returns the saved activity.
const autoMoveUpdates = [];
const autoMoveActions = createActivityCalendarActions({
  ...common,
  activities: [
    { id: "move-src", summary: "Review", start: { dateTime: "2027-09-02T09:00:00" }, end: { dateTime: "2027-09-02T10:00:00" } },
    { id: "dest-blocker", summary: "Existing", start: { dateTime: "2027-09-03T09:00:00" }, end: { dateTime: "2027-09-03T10:00:00" } }
  ],
  updateActivity: async (_token, id, body) => {
    autoMoveUpdates.push({ id, body });
    return { id, summary: "Review", ...body };
  },
  syncActivityNotification: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
const autoMoveResult = await autoMoveActions.handleMoveActivityToDay("move-src", "2027-09-03", [], {
  allowAutoSlotOnConflict: true
});
assert.equal(autoMoveResult?.ok, true);
assert.equal(autoMoveResult?.activity?.id, "move-src");
assert.equal(autoMoveResult?.hadConflict, true);
assert.equal(autoMoveResult?.conflictReason, "same-start-time");
assert.equal(autoMoveUpdates.length, 1);
const movedStart = new Date(autoMoveUpdates[0].body.start.dateTime);
assert.equal(movedStart.getFullYear(), 2027);
assert.equal(movedStart.getMonth(), 8);
assert.equal(movedStart.getDate(), 3);
assert.notEqual(
  movedStart.getHours() * 60 + movedStart.getMinutes(),
  9 * 60,
  "auto-slot move must shift away from the conflicting start minute on destination day"
);

// Clean move with no constraint violations returns hadConflict: false so UI skips preview mode.
const cleanMoveUpdates = [];
const cleanMoveActions = createActivityCalendarActions({
  ...common,
  activities: [
    { id: "clean-src", summary: "Focus", start: { dateTime: "2027-09-02T09:00:00" }, end: { dateTime: "2027-09-02T10:00:00" } },
    { id: "dest-other", summary: "Other", start: { dateTime: "2027-09-03T09:30:00" }, end: { dateTime: "2027-09-03T10:30:00" } }
  ],
  updateActivity: async (_token, id, body) => {
    cleanMoveUpdates.push({ id, body });
    return { id, summary: "Focus", ...body };
  },
  syncActivityNotification: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
const cleanMoveResult = await cleanMoveActions.handleMoveActivityToDay("clean-src", "2027-09-03", [], {
  allowAutoSlotOnConflict: true
});
assert.equal(cleanMoveResult?.ok, true);
assert.equal(cleanMoveResult?.hadConflict, false);
assert.equal(cleanMoveResult?.conflictReason, null);
const cleanStart = new Date(cleanMoveUpdates[0].body.start.dateTime);
assert.equal(cleanStart.getHours() * 60 + cleanStart.getMinutes(), 9 * 60, "clean move keeps exact original clock time");

// Move hitting 3-overlap limit on a destination day fetched remotely reports hadConflict: true + overlap-limit.
const overlapMoveUpdates = [];
const overlapMoveActions = createActivityCalendarActions({
  ...common,
  activities: [
    { id: "ov-src", summary: "Workshop", start: { dateTime: "2027-09-02T10:00:00" }, end: { dateTime: "2027-09-02T11:00:00" } }
  ],
  fetchActivities: async () => [
    { id: "r1", summary: "A", start: { dateTime: "2027-09-10T09:30:00" }, end: { dateTime: "2027-09-10T11:30:00" } },
    { id: "r2", summary: "B", start: { dateTime: "2027-09-10T09:45:00" }, end: { dateTime: "2027-09-10T11:30:00" } },
    { id: "r3", summary: "C", start: { dateTime: "2027-09-10T10:15:00" }, end: { dateTime: "2027-09-10T11:30:00" } }
  ],
  updateActivity: async (_token, id, body) => {
    overlapMoveUpdates.push({ id, body });
    return { id, summary: "Workshop", ...body };
  },
  syncActivityNotification: async () => {},
  loadActivities: async () => {},
  refreshTagSearchIfActive: () => {}
});
const overlapMoveResult = await overlapMoveActions.handleMoveActivityToDay("ov-src", "2027-09-10", [], {
  allowAutoSlotOnConflict: true
});
assert.equal(overlapMoveResult?.ok, true);
assert.equal(overlapMoveResult?.hadConflict, true);
assert.equal(overlapMoveResult?.conflictReason, "overlap-limit");
assert.equal(overlapMoveUpdates.length, 1);




