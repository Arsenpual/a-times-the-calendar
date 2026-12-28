import { GoogleAuthProvider, signInWithPopup } from "firebase/auth";
import { apiRequest, handleResponse, publicApiRequest } from "../../../shared/api/client.js";
import { auth } from "../../../shared/config/firebase-auth.js";
import { extractSpreadsheetId } from "../lib/google-sheet-links.js";

const DRIVE_METADATA_SCOPE = "https://www.googleapis.com/auth/drive.metadata.readonly";

let cachedDriveToken = null;
let cachedDriveTokenUid = null;
let cachedDriveTokenExpiresAt = 0;

function getActiveDriveToken() {
  const currentUid = auth?.currentUser?.uid || null;
  if (!cachedDriveToken || !currentUid || cachedDriveTokenUid !== currentUid || Date.now() >= cachedDriveTokenExpiresAt) {
    cachedDriveToken = null;
    cachedDriveTokenUid = null;
    cachedDriveTokenExpiresAt = 0;
    return null;
  }
  return cachedDriveToken;
}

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
  const res = await apiRequest(`/api/activities/${encodeURIComponent(activityId)}/sheets`, {
    method: "PUT",
    body: JSON.stringify({ sheets })
  });
  return handleResponse(res, "PUT /api/activities/:id/sheets");
}

/**
 * ขอสิทธิ์ Google Drive แบบอ่านชื่อไฟล์อย่างเดียว (drive.metadata.readonly) ผ่าน popup
 * โดยไม่รีโหลดหน้า เพื่อให้ดึงชื่อไฟล์ Google Sheet ส่วนตัวได้ทันที
 */
export async function requestDriveMetadataAccess() {
  if (!auth || auth.isUnconfigured || !auth.currentUser) {
    throw new Error("กรุณาเข้าสู่ระบบก่อนอนุญาตการอ่านชื่อไฟล์ Google Drive");
  }
  const provider = new GoogleAuthProvider();
  provider.addScope(DRIVE_METADATA_SCOPE);
  if (auth.currentUser.email) {
    provider.setCustomParameters({ login_hint: auth.currentUser.email });
  }
  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const token = credential?.accessToken || null;
  if (!token) {
    throw new Error("ไม่ได้รับสิทธิ์อ่านชื่อไฟล์ Google Drive");
  }
  cachedDriveToken = token;
  cachedDriveTokenUid = auth.currentUser?.uid || result?.user?.uid || null;
  cachedDriveTokenExpiresAt = Date.now() + 50 * 60 * 1000;
  return token;
}

/**
 * ดึงชื่อไฟล์ Google Sheet จาก Google Drive Metadata API โดยตรง (ถ้ามี token ใน session)
 */
export async function fetchSheetTitleFromDrive(url, explicitToken = null) {
  const spreadsheetId = extractSpreadsheetId(url);
  const token = explicitToken || getActiveDriveToken();
  if (!spreadsheetId || !token) return null;

  try {
    const driveUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(spreadsheetId)}?fields=name&supportsAllDrives=true`;
    const res = await fetch(driveUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      }
    });
    if (res.status === 401 || res.status === 403) {
      if (!explicitToken) {
        cachedDriveToken = null;
        cachedDriveTokenExpiresAt = 0;
      }
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    const name = typeof data?.name === "string" ? data.name.trim() : "";
    return name || null;
  } catch {
    return null;
  }
}

/**
 * POST /api/activities/sheets/resolve-title — ดึงชื่อไฟล์ Google Sheet อัตโนมัติจาก URL
 * @param {string} url
 * @returns {Promise<{ url: string, title: string | null, resolved: boolean, needsDrivePermission?: boolean }>}
 */
export async function resolveGoogleSheetTitle(url) {
  if (!auth.currentUser) {
    const res = await publicApiRequest("/api/shared-activities/resolve-title", {
      method: "POST",
      body: JSON.stringify({ url })
    });
    return handleResponse(res, "POST /api/shared-activities/resolve-title");
  }
  const driveTitle = await fetchSheetTitleFromDrive(url);
  if (driveTitle) {
    return { url, title: driveTitle, resolved: true, needsDrivePermission: false };
  }
  const res = await apiRequest("/api/activities/sheets/resolve-title", {
    method: "POST",
    body: JSON.stringify({ url })
  });
  return handleResponse(res, "POST /api/activities/sheets/resolve-title");
}
