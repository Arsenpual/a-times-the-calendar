import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { apiRequest } from "../../../shared/api/client.js";
import { useLanguage } from "../../../shared/i18n/i18n.jsx";
import { isCozyDeskLocalhostAllowed } from "../../../shared/lib/cozy-availability.js";
import { revokeGoogleAccessTokenBestEffort } from "../../../shared/lib/session-cleanup.js";

const COZY_GOOGLE_TOKEN_STORAGE_KEY = "cozy_desk_google_oauth_token_v1";
const COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY = "cozy_desk_google_drive_write_token_v1";
const PRIVACY_POLICY_URL = `${import.meta.env.BASE_URL}privacy.html`;
const TERMS_OF_SERVICE_URL = `${import.meta.env.BASE_URL}terms.html`;

function hasStoredSessionToken(storageKey) {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage?.getItem(storageKey);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(
      parsed &&
      typeof parsed.accessToken === "string" &&
      parsed.accessToken &&
      typeof parsed.expiresAt === "number" &&
      parsed.expiresAt > Date.now()
    );
  } catch {
    return false;
  }
}

function readStoredSessionAccessToken(storageKey) {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage?.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return typeof parsed?.accessToken === "string" && parsed.accessToken ? parsed.accessToken : null;
  } catch {
    return null;
  }
}

function getFullscreenPortalTarget() {
  if (typeof document === "undefined") return null;
  const target = document.fullscreenElement || document.webkitFullscreenElement || null;
  if (!target || target === document.documentElement || target === document.body) return null;
  return target.isConnected ? target : null;
}

/**
 * Slide-over settings drawer, opened from the ⚙️ icon in the header — in
 * dashboard mode that's next to the sign-out button; in reminder mode
 * it's the only header-right button, since sign-out/tag-search/add-
 * activity are dashboard-only concepts. Both buttons open this exact same
 * component (rendered once, mode-independent, at the bottom of app.jsx)
 * rather than each mode having its own drawer, so theme/language always
 * stay in sync regardless of which mode was active when they were
 * changed. Modal-style overlay + panel from the right, matching the
 * existing .modal-overlay pattern elsewhere in the app rather than
 * introducing a new routing concept — there's no dedicated "settings
 * page", this is just another overlay on top of whichever mode is active.
 *
 * Holds dark mode and language, structured as a list of labeled sections
 * so more settings can be added later without restructuring — each
 * section is its own block with a heading and one or more controls, not a
 * flat list of unrelated toggles.
 *
 * Reads/writes language via useLanguage() directly (not through props
 * like theme is) since LanguageProvider already owns that state globally
 * — no need for app.jsx to thread language/onLanguageChange down as
 * separate props when this component can just reach the context itself,
 * the same way any other component that needs a translated string does.
 *
 * @param {boolean} open
 * @param {() => void} onClose
 * @param {{nowIndicator:string}} reminderTimelineColors
 * @param {(partial: object) => void} onReminderTimelineColorsChange
 */
export default function SettingsDrawer({
  open,
  onClose,
  firebaseUser = null,
  calendarAccessToken,
  setCalendarTokenExpiresAtState,
  calendarTokenExpiresAtStorageKey,
  onTestFirestoreQuota,
  firestoreQuotaTestActive,
  darkMode = false,
  onToggleDarkMode,
  reminderTimelineColors,
  onReminderTimelineColorsChange,
  calendarConnected = false,
  onDisconnectCalendar
}) {
  const { t } = useLanguage();
  const cozyAllowed = isCozyDeskLocalhostAllowed();
  const [fullscreenTarget, setFullscreenTarget] = useState(getFullscreenPortalTarget);
  const [cozyConnected, setCozyConnected] = useState(false);
  const [cozyEmail, setCozyEmail] = useState(null);
  const [cozyDisconnecting, setCozyDisconnecting] = useState(false);

  useEffect(() => {
    if (!open || !cozyAllowed) return undefined;
    const localSessionConnected =
      hasStoredSessionToken(COZY_GOOGLE_TOKEN_STORAGE_KEY) ||
      hasStoredSessionToken(COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY);
    setCozyConnected(localSessionConnected);
    if (!firebaseUser) {
      setCozyEmail(null);
      return undefined;
    }
    let active = true;
    apiRequest("/api/cozy-desk/google-auth/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setCozyConnected(Boolean(data.connected) || localSessionConnected);
        setCozyEmail(typeof data.email === "string" && data.email ? data.email : null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [cozyAllowed, firebaseUser, open]);

  const handleDisconnectCozyGoogle = async () => {
    if (!window.confirm("ต้องการยกเลิกการเชื่อมต่อบริการ Google เสริมในโหมด Cozy Desk (Tasks, YouTube และ Drive) หรือไม่?")) {
      return;
    }
    setCozyDisconnecting(true);
    try {
      const tok1 = readStoredSessionAccessToken(COZY_GOOGLE_TOKEN_STORAGE_KEY);
      const tok2 = readStoredSessionAccessToken(COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY);
      try {
        window.sessionStorage?.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
        window.localStorage?.removeItem(COZY_GOOGLE_TOKEN_STORAGE_KEY);
        window.sessionStorage?.removeItem(COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY);
        window.localStorage?.removeItem(COZY_GOOGLE_DRIVE_WRITE_TOKEN_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      await Promise.allSettled([
        firebaseUser ? apiRequest("/api/cozy-desk/google-auth/connection", { method: "DELETE" }) : Promise.resolve(),
        tok1 ? revokeGoogleAccessTokenBestEffort(tok1) : Promise.resolve(),
        tok2 && tok2 !== tok1 ? revokeGoogleAccessTokenBestEffort(tok2) : Promise.resolve()
      ]);
      setCozyConnected(false);
      setCozyEmail(null);
      window.location.reload();
    } finally {
      setCozyDisconnecting(false);
    }
  };

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const syncFullscreenTarget = () => setFullscreenTarget(getFullscreenPortalTarget());
    syncFullscreenTarget();
    document.addEventListener("fullscreenchange", syncFullscreenTarget);
    document.addEventListener("webkitfullscreenchange", syncFullscreenTarget);
    return () => {
      document.removeEventListener("fullscreenchange", syncFullscreenTarget);
      document.removeEventListener("webkitfullscreenchange", syncFullscreenTarget);
    };
  }, []);

  // Escape ปิด drawer ได้ — เหมือน pattern เดียวกับ ActivityModal
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const drawerContent = (
    <div className="settings-overlay" onClick={onClose}>
      <div
        className="settings-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={t("settings.title")}
      >
        <div className="settings-drawer-header">
          <h2 className="settings-drawer-title">{t("settings.title")}</h2>
          <button
            type="button"
            className="settings-drawer-close"
            onClick={onClose}
            aria-label={t("settings.close")}
          >
            ✕
          </button>
        </div>

        <div className="settings-drawer-body">
          <section className="settings-section">
            <h3 className="settings-section-title">การแสดงผล</h3>
            <div className="settings-row">
              <div className="settings-row-label">
                <span className="settings-row-title">โหมดมืด (Dark Mode)</span>
                <span className="settings-row-desc">
                  {darkMode ? "กำลังใช้งานโหมดมืดทั้ง Activity และ Reminder Mode" : "กำลังใช้งานโหมดสว่างทั้ง Activity และ Reminder Mode"}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={darkMode}
                className={`settings-theme-switch${darkMode ? " is-on" : ""}`}
                onClick={() => onToggleDarkMode?.()}
                aria-label={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
                title={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              >
                <span className="settings-theme-switch-thumb" aria-hidden="true" />
              </button>
            </div>
          </section>

          {import.meta.env.DEV && <section className="settings-section">
            <h3 className="settings-section-title">เครื่องมือสำหรับนักพัฒนา</h3>
            <div className="settings-row">
              <div className="settings-row-label"><span className="settings-row-title">จำลอง token ใกล้หมดอายุ</span><span className="settings-row-desc">ตั้งเวลาเหลือ 4 นาที</span></div>
              <button type="button" className="settings-assistant-action" disabled={!calendarAccessToken} onClick={() => {
                const fakeExpiresAt = Date.now() + 4 * 60 * 1000;
                setCalendarTokenExpiresAtState(fakeExpiresAt);
                try { window.localStorage.setItem(calendarTokenExpiresAtStorageKey, String(fakeExpiresAt)); } catch { /* State remains active for this session. */ }
              }}>ทดสอบ</button>
            </div>
            {["localhost", "127.0.0.1", "::1"].includes(window.location.hostname) && <div className="settings-row">
              <div className="settings-row-label"><span className="settings-row-title">ตัวอย่างแจ้งเตือนโควต้า Firestore</span><span className="settings-row-desc">เปิดหรือปิดการจำลอง</span></div>
              <button type="button" className="settings-assistant-action" aria-pressed={firestoreQuotaTestActive} onClick={onTestFirestoreQuota}>{firestoreQuotaTestActive ? "ปิด" : "เปิด"}</button>
            </div>}
          </section>}

          <section className="settings-section">
            <h3 className="settings-section-title">Timeline</h3>
            <div className="settings-color-list">
              {[["nowIndicator", "เส้นเวลาปัจจุบัน (Now Indicator)", "ใช้สีเดียวกันทั้ง Activity Mode และ Reminder Mode"]].map(([key, title, description]) => (
                <label className="settings-color-row" key={key}>
                  <span className="settings-row-label">
                    <span className="settings-row-title">{title}</span>
                    <span className="settings-row-desc">{description}</span>
                  </span>
                  <input
                    type="color"
                    className="settings-color-input"
                    value={reminderTimelineColors?.[key]}
                    onChange={(event) => onReminderTimelineColorsChange?.({ [key]: event.target.value })}
                    aria-label={`เลือกสี${title}`}
                  />
                </label>
              ))}
            </div>
          </section>

          <section className="settings-section settings-connection-section">
            <h3 className="settings-section-title">การเชื่อมต่อ Google Calendar</h3>
            <p className="settings-section-note">
              {calendarConnected
                ? "เชื่อมต่ออยู่ — แอปเก็บ refresh token แบบเข้ารหัสเพื่อเชื่อมต่อปฏิทินให้ต่อเนื่อง"
                : "ยังไม่ได้เชื่อมต่อ Google Calendar"}
            </p>
            {calendarConnected && (
              <button
                type="button"
                className="settings-calendar-disconnect"
                onClick={async () => {
                  if (!window.confirm("ต้องการยกเลิกการเชื่อมต่อ Google Calendar หรือไม่? แอปจะลบ refresh token ที่เก็บไว้ และคุณเชื่อมต่อใหม่ได้ทุกเมื่อ")) return;
                  await onDisconnectCalendar?.();
                }}
              >
                ยกเลิกการเชื่อมต่อ
              </button>
            )}
          </section>

          {cozyAllowed && (
            <section className="settings-section settings-connection-section">
              <h3 className="settings-section-title">การเชื่อมต่อ Google เสริม (Cozy Desk · Localhost)</h3>
              <p className="settings-section-note">
                {cozyConnected
                  ? `เชื่อมต่ออยู่${cozyEmail ? ` (${cozyEmail})` : ""} — สำหรับ Google Tasks, YouTube และไฟล์ของแอปใน Drive (drive.file)`
                  : "ยังไม่ได้เชื่อมต่อบริการ Google เสริมในโหมด Cozy Desk"}
              </p>
              {cozyConnected && (
                <button
                  type="button"
                  className="settings-calendar-disconnect"
                  disabled={cozyDisconnecting}
                  onClick={handleDisconnectCozyGoogle}
                >
                  {cozyDisconnecting ? "กำลังยกเลิกการเชื่อมต่อ..." : "ยกเลิกการเชื่อมต่อ Cozy Desk"}
                </button>
              )}
            </section>
          )}

          <section className="settings-section">
            <h3 className="settings-section-title">นโยบายและข้อกำหนด</h3>
            <p className="settings-section-note" style={{ display: "flex", flexWrap: "wrap", gap: "8px 14px" }}>
              <a href={PRIVACY_POLICY_URL} target="_blank" rel="noreferrer">
                นโยบายความเป็นส่วนตัว (Privacy Policy)
              </a>
              <a href={TERMS_OF_SERVICE_URL} target="_blank" rel="noreferrer">
                ข้อกำหนดการใช้งาน (Terms of Service)
              </a>
            </p>
          </section>
        </div>
      </div>
    </div>
  );

  return fullscreenTarget && fullscreenTarget.isConnected
    ? createPortal(drawerContent, fullscreenTarget)
    : drawerContent;
}
