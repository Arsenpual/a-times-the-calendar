import { activityDate } from "../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../shared/lib/id-utils.js";

export const MAX_ACTIVITY_BUFFER_DAYS = 999;
export const MAX_ACTIVITY_BUFFER_MINUTES = MAX_ACTIVITY_BUFFER_DAYS * 1440 + 23 * 60 + 59;
export const BUFFER_PRESET_OPTIONS = Object.freeze([
  { label: "+5น.", minutes: 5 },
  { label: "+15น.", minutes: 15 },
  { label: "+1ชม.", minutes: 60 },
  { label: "+1วัน", minutes: 1440 }
]);
export const BUFFER_PRESET_MINUTES = Object.freeze([5, 10, 15, 30]);

export function splitBufferMinutes(totalMinutes) {
  const safe = clampBufferMinutes(totalMinutes);
  const days = Math.floor(safe / 1440);
  const hours = Math.floor((safe % 1440) / 60);
  const minutes = safe % 60;
  return { days, hours, minutes };
}

export function combineBufferDuration({ days = 0, hours = 0, minutes = 0 } = {}) {
  const safeDays = Math.max(0, Math.min(MAX_ACTIVITY_BUFFER_DAYS, Math.floor(Number(days) || 0)));
  const safeHours = Math.max(0, Math.min(23, Math.floor(Number(hours) || 0)));
  const safeMinutes = Math.max(0, Math.min(59, Math.floor(Number(minutes) || 0)));
  return clampBufferMinutes(safeDays * 1440 + safeHours * 60 + safeMinutes);
}

export function formatBufferDuration(totalMinutes, { compact = false } = {}) {
  const { days, hours, minutes } = splitBufferMinutes(totalMinutes);
  const parts = [];
  if (days > 0) parts.push(compact ? `${days}วัน` : `${days} วัน`);
  if (hours > 0) parts.push(compact ? `${hours}ชม.` : `${hours} ชม.`);
  if (minutes > 0 || parts.length === 0) parts.push(compact ? `${minutes}น.` : `${minutes} นาที`);
  return parts.join(" ");
}

function clampBufferMinutes(value) {
  const parsed = Math.round(Number(value));
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.min(MAX_ACTIVITY_BUFFER_MINUTES, parsed);
}

/**
 * Normalizes a raw buffer payload into `{ beforeMinutes, afterMinutes }`
 * with integer minutes clamped to `0..MAX_ACTIVITY_BUFFER_MINUTES`.
 */
export function normalizeActivityBuffer(raw) {
  if (!raw || typeof raw !== "object") {
    return { beforeMinutes: 0, afterMinutes: 0 };
  }
  return {
    beforeMinutes: clampBufferMinutes(raw.beforeMinutes),
    afterMinutes: clampBufferMinutes(raw.afterMinutes)
  };
}

export function hasActivityBuffer(buffer) {
  const normalized = normalizeActivityBuffer(buffer);
  return normalized.beforeMinutes > 0 || normalized.afterMinutes > 0;
}

export function sameActivityBuffer(a, b) {
  const left = normalizeActivityBuffer(a);
  const right = normalizeActivityBuffer(b);
  return left.beforeMinutes === right.beforeMinutes && left.afterMinutes === right.afterMinutes;
}

export function getActivityBufferForId(activityBufferMap, activityId) {
  if (!activityBufferMap || !activityId) return { beforeMinutes: 0, afterMinutes: 0 };
  const raw = activityBufferMap[activityId] ?? activityBufferMap[normalizeActivityId(activityId)];
  return normalizeActivityBuffer(raw);
}

export function formatBufferHHMM(timestamp) {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return "--:--";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function formatBufferSummary(buffer) {
  const { beforeMinutes, afterMinutes } = normalizeActivityBuffer(buffer);
  const parts = [];
  if (beforeMinutes > 0) parts.push(`Timer ก่อนเริ่ม ${formatBufferDuration(beforeMinutes)}`);
  if (afterMinutes > 0) parts.push(`Stopwatch หลังเริ่ม ${formatBufferDuration(afterMinutes)}`);
  return parts.join(" · ");
}

/**
 * Derives independent Timer (`countdown`) and Stopwatch (`stopwatch`) cards
 * directly from `activityBufferMap` — decoupled from Google Calendar loading.
 * Activities only sync with `activityBufferMap` on create/update and delete;
 * during runtime, each buffer simply runs its own countdown and stopwatch:
 * - `[startMs - beforeMinutes, startMs)`: live Timer (`countdown`)
 * - `[startMs, startMs + afterMinutes)`: live Stopwatch (`stopwatch`)
 * - Outside those windows: auto-removed.
 */
export function buildActivityBufferReminders(
  activityBufferMap,
  { nowMs = Date.now(), dismissedIds = null } = {}
) {
  if (!activityBufferMap || typeof activityBufferMap !== "object") return [];
  const results = [];

  const isDismissed = (id) => {
    const val = dismissedIds?.get?.(id) ?? (dismissedIds && typeof dismissedIds === "object" ? dismissedIds[id] : null);
    return Number.isFinite(val);
  };

  for (const [id, rawBuffer] of Object.entries(activityBufferMap)) {
    if (!id || !rawBuffer || typeof rawBuffer !== "object") continue;

    const buffer = normalizeActivityBuffer(rawBuffer);
    if (!hasActivityBuffer(buffer)) continue;

    if (!rawBuffer.activityStart) continue;
    const startDate = activityDate({ dateTime: rawBuffer.activityStart });
    if (!startDate) continue;
    const startMs = startDate.getTime();
    if (!Number.isFinite(startMs)) continue;

    const endDate = rawBuffer.activityEnd ? activityDate({ dateTime: rawBuffer.activityEnd }) : null;
    const endMs = endDate && Number.isFinite(endDate.getTime()) ? endDate.getTime() : startMs + 60 * 60_000;

    const activityTitle = String(rawBuffer.activityTitle || "").trim() || "(ไม่มีชื่อ)";
    const timerStartMs = startMs - buffer.beforeMinutes * 60_000;
    const stopwatchEndMs = startMs + buffer.afterMinutes * 60_000;
    const activityRef = {
      id,
      summary: activityTitle,
      start: { dateTime: rawBuffer.activityStart },
      end: { dateTime: rawBuffer.activityEnd || new Date(endMs).toISOString() }
    };

    // Phase 1: Timer buffer counts down from (startMs - beforeMinutes) until startMs.
    if (buffer.beforeMinutes > 0 && nowMs >= timerStartMs && nowMs < startMs) {
      const cardId = `buffer:${id}:timer`;
      if (!isDismissed(cardId)) {
        results.push({
          id: cardId,
          type: "countdown",
          isActivityBuffer: true,
          bufferKind: "before",
          bufferPhase: "active",
          bufferMinutes: buffer.beforeMinutes,
          bufferBadgeLabel: `Timer Buffer ${formatBufferDuration(buffer.beforeMinutes, { compact: true })}`,
          bufferRangeLabel: `${formatBufferHHMM(timerStartMs)}–${formatBufferHHMM(startMs)}`,
          activityId: id,
          activity: activityRef,
          activityTitle,
          activityStartMs: startMs,
          activityEndMs: endMs,
          bufferStartMs: timerStartMs,
          bufferEndMs: startMs,
          title: activityTitle,
          durationMs: buffer.beforeMinutes * 60_000,
          startedAt: timerStartMs,
          nextDueAt: startMs,
          enabled: true,
          completedAt: null
        });
      }
      continue;
    }

    // Phase 2: Once activity starts, Timer buffer is auto-deleted and Stopwatch buffer runs for afterMinutes.
    if (buffer.afterMinutes > 0 && nowMs >= startMs && nowMs < stopwatchEndMs) {
      const cardId = `buffer:${id}:stopwatch`;
      if (!isDismissed(cardId)) {
        results.push({
          id: cardId,
          type: "stopwatch",
          isActivityBuffer: true,
          bufferKind: "after-start",
          bufferPhase: "active",
          bufferMinutes: buffer.afterMinutes,
          bufferBadgeLabel: `Stopwatch Buffer ${formatBufferDuration(buffer.afterMinutes, { compact: true })}`,
          bufferRangeLabel: `${formatBufferHHMM(startMs)}–${formatBufferHHMM(stopwatchEndMs)}`,
          activityId: id,
          activity: activityRef,
          activityTitle,
          activityStartMs: startMs,
          activityEndMs: endMs,
          bufferStartMs: startMs,
          bufferEndMs: stopwatchEndMs,
          title: activityTitle,
          startedAt: startMs,
          accumulatedMs: 0,
          enabled: true,
          completedAt: null
        });
      }
    }
  }

  return results;
}
