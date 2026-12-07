import { getApps } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, onAuthStateChanged, signOut as firebaseSignOut } from "firebase/auth";
import { auth } from "../../../shared/config/firebase-auth.js";
import { revokeGoogleAccessTokenBestEffort, runSignOutCleanups } from "../../../shared/lib/session-cleanup.js";

const COZY_GOOGLE_TOKEN_STORAGE_KEY = "cozy_desk_google_oauth_token_v1";
const COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY = "cozy_desk_google_drive_write_token_v1";
const COZY_ACCESS_TOKEN_TTL_MS = 55 * 60 * 1000;
const COZY_GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/youtube.readonly",
  "https://www.googleapis.com/auth/tasks",
  "https://www.googleapis.com/auth/drive",
  "https://www.googleapis.com/auth/gmail.readonly",
];

function persistInitialCozyToken(user, accessToken) {
  if (typeof window === "undefined" || !user?.uid || !accessToken) return;
  const payload = JSON.stringify({
    accessToken,
    uid: user.uid,
    ownerUid: user.uid,
    expiresAt: Date.now() + COZY_ACCESS_TOKEN_TTL_MS,
    ...(user.email ? { email: user.email } : {}),
    ...(user.displayName ? { displayName: user.displayName } : {}),
    ...(user.photoURL ? { photoURL: user.photoURL } : {}),
  });
  for (const key of [COZY_GOOGLE_TOKEN_STORAGE_KEY, COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY]) {
    try {
      window.sessionStorage.setItem(key, payload);
    } catch {
      // Ignore storage quota / private-browsing errors
    }
  }
}

function readStoredCozyAccessToken() {
  if (typeof window === "undefined") return null;
  for (const storage of [window.sessionStorage, window.localStorage]) {
    try {
      const raw = storage?.getItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (typeof parsed?.accessToken === "string" && parsed.accessToken) {
        return parsed.accessToken;
      }
    } catch {
      // Ignore malformed storage entries or private-browsing errors
    }
  }
  return null;
}

/**
 * Provider สำหรับ Firebase Login เท่านั้น; สิทธิ์ Calendar ระยะยาวถูกขอ
 * แยกผ่าน backend OAuth flow หลังผู้ใช้กดเชื่อมต่อ Calendar โดยตรง.
 * prompt: "select_account" forces Google's account picker to show every
 * time, even if the browser only has one Google session — this matters
 * here because a first sign-in is exactly the moment someone with multiple
 * Google accounts (e.g. work + personal) needs to consciously pick the
 * right one; silently defaulting to "whichever Google account is most
 * recently active in this browser" risks connecting the wrong account's
 * calendar without the person noticing until later. Calendar permission is
 * deliberately absent here. It is requested only by
 * the server-side Calendar OAuth flow after the person explicitly chooses
 * to connect their Calendar.
 */
function googleProviderForSignIn() {
  const provider = new GoogleAuthProvider();
  for (const scope of COZY_GOOGLE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

/**
 * Opens the Firebase identity sign-in popup. Calendar permission is not
 * requested here, so signing in never grants long-lived calendar access by
 * accident.
 */
export async function signInWithGoogle() {
  if (typeof auth?._signIn === "function") {
    const result = auth._signIn();
    const idToken = await result.user.getIdToken();
    return { idToken };
  }
  try {
    const result = await signInWithPopup(auth, googleProviderForSignIn());
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      persistInitialCozyToken(result.user, credential.accessToken);
    }
    const idToken = await result.user.getIdToken();
    return { idToken };
  } catch (error) {
    if (error.code === "auth/popup-closed-by-user") {
      throw new Error("หน้าต่างเข้าสู่ระบบถูกปิดก่อนทำรายการเสร็จสิ้น");
    }
    if (error.code === "auth/popup-blocked") {
      throw new Error("เบราว์เซอร์บล็อกหน้าต่าง Popup กรุณาอนุญาตให้เปิด Popup สำหรับเว็บนี้");
    }
    throw error;
  }
}

/**
 * Subscribes to Firebase auth state changes.
 * @param {(user: import("firebase/auth").User | null) => void} callback
 */
export function subscribeToAuthState(callback) {
  if (typeof auth?._subscribe === "function") {
    return auth._subscribe(callback);
  }
  return onAuthStateChanged(auth, callback);
}

/** Signs out of Firebase entirely, revoking and clearing Cozy Desk OAuth tokens as well. */
export async function signOut() {
  // Run feature-registered sign-out cleanups (clears & revokes Cozy Desk in-memory token if loaded).
  await runSignOutCleanups();

  // Fallback for tabs where Cozy Desk was never lazy-loaded: extract & revoke any persisted token.
  const remainingToken = readStoredCozyAccessToken();
  try {
    window.localStorage.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
    window.sessionStorage.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }

  const cleanupTasks = [];
  if (remainingToken) {
    cleanupTasks.push(revokeGoogleAccessTokenBestEffort(remainingToken));
  }
  const cozyApp = getApps().find((app) => app.name === "cozy-desk-google-auth");
  if (cozyApp) {
    cleanupTasks.push(firebaseSignOut(getAuth(cozyApp)).catch(() => {}));
  }
  if (cleanupTasks.length > 0) {
    await Promise.allSettled(cleanupTasks);
  }

  if (typeof auth?._signOut === "function") {
    auth._signOut();
    return;
  }
  await firebaseSignOut(auth);
}
