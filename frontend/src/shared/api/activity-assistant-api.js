import { apiRequest, handleResponse } from "./client.js";

export async function fetchProductKnowledge(text) {
  return handleResponse(
    await apiRequest("/api/ai/product-knowledge", { method: "POST", body: JSON.stringify({ text }) }),
    "POST /api/ai/product-knowledge"
  );
}

/** A single planning or Calendar-question turn. It can only propose a draft; it never saves Calendar data. */
export async function continueActivityAssistant(input) {
  return handleResponse(
    await apiRequest("/api/ai/activity-conversation", { method: "POST", body: JSON.stringify(input) }),
    "POST /api/ai/activity-conversation"
  );
}

export async function getActivityAssistantStatus() {
  return handleResponse(
    await apiRequest("/api/ai/activity-assistant-status", { cache: "no-store" }),
    "GET /api/ai/activity-assistant-status"
  );
}
