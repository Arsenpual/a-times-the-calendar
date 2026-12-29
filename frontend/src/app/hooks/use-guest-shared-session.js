import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeActivityId } from "../../shared/lib/id-utils.js";
import { isCozyDeskLocalhostAllowed } from "../../shared/lib/cozy-availability.js";
import { fetchPublicSharedActivity } from "../../features/activity/api/shares.js";
import {
  expandSharedActivityEvents,
  getSharedActivityAnchorDate,
  parseShareIdFromLocation,
  shareToGuestCalendarEvent,
  validateSharedActivityForTimeline
} from "../../features/activity/lib/activity-share-utils.js";
import {
  persistGuestModeEnabled,
  readInitialGuestModeEnabled,
  useGuestLocalActivities
} from "../../features/activity/hooks/use-guest-local-activities.js";

const GUEST_SHARE_CATEGORY = { id: "shared-activity", name: "กิจกรรมที่แชร์", color: "#2f5bd8" };

export function useGuestSharedSession({
  firebaseUser,
  mode,
  setMode,
  setAccountMenuOpen,
  setSettingsOpen,
  handleLogout,
  selectDayDate,
  weekSpineViewMode,
  setWeekSpineView,
  visibleActivities,
  categories,
  displayedActivityCategoryMap,
  activityTagMap,
  activitySheetMap,
  lockedActivities,
  tagSearchTerms,
  archivedActivityIds,
  openEditActivity,
  handleCreateCategory = null,
  handleSaveActivity = null
}) {
  const guestLocal = useGuestLocalActivities();
  const [guestModeEnabled, setGuestModeEnabled] = useState(() => readInitialGuestModeEnabled());
  const [sharedActivityId, setSharedActivityId] = useState(() => parseShareIdFromLocation());
  const [sharedActivityStatus, setSharedActivityStatus] = useState(() =>
    parseShareIdFromLocation() ? "loading" : "idle"
  );
  const [sharedActivity, setSharedActivity] = useState(null);
  const [sharedActivityError, setSharedActivityError] = useState("");
  const [sharedDetailOpen, setSharedDetailOpen] = useState(false);
  const [sharedEntryPromptOpen, setSharedEntryPromptOpen] = useState(false);
  const [sharedPreviewActive, setSharedPreviewActive] = useState(false);
  const [sharedPreviewFocus, setSharedPreviewFocus] = useState(null);
  const [guestBannerDismissed, setGuestBannerDismissed] = useState(false);
  const promptedShareIdRef = useRef(null);
  const [sharedImportedLocally, setSharedImportedLocally] = useState(false);
  const [sharedImporting, setSharedImporting] = useState(false);
  const [sharedImportError, setSharedImportError] = useState("");
  const [guestFeatureToast, setGuestFeatureToast] = useState("");
  const guestToastTimerRef = useRef(null);
  const [sharedSaveToast, setSharedSaveToast] = useState("");
  const sharedSaveToastTimerRef = useRef(null);

  const isGuestShareMode = !firebaseUser && (guestModeEnabled || Boolean(sharedActivityId));
  const effectiveMode = isGuestShareMode && mode !== "dashboard" ? "activity" : mode;

  const enterGuestMode = useCallback(() => {
    setMode("activity");
    setGuestBannerDismissed(false);
    setGuestModeEnabled(true);
    persistGuestModeEnabled(true);
  }, [setMode]);

  const handleEnterGuestModeFromAccount = useCallback(async () => {
    setAccountMenuOpen(false);
    setSettingsOpen(false);
    if (firebaseUser) {
      enterGuestMode();
      try {
        await handleLogout();
      } catch (logoutError) {
        setGuestModeEnabled(false);
        persistGuestModeEnabled(false);
        throw logoutError;
      }
      return;
    }
    enterGuestMode();
  }, [setAccountMenuOpen, setSettingsOpen, firebaseUser, enterGuestMode, handleLogout]);

  useEffect(() => {
    if (isGuestShareMode && mode !== "activity" && mode !== "dashboard") {
      setMode("activity");
    }
  }, [isGuestShareMode, mode, setMode]);

  useEffect(() => {
    if (!firebaseUser && sharedActivityId && !guestModeEnabled) {
      setGuestModeEnabled(true);
      persistGuestModeEnabled(true);
    }
  }, [firebaseUser, sharedActivityId, guestModeEnabled]);

  useEffect(() => {
    if (
      sharedActivityId &&
      sharedActivityStatus === "ready" &&
      sharedActivity &&
      promptedShareIdRef.current !== sharedActivityId
    ) {
      promptedShareIdRef.current = sharedActivityId;
      setSharedEntryPromptOpen(true);
    }
  }, [sharedActivityId, sharedActivityStatus, sharedActivity]);

  const exitGuestMode = useCallback(() => {
    setGuestModeEnabled(false);
    setGuestBannerDismissed(false);
    persistGuestModeEnabled(false);
    setMode("activity");
    setSharedActivityId(null);
    setSharedActivity(null);
    setSharedActivityStatus("idle");
    setSharedPreviewActive(false);
    setSharedImportError("");
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("share");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      } catch {
        // ignore
      }
    }
  }, [setMode]);

  useEffect(() => () => {
    window.clearTimeout(guestToastTimerRef.current);
    window.clearTimeout(sharedSaveToastTimerRef.current);
  }, []);

  const notifyGuestLimitation = useCallback((featureLabel) => {
    setGuestFeatureToast(
      `ฟีเจอร์ "${featureLabel}" ใช้งานไม่ได้ในโหมดผู้เยี่ยมชม — กรุณาเข้าสู่ระบบเพื่อใช้งานเต็มรูปแบบ`
    );
    window.clearTimeout(guestToastTimerRef.current);
    guestToastTimerRef.current = window.setTimeout(() => setGuestFeatureToast(""), 4200);
  }, []);

  const notifySaveSharedRequired = useCallback((actionLabel = "แก้ไข") => {
    setSharedImportError("");
    setSharedSaveToast(
      `กิจกรรมที่แชร์นี้ยังไม่ได้บันทึกลงไทม์ไลน์ — กรุณากดบันทึกลงไทม์ไลน์ก่อน เพื่อ${actionLabel}กิจกรรมต่อ`
    );
    window.clearTimeout(sharedSaveToastTimerRef.current);
    sharedSaveToastTimerRef.current = window.setTimeout(() => setSharedSaveToast(""), 5200);
  }, []);

  const handleSelectAppMode = useCallback((nextMode) => {
    if (nextMode === "cozy" && !isCozyDeskLocalhostAllowed()) {
      return;
    }
    if (isGuestShareMode && nextMode !== "activity" && nextMode !== "dashboard") {
      const modeLabel = nextMode === "reminder" ? "Reminder Mode" : nextMode === "cozy" ? "Cozy Desk" : nextMode;
      notifyGuestLimitation(modeLabel);
      return;
    }
    setMode(nextMode);
  }, [isGuestShareMode, notifyGuestLimitation, setMode]);

  const focusSharedActivityPreview = useCallback((shareData) => {
    if (!shareData) return;
    const anchor = getSharedActivityAnchorDate(shareData);
    let startMinutes = null;
    let durationMinutes = 60;
    if (!shareData.isAllDay && shareData.startDateTime) {
      const startDt = new Date(shareData.startDateTime);
      if (!Number.isNaN(startDt.getTime())) {
        startMinutes = startDt.getHours() * 60 + startDt.getMinutes();
        const endDt = shareData.endDateTime ? new Date(shareData.endDateTime) : null;
        if (endDt && !Number.isNaN(endDt.getTime()) && endDt.getTime() > startDt.getTime()) {
          durationMinutes = Math.max(15, Math.round((endDt.getTime() - startDt.getTime()) / 60000));
        }
      }
    }
    selectDayDate(anchor);
    setWeekSpineView("week");
    setSharedPreviewFocus({ date: anchor, startMinutes, durationMinutes, nonce: Date.now() });
  }, [selectDayDate, setWeekSpineView]);

  const handlePreviewSharedInApp = useCallback(() => {
    setSharedEntryPromptOpen(false);
    setSharedPreviewActive(true);
    setSharedImportError("");
    if (sharedActivity) {
      focusSharedActivityPreview(sharedActivity);
    }
  }, [sharedActivity, focusSharedActivityPreview]);

  const handleDismissEntryPrompt = useCallback(() => {
    setSharedEntryPromptOpen(false);
  }, []);

  const loadSharedActivity = useCallback(async (id, signal) => {
    if (!id) return;
    setSharedActivityStatus("loading");
    setSharedActivityError("");
    setSharedPreviewActive(false);
    setSharedImportedLocally(false);
    setSharedImportError("");
    try {
      const data = await fetchPublicSharedActivity(id, { signal });
      if (signal?.aborted) return;
      setSharedActivity(data);
      setSharedActivityStatus("ready");
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      setSharedActivityError(err?.message || "ไม่สามารถโหลดข้อมูลกิจกรรมได้");
      setSharedActivityStatus(err?.status === 404 ? "not_found" : "error");
    }
  }, []);

  useEffect(() => {
    if (!sharedActivityId) return undefined;
    const controller = new AbortController();
    void loadSharedActivity(sharedActivityId, controller.signal);
    return () => controller.abort();
  }, [sharedActivityId, loadSharedActivity]);

  const dismissSharedActivity = useCallback(() => {
    setSharedActivityId(null);
    setSharedActivity(null);
    setSharedActivityStatus("idle");
    setSharedDetailOpen(false);
    setSharedEntryPromptOpen(false);
    setSharedPreviewActive(false);
    setSharedImportError("");
    setSharedSaveToast("");
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("share");
        window.history.replaceState({}, "", url.pathname + url.search + url.hash);
      } catch {
        // ignore history error
      }
    }
  }, []);

  const guestSharedEvents = useMemo(
    () => (sharedPreviewActive && sharedActivity && !sharedImportedLocally
      ? expandSharedActivityEvents(sharedActivity).map((ev) => ({ ...ev, isSharedPreview: true }))
      : []),
    [sharedPreviewActive, sharedActivity, sharedImportedLocally]
  );

  const guestSharedEventIdSet = useMemo(
    () => new Set(guestSharedEvents.map((ev) => ev.id)),
    [guestSharedEvents]
  );

  const isUnsavedSharedTarget = useCallback((target) => {
    if (guestSharedEvents.length === 0) return false;
    if (Array.isArray(target)) {
      return target.some((entry) => {
        const id = typeof entry === "string" ? entry : entry?.id;
        return Boolean(id && (guestSharedEventIdSet.has(id) || guestSharedEvents.some((ev) => ev.recurringEventId === id || normalizeActivityId(ev.id) === normalizeActivityId(id))));
      });
    }
    const id = typeof target === "string" ? target : target?.id;
    if (!id) return false;
    const norm = normalizeActivityId(id);
    return (
      guestSharedEventIdSet.has(id) ||
      guestSharedEvents.some((ev) => ev.recurringEventId === id || normalizeActivityId(ev.id) === norm)
    );
  }, [guestSharedEvents, guestSharedEventIdSet]);

  const handleImportSharedToLocal = useCallback(async () => {
    if (!sharedActivity || sharedImportedLocally || sharedImporting) return false;
    const existingTimelineActivities = isGuestShareMode ? guestLocal.activities : visibleActivities;
    const validation = validateSharedActivityForTimeline(sharedActivity, existingTimelineActivities);
    if (!validation.ok) {
      setSharedImportError(validation.errorMessage);
      setSharedSaveToast(validation.errorMessage);
      window.clearTimeout(sharedSaveToastTimerRef.current);
      sharedSaveToastTimerRef.current = window.setTimeout(() => setSharedSaveToast(""), 7500);
      return false;
    }

    if (isGuestShareMode) {
      guestLocal.importSharedActivity(sharedActivity);
      setSharedImportedLocally(true);
      setSharedPreviewActive(true);
      setSharedEntryPromptOpen(false);
      setSharedDetailOpen(false);
      setSharedSaveToast("");
      setSharedImportError("");
      focusSharedActivityPreview(sharedActivity);
      return true;
    }

    if (!handleSaveActivity) return false;
    setSharedImporting(true);
    setSharedImportError("");
    try {
      let targetCategoryId = null;
      const shareCatName = typeof sharedActivity?.category?.name === "string"
        ? sharedActivity.category.name.trim()
        : "";
      if (shareCatName) {
        const existingCat = (categories || []).find(
          (c) => String(c?.name || "").trim().toLowerCase() === shareCatName.toLowerCase()
        );
        if (existingCat?.id) {
          targetCategoryId = existingCat.id;
        } else if (handleCreateCategory) {
          const created = await handleCreateCategory(
            shareCatName,
            sharedActivity.category?.color || "#2f5bd8"
          );
          if (created?.id) targetCategoryId = created.id;
        }
      }

      const eventShape = shareToGuestCalendarEvent(sharedActivity);
      const activityBody = {
        summary: eventShape.summary,
        start: eventShape.start,
        end: eventShape.end
      };
      if (eventShape.description) activityBody.description = eventShape.description;
      if (eventShape.location) activityBody.location = eventShape.location;
      if (Array.isArray(eventShape.recurrence) && eventShape.recurrence.length > 0) {
        activityBody.recurrence = eventShape.recurrence;
      }

      const saved = await handleSaveActivity({
        activityBody,
        categoryId: targetCategoryId,
        tags: [],
        sheets: Array.isArray(sharedActivity.links) ? sharedActivity.links : []
      });
      if (saved === false) {
        return false;
      }
      setSharedImportedLocally(true);
      setSharedPreviewActive(true);
      setSharedEntryPromptOpen(false);
      setSharedDetailOpen(false);
      setSharedSaveToast("");
      setSharedImportError("");
      focusSharedActivityPreview(sharedActivity);
      return true;
    } catch (err) {
      const msg = err?.message || "ไม่สามารถบันทึกลง Timeline ได้ กรุณาลองใหม่";
      setSharedImportError(msg);
      setSharedSaveToast(msg);
      window.clearTimeout(sharedSaveToastTimerRef.current);
      sharedSaveToastTimerRef.current = window.setTimeout(() => setSharedSaveToast(""), 7500);
      return false;
    } finally {
      setSharedImporting(false);
    }
  }, [
    sharedActivity,
    sharedImportedLocally,
    sharedImporting,
    isGuestShareMode,
    guestLocal,
    visibleActivities,
    categories,
    handleCreateCategory,
    handleSaveActivity,
    focusSharedActivityPreview
  ]);

  const effectiveTimelineActivities = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.activities : visibleActivities;
    if (guestSharedEvents.length === 0) return base;
    const existingIds = new Set(base.map((ev) => ev.id));
    const additions = guestSharedEvents.filter((ev) => !existingIds.has(ev.id));
    return additions.length > 0 ? [...additions, ...base] : base;
  }, [isGuestShareMode, guestLocal.activities, guestSharedEvents, visibleActivities]);

  const effectiveSharedCategory = useMemo(() => {
    const name = typeof sharedActivity?.category?.name === "string" ? sharedActivity.category.name.trim() : "";
    if (!name) return GUEST_SHARE_CATEGORY;
    const color = /^#[0-9a-fA-F]{6}$/.test(String(sharedActivity?.category?.color || ""))
      ? sharedActivity.category.color
      : GUEST_SHARE_CATEGORY.color;
    return { id: GUEST_SHARE_CATEGORY.id, name, color };
  }, [sharedActivity?.category]);

  const effectiveTimelineCategories = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.categories : categories;
    if (guestSharedEvents.length > 0 && !base.some((c) => c.id === effectiveSharedCategory.id)) {
      return [...base, effectiveSharedCategory];
    }
    return base;
  }, [isGuestShareMode, guestLocal.categories, guestSharedEvents, categories, effectiveSharedCategory]);

  const effectiveTimelineCategoryMap = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.activityCategoryMap : displayedActivityCategoryMap;
    if (guestSharedEvents.length === 0) return base;
    const next = { ...base };
    for (const ev of guestSharedEvents) {
      next[normalizeActivityId(ev.id)] = GUEST_SHARE_CATEGORY.id;
      next[ev.id] = GUEST_SHARE_CATEGORY.id;
    }
    return next;
  }, [isGuestShareMode, guestLocal.activityCategoryMap, guestSharedEvents, displayedActivityCategoryMap]);

  const effectiveTimelineTagMap = isGuestShareMode ? guestLocal.activityTagMap : activityTagMap;
  const effectiveTimelineSheetMap = useMemo(() => {
    const base = isGuestShareMode ? guestLocal.activitySheetMap : activitySheetMap;
    const sharedLinks = Array.isArray(sharedActivity?.links) ? sharedActivity.links : [];
    if (guestSharedEvents.length === 0 || sharedLinks.length === 0) return base;
    const next = { ...base };
    for (const ev of guestSharedEvents) {
      next[normalizeActivityId(ev.id)] = sharedLinks;
      next[ev.id] = sharedLinks;
    }
    return next;
  }, [isGuestShareMode, guestLocal.activitySheetMap, activitySheetMap, sharedActivity?.links, guestSharedEvents]);

  const guestTagFilteredActivities = useMemo(() => {
    if (!isGuestShareMode || tagSearchTerms.length === 0) return effectiveTimelineActivities;
    const loweredTerms = tagSearchTerms.map((term) => String(term).toLowerCase());
    return effectiveTimelineActivities.filter((activity) => {
      if (archivedActivityIds?.has?.(activity.id)) return false;
      const tags = effectiveTimelineTagMap[normalizeActivityId(activity.id)] || [];
      return tags.some((tag) => {
        const lowerTag = String(tag).toLowerCase();
        return loweredTerms.some((term) => lowerTag.includes(term));
      });
    });
  }, [isGuestShareMode, tagSearchTerms, effectiveTimelineActivities, effectiveTimelineTagMap, archivedActivityIds]);

  const effectiveLockedActivities = useMemo(
    () => (isGuestShareMode ? guestLocal.lockedActivities : lockedActivities),
    [isGuestShareMode, guestLocal.lockedActivities, lockedActivities]
  );

  const handleGuestEditSeries = useCallback(
    async (activity) => {
      const master = guestLocal.getSeriesMaster(activity);
      if (!master) {
        openEditActivity(activity);
        return true;
      }
      openEditActivity(master, { asSeries: true });
      return true;
    },
    [guestLocal, openEditActivity]
  );

  return {
    guestLocal,
    isGuestShareMode,
    effectiveMode,
    sharedActivityId,
    sharedActivityStatus,
    sharedActivity,
    sharedActivityError,
    sharedDetailOpen,
    setSharedDetailOpen,
    sharedEntryPromptOpen,
    setSharedEntryPromptOpen,
    sharedPreviewActive,
    sharedPreviewFocus,
    handlePreviewSharedInApp,
    handleDismissEntryPrompt,
    guestBannerDismissed,
    setGuestBannerDismissed,
    sharedImportedLocally,
    sharedImporting,
    sharedImportError,
    guestFeatureToast,
    sharedSaveToast,
    enterGuestMode,
    handleEnterGuestModeFromAccount,
    exitGuestMode,
    notifyGuestLimitation,
    notifySaveSharedRequired,
    handleSelectAppMode,
    loadSharedActivity,
    dismissSharedActivity,
    guestSharedEventIdSet,
    isUnsavedSharedTarget,
    handleImportSharedToLocal,
    effectiveTimelineActivities,
    effectiveTimelineCategories,
    effectiveTimelineCategoryMap,
    effectiveTimelineTagMap,
    effectiveTimelineSheetMap,
    guestTagFilteredActivities,
    effectiveLockedActivities,
    handleGuestEditSeries
  };
}
