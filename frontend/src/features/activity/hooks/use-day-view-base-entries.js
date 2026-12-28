import { useMemo } from "react";
import { isSameDay } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import { isStagedDuplicateId } from "./use-week-spine-time-changes.js";
import { mergeActivitySheets } from "../lib/google-sheet-links.js";
import { fromDayTabKey } from "../components/day-view-tabs.jsx";

export function useDayViewBaseTimedEntries({
  timedSegments,
  day,
  activityCategoryMap,
  categoryById,
  activityTagMap,
  activitySheetMap,
  stagedDrops,
  archiveItems
}) {
  return useMemo(() => {
    const savedEntries = timedSegments
      .filter((segment) => isSameDay(segment.day, day))
      .map((segment) => {
        const normalizedId = normalizeActivityId(segment.calendarId);
        const categoryId = activityCategoryMap[normalizedId] || segment.source?.categoryId || null;
        const category = categoryId ? categoryById.get(categoryId) : null;
        const tags = activityTagMap?.[normalizedId] || [];
        const sheets = mergeActivitySheets(
        activitySheetMap?.[segment.calendarId] ?? activitySheetMap?.[normalizedId],
        segment.source
      );
        return {
          ...segment,
          id: segment.segmentId,
          isStagedDuplicate: Boolean(segment.source?.isStagedDuplicate || isStagedDuplicateId(segment.calendarId)),
          origStart: segment.start,
          origEnd: segment.end,
          categoryName: category?.name || null,
          tags,
          sheets,
          location: typeof segment.source?.location === "string" ? segment.source.location : ""
        };
      });

    const stagedEntries = [];
    for (const staged of stagedDrops.values()) {
      if (!isSameDay(staged.start, day)) continue;
      const latestItem = archiveItems?.find((item) => item.archiveId === staged.archiveId) || staged.item;
      const category = latestItem.categoryId ? categoryById.get(latestItem.categoryId) : null;
      stagedEntries.push({
        id: staged.stagedId,
        segmentId: staged.stagedId,
        calendarId: staged.stagedId,
        archiveId: staged.archiveId,
        isStagedArchive: true,
        isLocked: false,
        title: latestItem.title || "กิจกรรมใหม่",
        start: staged.start,
        end: staged.end,
        origStart: staged.start,
        origEnd: staged.end,
        day,
        color: { border: category?.color || latestItem.color || "#16a34a" },
        categoryName: category?.name || null,
        tags: latestItem.tags || [],
        continuesFromPreviousDay: false,
        continuesIntoNextDay: false,
        source: {
          id: staged.stagedId,
          isStagedArchive: true,
          archiveId: staged.archiveId,
          archiveItem: latestItem,
          summary: latestItem.title || "กิจกรรมใหม่",
          start: { dateTime: staged.start.toISOString() },
          end: { dateTime: staged.end.toISOString() },
          categoryId: latestItem.categoryId || null,
          tags: latestItem.tags || []
        }
      });
    }

    return [...savedEntries, ...stagedEntries];

  }, [timedSegments, day, activityCategoryMap, categoryById, activityTagMap, activitySheetMap, stagedDrops, archiveItems]);
}

export function useDayViewReminderChipGroups({
  showReminderChips,
  reminderTimelineBridge,
  activeTabKey,
  timeSlots,
  zoomMinutes
}) {
  return useMemo(() => {
    if (!showReminderChips) return [];
    const reminders = reminderTimelineBridge?.reminders;
    const getSlotsOnDate = reminderTimelineBridge?.getSlotsOnDate;
    if (!Array.isArray(reminders) || reminders.length === 0 || typeof getSlotsOnDate !== "function") return [];
    const targetDay = fromDayTabKey(activeTabKey);
    const slotStep = zoomMinutes || 60;
    const reminderSlots = reminders
      .filter((r) => r && r.enabled && !r.completedAt)
      .map((r) => ({ reminder: r, minutes: getSlotsOnDate(r, targetDay) || [] }))
      .filter((item) => item.minutes.length > 0);
    if (reminderSlots.length === 0) return [];
    const groups = [];
    for (const startMin of timeSlots) {
      const endMin = startMin + slotStep;
      const flags = [];
      for (const { reminder, minutes } of reminderSlots) {
        for (const slotMinute of minutes) {
          if (slotMinute >= startMin && slotMinute < endMin) {
            flags.push(reminder);
            break;
          }
        }
      }
      if (flags.length > 0) groups.push({ startMin, flags });
    }
    return groups;
  }, [showReminderChips, reminderTimelineBridge, activeTabKey, timeSlots, zoomMinutes]);
}
