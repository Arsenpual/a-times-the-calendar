import React, { useEffect, useRef, useState } from "react";
import hybridCardHtml from "./merged_card_with_hybrid_badge.html?raw";

export default function ReminderOnceRoutineHybridMockup() {
  const iframeRef = useRef(null);
  const [frameHeight, setFrameHeight] = useState(640);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return undefined;

    let frameWindow = null;

    const forwardShortcut = (event) => {
      if (!event.ctrlKey || !event.altKey) return;
      event.preventDefault();
      window.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: event.key,
          code: event.code,
          ctrlKey: event.ctrlKey,
          altKey: event.altKey,
          shiftKey: event.shiftKey,
          metaKey: event.metaKey,
          bubbles: true,
          cancelable: true
        })
      );
    };

    const syncHeight = () => {
      try {
        const doc = iframe.contentDocument;
        const height = doc?.documentElement?.scrollHeight || doc?.body?.scrollHeight;
        if (height && height > 0) setFrameHeight(height + 12);
      } catch {
        // Ignore cross-origin errors if any
      }
    };

    const handleLoad = () => {
      syncHeight();
      try {
        frameWindow = iframe.contentWindow;
        frameWindow?.addEventListener("keydown", forwardShortcut, true);
        frameWindow?.addEventListener("click", () => window.setTimeout(syncHeight, 40));
      } catch {
        // Ignore cross-origin errors if any
      }
    };

    iframe.addEventListener("load", handleLoad);
    return () => {
      iframe.removeEventListener("load", handleLoad);
      try {
        frameWindow?.removeEventListener("keydown", forwardShortcut, true);
      } catch {
        // Ignore cleanup errors
      }
    };
  }, []);

  return (
    <div style={{ width: "100%", display: "flex", justifyContent: "center" }}>
      <iframe
        ref={iframeRef}
        title="Reminder · Hybrid (Once-At + Routine)"
        srcDoc={hybridCardHtml}
        style={{
          width: "100%",
          maxWidth: "520px",
          height: `${frameHeight}px`,
          border: 0,
          borderRadius: "16px",
          background: "transparent"
        }}
      />
    </div>
  );
}
