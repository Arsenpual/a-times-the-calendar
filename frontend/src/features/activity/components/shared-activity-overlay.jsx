import React, { useEffect, useMemo, useState } from "react";
import { isCozyDeskLocalhostAllowed } from "../../../shared/lib/cozy-availability.js";
import {
  buildGoogleCalendarAddUrl,
  buildGoogleMapsSearchUrl,
  downloadIcsFile,
  formatSharedActivitySchedule,
  formatSharedRecurrenceSummary
} from "../lib/activity-share-utils.js";
import "../styles/activity-share-page.css";

/**
 * Lightweight Guest Local Mode Warning Banner + Shared Activity Detail Modal
 * mounted directly inside AccountApp (reusing the real ActivityModeWeekSpine).
 */
export function SharedActivityBanner({
  isGuest,
  hasShareLink,
  status,
  share,
  errorMessage,
  sharedPreviewActive = false,
  sharedImportedLocally = false,
  sharedImporting = false,
  onPreviewInApp = null,
  onImportToLocal = null,
  onRetry,
  onOpenDetail,
  onLogin,
  onDismiss,
  onCloseBanner = null
}) {
  const [icsDownloaded, setIcsDownloaded] = useState(false);
  const gcalUrl = useMemo(() => (share ? buildGoogleCalendarAddUrl(share) : ""), [share]);

  const handleDownloadIcs = () => {
    if (!share) return;
    downloadIcsFile(share);
    setIcsDownloaded(true);
    window.setTimeout(() => setIcsDownloaded(false), 2400);
  };

  return (
    <div className="ashare-guest-banner" role="region" aria-label="แถบสถานะโหมดผู้เยี่ยมชมและกิจกรรมที่แชร์">
      <div className="ashare-guest-banner-row">
        <div className="ashare-guest-warn">
          <span className="ashare-guest-badge">
            {isGuest ? "โหมดไม่เข้าสู่ระบบ · เก็บข้อมูลบนเบราว์เซอร์" : "พรีวิวกิจกรรมที่แชร์"}
          </span>

          {hasShareLink && status === "loading" && (
            <span className="ashare-guest-msg">กำลังโหลดรายละเอียดกิจกรรมที่แชร์…</span>
          )}
          {hasShareLink && status === "not_found" && (
            <span className="ashare-guest-msg">
              ⚠️ ไม่พบกิจกรรมที่แชร์นี้ หรือลิงก์อาจถูกเจ้าของยกเลิกแล้ว (คุณยังสร้างตารางส่วนตัวบนเบราว์เซอร์นี้ได้ปกติ)
            </span>
          )}
          {hasShareLink && status === "error" && (
            <span className="ashare-guest-msg">
              ⚠️ {errorMessage || "ไม่สามารถโหลดข้อมูลกิจกรรมได้ชั่วคราว"}
            </span>
          )}
          {hasShareLink && status === "ready" && share && (
            <span className="ashare-guest-msg">
              {isGuest ? (
                <>
                  ⚠️ กำลังแสดงกิจกรรม <strong>{share.summary}</strong> — ข้อมูลทั้งหมดเก็บในเบราว์เซอร์เครื่องนี้เท่านั้น{" "}
                  <strong>บางฟีเจอร์จะใช้งานไม่ได้</strong>{" "}
                  {isCozyDeskLocalhostAllowed()
                    ? "(ซิงก์ Google Calendar อัตโนมัติ, แชร์ลิงก์, Telegram และผู้ช่วย AI)"
                    : "(ซิงก์ Google Calendar อัตโนมัติ, แชร์ลิงก์ และแจ้งเตือน Telegram)"}
                </>
              ) : (
                <>
                  กำลังแสดงกิจกรรมที่แชร์: <strong>{share.summary}</strong> บน Timeline ของคุณ
                </>
              )}
            </span>
          )}
          {!hasShareLink && isGuest && (
            <span className="ashare-guest-msg">
              ⚠️ โหมดผู้เยี่ยมชมใช้งานได้เฉพาะ <strong>Activity Mode</strong> โดยเก็บข้อมูลบนเบราว์เซอร์เครื่องนี้เท่านั้น (ไม่ซิงก์ข้ามอุปกรณ์) —{" "}
              <strong>ฟีเจอร์อื่นจะใช้งานไม่ได้</strong>{" "}
              {isCozyDeskLocalhostAllowed()
                ? "เช่น Reminder, Cozy Desk, ซิงก์ Google Calendar, แจ้งเตือน Telegram และผู้ช่วย AI"
                : "เช่น Reminder, ซิงก์ Google Calendar และแจ้งเตือน Telegram"}
            </span>
          )}
        </div>

        <div className="ashare-guest-actions">
          {hasShareLink && status === "error" && onRetry && (
            <button
              type="button"
              className="ashare-bar-btn ashare-bar-btn--ghost"
              onClick={onRetry}
            >
              ลองใหม่
            </button>
          )}
          {hasShareLink && status === "ready" && share && (
            <>
              {!sharedPreviewActive && !sharedImportedLocally && onPreviewInApp && (
                <button
                  type="button"
                  className="ashare-bar-btn ashare-bar-btn--ghost"
                  onClick={onPreviewInApp}
                >
                  👀 ดูพรีวิวบนไทม์ไลน์
                </button>
              )}
              <button
                type="button"
                className="ashare-bar-btn ashare-bar-btn--ghost"
                onClick={onOpenDetail}
              >
                รายละเอียด
              </button>
              {onImportToLocal && (
                <button
                  type="button"
                  className="ashare-bar-btn ashare-bar-btn--ghost"
                  disabled={sharedImportedLocally || sharedImporting}
                  onClick={onImportToLocal}
                >
                  {sharedImportedLocally
                    ? (isGuest ? "บันทึกบนเครื่องแล้ว ✓" : "บันทึกลงไทม์ไลน์แล้ว ✓")
                    : sharedImporting
                      ? "กำลังบันทึก…"
                      : (isGuest ? "+ บันทึกลงตารางเครื่องนี้" : "+ บันทึกลงไทม์ไลน์")}
                </button>
              )}
              <a
                href={gcalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="ashare-bar-btn ashare-bar-btn--primary"
              >
                <span aria-hidden="true">📆</span>
                <span>เพิ่มลง Google Calendar</span>
              </a>
              <button
                type="button"
                className="ashare-bar-btn ashare-bar-btn--ghost"
                onClick={handleDownloadIcs}
                title="ดาวน์โหลดไฟล์ปฏิทิน (.ics) สำหรับ Apple Calendar / Outlook"
              >
                {icsDownloaded ? "โหลด .ics แล้ว ✓" : "⬇ .ics"}
              </button>
            </>
          )}
          {isGuest ? (
            <>
              <button
                type="button"
                className="ashare-bar-btn ashare-bar-btn--login"
                onClick={onLogin}
              >
                เข้าสู่ระบบ
              </button>
              {onCloseBanner && (
                <button
                  type="button"
                  className="ashare-bar-close"
                  onClick={onCloseBanner}
                  aria-label="ปิดแถบแจ้งเตือน"
                  title="ปิดแถบแจ้งเตือนเพื่อใช้งานต่อ"
                >
                  ✕
                </button>
              )}
            </>
          ) : (
            onDismiss && (
              <button
                type="button"
                className="ashare-bar-btn ashare-bar-btn--ghost"
                onClick={onDismiss}
              >
                ปิดพรีวิว
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function SharedActivityBadgeRow({ share, safeLinks = [] }) {
  const hasCategory = Boolean(share?.category?.name);
  const hasRecurrence = Array.isArray(share?.recurrence) && share.recurrence.length > 0;
  const hasLinks = safeLinks.length > 0;
  const hasLocation = Boolean(typeof share?.location === "string" && share.location.trim());
  if (!hasCategory && !hasRecurrence && !hasLinks && !hasLocation) return null;

  return (
    <div className="ashare-badge-row" aria-label="ป้ายข้อมูลกิจกรรม">
      {hasCategory && (
        <span
          className="ashare-pill ashare-pill--cat"
          style={{ borderColor: share.category.color || "#2f5bd8" }}
        >
          <span
            className="ashare-pill-dot"
            style={{ background: share.category.color || "#2f5bd8" }}
            aria-hidden="true"
          />
          <span>{share.category.name}</span>
        </span>
      )}
      {hasRecurrence && (
        <span className="ashare-pill ashare-pill--repeat">กิจกรรมทำซ้ำ</span>
      )}
      {hasLinks && (
        <span className="ashare-pill ashare-pill--link">
          แนบลิ้งค์{safeLinks.length > 1 ? ` (${safeLinks.length})` : ""}
        </span>
      )}
      {hasLocation && (
        <span className="ashare-pill ashare-pill--loc">แนบโลเคชั่น</span>
      )}
    </div>
  );
}

export function SharedActivityDetailModal({
  share,
  isGuest = false,
  sharedImportedLocally = false,
  sharedImporting = false,
  importError = "",
  onImportToLocal = null,
  onClose
}) {
  const [icsDownloaded, setIcsDownloaded] = useState(false);
  const schedule = useMemo(() => formatSharedActivitySchedule(share), [share]);
  const recurrenceSummary = useMemo(() => formatSharedRecurrenceSummary(share), [share]);
  const gcalUrl = useMemo(() => (share ? buildGoogleCalendarAddUrl(share) : ""), [share]);
  const entryMapsUrl = useMemo(
    () => (share?.location ? buildGoogleMapsSearchUrl(share.location) : null),
    [share?.location]
  );
  const entrySafeLinks = useMemo(
    () => (Array.isArray(share?.links) ? share.links.filter((item) => item?.url && /^https?:\/\//i.test(item.url)) : []),
    [share?.links]
  );
  const mapsUrl = useMemo(
    () => (share?.location ? buildGoogleMapsSearchUrl(share.location) : null),
    [share?.location]
  );
  const safeLinks = useMemo(
    () => (Array.isArray(share?.links) ? share.links.filter((item) => item?.url && /^https?:\/\//i.test(item.url)) : []),
    [share?.links]
  );

  if (!share) return null;

  const handleDownloadIcs = () => {
    downloadIcsFile(share);
    setIcsDownloaded(true);
    window.setTimeout(() => setIcsDownloaded(false), 2400);
  };

  return (
    <div
      className="ashare-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`รายละเอียดกิจกรรม ${share.summary}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.();
      }}
    >
      <div className="ashare-modal-card">
        <div className="ashare-modal-head">
          <div>
            <div className="ashare-kicker">รายละเอียดกิจกรรมที่แชร์</div>
            <h2 className="ashare-title">{share.summary}</h2>
            <SharedActivityBadgeRow share={share} safeLinks={safeLinks} />
          </div>
          <button
            type="button"
            className="ashare-modal-close"
            onClick={onClose}
            aria-label="ปิดหน้าต่างรายละเอียด"
          >
            ✕
          </button>
        </div>

        <div className="ashare-meta-list">
          <div className="ashare-meta-row">
            <span className="ashare-meta-icon" aria-hidden="true">📅</span>
            <div className="ashare-meta-body">
              <div className="ashare-meta-primary">{schedule.dateText || "ไม่ระบุวันที่"}</div>
              <div className="ashare-meta-secondary">
                <span>{schedule.timeText}</span>
                {schedule.durationText && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{schedule.durationText}</span>
                  </>
                )}
                {share.timeZone && !share.isAllDay && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{share.timeZone}</span>
                  </>
                )}
              </div>
              {recurrenceSummary && (
                <div className="ashare-meta-secondary" style={{ color: "#2f5bd8", fontWeight: 600, marginTop: "2px" }}>
                  🔁 {recurrenceSummary}
                </div>
              )}
            </div>
          </div>

          {share.location && (
            <div className="ashare-meta-row">
              <span className="ashare-meta-icon" aria-hidden="true">📍</span>
              <div className="ashare-meta-body">
                <div className="ashare-meta-primary">{share.location}</div>
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ashare-inline-link"
                  >
                    เปิดใน Google Maps ↗
                  </a>
                )}
              </div>
            </div>
          )}

          {safeLinks.length > 0 && (
            <div className="ashare-meta-row">
              <span className="ashare-meta-icon" aria-hidden="true">🔗</span>
              <div className="ashare-meta-body">
                <div className="ashare-meta-label">ลิงก์แนบ ({safeLinks.length})</div>
                {safeLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ashare-inline-link"
                  >
                    {link.title || link.url} ↗
                  </a>
                ))}
              </div>
            </div>
          )}

          {share.description && (
            <div className="ashare-meta-row">
              <span className="ashare-meta-icon" aria-hidden="true">📝</span>
              <div className="ashare-meta-body">
                <div className="ashare-meta-label">รายละเอียด</div>
                <p className="ashare-description">{share.description}</p>
              </div>
            </div>
          )}
        </div>

        {importError && (
          <div
            role="alert"
            style={{
              padding: "10px 12px",
              borderRadius: "10px",
              background: "#fdecea",
              border: "1px solid #f5c2c0",
              color: "#b42318",
              fontSize: "13px",
              lineHeight: 1.5
            }}
          >
            ⚠️ {importError}
          </div>
        )}

        <div className="ashare-actions">
          <a
            href={gcalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ashare-btn ashare-btn--primary"
          >
            <span aria-hidden="true">📆</span>
            <span>เพิ่มลง Google Calendar</span>
          </a>

          {onImportToLocal && (
            <button
              type="button"
              className="ashare-btn ashare-btn--secondary"
              disabled={sharedImportedLocally || sharedImporting}
              onClick={onImportToLocal}
            >
              <span aria-hidden="true">💾</span>
              <span>
                {sharedImportedLocally
                  ? (isGuest ? "บันทึกลงตารางบนเครื่องนี้แล้ว ✓" : "บันทึกลง Timeline แล้ว ✓")
                  : sharedImporting
                    ? "กำลังบันทึกลง Timeline…"
                    : (isGuest
                        ? "บันทึกลงตารางบนเครื่องนี้ (แก้ไขต่อได้)"
                        : "บันทึกลง Timeline ของคุณ")}
              </span>
            </button>
          )}

          <button
            type="button"
            className="ashare-btn ashare-btn--secondary"
            onClick={handleDownloadIcs}
          >
            <span aria-hidden="true">⬇</span>
            <span>{icsDownloaded ? "ดาวน์โหลดไฟล์ .ics แล้ว ✓" : "ดาวน์โหลดไฟล์ปฏิทิน (.ics)"}</span>
          </button>
        </div>

        <p className="ashare-footnote">
          ไม่ต้องสมัครสมาชิกหรือเข้าสู่ระบบใน T.i.M.E.S. — บันทึกเข้า Google Calendar หรือเก็บไว้ในเบราว์เซอร์เครื่องนี้ได้ทันที
        </p>
      </div>
    </div>
  );
}

export function SharedActivityEntryModal({
  share,
  isGuest = true,
  sharedImporting = false,
  importError = "",
  onPreviewInApp,
  onSaveToDevice = null,
  onDismiss = null,
  onSaveToGoogleCalendar
}) {
  const schedule = useMemo(() => formatSharedActivitySchedule(share), [share]);
  const recurrenceSummary = useMemo(() => formatSharedRecurrenceSummary(share), [share]);
  const gcalUrl = useMemo(() => (share ? buildGoogleCalendarAddUrl(share) : ""), [share]);
  const entryMapsUrl = useMemo(
    () => (share?.location ? buildGoogleMapsSearchUrl(share.location) : null),
    [share?.location]
  );
  const entrySafeLinks = useMemo(
    () => (Array.isArray(share?.links) ? share.links.filter((item) => item?.url && /^https?:\/\//i.test(item.url)) : []),
    [share?.links]
  );

  const handleDismiss = onDismiss || onPreviewInApp;

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleDismiss?.();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleDismiss]);

  if (!share) return null;

  return (
    <div
      className="ashare-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`เลือกวิธีเปิดกิจกรรม ${share.summary}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) handleDismiss?.();
      }}
    >
      <div className="ashare-modal-card">
        <div className="ashare-modal-head">
          <div>
            <div className="ashare-kicker">มีคนแชร์กิจกรรมให้คุณ</div>
            <h2 className="ashare-title">{share.summary}</h2>
            <SharedActivityBadgeRow share={share} safeLinks={entrySafeLinks} />
          </div>
          <button
            type="button"
            className="ashare-modal-close"
            onClick={handleDismiss}
            aria-label="ปิดหน้าต่าง"
          >
            ✕
          </button>
        </div>

        <div className="ashare-meta-list">
          <div className="ashare-meta-row">
            <span className="ashare-meta-icon" aria-hidden="true">📅</span>
            <div className="ashare-meta-body">
              <div className="ashare-meta-primary">{schedule.dateText || "ไม่ระบุวันที่"}</div>
              <div className="ashare-meta-secondary">
                <span>{schedule.timeText}</span>
                {schedule.durationText && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span>{schedule.durationText}</span>
                  </>
                )}
              </div>
              {recurrenceSummary && (
                <div className="ashare-meta-secondary" style={{ color: "#2f5bd8", fontWeight: 600, marginTop: "2px" }}>
                  🔁 {recurrenceSummary}
                </div>
              )}
            </div>
          </div>

          {share.location && (
            <div className="ashare-meta-row">
              <span className="ashare-meta-icon" aria-hidden="true">📍</span>
              <div className="ashare-meta-body">
                <div className="ashare-meta-primary">{share.location}</div>
                {entryMapsUrl && (
                  <a
                    href={entryMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ashare-inline-link"
                  >
                    เปิดใน Google Maps ↗
                  </a>
                )}
              </div>
            </div>
          )}

          {entrySafeLinks.length > 0 && (
            <div className="ashare-meta-row">
              <span className="ashare-meta-icon" aria-hidden="true">🔗</span>
              <div className="ashare-meta-body">
                <div className="ashare-meta-label">ลิงก์แนบ ({entrySafeLinks.length})</div>
                {entrySafeLinks.map((link) => (
                  <a
                    key={link.url}
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ashare-inline-link"
                  >
                    {link.title || link.url} ↗
                  </a>
                ))}
              </div>
            </div>
          )}

          {share.description && (
            <div className="ashare-meta-row">
              <span className="ashare-meta-icon" aria-hidden="true">📝</span>
              <div className="ashare-meta-body">
                <div className="ashare-meta-label">รายละเอียด</div>
                <p className="ashare-description">{share.description}</p>
              </div>
            </div>
          )}
        </div>

        {importError && (
          <div
            role="alert"
            style={{
              padding: "10px 12px",
              borderRadius: "10px",
              background: "#fdecea",
              border: "1px solid #f5c2c0",
              color: "#b42318",
              fontSize: "13px",
              lineHeight: 1.5
            }}
          >
            ⚠️ {importError}
          </div>
        )}

        <div className="ashare-choice-list">
          <button
            type="button"
            className="ashare-choice-btn ashare-choice-btn--preview"
            disabled={sharedImporting}
            onClick={onPreviewInApp}
          >
            <span className="ashare-choice-icon" aria-hidden="true">👀</span>
            <span className="ashare-choice-copy">
              <span className="ashare-choice-title">
                {isGuest ? "ดูพรีวิวบนแอพ แบบไม่ระบุตัวตน" : "ดูพรีวิวบนแอพ"}
              </span>
              <span className="ashare-choice-sub">
                {isGuest
                  ? "เปิดดูกิจกรรมบนไทม์ไลน์ในโหมดผู้เยี่ยมชมโดยไม่ต้องเข้าสู่ระบบ"
                  : "เปิดดูกิจกรรมบนไทม์ไลน์ 7 วันแนวตั้งเพื่อตรวจสอบก่อนบันทึก"}
              </span>
            </span>
            <span className="ashare-choice-arrow" aria-hidden="true">→</span>
          </button>

          {onSaveToDevice && (
            <button
              type="button"
              className="ashare-choice-btn ashare-choice-btn--local"
              disabled={sharedImporting}
              onClick={onSaveToDevice}
            >
              <span className="ashare-choice-icon" aria-hidden="true">💾</span>
              <span className="ashare-choice-copy">
                <span className="ashare-choice-title">
                  {sharedImporting
                    ? "กำลังบันทึก…"
                    : (isGuest ? "บันทึกลงอุปกรณ์นี้ทันที" : "บันทึกลงไทม์ไลน์ทันที")}
                </span>
                <span className="ashare-choice-sub">
                  {isGuest
                    ? "เพิ่มกิจกรรมนี้ลงตารางบนอุปกรณ์นี้ทันที และแก้ไขต่อได้เลย"
                    : "เพิ่มกิจกรรมนี้ลงไทม์ไลน์ของคุณทันที"}
                </span>
              </span>
              <span className="ashare-choice-arrow" aria-hidden="true">→</span>
            </button>
          )}

          <a
            href={gcalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ashare-choice-btn ashare-choice-btn--gcal"
            onClick={() => onSaveToGoogleCalendar?.()}
          >
            <span className="ashare-choice-icon" aria-hidden="true">📆</span>
            <span className="ashare-choice-copy">
              <span className="ashare-choice-title">บันทึกไปที่ Google Calendar ทันที</span>
              <span className="ashare-choice-sub">เปิดหน้าเพิ่มกิจกรรมเข้า Google Calendar ของคุณได้ทันที</span>
            </span>
            <span className="ashare-choice-arrow" aria-hidden="true">↗</span>
          </a>
        </div>
      </div>
    </div>
  );
}

export function GuestMigrationModal({
  activityCount = 0,
  migrating = false,
  progress = null,
  error = "",
  onConfirmMigrate,
  onClearGuestData,
  onSkip
}) {
  if (!activityCount) return null;

  return (
    <div
      className="ashare-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="นำเข้าข้อมูลจากโหมดผู้เยี่ยมชม"
      onClick={(event) => {
        if (!migrating && event.target === event.currentTarget) onSkip?.();
      }}
    >
      <div className="ashare-modal-card">
        <div className="ashare-modal-head">
          <div>
            <div className="ashare-kicker">พบข้อมูลในโหมดผู้เยี่ยมชม</div>
            <h2 className="ashare-title">นำเข้า {activityCount} กิจกรรมเข้าบัญชีของคุณไหม?</h2>
          </div>
          {!migrating && (
            <button
              type="button"
              className="ashare-modal-close"
              onClick={onSkip}
              aria-label="ปิดหน้าต่าง"
            >
              ✕
            </button>
          )}
        </div>

        <p className="ashare-description" style={{ margin: 0 }}>
          ระบบพบกิจกรรมที่สร้างไว้บนเบราว์เซอร์เครื่องนี้ในโหมดผู้เยี่ยมชม คุณสามารถโอนกิจกรรม หมวดหมู่ แท็ก และลิงก์แนบทั้งหมดเข้าสู่บัญชี Google Calendar ของคุณได้ทันที
        </p>

        {error && (
          <div
            role="alert"
            style={{
              padding: "9px 12px",
              borderRadius: "10px",
              background: "#fdecea",
              color: "#c0392b",
              fontSize: "13px"
            }}
          >
            {error}
          </div>
        )}

        <div className="ashare-actions">
          <button
            type="button"
            className="ashare-btn ashare-btn--primary"
            disabled={migrating}
            onClick={onConfirmMigrate}
          >
            <span aria-hidden="true">☁️</span>
            <span>
              {migrating
                ? `กำลังนำเข้า (${progress?.done || 0}/${progress?.total || activityCount})…`
                : "นำเข้าบัญชีและ Google Calendar"}
            </span>
          </button>

          <button
            type="button"
            className="ashare-btn ashare-btn--secondary"
            disabled={migrating}
            onClick={onSkip}
          >
            ข้ามไว้ก่อน
          </button>

          {onClearGuestData && (
            <button
              type="button"
              className="ashare-btn ashare-btn--secondary"
              style={{ color: "#c0392b" }}
              disabled={migrating}
              onClick={onClearGuestData}
            >
              ล้างข้อมูลโหมดผู้เยี่ยมชมบนเครื่องนี้
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function SharedAndGuestModals({
  showMigration,
  guestBackup,
  onClearGuestData,
  sharedEntryPromptOpen,
  sharedDetailOpen,
  isGuestShareMode,
  sharedActivity,
  sharedImportedLocally,
  sharedImporting = false,
  sharedImportError = "",
  onImportSharedToLocal,
  onPreviewEntryPrompt,
  onCloseEntryPrompt,
  onCloseDetail
}) {
  return (
    <>
      {showMigration && (
        <GuestMigrationModal
          activityCount={guestBackup.guestMigratableCount}
          migrating={guestBackup.guestMigrating}
          progress={guestBackup.guestMigrationProgress}
          error={guestBackup.guestMigrationError}
          onConfirmMigrate={guestBackup.handleMigrateGuestToAccount}
          onClearGuestData={onClearGuestData}
          onSkip={() => guestBackup.setGuestMigrationDismissed(true)}
        />
      )}
      {sharedEntryPromptOpen && sharedActivity && (
        <SharedActivityEntryModal
          share={sharedActivity}
          isGuest={isGuestShareMode}
          sharedImporting={sharedImporting}
          importError={sharedImportError}
          onPreviewInApp={onPreviewEntryPrompt}
          onSaveToDevice={onImportSharedToLocal}
          onDismiss={onCloseEntryPrompt}
          onSaveToGoogleCalendar={onCloseEntryPrompt}
        />
      )}
      {sharedDetailOpen && sharedActivity && (
        <SharedActivityDetailModal
          share={sharedActivity}
          isGuest={isGuestShareMode}
          sharedImportedLocally={sharedImportedLocally}
          sharedImporting={sharedImporting}
          importError={sharedImportError}
          onImportToLocal={onImportSharedToLocal}
          onClose={onCloseDetail}
        />
      )}
    </>
  );
}
