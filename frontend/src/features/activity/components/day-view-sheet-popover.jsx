import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  fetchSheetTitleFromDrive,
  requestDriveMetadataAccess,
  resolveGoogleSheetTitle
} from "../api/sheets.js";
import { MAX_ACTIVITY_SHEETS, normalizeGoogleSheetUrl } from "../lib/google-sheet-links.js";

export function GoogleSheetIcon({ size = 13 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon"
    >
      <path
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z"
        fill="#0F9D58"
      />
      <path d="M14 2v6h6" fill="#87CEAC" />
      <path
        d="M8 12h8M8 15.5h8M11.5 12v7"
        stroke="#fff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function extractClipboardSheetTitle(clipboardData) {
  const html = clipboardData?.getData?.("text/html") || "";
  if (!html) return "";
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const link = doc.querySelector('a[href*="docs.google.com/spreadsheets/"]');
    const rawText = (link?.textContent || "").replace(/\s+/g, " ").trim();
    if (!rawText || /^https?:\/\//i.test(rawText) || /^docs\.google\.com\//i.test(rawText)) {
      return "";
    }
    const cleaned = rawText
      .replace(/\s*[-–—|]\s*(Google Sheets|Google ชีต)\s*$/i, "")
      .trim()
      .slice(0, 120);
    if (!cleaned || /^(google sheets|google ชีต)$/i.test(cleaned)) return "";
    return cleaned;
  } catch {
    return "";
  }
}

export default function DayViewSheetPopover({
  entry,
  anchorRect,
  sheets = [],
  onSaveSheets,
  onClose
}) {
  const popoverRef = useRef(null);
  const urlInputRef = useRef(null);
  const renameInputRef = useRef(null);
  const titleEditedByUserRef = useRef(false);
  const resolvedCacheRef = useRef(new Map());
  const resolveSeqRef = useRef(0);

  const [urlInput, setUrlInput] = useState("");
  const [titleInput, setTitleInput] = useState("");
  const [resolveState, setResolveState] = useState("idle"); // "idle" | "loading" | "resolved" | "needs-drive" | "unavailable"
  const [authorizingDrive, setAuthorizingDrive] = useState(false);
  const [editingUrl, setEditingUrl] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [errorText, setErrorText] = useState("");
  const [saving, setSaving] = useState(false);
  const [coords, setCoords] = useState(() => ({
    left: Math.max(12, (anchorRect?.left ?? 120) - 240),
    top: Math.max(12, (anchorRect?.bottom ?? 120) + 6)
  }));

  const editableSheets = sheets.filter((item) => !item.readOnly);
  const canEdit = Boolean(onSaveSheets) && !entry?.isLocked;

  useLayoutEffect(() => {
    const el = popoverRef.current;
    if (!el || !anchorRect) return;
    const width = el.offsetWidth || 320;
    const height = el.offsetHeight || 240;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = anchorRect.right - width;
    if (left < 12) left = Math.min(vw - width - 12, Math.max(12, anchorRect.left));
    left = Math.max(12, Math.min(vw - width - 12, left));
    let top = anchorRect.bottom + 6;
    if (top + height > vh - 12) {
      top = Math.max(12, anchorRect.top - height - 6);
    }
    setCoords({ left, top });
  }, [anchorRect, sheets.length, errorText, editingUrl]);

  useEffect(() => {
    urlInputRef.current?.focus?.();
  }, []);

  useEffect(() => {
    if (editingUrl) {
      renameInputRef.current?.focus?.();
      renameInputRef.current?.select?.();
    }
  }, [editingUrl]);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        onClose?.();
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        if (editingUrl) {
          setEditingUrl(null);
          setEditingTitle("");
        } else {
          onClose?.();
        }
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [onClose, editingUrl]);

  const triggerResolveTitle = async (normalizedUrl) => {
    if (!normalizedUrl) {
      setResolveState("idle");
      return;
    }

    const cached = resolvedCacheRef.current.get(normalizedUrl);
    if (cached !== undefined) {
      if (cached) {
        if (!titleEditedByUserRef.current) setTitleInput(cached);
        setResolveState("resolved");
      } else {
        setResolveState("unavailable");
      }
      return;
    }

    const seq = ++resolveSeqRef.current;
    setResolveState("loading");
    try {
      const result = await resolveGoogleSheetTitle(normalizedUrl);
      if (seq !== resolveSeqRef.current) return;
      const autoTitle = result?.title || "";
      if (autoTitle) {
        resolvedCacheRef.current.set(normalizedUrl, autoTitle);
        if (!titleEditedByUserRef.current) setTitleInput(autoTitle);
        setResolveState("resolved");
      } else if (result?.needsDrivePermission) {
        setResolveState("needs-drive");
      } else {
        resolvedCacheRef.current.set(normalizedUrl, "");
        setResolveState("unavailable");
      }
    } catch {
      if (seq !== resolveSeqRef.current) return;
      setResolveState("needs-drive");
    }
  };

  const handleGrantDrivePermission = async () => {
    const normalizedUrl = normalizeGoogleSheetUrl(urlInput);
    if (!normalizedUrl || authorizingDrive) return;
    setAuthorizingDrive(true);
    setErrorText("");
    try {
      const token = await requestDriveMetadataAccess();
      const driveTitle = await fetchSheetTitleFromDrive(normalizedUrl, token);
      if (driveTitle) {
        resolvedCacheRef.current.set(normalizedUrl, driveTitle);
        if (!titleEditedByUserRef.current) setTitleInput(driveTitle);
        setResolveState("resolved");
      } else {
        setResolveState("unavailable");
      }
    } catch (err) {
      setErrorText(err?.message || "ไม่สามารถขอสิทธิ์อ่านชื่อไฟล์ Google Drive ได้");
    } finally {
      setAuthorizingDrive(false);
    }
  };

  useEffect(() => {
    const normalizedUrl = normalizeGoogleSheetUrl(urlInput);
    if (!normalizedUrl) {
      resolveSeqRef.current += 1;
      setResolveState("idle");
      return undefined;
    }

    const timer = window.setTimeout(() => {
      triggerResolveTitle(normalizedUrl);
    }, 80);

    return () => {
      window.clearTimeout(timer);
    };
  }, [urlInput]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddSheet = async (event) => {
    event.preventDefault();
    if (!canEdit || saving) return;
    const normalizedUrl = normalizeGoogleSheetUrl(urlInput);
    if (!normalizedUrl) {
      setErrorText("กรุณาวางลิงก์ Google Sheet (https://docs.google.com/spreadsheets/...)");
      return;
    }
    if (editableSheets.some((item) => item.url === normalizedUrl)) {
      setErrorText("แนบไฟล์ Google Sheet นี้ไว้แล้ว");
      return;
    }
    if (editableSheets.length >= MAX_ACTIVITY_SHEETS) {
      setErrorText(`แนบได้สูงสุด ${MAX_ACTIVITY_SHEETS} ไฟล์ต่อกิจกรรม`);
      return;
    }

    setSaving(true);
    setErrorText("");
    try {
      let resolvedTitle = titleInput.trim();
      if (!resolvedTitle) {
        const cached = resolvedCacheRef.current.get(normalizedUrl);
        if (cached !== undefined) {
          resolvedTitle = cached;
        } else {
          try {
            const result = await resolveGoogleSheetTitle(normalizedUrl);
            resolvedTitle = result?.title || "";
            resolvedCacheRef.current.set(normalizedUrl, resolvedTitle);
          } catch {
            resolvedTitle = "";
          }
        }
      }

      const nextSheets = [
        ...editableSheets.map(({ url, title }) => ({ url, title })),
        { url: normalizedUrl, title: resolvedTitle || "Google Sheet" }
      ];
      const ok = await onSaveSheets(entry.calendarId, nextSheets);
      if (ok !== false) {
        setUrlInput("");
        setTitleInput("");
        titleEditedByUserRef.current = false;
      }
    } finally {
      setSaving(false);
    }
  };

  const handleStartRename = (sheet) => {
    if (!canEdit || saving || sheet.readOnly) return;
    setEditingUrl(sheet.url);
    setEditingTitle(sheet.title || "");
    setErrorText("");
  };

  const handleSaveRename = async (event) => {
    event.preventDefault();
    if (!canEdit || saving || !editingUrl) return;
    const nextTitle = editingTitle.trim() || "Google Sheet";
    const nextSheets = editableSheets.map((item) => (
      item.url === editingUrl
        ? { url: item.url, title: nextTitle }
        : { url: item.url, title: item.title }
    ));
    setSaving(true);
    setErrorText("");
    try {
      const ok = await onSaveSheets(entry.calendarId, nextSheets);
      if (ok !== false) {
        setEditingUrl(null);
        setEditingTitle("");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSheet = async (urlToRemove) => {
    if (!canEdit || saving) return;
    const nextSheets = editableSheets
      .filter((item) => item.url !== urlToRemove)
      .map(({ url, title }) => ({ url, title }));
    setSaving(true);
    setErrorText("");
    try {
      await onSaveSheets(entry.calendarId, nextSheets);
      if (editingUrl === urlToRemove) {
        setEditingUrl(null);
        setEditingTitle("");
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={popoverRef}
      className="activity-day-view-sheet-popover"
      role="dialog"
      aria-label="แนบไฟล์ Google Sheet"
      style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="activity-day-view-sheet-popover-head">
        <div className="activity-day-view-sheet-popover-heading">
          <GoogleSheetIcon size={16} />
          <div>
            <strong>แนบ Google Sheet</strong>
            <p title={entry?.title}>{entry?.title}</p>
          </div>
        </div>
        <button
          type="button"
          className="activity-day-view-sheet-popover-close"
          onClick={onClose}
          aria-label="ปิดหน้าต่างแนบ Google Sheet"
        >
          ✕
        </button>
      </div>

      {sheets.length > 0 && (
        <ul className="activity-day-view-sheet-popover-list">
          {sheets.map((sheet) => {
            const isRenaming = editingUrl === sheet.url;
            return (
              <li key={sheet.url} className="activity-day-view-sheet-popover-item">
                {isRenaming ? (
                  <form className="activity-day-view-sheet-popover-rename" onSubmit={handleSaveRename}>
                    <input
                      ref={renameInputRef}
                      type="text"
                      className="activity-day-view-sheet-popover-rename-input"
                      maxLength={120}
                      value={editingTitle}
                      placeholder="ชื่อไฟล์ Google Sheet"
                      onChange={(event) => setEditingTitle(event.target.value)}
                      disabled={saving}
                    />
                    <button
                      type="submit"
                      className="activity-day-view-sheet-popover-rename-save"
                      disabled={saving}
                      aria-label="บันทึกชื่อใหม่"
                      title="บันทึกชื่อใหม่"
                    >
                      ✓
                    </button>
                    <button
                      type="button"
                      className="activity-day-view-sheet-popover-remove"
                      disabled={saving}
                      onClick={() => {
                        setEditingUrl(null);
                        setEditingTitle("");
                      }}
                      aria-label="ยกเลิกการเปลี่ยนชื่อ"
                      title="ยกเลิก"
                    >
                      ✕
                    </button>
                  </form>
                ) : (
                  <>
                    <a
                      href={sheet.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="activity-day-view-sheet-popover-link"
                      title={sheet.url}
                    >
                      <GoogleSheetIcon size={14} />
                      <span>{sheet.title}</span>
                    </a>
                    {canEdit && !sheet.readOnly && (
                      <div className="activity-day-view-sheet-popover-item-actions">
                        <button
                          type="button"
                          className="activity-day-view-sheet-popover-edit"
                          disabled={saving}
                          onClick={() => handleStartRename(sheet)}
                          aria-label={`เปลี่ยนชื่อ ${sheet.title}`}
                          title="เปลี่ยนชื่อไฟล์"
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className="activity-day-view-sheet-popover-remove"
                          disabled={saving}
                          onClick={() => handleRemoveSheet(sheet.url)}
                          aria-label={`ลบ ${sheet.title}`}
                          title="ลบไฟล์แนบ"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit ? (
        <form className="activity-day-view-sheet-popover-form" onSubmit={handleAddSheet}>
          <input
            ref={urlInputRef}
            type="url"
            className="activity-day-view-sheet-popover-input"
            placeholder="วางลิงก์ https://docs.google.com/spreadsheets/d/..."
            value={urlInput}
            onPaste={(event) => {
              const pastedText = event.clipboardData?.getData?.("text/plain") || "";
              const normalized = normalizeGoogleSheetUrl(pastedText);
              if (!normalized) return;
              const clipTitle = extractClipboardSheetTitle(event.clipboardData);
              if (clipTitle && !titleEditedByUserRef.current) {
                resolvedCacheRef.current.set(normalized, clipTitle);
                setTitleInput(clipTitle);
                setResolveState("resolved");
              } else {
                triggerResolveTitle(normalized);
              }
            }}
            onChange={(event) => {
              const nextVal = event.target.value;
              setUrlInput(nextVal);
              const nextNormalized = normalizeGoogleSheetUrl(nextVal);
              if (!nextVal.trim()) {
                titleEditedByUserRef.current = false;
                setTitleInput("");
                setResolveState("idle");
              } else if (!titleEditedByUserRef.current) {
                const cached = nextNormalized ? resolvedCacheRef.current.get(nextNormalized) : undefined;
                if (cached) {
                  setTitleInput(cached);
                  setResolveState("resolved");
                } else {
                  setTitleInput("");
                }
              }
              if (errorText) setErrorText("");
            }}
            disabled={saving}
          />
          <input
            type="text"
            className="activity-day-view-sheet-popover-input"
            placeholder={resolveState === "loading" ? "กำลังดึงชื่อไฟล์อัตโนมัติ…" : "ชื่อไฟล์ (ดึงอัตโนมัติหรือพิมพ์เปลี่ยนได้)"}
            maxLength={120}
            value={titleInput}
            onChange={(event) => {
              titleEditedByUserRef.current = Boolean(event.target.value.trim());
              setTitleInput(event.target.value);
            }}
            disabled={saving}
          />
          {resolveState === "loading" && (
            <p className="activity-day-view-sheet-popover-status">กำลังดึงชื่อไฟล์จาก Google Sheet…</p>
          )}
          {resolveState === "needs-drive" && !titleInput.trim() && (
            <div className="activity-day-view-sheet-popover-drive-prompt">
              <p className="activity-day-view-sheet-popover-status">
                ไฟล์นี้เป็นส่วนตัว — กดอนุญาตครั้งเดียวเพื่อดึงชื่อไฟล์อัตโนมัติ
              </p>
              <button
                type="button"
                className="activity-day-view-sheet-popover-drive-btn"
                disabled={authorizingDrive || saving}
                onClick={handleGrantDrivePermission}
              >
                {authorizingDrive ? "กำลังเชื่อมต่อ Google Drive…" : "อนุญาตอ่านชื่อไฟล์ Google Drive"}
              </button>
            </div>
          )}
          {resolveState === "unavailable" && !titleInput.trim() && (
            <p className="activity-day-view-sheet-popover-status">
              ไม่พบชื่อไฟล์อัตโนมัติ — พิมพ์ชื่อเองได้
            </p>
          )}
          {errorText && <p className="activity-day-view-sheet-popover-error">{errorText}</p>}
          <button
            type="submit"
            className="activity-day-view-sheet-popover-submit"
            disabled={saving || !urlInput.trim()}
          >
            {saving ? "กำลังบันทึก…" : "+ แนบ Google Sheet"}
          </button>
        </form>
      ) : (
        <p className="activity-day-view-sheet-popover-note">
          {entry?.isLocked ? "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขไฟล์แนบ" : "ไม่สามารถแก้ไขไฟล์แนบได้"}
        </p>
      )}
    </div>
  );
}
