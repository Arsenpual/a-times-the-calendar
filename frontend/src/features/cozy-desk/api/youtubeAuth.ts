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
import {
  registerSignOutCleanup,
  revokeGoogleAccessTokenBestEffort,
} from '../../../shared/lib/session-cleanup.js';

export const SCOPES = [
  'https://www.googleapis.com/auth/youtube.readonly',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/gmail.readonly',
] as const;

export const DRIVE_WRITE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const COZY_GOOGLE_TOKEN_STORAGE_KEY = 'cozy_desk_google_oauth_token_v1';
export const COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY = 'cozy_desk_google_drive_write_token_v1';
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

function clearLegacyLocalStorageToken(storageKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage access errors
  }
}

function readPersistedTokenForKey(
  storageKey: string,
  expectedUid?: string | null,
  expectedOwnerUid?: string | null
): PersistedGoogleToken | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(storageKey);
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
      window.sessionStorage.removeItem(storageKey);
      return null;
    }
    if (Date.now() >= parsed.expiresAt) {
      window.sessionStorage.removeItem(storageKey);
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

function writePersistedTokenForKey(
  storageKey: string,
  accessToken: string,
  uid: string,
  ownerUid: string | null
): number {
  const expiresAt = Date.now() + GOOGLE_ACCESS_TOKEN_TTL_MS;
  clearLegacyLocalStorageToken(storageKey);
  if (typeof window !== 'undefined') {
    try {
      const payload: PersistedGoogleToken = {
        accessToken,
        uid,
        ownerUid,
        expiresAt,
      };
      window.sessionStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota / private-browsing errors and keep in-memory cache working
    }
  }
  return expiresAt;
}

function clearPersistedTokenForKey(storageKey: string): void {
  clearLegacyLocalStorageToken(storageKey);
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(storageKey);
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

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenUid: string | null = null;
let cachedTokenOwnerUid: string | null = null;
let cachedTokenExpiresAt: number | null = null;

let cachedDriveWriteToken: string | null = null;
let cachedDriveWriteUid: string | null = null;
let cachedDriveWriteOwnerUid: string | null = null;
let cachedDriveWriteExpiresAt: number | null = null;

function setCachedToken(accessToken: string, uid: string, ownerUid: string | null): void {
  cachedAccessToken = accessToken;
  cachedTokenUid = uid;
  cachedTokenOwnerUid = ownerUid;
  cachedTokenExpiresAt = writePersistedTokenForKey(
    COZY_GOOGLE_TOKEN_STORAGE_KEY,
    accessToken,
    uid,
    ownerUid
  );
}

function setCachedDriveWriteToken(accessToken: string, uid: string, ownerUid: string | null): void {
  cachedDriveWriteToken = accessToken;
  cachedDriveWriteUid = uid;
  cachedDriveWriteOwnerUid = ownerUid;
  cachedDriveWriteExpiresAt = writePersistedTokenForKey(
    COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY,
    accessToken,
    uid,
    ownerUid
  );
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
    if (cachedDriveWriteUid && cachedDriveWriteUid !== result.user.uid) {
      clearGoogleDriveWriteAccessToken();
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
 * Requests incremental least-privilege Google Drive write scope (`https://www.googleapis.com/auth/drive.file`)
 * in a standalone OAuth request so it never collides with `youtube.readonly` (which Google OAuth forbids
 * combining with `drive.file` in a single request) and preserves the existing Cozy Desk Google token.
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
  driveWriteProvider.addScope(DRIVE_WRITE_SCOPE);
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
    setCachedDriveWriteToken(
      credential.accessToken,
      result.user.uid,
      primaryAuth.currentUser?.uid ?? null
    );
    return { user: result.user, accessToken: credential.accessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getGoogleDriveWriteAccessToken = (
  expectedUid?: string | null,
  expectedOwnerUid?: string | null
): string | null => {
  const cozyAuth = getCozyGoogleAuth();
  const targetUid = expectedUid ?? cozyAuth?.currentUser?.uid ?? null;
  const targetOwnerUid = expectedOwnerUid ?? primaryAuth.currentUser?.uid ?? null;
  if (!targetUid) {
    return null;
  }

  if (cachedDriveWriteToken) {
    if (cachedDriveWriteExpiresAt && Date.now() >= cachedDriveWriteExpiresAt) {
      clearGoogleDriveWriteAccessToken();
      return null;
    }
    const uidMatches = !cachedDriveWriteUid || cachedDriveWriteUid === targetUid;
    const ownerMatches =
      !targetOwnerUid || !cachedDriveWriteOwnerUid || cachedDriveWriteOwnerUid === targetOwnerUid;
    if (uidMatches && ownerMatches) {
      return cachedDriveWriteToken;
    }
  }

  const persisted = readPersistedTokenForKey(
    COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY,
    targetUid,
    targetOwnerUid
  );
  if (persisted) {
    cachedDriveWriteToken = persisted.accessToken;
    cachedDriveWriteUid = persisted.uid;
    cachedDriveWriteOwnerUid = persisted.ownerUid;
    cachedDriveWriteExpiresAt = persisted.expiresAt;
    return persisted.accessToken;
  }

  return null;
};

export const clearGoogleDriveWriteAccessToken = () => {
  cachedDriveWriteToken = null;
  cachedDriveWriteUid = null;
  cachedDriveWriteOwnerUid = null;
  cachedDriveWriteExpiresAt = null;
  clearPersistedTokenForKey(COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY);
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

  const persisted = readPersistedTokenForKey(
    COZY_GOOGLE_TOKEN_STORAGE_KEY,
    targetUid,
    targetOwnerUid
  );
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
  clearPersistedTokenForKey(COZY_GOOGLE_TOKEN_STORAGE_KEY);
  clearGoogleDriveWriteAccessToken();
};

/**
 * Fully signs out Cozy Desk's isolated Google Auth session and revokes its OAuth access tokens,
 * without terminating the main T.i.M.E.S. Firebase session.
 */
export const signOutGoogle = async (): Promise<void> => {
  const cozyAuth = getCozyGoogleAuth();
  const tokenToRevoke =
    cachedAccessToken ??
    readPersistedTokenForKey(
      COZY_GOOGLE_TOKEN_STORAGE_KEY,
      cozyAuth?.currentUser?.uid,
      primaryAuth.currentUser?.uid
    )?.accessToken ??
    null;
  const driveWriteTokenToRevoke =
    cachedDriveWriteToken ??
    readPersistedTokenForKey(
      COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY,
      cozyAuth?.currentUser?.uid,
      primaryAuth.currentUser?.uid
    )?.accessToken ??
    null;

  clearYouTubeAccessToken();

  await Promise.allSettled([
    cozyAuth ? firebaseSignOut(cozyAuth) : Promise.resolve(),
    revokeGoogleAccessTokenBestEffort(tokenToRevoke, { timeoutMs: REVOKE_TIMEOUT_MS }),
    driveWriteTokenToRevoke && driveWriteTokenToRevoke !== tokenToRevoke
      ? revokeGoogleAccessTokenBestEffort(driveWriteTokenToRevoke, {
          timeoutMs: REVOKE_TIMEOUT_MS,
        })
      : Promise.resolve(),
  ]);
};

// Ensure main T.i.M.E.S. sign-out always clears Cozy Desk's in-memory token and revokes it.
registerSignOutCleanup(signOutGoogle);
