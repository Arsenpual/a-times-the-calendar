// Vite aliases `@cozy-desk` to this inert module in production builds so zero
// Cozy Desk or AI UI chunks are shipped to the public web app (`timesapp.online`).
export function CozyDeskMode() {
  return null;
}

export function loadCozyAiFeature() {
  return Promise.resolve(null);
}

export function loadLocalSleepLogs() {
  return [];
}
