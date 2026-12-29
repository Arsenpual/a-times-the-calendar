/**
 * Determines whether Cozy Desk & AI features are enabled for the current runtime origin.
 * Strictly restricted to local development (`localhost` / loopback) so the public production
 * web app (`timesapp.online`) exposes only Dashboard, Activity Mode, and Reminder Mode.
 *
 * @param {string} [rawHostname]
 * @returns {boolean}
 */
export function isCozyDeskLocalhostAllowed(rawHostname) {
  const host =
    typeof rawHostname === "string"
      ? rawHostname.trim().toLowerCase()
      : typeof window !== "undefined" && window.location
        ? String(window.location.hostname || "").trim().toLowerCase()
        : "";
  return host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]";
}
