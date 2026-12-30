import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ACTIVITY_ROOM_ID,
  buildActivityRoomSnapshot,
  createActivityRoomEventBus,
  MINA_PARTICIPANT_ID,
  ROOM_EVENT_TYPES,
} from "../../../domains/ai/activity-room-session.js";
import {
  createMinaVoiceController,
  DEFAULT_VOICE_PRESET_ID,
  MINA_VOICE_OPTIONS,
  resolveAvailableVoicePresetId,
} from "../../../domains/ai/mina-voice-tts.js";
import { createSmartHomeBridge } from "../../../domains/smart-home/smart-home-bridge.js";
import { API_BASE } from "../../../shared/api/client.js";
import { isCozyDeskLocalhostAllowed } from "../../../shared/lib/cozy-availability.js";

const MINA_AVATAR_URL = `${import.meta.env.BASE_URL}cozy-desk/images/mr-zettascale-avatar.svg`;
const MINA_INVITED_STORAGE_KEY = "times.activity-room.mina-invited";
const CHAT_OPEN_STORAGE_KEY = "times.activity-room.chat-open";
const VOICE_TTS_STORAGE_KEY = "times.activity-room.voice-tts";
const VOICE_PRESET_STORAGE_KEY = "times.activity-room.voice-preset";
const SMART_HOME_STORAGE_KEY = "times.activity-room.smart-home";

function readStoredVoicePreset() {
  if (typeof window === "undefined") return DEFAULT_VOICE_PRESET_ID;
  try {
    return resolveAvailableVoicePresetId(window.localStorage.getItem(VOICE_PRESET_STORAGE_KEY));
  } catch {
    return DEFAULT_VOICE_PRESET_ID;
  }
}

function persistVoicePreset(presetId) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(VOICE_PRESET_STORAGE_KEY, presetId);
  } catch {
    // Ignore storage access failures.
  }
}

function readStoredBooleanPreference(key, defaultValue) {
  if (typeof window === "undefined") return defaultValue;
  try {
    const raw = window.localStorage.getItem(key);
    if (raw === "false") return false;
    if (raw === "true") return true;
  } catch {
    // Ignore storage access failures.
  }
  return defaultValue;
}

function persistBooleanPreference(key, enabled) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, enabled ? "true" : "false");
  } catch {
    // Ignore storage access failures.
  }
}

/**
 * Manages the invite-only Activity Mode Room Session (Owner + Mina), including
 * Phase 2 Text-to-Speech (TTS) and Phase 3 Smart Home Automation Bridge, both
 * strictly gated on room presence.
 */
export function useActivityRoomSession({
  firebaseUser = null,
  authReady = true,
  mode = "activity",
  isGuest = false,
} = {}) {
  const [minaInvited, setMinaInvited] = useState(() =>
    readStoredBooleanPreference(MINA_INVITED_STORAGE_KEY, false)
  );
  const [isChatDrawerOpen, setIsChatDrawerOpen] = useState(() =>
    readStoredBooleanPreference(CHAT_OPEN_STORAGE_KEY, false)
  );
  const [invitedAt, setInvitedAt] = useState(() =>
    readStoredBooleanPreference(MINA_INVITED_STORAGE_KEY, false) ? Date.now() : null
  );
  const [voiceTtsEnabled, setVoiceTtsEnabled] = useState(() =>
    readStoredBooleanPreference(VOICE_TTS_STORAGE_KEY, true)
  );
  const [selectedVoiceId, setSelectedVoiceId] = useState(readStoredVoicePreset);
  const [smartHomeEnabled, setSmartHomeEnabled] = useState(() =>
    readStoredBooleanPreference(SMART_HOME_STORAGE_KEY, false)
  );
  const [voiceState, setVoiceState] = useState({
    supported: false,
    isSpeaking: false,
    activeId: null,
  });

  const firebaseUserRef = useRef(firebaseUser);
  firebaseUserRef.current = firebaseUser;

  const selectedVoiceIdRef = useRef(selectedVoiceId);
  selectedVoiceIdRef.current = selectedVoiceId;

  const eventBusRef = useRef(null);
  if (!eventBusRef.current) {
    eventBusRef.current = createActivityRoomEventBus();
  }

  const voiceControllerRef = useRef(null);
  if (!voiceControllerRef.current) {
    voiceControllerRef.current = createMinaVoiceController({
      synthesizeSpeech: async (text, { signal, source = "chat" } = {}) => {
        const activePreset = selectedVoiceIdRef.current;
        if (activePreset === "web-speech") return null;
        const user = firebaseUserRef.current;
        if (!user || typeof user.getIdToken !== "function") return null;
        const idToken = await user.getIdToken();
        const response = await fetch(`${API_BASE}/api/cozy-desk/tts`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${idToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text, source, voicePreset: activePreset }),
          signal,
        });
        if (!response.ok) return null;
        const data = await response.json().catch(() => null);
        if (!data || !data.audioBase64) return null;
        return {
          audioBase64: data.audioBase64,
          mimeType: data.mimeType || "audio/wav",
        };
      },
      onStateChange: (next) => setVoiceState(next),
    });
  }

  const smartHomeRef = useRef(null);
  const [smartHomeState, setSmartHomeState] = useState(() => {
    const bridge = createSmartHomeBridge({ roomId: ACTIVITY_ROOM_ID });
    smartHomeRef.current = bridge;
    return bridge.getState();
  });

  const smartHomeEnabledRef = useRef(smartHomeEnabled);
  smartHomeEnabledRef.current = smartHomeEnabled;

  // Bind state listener on Smart Home bridge and subscribe voice + smart home to room events.
  useEffect(() => {
    const bridge = createSmartHomeBridge({
      roomId: ACTIVITY_ROOM_ID,
      onStateChange: (next) => setSmartHomeState(next),
    });
    smartHomeRef.current = bridge;
    setSmartHomeState(bridge.getState());

    const voiceController = voiceControllerRef.current;
    setVoiceState(voiceController.getState());

    const unsubscribe = eventBusRef.current.subscribe((event) => {
      if (event.type === ROOM_EVENT_TYPES.MINA_JOINED) {
        if (smartHomeEnabledRef.current) {
          void smartHomeRef.current?.triggerScene("work_desk", {
            source: "room-event",
            actor: "system",
          });
        }
      } else if (event.type === ROOM_EVENT_TYPES.MINA_LEFT) {
        voiceController.stop();
        if (smartHomeEnabledRef.current) {
          void smartHomeRef.current?.triggerScene("room_idle", {
            source: "room-event",
            actor: "system",
          });
        }
      }
    });

    return () => {
      unsubscribe();
      voiceController.stop();
    };
  }, []);

  const canInviteMina = Boolean(firebaseUser && !isGuest);
  const isMinaInActivityRoom = canInviteMina && minaInvited && mode === "activity";

  // Stop speech immediately if user switches away from Activity Mode.
  useEffect(() => {
    if (!isMinaInActivityRoom) {
      voiceControllerRef.current?.stop();
    }
  }, [isMinaInActivityRoom]);

  useEffect(() => {
    if (!authReady) return;
    if (!canInviteMina && minaInvited) {
      setMinaInvited(false);
      setIsChatDrawerOpen(false);
      setInvitedAt(null);
      persistBooleanPreference(MINA_INVITED_STORAGE_KEY, false);
      persistBooleanPreference(CHAT_OPEN_STORAGE_KEY, false);
      eventBusRef.current.emit(ROOM_EVENT_TYPES.MINA_LEFT, {
        participantId: MINA_PARTICIPANT_ID,
        reason: "auth-unavailable",
      });
    }
  }, [authReady, canInviteMina, minaInvited]);

  const inviteMina = useCallback(() => {
    if (!canInviteMina) return false;
    const now = Date.now();
    setMinaInvited(true);
    setIsChatDrawerOpen(true);
    setInvitedAt((prev) => prev ?? now);
    persistBooleanPreference(MINA_INVITED_STORAGE_KEY, true);
    persistBooleanPreference(CHAT_OPEN_STORAGE_KEY, true);
    eventBusRef.current.emit(ROOM_EVENT_TYPES.MINA_JOINED, {
      participantId: MINA_PARTICIPANT_ID,
      invitedAt: now,
    });
    return true;
  }, [canInviteMina]);

  const dismissMina = useCallback((reason = "user-dismissed") => {
    setMinaInvited(false);
    setIsChatDrawerOpen(false);
    setInvitedAt(null);
    persistBooleanPreference(MINA_INVITED_STORAGE_KEY, false);
    persistBooleanPreference(CHAT_OPEN_STORAGE_KEY, false);
    eventBusRef.current.emit(ROOM_EVENT_TYPES.MINA_LEFT, {
      participantId: MINA_PARTICIPANT_ID,
      reason,
    });
  }, []);

  const openChatDrawer = useCallback(() => {
    if (!canInviteMina || !minaInvited) return false;
    setIsChatDrawerOpen(true);
    persistBooleanPreference(CHAT_OPEN_STORAGE_KEY, true);
    return true;
  }, [canInviteMina, minaInvited]);

  const closeChatDrawer = useCallback(() => {
    setIsChatDrawerOpen(false);
    persistBooleanPreference(CHAT_OPEN_STORAGE_KEY, false);
  }, []);

  const toggleMinaInvitation = useCallback(() => {
    if (minaInvited) {
      dismissMina("user-toggled-off");
      return false;
    }
    return inviteMina();
  }, [minaInvited, dismissMina, inviteMina]);

  const selectVoicePreset = useCallback((nextId) => {
    const validId = resolveAvailableVoicePresetId(nextId);
    setSelectedVoiceId(validId);
    selectedVoiceIdRef.current = validId;
    persistVoicePreset(validId);
    voiceControllerRef.current?.stop();
  }, []);

  const toggleVoiceTts = useCallback(() => {
    setVoiceTtsEnabled((prev) => {
      const next = !prev;
      persistBooleanPreference(VOICE_TTS_STORAGE_KEY, next);
      if (!next) {
        voiceControllerRef.current?.stop();
      }
      return next;
    });
  }, []);

  const toggleSmartHome = useCallback(() => {
    setSmartHomeEnabled((prev) => {
      const next = !prev;
      persistBooleanPreference(SMART_HOME_STORAGE_KEY, next);
      if (next && isMinaInActivityRoom) {
        void smartHomeRef.current?.triggerScene("work_desk", {
          source: "room-event",
          actor: "user",
        });
      } else if (!next) {
        void smartHomeRef.current?.triggerScene("room_idle", {
          source: "room-event",
          actor: "user",
        });
      }
      return next;
    });
  }, [isMinaInActivityRoom]);

  const triggerSmartHomeScene = useCallback(
    async (sceneId, { source = "manual", actor = "user" } = {}) => {
      if (!isMinaInActivityRoom || !smartHomeEnabled) {
        return { ok: false, status: "blocked", reason: "smart-home-disabled" };
      }
      return smartHomeRef.current.triggerScene(sceneId, { source, actor });
    },
    [isMinaInActivityRoom, smartHomeEnabled]
  );

  const clearSmartHomeLog = useCallback(() => {
    smartHomeRef.current?.clearAuditLog();
  }, []);

  const speakRoomText = useCallback(
    (text, { id = null, source = "chat", force = false } = {}) => {
      if (!isMinaInActivityRoom) return false;
      if (!force && !voiceTtsEnabled) return false;
      return voiceControllerRef.current.speak(text, {
        id,
        source,
        voicePreset: selectedVoiceIdRef.current,
        interrupt: true,
      });
    },
    [isMinaInActivityRoom, voiceTtsEnabled]
  );

  const stopRoomSpeech = useCallback(() => {
    voiceControllerRef.current?.stop();
  }, []);

  const subscribeRoomEvents = useCallback(
    (listener) => eventBusRef.current.subscribe(listener),
    []
  );

  const cozyAllowed = isCozyDeskLocalhostAllowed();
  const effectiveMinaInvited = cozyAllowed && minaInvited;
  const snapshot = useMemo(
    () =>
      buildActivityRoomSnapshot({
        user: firebaseUser,
        mode,
        isGuest,
        minaInvited: effectiveMinaInvited,
        invitedAt: effectiveMinaInvited ? invitedAt : null,
        minaAvatarUrl: MINA_AVATAR_URL,
        voiceTtsEnabled,
        smartHomeEnabled,
      }),
    [firebaseUser, mode, isGuest, effectiveMinaInvited, invitedAt, voiceTtsEnabled, smartHomeEnabled]
  );

  const voice = useMemo(
    () => ({
      enabled: snapshot.capabilities.voiceTts,
      preferenceEnabled: voiceTtsEnabled,
      supported: voiceState.supported,
      isSpeaking: voiceState.isSpeaking,
      speakingMessageId: voiceState.activeId,
      selectedVoiceId,
      voiceOptions: MINA_VOICE_OPTIONS,
      onSelectVoice: selectVoicePreset,
      onToggle: toggleVoiceTts,
      onSpeak: speakRoomText,
      onStop: stopRoomSpeech,
    }),
    [
      snapshot.capabilities.voiceTts,
      voiceTtsEnabled,
      voiceState.supported,
      voiceState.isSpeaking,
      voiceState.activeId,
      selectedVoiceId,
      selectVoicePreset,
      toggleVoiceTts,
      speakRoomText,
      stopRoomSpeech,
    ]
  );

  const smartHome = useMemo(
    () => ({
      enabled: snapshot.capabilities.smartHome,
      preferenceEnabled: smartHomeEnabled,
      adapter: smartHomeState.adapter,
      activeSceneId: smartHomeState.activeSceneId,
      devices: smartHomeState.devices,
      auditLog: smartHomeState.auditLog,
      scenes: smartHomeState.scenes,
      onToggle: toggleSmartHome,
      onTriggerScene: triggerSmartHomeScene,
      onClearLog: clearSmartHomeLog,
    }),
    [
      snapshot.capabilities.smartHome,
      smartHomeEnabled,
      smartHomeState,
      toggleSmartHome,
      triggerSmartHomeScene,
      clearSmartHomeLog,
    ]
  );

  return {
    ...snapshot,
    isChatDrawerOpen: snapshot.isMinaInvited && isChatDrawerOpen,
    isActivityChatVisible: snapshot.isMinaInActivityRoom && isChatDrawerOpen,
    voice,
    smartHome,
    inviteMina,
    dismissMina,
    openChatDrawer,
    closeChatDrawer,
    toggleMinaInvitation,
    toggleVoiceTts,
    toggleSmartHome,
    triggerSmartHomeScene,
    speakRoomText,
    stopRoomSpeech,
    subscribeRoomEvents,
  };
}
