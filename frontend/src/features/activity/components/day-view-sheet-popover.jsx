import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  fetchSheetTitleFromDrive,
  requestDriveMetadataAccess,
  resolveGoogleSheetTitle
} from "../api/sheets.js";
import {
  MAX_ACTIVITY_SHEETS,
  defaultAttachmentLinkTitle,
  detectAttachmentLinkType,
  normalizeGoogleSheetUrl,
  supportsAutoTitleResolve
} from "../lib/google-sheet-links.js";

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

export function YouTubeIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-youtube"
    >
      <rect x="1.5" y="4.5" width="21" height="15" rx="4.2" fill="#FF0000" />
      <path d="M9.8 8.7L15.9 12L9.8 15.3V8.7Z" fill="#FFFFFF" />
    </svg>
  );
}

export function FacebookIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-facebook"
    >
      <circle cx="12" cy="12" r="10.5" fill="#1877F2" />
      <path
        d="M15.4 15.2l.48-3.1h-2.98v-2c0-.85.42-1.68 1.75-1.68h1.35V5.78S14.77 5.57 13.6 5.57c-2.45 0-4.05 1.48-4.05 4.17v2.36H6.8v3.1h2.75v7.48a10.6 10.6 0 0 0 3.35 0V15.2h2.5Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function TikTokIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-tiktok"
    >
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#111111" />
      <path
        d="M14.7 6.2c.62 1.35 1.8 2.28 3.25 2.48v2.2a5.5 5.5 0 0 1-3.15-1.05v4.62a4.05 4.05 0 1 1-3.5-4.01v2.26a1.82 1.82 0 1 0 1.28 1.74V6.2h2.12Z"
        fill="#25F4EE"
        transform="translate(-0.65 -0.45)"
      />
      <path
        d="M14.7 6.2c.62 1.35 1.8 2.28 3.25 2.48v2.2a5.5 5.5 0 0 1-3.15-1.05v4.62a4.05 4.05 0 1 1-3.5-4.01v2.26a1.82 1.82 0 1 0 1.28 1.74V6.2h2.12Z"
        fill="#FE2C55"
        transform="translate(0.65 0.45)"
      />
      <path
        d="M14.7 6.2c.62 1.35 1.8 2.28 3.25 2.48v2.2a5.5 5.5 0 0 1-3.15-1.05v4.62a4.05 4.05 0 1 1-3.5-4.01v2.26a1.82 1.82 0 1 0 1.28 1.74V6.2h2.12Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function InstagramIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-instagram"
    >
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#E1306C" />
      <rect x="6.2" y="6.2" width="11.6" height="11.6" rx="3.4" stroke="#FFFFFF" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="2.7" stroke="#FFFFFF" strokeWidth="1.8" />
      <circle cx="15.8" cy="8.2" r="0.95" fill="#FFFFFF" />
    </svg>
  );
}

export function XIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-x"
    >
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#111827" />
      <path
        d="M16.9 6.5h2.1l-4.6 5.25L19.8 18h-4.24l-3.32-4.34L8.45 18H6.34l4.92-5.62L6.08 6.5h4.34l3 3.96L16.9 6.5Zm-.74 10.35h1.16L9.75 7.6H8.5l7.66 9.25Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function LineIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-line"
    >
      <rect x="2" y="2" width="20" height="20" rx="5.5" fill="#06C755" />
      <path
        d="M18.5 11.2c0-3.1-3.05-5.6-6.8-5.6S4.9 8.1 4.9 11.2c0 2.77 2.42 5.09 5.68 5.52.22.05.52.15.6.34.07.17.04.44.02.62l-.1.58c-.03.17-.14.68.6.37.73-.31 3.95-2.33 5.39-3.99.99-1.08 1.41-2.19 1.41-3.44Z"
        fill="#FFFFFF"
      />
    </svg>
  );
}

export function GoogleDocIcon({ size = 13 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-google-doc"
    >
      <path
        d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Z"
        fill="#1A73E8"
      />
      <path d="M14 2v6h6" fill="#A8C7FA" />
      <path
        d="M8 12h8M8 15.5h8M8 19h5"
        stroke="#fff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function WebLinkIcon({ size = 14 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="activity-day-view-sheet-icon is-web"
    >
      <circle cx="12" cy="12" r="9.5" stroke="#475569" strokeWidth="1.8" fill="#F8FAFC" />
      <ellipse cx="12" cy="12" rx="4.2" ry="9.3" stroke="#475569" strokeWidth="1.5" />
      <path d="M3 12h18M4.5 8.2h15M4.5 15.8h15" stroke="#475569" strokeWidth="1.4" />
    </svg>
  );
}

export function LinkAttachIcon({ size = 13 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="activity-day-view-sheet-icon"
    >
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

export function AttachmentLinkIcon({ url, size = 13 }) {
  const type = detectAttachmentLinkType(url);
  const badgeSize = Math.max(size, 13);
  switch (type) {
    case "sheet":
      return <GoogleSheetIcon size={size} />;
    case "youtube":
      return <YouTubeIcon size={badgeSize} />;
    case "facebook":
      return <FacebookIcon size={badgeSize} />;
    case "tiktok":
      return <TikTokIcon size={badgeSize} />;
    case "instagram":
      return <InstagramIcon size={badgeSize} />;
    case "x":
      return <XIcon size={badgeSize} />;
    case "line":
      return <LineIcon size={badgeSize} />;
    case "google-doc":
      return <GoogleDocIcon size={size} />;
    default:
      return <WebLinkIcon size={badgeSize} />;
  }
}

export function extractClipboardAttachmentTitle(clipboardData) {
  const html = clipboardData?.getData?.("text/html") || "";
  if (!html) return "";
  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const link = doc.querySelector('a[href^="https://"], a[href^="http://"]');
    const rawText = (link?.textContent || "").replace(/\s+/g, " ").trim();
    if (!rawText || /^https?:\/\//i.test(rawText) || /^www\./i.test(rawText)) {
      return "";
    }
    const cleaned = rawText
      .replace(/\s*[-–—|]\s*(Google Sheets|Google ชีต|YouTube|YouTube Music|Facebook|TikTok|Instagram|X)\s*$/i, "")
      .trim()
      .slice(0, 120);
    if (!cleaned || /^(google sheets|google ชีต|youtube|youtube music|facebook|tiktok|instagram|x)$/i.test(cleaned)) {
      return "";
    }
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
  const draftLinkType = detectAttachmentLinkType(urlInput);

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
    if (!normalizedUrl || !supportsAutoTitleResolve(normalizedUrl)) {
      setResolveState("idle");
      return;
    }

    const linkType = detectAttachmentLinkType(normalizedUrl);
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
      } else if (linkType === "sheet" && result?.needsDrivePermission) {
        setResolveState("needs-drive");
      } else {
        resolvedCacheRef.current.set(normalizedUrl, "");
        setResolveState("unavailable");
      }
    } catch {
      if (seq !== resolveSeqRef.current) return;
      setResolveState(linkType === "sheet" ? "needs-drive" : "unavailable");
    }
  };

  const handleGrantDrivePermission = async () => {
    const normalizedUrl = normalizeGoogleSheetUrl(urlInput);
    if (!normalizedUrl || detectAttachmentLinkType(normalizedUrl) !== "sheet" || authorizingDrive) return;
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
    if (!normalizedUrl || !supportsAutoTitleResolve(normalizedUrl)) {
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
      setErrorText("กรุณาวางลิงก์เว็บไซต์ให้ถูกต้อง (เช่น https://...)");
      return;
    }
    if (editableSheets.some((item) => item.url === normalizedUrl)) {
      setErrorText("แนบลิ้งค์นี้ไว้แล้ว");
      return;
    }
    if (editableSheets.length >= MAX_ACTIVITY_SHEETS) {
      setErrorText(`แนบได้สูงสุด ${MAX_ACTIVITY_SHEETS} ลิ้งค์ต่อกิจกรรม`);
      return;
    }

    setSaving(true);
    setErrorText("");
    try {
      let resolvedTitle = titleInput.trim();
      if (!resolvedTitle && supportsAutoTitleResolve(normalizedUrl)) {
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
        { url: normalizedUrl, title: resolvedTitle || defaultAttachmentLinkTitle(normalizedUrl) }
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
    const nextTitle = editingTitle.trim() || defaultAttachmentLinkTitle(editingUrl);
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
      aria-label="แนบลิ้งค์"
      style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <div className="activity-day-view-sheet-popover-head">
        <div className="activity-day-view-sheet-popover-heading">
          <LinkAttachIcon size={16} />
          <div>
            <strong>แนบลิ้งค์</strong>
            <p title={entry?.title}>{entry?.title}</p>
          </div>
        </div>
        <button
          type="button"
          className="activity-day-view-sheet-popover-close"
          onClick={onClose}
          aria-label="ปิดหน้าต่างแนบลิ้งค์"
        >
          ✕
        </button>
      </div>

      {sheets.length > 0 && (
        <ul className="activity-day-view-sheet-popover-list">
          {sheets.map((sheet) => {
            const isRenaming = editingUrl === sheet.url;
            const linkType = detectAttachmentLinkType(sheet.url) || "sheet";
            return (
              <li
                key={sheet.url}
                className={`activity-day-view-sheet-popover-item is-${linkType}`}
              >
                {isRenaming ? (
                  <form className="activity-day-view-sheet-popover-rename" onSubmit={handleSaveRename}>
                    <input
                      ref={renameInputRef}
                      type="text"
                      className="activity-day-view-sheet-popover-rename-input"
                      maxLength={120}
                      value={editingTitle}
                      placeholder="ชื่อลิ้งค์"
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
                      <AttachmentLinkIcon url={sheet.url} size={14} />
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
                          title="เปลี่ยนชื่อลิ้งค์"
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className="activity-day-view-sheet-popover-remove"
                          disabled={saving}
                          onClick={() => handleRemoveSheet(sheet.url)}
                          aria-label={`ลบ ${sheet.title}`}
                          title="ลบลิ้งค์แนบ"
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
            placeholder="วางลิงก์ใดก็ได้ เช่น YouTube, Facebook, TikTok, Sheet..."
            value={urlInput}
            onPaste={(event) => {
              const pastedText = event.clipboardData?.getData?.("text/plain") || "";
              const normalized = normalizeGoogleSheetUrl(pastedText);
              if (!normalized) return;
              const clipTitle = extractClipboardAttachmentTitle(event.clipboardData);
              if (clipTitle && !titleEditedByUserRef.current) {
                resolvedCacheRef.current.set(normalized, clipTitle);
                setTitleInput(clipTitle);
                setResolveState("resolved");
              } else if (supportsAutoTitleResolve(normalized)) {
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
            placeholder={
              resolveState === "loading"
                ? "กำลังดึงชื่อลิ้งค์อัตโนมัติ…"
                : draftLinkType
                  ? `ชื่อลิ้งค์ (เว้นว่างจะใช้ "${defaultAttachmentLinkTitle(urlInput)}")`
                  : "ชื่อลิ้งค์ (เช่น คลิปสอน, โพสต์อ้างอิง...)"
            }
            maxLength={120}
            value={titleInput}
            onChange={(event) => {
              titleEditedByUserRef.current = Boolean(event.target.value.trim());
              setTitleInput(event.target.value);
            }}
            disabled={saving}
          />
          {resolveState === "loading" && (
            <p className="activity-day-view-sheet-popover-status">
              {draftLinkType === "youtube"
                ? "กำลังดึงชื่อวิดีโอจาก YouTube…"
                : draftLinkType === "tiktok"
                  ? "กำลังดึงชื่อคลิปจาก TikTok…"
                  : "กำลังดึงชื่อลิ้งค์อัตโนมัติ…"}
            </p>
          )}
          {resolveState === "needs-drive" && draftLinkType === "sheet" && !titleInput.trim() && (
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
              ไม่พบชื่อลิ้งค์อัตโนมัติ — พิมพ์ชื่อเองได้
            </p>
          )}
          {errorText && <p className="activity-day-view-sheet-popover-error">{errorText}</p>}
          <button
            type="submit"
            className="activity-day-view-sheet-popover-submit"
            disabled={saving || !urlInput.trim()}
          >
            {saving ? "กำลังบันทึก…" : "+ แนบลิ้งค์"}
          </button>
        </form>
      ) : (
        <p className="activity-day-view-sheet-popover-note">
          {entry?.isLocked ? "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขลิ้งค์แนบ" : "ไม่สามารถแก้ไขลิ้งค์แนบได้"}
        </p>
      )}
    </div>
  );
}
