import { apiRequest, handleResponse, publicApiRequest } from "../../../shared/api/client.js";

export async function fetchActivityShareByActivityId(activityId) {
  const res = await apiRequest(`/api/activity-shares/by-activity/${encodeURIComponent(activityId)}`);
  return handleResponse(res, "activity-share-lookup");
}

export async function createOrUpdateActivityShare(payload) {
  const res = await apiRequest("/api/activity-shares", {
    method: "POST",
    body: JSON.stringify(payload)
  });
  return handleResponse(res, "activity-share-create");
}

export async function revokeActivityShare(shareId) {
  const res = await apiRequest(`/api/activity-shares/${encodeURIComponent(shareId)}`, {
    method: "DELETE"
  });
  return handleResponse(res, "activity-share-revoke");
}

export async function createOrUpdateGuestActivityShare(payload, { shareId = null, revokeToken = null } = {}) {
  const headers = {};
  if (revokeToken) {
    headers["x-share-revoke-token"] = revokeToken;
  }
  const res = await publicApiRequest("/api/shared-activities", {
    method: "POST",
    headers,
    body: JSON.stringify(shareId ? { ...payload, shareId } : payload)
  });
  return handleResponse(res, "guest-activity-share-create");
}

export async function revokeGuestActivityShare(shareId, revokeToken) {
  const res = await publicApiRequest(`/api/shared-activities/${encodeURIComponent(shareId)}`, {
    method: "DELETE",
    headers: revokeToken ? { "x-share-revoke-token": revokeToken } : {}
  });
  return handleResponse(res, "guest-activity-share-revoke");
}

export async function fetchPublicSharedActivity(shareId, { signal } = {}) {
  const res = await publicApiRequest(`/api/shared-activities/${encodeURIComponent(shareId)}`, {
    method: "GET",
    headers: { Accept: "application/json" },
    signal
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data?.error ||
        (res.status === 404
          ? "ไม่พบกิจกรรมที่แชร์นี้ หรือลิงก์อาจถูกยกเลิกแล้ว"
          : `ไม่สามารถโหลดข้อมูลกิจกรรมได้ (HTTP ${res.status})`)
    );
    err.status = res.status;
    throw err;
  }
  return data.share;
}
