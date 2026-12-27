/**
 * Smart Home Automation Bridge (Phase 3 of Shared Room architecture).
 *
 * Provides a safe, allowlisted scene engine with two pluggable adapters:
 * - `simulator` (default): simulates virtual room devices and records audit logs
 * - `webhook` (generic HTTPS bridge): ready for Home Assistant / IFTTT / Make
 *
 * Strictly enforces Safe Scene Allowlist and never permits autonomous AI calls
 * to sensitive or unapproved scenes.
 */

export const SMART_HOME_SAFETY_LEVELS = Object.freeze({
  SAFE: "safe",
  SENSITIVE: "sensitive",
});

export const SAFE_SMART_HOME_SCENES = Object.freeze([
  Object.freeze({
    id: "work_desk",
    label: "โหมดโต๊ะทำงาน",
    description: "ไฟโต๊ะ 80% · แสงรอบห้องปกติ · ปิดโหมดห้ามรบกวน",
    safety: SMART_HOME_SAFETY_LEVELS.SAFE,
    devicePatch: Object.freeze({
      deskLamp: "เปิด (80% ขาวอุ่น)",
      ambientLight: "สว่างปกติ",
      doNotDisturb: false,
    }),
  }),
  Object.freeze({
    id: "focus_dim",
    label: "โหมดโฟกัส",
    description: "หรี่ไฟโต๊ะ 45% · แสงรอบห้องนุ่ม · เปิดโหมดห้ามรบกวน",
    safety: SMART_HOME_SAFETY_LEVELS.SAFE,
    devicePatch: Object.freeze({
      deskLamp: "หรี่ (45% โฟกัส)",
      ambientLight: "นุ่มนวล",
      doNotDisturb: true,
    }),
  }),
  Object.freeze({
    id: "break_warm",
    label: "โหมดพักผ่อน",
    description: "ไฟโต๊ะโทนอุ่น 60% · ปิดโหมดห้ามรบกวน",
    safety: SMART_HOME_SAFETY_LEVELS.SAFE,
    devicePatch: Object.freeze({
      deskLamp: "โทนอุ่น (60%)",
      ambientLight: "อบอุ่น",
      doNotDisturb: false,
    }),
  }),
  Object.freeze({
    id: "room_idle",
    label: "คืนค่าปกติ",
    description: "ปิดฉากห้องทำงาน · คืนค่าไฟปกติ",
    safety: SMART_HOME_SAFETY_LEVELS.SAFE,
    devicePatch: Object.freeze({
      deskLamp: "ปกติ",
      ambientLight: "ปกติ",
      doNotDisturb: false,
    }),
  }),
]);

const SCENE_MAP = new Map(SAFE_SMART_HOME_SCENES.map((scene) => [scene.id, scene]));
const MAX_AUDIT_LOG_ENTRIES = 20;

export function getSmartHomeSceneById(sceneId) {
  if (typeof sceneId !== "string") return null;
  return SCENE_MAP.get(sceneId) || null;
}

/**
 * Validate a generic Smart Home webhook URL strictly (HTTPS only, no credentials).
 */
export function validateSmartHomeWebhookUrl(rawUrl) {
  if (typeof rawUrl !== "string") {
    return { valid: false, url: "", reason: "missing-url" };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, url: "", reason: "empty-url" };
  }
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, url: "", reason: "invalid-url" };
  }
  if (parsed.protocol !== "https:") {
    return { valid: false, url: "", reason: "https-required" };
  }
  if (parsed.username || parsed.password) {
    return { valid: false, url: "", reason: "embedded-credentials-forbidden" };
  }
  return { valid: true, url: parsed.toString(), reason: null };
}

/**
 * Deterministically map an Activity (summary/tags/category) to a Safe Scene ID.
 */
export function matchSceneForActivity(activity = null) {
  if (!activity || typeof activity !== "object") return null;
  const parts = [
    activity.summary,
    activity.title,
    activity.categoryName,
    ...(Array.isArray(activity.tags) ? activity.tags : []),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (!parts) return null;
  if (/\b(focus|deep\s*work|pomodoro)\b|#focus|โฟกัส|อ่านหนังสือ|เขียนโค้ด/.test(parts)) {
    return "focus_dim";
  }
  if (/\b(break|rest|relax|nap)\b|#break|#rest|พักผ่อน|พักสายตา|พักเบรก/.test(parts)) {
    return "break_warm";
  }
  if (/\b(work|meeting|standup|desk)\b|#work|ทำงาน|ประชุม/.test(parts)) {
    return "work_desk";
  }
  return null;
}

/**
 * Create a Smart Home Bridge controller supporting virtual simulation and
 * optional HTTPS webhook dispatch, with bounded audit logging.
 */
export function createSmartHomeBridge({
  roomId = "activity-personal",
  webhookUrl = "",
  fetchImpl = typeof fetch === "function" ? fetch : null,
  onStateChange = null,
} = {}) {
  let activeSceneId = "room_idle";
  let devices = { ...SCENE_MAP.get("room_idle").devicePatch };
  let auditLog = [];
  let currentWebhookUrl = "";
  let entrySeq = 0;

  const initialValidation = validateSmartHomeWebhookUrl(webhookUrl);
  if (initialValidation.valid) {
    currentWebhookUrl = initialValidation.url;
  }

  const getState = () => ({
    roomId,
    adapter: currentWebhookUrl ? "webhook" : "simulator",
    webhookConfigured: Boolean(currentWebhookUrl),
    activeSceneId,
    devices: { ...devices },
    auditLog: [...auditLog],
    scenes: SAFE_SMART_HOME_SCENES,
  });

  const emitState = () => {
    if (typeof onStateChange === "function") {
      try {
        onStateChange(getState());
      } catch {
        // Ignore subscriber errors.
      }
    }
  };

  const appendAudit = (entry) => {
    entrySeq += 1;
    auditLog = [
      {
        id: `sh-${Date.now()}-${entrySeq}`,
        timestamp: Date.now(),
        ...entry,
      },
      ...auditLog,
    ].slice(0, MAX_AUDIT_LOG_ENTRIES);
  };

  const setWebhookUrl = (nextUrl) => {
    if (!nextUrl || !String(nextUrl).trim()) {
      currentWebhookUrl = "";
      emitState();
      return { valid: true, url: "", reason: null };
    }
    const result = validateSmartHomeWebhookUrl(nextUrl);
    if (result.valid) {
      currentWebhookUrl = result.url;
      emitState();
    }
    return result;
  };

  const triggerScene = async (
    sceneId,
    { source = "manual", actor = "user", allowSensitive = false } = {}
  ) => {
    const scene = getSmartHomeSceneById(sceneId);
    if (!scene) {
      appendAudit({
        sceneId: String(sceneId || ""),
        sceneLabel: "ฉากไม่รู้จัก",
        source,
        actor,
        adapter: currentWebhookUrl ? "webhook" : "simulator",
        status: "blocked",
        reason: "scene-not-in-allowlist",
      });
      emitState();
      return { ok: false, status: "blocked", reason: "scene-not-in-allowlist" };
    }

    if (scene.safety !== SMART_HOME_SAFETY_LEVELS.SAFE && !allowSensitive) {
      appendAudit({
        sceneId: scene.id,
        sceneLabel: scene.label,
        source,
        actor,
        adapter: currentWebhookUrl ? "webhook" : "simulator",
        status: "blocked",
        reason: "confirmation-required",
      });
      emitState();
      return { ok: false, status: "blocked", reason: "confirmation-required" };
    }

    // Apply virtual device state immediately (simulator always mirrors latest scene).
    activeSceneId = scene.id;
    devices = { ...scene.devicePatch };

    if (currentWebhookUrl && typeof fetchImpl === "function") {
      try {
        const response = await fetchImpl(currentWebhookUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: "times.smart_home.scene",
            roomId,
            sceneId: scene.id,
            sceneLabel: scene.label,
            source,
            actor,
            timestamp: new Date().toISOString(),
          }),
        });
        if (!response || !response.ok) {
          appendAudit({
            sceneId: scene.id,
            sceneLabel: scene.label,
            source,
            actor,
            adapter: "webhook",
            status: "error",
            reason: `http-${response?.status ?? "failed"}`,
          });
          emitState();
          return { ok: false, status: "error", reason: `http-${response?.status ?? "failed"}` };
        }
        appendAudit({
          sceneId: scene.id,
          sceneLabel: scene.label,
          source,
          actor,
          adapter: "webhook",
          status: "ok",
        });
        emitState();
        return { ok: true, status: "ok", adapter: "webhook", sceneId: scene.id };
      } catch {
        appendAudit({
          sceneId: scene.id,
          sceneLabel: scene.label,
          source,
          actor,
          adapter: "webhook",
          status: "error",
          reason: "network-error",
        });
        emitState();
        return { ok: false, status: "error", reason: "network-error" };
      }
    }

    appendAudit({
      sceneId: scene.id,
      sceneLabel: scene.label,
      source,
      actor,
      adapter: "simulator",
      status: "ok",
    });
    emitState();
    return { ok: true, status: "ok", adapter: "simulator", sceneId: scene.id };
  };

  const clearAuditLog = () => {
    auditLog = [];
    emitState();
  };

  return {
    getState,
    setWebhookUrl,
    triggerScene,
    clearAuditLog,
  };
}
