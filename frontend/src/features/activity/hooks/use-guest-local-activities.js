import { useCallback, useEffect, useState } from "react";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  hasActivityBuffer,
  normalizeActivityBuffer
} from "../../../domains/schedule/activity-buffer.js";
import { expandSharedActivityEvents } from "../lib/activity-share-utils.js";
import { expandRepeatOccurrences, MAX_REPEAT_OCCURRENCES } from "../lib/rrule-utils.js";
import {
  activitySaveCandidateEntries,
  nextActivityCopySummary,
  overlapEntriesFromActivities
} from "../lib/activity-mutation-logic.js";
import {
  detectScheduleConstraintDetail,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";

const STORAGE_KEYS = {
  enabled: "times-guest-mode-enabled:v1",
  activities: "times-guest-activities:v1",
  categories: "times-guest-categories:v1",
  categoryMap: "times-guest-category-map:v1",
  tagMap: "times-guest-tag-map:v1",
  sheetMap: "times-guest-sheet-map:v1",
  bufferMap: "times-guest-buffer-map:v1",
  locked: "times-guest-locked:v1"
};

const DEFAULT_GUEST_CATEGORIES = [
  { id: "work", name: "งาน", color: "#2f5bd8" },
  { id: "personal", name: "ส่วนตัว", color: "#237b4b" },
  { id: "health", name: "สุขภาพ", color: "#d84315" },
  { id: "learning", name: "เรียนรู้", color: "#6a1b9a" }
];

function readJsonStorage(key, fallback) {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeJsonStorage(key, value) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function generateLocalId(prefix = "local") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatUtcInstanceSuffix(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}` +
    `${pad(date.getUTCMonth() + 1)}` +
    `${pad(date.getUTCDate())}T` +
    `${pad(date.getUTCHours())}` +
    `${pad(date.getUTCMinutes())}` +
    `${pad(date.getUTCSeconds())}Z`
  );
}

function parseEventDate(boundary) {
  if (!boundary) return null;
  if (boundary.dateTime) {
    const d = new Date(boundary.dateTime);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (boundary.date) {
    const [y, m, d] = String(boundary.date).split("-").map(Number);
    if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
    return new Date(y, m - 1, d, 0, 0, 0, 0);
  }
  return null;
}

function toDateInputLocal(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function shiftDatePreservingClock(isoString, targetDateStr) {
  const prev = new Date(isoString);
  if (Number.isNaN(prev.getTime())) return isoString;
  const [y, m, d] = String(targetDateStr || "").split("-").map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return isoString;
  const next = new Date(prev);
  next.setFullYear(y, m - 1, d);
  return next.toISOString();
}

function shiftDateByDays(isoString, deltaDays) {
  const prev = new Date(isoString);
  if (Number.isNaN(prev.getTime())) return isoString;
  const next = new Date(prev);
  next.setDate(next.getDate() + deltaDays);
  return next.toISOString();
}

function buildBufferEntry(buffer, summary, startBoundary, endBoundary) {
  const normalized = normalizeActivityBuffer(buffer);
  if (!hasActivityBuffer(normalized)) return null;
  return {
    ...normalized,
    activityTitle: String(summary || "").trim().slice(0, 200),
    activityStart: startBoundary?.dateTime || null,
    activityEnd: endBoundary?.dateTime || null
  };
}

export function readInitialGuestModeEnabled() {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEYS.enabled) === "1";
  } catch {
    return false;
  }
}

export function persistGuestModeEnabled(enabled) {
  if (typeof window === "undefined") return;
  try {
    if (enabled) window.localStorage.setItem(STORAGE_KEYS.enabled, "1");
    else window.localStorage.removeItem(STORAGE_KEYS.enabled);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Browser-local Activity Mode store for users who choose to use T.i.M.E.S.
 * without signing in. Mirrors the AccountApp Activity workspace contract
 * (including local recurring series expansion and activity buffers) while
 * keeping all state in localStorage (zero backend/auth calls).
 */
export function useGuestLocalActivities() {
  const [activities, setActivities] = useState(() => {
    const saved = readJsonStorage(STORAGE_KEYS.activities, []);
    return Array.isArray(saved) ? saved : [];
  });
  const [categories, setCategories] = useState(() => {
    const saved = readJsonStorage(STORAGE_KEYS.categories, null);
    return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_GUEST_CATEGORIES;
  });
  const [activityCategoryMap, setActivityCategoryMap] = useState(() => {
    const saved = readJsonStorage(STORAGE_KEYS.categoryMap, {});
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  });
  const [activityTagMap, setActivityTagMap] = useState(() => {
    const saved = readJsonStorage(STORAGE_KEYS.tagMap, {});
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  });
  const [activitySheetMap, setActivitySheetMap] = useState(() => {
    const saved = readJsonStorage(STORAGE_KEYS.sheetMap, {});
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  });
  const [activityBufferMap, setActivityBufferMap] = useState(() => {
    const saved = readJsonStorage(STORAGE_KEYS.bufferMap, {});
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  });
  const [lockedActivities, setLockedActivities] = useState(() => {
    const saved = readJsonStorage(STORAGE_KEYS.locked, {});
    return saved && typeof saved === "object" && !Array.isArray(saved) ? saved : {};
  });

  useEffect(() => writeJsonStorage(STORAGE_KEYS.activities, activities), [activities]);
  useEffect(() => writeJsonStorage(STORAGE_KEYS.categories, categories), [categories]);
  useEffect(() => writeJsonStorage(STORAGE_KEYS.categoryMap, activityCategoryMap), [activityCategoryMap]);
  useEffect(() => writeJsonStorage(STORAGE_KEYS.tagMap, activityTagMap), [activityTagMap]);
  useEffect(() => writeJsonStorage(STORAGE_KEYS.sheetMap, activitySheetMap), [activitySheetMap]);
  useEffect(() => writeJsonStorage(STORAGE_KEYS.bufferMap, activityBufferMap), [activityBufferMap]);
  useEffect(() => writeJsonStorage(STORAGE_KEYS.locked, lockedActivities), [lockedActivities]);

  const applyMetadataForKey = useCallback((normalizedId, { categoryId, tags, sheets, buffer, summary, start, end }) => {
    setActivityCategoryMap((prev) => {
      const next = { ...prev };
      if (categoryId) next[normalizedId] = categoryId;
      else delete next[normalizedId];
      return next;
    });

    if (Array.isArray(tags)) {
      setActivityTagMap((prev) => ({ ...prev, [normalizedId]: tags }));
    }
    if (Array.isArray(sheets)) {
      setActivitySheetMap((prev) => ({ ...prev, [normalizedId]: sheets }));
    }
    if (buffer !== undefined) {
      const entry = buildBufferEntry(buffer, summary, start, end);
      setActivityBufferMap((prev) => {
        const next = { ...prev };
        if (entry) next[normalizedId] = entry;
        else delete next[normalizedId];
        return next;
      });
    }
  }, []);

  const saveActivity = useCallback(async ({
    activityBody,
    categoryId = null,
    tags = null,
    sheets = null,
    buffer = undefined,
    existingId = null
  }) => {
    const summary = String(activityBody?.summary || "").trim() || "(ไม่มีชื่อกิจกรรม)";
    const description = typeof activityBody?.description === "string" ? activityBody.description : "";
    const hasExplicitLocation = typeof activityBody?.location === "string";
    const existingItem = existingId
      ? activities.find((item) => item.id === existingId || item.recurringEventId === existingId)
      : null;
    const location = hasExplicitLocation
      ? activityBody.location
      : (typeof existingItem?.location === "string" ? existingItem.location : "");
    const recurrence = Array.isArray(activityBody?.recurrence)
      ? activityBody.recurrence.filter((line) => typeof line === "string" && line.trim())
      : [];
    const isAllDay = Boolean(activityBody?.start?.date && !activityBody?.start?.dateTime);
    const startDate = parseEventDate(activityBody?.start);
    const endDate = parseEventDate(activityBody?.end);

    const existingMatchesSeries = Boolean(
      existingId &&
      activities.some((item) => item.recurringEventId === existingId || item.id === existingId && item.recurringEventId === existingId)
    );

    if (recurrence.length > 0 && startDate && endDate) {
      const occurrences = expandRepeatOccurrences(recurrence, startDate, endDate, MAX_REPEAT_OCCURRENCES);
      if (occurrences.length >= 2) {
        const seriesId = existingId ? normalizeActivityId(existingId) : generateLocalId("local_series");
        const normalizedSeriesId = normalizeActivityId(seriesId);

        const nextSeriesEvents = occurrences.map((occ) => {
          const instanceId = `${seriesId}_${formatUtcInstanceSuffix(occ.start)}`;
          const occStart = isAllDay
            ? { date: toDateInputLocal(occ.start) }
            : { dateTime: occ.start.toISOString() };
          const occEnd = isAllDay
            ? { date: toDateInputLocal(occ.end) }
            : { dateTime: occ.end.toISOString() };
          return {
            id: instanceId,
            recurringEventId: seriesId,
            recurrence,
            summary,
            description,
            location,
            start: occStart,
            end: occEnd
          };
        });

        setActivities((prev) => {
          const filtered = prev.filter((item) => {
            if (item.recurringEventId === seriesId || item.id === seriesId) return false;
            if (existingId && item.id === existingId) return false;
            return true;
          });
          return [...filtered, ...nextSeriesEvents];
        });

        applyMetadataForKey(normalizedSeriesId, {
          categoryId,
          tags,
          sheets,
          buffer,
          summary,
          start: nextSeriesEvents[0].start,
          end: nextSeriesEvents[0].end
        });

        return nextSeriesEvents[0];
      }
    }

    const id = existingMatchesSeries
      ? normalizeActivityId(existingId)
      : (existingId || generateLocalId("local_act"));
    const normalizedId = normalizeActivityId(id);
    const nextEvent = {
      id,
      summary,
      description,
      location,
      start: activityBody?.start,
      end: activityBody?.end
    };

    setActivities((prev) => {
      if (existingMatchesSeries) {
        const withoutSeries = prev.filter(
          (item) => item.recurringEventId !== existingId && item.id !== existingId
        );
        return [...withoutSeries, nextEvent];
      }
      const idx = prev.findIndex((item) => item.id === id);
      if (idx >= 0) {
        const copy = [...prev];
        const preservedRecurring = copy[idx]?.recurringEventId
          ? {
              recurringEventId: copy[idx].recurringEventId,
              ...(copy[idx].recurrence ? { recurrence: copy[idx].recurrence } : {})
            }
          : {};
        copy[idx] = { ...copy[idx], ...nextEvent, ...preservedRecurring };
        return copy;
      }
      return [...prev, nextEvent];
    });

    applyMetadataForKey(normalizedId, {
      categoryId,
      tags,
      sheets,
      buffer,
      summary,
      start: nextEvent.start,
      end: nextEvent.end
    });

    return nextEvent;
  }, [activities, applyMetadataForKey]);

  const saveTimes = useCallback(async (activityId, startDate, endDate) => {
    if (!activityId || !(startDate instanceof Date) || !(endDate instanceof Date)) return false;
    setActivities((prev) =>
      prev.map((item) => {
        if (item.id !== activityId) return item;
        return {
          ...item,
          start: { ...(item.start || {}), dateTime: startDate.toISOString(), date: undefined },
          end: { ...(item.end || {}), dateTime: endDate.toISOString(), date: undefined }
        };
      })
    );
    const normalizedId = normalizeActivityId(activityId);
    setActivityBufferMap((prev) => {
      if (!prev[normalizedId]) return prev;
      return {
        ...prev,
        [normalizedId]: {
          ...prev[normalizedId],
          activityStart: startDate.toISOString(),
          activityEnd: endDate.toISOString()
        }
      };
    });
    return true;
  }, []);

  const cleanupMetadataKeys = useCallback((normalizedIds) => {
    const idSet = new Set(normalizedIds.filter(Boolean));
    if (idSet.size === 0) return;
    const strip = (prev) => {
      let changed = false;
      const next = { ...prev };
      for (const id of idSet) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    };
    setActivityCategoryMap(strip);
    setActivityTagMap(strip);
    setActivitySheetMap(strip);
    setActivityBufferMap(strip);
    setLockedActivities(strip);
  }, []);

  const deleteActivity = useCallback(async (activityId) => {
    if (!activityId) return;
    const target = activities.find((item) => item.id === activityId);
    const seriesId = target?.recurringEventId || null;
    const remainingInSeries = seriesId
      ? activities.filter((item) => item.id !== activityId && item.recurringEventId === seriesId).length
      : 0;

    setActivities((prev) => prev.filter((item) => item.id !== activityId));

    // Only clean up shared series metadata when the last occurrence is removed.
    if (!seriesId || remainingInSeries === 0) {
      cleanupMetadataKeys([normalizeActivityId(activityId), seriesId ? normalizeActivityId(seriesId) : null]);
    }
  }, [activities, cleanupMetadataKeys]);

  const deleteSeries = useCallback(async (recurringEventId) => {
    if (!recurringEventId) return;
    const seriesItems = activities.filter(
      (item) => item.recurringEventId === recurringEventId || item.id === recurringEventId
    );
    const normalizedIds = [
      normalizeActivityId(recurringEventId),
      ...seriesItems.map((item) => normalizeActivityId(item.id))
    ];
    if (normalizedIds.some((id) => lockedActivities[id])) {
      throw new Error("บางกิจกรรมในชุดนี้ถูกล็อกไว้ — ปลดล็อกทั้งหมดก่อนลบทั้งชุด");
    }
    setActivities((prev) =>
      prev.filter((item) => item.recurringEventId !== recurringEventId && item.id !== recurringEventId)
    );
    cleanupMetadataKeys(normalizedIds);
  }, [activities, lockedActivities, cleanupMetadataKeys]);

  const fetchSeriesCount = useCallback(async (recurringEventId) => {
    if (!recurringEventId) return null;
    const count = activities.filter(
      (item) => item.recurringEventId === recurringEventId || item.id === recurringEventId
    ).length;
    return count > 0 ? count : null;
  }, [activities]);

  const getSeriesMaster = useCallback((activity) => {
    const seriesId =
      activity?.recurringEventId ||
      (Array.isArray(activity?.recurrence) && activity.recurrence.length > 0 ? activity.id : null);
    if (!seriesId) return null;
    const members = activities
      .filter((item) => item.recurringEventId === seriesId || item.id === seriesId)
      .sort((a, b) => {
        const da = parseEventDate(a.start)?.getTime() ?? 0;
        const db = parseEventDate(b.start)?.getTime() ?? 0;
        return da - db;
      });
    const first = members[0] || activity;
    return {
      ...first,
      id: seriesId,
      recurringEventId: seriesId,
      recurrence: first.recurrence || activity?.recurrence || []
    };
  }, [activities]);

  const quickUpdateSeries = useCallback(async (recurringEventId, {
    summary = undefined,
    nextStart = null,
    nextEnd = null,
    moveToDateStr = null,
    referenceStart = null
  } = {}) => {
    if (!recurringEventId) return false;
    const normalizedSeriesId = normalizeActivityId(recurringEventId);
    if (lockedActivities[normalizedSeriesId]) {
      throw new Error("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข");
    }

    let dayDelta = 0;
    if (moveToDateStr) {
      const refDate = referenceStart instanceof Date
        ? referenceStart
        : parseEventDate(
            activities.find((item) => item.recurringEventId === recurringEventId || item.id === recurringEventId)?.start
          );
      const [ty, tm, td] = String(moveToDateStr).split("-").map(Number);
      if (refDate && Number.isFinite(ty) && Number.isFinite(tm) && Number.isFinite(td)) {
        const refDay = new Date(refDate.getFullYear(), refDate.getMonth(), refDate.getDate());
        const targetDay = new Date(ty, tm - 1, td);
        dayDelta = Math.round((targetDay.getTime() - refDay.getTime()) / 86400000);
      }
    }

    const durationMs = nextStart instanceof Date && nextEnd instanceof Date && nextEnd > nextStart
      ? nextEnd.getTime() - nextStart.getTime()
      : null;

    setActivities((prev) =>
      prev.map((item) => {
        if (item.recurringEventId !== recurringEventId && item.id !== recurringEventId) return item;
        const updated = { ...item };
        if (typeof summary === "string" && summary.trim()) {
          updated.summary = summary.trim();
        }
        if (nextStart instanceof Date && durationMs !== null && item.start?.dateTime) {
          const itemStart = new Date(item.start.dateTime);
          if (!Number.isNaN(itemStart.getTime())) {
            itemStart.setHours(
              nextStart.getHours(),
              nextStart.getMinutes(),
              nextStart.getSeconds(),
              0
            );
            const itemEnd = new Date(itemStart.getTime() + durationMs);
            updated.start = { ...item.start, dateTime: itemStart.toISOString() };
            updated.end = { ...item.end, dateTime: itemEnd.toISOString() };
          }
        }
        if (dayDelta !== 0) {
          if (updated.start?.date && !updated.start?.dateTime) {
            const s = parseEventDate(updated.start);
            const e = parseEventDate(updated.end);
            if (s && e) {
              s.setDate(s.getDate() + dayDelta);
              e.setDate(e.getDate() + dayDelta);
              updated.start = { date: toDateInputLocal(s) };
              updated.end = { date: toDateInputLocal(e) };
            }
          } else if (updated.start?.dateTime && updated.end?.dateTime) {
            updated.start = { ...updated.start, dateTime: shiftDateByDays(updated.start.dateTime, dayDelta) };
            updated.end = { ...updated.end, dateTime: shiftDateByDays(updated.end.dateTime, dayDelta) };
          }
        }
        return updated;
      })
    );

    return true;
  }, [activities, lockedActivities]);

  const duplicateActivity = useCallback(async (activity, timeOverride = null, options = {}) => {
    if (!activity) return null;
    const oldNorm = activity.id ? normalizeActivityId(activity.id) : "";
    if (oldNorm && lockedActivities[oldNorm]) {
      throw new Error("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนทำสำเนา");
    }
    if (Boolean(activity.start?.date && !activity.start?.dateTime)) {
      throw new Error("ไม่รองรับการทำสำเนากิจกรรมทั้งวัน");
    }
    const baseActivities = Array.isArray(options?.referenceActivities) ? options.referenceActivities : activities;
    const nextStart = timeOverride?.start || activity.start;
    const nextEnd = timeOverride?.end || activity.end;
    const summary = typeof options?.summaryOverride === "string" && options.summaryOverride.trim()
      ? options.summaryOverride.trim()
      : nextActivityCopySummary(baseActivities, activity.summary);
    const candidateBody = {
      summary,
      start: nextStart,
      end: nextEnd
    };
    const existingEntries = overlapEntriesFromActivities(baseActivities);
    const candidateEntries = activitySaveCandidateEntries({
      activities: baseActivities,
      existingId: null,
      activityBody: candidateBody
    });
    const duplicateViolation = detectScheduleConstraintDetail(existingEntries, candidateEntries);
    if (duplicateViolation) {
      throw new Error(formatScheduleConstraintError(duplicateViolation, "ทำสำเนาไม่ได้"));
    }
    const newId = generateLocalId("local_act");
    const copy = {
      id: newId,
      summary,
      description: typeof activity.description === "string" ? activity.description : "",
      location: typeof activity.location === "string" ? activity.location : "",
      start: nextStart,
      end: nextEnd
    };
    const newNorm = normalizeActivityId(newId);
    setActivities((prev) => [...prev, copy]);
    const sourceCategoryId = (oldNorm && activityCategoryMap[oldNorm]) || activity.categoryId || null;
    if (sourceCategoryId) {
      setActivityCategoryMap((prev) => ({ ...prev, [newNorm]: sourceCategoryId }));
    }
    const sourceTags = (oldNorm && activityTagMap[oldNorm]?.length) ? activityTagMap[oldNorm] : activity.tags;
    if (Array.isArray(sourceTags) && sourceTags.length) {
      setActivityTagMap((prev) => ({ ...prev, [newNorm]: [...sourceTags] }));
    }
    if (oldNorm && activitySheetMap[oldNorm]?.length) {
      setActivitySheetMap((prev) => ({
        ...prev,
        [newNorm]: activitySheetMap[oldNorm].map((sheet) => ({ ...sheet }))
      }));
    }
    if (oldNorm && activityBufferMap[oldNorm]) {
      setActivityBufferMap((prev) => ({
        ...prev,
        [newNorm]: {
          ...activityBufferMap[oldNorm],
          activityTitle: copy.summary
        }
      }));
    }
    return copy;
  }, [activities, lockedActivities, activityCategoryMap, activityTagMap, activitySheetMap, activityBufferMap]);

  const moveActivityToDay = useCallback(async (activityOrId, targetDateStr) => {
    const targetId = typeof activityOrId === "string" ? activityOrId : activityOrId?.id;
    if (!targetId || !targetDateStr) return false;
    if (lockedActivities[normalizeActivityId(targetId)]) return false;
    setActivities((prev) =>
      prev.map((item) => {
        if (item.id !== targetId) return item;
        if (item.start?.date && !item.start?.dateTime) {
          const [y, m, d] = targetDateStr.split("-").map(Number);
          const nextEnd = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
          return {
            ...item,
            start: { date: targetDateStr },
            end: { date: nextEnd }
          };
        }
        const startMs = Date.parse(item.start?.dateTime || "");
        const endMs = Date.parse(item.end?.dateTime || "");
        const durationMs = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
          ? endMs - startMs
          : 60 * 60 * 1000;
        const nextStartIso = shiftDatePreservingClock(item.start?.dateTime, targetDateStr);
        const nextEndIso = new Date(Date.parse(nextStartIso) + durationMs).toISOString();
        return {
          ...item,
          start: { ...(item.start || {}), dateTime: nextStartIso },
          end: { ...(item.end || {}), dateTime: nextEndIso }
        };
      })
    );
    return true;
  }, [lockedActivities]);

  const assignCategory = useCallback(async (normalizedId, categoryId) => {
    if (!normalizedId) return;
    setActivityCategoryMap((prev) => {
      const next = { ...prev };
      if (categoryId) next[normalizedId] = categoryId;
      else delete next[normalizedId];
      return next;
    });
  }, []);

  const toggleLock = useCallback(async (normalizedId, nextLocked) => {
    if (!normalizedId) return;
    setLockedActivities((prev) => {
      const next = { ...prev };
      if (nextLocked) next[normalizedId] = true;
      else delete next[normalizedId];
      return next;
    });
  }, []);

  const setTags = useCallback(async (normalizedId, tags) => {
    if (!normalizedId) return;
    setActivityTagMap((prev) => ({ ...prev, [normalizedId]: Array.isArray(tags) ? tags : [] }));
  }, []);

  const setSheets = useCallback(async (activityId, sheets) => {
    if (!activityId) return;
    const cleanSheets = Array.isArray(sheets) ? sheets : [];
    const normalizedId = normalizeActivityId(activityId);
    setActivitySheetMap((prev) => ({
      ...prev,
      [activityId]: cleanSheets,
      ...(normalizedId && normalizedId !== activityId ? { [normalizedId]: cleanSheets } : {})
    }));
  }, []);

  const setLocation = useCallback(async (activity, nextLocation) => {
    if (!activity?.id) return false;
    const trimmed = String(nextLocation || "").trim();
    setActivities((prev) =>
      prev.map((item) => (item.id === activity.id ? { ...item, location: trimmed } : item))
    );
    return true;
  }, []);

  const quickRename = useCallback(async (activity, nextTitle) => {
    const trimmed = String(nextTitle || "").trim();
    if (!activity?.id || !trimmed) return false;
    setActivities((prev) =>
      prev.map((item) => (item.id === activity.id ? { ...item, summary: trimmed } : item))
    );
    return true;
  }, []);

  const createCategory = useCallback(async (nameOrPayload, colorArg) => {
    const rawName = typeof nameOrPayload === "string" ? nameOrPayload : nameOrPayload?.name;
    const rawColor = typeof nameOrPayload === "string" ? colorArg : nameOrPayload?.color;
    const trimmed = String(rawName || "").trim();
    if (!trimmed) {
      throw new Error("กรุณาตั้งชื่อหมวดหมู่");
    }
    const duplicate = categories.find(
      (cat) => cat.name.trim().toLowerCase() === trimmed.toLowerCase()
    );
    if (duplicate) {
      throw new Error(`มีหมวดหมู่ "${duplicate.name}" อยู่แล้ว`);
    }
    const created = {
      id: generateLocalId("cat"),
      name: trimmed,
      color: rawColor || "#2f5bd8"
    };
    setCategories((prev) => [...prev, created]);
    return created;
  }, [categories]);

  const updateCategoryColor = useCallback(async (categoryId, color) => {
    setCategories((prev) =>
      prev.map((cat) => (cat.id === categoryId ? { ...cat, color } : cat))
    );
  }, []);

  const deleteCategory = useCallback(async (categoryId) => {
    setCategories((prev) => prev.filter((cat) => cat.id !== categoryId));
    setActivityCategoryMap((prev) => {
      const next = {};
      for (const [k, v] of Object.entries(prev)) {
        if (v !== categoryId) next[k] = v;
      }
      return next;
    });
  }, []);

  const importSharedActivity = useCallback((share) => {
    const expanded = expandSharedActivityEvents(share);
    if (!expanded || expanded.length === 0) return [];
    const batchPrefix = generateLocalId("local_shared");
    const savedList = expanded.map((ev, idx) => {
      const occStart = parseEventDate(ev.start);
      const id = expanded.length === 1
        ? batchPrefix
        : `${batchPrefix}_${occStart ? formatUtcInstanceSuffix(occStart) : idx}`;
      return {
        ...ev,
        id,
        recurringEventId: expanded.length > 1 ? batchPrefix : undefined
      };
    });
    setActivities((prev) => [...prev, ...savedList]);
    const sharedLinks = Array.isArray(share?.links)
      ? share.links.filter((item) => item && typeof item.url === "string" && /^https?:\/\//i.test(item.url))
      : [];
    if (sharedLinks.length > 0) {
      const normKey = normalizeActivityId(batchPrefix);
      setActivitySheetMap((prev) => ({
        ...prev,
        [normKey]: sharedLinks.map((item) => ({ url: item.url, title: item.title || item.url }))
      }));
    }
    const sharedCatName = typeof share?.category?.name === "string" ? share.category.name.trim() : "";
    if (sharedCatName) {
      const sharedCatColor = /^#[0-9a-fA-F]{6}$/.test(String(share?.category?.color || ""))
        ? share.category.color
        : "#2f5bd8";
      const existingCat = categories.find(
        (cat) => cat.name.trim().toLowerCase() === sharedCatName.toLowerCase()
      );
      const targetCatId = existingCat ? existingCat.id : generateLocalId("cat");
      if (!existingCat) {
        setCategories((prev) => {
          if (prev.some((cat) => cat.name.trim().toLowerCase() === sharedCatName.toLowerCase())) {
            return prev;
          }
          return [...prev, { id: targetCatId, name: sharedCatName, color: sharedCatColor }];
        });
      }
      const normKey = normalizeActivityId(batchPrefix);
      setActivityCategoryMap((prev) => ({ ...prev, [normKey]: targetCatId }));
    }
    return savedList;
  }, [categories]);

  const restoreBackup = useCallback((backup) => {
    if (!backup || !Array.isArray(backup.activities)) return;
    setActivities(backup.activities);
    if (Array.isArray(backup.categories) && backup.categories.length > 0) {
      setCategories(backup.categories);
    }
    setActivityCategoryMap(backup.activityCategoryMap || {});
    setActivityTagMap(backup.activityTagMap || {});
    setActivitySheetMap(backup.activitySheetMap || {});
    setActivityBufferMap(backup.activityBufferMap || {});
    setLockedActivities(backup.lockedActivities || {});
  }, []);

  const clearAllGuestData = useCallback(() => {
    setActivities([]);
    setActivityCategoryMap({});
    setActivityTagMap({});
    setActivitySheetMap({});
    setActivityBufferMap({});
    setLockedActivities({});
  }, []);

  return {
    activities,
    categories,
    activityCategoryMap,
    activityTagMap,
    activitySheetMap,
    activityBufferMap,
    lockedActivities,
    saveActivity,
    saveTimes,
    deleteActivity,
    deleteSeries,
    fetchSeriesCount,
    getSeriesMaster,
    quickUpdateSeries,
    duplicateActivity,
    moveActivityToDay,
    assignCategory,
    toggleLock,
    setTags,
    setSheets,
    setLocation,
    quickRename,
    createCategory,
    updateCategoryColor,
    deleteCategory,
    importSharedActivity,
    restoreBackup,
    clearAllGuestData
  };
}
