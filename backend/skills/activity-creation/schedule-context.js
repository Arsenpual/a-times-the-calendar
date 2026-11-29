const MAX_OVERLAPPING_ACTIVITIES = 3;
const MIN_FREE_WINDOW_MINUTES = 30;

function localStamp(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  return new Date(`${value}:00Z`).getTime();
}

function normalizeScheduleContext(raw) {
  const activities = Array.isArray(raw?.activities) ? raw.activities.slice(0, 80) : [];
  return activities.map((item) => ({
    id: String(item?.id || "").slice(0, 240),
    title: String(item?.title || "(ไม่มีชื่อกิจกรรม)").slice(0, 200),
    startLocal: typeof item?.startLocal === "string" ? item.startLocal.slice(0, 16) : "",
    endLocal: typeof item?.endLocal === "string" ? item.endLocal.slice(0, 16) : "",
    allDay: Boolean(item?.allDay),
    locked: Boolean(item?.locked)
  })).filter((item) => Number.isFinite(localStamp(item.startLocal)) && Number.isFinite(localStamp(item.endLocal)) && localStamp(item.endLocal) > localStamp(item.startLocal));
}

function normalizePlanningWindow(raw) {
  const start = localStamp(raw?.windowStartLocal);
  const end = localStamp(raw?.windowEndLocal);
  // Never let a request turn into a broad calendar query. The browser sends
  // its small nine-day planning window and the backend enforces that cap.
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || end - start > 10 * 24 * 60 * 60_000) return null;
  return { start, end };
}

function normalizeCurrentLocal(raw, window) {
  const current = localStamp(raw?.currentLocal);
  // This is only a planning hint.  Ignore a malformed or unrelated value
  // rather than letting it change a proposed date outside the small window.
  if (!Number.isFinite(current) || !window || current < window.start || current >= window.end) return null;
  return current;
}

function buildAvailableWindows(raw) {
  const window = normalizePlanningWindow(raw);
  if (!window) return [];
  const current = normalizeCurrentLocal(raw, window);
  const activities = normalizeScheduleContext(raw);
  const windows = [];
  for (let dayStart = window.start; dayStart < window.end && windows.length < 12; dayStart += 24 * 60 * 60_000) {
    // Daytime planning hours are deliberately bounded. This is a hint for
    // suggestion only; it does not prohibit the person from choosing another
    // time manually in ActivityPopup.
    const workStart = dayStart + 8 * 60 * 60_000;
    const workEnd = dayStart + 22 * 60 * 60_000;
    // Suggestions for today must never point back to a time that has already
    // passed.  A person can still choose a historical time manually in the
    // Activity Popup; this only keeps assistant suggestions practical.
    let cursor = Math.max(workStart, current && current >= workStart && current < workEnd ? current : workStart);
    const dayActivities = activities
      .map((activity) => ({ start: localStamp(activity.startLocal), end: localStamp(activity.endLocal) }))
      .filter((activity) => activity.start < workEnd && activity.end > workStart)
      .sort((left, right) => left.start - right.start || left.end - right.end);
    for (const activity of dayActivities) {
      const start = Math.max(workStart, activity.start);
      const end = Math.min(workEnd, activity.end);
      if (start - cursor >= MIN_FREE_WINDOW_MINUTES * 60_000) windows.push({ startLocal: localDateTime(cursor), endLocal: localDateTime(start) });
      cursor = Math.max(cursor, end);
      if (windows.length === 12) break;
    }
    if (windows.length < 12 && workEnd - cursor >= MIN_FREE_WINDOW_MINUTES * 60_000) windows.push({ startLocal: localDateTime(cursor), endLocal: localDateTime(workEnd) });
  }
  return windows.slice(0, 12);
}

function roundUpToStep(timestamp, stepMinutes) {
  const step = stepMinutes * 60_000;
  return Math.ceil(timestamp / step) * step;
}

/**
 * Returns up to three calendar slots for one explicit-duration task. These
 * are deliberately based on fully free daytime windows, not the looser
 * three-overlap limit used by the Activity editor. A person may still choose
 * a different valid time manually after the draft opens.
 */
function findFreeTimeOptions(scheduleContext, durationMinutes, requestedDate = "", stepMinutes = 30) {
  if (!Number.isInteger(durationMinutes) || durationMinutes < MIN_FREE_WINDOW_MINUTES || durationMinutes > 12 * 60) return [];
  if (!Number.isInteger(stepMinutes) || stepMinutes < 15 || stepMinutes > 60) return [];
  const duration = durationMinutes * 60_000;
  const options = [];
  for (const window of buildAvailableWindows(scheduleContext)) {
    if (requestedDate && !window.startLocal.startsWith(`${requestedDate}T`)) continue;
    const windowStart = localStamp(window.startLocal);
    const windowEnd = localStamp(window.endLocal);
    for (let start = roundUpToStep(windowStart, stepMinutes); start + duration <= windowEnd && options.length < 3; start += stepMinutes * 60_000) {
      options.push({ startLocal: localDateTime(start), endLocal: localDateTime(start + duration) });
    }
    if (options.length === 3) break;
  }
  return options;
}

function concurrentCount(candidateStart, candidateEnd, activities) {
  const edges = [
    { time: candidateStart, delta: 1 },
    { time: candidateEnd, delta: -1 },
    ...activities.filter((activity) => localStamp(activity.startLocal) < candidateEnd && localStamp(activity.endLocal) > candidateStart)
      .flatMap((activity) => [{ time: Math.max(candidateStart, localStamp(activity.startLocal)), delta: 1 }, { time: Math.min(candidateEnd, localStamp(activity.endLocal)), delta: -1 }])
  ];
  // Ending at the same instant is not an overlap, matching Week Spine.
  edges.sort((left, right) => left.time - right.time || left.delta - right.delta);
  let active = 0;
  let max = 0;
  for (const edge of edges) { active += edge.delta; max = Math.max(max, active); }
  return max;
}

function sameStartActivities(candidateStart, activities) {
  const targetMinute = Math.floor(candidateStart / 60_000);
  return activities.filter((activity) => (
    !activity.allDay && Math.floor(localStamp(activity.startLocal) / 60_000) === targetMinute
  ));
}

function localDateTime(timestamp) {
  return new Date(timestamp).toISOString().slice(0, 16);
}

function findAlternatives(start, duration, activities, earliestStart = null) {
  const candidates = [];
  // Search outward in 30-minute steps, not only inside a ±3-hour window.
  // This normally guarantees three actionable alternatives even on a dense
  // day, while still preferring the nearest times first.
  const maxSearchMinutes = 7 * 24 * 60;
  for (let distance = 30; distance <= maxSearchMinutes && candidates.length < 3; distance += 30) {
    for (const delta of [-distance, distance]) {
      const proposedStart = start + delta * 60_000;
      const proposedEnd = proposedStart + duration;
      if (Number.isFinite(earliestStart) && proposedStart < earliestStart) continue;
      if (
        concurrentCount(proposedStart, proposedEnd, activities) <= MAX_OVERLAPPING_ACTIVITIES
        && sameStartActivities(proposedStart, activities).length === 0
      ) {
        candidates.push({ startLocal: localDateTime(proposedStart), endLocal: localDateTime(proposedEnd) });
        if (candidates.length === 3) break;
      }
    }
  }
  return candidates;
}

function assessDraftSchedule(draft, scheduleContext) {
  const start = localStamp(draft?.startLocal);
  const end = localStamp(draft?.endLocal);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || draft?.allDay) return { status: "not-applicable", conflicts: [], alternatives: [] };
  const activities = normalizeScheduleContext(scheduleContext);
  const planningWindow = normalizePlanningWindow(scheduleContext);
  const current = normalizeCurrentLocal(scheduleContext, planningWindow);
  const conflicts = activities.filter((activity) => localStamp(activity.startLocal) < end && localStamp(activity.endLocal) > start);
  const maximum = concurrentCount(start, end, activities);
  if (maximum > MAX_OVERLAPPING_ACTIVITIES) {
    return {
      status: "overlap-limit",
      conflicts: conflicts.map(({ id, title, startLocal, endLocal, locked }) => ({ id, title, startLocal, endLocal, locked })),
      alternatives: findAlternatives(start, end - start, activities, current)
    };
  }
  const sameStart = sameStartActivities(start, activities);
  if (sameStart.length > 0) {
    return {
      status: "same-start-time",
      conflicts: sameStart.map(({ id, title, startLocal, endLocal, locked }) => ({ id, title, startLocal, endLocal, locked })),
      alternatives: findAlternatives(start, end - start, activities, current)
    };
  }
  return { status: "available", conflicts, alternatives: [] };
}

module.exports = { MAX_OVERLAPPING_ACTIVITIES, normalizeScheduleContext, buildAvailableWindows, findFreeTimeOptions, assessDraftSchedule };
