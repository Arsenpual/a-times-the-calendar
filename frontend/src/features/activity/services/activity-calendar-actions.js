import { applyTimeDraft } from "../lib/planner-time-draft.js";
import { activityDate, isBeforeMinCalendarDate, toDateInputValue } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  detectScheduleConstraintDetail,
  formatScheduleConstraintError
} from "../../../domains/schedule/timeline-layout.js";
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
  expandRepeatOccurrences,
  isRuleEditable,
  MAX_REPEAT_OCCURRENCES,
  parseRRule,
  RRULE_WEEKDAYS
} from "../lib/rrule-utils.js";
import { activityDatePlusDays, normalizeActivityRepeatState } from "../lib/activity-modal-logic.js";
import { hasActivityBuffer, normalizeActivityBuffer, sameActivityBuffer } from "../../../domains/schedule/activity-buffer.js";
import { createCalendarLifecycleAndTransferActions } from "./activity-calendar-lifecycle-actions.js";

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
  refreshTagSearchIfActive,
  onStageFailedReplacement = null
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

    const isArchivedForSave = (item) => {
      if (!archivedActivityIds || !item?.id) return false;
      if (existingId && (item.id === existingId || item.recurringEventId === existingId)) return false;
      return archivedActivityIds.has(item.id) || archivedActivityIds.has(normalizeActivityId(item.id));
    };

    let scopeActivities = activities.filter((item) => !isArchivedForSave(item));
    const isBodyAllDay = isAllDayActivity(activityBody);
    if (!isBodyAllDay && typeof fetchActivities === "function") {
      const bodyStart = activityDate(activityBody?.start);
      const bodyEnd = activityDate(activityBody?.end);
      if (bodyStart instanceof Date && bodyEnd instanceof Date && !Number.isNaN(bodyStart.getTime()) && !Number.isNaN(bodyEnd.getTime())) {
        const occurrences = Array.isArray(activityBody?.recurrence) && activityBody.recurrence.length > 0
          ? expandRepeatOccurrences(activityBody.recurrence, bodyStart, bodyEnd, MAX_REPEAT_OCCURRENCES)
          : [{ start: bodyStart, end: bodyEnd }];
        if (occurrences.length > 0) {
          const minStartMs = Math.min(...occurrences.map((occ) => occ.start.getTime()));
          const maxEndMs = Math.max(...occurrences.map((occ) => occ.end.getTime()));
          const rangeStart = new Date(minStartMs);
          rangeStart.setHours(0, 0, 0, 0);
          rangeStart.setDate(rangeStart.getDate() - 1);
          const rangeEnd = new Date(maxEndMs);
          rangeEnd.setHours(23, 59, 59, 999);
          rangeEnd.setDate(rangeEnd.getDate() + 1);
          try {
            const spanItems = await fetchActivities(calendarAccessToken, rangeStart, rangeEnd);
            if (Array.isArray(spanItems) && spanItems.length > 0) {
              const byId = new Map(scopeActivities.map((item) => [item.id, item]));
              for (const spanItem of spanItems) {
                if (!spanItem?.id || isArchivedForSave(spanItem)) continue;
                if (!byId.has(spanItem.id)) byId.set(spanItem.id, spanItem);
              }
              scopeActivities = Array.from(byId.values());
            }
          } catch (fetchErr) {
            if (isCalendarAuthExpiredError(fetchErr)) {
              clearTokenIfExpired(fetchErr);
              throw fetchErr;
            }
          }
        }
      }
    }

    const candidateEntries = activitySaveCandidateEntries({ activities: scopeActivities, existingId, activityBody });
    const rawViolation = detectScheduleConstraintDetail(overlapEntriesFromActivities(scopeActivities), candidateEntries);
    if (rawViolation) {
      let violation = rawViolation;
      if (existingId && rawViolation.at instanceof Date) {
        const unrelatedEntries = overlapEntriesFromActivities(
          scopeActivities.filter((item) => item.id !== existingId && item.recurringEventId !== existingId)
        );
        const atMs = rawViolation.at.getTime();
        const atBucket = Math.floor(atMs / 60000);
        const unrelatedTitles = [];
        for (const entry of unrelatedEntries) {
          if (entry?.isAllDay) continue;
          const s = entry?.start instanceof Date ? entry.start.getTime() : NaN;
          const e = entry?.end instanceof Date ? entry.end.getTime() : NaN;
          if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;
          const matches = rawViolation.rule === "same-start-time"
            ? Math.floor(s / 60000) === atBucket
            : s <= atMs && e > atMs;
          const label = String(entry.title || "").trim();
          if (matches && label && !unrelatedTitles.includes(label)) {
            unrelatedTitles.push(label);
            if (unrelatedTitles.length >= 3) break;
          }
        }
        if (unrelatedTitles.length > 0) {
          violation = { ...rawViolation, conflictingTitles: unrelatedTitles };
        }
      }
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

    if (shouldReplaceSeriesCleanly) {
      // Three distinct overlap roles for recurring-series replacement:
      //   1. Unrelated overlapping activities (#1) — untouched throughout.
      //   2. Target series being edited & replaced (#2) — deleted before saving #3.
      //   3. Auto-generated replacement draft (#3) — staged in temporary layer 3 first.
      const oldSeriesActivities = activities.filter(
        (activity) => activity.recurringEventId === existingId || activity.id === existingId
      );
      const oldNormalizedId = normalizeActivityId(existingId);
      const oldSeriesNormalizedIds = [
        ...new Set([oldNormalizedId, ...oldSeriesActivities.map((a) => normalizeActivityId(a.id))].filter(Boolean))
      ];
      if (oldSeriesNormalizedIds.some((id) => lockedActivities[id])) {
        throw new Error("บางกิจกรรมในชุดนี้ถูกล็อกไว้ — ปลดล็อกทั้งหมดก่อนแก้ไข");
      }

      // Step 1: Stage #3 in temporary staging memory (NOT written to Google Calendar yet).
      const stagedReplacement = {
        id: `duplicate-draft:replace-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        isStagedDuplicate: true,
        isStagedReplacement: true,
        replacesSeriesId: existingId,
        summary: activityBody.summary || "(ไม่มีชื่อ)",
        description: activityBody.description || "",
        location: activityBody.location || "",
        start: activityBody.start,
        end: activityBody.end,
        recurrence: activityBody.recurrence,
        activityBody,
        categoryId: categoryId || null,
        tags: Array.isArray(tags) ? tags : [],
        sheets: Array.isArray(sheets) ? sheets : [],
        buffer
      };

      // Step 2: Delete #2 first so only #1 and staged #3 remain (passes 2-layer overlap rule).
      try {
        await deleteActivity(calendarAccessToken, existingId);
      } catch (error) {
        clearTokenIfExpired(error);
        throw error;
      }
      if (typeof setActivities === "function") {
        setActivities((previous) => (
          previous.filter((item) => item.id !== existingId && item.recurringEventId !== existingId)
        ));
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

      // Step 3: Save #3 onto Google Calendar now that #2 is gone (<= 2 overlapping layers).
      try {
        savedActivity = await createActivity(calendarAccessToken, stagedReplacement.activityBody);
      } catch (error) {
        clearTokenIfExpired(error);
        onStageFailedReplacement?.({
          ...stagedReplacement,
          error: error?.message || "บันทึกชุดกิจกรรมใหม่ไม่สำเร็จ"
        });
        const recoveryError = new Error(
          `ลบชุดกิจกรรมเดิมแล้ว แต่บันทึกชุดใหม่ไม่สำเร็จ — เก็บฉบับร่างไว้ในพื้นที่สำรองให้แล้ว กดบันทึกอีกครั้งเพื่อลองใหม่: ${error.message}`
        );
        setError(recoveryError.message);
        throw recoveryError;
      }

      await persistCreatedActivityMetadata(savedActivity, categoryId, tags, sheets, buffer);

      const newNormalizedId = normalizeActivityId(savedActivity?.id);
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
    } else {
      try {
        savedActivity = existingId
          ? await updateActivity(calendarAccessToken, existingId, activityBody)
          : await createActivity(calendarAccessToken, activityBody);
      } catch (error) {
        if (previousActivities) setActivities(previousActivities);
        clearTokenIfExpired(error);
        throw error;
      }

      await persistCreatedActivityMetadata(savedActivity, categoryId, tags, sheets, buffer);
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

  const lifecycleActions = createCalendarLifecycleAndTransferActions({
    calendarAccessToken,
    activities,
    setActivities,
    archivedActivityIds,
    activityCategoryMap,
    setActivityCategoryMap,
    activityTagMap,
    setActivityTagMap,
    activitySheetMap,
    activityBufferMap,
    setActivityBufferMap,
    lockedActivities,
    setLockedActivities,
    fetchActivities,
    getActivity,
    createActivity,
    updateActivity,
    deleteActivity,
    fetchRecurringInstances,
    assignActivityCategory,
    setActivityTags,
    setActivityBuffer,
    setActivityLocked,
    deleteActivityNotification,
    deleteActivityNotificationsBatch,
    syncActivityNotification,
    clearTokenIfExpired,
    checkConflict,
    isCalendarAuthExpiredError,
    setError,
    loadActivities,
    refreshTagSearchIfActive,
    isAllDayActivity,
    handleSaveActivity
  });

  return {
    handleSaveActivity,
    handleSaveActivityPlan,
    handleSaveTimes,
    ...lifecycleActions
  };
}
