import { useCallback, useState } from "react";
import { isCozyDeskLocalhostAllowed } from "../../shared/lib/cozy-availability.js";

/** App-level navigation and transient overlays; resets on page reload. */
export function useAppNavigation() {
  const [mode, setModeState] = useState("activity");
  const setMode = useCallback((value) => setModeState((current) => {
    const next = typeof value === "function" ? value(current) : value;
    if (!["dashboard", "activity", "reminder", "cozy"].includes(next)) return current;
    if (next === "cozy" && !isCozyDeskLocalhostAllowed()) return current;
    return next;
  }), []);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return { mode, setMode, settingsOpen, setSettingsOpen };
}
