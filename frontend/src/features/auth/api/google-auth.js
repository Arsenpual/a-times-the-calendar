import { getApps } from "firebase/app";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithCustomToken,
  signInWithCredential,
  onAuthStateChanged,
  signOut as firebaseSignOut
} from "firebase/auth";
import { auth } from "../../../shared/config/firebase-auth.js";
import { revokeGoogleAccessTokenBestEffort, runSignOutCleanups } from "../../../shared/lib/session-cleanup.js";

const API_BASE = import.meta.env?.VITE_API_BASE_URL || "http://localhost:4000";
const COZY_GOOGLE_TOKEN_STORAGE_KEY = "cozy_desk_google_oauth_token_v1";
let pendingUnifiedTicketPromise = null;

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
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

function redeemPendingUnifiedLoginTicket() {
  if (pendingUnifiedTicketPromise) return pendingUnifiedTicketPromise;
  if (typeof window === "undefined" || !window.location?.search) return null;

  let url;
  try {
    url = new URL(window.location.href);
  } catch {
    return null;
  }

  const ticket = url.searchParams.get("login-ticket");
  const hasLoginError = url.searchParams.has("login-error");
  if (hasLoginError) {
    url.searchParams.delete("login-error");
    try {
      window.history.replaceState({}, "", url.toString());
    } catch {
      // Ignore history errors
    }
  }
  if (!ticket) return null;

  url.searchParams.delete("login-ticket");
  try {
    window.history.replaceState({}, "", url.toString());
  } catch {
    // Ignore history errors
  }

  pendingUnifiedTicketPromise = (async () => {
    try {
      const res = await fetch(`${API_BASE}/oauth/google/login/exchange`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket })
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data?.customToken) {
        await signInWithCustomToken(auth, data.customToken);
        return true;
      }
      if (data?.googleIdToken) {
        await signInWithCredential(auth, GoogleAuthProvider.credential(data.googleIdToken));
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      pendingUnifiedTicketPromise = null;
    }
  })();

  return pendingUnifiedTicketPromise;
}

/**
 * Starts the unified 1-step Google login + permissions OAuth flow when backend OAuth
 * is configured (1. click login -> 2. pick account -> 3. grant all permissions once).
 * Falls back to Firebase signInWithPopup when backend OAuth is unconfigured.
 */
export async function signInWithGoogle() {
  if (typeof auth?._signIn === "function") {
    const result = auth._signIn();
    const idToken = await result.user.getIdToken();
    return { idToken };
  }

  if (typeof window !== "undefined") {
    try {
      const startRes = await fetch(`${API_BASE}/oauth/google/login/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" }
      });
      if (startRes.ok) {
        const data = await startRes.json();
        if (data?.configured && data?.authorizationUrl) {
          window.location.assign(data.authorizationUrl);
          return new Promise(() => {});
        }
      }
    } catch {
      // Fall back to Firebase popup when backend unified login start is unreachable
    }
  }

  try {
    const result = await signInWithPopup(auth, googleProviderForSignIn());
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
  let ticketPromise = redeemPendingUnifiedLoginTicket();
  if (ticketPromise) {
    ticketPromise.finally(() => {
      ticketPromise = null;
    });
  }
  return onAuthStateChanged(auth, (user) => {
    const activeTicketPromise = ticketPromise;
    if (!user && activeTicketPromise) {
      void activeTicketPromise.then((redeemed) => {
        if (!redeemed && !auth.currentUser) {
          callback(null);
        }
      });
      return;
    }
    callback(user);
  });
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
