import React, { useEffect, useRef, useState } from "react";
import {
  fetchSheetTitleFromDrive,
  requestDriveMetadataAccess,
  resolveGoogleSheetTitle
} from "../api/sheets.js";
import { MAX_ACTIVITY_SHEETS, normalizeGoogleSheetUrl } from "../lib/google-sheet-links.js";
import { GoogleSheetIcon } from "./day-view-sheet-popover.jsx";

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

export default function ActivitySheetField({
  sheets,
  setSheets,
  sheetUrlDraft,
  setSheetUrlDraft,
  sheetTitleDraft,
  setSheetTitleDraft
}) {
  const titleEditedByUserRef = useRef(false);
  const resolvedCacheRef = useRef(new Map());
  const resolveSeqRef = useRef(0);
  const renameInputRef = useRef(null);

  const [resolveState, setResolveState] = useState("idle"); // "idle" | "loading" | "resolved" | "needs-drive" | "unavailable"
  const [authorizingDrive, setAuthorizingDrive] = useState(false);
  const [addingSheet, setAddingSheet] = useState(false);
  const [sheetError, setSheetError] = useState("");
  const [editingUrl, setEditingUrl] = useState(null);
  const [editingTitle, setEditingTitle] = useState("");

  useEffect(() => {
    if (editingUrl) {
      renameInputRef.current?.focus?.();
      renameInputRef.current?.select?.();
    }
  }, [editingUrl]);

  const triggerResolveTitle = async (normalizedUrl) => {
    if (!normalizedUrl) {
      setResolveState("idle");
      return;
    }
    const cached = resolvedCacheRef.current.get(normalizedUrl);
    if (cached !== undefined) {
      if (cached) {
        if (!titleEditedByUserRef.current) setSheetTitleDraft(cached);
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
        if (!titleEditedByUserRef.current) setSheetTitleDraft(autoTitle);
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

  useEffect(() => {
    const normalizedUrl = normalizeGoogleSheetUrl(sheetUrlDraft);
    if (!normalizedUrl) {
      resolveSeqRef.current += 1;
      setResolveState("idle");
      return undefined;
    }
    const timer = window.setTimeout(() => {
      triggerResolveTitle(normalizedUrl);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [sheetUrlDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleGrantDrivePermission = async () => {
    const normalizedUrl = normalizeGoogleSheetUrl(sheetUrlDraft);
    if (!normalizedUrl || authorizingDrive) return;
    setAuthorizingDrive(true);
    setSheetError("");
    try {
      const token = await requestDriveMetadataAccess();
      const driveTitle = await fetchSheetTitleFromDrive(normalizedUrl, token);
      if (driveTitle) {
        resolvedCacheRef.current.set(normalizedUrl, driveTitle);
        if (!titleEditedByUserRef.current) setSheetTitleDraft(driveTitle);
        setResolveState("resolved");
      } else {
        setResolveState("unavailable");
      }
    } catch (err) {
      setSheetError(err?.message || "ไม่สามารถขอสิทธิ์อ่านชื่อไฟล์ Google Drive ได้");
    } finally {
      setAuthorizingDrive(false);
    }
  };

  const handleAddSheet = async () => {
    if (addingSheet) return;
    const normalizedUrl = normalizeGoogleSheetUrl(sheetUrlDraft);
    if (!normalizedUrl) {
      setSheetError("กรุณาวางลิงก์ Google Sheet (https://docs.google.com/spreadsheets/...)");
      return;
    }
    if (sheets.some((item) => item.url === normalizedUrl)) {
      setSheetError("แนบไฟล์ Google Sheet นี้ไว้แล้ว");
      return;
    }
    if (sheets.length >= MAX_ACTIVITY_SHEETS) {
      setSheetError(`แนบได้สูงสุด ${MAX_ACTIVITY_SHEETS} ไฟล์ต่อกิจกรรม`);
      return;
    }

    setAddingSheet(true);
    setSheetError("");
    try {
      let resolvedTitle = sheetTitleDraft.trim();
      if (!resolvedTitle) {
        const cached = resolvedCacheRef.current.get(normalizedUrl);
        if (cached !== undefined) {
          resolvedTitle = cached;
        } else {
          try {
            const result = await resolveGoogleSheetTitle(normalizedUrl);
            resolvedTitle = result?.title || "";
            if (resolvedTitle) resolvedCacheRef.current.set(normalizedUrl, resolvedTitle);
          } catch {
            resolvedTitle = "";
          }
        }
      }
      setSheets((prev) => [
        ...prev,
        { url: normalizedUrl, title: resolvedTitle || "Google Sheet" }
      ]);
      setSheetUrlDraft("");
      setSheetTitleDraft("");
      titleEditedByUserRef.current = false;
      setResolveState("idle");
    } finally {
      setAddingSheet(false);
    }
  };

  const handleInputKeyDown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleAddSheet();
    }
  };

  const handleSaveRename = () => {
    if (!editingUrl) return;
    const nextTitle = editingTitle.trim() || "Google Sheet";
    setSheets((prev) => prev.map((item) => (
      item.url === editingUrl ? { ...item, title: nextTitle } : item
    )));
    setEditingUrl(null);
    setEditingTitle("");
  };

  const handleRemoveSheet = (urlToRemove) => {
    setSheets((prev) => prev.filter((item) => item.url !== urlToRemove));
    if (editingUrl === urlToRemove) {
      setEditingUrl(null);
      setEditingTitle("");
    }
  };

  return (
    <div className="modal-field modal-sheet-field">
      <span className="field-label modal-sheet-label">
        <GoogleSheetIcon size={14} />
        <span>แนบไฟล์ Google Sheet</span>
        {sheets.length > 0 && <em className="modal-sheet-count">{sheets.length}</em>}
      </span>

      {sheets.length > 0 && (
        <ul className="modal-sheet-list">
          {sheets.map((sheet) => {
            const isRenaming = editingUrl === sheet.url;
            return (
              <li key={sheet.url} className="modal-sheet-item">
                {isRenaming ? (
                  <div className="modal-sheet-rename-row">
                    <input
                      ref={renameInputRef}
                      type="text"
                      className="modal-sheet-rename-input"
                      maxLength={120}
                      value={editingTitle}
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleSaveRename();
                        } else if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          setEditingUrl(null);
                          setEditingTitle("");
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="modal-sheet-action-save"
                      onClick={handleSaveRename}
                      aria-label="บันทึกชื่อใหม่"
                      title="บันทึกชื่อใหม่"
                    >
                      ✓
                    </button>
                    <button
                      type="button"
                      className="modal-sheet-action-btn"
                      onClick={() => {
                        setEditingUrl(null);
                        setEditingTitle("");
                      }}
                      aria-label="ยกเลิกการเปลี่ยนชื่อ"
                      title="ยกเลิก"
                    >
                      ✕
                    </button>
                  </div>
                ) : (
                  <>
                    <a
                      href={sheet.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="modal-sheet-link"
                      title={sheet.url}
                    >
                      <GoogleSheetIcon size={13} />
                      <span>{sheet.title}</span>
                    </a>
                    <div className="modal-sheet-item-actions">
                      <button
                        type="button"
                        className="modal-sheet-action-btn"
                        onClick={() => {
                          setEditingUrl(sheet.url);
                          setEditingTitle(sheet.title || "");
                        }}
                        aria-label={`เปลี่ยนชื่อ ${sheet.title}`}
                        title="เปลี่ยนชื่อไฟล์"
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="modal-sheet-action-btn is-danger"
                        onClick={() => handleRemoveSheet(sheet.url)}
                        aria-label={`ลบ ${sheet.title}`}
                        title="ลบไฟล์แนบ"
                      >
                        ✕
                      </button>
                    </div>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {sheets.length < MAX_ACTIVITY_SHEETS && (
        <div className="modal-sheet-composer">
          <input
            type="url"
            className="modal-sheet-input"
            placeholder="วางลิงก์ https://docs.google.com/spreadsheets/d/..."
            value={sheetUrlDraft}
            onPaste={(event) => {
              const pastedText = event.clipboardData?.getData?.("text/plain") || "";
              const normalized = normalizeGoogleSheetUrl(pastedText);
              if (!normalized) return;
              const clipTitle = extractClipboardSheetTitle(event.clipboardData);
              if (clipTitle && !titleEditedByUserRef.current) {
                resolvedCacheRef.current.set(normalized, clipTitle);
                setSheetTitleDraft(clipTitle);
                setResolveState("resolved");
              } else {
                triggerResolveTitle(normalized);
              }
            }}
            onChange={(event) => {
              const nextVal = event.target.value;
              setSheetUrlDraft(nextVal);
              const nextNormalized = normalizeGoogleSheetUrl(nextVal);
              if (!nextVal.trim()) {
                titleEditedByUserRef.current = false;
                setSheetTitleDraft("");
                setResolveState("idle");
              } else if (!titleEditedByUserRef.current) {
                const cached = nextNormalized ? resolvedCacheRef.current.get(nextNormalized) : undefined;
                if (cached) {
                  setSheetTitleDraft(cached);
                  setResolveState("resolved");
                } else {
                  setSheetTitleDraft("");
                }
              }
              if (sheetError) setSheetError("");
            }}
            onKeyDown={handleInputKeyDown}
          />
          <div className="modal-sheet-title-row">
            <input
              type="text"
              className="modal-sheet-input"
              placeholder={resolveState === "loading" ? "กำลังดึงชื่อไฟล์อัตโนมัติ…" : "ชื่อไฟล์ (ดึงอัตโนมัติหรือพิมพ์เปลี่ยนได้)"}
              maxLength={120}
              value={sheetTitleDraft}
              onChange={(event) => {
                titleEditedByUserRef.current = Boolean(event.target.value.trim());
                setSheetTitleDraft(event.target.value);
              }}
              onKeyDown={handleInputKeyDown}
            />
            <button
              type="button"
              className="modal-sheet-add-btn"
              disabled={addingSheet || !sheetUrlDraft.trim()}
              onClick={handleAddSheet}
            >
              {addingSheet ? "กำลังเพิ่ม…" : "+ แนบ"}
            </button>
          </div>
          {resolveState === "loading" && (
            <p className="modal-sheet-status">กำลังดึงชื่อไฟล์จาก Google Sheet…</p>
          )}
          {resolveState === "needs-drive" && !sheetTitleDraft.trim() && (
            <div className="modal-sheet-drive-prompt">
              <span className="modal-sheet-status">ไฟล์นี้เป็นส่วนตัว — กดอนุญาตครั้งเดียวเพื่อดึงชื่อไฟล์อัตโนมัติ</span>
              <button
                type="button"
                className="modal-sheet-drive-btn"
                disabled={authorizingDrive}
                onClick={handleGrantDrivePermission}
              >
                {authorizingDrive ? "กำลังเชื่อมต่อ…" : "อนุญาตอ่านชื่อไฟล์ Google Drive"}
              </button>
            </div>
          )}
          {sheetError && <p className="modal-sheet-error">{sheetError}</p>}
        </div>
      )}
    </div>
  );
}
