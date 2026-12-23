import { applyTimeDraft } from "../lib/planner-time-draft.js";
import { activityDate, isBeforeMinCalendarDate, toDateInputValue } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  detectScheduleConstraintDetail,
  formatScheduleConstraintError
} from "../../../shared/lib/timeline-layout.js";
import {
  activitySaveCandidateEntries,
  buildActivityDuplicateBody,
  buildActivityMoveBody,
  findAvailableMoveSlotOnDay,
  findNextAvailableDuplicateSlot,
  nextActivityCopySummary,
  overlapEntriesFromActivities
} from "../lib/activity-mutation-logic.js";
import {
  buildRRule,
  isRuleEditable,
  MAX_REPEAT_OCCURRENCES,
  parseRRule,
  RRULE_WEEKDAYS
} from "../lib/rrule-utils.js";
import { activityDatePlusDays, normalizeActivityRepeatState } from "../lib/activity-modal-logic.js";
import { hasActivityBuffer, normalizeActivityBuffer, sameActivityBuffer } from "../lib/activity-buffer-utils.js";

export function createActivityCalendarActions({
  calendarAccessToken,
  activities,
  setActivities,
  archivedActivityIds = null,
  activityCategoryMap,
  setActivityCategoryMap,
  activityTagMap,
  setActivityTagMap,
  activitySheetMap = {},
  setActivitySheetMap = null,
  activityBufferMap = {},
  setActivityBufferMap = null,
  lockedActivities,
  setLockedActivities,
  fetchActivities = null,
  getActivity,
  createActivity,
  updateActivity,
  deleteActivity,
  fetchRecurringInstances,
  assignActivityCategory,
  setActivityTags,
  setActivitySheets = null,
  setActivityBuffer = null,
  setActivityLocked,
  deleteActivityNotification,
  deleteActivityNotificationsBatch,
  syncActivityNotification,
  clearTokenIfExpired,
  checkConflict,
  isCalendarAuthExpiredError,
  setCalendarAccessToken,
  setError,
  loadActivities,
  refreshTagSearchIfActive
}) {
  const isAllDayActivity = (activity) => Boolean(activity?.start?.date && !activity?.start?.dateTime);

  const sameTagList = (a, b) => a.length === b.length && a.every((tag, index) => tag === b[index]);
  const sameSheetList = (a, b) => (
    a.length === b.length && a.every((sheet, index) => sheet?.url === b[index]?.url && sheet?.title === b[index]?.title)
  );

  const persistCreatedActivityMetadata = async (savedActivity, categoryId, tags, sheets, buffer) => {
    if (!savedActivity?.id) return;
    try {
      await syncActivityNotification(savedActivity, categoryId);
    } catch (error) {
      setError(`บันทึกกิจกรรมสำเร็จ แต่ตั้งการแจ้งเตือนไม่สำเร็จ: ${error.message}`);
    }
    const normalizedId = normalizeActivityId(savedActivity.id);
    const nextCategoryId = categoryId || null;
    const prevCategoryId = activityCategoryMap[normalizedId] || null;
    setActivityCategoryMap((previous) => {
      const next = { ...previous };
      if (nextCategoryId) next[normalizedId] = nextCategoryId;
      else delete next[normalizedId];
      return next;
    });
    if (nextCategoryId !== prevCategoryId) {
      try {
        await assignActivityCategory(normalizedId, nextCategoryId);
      } catch (error) {
        setError(`บันทึกหมวดหมู่ไม่สำเร็จ: ${error.message}`);
      }
    }
    const cleanTags = Array.isArray(tags) ? tags : [];
    const prevTags = Array.isArray(activityTagMap[normalizedId]) ? activityTagMap[normalizedId] : [];
    setActivityTagMap((previous) => {
      const next = { ...previous };
      if (cleanTags.length > 0) next[normalizedId] = cleanTags;
      else delete next[normalizedId];
      return next;
    });
    if (!sameTagList(cleanTags, prevTags)) {
      try {
        await setActivityTags(normalizedId, cleanTags);
      } catch (error) {
        setError(`บันทึก tag ไม่สำเร็จ: ${error.message}`);
      }
    }
    if (sheets !== undefined) {
      const sheetKey = savedActivity.id || normalizedId;
      const cleanSheets = Array.isArray(sheets) ? sheets : [];
      const prevSheets = Array.isArray(activitySheetMap?.[sheetKey]) ? activitySheetMap[sheetKey] : [];
      setActivitySheetMap?.((previous) => {
        const next = { ...previous };
        if (cleanSheets.length > 0) next[sheetKey] = cleanSheets;
        else delete next[sheetKey];
        return next;
      });
      if (!sameSheetList(cleanSheets, prevSheets) && typeof setActivitySheets === "function") {
        try {
          await setActivitySheets(sheetKey, cleanSheets);
        } catch (error) {
          setError(`บันทึกลิ้งค์แนบไม่สำเร็จ: ${error.message}`);
        }
      }
    }
    if (buffer !== undefined) {
      const cleanBuffer = isAllDayActivity(savedActivity)
        ? { beforeMinutes: 0, afterMinutes: 0 }
        : normalizeActivityBuffer(buffer);
      const bufferPayload = hasActivityBuffer(cleanBuffer)
        ? {
            ...cleanBuffer,
            activityTitle: String(savedActivity.summary || "").trim().slice(0, 200),
            activityStart: savedActivity.start?.dateTime || null,
            activityEnd: savedActivity.end?.dateTime || null
          }
        : cleanBuffer;
      const prevRawBuffer = activityBufferMap?.[normalizedId];
      const prevBuffer = normalizeActivityBuffer(prevRawBuffer);
      const metadataChanged =
        hasActivityBuffer(cleanBuffer) &&
        (prevRawBuffer?.activityStart !== bufferPayload.activityStart ||
          prevRawBuffer?.activityEnd !== bufferPayload.activityEnd ||
          prevRawBuffer?.activityTitle !== bufferPayload.activityTitle);
      setActivityBufferMap?.((previous) => {
        const next = { ...previous };
        if (hasActivityBuffer(cleanBuffer)) next[normalizedId] = bufferPayload;
        else delete next[normalizedId];
        return next;
      });
      if ((!sameActivityBuffer(cleanBuffer, prevBuffer) || metadataChanged) && typeof setActivityBuffer === "function") {
        try {
          await setActivityBuffer(normalizedId, bufferPayload);
        } catch (error) {
          setError(`บันทึกเวลา Buffer ไม่สำเร็จ: ${error.message}`);
        }
      }
    }
  };

  const handleSaveActivity = async ({
    activityBody,
    categoryId,
    tags,
    sheets,
    buffer,
    existingId,
    knownUpdated,
    resetSeriesExceptions = false,
    skipReload = false
  }) => {
    if (!calendarAccessToken) return false;

    if (
      isBeforeMinCalendarDate(activityDate(activityBody?.start)) ||
      isBeforeMinCalendarDate(activityDate(activityBody?.end)) ||
      isBeforeMinCalendarDate(activityBody?.start?.date || activityBody?.start?.dateTime) ||
      isBeforeMinCalendarDate(activityBody?.end?.date || activityBody?.end?.dateTime)
    ) {
      throw new Error("ไม่สามารถบันทึกหรือย้ายกิจกรรมไปยังวันที่ถูกล็อก (0 ม.ค. ค.ศ. 0 / ก่อน ค.ศ. 1)");
    }

    const candidateEntries = activitySaveCandidateEntries({ activities, existingId, activityBody });
    const violation = detectScheduleConstraintDetail(overlapEntriesFromActivities(activities), candidateEntries);
    if (violation) {
      throw new Error(formatScheduleConstraintError(violation, "บันทึกไม่ได้"));
    }

    let conflictDetected = false;
    if (existingId && knownUpdated) {
      try {
        const latest = await getActivity(calendarAccessToken, existingId);
        if (latest?.updated && latest.updated !== knownUpdated) conflictDetected = true;
      } catch {
        // The update call below remains the source of truth for save errors.
      }
    }

    let savedActivity;
    const shouldReplaceSeriesCleanly = Boolean(existingId && resetSeriesExceptions);
    const shouldOptimisticallyPatch = Boolean(
      existingId &&
      !shouldReplaceSeriesCleanly &&
      typeof setActivities === "function" &&
      activities.some((item) => item.id === existingId)
    );
    const previousActivities = shouldOptimisticallyPatch ? activities : null;
    if (shouldOptimisticallyPatch) {
      setActivities((previous) => previous.map((item) => (
        item.id === existingId
          ? {
              ...item,
              ...(activityBody.summary !== undefined ? { summary: activityBody.summary } : {}),
              ...(activityBody.description !== undefined ? { description: activityBody.description } : {}),
              ...(activityBody.start ? { start: activityBody.start } : {}),
              ...(activityBody.end ? { end: activityBody.end } : {})
            }
          : item
      )));
    }
    try {
      savedActivity = shouldReplaceSeriesCleanly
        ? await createActivity(calendarAccessToken, activityBody)
        : existingId
          ? await updateActivity(calendarAccessToken, existingId, activityBody)
          : await createActivity(calendarAccessToken, activityBody);
    } catch (error) {
      if (previousActivities) setActivities(previousActivities);
      clearTokenIfExpired(error);
      throw error;
    }

    await persistCreatedActivityMetadata(savedActivity, categoryId, tags, sheets, buffer);

    if (shouldReplaceSeriesCleanly && savedActivity?.id && savedActivity.id !== existingId) {
      const oldSeriesActivities = activities.filter(
        (activity) => activity.recurringEventId === existingId || activity.id === existingId
      );
      try {
        await deleteActivity(calendarAccessToken, existingId);
      } catch (error) {
        clearTokenIfExpired(error);
        setError(`สร้างชุดกิจกรรมใหม่สำเร็จ แต่ลบชุดเดิมไม่สำเร็จ: ${error.message}`);
      }
      const oldNotificationIds = [
        ...new Set([existingId, ...oldSeriesActivities.filter((a) => !isAllDayActivity(a)).map((a) => a.id)].filter(Boolean))
      ];
      if (oldNotificationIds.length > 0) {
        if (typeof deleteActivityNotificationsBatch === "function") {
          await deleteActivityNotificationsBatch(oldNotificationIds).catch(() => {});
        } else {
          await Promise.all(oldNotificationIds.map((id) => deleteActivityNotification(id).catch(() => {})));
        }
      }
      const oldNormalizedId = normalizeActivityId(existingId);
      const newNormalizedId = normalizeActivityId(savedActivity.id);
      if (oldNormalizedId && oldNormalizedId !== newNormalizedId) {
        if (activityCategoryMap[oldNormalizedId]) {
          setActivityCategoryMap((previous) => {
            const next = { ...previous };
            delete next[oldNormalizedId];
            return next;
          });
          await assignActivityCategory(oldNormalizedId, null).catch(() => {});
        }
        if (activityTagMap[oldNormalizedId]?.length) {
          setActivityTagMap((previous) => {
            const next = { ...previous };
            delete next[oldNormalizedId];
            return next;
          });
          await setActivityTags(oldNormalizedId, []).catch(() => {});
        }
        if (activitySheetMap?.[oldNormalizedId]?.length && typeof setActivitySheets === "function") {
          setActivitySheetMap?.((previous) => {
            const next = { ...previous };
            delete next[oldNormalizedId];
            return next;
          });
          await setActivitySheets(oldNormalizedId, []).catch(() => {});
        }
      }
    }

    if (savedActivity?.id && typeof setActivities === "function") {
      setActivities((previous) => {
        const exists = previous.some((item) => item.id === savedActivity.id);
        return exists
          ? previous.map((item) => (item.id === savedActivity.id ? savedActivity : item))
          : [...previous, savedActivity];
      });
    }
    if (conflictDetected) {
      setError(`กิจกรรม "${activityBody.summary}" ถูกแก้ไขที่อื่นหลังจากเปิดฟอร์มนี้ — บันทึกทับข้อมูลล่าสุดแล้ว`);
    }
    if (!skipReload) {
      await loadActivities({ silent: true });
      refreshTagSearchIfActive();
    }
    return savedActivity;
  };

  const handleSaveActivityPlan = async (items) => {
    if (!calendarAccessToken) throw new Error("กรุณาเชื่อม Google Calendar ก่อนสร้างแผน");
    if (!Array.isArray(items) || items.length < 1 || items.length > 28) throw new Error("แผนต้องมีกิจกรรมระหว่าง 1 ถึง 28 รายการ");
    const plannedEntries = items.map((item, index) => ({
      id: `plan-${index}`,
      start: new Date(item?.activityBody?.start?.dateTime || ""),
      end: new Date(item?.activityBody?.end?.dateTime || ""),
      isAllDay: isAllDayActivity(item?.activityBody)
    }));
    if (plannedEntries.some((entry) => !Number.isFinite(entry.start.getTime()) || !Number.isFinite(entry.end.getTime()) || entry.end <= entry.start)) {
      throw new Error("แผนมีวันเวลาที่ไม่ถูกต้อง");
    }
    const existingEntries = overlapEntriesFromActivities(activities);
    const planViolation = detectScheduleConstraintDetail(existingEntries, [...existingEntries, ...plannedEntries]);
    if (planViolation) {
      throw new Error(formatScheduleConstraintError(planViolation, "สร้างแผนไม่ได้"));
    }

    const created = [];
    const failed = [];
    const warnings = [];
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const title = item.activityBody?.summary || "(ไม่มีชื่อ)";
      try {
        const saved = await createActivity(calendarAccessToken, item.activityBody);
        created.push({ id: saved?.id || "", title });
        try {
          await persistCreatedActivityMetadata(saved, item.categoryId, item.tags);
        } catch (error) {
          warnings.push({ title, error: error.message || "บันทึกข้อมูลประกอบไม่สำเร็จ" });
        }
      } catch (error) {
        failed.push({ title, error: error.message || "ไม่สามารถสร้างกิจกรรมได้" });
        clearTokenIfExpired(error);
        if (isCalendarAuthExpiredError(error)) {
          for (const remaining of items.slice(index + 1)) {
            failed.push({ title: remaining.activityBody?.summary || "(ไม่มีชื่อ)", error: "ยังไม่ส่งไป Calendar เพราะสิทธิ์หมดอายุ" });
          }
          break;
        }
      }
    }
    try { await loadActivities(); }
    catch (error) { warnings.push({ title: "ตารางกิจกรรม", error: error.message || "โหลดข้อมูลล่าสุดไม่สำเร็จ" }); }
    try { await refreshTagSearchIfActive(); }
    catch (error) { warnings.push({ title: "ผลค้นหา", error: error.message || "รีเฟรชผลค้นหาไม่สำเร็จ" }); }
    return { created, failed, warnings };
  };

  const handleSaveTimes = async (changes, { allowLockedDrafts = false, skipReload = false } = {}) => {
    if (!calendarAccessToken) return false;
    if (changes.length === 0) return true;
    const changesById = new Map(changes.map((change) => [change.id, change]));
    const existingEntries = overlapEntriesFromActivities(activities);
    const existingIds = new Set(existingEntries.map((entry) => entry.id));
    const candidateEntries = [
      ...existingEntries.map((entry) => {
        const change = changesById.get(entry.id);
        return change ? { ...entry, start: change.start, end: change.end } : entry;
      }),
      ...changes
        .filter((change) => !existingIds.has(change.id))
        .map((change) => ({ id: change.id, start: change.start, end: change.end, isAllDay: Boolean(change.isAllDay) }))
    ];
    const timeViolation = detectScheduleConstraintDetail(existingEntries, candidateEntries);
    if (timeViolation) {
      setError(formatScheduleConstraintError(timeViolation, "บันทึกไม่ได้"));
      return false;
    }
    const optimisticChangesById = new Map();
    for (const change of changes) {
      const normalizedId = normalizeActivityId(change.id);
      if (!lockedActivities[normalizedId] || allowLockedDrafts) {
        optimisticChangesById.set(change.id, change);
      }
    }
    const previousActivities =
      optimisticChangesById.size > 0 && typeof setActivities === "function" ? activities : null;
    if (previousActivities) {
      setActivities((previous) => previous.map((item) => {
        const change = optimisticChangesById.get(item.id);
        return change ? applyTimeDraft(item, change) : item;
      }));
    }
    const failures = [];
    const savedEntries = [];
    let anySkippedLocked = false;
    let anyConflicts = false;
    let tokenExpired = false;
    const eligibleChanges = [];
    for (const change of changes) {
      const normalizedId = normalizeActivityId(change.id);
      if (lockedActivities[normalizedId] && !allowLockedDrafts) {
        anySkippedLocked = true;
        continue;
      }
      eligibleChanges.push(change);
    }
    await Promise.all(eligibleChanges.map(async ({ id, start, end, isAllDay }) => {
      const conflict = await checkConflict(id);
      if (conflict) anyConflicts = true;
      try {
        const baseActivity = activities.find(item => item.id === id)
          || (isAllDay ? { start: { date: "" }, end: { date: "" } } : {});
        const draftTimes = applyTimeDraft(baseActivity, { start, end });
        const savedActivity = await updateActivity(calendarAccessToken, id, {
          start: draftTimes.start,
          end: draftTimes.end
        });
        if (savedActivity?.id) savedEntries.push({ originalId: id, savedActivity });
        syncActivityNotification(savedActivity).catch((error) => setError(`อัปเดตเวลาแล้ว แต่ตั้งการแจ้งเตือนไม่สำเร็จ: ${error.message}`));
      } catch (error) {
        failures.push(`${id}: ${error.message}`);
        if (isCalendarAuthExpiredError(error)) {
          tokenExpired = true;
        }
      }
    }));
    if (tokenExpired) {
      if (previousActivities) setActivities(previousActivities);
      setCalendarAccessToken(null);
      setError("สิทธิ์เข้าถึง Google Calendar หมดอายุระหว่างบันทึก — กรุณายืนยันตัวตนอีกครั้งแล้วลองอีกครั้ง");
      return false;
    }
    if (savedEntries.length > 0 && typeof setActivities === "function") {
      const replacedOriginalIds = new Set(savedEntries.map((entry) => entry.originalId));
      const savedByOriginalId = new Map(savedEntries.map((entry) => [entry.originalId, entry.savedActivity]));
      const savedById = new Map(savedEntries.map((entry) => [entry.savedActivity.id, entry.savedActivity]));
      setActivities((previous) => {
        const seen = new Set();
        const updated = [];
        for (const item of previous) {
          const replacement = savedByOriginalId.get(item.id) || savedById.get(item.id);
          if (replacement) {
            if (!seen.has(replacement.id)) {
              seen.add(replacement.id);
              updated.push(replacement);
            }
            continue;
          }
          if (replacedOriginalIds.has(item.id)) continue;
          updated.push(item);
        }
        for (const { savedActivity } of savedEntries) {
          if (!seen.has(savedActivity.id)) {
            seen.add(savedActivity.id);
            updated.push(savedActivity);
          }
        }
        return updated;
      });
    }
    if (failures.length > 0) {
      setError(`ปรับเวลาบางกิจกรรมไม่สำเร็จ — ${failures.join(", ")}`);
    } else if (anySkippedLocked && anyConflicts) {
      setError("บางกิจกรรมถูกล็อกไว้จึงข้ามไป และบางกิจกรรมถูกแก้ไขที่อื่น — บันทึกทับข้อมูลนั้นแล้ว");
    } else if (anySkippedLocked) {
      setError("บางกิจกรรมถูกล็อกไว้จึงไม่ถูกบันทึก");
    } else if (anyConflicts) {
      setError("บางกิจกรรมถูกแก้ไขที่อื่นหลังจากโหลดข้อมูลล่าสุด — บันทึกทับข้อมูลนั้นแล้ว");
    }
    if (!skipReload) {
      await loadActivities({ silent: true });
      refreshTagSearchIfActive();
    }
    return failures.length === 0 && !anySkippedLocked;
  };

  const handleFetchSeriesCount = async (recurringEventId) => {
    if (!calendarAccessToken || !recurringEventId) return null;
    try {
      const instances = await fetchRecurringInstances(calendarAccessToken, recurringEventId);
      return instances.length;
    } catch {
      return null;
    }
  };

  const handleDeleteActivity = async (activityId) => {
    if (!calendarAccessToken) return;
    const deletedActivity = activities.find((activity) => activity.id === activityId);
    const isRecurringOccurrence = Boolean(
      deletedActivity?.recurringEventId && deletedActivity.id !== deletedActivity.recurringEventId
    );
    const normalizedId = normalizeActivityId(activityId);
    if (lockedActivities[normalizedId]) throw new Error("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนลบ");
    try {
      await deleteActivity(calendarAccessToken, activityId);
    } catch (error) {
      clearTokenIfExpired(error);
      throw error;
    }
    setActivities((previous) => previous.filter((activity) => activity.id !== activityId));
    if (!isAllDayActivity(deletedActivity)) {
      deleteActivityNotification(activityId).catch(() => {});
    }
    if (!isRecurringOccurrence) {
      const hadCategory = Boolean(activityCategoryMap[normalizedId]);
      setActivityCategoryMap((previous) => {
        if (!previous[normalizedId]) return previous;
        const next = { ...previous };
        delete next[normalizedId];
        return next;
      });
      if (hadCategory) {
        await assignActivityCategory(normalizedId, null).catch(() => {});
      }
      const hadTags = Array.isArray(activityTagMap[normalizedId]) && activityTagMap[normalizedId].length > 0;
      setActivityTagMap((previous) => {
        if (!previous[normalizedId]?.length) return previous;
        const next = { ...previous };
        delete next[normalizedId];
        return next;
      });
      if (hadTags) {
        await setActivityTags(normalizedId, []).catch(() => {});
      }
      const hadLock = Boolean(lockedActivities[normalizedId]);
      setLockedActivities((previous) => {
        if (!previous[normalizedId]) return previous;
        const next = { ...previous };
        delete next[normalizedId];
        return next;
      });
      if (hadLock) {
        await setActivityLocked(normalizedId, false).catch(() => {});
      }
      const hadBuffer = hasActivityBuffer(activityBufferMap?.[normalizedId]);
      setActivityBufferMap?.((previous) => {
        if (!previous[normalizedId]) return previous;
        const next = { ...previous };
        delete next[normalizedId];
        return next;
      });
      if (hadBuffer && typeof setActivityBuffer === "function") {
        await setActivityBuffer(normalizedId, { beforeMinutes: 0, afterMinutes: 0 }).catch(() => {});
      }
    }
    if (isRecurringOccurrence && deletedActivity?.recurringEventId && typeof fetchRecurringInstances === "function") {
      try {
        const remaining = await fetchRecurringInstances(calendarAccessToken, deletedActivity.recurringEventId);
        if (Array.isArray(remaining) && remaining.length === 1) {
          const last = remaining[0];
          await updateActivity(calendarAccessToken, deletedActivity.recurringEventId, {
            summary: last.summary || deletedActivity.summary || "(ไม่มีชื่อ)",
            description: last.description ?? null,
            start: last.start,
            end: last.end,
            recurrence: []
          });
        }
      } catch {
        // Non-blocking: the occurrence deletion itself already succeeded.
      }
    }
    await loadActivities({ silent: true });
    refreshTagSearchIfActive();
    return true;
  };

  const handleDeleteSeries = async (recurringEventId) => {
    if (!calendarAccessToken) return;
    const seriesActivities = activities.filter(
      (activity) => activity.recurringEventId === recurringEventId || activity.id === recurringEventId
    );
    const seriesActivityIds = seriesActivities.map((activity) => activity.id);
    const uniqueNormalizedSeriesIds = [
      ...new Set([normalizeActivityId(recurringEventId), ...seriesActivityIds.map(normalizeActivityId)].filter(Boolean))
    ];
    if (uniqueNormalizedSeriesIds.some((id) => lockedActivities[id])) {
      throw new Error("บางกิจกรรมในชุดนี้ถูกล็อกไว้ — ปลดล็อกทั้งหมดก่อนลบทั้งชุด");
    }
    try {
      await deleteActivity(calendarAccessToken, recurringEventId);
    } catch (error) {
      clearTokenIfExpired(error);
      throw error;
    }
    setActivities((previous) => previous.filter((activity) => activity.recurringEventId !== recurringEventId && activity.id !== recurringEventId));

    const allSeriesAreAllDay = seriesActivities.length > 0 && seriesActivities.every(isAllDayActivity);
    const timedNotificationIds = allSeriesAreAllDay
      ? []
      : [...new Set([recurringEventId, ...seriesActivities.filter((activity) => !isAllDayActivity(activity)).map((activity) => activity.id)].filter(Boolean))];
    if (timedNotificationIds.length > 0) {
      if (typeof deleteActivityNotificationsBatch === "function") {
        await deleteActivityNotificationsBatch(timedNotificationIds).catch(() => {});
      } else {
        await Promise.all(timedNotificationIds.map((id) => deleteActivityNotification(id).catch(() => {})));
      }
    }

    const categoryIdsToClear = uniqueNormalizedSeriesIds.filter((id) => Boolean(activityCategoryMap[id]));
    if (categoryIdsToClear.length > 0) {
      setActivityCategoryMap((previous) => {
        const next = { ...previous };
        for (const id of categoryIdsToClear) delete next[id];
        return next;
      });
      await Promise.all(categoryIdsToClear.map((id) => assignActivityCategory(id, null).catch(() => {})));
    }

    const bufferIdsToClear = uniqueNormalizedSeriesIds.filter((id) => hasActivityBuffer(activityBufferMap?.[id]));
    if (bufferIdsToClear.length > 0) {
      setActivityBufferMap?.((previous) => {
        const next = { ...previous };
        for (const id of bufferIdsToClear) delete next[id];
        return next;
      });
      if (typeof setActivityBuffer === "function") {
        await Promise.all(
          bufferIdsToClear.map((id) => setActivityBuffer(id, { beforeMinutes: 0, afterMinutes: 0 }).catch(() => {}))
        );
      }
    }

    const tagIdsToClear = uniqueNormalizedSeriesIds.filter(
      (id) => Array.isArray(activityTagMap[id]) && activityTagMap[id].length > 0
    );
    if (tagIdsToClear.length > 0) {
      setActivityTagMap((previous) => {
        const next = { ...previous };
        for (const id of tagIdsToClear) delete next[id];
        return next;
      });
      await Promise.all(tagIdsToClear.map((id) => setActivityTags(id, []).catch(() => {})));
    }

    const lockIdsToClear = uniqueNormalizedSeriesIds.filter((id) => Boolean(lockedActivities[id]));
    if (lockIdsToClear.length > 0) {
      setLockedActivities((previous) => {
        const next = { ...previous };
        let changed = false;
        for (const id of lockIdsToClear) {
          if (next[id]) {
            delete next[id];
            changed = true;
          }
        }
        return changed ? next : previous;
      });
      await Promise.all(lockIdsToClear.map((id) => setActivityLocked(id, false).catch(() => {})));
    }

    await loadActivities();
    refreshTagSearchIfActive();
  };

  const handleDuplicateActivity = async (activity, timeOverride = null, options = {}) => {
    if (!calendarAccessToken) return null;
    const normalizedSourceId = activity?.id ? normalizeActivityId(activity.id) : null;
    if (normalizedSourceId && lockedActivities[normalizedSourceId]) {
      const message = "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนทำสำเนา";
      setError(message);
      throw new Error(message);
    }
    if (isAllDayActivity(activity)) {
      const message = "ไม่รองรับการทำสำเนากิจกรรมทั้งวัน";
      setError(message);
      throw new Error(message);
    }
    const baseActivities = Array.isArray(options?.referenceActivities) ? options.referenceActivities : activities;
    const scopeActivities = archivedActivityIds
      ? baseActivities.filter((item) => !item?.id || (!archivedActivityIds.has(item.id) && !archivedActivityIds.has(normalizeActivityId(item.id))))
      : baseActivities;
    const effectiveTimeOverride = timeOverride || findNextAvailableDuplicateSlot({ activities: scopeActivities, activity });
    if (!effectiveTimeOverride) {
      const message = "ทำสำเนาไม่ได้: วันนี้ไม่มีช่วงเวลาว่างที่สามารถวางสำเนาได้";
      setError(message);
      throw new Error(message);
    }
    const summary = typeof options?.summaryOverride === "string" && options.summaryOverride.trim()
      ? options.summaryOverride.trim()
      : nextActivityCopySummary(scopeActivities, activity.summary);
    const body = buildActivityDuplicateBody({
      activity,
      summary,
      timeOverride: effectiveTimeOverride
    });
    if (!body) {
      const message = "ไม่รองรับการทำสำเนากิจกรรมทั้งวัน";
      setError(message);
      throw new Error(message);
    }
    const existingEntries = overlapEntriesFromActivities(scopeActivities);
    const candidateEntries = activitySaveCandidateEntries({ activities: scopeActivities, existingId: null, activityBody: body });
    const duplicateViolation = detectScheduleConstraintDetail(existingEntries, candidateEntries);
    if (duplicateViolation) {
      const message = formatScheduleConstraintError(duplicateViolation, "ทำสำเนาไม่ได้");
      setError(message);
      throw new Error(message);
    }
    let created;
    try {
      created = await createActivity(calendarAccessToken, body);
    } catch (error) {
      clearTokenIfExpired(error);
      throw error;
    }
    const normalizedCreatedId = created?.id ? normalizeActivityId(created.id) : null;
    if (created?.id) {
      syncActivityNotification(created).catch((error) => setError(`ทำสำเนาสำเร็จ แต่ตั้งการแจ้งเตือนไม่สำเร็จ: ${error.message}`));
    }
    const existingCategoryId = activityCategoryMap[normalizedSourceId] || null;
    if (normalizedCreatedId && existingCategoryId) {
      setActivityCategoryMap((previous) => ({ ...previous, [normalizedCreatedId]: existingCategoryId }));
      try {
        await assignActivityCategory(normalizedCreatedId, existingCategoryId);
      } catch (error) {
        setError(`ทำสำเนากิจกรรมสำเร็จ แต่บันทึกหมวดหมู่ของสำเนาไม่สำเร็จ: ${error.message}`);
      }
    }
    const existingTags = activityTagMap[normalizedSourceId] || [];
    if (normalizedCreatedId && existingTags.length > 0) {
      setActivityTagMap((previous) => ({ ...previous, [normalizedCreatedId]: existingTags }));
      try {
        await setActivityTags(normalizedCreatedId, existingTags);
      } catch (error) {
        setError(`ทำสำเนากิจกรรมสำเร็จ แต่บันทึก tag ของสำเนาไม่สำเร็จ: ${error.message}`);
      }
    }
    if (created?.id && typeof setActivities === "function") {
      setActivities((previous) => (
        previous.some((item) => item.id === created.id) ? previous : [...previous, created]
      ));
    }
    if (!options?.skipReload) {
      await loadActivities({ silent: true });
      refreshTagSearchIfActive();
    }
    return created || null;
  };

  const handleMoveActivityToDay = async (
    activityId,
    dateStr,
    savedTimeChanges = [],
    { allowAutoSlotOnConflict = false } = {}
  ) => {
    if (!calendarAccessToken) return false;
    if (isBeforeMinCalendarDate(dateStr)) {
      setError("ไม่สามารถย้ายกิจกรรมไปยังวันที่ถูกล็อก (0 ม.ค. ค.ศ. 0 / ก่อน ค.ศ. 1)");
      return false;
    }
    const normalizedId = normalizeActivityId(activityId);
    if (lockedActivities[normalizedId]) {
      setError("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนย้ายวัน");
      return false;
    }
    const activity = activities.find((item) => item.id === activityId)
      || activities.find((item) => normalizeActivityId(item.id) === normalizedId);
    if (!activity) return false;
    const isAllDay = isAllDayActivity(activity);
    const preferredBody = buildActivityMoveBody({ activity, dateStr, savedTimeChanges });
    let body = preferredBody;

    const isArchivedItem = (item) => {
      if (!archivedActivityIds || !item?.id) return false;
      if (item.id === activity.id || normalizeActivityId(item.id) === normalizedId) return false;
      return archivedActivityIds.has(item.id) || archivedActivityIds.has(normalizeActivityId(item.id));
    };

    let scopeActivities = activities.filter((item) => !isArchivedItem(item));
    if (!isAllDay && typeof fetchActivities === "function" && typeof dateStr === "string") {
      const [year, month, dayNum] = dateStr.split("-").map(Number);
      if (Number.isFinite(year) && Number.isFinite(month) && Number.isFinite(dayNum)) {
        const rangeStart = new Date(year, month - 1, dayNum - 1, 0, 0, 0, 0);
        const rangeEnd = new Date(year, month - 1, dayNum + 2, 0, 0, 0, 0);
        try {
          const destItems = await fetchActivities(calendarAccessToken, rangeStart, rangeEnd);
          if (Array.isArray(destItems) && destItems.length > 0) {
            const byId = new Map(scopeActivities.map((item) => [item.id, item]));
            for (const destItem of destItems) {
              if (!destItem?.id || isArchivedItem(destItem)) continue;
              if (!byId.has(destItem.id)) byId.set(destItem.id, destItem);
            }
            scopeActivities = Array.from(byId.values());
          }
        } catch (fetchErr) {
          if (isCalendarAuthExpiredError(fetchErr)) {
            clearTokenIfExpired(fetchErr);
            throw fetchErr;
          }
          // Fall back gracefully to already-loaded activities if destination fetch fails.
        }
      }
    }

    const existingEntries = overlapEntriesFromActivities(scopeActivities);
    let candidateEntries = activitySaveCandidateEntries({
      activities: scopeActivities,
      existingId: activity.id,
      activityBody: body
    });
    const initialViolation = isAllDay
      ? null
      : detectScheduleConstraintDetail(existingEntries, candidateEntries);
    let moveViolation = initialViolation;
    if (moveViolation && allowAutoSlotOnConflict) {
      const fallbackBody = findAvailableMoveSlotOnDay({
        activities: scopeActivities,
        activity,
        dateStr,
        preferredBody
      });
      if (fallbackBody) {
        body = fallbackBody;
        candidateEntries = activitySaveCandidateEntries({
          activities: scopeActivities,
          existingId: activity.id,
          activityBody: body
        });
        moveViolation = detectScheduleConstraintDetail(existingEntries, candidateEntries);
      }
    }
    if (moveViolation) {
      const message = formatScheduleConstraintError(moveViolation, "ย้ายกิจกรรมไม่ได้");
      setError(message);
      throw new Error(message);
    }
    const conflict = await checkConflict(activity.id);
    let savedActivity;
    try {
      savedActivity = await updateActivity(calendarAccessToken, activity.id, body);
      syncActivityNotification(savedActivity).catch((error) => setError(`ย้ายกิจกรรมสำเร็จ แต่ตั้งการแจ้งเตือนไม่สำเร็จ: ${error.message}`));
    } catch (error) {
      clearTokenIfExpired(error);
      throw error;
    }
    if (conflict) setError("กิจกรรมนี้ถูกแก้ไขที่อื่นหลังจากโหลดข้อมูลล่าสุด — บันทึกทับข้อมูลนั้นแล้ว");
    const resolvedActivity = savedActivity?.id ? savedActivity : { ...activity, ...body };
    if (typeof setActivities === "function") {
      setActivities((previous) => previous.map((item) => (
        item.id === activity.id ? { ...item, ...resolvedActivity } : item
      )));
    }
    await loadActivities();
    refreshTagSearchIfActive();
    return {
      ok: true,
      activity: resolvedActivity,
      hadConflict: Boolean(initialViolation),
      conflictReason: initialViolation?.rule || initialViolation || null,
      requestedStart: preferredBody?.start?.dateTime ? new Date(preferredBody.start.dateTime) : null,
      requestedEnd: preferredBody?.end?.dateTime ? new Date(preferredBody.end.dateTime) : null
    };
  };

  const handleQuickUpdateSeries = async (recurringEventId, {
    summary = undefined,
    nextStart = null,
    nextEnd = null,
    moveToDateStr = null,
    referenceStart = null
  } = {}) => {
    if (!calendarAccessToken || !recurringEventId) return false;
    const normalizedSeriesId = normalizeActivityId(recurringEventId);
    if (lockedActivities[normalizedSeriesId]) {
      throw new Error("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไข");
    }

    let master;
    try {
      master = await getActivity(calendarAccessToken, recurringEventId);
    } catch (error) {
      clearTokenIfExpired(error);
      throw error;
    }
    if (!master?.id) {
      throw new Error("ไม่พบชุดกิจกรรมหลักใน Google Calendar");
    }

    const timeZone = master.start?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const isMasterAllDay = isAllDayActivity(master);

    // Fast path: rename only
    if (summary !== undefined && !nextStart && !moveToDateStr) {
      const trimmed = String(summary || "").trim();
      if (!trimmed || trimmed === (master.summary || "").trim()) return true;
      try {
        await updateActivity(calendarAccessToken, master.id, { summary: trimmed });
      } catch (error) {
        clearTokenIfExpired(error);
        throw error;
      }
      await loadActivities();
      refreshTagSearchIfActive();
      return true;
    }

    const masterStart = activityDate(master.start);
    const masterEnd = activityDate(master.end);
    if (!masterStart || !masterEnd || Number.isNaN(masterStart.getTime()) || Number.isNaN(masterEnd.getTime())) {
      throw new Error("ข้อมูลวันเวลาของชุดกิจกรรมไม่ถูกต้อง");
    }

    let updatedStart = new Date(masterStart);
    let updatedEnd = new Date(masterEnd);
    let deltaDays = 0;

    if (nextStart instanceof Date && nextEnd instanceof Date && !isMasterAllDay) {
      const durationMs = Math.max(5 * 60000, nextEnd.getTime() - nextStart.getTime());
      updatedStart = new Date(
        masterStart.getFullYear(),
        masterStart.getMonth(),
        masterStart.getDate(),
        nextStart.getHours(),
        nextStart.getMinutes(),
        0,
        0
      );
      updatedEnd = new Date(updatedStart.getTime() + durationMs);
    }

    if (moveToDateStr && referenceStart instanceof Date) {
      const refIso = toDateInputValue(referenceStart);
      deltaDays = Math.round(
        (new Date(`${moveToDateStr}T12:00:00`).getTime() - new Date(`${refIso}T12:00:00`).getTime()) / 86400000
      );
      if (deltaDays === 0) return true;
      updatedStart = new Date(updatedStart);
      updatedEnd = new Date(updatedEnd);
      updatedStart.setDate(updatedStart.getDate() + deltaDays);
      updatedEnd.setDate(updatedEnd.getDate() + deltaDays);
    }

    const canRewriteRule = Array.isArray(master.recurrence) && master.recurrence.length > 0 && isRuleEditable(master.recurrence);
    let nextRecurrence = undefined;
    if (canRewriteRule) {
      let repeatState = normalizeActivityRepeatState(parseRRule(master.recurrence, masterStart), MAX_REPEAT_OCCURRENCES);
      if (deltaDays !== 0) {
        if (repeatState.freq === "WEEKLY" && Array.isArray(repeatState.byDay) && repeatState.byDay.length > 0) {
          const shiftedByDay = repeatState.byDay
            .map((code) => {
              const idx = RRULE_WEEKDAYS.indexOf(code);
              if (idx < 0) return null;
              return RRULE_WEEKDAYS[(((idx + deltaDays) % 7) + 7) % 7];
            })
            .filter(Boolean);
          repeatState = {
            ...repeatState,
            byDay: RRULE_WEEKDAYS.filter((code) => shiftedByDay.includes(code))
          };
        }
        if (repeatState.end === "until" && repeatState.until) {
          repeatState = {
            ...repeatState,
            until: activityDatePlusDays(repeatState.until, deltaDays)
          };
        }
      }
      const ruleLine = buildRRule(repeatState, updatedStart, { isAllDay: isMasterAllDay });
      nextRecurrence = ruleLine ? [ruleLine] : [];
    }

    const body = {
      summary: summary !== undefined ? (String(summary).trim() || "(ไม่มีชื่อ)") : (master.summary || "(ไม่มีชื่อ)"),
      description: master.description ?? null,
      start: isMasterAllDay
        ? { date: toDateInputValue(updatedStart) }
        : { dateTime: updatedStart.toISOString(), timeZone },
      end: isMasterAllDay
        ? { date: toDateInputValue(updatedEnd) }
        : { dateTime: updatedEnd.toISOString(), timeZone },
      ...(nextRecurrence !== undefined ? { recurrence: nextRecurrence } : {})
    };

    await handleSaveActivity({
      activityBody: body,
      categoryId: activityCategoryMap[normalizedSeriesId] || null,
      tags: activityTagMap[normalizedSeriesId] || [],
      sheets: activitySheetMap?.[normalizedSeriesId] || [],
      existingId: master.id,
      resetSeriesExceptions: Boolean(canRewriteRule && Array.isArray(nextRecurrence) && nextRecurrence.length > 0)
    });
    return true;
  };

  return {
    handleSaveActivity,
    handleSaveActivityPlan,
    handleSaveTimes,
    handleFetchSeriesCount,
    handleDeleteActivity,
    handleDeleteSeries,
    handleDuplicateActivity,
    handleMoveActivityToDay,
    handleQuickUpdateSeries
  };
}
