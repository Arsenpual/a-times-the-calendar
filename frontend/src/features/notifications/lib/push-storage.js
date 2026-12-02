export const LEGACY_PUSH_DISABLED_KEY = "times-the-calendar:push-disabled";
export const LEGACY_PUSH_TOKEN_KEY = "times-the-calendar:push-token";

export function pushDisabledKeyForUser(uid) {
  return uid ? `${LEGACY_PUSH_DISABLED_KEY}:${uid}` : null;
}

export function pushTokenKeyForUser(uid) {
  return uid ? `${LEGACY_PUSH_TOKEN_KEY}:${uid}` : null;
}

export function readPushDisabled(uid, storage = typeof localStorage !== "undefined" ? localStorage : null) {
  if (!storage || !uid) return false;
  const scopedKey = pushDisabledKeyForUser(uid);
  return storage.getItem(scopedKey) === "true";
}

/**
 * Unregisters the current user's FCM token from the backend on logout so a
 * shared device cannot continue delivering the previous account's reminders.
 * Must run BEFORE Firebase sign-out while the user's ID token is still valid.
 */
export async function unregisterPushTokenForUser({
  uid,
  fcmToken = null,
  unregisterToken,
  storage = typeof localStorage !== "undefined" ? localStorage : null
} = {}) {
  const tokenKey = pushTokenKeyForUser(uid);
  const storedScoped = storage && tokenKey ? storage.getItem(tokenKey) : null;
  const storedLegacy = storage ? storage.getItem(LEGACY_PUSH_TOKEN_KEY) : null;
  const tokenToRemove = fcmToken || storedScoped || storedLegacy;

  try {
    if (tokenToRemove && typeof unregisterToken === "function") {
      await unregisterToken(tokenToRemove);
    }
  } catch {
    // Best-effort backend cleanup so logout always completes even offline.
  }

  if (storage) {
    if (tokenKey) storage.removeItem(tokenKey);
    storage.removeItem(LEGACY_PUSH_TOKEN_KEY);
    storage.removeItem(LEGACY_PUSH_DISABLED_KEY);
  }
  return tokenToRemove;
}
