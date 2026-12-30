/**
 * Determines whether Cozy Desk & AI features are enabled for the current runtime origin.
 * Strictly restricted to local development (`localhost` / loopback) so the public production
 * web app (`timesapp.online`) exposes only Dashboard, Activity Mode, and Reminder Mode.
 *
 * @param {string} [rawHostname]
 * @returns {boolean}
 */
export function isCozyDeskLocalhostAllowed(rawHostname) {
  if (
    rawHostname === undefined &&
    typeof import.meta !== "undefined" &&
    import.meta.env &&
    import.meta.env.PROD &&
    import.meta.env.VITE_ENABLE_COZY_DESK !== "1"
  ) {
    return false;
  }
  const host =
    typeof rawHostname === "string"
      ? rawHostname.trim().toLowerCase()
      : typeof window !== "undefined" && window.location
        ? String(window.location.hostname || "").trim().toLowerCase()
        : "";
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}
