import { useCallback, useEffect, useRef, useState } from "react";
import { activityDate } from "../../../shared/lib/date-utils.js";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import { formatActivityNotificationPath, formatActivityNotificationText } from "#times-domain/reminder-notification-format.js";
import { areTelegramNotificationsEnabled } from "../lib/telegram-notification-preferences.js";
import { sendTelegramActivity } from "../api/telegram-api.js";

export function useActivityTelegramNotifications({
  firebaseUser,
  activities,
  archivedActivityIds,
  categories = [],
  activityCategoryMap = {}
}) {
  const [activityNotifications, setActivityNotifications] = useState([]);
  const [activeActivityNotifications, setActiveActivityNotifications] = useState([]);
  const emittedKeysRef = useRef(new Set());
  const sentKeysRef = useRef(new Set());
  const cursorRef = useRef(Date.now() - 30_000);

  useEffect(() => {
    emittedKeysRef.current.clear();
    sentKeysRef.current.clear();
    cursorRef.current = Date.now() - 30_000;
    setActivityNotifications([]);
    setActiveActivityNotifications([]);
  }, [firebaseUser?.uid]);

  const dismissActivityNotification = useCallback((notificationId) => {
    setActiveActivityNotifications((prev) => prev.filter((item) => item.id !== notificationId));
  }, []);

  const clearActivityNotifications = useCallback(() => {
    setActivityNotifications([]);
    setActiveActivityNotifications([]);
  }, []);

  useEffect(() => {
    if (!firebaseUser) return undefined;
    let active = true;
    let timeoutId = null;

    const notifyActivitiesStartingNow = () => {
      const now = Date.now();
      const previousCheck = cursorRef.current;
      cursorRef.current = now;
      const newlyEmitted = [];
      activities.forEach((activity) => {
        if (!activity.start?.dateTime) return;
        const activityStart = activityDate(activity.start)?.getTime();
        const normalizedId = normalizeActivityId(activity.id);
        const isArchived = archivedActivityIds.has(activity.id) || archivedActivityIds.has(normalizedId);
        if (!Number.isFinite(activityStart) || isArchived || activityStart <= previousCheck || activityStart > now) return;
        const notificationKey = `${normalizedId}:${activityStart}`;
        const formatOptions = { categories, activityCategoryMap, normalizedId };
        const notificationPath = formatActivityNotificationPath(activity, formatOptions) || activity.summary || "(Untitled activity)";
        const notificationText = formatActivityNotificationText(activity, formatOptions);

        if (!emittedKeysRef.current.has(notificationKey)) {
          emittedKeysRef.current.add(notificationKey);
          newlyEmitted.push({
            id: `act:${notificationKey}`,
            activityId: normalizedId,
            text: notificationText,
            createdAt: now
          });
        }

        if (!areTelegramNotificationsEnabled(firebaseUser.uid) || sentKeysRef.current.has(notificationKey)) return;
        sentKeysRef.current.add(notificationKey);
        sendTelegramActivity(notificationPath, `activity:${notificationKey}`).catch(() => {});
      });

      if (newlyEmitted.length > 0) {
        setActivityNotifications((prev) => [...prev, ...newlyEmitted].slice(-30));
        setActiveActivityNotifications((prev) => {
          const existingIds = new Set(prev.map((item) => item.id));
          const additions = newlyEmitted.filter((item) => !existingIds.has(item.id));
          return [...prev, ...additions].slice(-5);
        });
      }
    };

    const scheduleNextTick = () => {
      if (!active) return;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      const msUntilNextSecond = 1000 - (Date.now() % 1000);
      timeoutId = window.setTimeout(() => {
        if (!active) return;
        notifyActivitiesStartingNow();
        scheduleNextTick();
      }, Math.max(20, msUntilNextSecond + 10));
    };

    const syncImmediately = () => {
      if (!active) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      notifyActivitiesStartingNow();
      scheduleNextTick();
    };

    notifyActivitiesStartingNow();
    scheduleNextTick();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", syncImmediately);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", syncImmediately);
      window.addEventListener("pageshow", syncImmediately);
      window.addEventListener("online", syncImmediately);
    }

    return () => {
      active = false;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", syncImmediately);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", syncImmediately);
        window.removeEventListener("pageshow", syncImmediately);
        window.removeEventListener("online", syncImmediately);
      }
    };
  }, [firebaseUser, activities, archivedActivityIds, categories, activityCategoryMap]);

  return {
    activityNotifications,
    activeActivityNotifications,
    dismissActivityNotification,
    clearActivityNotifications
  };
}
