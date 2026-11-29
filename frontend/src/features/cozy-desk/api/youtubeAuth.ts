import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  signOut as firebaseSignOut,
  GoogleAuthProvider,
  onAuthStateChanged,
  type Auth,
  type User,
} from 'firebase/auth';
import { auth as primaryAuth } from '../../../shared/config/firebase-auth.js';
import { firebaseConfig, isFirebaseConfigured } from '../../../shared/config/firebase-config.js';

export const SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
] as const;

export const COZY_GOOGLE_TOKEN_STORAGE_KEY = 'cozy_desk_google_oauth_token_v1';
const COZY_FIREBASE_APP_NAME = 'cozy-desk-google-auth';
// Google OAuth access tokens minted via Firebase signInWithPopup last ~60 minutes.
// Keep a conservative 55-minute client TTL so reloads in the current session reuse the valid token.
const GOOGLE_ACCESS_TOKEN_TTL_MS = 55 * 60 * 1000;
const REVOKE_TIMEOUT_MS = 2500;

interface PersistedGoogleToken {
  accessToken: string;
  uid: string;
  ownerUid: string | null;
  expiresAt: number;
}

let cachedCozyAuth: Auth | null = null;

function getCozyGoogleAuth(): Auth | null {
  if (!isFirebaseConfigured) return null;
  if (cachedCozyAuth) return cachedCozyAuth;
  const existing = getApps().find((app) => app.name === COZY_FIREBASE_APP_NAME);
  const cozyApp = existing ?? initializeApp(firebaseConfig, COZY_FIREBASE_APP_NAME);
  cachedCozyAuth = getAuth(cozyApp);
  return cachedCozyAuth;
}

function clearLegacyLocalStorageToken(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function readPersistedToken(
  expectedUid?: string | null,
  expectedOwnerUid?: string | null
): PersistedGoogleToken | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedGoogleToken> | null;
    if (
      !parsed ||
      typeof parsed.accessToken !== 'string' ||
      !parsed.accessToken ||
      typeof parsed.uid !== 'string' ||
      !parsed.uid ||
      typeof parsed.expiresAt !== 'number' ||
      !Number.isFinite(parsed.expiresAt)
    ) {
      window.sessionStorage.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
      return null;
    }
    if (Date.now() >= parsed.expiresAt) {
      window.sessionStorage.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
      return null;
    }
    const targetOwnerUid = expectedOwnerUid ?? primaryAuth.currentUser?.uid ?? null;
    const storedOwnerUid = typeof parsed.ownerUid === 'string' ? parsed.ownerUid : null;
    if (targetOwnerUid && storedOwnerUid && storedOwnerUid !== targetOwnerUid) {
      return null;
    }
    const cozyAuth = getCozyGoogleAuth();
    const targetUid = expectedUid ?? cozyAuth?.currentUser?.uid ?? null;
    if (targetUid && parsed.uid !== targetUid) {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      uid: parsed.uid,
      ownerUid: storedOwnerUid,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

function writePersistedToken(accessToken: string, uid: string, ownerUid: string | null): number {
  const expiresAt = Date.now() + GOOGLE_ACCESS_TOKEN_TTL_MS;
  clearLegacyLocalStorageToken();
  if (typeof window !== 'undefined') {
    try {
      const payload: PersistedGoogleToken = {
        accessToken,
        uid,
        ownerUid,
        expiresAt,
      };
      window.sessionStorage.setItem(COZY_GOOGLE_TOKEN_STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private-browsing errors and keep in-memory cache working
    }
  }
  return expiresAt;
}

function clearPersistedToken(): void {
  clearLegacyLocalStorageToken();
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

function createCozyGoogleProvider(): GoogleAuthProvider {
  const googleProvider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    googleProvider.addScope(scope);
  }
  // Always open Google's account chooser so users can freely switch accounts after signing out.
  googleProvider.setCustomParameters({
    prompt: 'select_account',
  });
  return googleProvider;
}

async function revokeGoogleAccessToken(token: string | null): Promise<void> {
  if (!token || typeof fetch !== 'function') return;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timeoutId =
    controller && typeof window !== 'undefined'
      ? window.setTimeout(() => controller.abort(), REVOKE_TIMEOUT_MS)
      : null;
  try {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ token }).toString(),
      signal: controller?.signal,
    });
  } catch {
    // Best-effort revocation; local token clearing and Firebase sign-out always complete.
  } finally {
    if (timeoutId !== null && typeof window !== 'undefined') {
      window.clearTimeout(timeoutId);
    }
  }
}

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenUid: string | null = null;
let cachedTokenOwnerUid: string | null = null;
let cachedTokenExpiresAt: number | null = null;

function setCachedToken(accessToken: string, uid: string, ownerUid: string | null): void {
  cachedAccessToken = accessToken;
  cachedTokenUid = uid;
  cachedTokenOwnerUid = ownerUid;
  cachedTokenExpiresAt = writePersistedToken(accessToken, uid, ownerUid);
}

export const getCurrentCozyGoogleUser = (expectedOwnerUid?: string | null): User | null => {
  const cozyAuth = getCozyGoogleAuth();
  const cozyUser = cozyAuth?.currentUser ?? null;
  if (!cozyUser) return null;
  const token = getYouTubeAccessToken(cozyUser.uid, expectedOwnerUid);
  return token ? cozyUser : null;
};

export const initYouTubeAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  const cozyAuth = getCozyGoogleAuth();
  let currentPrimaryUser: User | null = (primaryAuth.currentUser as User | null) ?? null;
  let currentCozyUser: User | null = cozyAuth?.currentUser ?? null;

  const syncAuthState = () => {
    if (!currentPrimaryUser) {
      clearYouTubeAccessToken();
      if (cozyAuth?.currentUser) {
        void firebaseSignOut(cozyAuth).catch(() => {});
      }
      onAuthFailure?.();
      return;
    }

    if (currentCozyUser) {
      const token = getYouTubeAccessToken(currentCozyUser.uid, currentPrimaryUser.uid);
      if (token) {
        onAuthSuccess?.(currentCozyUser, token);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        cachedTokenUid = null;
        cachedTokenOwnerUid = null;
        cachedTokenExpiresAt = null;
        onAuthFailure?.();
      }
      return;
    }

    if (!isSigningIn) {
      clearYouTubeAccessToken();
      onAuthFailure?.();
    }
  };

  const maybeStub = primaryAuth as unknown as {
    _subscribe?: (cb: (u: User | null) => void) => () => void;
  };
  const unsubscribePrimary =
    typeof maybeStub?._subscribe === 'function'
      ? maybeStub._subscribe((user) => {
          currentPrimaryUser = user;
          syncAuthState();
        })
      : onAuthStateChanged(primaryAuth as Auth, (user) => {
          currentPrimaryUser = user;
          syncAuthState();
        });

  const unsubscribeCozy = cozyAuth
    ? onAuthStateChanged(cozyAuth, (user) => {
        currentCozyUser = user;
        syncAuthState();
      })
    : () => {};

  return () => {
    unsubscribePrimary();
    unsubscribeCozy();
  };
};

export const signInWithGoogleForYouTube = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  const cozyAuth = getCozyGoogleAuth();
  if (!cozyAuth) {
    throw new Error('ระบบยังไม่ได้ตั้งค่า Firebase Auth สำหรับเชื่อมต่อบัญชี Google ในโหมดนี้');
  }

  try {
    isSigningIn = true;
    const result = await signInWithPopup(cozyAuth, createCozyGoogleProvider());
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์เข้าถึงบัญชี Google กรุณาลองเข้าสู่ระบบอีกครั้ง');
    }
    setCachedToken(
      credential.accessToken,
      result.user.uid,
      primaryAuth.currentUser?.uid ?? null
    );
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

/**
 * Requests incremental Google Drive write scope (`https://www.googleapis.com/auth/drive`) only when saving documents.
 * Uses `auth/drive` (replacing `drive.readonly`) instead of `drive.file` because Firebase Auth's
 * `/__/auth/handler` attaches `context_uri=http://localhost:5173`, which Google OAuth rejects with
 * `400: invalid_request` for origin-bound `drive.file` requests unless the localhost origin is manually
 * added to the auto-created Firebase OAuth Web client's Authorized JavaScript origins.
 */
export const requestGoogleDriveWriteAccess = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  const cozyAuth = getCozyGoogleAuth();
  if (!cozyAuth) {
    throw new Error('ระบบยังไม่ได้ตั้งค่า Firebase Auth สำหรับขอสิทธิ์ Google Drive ในโหมดนี้');
  }

  const driveWriteProvider = new GoogleAuthProvider();
  for (const scope of SCOPES) {
    if (scope === 'https://www.googleapis.com/auth/drive.readonly') {
      driveWriteProvider.addScope('https://www.googleapis.com/auth/drive');
    } else {
      driveWriteProvider.addScope(scope);
    }
  }
  const activeCozyEmail = cozyAuth.currentUser?.email;
  const customParams: Record<string, string> = activeCozyEmail
    ? { prompt: 'consent', login_hint: activeCozyEmail }
    : { prompt: 'select_account consent' };
  driveWriteProvider.setCustomParameters(customParams);

  try {
    isSigningIn = true;
    const result = await signInWithPopup(cozyAuth, driveWriteProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('ไม่ได้รับสิทธิ์เขียนไฟล์ลง Google Drive กรุณาลองใหม่อีกครั้ง');
    }
    setCachedToken(
      credential.accessToken,
      result.user.uid,
      primaryAuth.currentUser?.uid ?? null
    );
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getYouTubeAccessToken = (
  expectedUid?: string | null,
  expectedOwnerUid?: string | null
): string | null => {
  const cozyAuth = getCozyGoogleAuth();
  const targetUid = expectedUid ?? cozyAuth?.currentUser?.uid ?? null;
  const targetOwnerUid = expectedOwnerUid ?? primaryAuth.currentUser?.uid ?? null;
  if (!targetUid) {
    return null;
  }

  if (cachedAccessToken) {
    if (cachedTokenExpiresAt && Date.now() >= cachedTokenExpiresAt) {
      clearYouTubeAccessToken();
      return null;
    }
    const uidMatches = !cachedTokenUid || cachedTokenUid === targetUid;
    const ownerMatches = !targetOwnerUid || !cachedTokenOwnerUid || cachedTokenOwnerUid === targetOwnerUid;
    if (uidMatches && ownerMatches) {
      return cachedAccessToken;
    }
  }

  const persisted = readPersistedToken(targetUid, targetOwnerUid);
  if (persisted) {
    cachedAccessToken = persisted.accessToken;
    cachedTokenUid = persisted.uid;
    cachedTokenOwnerUid = persisted.ownerUid;
    cachedTokenExpiresAt = persisted.expiresAt;
    return persisted.accessToken;
  }

  return null;
};

export const clearYouTubeAccessToken = () => {
  cachedAccessToken = null;
  cachedTokenUid = null;
  cachedTokenOwnerUid = null;
  cachedTokenExpiresAt = null;
  clearPersistedToken();
};

/**
 * Fully signs out Cozy Desk's isolated Google Auth session and revokes its OAuth access token,
 * without terminating the main T.i.M.E.S. Firebase session.
 */
export const signOutGoogle = async (): Promise<void> => {
  const cozyAuth = getCozyGoogleAuth();
  const tokenToRevoke =
    cachedAccessToken ??
    readPersistedToken(cozyAuth?.currentUser?.uid, primaryAuth.currentUser?.uid)?.accessToken ??
    null;

  clearYouTubeAccessToken();

  await Promise.allSettled([
    cozyAuth ? firebaseSignOut(cozyAuth) : Promise.resolve(),
    revokeGoogleAccessToken(tokenToRevoke),
  ]);
};
