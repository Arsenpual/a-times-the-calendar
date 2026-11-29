import { apiRequest, handleResponse } from "../../../shared/api/client.js";

/** Mirror เฉพาะเวลาเริ่มกิจกรรมให้ Cloud Run ส่ง push ได้แม้ปิดเว็บอยู่. */
export async function saveActivityNotification(activity) {
  const res = await apiRequest(`/api/activity-notifications/${encodeURIComponent(activity.activityId)}`, {
    method: "PUT",
    body: JSON.stringify(activity)
  });
  return handleResponse(res, "PUT /api/activity-notifications/:id");
}

export async function deleteActivityNotification(activityId) {
  const res = await apiRequest(`/api/activity-notifications/${encodeURIComponent(activityId)}`, { method: "DELETE" });
  if (res.status === 204) return null;
  return handleResponse(res, "DELETE /api/activity-notifications/:id");
}

const MAX_NOTIFICATION_BATCH_SIZE = 100;

export async function deleteActivityNotificationsBatch(activityIds) {
  const uniqueIds = [...new Set((Array.isArray(activityIds) ? activityIds : []).filter((id) => typeof id === "string" && id.trim()))];
  if (uniqueIds.length === 0) return { deleted: 0 };
  let deleted = 0;
  for (let start = 0; start < uniqueIds.length; start += MAX_NOTIFICATION_BATCH_SIZE) {
    const chunk = uniqueIds.slice(start, start + MAX_NOTIFICATION_BATCH_SIZE);
    const res = await apiRequest("/api/activity-notifications/batch-delete", {
      method: "POST",
      body: JSON.stringify({ activityIds: chunk })
    });
    const data = await handleResponse(res, "POST /api/activity-notifications/batch-delete");
    deleted += Number(data?.deleted) || 0;
  }
  return { deleted };
}
