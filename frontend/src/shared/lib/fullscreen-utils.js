/**
 * Cross-browser Fullscreen helpers and shared Ctrl/Cmd + Shift + F shortcut detector
 * used across Activity Mode, Reminder Mode, and Cozy Desk.
 */

export function getFullscreenElement() {
  if (typeof document === "undefined") return null;
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

export function getSafeFullscreenPortalTarget() {
  if (typeof document === "undefined") return null;
  const fsEl = getFullscreenElement();
  if (!fsEl || fsEl === document.documentElement || fsEl === document.body || !fsEl.isConnected) {
    return document.body;
  }
  return fsEl;
}

export async function requestElementFullscreen(element) {
  if (!element) return false;
  const request = element.requestFullscreen || element.webkitRequestFullscreen;
  if (typeof request !== "function") return false;
  await request.call(element);
  return true;
}

export async function exitDocumentFullscreen() {
  if (typeof document === "undefined") return false;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (typeof exit !== "function") return false;
  await exit.call(document);
  return true;
}

export async function toggleDocumentFullscreen(targetElement = null) {
  if (typeof document === "undefined") return false;
  if (getFullscreenElement()) {
    return exitDocumentFullscreen();
  }
  const target = targetElement || document.documentElement;
  return requestElementFullscreen(target);
}

export function isFullscreenShortcut(event) {
  if (!event) return false;
  if (!(event.ctrlKey || event.metaKey) || !event.shiftKey || event.altKey) return false;
  if (String(event.key || "").toLowerCase() !== "f" && event.code !== "KeyF") return false;
  if (event.target?.closest?.("input, textarea, select, [contenteditable='true']")) return false;
  return true;
}
