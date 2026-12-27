import { apiRequest, handleResponse } from "../../../shared/api/client.js";

/**
 * POST /api/summary/week — คำนวณสรุปสัปดาห์จากกิจกรรมที่ frontend ดึงมาจาก
 * Google Calendar อยู่แล้ว
 * @param {Array} activities รายการกิจกรรมแบบ { id, summary, start, end } (ISO strings)
 */
export async function fetchWeeklySummary(activities) {
  const res = await apiRequest("/api/summary/week", {
    method: "POST",
    body: JSON.stringify({ activities })
  });
  return handleResponse(res, "POST /api/summary/week");
}

export { fetchDailySummary } from "../../../domains/ai/daily-summary-chat.js";
