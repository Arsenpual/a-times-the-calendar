import { apiRequest, handleResponse } from "../../../shared/api/client.js";
import { normalizeActivityBuffer } from "../../../domains/schedule/activity-buffer.js";

/** GET /api/activities/buffers — mapping { [normalizedActivityId]: { beforeMinutes, afterMinutes } } */
export async function fetchActivityBufferMap() {
  const res = await apiRequest("/api/activities/buffers");
  return handleResponse(res, "GET /api/activities/buffers");
}

/** PUT /api/activities/:activityId/buffer — save or clear before/after buffer minutes for an activity */
export async function setActivityBuffer(activityId, buffer) {
  const normalized = normalizeActivityBuffer(buffer);
  const payload = { ...normalized };
  if (typeof buffer?.activityTitle === "string" && buffer.activityTitle.trim()) {
    payload.activityTitle = buffer.activityTitle.trim().slice(0, 200);
  }
  if (typeof buffer?.activityStart === "string" && buffer.activityStart) {
    payload.activityStart = buffer.activityStart;
  }
  if (typeof buffer?.activityEnd === "string" && buffer.activityEnd) {
    payload.activityEnd = buffer.activityEnd;
  }
  const res = await apiRequest(`/api/activities/${activityId}/buffer`, {
    method: "PUT",
    body: JSON.stringify(payload)
  });
  return handleResponse(res, "PUT /api/activities/:id/buffer");
}
