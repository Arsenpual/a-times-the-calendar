import React from "react";
import ReactDOM from "react-dom/client";
import App from "./app/app.jsx";
import { LanguageProvider } from "./shared/i18n/i18n.jsx";
import "./index.css";

const CHUNK_RELOAD_STORAGE_KEY = "times.chunk-preload-reloaded-at";
const CHUNK_RELOAD_COOLDOWN_MS = 30_000;

if (typeof window !== "undefined") {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      const lastReloadAt = Number(window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) || 0);
      if (Date.now() - lastReloadAt < CHUNK_RELOAD_COOLDOWN_MS) return;
      window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(Date.now()));
      event.preventDefault();
      window.location.reload();
    } catch {
      // If sessionStorage is blocked, let local error boundaries handle recovery.
    }
  });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </React.StrictMode>
);
