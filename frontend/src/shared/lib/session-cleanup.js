const signOutCleanups = new Set();

/**
 * Registers an async cleanup callback to run when the main Firebase session signs out.
 * Allows feature modules (e.g. Cozy Desk OAuth) to clear in-memory credentials without
 * introducing cross-feature imports into features/auth.
 */
export function registerSignOutCleanup(fn) {
  if (typeof fn !== "function") return () => {};
  signOutCleanups.add(fn);
  return () => {
    signOutCleanups.delete(fn);
  };
}

export async function runSignOutCleanups() {
  const callbacks = Array.from(signOutCleanups);
  if (callbacks.length === 0) return;
  await Promise.allSettled(
    callbacks.map((fn) => Promise.resolve().then(() => fn()))
  );
}

/**
 * Best-effort revocation of a Google OAuth 2.0 access token via Google's revoke endpoint.
 */
export async function revokeGoogleAccessTokenBestEffort(token, { timeoutMs = 2500 } = {}) {
  if (!token || typeof token !== "string" || typeof fetch !== "function") return;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timeoutId =
    controller && typeof globalThis.setTimeout === "function"
      ? globalThis.setTimeout(() => controller.abort(), timeoutMs)
      : null;
  try {
    await fetch("https://oauth2.googleapis.com/revoke", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token }).toString(),
      signal: controller?.signal
    });
  } catch {
    // Best-effort revocation; local clearing and sign-out always proceed.
  } finally {
    if (timeoutId !== null && typeof globalThis.clearTimeout === "function") {
      globalThis.clearTimeout(timeoutId);
    }
  }
}
