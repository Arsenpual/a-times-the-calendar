import React, { lazy, useEffect } from "react";
import ActivityModeMockupPreview from "./activity-mode-mockup-preview.jsx";
import "./activity-mode-mockup-support.css";

const MOCKUP_LABELS = {
  "login-concept-2-cozy-desk-mockup": "Login · Concept 2 (Cozy Desk)",
  "login-concept-5-bento-mockup": "Login · Concept 5 (Bento Gateway)",
};

const ACTIVITY_MODE_MOCKUPS = Object.entries(
  import.meta.glob(["./activity-mode-*-mockup.jsx", "./login-*-mockup.jsx"])
).map(([path, loadModule]) => {
  const id = (path.split("/").pop() || "mockup.jsx").replace(/\.jsx$/, "");
  return {
    id,
    label:
      MOCKUP_LABELS[id]
      || id.replace(/^activity-mode-/, "").replace(/-mockup$/, "").replace(/-/g, " "),
    fullBleed: id.startsWith("login-"),
    Component: lazy(loadModule),
  };
});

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

      if (event.code === "KeyW") {
        event.preventDefault();
        const url = new URL(window.location.href);
        url.searchParams.set("activity-mode-mockup", "1");
        url.searchParams.delete("mockup");
        const popup = window.open(
          url.toString(),
          "times-activity-mode-mockups",
          `popup=yes,width=${window.screen.availWidth},height=${window.screen.availHeight}`,
        );
        if (popup) {
          popup.focus();
        } else {
          window.location.assign(url.toString());
        }
      }
    };

    window.addEventListener("keydown", openMockupMode);
    return () => window.removeEventListener("keydown", openMockupMode);
  }, []);
}
