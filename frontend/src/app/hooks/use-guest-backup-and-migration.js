import { useCallback, useMemo, useState } from "react";
import { normalizeActivityId } from "../../shared/lib/id-utils.js";
import {
  downloadGuestBackupJson,
  downloadGuestCalendarIcs,
  parseGuestBackupJson
} from "../../features/activity/lib/guest-backup-utils.js";

/**
 * Owns Guest Mode local backup/restore (.json), full calendar export (.ics),
 * and one-click migration of Guest activities into a signed-in Google Calendar account.
 */
export function useGuestBackupAndMigration({
  firebaseUser,
  guestLocal,
  categories,
  handleCreateCategory,
  handleSaveActivity,
  setError
}) {
  const [guestMigrationDismissed, setGuestMigrationDismissed] = useState(false);
  const [guestMigrating, setGuestMigrating] = useState(false);
  const [guestMigrationProgress, setGuestMigrationProgress] = useState(null);
  const [guestMigrationError, setGuestMigrationError] = useState("");

  const guestMigratableCount = useMemo(() => {
    const seenSeries = new Set();
    let count = 0;
    for (const act of guestLocal.activities || []) {
      if (act?.recurringEventId && Array.isArray(act.recurrence) && act.recurrence.length > 0) {
        if (seenSeries.has(act.recurringEventId)) continue;
        seenSeries.add(act.recurringEventId);
      }
      count += 1;
    }
    return count;
  }, [guestLocal.activities]);

  const handleExportGuestIcs = useCallback(() => {
    if (!guestLocal.activities.length) {
      setError("ยังไม่มีกิจกรรมในโหมดผู้เยี่ยมชมสำหรับส่งออก");
      return;
    }
    downloadGuestCalendarIcs(guestLocal.activities, guestLocal.activitySheetMap);
  }, [guestLocal.activities, guestLocal.activitySheetMap, setError]);

  const handleExportGuestBackup = useCallback(() => {
    downloadGuestBackupJson(guestLocal);
  }, [guestLocal]);

  const handleImportGuestBackup = useCallback(async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseGuestBackupJson(text);
      guestLocal.restoreBackup(parsed);
    } catch (err) {
      setError(err?.message || "นำเข้าไฟล์สำรองไม่สำเร็จ");
    }
  }, [guestLocal, setError]);

  const handleMigrateGuestToAccount = useCallback(async () => {
    if (guestMigrating || !firebaseUser) return;
    setGuestMigrating(true);
    setGuestMigrationError("");
    try {
      const catByLowerName = new Map(
        (categories || []).map((c) => [String(c.name || "").trim().toLowerCase(), c.id])
      );
      const guestCatById = new Map((guestLocal.categories || []).map((c) => [c.id, c]));

      const seenSeries = new Set();
      const itemsToMigrate = [];
      for (const act of guestLocal.activities || []) {
        if (!act?.start || !act?.end) continue;
        if (act.recurringEventId && Array.isArray(act.recurrence) && act.recurrence.length > 0) {
          if (seenSeries.has(act.recurringEventId)) continue;
          seenSeries.add(act.recurringEventId);
        }
        itemsToMigrate.push(act);
      }

      setGuestMigrationProgress({ done: 0, total: itemsToMigrate.length });

      for (let i = 0; i < itemsToMigrate.length; i += 1) {
        const act = itemsToMigrate[i];
        const normId = normalizeActivityId(act.id);
        const guestCatId = guestLocal.activityCategoryMap?.[normId] || null;
        let targetCategoryId = null;

        if (guestCatId && guestCatById.has(guestCatId)) {
          const gCat = guestCatById.get(guestCatId);
          const key = String(gCat.name || "").trim().toLowerCase();
          if (catByLowerName.has(key)) {
            targetCategoryId = catByLowerName.get(key);
          } else {
            const createdCat = await handleCreateCategory(gCat.name, gCat.color);
            if (createdCat?.id) {
              catByLowerName.set(key, createdCat.id);
              targetCategoryId = createdCat.id;
            }
          }
        }

        const body = {
          summary: act.summary || "(ไม่มีชื่อกิจกรรม)",
          start: act.start,
          end: act.end
        };
        if (act.description) body.description = act.description;
        if (act.location) body.location = act.location;
        if (Array.isArray(act.recurrence) && act.recurrence.length > 0) {
          body.recurrence = act.recurrence;
        }

        await handleSaveActivity({
          activityBody: body,
          categoryId: targetCategoryId,
          tags: guestLocal.activityTagMap?.[normId] || [],
          sheets: guestLocal.activitySheetMap?.[normId] || [],
          skipReload: i < itemsToMigrate.length - 1
        });
        setGuestMigrationProgress({ done: i + 1, total: itemsToMigrate.length });
      }

      guestLocal.clearAllGuestData();
      setGuestMigrationDismissed(true);
    } catch (err) {
      setGuestMigrationError(err?.message || "นำเข้าข้อมูลบางส่วนไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setGuestMigrating(false);
    }
  }, [
    guestMigrating,
    firebaseUser,
    categories,
    guestLocal,
    handleCreateCategory,
    handleSaveActivity
  ]);

  return {
    guestMigrationDismissed,
    setGuestMigrationDismissed,
    guestMigrating,
    guestMigrationProgress,
    guestMigrationError,
    guestMigratableCount,
    handleExportGuestIcs,
    handleExportGuestBackup,
    handleImportGuestBackup,
    handleMigrateGuestToAccount
  };
}
