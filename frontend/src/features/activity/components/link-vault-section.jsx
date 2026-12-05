import React, { useEffect, useMemo, useRef, useState } from "react";
import { resolveGoogleSheetTitle } from "../api/sheets.js";
import {
  attachmentLinkServiceLabel,
  defaultAttachmentLinkTitle,
  detectAttachmentLinkType,
  normalizeAttachmentUrl,
  supportsAutoTitleResolve
} from "../lib/google-sheet-links.js";
import {
  AttachmentLinkIcon,
  extractClipboardAttachmentTitle
} from "./day-view-sheet-popover.jsx";

const PLATFORM_FILTER_LABELS = {
  youtube: "YouTube",
  facebook: "Facebook",
  tiktok: "TikTok",
  instagram: "Instagram",
  x: "X",
  line: "LINE",
  sheet: "Google Sheet",
  "google-doc": "Google Docs",
  web: "เว็บไซต์"
};

function extractDisplayHost(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export default function LinkVaultSection({
  linkVault,
  composerOpen = false,
  onToggleComposer,
  draggingLinkId = null,
  onLinkDragStart = null,
  onLinkDragEnd = null,
  incomingLinkDrop = null
}) {
  const items = linkVault?.items || [];
  const urlInputRef = useRef(null);
  const titleEditedRef = useRef(false);
  const copyTimerRef = useRef(null);

  const [urlDraft, setUrlDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState("");
  const [noteDraft, setNoteDraft] = useState("");
  const [formError, setFormError] = useState("");
  const [isResolvingTitle, setIsResolvingTitle] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");

  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editUrl, setEditUrl] = useState("");
  const [editNote, setEditNote] = useState("");
  const [editError, setEditError] = useState("");

  const [copiedId, setCopiedId] = useState(null);

  const normalizedDraftUrl = useMemo(
    () => normalizeAttachmentUrl(urlDraft),
    [urlDraft]
  );

  useEffect(() => {
    if (composerOpen) {
      urlInputRef.current?.focus();
    } else {
      setUrlDraft("");
      setTitleDraft("");
      setNoteDraft("");
      setFormError("");
      setIsResolvingTitle(false);
      titleEditedRef.current = false;
    }
  }, [composerOpen]);

  useEffect(() => () => {
    window.clearTimeout(copyTimerRef.current);
  }, []);

  useEffect(() => {
    if (!composerOpen || !normalizedDraftUrl || !supportsAutoTitleResolve(normalizedDraftUrl)) {
      setIsResolvingTitle(false);
      return undefined;
    }
    if (titleEditedRef.current) return undefined;

    let cancelled = false;
    setIsResolvingTitle(true);
    const timer = window.setTimeout(async () => {
      try {
        const result = await resolveGoogleSheetTitle(normalizedDraftUrl);
        if (cancelled) return;
        const resolved = typeof result?.title === "string" ? result.title.trim() : "";
        if (resolved && !titleEditedRef.current) {
          setTitleDraft(resolved);
        }
      } catch {
        // Best-effort auto title; user can still type a custom name.
      } finally {
        if (!cancelled) setIsResolvingTitle(false);
      }
    }, 320);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [composerOpen, normalizedDraftUrl]);

  const availablePlatforms = useMemo(() => {
    const counts = new Map();
    for (const item of items) {
      const type = detectAttachmentLinkType(item.url) || "web";
      counts.set(type, (counts.get(type) || 0) + 1);
    }
    return [...counts.entries()].map(([key, count]) => ({
      key,
      label: PLATFORM_FILTER_LABELS[key] || "เว็บไซต์",
      count
    }));
  }, [items]);

  useEffect(() => {
    if (platformFilter !== "all" && !availablePlatforms.some((p) => p.key === platformFilter)) {
      setPlatformFilter("all");
    }
  }, [availablePlatforms, platformFilter]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (platformFilter !== "all") {
        const type = detectAttachmentLinkType(item.url) || "web";
        if (type !== platformFilter) return false;
      }
      if (!q) return true;
      const haystack = `${item.title || ""} ${item.url || ""} ${item.note || ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [items, platformFilter, searchQuery]);

  const handlePasteUrl = (event) => {
    if (titleEditedRef.current) return;
    const extracted = extractClipboardAttachmentTitle(event.clipboardData);
    if (extracted) {
      setTitleDraft(extracted);
      titleEditedRef.current = true;
    }
  };

  const handleAddSubmit = (event) => {
    event.preventDefault();
    const cleanUrl = normalizeAttachmentUrl(urlDraft);
    if (!cleanUrl) {
      setFormError("กรุณาวางลิ้งค์เว็บไซต์ที่ถูกต้อง (ขึ้นต้นด้วย https:// หรือโดเมน)");
      return;
    }
    if (items.some((entry) => entry.url === cleanUrl)) {
      setFormError("มีลิ้งค์นี้ในคลังแล้ว");
      return;
    }
    const created = linkVault?.onAddLink?.({
      url: cleanUrl,
      title: titleDraft.trim(),
      note: noteDraft.trim()
    });
    if (!created) {
      setFormError("ไม่สามารถบันทึกลิ้งค์นี้ได้");
      return;
    }
    setUrlDraft("");
    setTitleDraft("");
    setNoteDraft("");
    setFormError("");
    titleEditedRef.current = false;
    onToggleComposer?.(false);
  };

  const handleStartEdit = (item) => {
    setEditingId(item.linkId);
    setEditTitle(item.title || "");
    setEditUrl(item.url || "");
    setEditNote(item.note || "");
    setEditError("");
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setEditError("");
  };

  const handleSaveEdit = (event, linkId) => {
    event.preventDefault();
    const cleanUrl = normalizeAttachmentUrl(editUrl);
    if (!cleanUrl) {
      setEditError("ลิ้งค์ไม่ถูกต้อง");
      return;
    }
    if (items.some((entry) => entry.linkId !== linkId && entry.url === cleanUrl)) {
      setEditError("มีลิ้งค์นี้ในคลังแล้ว");
      return;
    }
    linkVault?.onUpdateLink?.(linkId, {
      url: cleanUrl,
      title: editTitle.trim(),
      note: editNote.trim()
    });
    setEditingId(null);
    setEditError("");
  };

  const handleCopyUrl = async (item) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(item.url);
        setCopiedId(item.linkId);
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedId(null), 1500);
      }
    } catch {
      // Ignore clipboard permission errors in restricted contexts.
    }
  };

  const defaultTitleHint = normalizedDraftUrl
    ? `ชื่อลิ้งค์ (เว้นว่างจะใช้ "${defaultAttachmentLinkTitle(normalizedDraftUrl)}")`
    : "ชื่อลิ้งค์ (เช่น คลิปสอน, เพจร้าน, ชีตงาน)";

  return (
    <div className="activity-link-vault">
      {composerOpen && (
        <form className="activity-link-vault-composer" onSubmit={handleAddSubmit}>
          <div className="activity-link-vault-composer-url-row">
            {normalizedDraftUrl && (
              <span className="activity-link-vault-composer-preview-icon">
                <AttachmentLinkIcon url={normalizedDraftUrl} size={15} />
              </span>
            )}
            <input
              ref={urlInputRef}
              type="text"
              className="activity-link-vault-input"
              value={urlDraft}
              placeholder="วางลิ้งค์ใดก็ได้ เช่น YouTube, Facebook, TikTok..."
              onChange={(event) => {
                setUrlDraft(event.target.value);
                setFormError("");
              }}
              onPaste={handlePasteUrl}
              aria-label="ที่อยู่ลิ้งค์"
            />
          </div>
          <input
            type="text"
            className="activity-link-vault-input"
            value={titleDraft}
            maxLength={120}
            placeholder={defaultTitleHint}
            onChange={(event) => {
              setTitleDraft(event.target.value);
              titleEditedRef.current = event.target.value.trim().length > 0;
            }}
            aria-label="ชื่อลิ้งค์"
          />
          <input
            type="text"
            className="activity-link-vault-input"
            value={noteDraft}
            maxLength={240}
            placeholder="โน้ตสั้นๆ (ไม่บังคับ)"
            onChange={(event) => setNoteDraft(event.target.value)}
            aria-label="โน้ตสั้นๆ"
          />
          {isResolvingTitle && (
            <p className="activity-link-vault-status">กำลังดึงชื่อลิ้งค์อัตโนมัติ...</p>
          )}
          {formError && (
            <p className="activity-link-vault-error" role="alert">{formError}</p>
          )}
          <div className="activity-link-vault-composer-actions">
            <button type="submit" className="activity-link-vault-save-btn">
              บันทึกลิ้งค์
            </button>
            <button
              type="button"
              className="activity-link-vault-cancel-btn"
              onClick={() => onToggleComposer?.(false)}
            >
              ยกเลิก
            </button>
          </div>
        </form>
      )}

      {items.length > 0 && (
        <div className="activity-link-vault-controls">
          <div className="activity-link-vault-search-wrap">
            <input
              type="search"
              className="activity-link-vault-search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="ค้นหาลิ้งค์..."
              aria-label="ค้นหาลิ้งค์ในคลัง"
            />
            {searchQuery && (
              <button
                type="button"
                className="activity-link-vault-search-clear"
                onClick={() => setSearchQuery("")}
                aria-label="ล้างคำค้นหา"
              >
                ×
              </button>
            )}
          </div>
          {availablePlatforms.length > 1 && (
            <div className="activity-day-view-archive-toolbar activity-link-vault-filters" role="group" aria-label="กรองตามประเภทลิ้งค์">
              <button
                type="button"
                className={`activity-day-view-archive-sort-btn${platformFilter === "all" ? " is-active" : ""}`}
                aria-pressed={platformFilter === "all"}
                onClick={() => setPlatformFilter("all")}
              >
                ทั้งหมด
              </button>
              {availablePlatforms.map((platform) => (
                <button
                  key={platform.key}
                  type="button"
                  className={`activity-day-view-archive-sort-btn${platformFilter === platform.key ? " is-active" : ""}`}
                  aria-pressed={platformFilter === platform.key}
                  onClick={() => setPlatformFilter(platform.key)}
                >
                  {platform.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {items.length === 0 && !incomingLinkDrop ? (
        !composerOpen && (
          <div className="activity-day-view-empty">
            <p>ยังไม่มีลิ้งค์ที่เก็บไว้</p>
            <button type="button" onClick={() => onToggleComposer?.(true)}>
              + เพิ่มลิ้งค์ลงคลัง
            </button>
          </div>
        )
      ) : filteredItems.length === 0 && !incomingLinkDrop ? (
        <div className="activity-day-view-empty">
          <p>ไม่พบลิ้งค์ที่ตรงกับการค้นหา</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setPlatformFilter("all");
            }}
          >
            ล้างตัวกรอง
          </button>
        </div>
      ) : (
        <ol className="activity-link-vault-list">
          {incomingLinkDrop && (() => {
            const dropLinkType = detectAttachmentLinkType(incomingLinkDrop.url) || "web";
            const dropServiceLabel = attachmentLinkServiceLabel(incomingLinkDrop.url);
            const dropHost = extractDisplayHost(incomingLinkDrop.url);
            return (
              <li
                key="__link-vault-drop-slot__"
                className={`activity-link-vault-drop-slot is-${dropLinkType}${incomingLinkDrop.isOverVault ? " is-hovered" : ""}`}
                aria-live="polite"
              >
                <span className="activity-link-vault-drop-slot-badge">
                  {incomingLinkDrop.isOverVault ? "ปล่อยเพื่อวางที่ตำแหน่งนี้" : "ลากมาวางที่นี่เพื่อเก็บคืนคลัง"}
                </span>
                <div className="activity-link-vault-drop-slot-row">
                  <AttachmentLinkIcon url={incomingLinkDrop.url} size={16} />
                  <span className="activity-link-vault-link-body">
                    <strong className="activity-link-vault-link-title">{incomingLinkDrop.title}</strong>
                    <small className="activity-link-vault-link-meta">
                      {dropServiceLabel !== dropHost && dropHost ? `${dropServiceLabel} · ${dropHost}` : (dropHost || dropServiceLabel)}
                    </small>
                  </span>
                </div>
              </li>
            );
          })()}
          {filteredItems.map((item) => {
            const linkType = detectAttachmentLinkType(item.url) || "web";
            const serviceLabel = attachmentLinkServiceLabel(item.url);
            const host = extractDisplayHost(item.url);
            const isEditing = editingId === item.linkId;
            const isCopied = copiedId === item.linkId;

            if (isEditing) {
              return (
                <li key={item.linkId} className={`activity-link-vault-card is-${linkType} is-editing`}>
                  <form className="activity-link-vault-edit-form" onSubmit={(event) => handleSaveEdit(event, item.linkId)}>
                    <input
                      type="text"
                      className="activity-link-vault-input"
                      value={editTitle}
                      maxLength={120}
                      placeholder="ชื่อลิ้งค์"
                      onChange={(event) => setEditTitle(event.target.value)}
                      autoFocus
                      aria-label="แก้ไขชื่อลิ้งค์"
                    />
                    <input
                      type="text"
                      className="activity-link-vault-input"
                      value={editUrl}
                      placeholder="https://..."
                      onChange={(event) => {
                        setEditUrl(event.target.value);
                        setEditError("");
                      }}
                      aria-label="แก้ไขที่อยู่ลิ้งค์"
                    />
                    <input
                      type="text"
                      className="activity-link-vault-input"
                      value={editNote}
                      maxLength={240}
                      placeholder="โน้ตสั้นๆ (ไม่บังคับ)"
                      onChange={(event) => setEditNote(event.target.value)}
                      aria-label="แก้ไขโน้ต"
                    />
                    {editError && (
                      <p className="activity-link-vault-error" role="alert">{editError}</p>
                    )}
                    <div className="activity-link-vault-composer-actions">
                      <button type="submit" className="activity-link-vault-save-btn">
                        บันทึก
                      </button>
                      <button
                        type="button"
                        className="activity-link-vault-cancel-btn"
                        onClick={handleCancelEdit}
                      >
                        ยกเลิก
                      </button>
                    </div>
                  </form>
                </li>
              );
            }

            const canDragLink = Boolean(onLinkDragStart);
            return (
              <li
                key={item.linkId}
                className={`activity-link-vault-card is-${linkType}${canDragLink ? " is-draggable" : ""}${draggingLinkId === item.linkId ? " is-dragging" : ""}`}
                draggable={canDragLink}
                onDragStart={canDragLink ? (event) => {
                  if (event.target?.closest?.("button, input, textarea, form")) {
                    event.preventDefault();
                    return;
                  }
                  onLinkDragStart(event, item);
                } : undefined}
                onDragEnd={canDragLink ? () => onLinkDragEnd?.() : undefined}
              >
                <div className="activity-link-vault-card-row">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    draggable={false}
                    className="activity-link-vault-link"
                    title={canDragLink ? `${item.title}\n${item.url}\n(ลากไปวางบนกิจกรรมในตารางเวลาเพื่อแนบ)` : `${item.title}\n${item.url}`}
                  >
                    <AttachmentLinkIcon url={item.url} size={16} />
                    <span className="activity-link-vault-link-body">
                      <strong className="activity-link-vault-link-title">{item.title}</strong>
                      <small className="activity-link-vault-link-meta">
                        {serviceLabel !== host && host ? `${serviceLabel} · ${host}` : (host || serviceLabel)}
                      </small>
                    </span>
                  </a>
                  <div className="activity-link-vault-card-actions">
                    <button
                      type="button"
                      className={`activity-link-vault-icon-btn${isCopied ? " is-copied" : ""}`}
                      onClick={() => handleCopyUrl(item)}
                      aria-label={`คัดลอกลิ้งค์ ${item.title}`}
                      title={isCopied ? "คัดลอกแล้ว" : "คัดลอกลิ้งค์"}
                    >
                      {isCopied ? (
                        "✓"
                      ) : (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                        </svg>
                      )}
                    </button>
                    <button
                      type="button"
                      className="activity-link-vault-icon-btn"
                      onClick={() => handleStartEdit(item)}
                      aria-label={`แก้ไขลิ้งค์ ${item.title}`}
                      title="แก้ไข"
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="activity-link-vault-icon-btn is-delete"
                      onClick={() => linkVault?.onDeleteLink?.(item.linkId)}
                      aria-label={`ลบลิ้งค์ ${item.title}`}
                      title="ลบจากคลัง"
                    >
                      ×
                    </button>
                  </div>
                </div>
                {item.note && (
                  <p className="activity-link-vault-note">{item.note}</p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
