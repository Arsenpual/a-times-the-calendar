import assert from "node:assert/strict";
import test from "node:test";
import {
  createSmartHomeBridge,
  matchSceneForActivity,
  validateSmartHomeWebhookUrl,
} from "./smart-home-bridge.js";

test("simulator applies Safe Scenes, updates virtual devices, and logs audit entries", async () => {
  const bridge = createSmartHomeBridge({ roomId: "activity-personal" });
  assert.equal(bridge.getState().adapter, "simulator");
  assert.equal(bridge.getState().activeSceneId, "room_idle");

  const res = await bridge.triggerScene("focus_dim", { source: "manual", actor: "user" });
  assert.equal(res.ok, true);
  assert.equal(res.adapter, "simulator");

  const state = bridge.getState();
  assert.equal(state.activeSceneId, "focus_dim");
  assert.equal(state.devices.doNotDisturb, true);
  assert.equal(state.auditLog.length, 1);
  assert.equal(state.auditLog[0].sceneId, "focus_dim");
  assert.equal(state.auditLog[0].status, "ok");

  bridge.clearAuditLog();
  assert.equal(bridge.getState().auditLog.length, 0);
});

test("bridge blocks unknown or unallowlisted scenes and records blocked audit entry", async () => {
  const bridge = createSmartHomeBridge();
  const res = await bridge.triggerScene("unlock_front_door", { source: "ai", actor: "mina" });
  assert.equal(res.ok, false);
  assert.equal(res.status, "blocked");
  assert.equal(res.reason, "scene-not-in-allowlist");
  assert.equal(bridge.getState().activeSceneId, "room_idle");
  assert.equal(bridge.getState().auditLog[0].status, "blocked");
});

test("validateSmartHomeWebhookUrl requires HTTPS and rejects credentials or unsafe schemes", () => {
  assert.equal(validateSmartHomeWebhookUrl("https://hooks.example.com/scene").valid, true);
  assert.equal(validateSmartHomeWebhookUrl("http://192.168.1.10/api").valid, false);
  assert.equal(validateSmartHomeWebhookUrl("javascript:alert(1)").valid, false);
  assert.equal(validateSmartHomeWebhookUrl("https://user:pass@hooks.example.com/scene").valid, false);
});

test("webhook adapter dispatches JSON payload when configured with valid HTTPS URL", async () => {
  const calls = [];
  const bridge = createSmartHomeBridge({
    webhookUrl: "https://hooks.example.com/times-room",
    fetchImpl: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return { ok: true, status: 200 };
    },
  });

  const res = await bridge.triggerScene("work_desk", { source: "room-event", actor: "system" });
  assert.equal(res.ok, true);
  assert.equal(res.adapter, "webhook");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "https://hooks.example.com/times-room");
  assert.equal(calls[0].body.sceneId, "work_desk");
  assert.equal(calls[0].body.event, "times.smart_home.scene");
});

test("matchSceneForActivity maps focus, break, and work activities deterministically", () => {
  assert.equal(matchSceneForActivity({ summary: "เขียนโค้ดฟีเจอร์ใหม่", tags: ["focus"] }), "focus_dim");
  assert.equal(matchSceneForActivity({ summary: "พักสายตา 15 นาที" }), "break_warm");
  assert.equal(matchSceneForActivity({ summary: "ประชุมทีมเช้า" }), "work_desk");
  assert.equal(matchSceneForActivity({ summary: "ซื้อของเข้าบ้าน" }), null);
});
