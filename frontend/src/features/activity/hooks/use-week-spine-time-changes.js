import { useRef, useState } from "react";
import { createTimeChangeState, timeChangeReducer } from "../lib/week-spine-time-changes.js";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
import { overlapEntriesFromActivities } from "../lib/activity-mutation-logic.js";

const STAGED_DUPLICATE_PREFIX = "duplicate-draft:";
export function isStagedDuplicateId(id) {
  return typeof id === "string" && id.startsWith(STAGED_DUPLICATE_PREFIX);
}

const stripIdsFromMap = (map, idSet) => {
  if (!map || map.size === 0) return map;
  let changed = false;
  for (const id of idSet) {
    if (map.has(id)) { changed = true; break; }
  }
  if (!changed) return map;
  const copy = new Map(map);
  for (const id of idSet) copy.delete(id);
  return copy;
};

const stripIdsFromDayState = (state, idSet) => {
  if (!state) return { state, changed: false };
  const hadPending = [...idSet].some((id) => state.pending?.has(id));
  const hadPast = (state.past || []).some((map) => [...idSet].some((id) => map?.has(id)));
  const hadFuture = (state.future || []).some((map) => [...idSet].some((id) => map?.has(id)));
  if (!hadPending && !hadPast && !hadFuture) return { state, changed: false };
  const pending = stripIdsFromMap(state.pending, idSet);
  const past = pending.size === 0 && !hadPending ? (state.past || []).map((map) => stripIdsFromMap(map, idSet)).filter((map) => map.size > 0) : [];
  const future = pending.size === 0 && !hadPending ? (state.future || []).map((map) => stripIdsFromMap(map, idSet)).filter((map) => map.size > 0) : [];
  if (pending.size === 0 && past.length === 0 && future.length === 0) {
    return { state: null, changed: true };
  }
  return { state: { pending, past, future }, changed: true };
};

// Draft history belongs to the destination planner where an activity is placed.
export function useWeekSpineTimeChanges({ activities = [], onSaveTimes, onError, onDraftIdsRemoved = null }) {
  const [states, setStates] = useState({});
  const statesRef = useRef(states);
  const [dragPreview, setDragPreview] = useState(null);
  const [saving, setSaving] = useState({});
  const savingRef = useRef(new Set());
  const dispatch = (day, action) => {
    const current = statesRef.current[day] || createTimeChangeState();
    const next = timeChangeReducer(current, action);
    statesRef.current = { ...statesRef.current, [day]: next };
    setStates(statesRef.current);
    if (onDraftIdsRemoved && (action.type === "undo" || action.type === "discard")) {
      const removed = [...current.pending.keys()].filter((id) => !next.pending.has(id));
      if (removed.length > 0) onDraftIdsRemoved(removed);
    }
  };
  const pendingTimeChanges = new Map();
  Object.values(states).forEach(state => state.pending.forEach((value, id) => pendingTimeChanges.set(id, value)));
  const forDay = day => {
    const state = states[day] || createTimeChangeState();
    return {
      dragPreview, setDragPreview,
      pendingTimeChanges: state.pending,
      undoTimeChangeHistory: state.past, redoTimeChangeHistory: state.future,
      isSavingTimeChanges: Boolean(saving[day]),
      queueTimeChanges: (changes, targetDayKey = day) => {
        const ownerDay = targetDayKey || day;
        const movedIds = new Set(changes.map((change) => change.id));
        // A single activity can have one owner: cleanly remove its draft and history from all other days.
        const nextStates = { ...statesRef.current };
        let cleaned = false;
        for (const [otherDay, other] of Object.entries(nextStates)) {
          if (otherDay === ownerDay) continue;
          const result = stripIdsFromDayState(other, movedIds);
          if (!result.changed) continue;
          cleaned = true;
          if (result.state) nextStates[otherDay] = result.state;
          else delete nextStates[otherDay];
        }
        if (cleaned) statesRef.current = nextStates;
        dispatch(ownerDay, { type: "queue", changes });
      },
      undoTimeChange: () => { if (!savingRef.current.has(day)) dispatch(day, { type: "undo" }); },
      redoTimeChange: () => { if (!savingRef.current.has(day)) dispatch(day, { type: "redo" }); },
      discardPendingTimeChanges: () => { if (!savingRef.current.has(day)) dispatch(day, { type: "discard" }); },
      savePendingTimeChanges: async () => {
        if (savingRef.current.has(day)) return false;
        const submitted = new Map(statesRef.current[day]?.pending || []);
        if (!submitted.size) return true;
        savingRef.current.add(day); setSaving(current => ({ ...current, [day]: true }));
        try {
          if (!onSaveTimes) throw new Error("ไม่พบคำสั่งบันทึกกิจกรรม");
          const submittedChanges = [...submitted].map(([id, value]) => ({ id, ...value }));
          if (activities.length > 0) {
            const changesById = new Map(submittedChanges.map((change) => [change.id, change]));
            const realActivities = activities.filter((item) => !isStagedDuplicateId(item.id));
            const existingEntries = overlapEntriesFromActivities(realActivities);
            const candidateEntries = [
              ...existingEntries.map((entry) => {
                const change = changesById.get(entry.id);
                return change ? { ...entry, start: change.start, end: change.end } : entry;
              }),
              ...submittedChanges
                .filter((change) => isStagedDuplicateId(change.id))
                .map((change) => ({ id: change.id, start: change.start, end: change.end, isAllDay: false }))
            ];
            const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
            if (violation) throw new Error(formatScheduleConstraintError(violation, "บันทึกไม่ได้"));
          }
          const saved = await onSaveTimes(submittedChanges, { allowLockedDrafts: true });
          if (saved === false) throw new Error("บันทึกการปรับเวลาไม่สำเร็จ — กรุณาลองใหม่อีกครั้ง");
          dispatch(day, { type: "saved", submitted }); return true;
        } catch (error) { onError?.(error?.message || "บันทึกการปรับเวลาไม่สำเร็จ"); return false; }
        finally { savingRef.current.delete(day); setSaving(current => ({ ...current, [day]: false })); }
      }
    };
  };
  const removeDraftId = (targetId) => {
    const idSet = new Set([targetId]);
    let changed = false;
    const nextStates = { ...statesRef.current };
    for (const [dayKey, state] of Object.entries(nextStates)) {
      const result = stripIdsFromDayState(state, idSet);
      if (!result.changed) continue;
      if (result.state) nextStates[dayKey] = result.state;
      else delete nextStates[dayKey];
      changed = true;
    }
    if (changed) {
      statesRef.current = nextStates;
      setStates(nextStates);
    }
  };
  const isSavingAny = Object.values(saving).some(Boolean);

  const saveAllPendingChanges = async () => {
    const dayKeys = Object.entries(statesRef.current)
      .filter(([, state]) => state?.pending?.size > 0)
      .map(([dayKey]) => dayKey);
    if (dayKeys.length === 0) return true;
    if (savingRef.current.size > 0) return false;
    const submittedAll = new Map();
    for (const dayKey of dayKeys) {
      for (const [id, value] of statesRef.current[dayKey].pending.entries()) {
        submittedAll.set(id, value);
      }
      savingRef.current.add(dayKey);
    }
    setSaving((current) => {
      const next = { ...current };
      for (const dayKey of dayKeys) next[dayKey] = true;
      return next;
    });
    try {
      if (!onSaveTimes) throw new Error("ไม่พบคำสั่งบันทึกกิจกรรม");
      const submittedChanges = [...submittedAll].map(([id, value]) => ({ id, ...value }));
      if (activities.length > 0) {
        const changesById = new Map(submittedChanges.map((change) => [change.id, change]));
        const realActivities = activities.filter((item) => !isStagedDuplicateId(item.id));
        const existingEntries = overlapEntriesFromActivities(realActivities);
        const candidateEntries = [
          ...existingEntries.map((entry) => {
            const change = changesById.get(entry.id);
            return change ? { ...entry, start: change.start, end: change.end } : entry;
          }),
          ...submittedChanges
            .filter((change) => isStagedDuplicateId(change.id))
            .map((change) => ({ id: change.id, start: change.start, end: change.end, isAllDay: false }))
        ];
        const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
        if (violation) throw new Error(formatScheduleConstraintError(violation, "บันทึกไม่ได้"));
      }
      const saved = await onSaveTimes(submittedChanges, { allowLockedDrafts: true });
      if (saved === false) throw new Error("บันทึกการปรับเวลาไม่สำเร็จ — กรุณาลองใหม่อีกครั้ง");
      for (const dayKey of dayKeys) {
        dispatch(dayKey, { type: "saved", submitted: submittedAll });
      }
      return true;
    } catch (error) {
      onError?.(error?.message || "บันทึกการปรับเวลาไม่สำเร็จ");
      return false;
    } finally {
      for (const dayKey of dayKeys) savingRef.current.delete(dayKey);
      setSaving((current) => {
        const next = { ...current };
        for (const dayKey of dayKeys) next[dayKey] = false;
        return next;
      });
    }
  };

  const discardAllPendingChanges = () => {
    if (savingRef.current.size > 0) return;
    const dayKeys = Object.entries(statesRef.current)
      .filter(([, state]) => state?.pending?.size > 0)
      .map(([dayKey]) => dayKey);
    for (const dayKey of dayKeys) {
      dispatch(dayKey, { type: "discard" });
    }
  };

  return {
    pendingTimeChanges,
    dragPreview,
    setDragPreview,
    forDay,
    removeDraftId,
    isSavingAny,
    saveAllPendingChanges,
    discardAllPendingChanges
  };
}
