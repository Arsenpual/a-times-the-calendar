import assert from "node:assert/strict";
import test from "node:test";
import {
  ACTIVITY_ROOM_ID,
  buildActivityRoomSnapshot,
  createActivityRoomEventBus,
  MINA_PARTICIPANT_ID,
  ROOM_EVENT_TYPES,
} from "./activity-room-session.js";

const mockUser = {
  uid: "user-123",
  displayName: "New",
  email: "new@example.com",
  photoURL: "https://example.com/avatar.png",
};

test("solo Activity Mode room has only owner and disables every Mina capability", () => {
  const snapshot = buildActivityRoomSnapshot({
    user: mockUser,
    mode: "activity",
    isGuest: false,
    minaInvited: false,
  });

  assert.equal(snapshot.roomId, ACTIVITY_ROOM_ID);
  assert.equal(snapshot.status, "solo");
  assert.equal(snapshot.canInviteMina, true);
  assert.equal(snapshot.isMinaInvited, false);
  assert.equal(snapshot.isMinaInActivityRoom, false);
  assert.equal(snapshot.participantCount, 1);
  assert.equal(snapshot.participants[0].id, "user-123");
  assert.equal(snapshot.participants[0].kind, "human");
  assert.deepEqual(snapshot.capabilities, {
    screenContext: false,
    telegramNotifications: false,
    voiceTts: false,
    smartHome: false,
  });
});

test("inviting Mina in Activity Mode adds AI participant and unlocks scoped room capabilities", () => {
  const invitedAt = 1766500000000;
  const snapshot = buildActivityRoomSnapshot({
    user: mockUser,
    mode: "activity",
    isGuest: false,
    minaInvited: true,
    invitedAt,
    minaAvatarUrl: "/cozy-desk/images/mina.jpg",
  });

  assert.equal(snapshot.status, "collaborating");
  assert.equal(snapshot.isMinaInvited, true);
  assert.equal(snapshot.isMinaInActivityRoom, true);
  assert.equal(snapshot.participantCount, 2);
  assert.equal(snapshot.participants[1].id, MINA_PARTICIPANT_ID);
  assert.equal(snapshot.participants[1].kind, "ai");
  assert.equal(snapshot.participants[1].status, "active");
  assert.equal(snapshot.participants[1].invitedAt, invitedAt);
  assert.equal(snapshot.capabilities.screenContext, true);
  assert.equal(snapshot.capabilities.telegramNotifications, true);
  assert.equal(snapshot.capabilities.voiceTts, false);
  assert.equal(snapshot.capabilities.smartHome, false);

  const voiceEnabledSnapshot = buildActivityRoomSnapshot({
    user: mockUser,
    mode: "activity",
    isGuest: false,
    minaInvited: true,
    voiceTtsEnabled: true,
    smartHomeEnabled: true,
  });
  assert.equal(voiceEnabledSnapshot.capabilities.voiceTts, true);
  assert.equal(voiceEnabledSnapshot.capabilities.smartHome, true);

  const soloWithVoicePref = buildActivityRoomSnapshot({
    user: mockUser,
    mode: "activity",
    isGuest: false,
    minaInvited: false,
    voiceTtsEnabled: true,
    smartHomeEnabled: true,
  });
  assert.equal(soloWithVoicePref.capabilities.voiceTts, false);
  assert.equal(soloWithVoicePref.capabilities.smartHome, false);
});

test("leaving Activity Mode puts invited Mina in standby with Activity capabilities revoked", () => {
  const snapshot = buildActivityRoomSnapshot({
    user: mockUser,
    mode: "reminder",
    isGuest: false,
    minaInvited: true,
  });

  assert.equal(snapshot.isMinaInvited, true);
  assert.equal(snapshot.isMinaInActivityRoom, false);
  assert.equal(snapshot.participants[1].status, "standby");
  assert.equal(snapshot.capabilities.screenContext, false);
  assert.equal(snapshot.capabilities.telegramNotifications, false);
});

test("guest or signed-out sessions can never invite Mina or activate capabilities", () => {
  const guestSnapshot = buildActivityRoomSnapshot({
    user: null,
    mode: "activity",
    isGuest: true,
    minaInvited: true,
  });

  assert.equal(guestSnapshot.canInviteMina, false);
  assert.equal(guestSnapshot.isMinaInvited, false);
  assert.equal(guestSnapshot.isMinaInActivityRoom, false);
  assert.equal(guestSnapshot.participantCount, 1);
  assert.equal(guestSnapshot.participants[0].id, "guest");
  assert.equal(guestSnapshot.capabilities.screenContext, false);
  assert.equal(guestSnapshot.capabilities.telegramNotifications, false);
});

test("room event bus notifies subscribers, supports unsubscribe, and isolates listener errors", () => {
  const bus = createActivityRoomEventBus();
  const received = [];

  const unsubBroken = bus.subscribe(() => {
    throw new Error("subscriber failure");
  });
  const unsubHealthy = bus.subscribe((event) => {
    received.push(event);
  });

  bus.emit(ROOM_EVENT_TYPES.MINA_JOINED, { participantId: MINA_PARTICIPANT_ID });
  bus.emit(ROOM_EVENT_TYPES.MINA_LEFT, { participantId: MINA_PARTICIPANT_ID, reason: "user-dismissed" });
  unsubHealthy();
  unsubBroken();
  bus.emit(ROOM_EVENT_TYPES.MINA_JOINED, { participantId: MINA_PARTICIPANT_ID });

  assert.equal(received.length, 2);
  assert.equal(received[0].type, ROOM_EVENT_TYPES.MINA_JOINED);
  assert.equal(received[0].roomId, ACTIVITY_ROOM_ID);
  assert.equal(received[1].type, ROOM_EVENT_TYPES.MINA_LEFT);
  assert.equal(received[1].reason, "user-dismissed");
});
