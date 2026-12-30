// Development entry for Cozy Desk & AI modules (`vite` dev server on localhost).
export { default as CozyDeskMode } from "../features/cozy-desk/cozy-desk-mode.jsx";
export { loadLocalSleepLogs } from "../features/cozy-desk/api/sleepLogsApi.ts";

export function loadCozyAiFeature() {
  return import("../features/ai/index.ts");
}
