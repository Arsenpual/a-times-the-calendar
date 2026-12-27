import { useEffect, useMemo, useState } from "react";
import { activityDate, isSameDay } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import { applyTimeDraft } from "../lib/planner-time-draft.js";
import { isStagedDuplicateId, useWeekSpineTimeChanges } from "./use-week-spine-time-changes.js";
import { toWeekTabKey } from "../components/week-view-tabs.jsx";
import {
  detectScheduleConstraintViolation,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
import {
  nextActivityCopySummary,
  overlapEntriesFromActivities
} from "../lib/activity-mutation-logic.js";

export function useWeekSpineStagedActions({
  activities,
  categories,
  activityCategoryMap,
  activityTagMap,
  activitySheetMap,
  lockedActivities,
  activityArchive,
  restoreArchivedActivity,
  reorderArchivedActivity,
  archiveActivity,
  onRestoreArchivedActivity,
  onSaveReplacementDraft,
  onDuplicateActivity,
  onSaveTimes,
  onEditActivity,
  onMoveActivityToDay,
  onQuickUpdateSeries,
  onOpenOverviewWeekView,
  onSelectDayDate,
  onSelectViewMode,
  stagedReplacementDrafts,
  onClearStagedReplacementDraft,
  showInteractionWarning,
  viewMode,
  activeWeekTabKey,
  updateOpenPlannerDays,
  setOpenPlannerDays,
  pendingScrollPlannerDayRef,
  setOpenWeekTabKeys,
  selectDay,
  clearSelection,
  setContextMenu,
  setPendingQuickMove,
  summaryActivitiesRef
}) {
  const getSummaryActivities = () => summaryActivitiesRef.current || [];

  const resolveArchiveDurationMinutes = (item) => {
    const rawStart = item?.start ? new Date(item.start) : null;
    const rawEnd = item?.end ? new Date(item.end) : null;
    if (rawStart && rawEnd && !Number.isNaN(rawStart.getTime()) && !Number.isNaN(rawEnd.getTime()) && rawEnd > rawStart) {
      return Math.max(15, Math.min(1440, Math.round((rawEnd.getTime() - rawStart.getTime()) / 60000)));
    }
    return 60;
  };

  const [stagedDuplicates, setStagedDuplicates] = useState(() => new Map());
  const [stagedMovedActivities, setStagedMovedActivities] = useState(() => new Map());
  const [savingStagedDuplicateIds, setSavingStagedDuplicateIds] = useState(() => new Set());
  useEffect(() => {
    if (!Array.isArray(stagedReplacementDrafts) || stagedReplacementDrafts.length === 0) return;
    setStagedDuplicates((current) => {
      const next = new Map(current);
      let changed = false;
      for (const draft of stagedReplacementDrafts) {
        if (!draft?.id || next.has(draft.id)) continue;
        next.set(draft.id, draft);
        changed = true;
      }
      return changed ? next : current;
    });
    for (const draft of stagedReplacementDrafts) {
      if (draft?.id) onClearStagedReplacementDraft?.(draft.id);
    }
  }, [stagedReplacementDrafts, onClearStagedReplacementDraft]);
  const effectiveActivities = useMemo(() => {
    if (stagedDuplicates.size === 0 && stagedMovedActivities.size === 0) return activities;
    const existingIds = new Set(activities.map((item) => item.id));
    const extraMoved = [];
    for (const [id, entry] of stagedMovedActivities.entries()) {
      if (!existingIds.has(id) && entry?.activity) extraMoved.push(entry.activity);
    }
    return [...activities, ...extraMoved, ...stagedDuplicates.values()];
  }, [activities, stagedDuplicates, stagedMovedActivities]);
  const effectiveCategoryMap = useMemo(() => {
    if (stagedDuplicates.size === 0 && stagedMovedActivities.size === 0) return activityCategoryMap;
    const next = { ...activityCategoryMap };
    for (const [id, entry] of stagedMovedActivities.entries()) {
      const normId = normalizeActivityId(id);
      if (entry?.categoryId && !next[normId]) next[normId] = entry.categoryId;
    }
    for (const dup of stagedDuplicates.values()) {
      if (dup.categoryId) next[dup.id] = dup.categoryId;
    }
    return next;
  }, [activityCategoryMap, stagedDuplicates, stagedMovedActivities]);
  const effectiveTagMap = useMemo(() => {
    if (stagedDuplicates.size === 0 && stagedMovedActivities.size === 0) return activityTagMap;
    const next = { ...(activityTagMap || {}) };
    for (const [id, entry] of stagedMovedActivities.entries()) {
      const normId = normalizeActivityId(id);
      if (entry?.tags?.length && !next[normId]?.length) next[normId] = entry.tags;
    }
    for (const dup of stagedDuplicates.values()) {
      if (dup.tags?.length) next[dup.id] = dup.tags;
    }
    return next;
  }, [activityTagMap, stagedDuplicates, stagedMovedActivities]);

  const discardStagedMovedActivities = (ids) => {
    if (!ids?.length) return;
    setStagedMovedActivities((current) => {
      let changed = false;
      const next = new Map(current);
      for (const id of ids) {
        if (next.delete(id)) changed = true;
      }
      return changed ? next : current;
    });
  };

  const discardStagedDuplicate = (draftId) => {
    setStagedDuplicates((current) => {
      if (!current.has(draftId)) return current;
      const next = new Map(current);
      next.delete(draftId);
      return next;
    });
  };

  const saveStagedDuplicate = async (draftId, overrideTimes = null, options = {}) => {
    const dup = stagedDuplicates.get(draftId);
    if (!dup || savingStagedDuplicateIds.has(draftId)) return false;
    if (dup.isStagedArchiveCopy && !onRestoreArchivedActivity) {
      showInteractionWarning("ไม่พบคำสั่งบันทึกสำเนากิจกรรม");
      return false;
    }
    if (dup.isStagedReplacement && !onSaveReplacementDraft) {
      showInteractionWarning("ไม่พบคำสั่งบันทึกชุดกิจกรรมสำรอง");
      return false;
    }
    if (!dup.isStagedArchive && !dup.isStagedArchiveCopy && !dup.isStagedReplacement && !onDuplicateActivity) {
      showInteractionWarning("ไม่พบคำสั่งบันทึกสำเนากิจกรรม");
      return false;
    }
    setSavingStagedDuplicateIds((current) => new Set(current).add(draftId));
    try {
      if (dup.isStagedReplacement) {
        const nextStart = overrideTimes?.start || activityDate(dup.start);
        const nextEnd = overrideTimes?.end || activityDate(dup.end);
        const isAllDay = Boolean(dup.activityBody?.start?.date && !dup.activityBody?.start?.dateTime);
        const nextBody = {
          ...(dup.activityBody || {}),
          summary: dup.summary || dup.activityBody?.summary || "(ไม่มีชื่อ)",
          ...(!isAllDay && nextStart && nextEnd
            ? {
                start: { ...(dup.activityBody?.start || {}), dateTime: nextStart.toISOString() },
                end: { ...(dup.activityBody?.end || {}), dateTime: nextEnd.toISOString() }
              }
            : {})
        };
        const saved = await onSaveReplacementDraft({
          activityBody: nextBody,
          categoryId: dup.categoryId || null,
          tags: dup.tags || [],
          sheets: dup.sheets || [],
          buffer: dup.buffer,
          existingId: null,
          skipReload: Boolean(options?.skipReload)
        });
        if (!saved) return false;
        discardStagedDuplicate(draftId);
        return saved;
      }
      if (dup.isStagedArchive) {
        const latestItem = activityArchive.find((entry) => entry.archiveId === dup.archiveId) || dup.archiveItem;
        const nextStart = overrideTimes?.start || activityDate(dup.start);
        const nextEnd = overrideTimes?.end || activityDate(dup.end);
        const saved = await restoreArchivedActivity({
          ...latestItem,
          start: nextStart.toISOString(),
          end: nextEnd.toISOString()
        }, {
          focusTimeline: false,
          skipReload: Boolean(options?.skipReload)
        });
        if (!saved) return false;
        discardStagedDuplicate(draftId);
        return saved;
      }
      if (dup.isStagedArchiveCopy) {
        const nextStart = overrideTimes?.start || activityDate(dup.start);
        const nextEnd = overrideTimes?.end || activityDate(dup.end);
        const saved = await onRestoreArchivedActivity({
          calendarId: null,
          title: dup.summary || dup.archiveItem?.title || "กิจกรรมใหม่",
          start: nextStart,
          end: nextEnd,
          categoryId: dup.categoryId || dup.archiveItem?.categoryId || null,
          tags: dup.tags || dup.archiveItem?.tags || [],
          skipReload: Boolean(options?.skipReload)
        });
        if (!saved) return false;
        discardStagedDuplicate(draftId);
        return saved;
      }
      const timeOverride = overrideTimes?.start && overrideTimes?.end
        ? {
          start: { dateTime: overrideTimes.start.toISOString() },
          end: { dateTime: overrideTimes.end.toISOString() }
        }
        : { start: dup.start, end: dup.end };
      const created = await onDuplicateActivity(dup.sourceActivity, timeOverride, {
        summaryOverride: dup.summary,
        referenceActivities: options?.referenceActivities,
        skipReload: Boolean(options?.skipReload)
      });
      discardStagedDuplicate(draftId);
      return created || true;
    } catch (error) {
      showInteractionWarning(error?.message || "บันทึกกิจกรรมไม่สำเร็จ");
      return false;
    } finally {
      setSavingStagedDuplicateIds((current) => {
        if (!current.has(draftId)) return current;
        const next = new Set(current);
        next.delete(draftId);
        return next;
      });
    }
  };

  const handleSaveWeekTimes = async (changes, options) => {
    const duplicateChanges = changes.filter((change) => isStagedDuplicateId(change.id));
    const regularChanges = changes.filter((change) => !isStagedDuplicateId(change.id));
    if (regularChanges.length > 0) {
      if (!onSaveTimes) return false;
      const savedRegular = await onSaveTimes(regularChanges, {
        ...options,
        skipReload: duplicateChanges.length > 0
      });
      if (savedRegular === false) return false;
      discardStagedMovedActivities(regularChanges.map((change) => change.id));
    }
    if (duplicateChanges.length > 0) {
      const regularById = new Map(regularChanges.map((change) => [change.id, change]));
      let runningActivities = activities.map((item) => {
        const moved = regularById.get(item.id);
        if (!moved) return item;
        return {
          ...item,
          start: { dateTime: moved.start.toISOString() },
          end: { dateTime: moved.end.toISOString() }
        };
      });
      for (let i = 0; i < duplicateChanges.length; i += 1) {
        const change = duplicateChanges[i];
        const dup = stagedDuplicates.get(change.id);
        const saved = await saveStagedDuplicate(
          change.id,
          { start: change.start, end: change.end },
          {
            referenceActivities: runningActivities,
            skipReload: i < duplicateChanges.length - 1
          }
        );
        if (!saved) return false;
        runningActivities = [
          ...runningActivities,
          saved && typeof saved === "object"
            ? saved
            : {
                id: change.id,
                summary: dup?.summary || "",
                start: { dateTime: change.start.toISOString() },
                end: { dateTime: change.end.toISOString() }
              }
        ];
      }
    }
    return true;
  };

  const timeChanges = useWeekSpineTimeChanges({
    activities: effectiveActivities,
    onSaveTimes: handleSaveWeekTimes,
    onError: showInteractionWarning,
    onDraftIdsRemoved: (removedIds) => {
      for (const id of removedIds) {
        if (isStagedDuplicateId(id)) discardStagedDuplicate(id);
      }
      discardStagedMovedActivities(removedIds);
    }
  });

  const stageDuplicateActivity = (sourceActivity, liveSegment = null) => {
    if (!sourceActivity && !liveSegment) return;
    const isAllDay = Boolean(sourceActivity?.start?.date && !sourceActivity?.start?.dateTime);
    if (isAllDay) {
      showInteractionWarning("ไม่รองรับการทำสำเนากิจกรรมทั้งวัน");
      return;
    }
    const sourceId = liveSegment?.calendarId || sourceActivity?.id || "";
    const existingStaged = isStagedDuplicateId(sourceId) ? stagedDuplicates.get(sourceId) : null;
    const isFromArchiveDraft = Boolean(
      existingStaged?.isStagedArchive ||
      existingStaged?.isStagedArchiveCopy ||
      sourceActivity?.isStagedArchive ||
      liveSegment?.isStagedArchive
    );
    const isUnsavedSource = Boolean(
      existingStaged ||
      isFromArchiveDraft ||
      sourceActivity?.isStagedDuplicate ||
      isStagedDuplicateId(sourceId)
    );
    const normalizedSourceId = sourceActivity?.id ? normalizeActivityId(sourceActivity.id) : "";
    if (!isUnsavedSource && normalizedSourceId && lockedActivities?.[normalizedSourceId]) {
      showInteractionWarning("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนทำสำเนา");
      return;
    }
    const pendingDraft = sourceId ? timeChanges.pendingTimeChanges.get(sourceId) : null;
    const start = (liveSegment?.start instanceof Date && !Number.isNaN(liveSegment.start.getTime()))
      ? new Date(liveSegment.start)
      : (pendingDraft?.start instanceof Date && !Number.isNaN(pendingDraft.start.getTime()))
        ? new Date(pendingDraft.start)
        : activityDate(existingStaged?.start || sourceActivity?.start);
    const end = (liveSegment?.end instanceof Date && !Number.isNaN(liveSegment.end.getTime()))
      ? new Date(liveSegment.end)
      : (pendingDraft?.end instanceof Date && !Number.isNaN(pendingDraft.end.getTime()))
        ? new Date(pendingDraft.end)
        : activityDate(existingStaged?.end || sourceActivity?.end);
    if (!start || !end || end <= start) return;
    const nextStart = { dateTime: start.toISOString() };
    const nextEnd = { dateTime: end.toISOString() };
    const baseSummary = existingStaged?.summary || sourceActivity?.summary || liveSegment?.title || "(ไม่มีชื่อ)";
    const rootSourceActivity = isFromArchiveDraft
      ? null
      : (existingStaged?.sourceActivity || sourceActivity?.sourceActivity || sourceActivity);
    const archiveItem = isFromArchiveDraft
      ? (existingStaged?.archiveItem || sourceActivity?.archiveItem || null)
      : null;
    const categoryId = existingStaged?.categoryId ?? sourceActivity?.categoryId ?? effectiveCategoryMap[normalizedSourceId] ?? null;
    const tags = existingStaged?.tags ?? sourceActivity?.tags ?? effectiveTagMap?.[normalizedSourceId] ?? [];
    const draftId = `duplicate-draft:${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const stagedItem = {
      id: draftId,
      isStagedDuplicate: true,
      isStagedArchive: false,
      isStagedArchiveCopy: Boolean(isFromArchiveDraft && archiveItem),
      archiveItem,
      sourceActivity: rootSourceActivity,
      summary: nextActivityCopySummary(effectiveActivities, baseSummary),
      start: nextStart,
      end: nextEnd,
      categoryId,
      tags
    };
    setStagedDuplicates((current) => {
      const next = new Map(current);
      next.set(draftId, stagedItem);
      return next;
    });
    showInteractionWarning("คัดลอกกิจกรรมไว้ที่เวลาเริ่มเดียวกันแล้ว (รอบันทึก) — กรุณาเลื่อนเวลาเริ่มก่อนบันทึก");
    if (viewMode !== "day") {
      const dayMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate());
      const dayKey = dayMidnight.toISOString();
      setOpenPlannerDays((current) => {
        if (current.has(dayKey)) return current;
        const next = new Set(current);
        next.add(dayKey);
        return next;
      });
      timeChanges.forDay(dayKey).queueTimeChanges([{ id: draftId, start, end }]);
    }
  };

  const handleEditActivityOrStaged = (activity) => {
    if (!activity) return;
    const draftId = activity.id;
    if (activity.isStagedDuplicate || isStagedDuplicateId(draftId)) {
      const dup = stagedDuplicates.get(draftId) || activity;
      const pending = timeChanges.pendingTimeChanges.get(draftId);
      const sourceNormId = dup.sourceActivity?.id ? normalizeActivityId(dup.sourceActivity.id) : "";
      const start = activity.start?.dateTime
        ? activity.start
        : (pending?.start ? { dateTime: pending.start.toISOString() } : dup.start);
      const end = activity.end?.dateTime
        ? activity.end
        : (pending?.end ? { dateTime: pending.end.toISOString() } : dup.end);
      onEditActivity?.({
        id: draftId,
        isStagedDuplicate: true,
        summary: dup.summary || activity.summary || "",
        description: dup.sourceActivity?.description || dup.archiveItem?.description || activity.description || "",
        location: dup.sourceActivity?.location || dup.archiveItem?.location || activity.location || "",
        start,
        end,
        ...(Array.isArray(dup.recurrence) && dup.recurrence.length > 0 ? { recurrence: dup.recurrence } : {}),
        categoryId: dup.categoryId ?? activity.categoryId ?? null,
        tags: dup.tags ?? activity.tags ?? [],
        sheets: Array.isArray(dup.sheets)
          ? dup.sheets
          : (dup.sourceActivity?.id && Array.isArray(activitySheetMap?.[dup.sourceActivity.id]) ? activitySheetMap[dup.sourceActivity.id] : []),
        onModalSaved: () => {
          discardStagedDuplicate(draftId);
          timeChanges.removeDraftId(draftId);
        },
        onModalDeleted: () => {
          discardStagedDuplicate(draftId);
          timeChanges.removeDraftId(draftId);
        }
      });
      return;
    }
    onEditActivity?.(activity);
  };

  const handleDropArchiveOnWeekDay = (item, targetDay, previewSlot = null) => {
    if (!item || !targetDay) return;
    const durationMin = resolveArchiveDurationMinutes(item);
    const start = new Date(targetDay);
    if (previewSlot && Number.isFinite(previewSlot.startMinute)) {
      start.setHours(Math.floor(previewSlot.startMinute / 60), previewSlot.startMinute % 60, 0, 0);
    } else {
      const rawStart = item.start ? new Date(item.start) : null;
      const now = new Date();
      if (rawStart && !Number.isNaN(rawStart.getTime())) {
        start.setHours(rawStart.getHours(), rawStart.getMinutes(), 0, 0);
      } else {
        start.setHours(now.getHours(), now.getMinutes(), 0, 0);
      }
    }
    const end = new Date(start.getTime() + durationMin * 60000);
    const draftId = `duplicate-draft:archive-${item.archiveId}`;
    const existingEntries = overlapEntriesFromActivities(effectiveActivities.filter((entry) => entry.id !== draftId));
    const candidate = { id: draftId, start, end, isAllDay: false };
    const violation = detectScheduleConstraintViolation(existingEntries, [...existingEntries, candidate]);
    if (violation) {
      showInteractionWarning(formatScheduleConstraintError(violation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
    }
    const stagedItem = {
      id: draftId,
      isStagedDuplicate: true,
      isStagedArchive: true,
      archiveId: item.archiveId,
      archiveItem: item,
      summary: item.title || "กิจกรรมใหม่",
      start: { dateTime: start.toISOString() },
      end: { dateTime: end.toISOString() },
      categoryId: item.categoryId || null,
      tags: item.tags || []
    };
    setStagedDuplicates((current) => {
      const next = new Map(current);
      next.set(draftId, stagedItem);
      return next;
    });
    const dayMidnight = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const dayKey = dayMidnight.toISOString();
    timeChanges.forDay(dayKey).queueTimeChanges([{ id: draftId, start, end }]);
  };

  const stagedWeekArchiveIds = useMemo(() => {
    const ids = new Set();
    for (const dup of stagedDuplicates.values()) {
      if (dup.isStagedArchive && dup.archiveId) ids.add(dup.archiveId);
    }
    return ids;
  }, [stagedDuplicates]);

  const computeWeekArchiveInsertIndex = (clientX, clientY) => {
    const listEl = document.querySelector("#week-spine-archive-panel .activity-day-view-archive-list");
    if (!listEl || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return 0;
    const rect = listEl.getBoundingClientRect();
    const pad = 10;
    const gap = 8;
    const cardW = 216;
    const cardH = 56;
    const innerWidth = Math.max(cardW, rect.width - pad * 2);
    const cols = Math.max(1, Math.floor((innerWidth + gap) / (cardW + gap)));
    const relX = Math.max(0, clientX - rect.left - pad);
    const relY = Math.max(0, clientY - rect.top - pad + listEl.scrollTop);
    const col = Math.max(0, Math.min(cols - 1, Math.floor((relX + gap / 2) / (cardW + gap))));
    const row = Math.max(0, Math.floor((relY + gap / 2) / (cardH + gap)));
    return Math.max(0, row * cols + col);
  };

  const handleArchiveFromWeek = (item, options = {}) => {
    if (!item) return;
    const insertIndex = Number.isInteger(options?.insertIndex)
      ? options.insertIndex
      : computeWeekArchiveInsertIndex(options?.clientX, options?.clientY);
    const itemId = item.calendarId || item.id;
    if (item.source?.isStagedArchive || (itemId && stagedDuplicates.get(itemId)?.isStagedArchive)) {
      const staged = stagedDuplicates.get(itemId);
      const archiveId = item.source?.archiveId || staged?.archiveId;
      discardStagedDuplicate(itemId);
      timeChanges.removeDraftId(itemId);
      if (archiveId) reorderArchivedActivity(archiveId, insertIndex);
      return;
    }
    if (item.source?.isStagedDuplicate || isStagedDuplicateId(itemId)) {
      discardStagedDuplicate(itemId);
      timeChanges.removeDraftId(itemId);
      return;
    }
    archiveActivity(item, { insertIndex });
  };

  const timelineActivities = useMemo(() => effectiveActivities.map(activity => applyTimeDraft(activity, (timeChanges.dragPreview?.id === activity.id ? timeChanges.dragPreview : timeChanges.pendingTimeChanges.get(activity.id)))), [effectiveActivities, timeChanges.pendingTimeChanges, timeChanges.dragPreview]);

  const handlePopupMoveToDay = async (segment, targetDateStr, opts = {}) => {
    if (!segment || !targetDateStr) return false;
    if (opts?.applyToAll && onQuickUpdateSeries && segment.source?.recurringEventId) {
      return onQuickUpdateSeries(segment.source.recurringEventId, {
        moveToDateStr: targetDateStr,
        referenceStart: segment.start
      });
    }
    const [year, month, dayNum] = String(targetDateStr).split("-").map(Number);
    const targetDate = new Date(year, (month || 1) - 1, dayNum || 1);
    if (Number.isNaN(targetDate.getTime())) return false;

    const isAllDay = Boolean(segment.source?.start?.date && !segment.source?.start?.dateTime);

    if (viewMode === "week") {
      const normalizedId = normalizeActivityId(segment.calendarId);
      if (lockedActivities?.[normalizedId]) {
        showInteractionWarning("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนย้ายวัน");
        return false;
      }
      const origStart = activityDate(segment.source?.start) || (segment.start instanceof Date ? new Date(segment.start) : null);
      const origEnd = activityDate(segment.source?.end) || (segment.end instanceof Date ? new Date(segment.end) : null);
      if (!origStart || !origEnd || Number.isNaN(origStart.getTime()) || Number.isNaN(origEnd.getTime())) return false;
      if (isSameDay(origStart, targetDate)) {
        showInteractionWarning("กรุณาเลือกวันอื่นที่ไม่ใช่วันปัจจุบันของกิจกรรม");
        return false;
      }

      const dayDiff = Math.round(
        (Date.UTC(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate()) -
          Date.UTC(origStart.getFullYear(), origStart.getMonth(), origStart.getDate())) /
          86400000
      );
      const nextStart = new Date(origStart);
      nextStart.setDate(nextStart.getDate() + dayDiff);
      const nextEnd = new Date(origEnd);
      nextEnd.setDate(nextEnd.getDate() + dayDiff);

      const targetDayKey = targetDate.toISOString();
      const targetWeekTabKey = toWeekTabKey(targetDate);
      const isOtherWeek = targetWeekTabKey !== activeWeekTabKey;

      if (isStagedDuplicateId(segment.calendarId)) {
        setStagedDuplicates((current) => {
          const existing = current.get(segment.calendarId);
          if (!existing) return current;
          const next = new Map(current);
          next.set(segment.calendarId, {
            ...existing,
            start: { dateTime: nextStart.toISOString() },
            end: { dateTime: nextEnd.toISOString() }
          });
          return next;
        });
      } else if (segment.source) {
        setStagedMovedActivities((current) => {
          const next = new Map(current);
          next.set(segment.calendarId, {
            activity: segment.source,
            categoryId: effectiveCategoryMap[normalizedId] || null,
            tags: effectiveTagMap?.[normalizedId] || []
          });
          return next;
        });
      }
      clearSelection();
      setContextMenu(null);

      if (!isOtherWeek && !isAllDay) {
        const existingEntries = overlapEntriesFromActivities(getSummaryActivities());
        const candidateEntries = existingEntries.map((entry) => (
          entry.id === segment.calendarId ? { ...entry, start: nextStart, end: nextEnd } : entry
        ));
        const violation = detectScheduleConstraintViolation(existingEntries, candidateEntries);
        if (violation) {
          showInteractionWarning(formatScheduleConstraintError(violation, "วางชั่วคราวได้แต่บันทึกไม่ได้"));
        }
      }

      timeChanges.forDay(targetDayKey).queueTimeChanges([
        { id: segment.calendarId, start: nextStart, end: nextEnd, isAllDay }
      ]);

      if (isOtherWeek) {
        updateOpenPlannerDays(targetWeekTabKey, (current) => {
          if (current.has(targetDayKey)) return current;
          const next = new Set(current);
          next.add(targetDayKey);
          return next;
        });
        pendingScrollPlannerDayRef.current = targetDayKey;
        setOpenWeekTabKeys((current) => (current.includes(targetWeekTabKey) ? current : [...current, targetWeekTabKey]));
        if (onOpenOverviewWeekView) {
          onOpenOverviewWeekView(targetDate);
        } else if (onSelectDayDate) {
          onSelectDayDate(targetDate);
        }
        selectDay(targetDate);
      } else {
        selectDay(targetDate);
        updateOpenPlannerDays(activeWeekTabKey, (current) => {
          if (current.has(targetDayKey)) return current;
          const next = new Set(current);
          next.add(targetDayKey);
          return next;
        });
        requestAnimationFrame(() => {
          document.getElementById(`daily-drawer-${targetDayKey}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        });
      }
      return true;
    }

    const moved = await onMoveActivityToDay?.(segment.calendarId, targetDateStr, [], {
      allowAutoSlotOnConflict: !isAllDay
    });
    if (moved === false || !moved) return false;

    const hadConflict = Boolean(typeof moved === "object" && moved.hadConflict);
    const conflictReason = typeof moved === "object" ? (moved.conflictReason || null) : null;
    if (!Number.isNaN(targetDate.getTime())) {
      if (onSelectDayDate) onSelectDayDate(targetDate);
      selectDay(targetDate);
      if (!isAllDay && hadConflict) {
        if (viewMode !== "day") onSelectViewMode?.("day");
        const savedActivity = typeof moved === "object" ? moved.activity : null;
        const resolvedId = savedActivity?.id || segment.calendarId;
        const savedStart = savedActivity?.start ? activityDate(savedActivity.start) : null;
        const savedEnd = savedActivity?.end ? activityDate(savedActivity.end) : null;
        const origStart = segment.start instanceof Date ? segment.start : activityDate(segment.source?.start);
        const origEnd = segment.end instanceof Date ? segment.end : activityDate(segment.source?.end);
        const durationMs = savedStart && savedEnd && savedEnd > savedStart
          ? savedEnd.getTime() - savedStart.getTime()
          : origStart && origEnd && origEnd > origStart
            ? origEnd.getTime() - origStart.getTime()
            : 60 * 60000;
        const durationMin = Math.max(5, Math.min(1440, Math.round(durationMs / 60000)));
        const fallbackStart = new Date(
          targetDate.getFullYear(),
          targetDate.getMonth(),
          targetDate.getDate(),
          origStart?.getHours?.() ?? 9,
          origStart?.getMinutes?.() ?? 0,
          0,
          0
        );
        const initialStart = savedStart && !Number.isNaN(savedStart.getTime()) ? savedStart : fallbackStart;
        const initialEnd = savedEnd && !Number.isNaN(savedEnd.getTime())
          ? savedEnd
          : new Date(initialStart.getTime() + durationMin * 60000);
        setPendingQuickMove({
          calendarId: resolvedId,
          normalizedId: normalizeActivityId(resolvedId),
          targetDateStr,
          title: savedActivity?.summary || segment.title || segment.source?.summary || "(ไม่มีชื่อ)",
          color: segment.color?.border || "#16a34a",
          durationMin,
          initialStart,
          initialEnd,
          hadConflict: true,
          conflictReason,
          requestedStart: moved.requestedStart instanceof Date ? moved.requestedStart : fallbackStart,
          requestedEnd: moved.requestedEnd instanceof Date ? moved.requestedEnd : null,
          token: Date.now()
        });
      } else {
        setPendingQuickMove(null);
      }
    }
    return moved;
  };

  const computeArchivePlannerPreview = (event, item, dayKey) => {
    const durationMin = resolveArchiveDurationMinutes(item);
    const lanesEl = event.currentTarget?.querySelector?.(".daily-planner-lanes");
    let startMinute;
    if (lanesEl) {
      const rect = lanesEl.getBoundingClientRect();
      const ratio = rect.width > 0 ? Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) : 0.5;
      const rawStart = ratio * 1440 - durationMin / 2;
      startMinute = Math.max(0, Math.min(1440 - durationMin, Math.round(rawStart / 15) * 15));
    } else {
      const rawStart = item?.start ? new Date(item.start) : null;
      const now = new Date();
      const baseMin = rawStart && !Number.isNaN(rawStart.getTime())
        ? rawStart.getHours() * 60 + rawStart.getMinutes()
        : now.getHours() * 60 + now.getMinutes();
      startMinute = Math.max(0, Math.min(1440 - durationMin, baseMin));
    }
    const categoryColor = categories.find((category) => category.id === item.categoryId)?.color || item.color || "#16a34a";
    return {
      dayKey,
      startMinute,
      endMinute: Math.min(1440, startMinute + durationMin),
      title: item.title || "กิจกรรมใหม่",
      color: categoryColor
    };
  };

  return {
    stagedDuplicates,
    setStagedDuplicates,
    savingStagedDuplicateIds,
    effectiveActivities,
    effectiveCategoryMap,
    effectiveTagMap,
    discardStagedDuplicate,
    saveStagedDuplicate,
    timeChanges,
    stageDuplicateActivity,
    handleEditActivityOrStaged,
    handleDropArchiveOnWeekDay,
    stagedWeekArchiveIds,
    handleArchiveFromWeek,
    timelineActivities,
    handlePopupMoveToDay,
    computeArchivePlannerPreview
  };
}
