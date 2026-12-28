import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normalizeActivityId } from "../../shared/lib/id-utils.js";
import { fetchPublicSharedActivity } from "../../features/activity/api/shares.js";
import {
  expandSharedActivityEvents,
  getSharedActivityAnchorDate,
  parseShareIdFromLocation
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
  openEditActivity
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
  const [sharedPreviewFocus, setSharedPreviewFocus] = useState(null);
  const [guestBannerDismissed, setGuestBannerDismissed] = useState(false);
  const promptedShareIdRef = useRef(null);
  const [sharedImportedLocally, setSharedImportedLocally] = useState(false);
  const [guestFeatureToast, setGuestFeatureToast] = useState("");
  const guestToastTimerRef = useRef(null);
  const [sharedSaveToast, setSharedSaveToast] = useState("");
  const sharedSaveToastTimerRef = useRef(null);

  const isGuestShareMode = !firebaseUser && (guestModeEnabled || Boolean(sharedActivityId));
  const effectiveMode = isGuestShareMode ? "activity" : mode;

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
    if (isGuestShareMode && mode !== "activity") {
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
      isGuestShareMode &&
      sharedActivityId &&
      sharedActivityStatus === "ready" &&
      sharedActivity &&
      promptedShareIdRef.current !== sharedActivityId
    ) {
      promptedShareIdRef.current = sharedActivityId;
      setSharedEntryPromptOpen(true);
    }
  }, [isGuestShareMode, sharedActivityId, sharedActivityStatus, sharedActivity]);

  const exitGuestMode = useCallback(() => {
    setGuestModeEnabled(false);
    setGuestBannerDismissed(false);
    persistGuestModeEnabled(false);
    setMode("activity");
    setSharedActivityId(null);
    setSharedActivity(null);
    setSharedActivityStatus("idle");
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
    setSharedSaveToast(
      `กิจกรรมที่แชร์นี้ยังไม่ได้บันทึกลงอุปกรณ์ — กรุณากดบันทึกลงอุปกรณ์นี้ก่อน เพื่อ${actionLabel}กิจกรรมต่อ`
    );
    window.clearTimeout(sharedSaveToastTimerRef.current);
    sharedSaveToastTimerRef.current = window.setTimeout(() => setSharedSaveToast(""), 5200);
  }, []);

  const handleSelectAppMode = useCallback((nextMode) => {
    if (isGuestShareMode && nextMode !== "activity") {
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
    if (!shareData.isAllDay && shareData.startDateTime) {
      const startDt = new Date(shareData.startDateTime);
      if (!Number.isNaN(startDt.getTime())) {
        startMinutes = startDt.getHours() * 60 + startDt.getMinutes();
      }
    }
    selectDayDate(anchor);
    setWeekSpineView("week");
    setSharedPreviewFocus({ date: anchor, startMinutes, nonce: Date.now() });
  }, [selectDayDate, setWeekSpineView]);

  const handlePreviewSharedInApp = useCallback(() => {
    setSharedEntryPromptOpen(false);
    if (sharedActivity) {
      focusSharedActivityPreview(sharedActivity);
    }
  }, [sharedActivity, focusSharedActivityPreview]);

  const loadSharedActivity = useCallback(async (id, signal) => {
    if (!id) return;
    setSharedActivityStatus("loading");
    setSharedActivityError("");
    try {
      const data = await fetchPublicSharedActivity(id, { signal });
      if (signal?.aborted) return;
      setSharedActivity(data);
      setSharedActivityStatus("ready");
      focusSharedActivityPreview(data);
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === "AbortError")) return;
      setSharedActivityError(err?.message || "ไม่สามารถโหลดข้อมูลกิจกรรมได้");
      setSharedActivityStatus(err?.status === 404 ? "not_found" : "error");
    }
  }, [focusSharedActivityPreview]);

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
    () => (sharedActivity && !sharedImportedLocally
      ? expandSharedActivityEvents(sharedActivity).map((ev) => ({ ...ev, isSharedPreview: true }))
      : []),
    [sharedActivity, sharedImportedLocally]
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

  const handleImportSharedToLocal = useCallback(() => {
    if (!sharedActivity || sharedImportedLocally) return;
    guestLocal.importSharedActivity(sharedActivity);
    setSharedImportedLocally(true);
    setSharedDetailOpen(false);
    setSharedSaveToast("");
  }, [sharedActivity, sharedImportedLocally, guestLocal]);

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
    sharedPreviewFocus,
    handlePreviewSharedInApp,
    guestBannerDismissed,
    setGuestBannerDismissed,
    sharedImportedLocally,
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
