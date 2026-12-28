import React, { lazy, useEffect } from "react";
import ActivityModeMockupPreview from "./activity-mode-mockup-preview.jsx";
import "./activity-mode-mockup-support.css";

const MOCKUP_LABELS = {
  "dashboard-mode-bento-mockup": "Dashboard · Bento Overview (Mode 4)",
  "login-concept-2-cozy-desk-mockup": "Login · Concept 2 (Cozy Desk)",
  "login-concept-5-bento-mockup": "Login · Concept 5 (Bento Gateway)",
  "activity-mode-activity-popup-mockup": "Activity · Popup Menu",
  "activity-mode-add-activity-hybrid-mockup": "Activity · Add Activity (Hybrid)",
  "cozy-desk-workspace-drawer-mockup": "Cozy Desk · Workspace Drawer",
  "cozy-desk-hud-controls-mockup": "Cozy Desk · HUD & Controls",
  "reminder-mode-add-reminder-mockup": "Reminder · Add Reminder",
  "reminder-mode-cards-showcase-mockup": "Reminder · All 6 Cards",
  "reminder-mode-once-routine-hybrid-mockup": "Reminder · Hybrid (Once-At + Routine)",
  "reminder-mode-weekly-routine-hybrid-mockup": "Reminder · Hybrid (Weekly + Routine)",
};

const ACTIVITY_MODE_MOCKUPS = Object.entries(
  import.meta.glob([
    "./**/dashboard-mode-*-mockup.jsx",
    "./**/activity-mode-*-mockup.jsx",
    "./**/login-*-mockup.jsx",
    "./**/cozy-desk-*-mockup.jsx",
    "./**/reminder-mode-*-mockup.jsx",
  ])
)
  .map(([path, loadModule]) => {
    const id = (path.split("/").pop() || "mockup.jsx").replace(/\.jsx$/, "");
    return {
      id,
      label:
        MOCKUP_LABELS[id]
        || id.replace(/^activity-mode-/, "").replace(/-mockup$/, "").replace(/-/g, " "),
      fullBleed: id.startsWith("login-") || id.startsWith("dashboard-mode-"),
      Component: lazy(loadModule),
    };
  })
  .sort((a, b) => Number(b.fullBleed) - Number(a.fullBleed) || a.label.localeCompare(b.label));

export function isDevMockupRequest() {
  return new URLSearchParams(window.location.search).has("activity-mode-mockup");
}

export function DevMockupRoute() {
  return <ActivityModeMockupPreview mockups={ACTIVITY_MODE_MOCKUPS} />;
}

export function useDevMockupShortcut() {
  useEffect(() => {
    const openMockupMode = (event) => {
      const target = event.target;
      if (
        target?.tagName === "INPUT"
        || target?.tagName === "TEXTAREA"
        || target?.isContentEditable
        || !event.ctrlKey
        || !event.altKey
      ) return;

      const navigateInTab = (mockupId) => {
        const url = new URL(window.location.href);
        if (mockupId === null) {
          url.searchParams.delete("activity-mode-mockup");
          url.searchParams.delete("mockup");
        } else {
          url.searchParams.set("activity-mode-mockup", "1");
          if (mockupId) {
            url.searchParams.set("mockup", mockupId);
          } else {
            url.searchParams.delete("mockup");
          }
        }
        window.location.assign(url.toString());
      };

      if (event.code === "KeyD") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "dashboard-mode-bento-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("dashboard-mode-bento-mockup");
        }
        return;
      }

      if (event.code === "KeyL") {
        event.preventDefault();
        if (isDevMockupRequest()) {
          navigateInTab(null);
        } else {
          navigateInTab("login-concept-2-cozy-desk-mockup");
        }
        return;
      }

      if (event.code === "Digit2") {
        event.preventDefault();
        navigateInTab("login-concept-2-cozy-desk-mockup");
        return;
      }

      if (event.code === "Digit5") {
        event.preventDefault();
        navigateInTab("login-concept-5-bento-mockup");
        return;
      }

      if (event.code === "KeyP") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "activity-mode-activity-popup-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("activity-mode-activity-popup-mockup");
        }
        return;
      }

      if (event.code === "KeyA") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "activity-mode-add-activity-hybrid-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("activity-mode-add-activity-hybrid-mockup");
        }
        return;
      }

      if (event.code === "KeyC") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "cozy-desk-workspace-drawer-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("cozy-desk-workspace-drawer-mockup");
        }
        return;
      }

      if (event.code === "KeyH") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "cozy-desk-hud-controls-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("cozy-desk-hud-controls-mockup");
        }
        return;
      }

      if (event.code === "KeyR") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "reminder-mode-add-reminder-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("reminder-mode-add-reminder-mockup");
        }
        return;
      }

      if (event.code === "KeyM") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "reminder-mode-cards-showcase-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("reminder-mode-cards-showcase-mockup");
        }
        return;
      }

      if (event.code === "KeyU") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "reminder-mode-once-routine-hybrid-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("reminder-mode-once-routine-hybrid-mockup");
        }
        return;
      }

      if (event.code === "KeyK") {
        event.preventDefault();
        const currentMockup = new URLSearchParams(window.location.search).get("mockup");
        if (isDevMockupRequest() && currentMockup === "reminder-mode-weekly-routine-hybrid-mockup") {
          navigateInTab(null);
        } else {
          navigateInTab("reminder-mode-weekly-routine-hybrid-mockup");
        }
        return;
      }

      if (event.code === "KeyW") {
        event.preventDefault();
        event.stopImmediatePropagation?.();
        if (isDevMockupRequest()) {
          navigateInTab(null);
        } else {
          navigateInTab("");
        }
      }
    };

    window.addEventListener("keydown", openMockupMode, true);
    return () => window.removeEventListener("keydown", openMockupMode, true);
  }, []);
}
