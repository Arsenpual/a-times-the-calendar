import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pickNewActivityRoomNotification } from "../../../domains/ai/mina-voice-tts.js";
import {
  getFullscreenElement,
  isFullscreenShortcut,
  toggleDocumentFullscreen
} from "../../../shared/lib/fullscreen-utils.js";

export function useActivityRoomNotificationsAndReminderShell({
  activityRoom,
  telegramMessages,
  mergedCozyReminderBridge,
  cozyReminderBridge,
  setMode,
  setCozyTelegramOpenNonce,
  firebaseUser,
  effectiveMode
}) {
  const roomNotifJoinedAtRef = useRef(0);
  const roomNotifSeenIdsRef = useRef(new Set());
  const roomNotifSeenTextsRef = useRef(new Map());
  const roomNotifSpeakTimerRef = useRef(null);
  const wasMinaInActivityRoomRef = useRef(false);

  useEffect(() => {
    const inRoom = activityRoom.isMinaInActivityRoom;
    if (inRoom && !wasMinaInActivityRoomRef.current) {
      roomNotifJoinedAtRef.current = Date.now();
      let persistedSeen = [];
      try {
        const raw = window.sessionStorage.getItem("times.activity-room.seen-notif-ids");
        const parsed = raw ? JSON.parse(raw) : [];
        if (Array.isArray(parsed)) persistedSeen = parsed.map(String);
      } catch {
        // Ignore sessionStorage errors.
      }
      roomNotifSeenIdsRef.current = new Set([
        ...persistedSeen,
        ...(telegramMessages || []).map((m) => String(m.id)),
        ...(mergedCozyReminderBridge?.dueNotifications || []).map((r) => String(r.id)),
      ]);
      roomNotifSeenTextsRef.current = new Map();
    } else if (!inRoom && wasMinaInActivityRoomRef.current) {
      if (roomNotifSpeakTimerRef.current) {
        window.clearTimeout(roomNotifSpeakTimerRef.current);
        roomNotifSpeakTimerRef.current = null;
      }
    }
    wasMinaInActivityRoomRef.current = inRoom;
  }, [activityRoom.isMinaInActivityRoom, telegramMessages, mergedCozyReminderBridge]);

  useEffect(() => {
    if (!activityRoom.isMinaInActivityRoom) return undefined;
    const nextNotification = pickNewActivityRoomNotification({
      telegramMessages,
      reminderDueNotifications: mergedCozyReminderBridge?.dueNotifications ?? [],
      seenIds: roomNotifSeenIdsRef.current,
      seenTextTimestamps: roomNotifSeenTextsRef.current,
      mountedAtMs: roomNotifJoinedAtRef.current,
    });
    if (!nextNotification) return undefined;

    try {
      const recentIds = Array.from(roomNotifSeenIdsRef.current).slice(-50);
      window.sessionStorage.setItem("times.activity-room.seen-notif-ids", JSON.stringify(recentIds));
    } catch {
      // Ignore sessionStorage errors.
    }

    activityRoom.openChatDrawer();
    setCozyTelegramOpenNonce((n) => n + 1);

    if (roomNotifSpeakTimerRef.current) {
      window.clearTimeout(roomNotifSpeakTimerRef.current);
    }
    if (activityRoom.voice.supported && activityRoom.voice.enabled) {
      const isActivityNotif =
        /^activity\//i.test(nextNotification.text) || String(nextNotification.id || "").startsWith("act:");
      const ttsSource = isActivityNotif ? "activity-notification" : "reminder-notification";
      roomNotifSpeakTimerRef.current = window.setTimeout(() => {
        roomNotifSpeakTimerRef.current = null;
        activityRoom.speakRoomText(nextNotification.text, {
          id: nextNotification.id,
          source: ttsSource,
        });
      }, 2200);
    }
    return undefined;
  }, [
    activityRoom,
    telegramMessages,
    mergedCozyReminderBridge,
    setCozyTelegramOpenNonce,
  ]);

  useEffect(() => () => {
    if (roomNotifSpeakTimerRef.current) {
      window.clearTimeout(roomNotifSpeakTimerRef.current);
    }
  }, []);

  const reminderTimelineBridge = useMemo(() => {
    if (!cozyReminderBridge) return null;
    return {
      reminders: cozyReminderBridge.reminders || [],
      getSlotsOnDate: cozyReminderBridge.getSlotsOnDate || null,
      describeReminder: cozyReminderBridge.describeReminder || null,
      onEditReminder: (reminder) => {
        if (!reminder) return;
        setMode("reminder");
        cozyReminderBridge.startEdit?.(reminder);
      }
    };
  }, [cozyReminderBridge, setMode]);

  const [reminderFullscreen, setReminderFullscreen] = useState(() => Boolean(getFullscreenElement()));
  useEffect(() => {
    const syncFullscreen = () => setReminderFullscreen(Boolean(getFullscreenElement()));
    document.addEventListener("fullscreenchange", syncFullscreen);
    document.addEventListener("webkitfullscreenchange", syncFullscreen);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreen);
      document.removeEventListener("webkitfullscreenchange", syncFullscreen);
    };
  }, []);

  const toggleReminderFullscreen = useCallback(async () => {
    try {
      await toggleDocumentFullscreen();
    } catch {
      // Ignore fullscreen rejection from non-user-gesture environments.
    }
  }, []);

  useEffect(() => {
    if (!firebaseUser || effectiveMode !== "reminder") return undefined;
    const handleKeyDown = (event) => {
      if (!isFullscreenShortcut(event)) return;
      event.preventDefault();
      void toggleReminderFullscreen();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [firebaseUser, effectiveMode, toggleReminderFullscreen]);

  return {
    reminderTimelineBridge,
    reminderFullscreen,
    toggleReminderFullscreen
  };
}
