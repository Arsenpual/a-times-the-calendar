import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./now-indicator-color-menu.css";

const DEFAULT_NOW_COLOR = "#ea4335";
const NOW_COLOR_PRESETS = [
  { hex: "#ea4335", label: "แดง (ค่าเริ่มต้น)" },
  { hex: "#f97316", label: "ส้ม" },
  { hex: "#eab308", label: "เหลือง" },
  { hex: "#16a34a", label: "เขียว" },
  { hex: "#0ea5e9", label: "ฟ้า" },
  { hex: "#2563eb", label: "น้ำเงิน" },
  { hex: "#8b5cf6", label: "ม่วง" },
  { hex: "#ec4899", label: "ชมพู" },
  { hex: "#1c1b18", label: "ดำ" },
  { hex: "#f0ede6", label: "ขาว" }
];

const LINE_HIT_MARGIN_PX = 8;
const MENU_WIDTH = 224;
const MENU_HEIGHT = 158;

function isNearNowIndicatorLine(clientX, clientY) {
  const lines = document.querySelectorAll("[data-now-indicator-line]");
  for (const el of lines) {
    if (el.hidden) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    if (
      clientX >= rect.left - LINE_HIT_MARGIN_PX &&
      clientX <= rect.right + LINE_HIT_MARGIN_PX &&
      clientY >= rect.top - LINE_HIT_MARGIN_PX &&
      clientY <= rect.bottom + LINE_HIT_MARGIN_PX
    ) {
      return true;
    }
  }
  return false;
}

export default function NowIndicatorColorMenu({ currentColor = DEFAULT_NOW_COLOR, onChangeColor }) {
  const [menuPos, setMenuPos] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    const handleContextMenu = (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const directHit = Boolean(target?.closest?.("[data-now-indicator]"));
      const onInteractiveCard = Boolean(
        target?.closest?.(".daily-planner-event, .activity-day-view-event, .vertical-weekly-event, .reminder-card, .timeline-card")
      );
      const lineHit = !directHit && !onInteractiveCard && isNearNowIndicatorLine(event.clientX, event.clientY);

      if (!directHit && !lineHit) return;

      event.preventDefault();
      event.stopPropagation();
      const left = Math.max(8, Math.min(event.clientX, window.innerWidth - MENU_WIDTH - 8));
      const top = Math.max(8, Math.min(event.clientY, window.innerHeight - MENU_HEIGHT - 8));
      setMenuPos({ left, top });
    };

    document.addEventListener("contextmenu", handleContextMenu, true);
    return () => document.removeEventListener("contextmenu", handleContextMenu, true);
  }, []);

  useEffect(() => {
    if (!menuPos) return undefined;
    const handlePointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuPos(null);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuPos(null);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [menuPos]);

  if (!menuPos) return null;

  const normalizedCurrent = String(currentColor || DEFAULT_NOW_COLOR).toLowerCase();

  return createPortal(
    <div
      ref={menuRef}
      className="now-indicator-color-menu"
      style={{ left: `${menuPos.left}px`, top: `${menuPos.top}px` }}
      role="dialog"
      aria-label="เปลี่ยนสีเส้นเวลาปัจจุบัน (Now Indicator)"
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="now-indicator-color-menu-head">
        <span className="now-indicator-color-menu-title">
          <i className="now-indicator-color-menu-preview" style={{ background: normalizedCurrent }} aria-hidden="true" />
          สีเส้นเวลาปัจจุบัน
        </span>
        <button
          type="button"
          className="now-indicator-color-menu-reset"
          onClick={() => onChangeColor?.(DEFAULT_NOW_COLOR)}
          disabled={normalizedCurrent === DEFAULT_NOW_COLOR}
          title="คืนค่าสีเริ่มต้น"
        >
          รีเซ็ต
        </button>
      </div>

      <div className="now-indicator-color-swatches" role="radiogroup" aria-label="เลือกสีเส้นเวลาปัจจุบัน">
        {NOW_COLOR_PRESETS.map((preset) => {
          const isSelected = normalizedCurrent === preset.hex.toLowerCase();
          return (
            <button
              key={preset.hex}
              type="button"
              role="radio"
              aria-checked={isSelected}
              aria-label={preset.label}
              title={preset.label}
              className={`now-indicator-color-swatch${isSelected ? " is-active" : ""}`}
              style={{ "--swatch-color": preset.hex }}
              onClick={() => {
                onChangeColor?.(preset.hex);
                setMenuPos(null);
              }}
            />
          );
        })}
      </div>

      <label className="now-indicator-color-custom">
        <span>กำหนดสีเอง</span>
        <span className="now-indicator-color-custom-right">
          <code>{normalizedCurrent.toUpperCase()}</code>
          <input
            type="color"
            value={/^#[0-9a-f]{6}$/i.test(normalizedCurrent) ? normalizedCurrent : DEFAULT_NOW_COLOR}
            onChange={(event) => onChangeColor?.(event.target.value)}
            aria-label="เลือกสีเส้นเวลาปัจจุบันแบบกำหนดเอง"
          />
        </span>
      </label>
    </div>,
    document.body
  );
}
