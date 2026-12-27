/**
 * Activity Mode Room Session domain model (Phase 1 of Shared Room architecture).
 *
 * Models a personal Activity Mode room as an invite-only collaboration session:
 * - Default state is "solo" (owner only; Mina has zero background capabilities).
 * - Only when explicitly invited does Mina join `participants` and receive
 *   scoped capabilities (`screenContext`, `telegramNotifications`, and future
 *   `voiceTts` / `smartHome` gates).
 * - Dismissing Mina immediately revokes every capability and emits a
 *   `room:mina-left` event so future TTS / Smart Home subscribers stop cleanly.
 */

import { ASSISTANT_ID, ASSISTANT_NAME } from "./assistant-identity.js";

export const ACTIVITY_ROOM_ID = "activity-personal";
export const MINA_PARTICIPANT_ID = ASSISTANT_ID;

export const ROOM_EVENT_TYPES = Object.freeze({
  MINA_JOINED: "room:mina-joined",
  MINA_LEFT: "room:mina-left",
});

/**
 * Build a pure, serializable snapshot of the Activity Room session.
 */
export function buildActivityRoomSnapshot({
  user = null,
  mode = "activity",
  isGuest = false,
  minaInvited = false,
  invitedAt = null,
  minaAvatarUrl = "",
  voiceTtsEnabled = false,
  smartHomeEnabled = false,
} = {}) {
  const canInviteMina = Boolean(user && !isGuest);
  const isMinaInvited = canInviteMina && Boolean(minaInvited);
  const isMinaInActivityRoom = isMinaInvited && mode === "activity";

  const participants = [];
  if (user && !isGuest) {
    participants.push({
      id: user.uid || "owner",
      kind: "human",
      role: "owner",
      name: (user.displayName || user.email || "คุณ").trim(),
      avatarUrl: user.photoURL || "",
      status: "active",
    });
  } else if (isGuest) {
    participants.push({
      id: "guest",
      kind: "human",
      role: "owner",
      name: "ผู้เยี่ยมชม",
      avatarUrl: "",
      status: "active",
    });
  }

  if (isMinaInvited) {
    participants.push({
      id: MINA_PARTICIPANT_ID,
      kind: "ai",
      role: "assistant",
      name: ASSISTANT_NAME,
      avatarUrl: minaAvatarUrl,
      status: isMinaInActivityRoom ? "active" : "standby",
      invitedAt,
    });
  }

  const capabilities = Object.freeze({
    screenContext: isMinaInActivityRoom,
    telegramNotifications: isMinaInActivityRoom,
    voiceTts: isMinaInActivityRoom && Boolean(voiceTtsEnabled),
    smartHome: isMinaInActivityRoom && Boolean(smartHomeEnabled),
  });

  return {
    roomId: ACTIVITY_ROOM_ID,
    status: isMinaInvited ? "collaborating" : "solo",
    canInviteMina,
    isMinaInvited,
    isMinaInActivityRoom,
    participants,
    participantCount: participants.length,
    capabilities,
  };
}

/**
 * Lightweight room event bus for decoupling future TTS & Smart Home listeners
 * from UI state transitions.
 */
export function createActivityRoomEventBus() {
  const listeners = new Set();

  return {
    subscribe(listener) {
      if (typeof listener !== "function") return () => {};
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    emit(type, payload = {}) {
      const event = {
        type,
        roomId: ACTIVITY_ROOM_ID,
        timestamp: Date.now(),
        ...payload,
      };
      for (const listener of listeners) {
        try {
          listener(event);
        } catch {
          // Isolate subscriber errors so one listener never breaks room teardown.
        }
      }
      return event;
    },
  };
}
