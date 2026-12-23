// Shared layout math for anything that renders activities as absolutely-
// positioned blocks on a 24-hour day grid (timeline-editor.jsx's drag-editor
// grid, and activity-day-gantt.jsx's read-only daily Gantt). Centralized
// here so both views compute overlap columns identically — copy-pasting this
// into each file risked the same drift problem normalizeActivityId had
// before it was centralized in id-utils.js.

export const SNAP_MINUTES = 15;
export const MAX_OVERLAP_STACKS = 2;
export const MAX_STAGING_OVERLAP_STACKS = MAX_OVERLAP_STACKS + 1;
export const REMINDER_MODE_RECOMMENDATION =
  "หากต้องการตารางเวลาที่มีรายละเอียดซับซ้อนขึ้น แนะนำให้ไปใช้ Reminder Mode เพื่อช่วยแบ่งเบาภาระได้ครับ";
const TITLE_CLEARANCE_MINUTES = 30;

function startMinuteBucket(date) {
  return date instanceof Date && Number.isFinite(date.getTime())
    ? Math.floor(date.getTime() / 60000)
    : NaN;
}

/**
 * Returns true only when three or more timed entries occupy the same instant.
 * Endpoints that merely touch (09:00–10:00 followed by 10:00–11:00) are not
 * an overlap. Lock state is intentionally absent here: a lock protects the
 * entry itself, never the empty/occupied time around it.
 * @param {Array<{start: Date, end: Date}>} entries
 */
export function exceedsOverlapLimit(entries, limit = MAX_OVERLAP_STACKS) {
  const edges = [];
  for (const entry of entries) {
    if (entry?.isAllDay) continue;
    const start = entry?.start instanceof Date ? entry.start.getTime() : NaN;
    const end = entry?.end instanceof Date ? entry.end.getTime() : NaN;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    edges.push({ time: start, delta: 1 }, { time: end, delta: -1 });
  }
  // At the same timestamp, process an ending event first. This keeps
  // back-to-back activities valid instead of treating them as overlapping.
  edges.sort((a, b) => a.time - b.time || a.delta - b.delta);
  let active = 0;
  for (const edge of edges) {
    active += edge.delta;
    if (active > limit) return true;
  }
  return false;
}

function collectEntryTitles(entries, predicate, limit = 3) {
  const titles = [];
  for (const entry of entries) {
    if (entry?.isAllDay) continue;
    if (!predicate(entry)) continue;
    const label = String(entry?.title || entry?.summary || "").trim();
    if (label && !titles.includes(label)) {
      titles.push(label);
      if (titles.length >= limit) break;
    }
  }
  return titles;
}

/**
 * Returns the first overlap-limit violation detail introduced by `proposedEntries`,
 * including exact timestamp (`at`), stack count (`count`), and conflicting titles.
 */
export function findOverlapLimitViolationDetail(existingEntries, proposedEntries, limit = MAX_OVERLAP_STACKS) {
  const edges = new Map();
  for (const [entries, key] of [[existingEntries, "before"], [proposedEntries, "after"]]) {
    for (const entry of entries) {
      if (entry?.isAllDay) continue;
      const start = entry?.start instanceof Date ? entry.start.getTime() : NaN;
      const end = entry?.end instanceof Date ? entry.end.getTime() : NaN;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      for (const [time, delta] of [[start, 1], [end, -1]]) {
        if (!edges.has(time)) edges.set(time, { before: 0, after: 0 });
        edges.get(time)[key] += delta;
      }
    }
  }
  let before = 0;
  let after = 0;
  for (const time of [...edges.keys()].sort((a, b) => a - b)) {
    const edge = edges.get(time);
    before += edge.before;
    after += edge.after;
    if (after > limit && after > before) {
      const conflictingTitles = collectEntryTitles(existingEntries, (entry) => {
        const start = entry?.start instanceof Date ? entry.start.getTime() : NaN;
        const end = entry?.end instanceof Date ? entry.end.getTime() : NaN;
        return Number.isFinite(start) && Number.isFinite(end) && start <= time && end > time;
      });
      return { rule: "overlap-limit", at: new Date(time), count: after, conflictingTitles };
    }
  }
  return null;
}

/** Reject only overcrowding that the proposed change actually introduces. */
export function introducesOverlapLimitViolation(existingEntries, proposedEntries, limit = MAX_OVERLAP_STACKS) {
  return Boolean(findOverlapLimitViolationDetail(existingEntries, proposedEntries, limit));
}

/**
 * Returns true when two or more timed activities share the exact same start
 * minute. All-day entries (`isAllDay: true`) do not have a clock start time
 * and are excluded from this check.
 * @param {Array<{start: Date, end: Date, isAllDay?: boolean}>} entries
 */
export function hasSameStartTimeCollision(entries) {
  const seen = new Set();
  for (const entry of entries) {
    if (entry?.isAllDay) continue;
    const start = entry?.start instanceof Date ? entry.start.getTime() : NaN;
    const end = entry?.end instanceof Date ? entry.end.getTime() : NaN;
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const bucket = startMinuteBucket(entry.start);
    if (seen.has(bucket)) return true;
    seen.add(bucket);
  }
  return false;
}

/**
 * Reject only same-start-time collisions among timed activities that the
 * proposed change actually introduces or worsens. Pre-existing legacy
 * collisions elsewhere on the calendar (or untouched while editing metadata)
 * do not block unrelated operations.
 */
export function findSameStartTimeViolationDetail(existingEntries, proposedEntries) {
  const counts = new Map();
  for (const [entries, key] of [[existingEntries, "before"], [proposedEntries, "after"]]) {
    for (const entry of entries) {
      if (entry?.isAllDay) continue;
      const start = entry?.start instanceof Date ? entry.start.getTime() : NaN;
      const end = entry?.end instanceof Date ? entry.end.getTime() : NaN;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      const bucket = startMinuteBucket(entry.start);
      if (!counts.has(bucket)) counts.set(bucket, { before: 0, after: 0 });
      counts.get(bucket)[key] += 1;
    }
  }
  for (const [bucket, { before, after }] of counts.entries()) {
    if (after > 1 && after > before) {
      const conflictingTitles = collectEntryTitles(existingEntries, (entry) => (
        startMinuteBucket(entry?.start) === bucket
      ));
      return { rule: "same-start-time", at: new Date(bucket * 60000), count: after, conflictingTitles };
    }
  }
  return null;
}

export function introducesSameStartTimeViolation(existingEntries, proposedEntries) {
  return Boolean(findSameStartTimeViolationDetail(existingEntries, proposedEntries));
}

/**
 * Evaluates both Activity Mode scheduling limits and returns detailed context
 * (`{ rule, at, count, conflictingTitles }`) or `null` when valid.
 */
export function detectScheduleConstraintDetail(existingEntries, proposedEntries, limit = MAX_OVERLAP_STACKS) {
  return (
    findOverlapLimitViolationDetail(existingEntries, proposedEntries, limit) ||
    findSameStartTimeViolationDetail(existingEntries, proposedEntries) ||
    null
  );
}

/**
 * Evaluates both Activity Mode scheduling limits:
 *  1. Maximum 3 concurrent overlapping activities (`"overlap-limit"`).
 *  2. No two timed activities starting at the exact same time (`"same-start-time"`).
 * Returns the violated rule key, or `null` when valid.
 */
export function detectScheduleConstraintViolation(existingEntries, proposedEntries, limit = MAX_OVERLAP_STACKS) {
  return detectScheduleConstraintDetail(existingEntries, proposedEntries, limit)?.rule || null;
}

export function formatScheduleConstraintError(violationOrDetail, actionLabel = "บันทึกไม่ได้", detailArg = null) {
  const detail = violationOrDetail && typeof violationOrDetail === "object"
    ? violationOrDetail
    : detailArg;
  const violation = typeof violationOrDetail === "string" ? violationOrDetail : detail?.rule;
  if (!violation) return "";

  let whenText = "";
  if (detail?.at instanceof Date && Number.isFinite(detail.at.getTime())) {
    const dateLabel = detail.at.toLocaleDateString("th-TH-u-ca-gregory", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric"
    });
    const timeLabel = detail.at.toLocaleTimeString("th-TH", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    whenText = ` ใน${dateLabel} เวลา ${timeLabel}`;
  }
  const conflictText = detail?.conflictingTitles?.length
    ? ` (ชนกับ: ${detail.conflictingTitles.join(", ")})`
    : "";

  if (violation === "overlap-limit") {
    const stackText = detail?.count ? ` (ซ้อนกัน ${detail.count} รายการ)` : "";
    return `${actionLabel}: ผิดกฎซ้อนกันเกิน ${MAX_OVERLAP_STACKS} ชั้น${stackText}${whenText}${conflictText} (ซ้อนกันได้สูงสุด ${MAX_OVERLAP_STACKS} กิจกรรม) — ${REMINDER_MODE_RECOMMENDATION}`;
  }
  if (violation === "same-start-time") {
    return `${actionLabel}: ผิดกฎเวลาเริ่มพร้อมกัน${whenText}${conflictText} กรุณาปรับเวลาเริ่มให้ต่างกัน — ${REMINDER_MODE_RECOMMENDATION}`;
  }
  return "";
}

export function isReminderModeSuggestedError(message) {
  return typeof message === "string" && message.includes("Reminder Mode");
}

/** Minutes since local midnight, clamped to the 0–1440 day range. */
export function minutesOfDay(date) {
  return Math.min(1440, Math.max(0, date.getHours() * 60 + date.getMinutes()));
}

/**
 * Minutes from `day`'s own midnight to `date`, WITHOUT wrapping back to
 * 0-1440 the way minutesOfDay does — so a `date` that's actually on the
 * next calendar day (e.g. 02:00 the day after `day`) correctly returns
 * something like 1560, not 120. Used specifically for an activity's *end*
 * time when it may run past midnight (drag/resize in the editor, and
 * rendering the resulting block) — using plain minutesOfDay there would
 * make the block appear to wrap back to the top of the grid instead of
 * extending past the bottom. Not used for *start* times: an activity's
 * start always belongs to the day it's rendered on by definition.
 * Negative values (date before day's midnight) are clamped to 0.
 * @param {Date} date
 * @param {Date} day the reference day (its own time-of-day is ignored, only Y/M/D matter)
 */
export function minutesFromDayStart(date, day) {
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  return Math.max(0, Math.round((date - dayStart) / 60000));
}

/**
 * Unified overlap layout for all timeline items (saved, locked, draft/staged,
 * timeline move preview, and archive drag preview).
 *
 * Invariants:
 *  1. Saveable overlap limit is 2 concurrent layers (`MAX_OVERLAP_STACKS = 2`),
 *     plus 1 extra staging column (`MAX_STAGING_OVERLAP_STACKS = 3`, i.e. 2+1)
 *     for temporary rearrangement without hiding entries into a "+N" badge.
 *  2. Whenever two entries overlap in time, the longer-duration entry is
 *     always placed strictly to the right (`col(shorter) < col(longer)`).
 *  3. No two time-overlapping visible entries ever intersect horizontally.
 *  4. Entries expand (`span`) across contiguous empty columns to the right,
 *     and fill 100% width (`columns: 1, span: 1`) when non-overlapping.
 *  5. Deterministic output regardless of input order; malformed/NaN entries
 *     are safely ignored so they can never corrupt a cluster.
 *
 * @param {Array<{id: string, startMin: number, endMin: number}>} entries
 */
export function layoutOverlaps(entries, { maxVisibleCols = Infinity } = {}) {
  const validEntries = [];
  for (const entry of entries || []) {
    if (!entry || entry.id == null) continue;
    const startMin = Number(entry.startMin);
    const endMin = Number(entry.endMin);
    if (!Number.isFinite(startMin) || !Number.isFinite(endMin) || endMin <= startMin) continue;
    validEntries.push(
      startMin === entry.startMin && endMin === entry.endMin
        ? entry
        : { ...entry, startMin, endMin }
    );
  }

  const compareId = (a, b) => String(a.id).localeCompare(String(b.id));
  const sorted = validEntries.sort(
    (a, b) => a.startMin - b.startMin || a.endMin - b.endMin || compareId(a, b)
  );
  const layout = {};
  let cluster = [];
  let clusterEnd = -Infinity;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const ordered = [...cluster].sort((a, b) => {
      const durA = a.endMin - a.startMin;
      const durB = b.endMin - b.startMin;
      return durA - durB || a.startMin - b.startMin || a.endMin - b.endMin || compareId(a, b);
    });
    const byId = new Map(cluster.map((entry) => [entry.id, entry]));
    const columns = [];
    const assigned = new Map();
    for (const entry of ordered) {
      const entryDuration = entry.endMin - entry.startMin;
      let minCol = 0;
      for (const [otherId, otherCol] of assigned.entries()) {
        const other = byId.get(otherId);
        if (other && other.endMin > entry.startMin && other.startMin < entry.endMin) {
          if ((other.endMin - other.startMin) < entryDuration) {
            minCol = Math.max(minCol, otherCol + 1);
          }
        }
      }
      let col = -1;
      for (let i = minCol; i < columns.length; i += 1) {
        if (columns[i].every((other) => other.endMin <= entry.startMin || other.startMin >= entry.endMin)) {
          col = i;
          break;
        }
      }
      if (col === -1) {
        col = columns.length;
        columns.push([]);
      }
      columns[col].push(entry);
      assigned.set(entry.id, col);
    }
    const totalColumns = columns.length;
    const effectiveMaxVisible = Number.isFinite(maxVisibleCols)
      ? Math.max(1, maxVisibleCols)
      : totalColumns;
    const visibleCols = Math.min(totalColumns, effectiveMaxVisible);
    const longestDuration = Math.max(...cluster.map((entry) => entry.endMin - entry.startMin));
    for (const entry of cluster) {
      const column = assigned.get(entry.id);
      const duration = entry.endMin - entry.startMin;
      let span = 1;
      if (column < visibleCols) {
        for (let nextCol = column + 1; nextCol < visibleCols; nextCol += 1) {
          const blocked = columns[nextCol].some(
            (other) => other.endMin > entry.startMin && other.startMin < entry.endMin
          );
          if (blocked) break;
          span += 1;
        }
      }
      // Find the first 30-minute vertical slot that isn't covered by a
      // shorter (therefore visually higher) activity. The title keeps its
      // top position when clear, moves inside the long block when possible,
      // and only goes below the block when every usable position is covered.
      const blockers = cluster
        .filter((candidate) => {
          if (candidate.id === entry.id) return false;
          const candidateDuration = candidate.endMin - candidate.startMin;
          return candidateDuration < duration && candidate.endMin > entry.startMin && candidate.startMin < entry.endMin;
        })
        .map((candidate) => ({
          start: Math.max(entry.startMin, candidate.startMin),
          end: Math.min(entry.endMin, candidate.endMin)
        }))
        .sort((a, b) => a.start - b.start);
      let titleStart = entry.startMin;
      for (const blocker of blockers) {
        if (titleStart + TITLE_CLEARANCE_MINUTES <= blocker.start) break;
        titleStart = Math.max(titleStart, blocker.end);
      }
      const titleBelow = titleStart + TITLE_CLEARANCE_MINUTES > entry.endMin;
      const titleOffsetMinutes = titleBelow ? null : titleStart - entry.startMin;
      layout[entry.id] = {
        column,
        columns: totalColumns,
        visibleCols,
        span,
        stackIndex: Math.min(column, Math.max(0, visibleCols - 1)),
        hidden: false,
        hiddenCount: 0,
        isStagingColumn: column >= MAX_OVERLAP_STACKS,
        // Shorter blocks sit visually on top. `titleOffsetMinutes` lets the
        // rendered label move out of a covered part of the long card.
        stackZ: Math.round(longestDuration - duration) + 1,
        titleBelow,
        titleOffsetMinutes
      };
    }
    cluster = [];
    clusterEnd = -Infinity;
  };

  for (const entry of sorted) {
    if (cluster.length > 0 && entry.startMin >= clusterEnd) {
      flushCluster();
    }
    cluster.push(entry);
    clusterEnd = Math.max(clusterEnd, entry.endMin);
  }
  flushCluster();

  return layout;
}

/**
 * True if `activity` starts on `day` but its end time falls on a later
 * calendar day (e.g. 20:00 → 02:00 the next day) — used to render the
 * overflowing tail as a dimmed "spillover" indicator instead of silently
 * clamping/clipping the block at midnight.
 *
 * Only the *start* day is checked against `day` here; multi-day spillover
 * (an activity lasting more than 24h) still only ever shows a spillover
 * indicator on the single day right after the start day — see
 * getIncomingSpillover for the reverse direction.
 * @param {Date} start
 * @param {Date} end
 * @param {Date} day the day this activity is being rendered on
 */
export function getOutgoingSpillover(start, end, day) {
  if (!start || !end || end <= start) return null;
  const dayEnd = new Date(day);
  dayEnd.setHours(23, 59, 59, 999);
  if (end <= dayEnd) return null; // ends same day, nothing spills over
  // Minutes of the *next* day's portion, capped at 24h so a multi-day
  // activity doesn't render an absurdly tall/long spillover block — it's
  // just an indicator, the real times are still fully preserved on the
  // underlying Google Calendar event regardless of how it's drawn.
  const spilloverMinutes = Math.min(1440, Math.round((end - dayEnd) / 60000));
  return { spilloverMinutes };
}

/**
 * True if `activity` (given its real start/end) started on the *previous*
 * calendar day and spills into `day` — the reverse of getOutgoingSpillover,
 * used to render the dimmed "leftover from last night" block at the top of
 * `day`'s grid. Returns the portion of `day` (in minutes from midnight)
 * that the activity actually occupies, capped at 24h.
 * @param {Date} start
 * @param {Date} end
 * @param {Date} day
 */
export function getIncomingSpillover(start, end, day) {
  if (!start || !end || end <= start) return null;
  const dayStart = new Date(day);
  dayStart.setHours(0, 0, 0, 0);
  if (start >= dayStart) return null; // starts on or after `day`, not a spillover
  const dayEnd = new Date(day);
  dayEnd.setHours(23, 59, 59, 999);
  if (end <= dayStart) return null; // already fully over before `day` even starts
  const occupiedEnd = end < dayEnd ? end : dayEnd;
  const spilloverEndMin = Math.max(0, Math.round((occupiedEnd - dayStart) / 60000));
  return { spilloverEndMin: Math.min(1440, spilloverEndMin) };
}
