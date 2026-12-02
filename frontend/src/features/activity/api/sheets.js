import { apiRequest, handleResponse } from "../../../shared/api/client.js";

/** GET /api/activities/sheets — mapping ทั้งหมด { [activityId]: Array<{ url, title }> } */
export async function fetchActivitySheetMap() {
  const res = await apiRequest("/api/activities/sheets");
  return handleResponse(res, "GET /api/activities/sheets");
}

/**
 * PUT /api/activities/:activityId/sheets — แทนที่รายการ Google Sheet ทั้งชุดของกิจกรรมนี้
 * @param {string} activityId
 * @param {Array<{ url: string, title?: string }>} sheets ส่ง [] เพื่อล้างทั้งหมดออก
 */
export async function setActivitySheets(activityId, sheets) {
  const res = await apiRequest(`/api/activities/${activityId}/sheets`, {
    method: "PUT",
    body: JSON.stringify({ sheets })
  });
  return handleResponse(res, "PUT /api/activities/:id/sheets");
}

/**
 * POST /api/activities/sheets/resolve-title — ดึงชื่อไฟล์ Google Sheet อัตโนมัติจาก URL
 * @param {string} url
 * @returns {Promise<{ url: string, title: string | null, resolved: boolean }>}
 */
export async function resolveGoogleSheetTitle(url) {
  const res = await apiRequest("/api/activities/sheets/resolve-title", {
    method: "POST",
    body: JSON.stringify({ url })
  });
  return handleResponse(res, "POST /api/activities/sheets/resolve-title");
}
