import { useRef, useState } from "react";
import { createTimeChangeState, timeChangeReducer } from "../lib/week-spine-time-changes.js";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../shared/lib/timeline-layout.js";
import { overlapEntriesFromActivities } from "../lib/activity-mutation-logic.js";

const STAGED_DUPLICATE_PREFIX = "duplicate-draft:";
export function isStagedDuplicateId(id) {
  return typeof id === "string" && id.startsWith(STAGED_DUPLICATE_PREFIX);
}

// Draft history belongs to the planner where a gesture began, including cross-day moves.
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
      queueTimeChanges: changes => {
        // A single activity can have one owner: move its draft to this planner.
        for (const change of changes) for (const [otherDay, other] of Object.entries(statesRef.current)) {
          if (otherDay !== day && other.pending.has(change.id)) {
            const pending = new Map(other.pending); pending.delete(change.id);
            statesRef.current = { ...statesRef.current, [otherDay]: { pending, past: [], future: [] } };
          }
        }
        dispatch(day, { type: "queue", changes });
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
    let changed = false;
    const nextStates = { ...statesRef.current };
    for (const [dayKey, state] of Object.entries(nextStates)) {
      if (!state?.pending?.has(targetId)) continue;
      const pending = new Map(state.pending);
      pending.delete(targetId);
      const cleanMap = (map) => {
        if (!map?.has(targetId)) return map;
        const copy = new Map(map);
        copy.delete(targetId);
        return copy;
      };
      nextStates[dayKey] = {
        pending,
        past: (state.past || []).map(cleanMap),
        future: (state.future || []).map(cleanMap)
      };
      changed = true;
    }
    if (changed) {
      statesRef.current = nextStates;
      setStates(nextStates);
    }
  };
  return { pendingTimeChanges, dragPreview, setDragPreview, forDay, removeDraftId };
}
