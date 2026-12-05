import { apiRequest, handleResponse } from "../../../shared/api/client.js";

/** Firestore-backed Link Vault — per-user saved bookmarks/links. */
export async function fetchLinkVault() {
  const res = await apiRequest("/api/link-vault");
  return handleResponse(res, "GET /api/link-vault");
}

export async function saveLinkVaultItem(item) {
  const res = await apiRequest(`/api/link-vault/${encodeURIComponent(item.linkId)}`, {
    method: "PUT",
    body: JSON.stringify(item)
  });
  return handleResponse(res, "PUT /api/link-vault/:id");
}

export async function deleteLinkVaultItem(linkId) {
  const res = await apiRequest(`/api/link-vault/${encodeURIComponent(linkId)}`, {
    method: "DELETE"
  });
  if (res.status === 204) return null;
  return handleResponse(res, "DELETE /api/link-vault/:id");
}
