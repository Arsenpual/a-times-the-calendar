import React, { useEffect, useRef, useState } from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import { durationLabel } from "../lib/daily-planner-layout.js";
import { attachmentLinkServiceLabel, detectAttachmentLinkType } from "../lib/google-sheet-links.js";
import { parseActivityLocation } from "../lib/activity-location.js";
import { AttachmentLinkIcon, LinkAttachIcon } from "./day-view-sheet-popover.jsx";
import DayViewLocationCard, { LocationPinIcon } from "./day-view-location-popover.jsx";

const LONG_DURATION_META_MINUTES = 180;

function getTitleSizeClass(title, isOverlapping = false) {
  if (isOverlapping) return "is-title-sm";
  const len = String(title || "").trim().length;
  if (len <= 14) return "is-title-lg";
  if (len <= 28) return "is-title-md";
  return "is-title-sm";
}

function toTimeInputValue(date, isEndAtMidnight = false) {
  if (isEndAtMidnight) return "23:59";
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) return "09:00";
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

function parseTimeInputToDate(dayStart, timeStr, { allowMidnightEnd = false } = {}) {
  const match = String(timeStr || "").trim().match(/^(\d{2}):(\d{2})$/);
  if (!match || !(dayStart instanceof Date)) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const totalMin = allowMidnightEnd && hours === 0 && minutes === 0 ? 1440 : hours * 60 + minutes;
  return new Date(dayStart.getTime() + totalMin * 60000);
}

export default function DayViewEventBlock({
  entry,
  placement,
  dayStart,
  hourHeight,
  language,
  isSelected,
  isDirty,
  isDragging,
  isDragOrigin = false,
  dragMode = null,
  isStagingOverflow = false,
  isAligned = false,
  isConflicting,
  isSaving,
  isQuickMoveTarget = false,
  onOpen,
  onContextMenu,
  onStartDrag,
  onStageDraftTime = null,
  onInlineRename = null,
  onSaveDraft,
  onDiscardDraft,
  onOpenSheetAttach,
  onOpenLocationAttach,
  isLocationEditorOpen = false,
  isDarkTheme = false,
  onCloseLocationEditor = null,
  onSaveLocation = null,
  onRemoveSheet = null,
  onStartSheetDragToVault = null,
  onEndSheetDragToVault = null,
  draggingSheetUrl = null,
  isLinkDragActive = false,
  isLinkDropHover = false,
  linkDropStatus = null,
  linkDropPreview = null,
  onLinkDragOver = null,
  onLinkDragLeave = null,
  onLinkDrop = null
}) {
  const [shimmerKey, setShimmerKey] = useState(0);
  const [isEditingTime, setIsEditingTime] = useState(false);
  const [startTimeDraft, setStartTimeDraft] = useState("");
  const [endTimeDraft, setEndTimeDraft] = useState("");
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const titleInputRef = useRef(null);
  const startTimeInputRef = useRef(null);
  const triggerLockShimmer = () => {
    if (entry.isLocked) {
      setShimmerKey((current) => current + 1);
    }
  };
  useEffect(() => {
    if (entry.isLocked) {
      setIsEditingTime(false);
      setIsEditingTitle(false);
    }
  }, [entry.isLocked]);
  useEffect(() => {
    if (isEditingTitle) {
      titleInputRef.current?.focus();
      titleInputRef.current?.select();
    }
  }, [isEditingTitle]);
  useEffect(() => {
    if (isEditingTime) {
      startTimeInputRef.current?.focus();
    }
  }, [isEditingTime]);
  const visibleCols = Math.max(placement.visibleCols || Math.max(placement.columns || 1, 1), 1);
  const baseColWidth = 100 / visibleCols;
  const colSpan = Math.min(visibleCols - placement.stackIndex, Math.max(1, placement.span || 1));
  const colWidth = baseColWidth * colSpan;
  const leftPct = placement.stackIndex * baseColWidth;
  const topPx = (entry.startMin / 60) * hourHeight;
  const heightPx = Math.max(24, ((entry.endMin - entry.startMin) / 60) * hourHeight - 2);
  const isCompact = heightPx < 44;
  const isOverlapping = (placement?.columns || 1) > 1;
  const titleSizeClass = getTitleSizeClass(entry.title, isOverlapping);
  const isLongDuration = Number(entry.durationMin) >= LONG_DURATION_META_MINUTES;
  const isInlineEditing = isEditingTime || isEditingTitle || isLocationEditorOpen;
  const canDrag = !entry.isLocked && !entry.source?.isOnboardingSample && !isInlineEditing;
  const canInlineEditTime =
    Boolean(onStageDraftTime) &&
    !entry.isLocked &&
    !entry.source?.isOnboardingSample &&
    !entry.continuesFromPreviousDay &&
    !entry.continuesIntoNextDay;
  const canInlineRename =
    Boolean(onInlineRename) &&
    !entry.isLocked &&
    !entry.isStagedArchive &&
    !entry.isStagedDuplicate &&
    !entry.source?.isOnboardingSample;

  const openInlineTimeEditor = (event) => {
    event.stopPropagation();
    if (entry.isLocked) {
      triggerLockShimmer();
      return;
    }
    if (!canInlineEditTime) return;
    setIsEditingTitle(false);
    setStartTimeDraft(toTimeInputValue(entry.start, false));
    setEndTimeDraft(toTimeInputValue(entry.end, entry.endMin >= 1440));
    setIsEditingTime(true);
  };

  const commitInlineTimeEdit = (event) => {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    if (entry.isLocked || !canInlineEditTime) {
      setIsEditingTime(false);
      return;
    }
    const baseDay = dayStart || (() => {
      const d = new Date(entry.start);
      d.setHours(0, 0, 0, 0);
      return d;
    })();
    const nextStart = parseTimeInputToDate(baseDay, startTimeDraft, { allowMidnightEnd: false });
    const nextEnd = parseTimeInputToDate(baseDay, endTimeDraft, { allowMidnightEnd: true });
    if (!nextStart || !nextEnd) return;
    const ok = onStageDraftTime?.(entry, nextStart, nextEnd);
    if (ok !== false) {
      setIsEditingTime(false);
    }
  };

  const openInlineTitleEditor = (event) => {
    event.stopPropagation();
    if (entry.isLocked) {
      triggerLockShimmer();
      return;
    }
    if (!canInlineRename || isRenaming) return;
    setIsEditingTime(false);
    setTitleDraft(entry.title || "");
    setIsEditingTitle(true);
  };

  const commitInlineRename = async () => {
    if (!isEditingTitle || isRenaming) return;
    if (entry.isLocked) {
      setIsEditingTitle(false);
      return;
    }
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === (entry.title || "").trim()) {
      setIsEditingTitle(false);
      return;
    }
    setIsRenaming(true);
    try {
      await onInlineRename?.(entry, trimmed);
    } finally {
      setIsRenaming(false);
      setIsEditingTitle(false);
    }
  };
  const sheets = Array.isArray(entry.sheets) ? entry.sheets : [];
  const parsedLocation = parseActivityLocation(entry.location);
  const canAttachSheet =
    Boolean(onOpenSheetAttach) &&
    !entry.isStagedArchive &&
    !entry.isStagedDuplicate &&
    !entry.source?.isOnboardingSample &&
    (!entry.isLocked || sheets.length > 0);
  const canAttachLocation =
    Boolean(onOpenLocationAttach) &&
    !entry.isStagedArchive &&
    !entry.isStagedDuplicate &&
    !entry.source?.isOnboardingSample &&
    (!entry.isLocked || Boolean(parsedLocation));
  const showEmbeddedMap = Boolean(isLocationEditorOpen || (parsedLocation && !isCompact && heightPx >= 104));
  const maxVisibleSheets = isCompact ? 1 : (heightPx >= 96 ? 3 : 2);
  const visibleSheets = sheets.slice(0, maxVisibleSheets);
  const extraSheetCount = Math.max(0, sheets.length - visibleSheets.length);

  const canDropLink =
    isLinkDragActive &&
    !draggingSheetUrl &&
    !entry.isLocked &&
    !entry.isStagedArchive &&
    !entry.isStagedDuplicate &&
    !entry.source?.isOnboardingSample;
  const showInlineLinkPreview = Boolean(
    isLinkDropHover &&
    linkDropStatus === "ready" &&
    linkDropPreview?.url
  );
  const previewLinkType = showInlineLinkPreview
    ? (detectAttachmentLinkType(linkDropPreview.url) || "web")
    : null;
  const isLinkDropInvalid = Boolean(
    isLinkDropHover &&
    linkDropStatus &&
    linkDropStatus !== "ready" &&
    linkDropStatus !== "same"
  );
  const linkDropBadgeText = isLinkDropInvalid
    ? linkDropStatus === "duplicate"
      ? "แนบลิ้งค์นี้ไว้แล้ว"
      : linkDropStatus === "full"
        ? "แนบครบ 10 ลิ้งค์แล้ว"
        : linkDropStatus === "locked"
          ? "ปลดล็อกก่อนแนบ"
          : "บันทึกกิจกรรมก่อน"
    : null;

  return (
    <div
      role="button"
      tabIndex={0}
      className={`activity-day-view-event${isCompact && !isLocationEditorOpen && !isEditingTime ? " is-compact" : ""}${showEmbeddedMap ? " has-embedded-map" : ""}${isLocationEditorOpen ? " is-location-editing" : ""}${isEditingTime || isEditingTitle ? " is-inline-editing" : ""}${entry.isLocked ? " is-locked" : ""}${isSelected ? " is-series-selected" : ""}${isDirty ? " is-dirty" : ""}${isDragging ? " is-dragging" : ""}${isDragOrigin ? " is-drag-origin" : ""}${isStagingOverflow ? " is-staging-overflow" : ""}${isAligned ? " is-aligned" : ""}${isConflicting ? " is-conflicting" : ""}${isQuickMoveTarget ? " is-quick-move-ready" : ""}${canDrag ? " is-draggable" : ""}${canDropLink ? " is-link-drop-ready" : ""}${isLinkDropHover ? " is-link-drop-hover" : ""}${isLinkDropInvalid ? " is-link-drop-invalid" : ""}`}
      style={{
        top: `${topPx}px`,
        height: isLocationEditorOpen ? "auto" : `${heightPx}px`,
        minHeight: isLocationEditorOpen ? `${heightPx}px` : undefined,
        left: `calc(${leftPct}% + 4px)`,
        width: `calc(${colWidth}% - 8px)`,
        zIndex: isInlineEditing ? 40 : isDragging || isLinkDropHover ? 20 : isDirty ? 12 + placement.stackIndex : 2 + placement.stackIndex,
        "--block-color": entry.color.border
      }}
      onPointerDown={(event) => {
        if (entry.isLocked && (event.button === 0 || event.pointerType !== "mouse")) {
          triggerLockShimmer();
        }
        onStartDrag?.(event, entry, "move");
      }}
      onClick={(event) => onOpen?.(event, entry)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          triggerLockShimmer();
          onOpen?.(event, entry);
        }
      }}
      onContextMenu={(event) => onContextMenu?.(event, entry)}
      onDragOver={onLinkDragOver ? (event) => onLinkDragOver(event, entry) : undefined}
      onDragLeave={onLinkDragLeave ? (event) => onLinkDragLeave(event, entry) : undefined}
      onDrop={onLinkDrop ? (event) => onLinkDrop(event, entry) : undefined}
      title={`${entry.title} · ${formatTime(entry.start, language)}–${formatTime(entry.end, language)} (${durationLabel(entry.durationMin)})`}
    >
      {linkDropBadgeText && (
        <span
          className={`activity-day-view-event-link-drop-badge${isLinkDropInvalid ? " is-invalid" : ""}`}
          aria-live="polite"
        >
          {linkDropBadgeText}
        </span>
      )}
      {entry.isLocked && shimmerKey > 0 && (
        <span
          key={shimmerKey}
          className="activity-day-view-lock-shimmer"
          onAnimationEnd={() => setShimmerKey(0)}
          aria-hidden="true"
        />
      )}
      {canDrag && (
        <span
          className={`activity-day-view-resize-handle is-top${dragMode === "resize-top" ? " is-active" : ""}`}
          onPointerDown={(event) => onStartDrag?.(event, entry, "resize-top")}
          onClick={(event) => event.stopPropagation()}
          aria-hidden="true"
          title="ลากเพื่อปรับเวลาเริ่ม (ทีละ 5 นาที)"
        />
      )}

      <span className="activity-day-view-event-time">
        {isEditingTime ? (
          <form
            className="activity-day-view-inline-time-form"
            onSubmit={commitInlineTimeEdit}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
          >
            <input
              ref={startTimeInputRef}
              type="time"
              className="activity-day-view-inline-time-input"
              value={startTimeDraft}
              onChange={(event) => setStartTimeDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setIsEditingTime(false);
                }
              }}
              aria-label="เวลาเริ่ม"
            />
            <span className="activity-day-view-inline-time-sep" aria-hidden="true">–</span>
            <input
              type="time"
              className="activity-day-view-inline-time-input"
              value={endTimeDraft}
              onChange={(event) => setEndTimeDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.stopPropagation();
                  setIsEditingTime(false);
                }
              }}
              aria-label="เวลาสิ้นสุด"
            />
            <button
              type="submit"
              className="activity-day-view-inline-time-apply"
              aria-label="ยืนยันเวลาใหม่ (รอบันทึก)"
              title="ยืนยันเวลาใหม่ (เข้าสถานะรอบันทึก)"
            >
              ✓
            </button>
            <button
              type="button"
              className="activity-day-view-inline-time-cancel"
              onClick={(event) => {
                event.stopPropagation();
                setIsEditingTime(false);
              }}
              aria-label="ยกเลิกการแก้เวลา"
              title="ยกเลิก"
            >
              ✕
            </button>
          </form>
        ) : (
          <span
            className={`activity-day-view-event-time-text${canInlineEditTime ? " is-editable" : ""}`}
            onPointerDown={canInlineEditTime ? (event) => event.stopPropagation() : undefined}
            onClick={canInlineEditTime ? openInlineTimeEditor : undefined}
            title={
              entry.isLocked
                ? "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแก้ไขเวลา"
                : canInlineEditTime
                  ? "คลิกเพื่อแก้ไขเวลา (จะเข้าสถานะรอบันทึก)"
                  : undefined
            }
          >
            {formatTime(entry.start, language)} – {formatTime(entry.end, language)}
          </span>
        )}
        {isEditingTime ? null : isDirty ? (
          <span className="activity-day-view-event-draft-actions">
            <button
              type="button"
              className="activity-day-view-event-save"
              disabled={isSaving || isStagingOverflow}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onSaveDraft?.(entry.calendarId);
              }}
              title={isStagingOverflow ? "อยู่ในพื้นที่เสริม (2+1) — ย้ายออกก่อนบันทึก" : "บันทึกเวลาใหม่"}
            >
              {isSaving ? "กำลังบันทึก…" : isStagingOverflow ? "บันทึกไม่ได้" : "บันทึก"}
            </button>
            <button
              type="button"
              className="activity-day-view-event-discard"
              disabled={isSaving}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                onDiscardDraft?.(entry.calendarId);
              }}
              aria-label="ยกเลิกการปรับเวลา"
              title="ยกเลิกการปรับเวลา"
            >
              ✕
            </button>
          </span>
        ) : (canAttachLocation || canAttachSheet) ? (
          <span
            className="activity-day-view-event-time-actions"
            onContextMenu={(event) => event.stopPropagation()}
          >
            {canAttachLocation && (
              <button
                type="button"
                className={`activity-day-view-event-location-btn${parsedLocation ? " has-location" : ""}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenLocationAttach?.(event, entry);
                }}
                aria-label={parsedLocation ? `จัดการพิกัด GPS / สถานที่ (${parsedLocation.label})` : "แนบ GPS / สถานที่"}
                title={parsedLocation ? `แก้ไขสถานที่: ${parsedLocation.label} (ไม่สามารถเก็บเข้าคลังได้)` : "แนบ GPS / สถานที่ (ไม่สามารถเก็บเข้าคลังได้)"}
              >
                <LocationPinIcon size={11} />
              </button>
            )}
            {canAttachSheet && (
              <button
                type="button"
                className={`activity-day-view-event-sheet-btn${sheets.length > 0 ? " has-sheets" : ""}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenSheetAttach?.(event, entry);
                }}
                aria-label={sheets.length > 0 ? `จัดการลิ้งค์แนบ (${sheets.length})` : "แนบลิ้งค์"}
                title={sheets.length > 0 ? `จัดการลิ้งค์แนบ (${sheets.length})` : "แนบลิ้งค์"}
              >
                <LinkAttachIcon size={11} />
                {sheets.length > 0 && <span>{sheets.length}</span>}
              </button>
            )}
          </span>
        ) : null}
      </span>

      <span className="activity-day-view-event-body">
        {isStagingOverflow && (
          <span
            className="activity-day-view-staging-badge"
            role="status"
            title="พื้นที่เสริม (2+1) ใช้สำหรับพักจัดเรียงกิจกรรมชั่วคราว ไม่สามารถบันทึกได้จนกว่าจะเหลือซ้อนกันไม่เกิน 2 กิจกรรม"
          >
            ⚠ พื้นที่เสริม · บันทึกไม่ได้
          </span>
        )}
        {isEditingTitle ? (
          <input
            ref={titleInputRef}
            type="text"
            className="activity-day-view-event-title-input"
            value={titleDraft}
            disabled={isRenaming}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => setTitleDraft(event.target.value)}
            onBlur={commitInlineRename}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") {
                event.preventDefault();
                commitInlineRename();
              } else if (event.key === "Escape") {
                event.preventDefault();
                setIsEditingTitle(false);
              }
            }}
            aria-label={entry.source?.recurringEventId ? "เปลี่ยนชื่อกิจกรรมเฉพาะครั้งนี้" : "เปลี่ยนชื่อกิจกรรม"}
          />
        ) : (
          <strong
            className={`activity-day-view-event-title ${titleSizeClass}${canInlineRename ? " is-editable" : ""}`}
            onPointerDown={canInlineRename ? (event) => event.stopPropagation() : undefined}
            onClick={canInlineRename ? openInlineTitleEditor : undefined}
            title={
              entry.isLocked
                ? "กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนเปลี่ยนชื่อ"
                : canInlineRename
                  ? (entry.source?.recurringEventId ? "คลิกเพื่อเปลี่ยนชื่อ (เฉพาะครั้งนี้)" : "คลิกเพื่อเปลี่ยนชื่อ")
                  : undefined
            }
          >
            {entry.isLocked ? "🔒 " : ""}
            {entry.continuesFromPreviousDay ? "↳ " : ""}
            {entry.title}
            {entry.continuesIntoNextDay ? " ↳" : ""}
          </strong>
        )}
        {(sheets.length > 0 || showInlineLinkPreview) && (
          <span className={`activity-day-view-event-sheets${showInlineLinkPreview ? " is-receiving-link" : ""}`}>
            {visibleSheets.map((sheet) => {
              const linkType = detectAttachmentLinkType(sheet.url) || "web";
              const serviceLabel = attachmentLinkServiceLabel(sheet.url);
              const canRemoveThis =
                Boolean(onRemoveSheet) &&
                !entry.isLocked &&
                !sheet.readOnly &&
                !entry.isStagedArchive &&
                !entry.isStagedDuplicate &&
                !entry.source?.isOnboardingSample;
              const canDragChipToVault =
                Boolean(onStartSheetDragToVault) &&
                !entry.isLocked &&
                !entry.isStagedArchive &&
                !entry.isStagedDuplicate &&
                !entry.source?.isOnboardingSample;
              const isDraggingThisChip = draggingSheetUrl === sheet.url;
              const linkTooltip = sheet.title && sheet.title !== serviceLabel
                ? `เปิด ${serviceLabel}: ${sheet.title}${canDragChipToVault ? " (ลากย้ายไปกิจกรรมอื่น/วันอื่น หรือคืนคลังได้)" : ""}`
                : `เปิด ${sheet.title || serviceLabel}${canDragChipToVault ? " (ลากย้ายไปกิจกรรมอื่น/วันอื่น หรือคืนคลังได้)" : ""}`;
              return (
                <span
                  key={sheet.url}
                  className={`activity-day-view-event-sheet-chip is-${linkType}${canRemoveThis ? " has-remove" : ""}${canDragChipToVault ? " is-draggable" : ""}${isDraggingThisChip ? " is-dragging" : ""}`}
                  draggable={canDragChipToVault}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                  onDragStart={canDragChipToVault ? (event) => {
                    if (event.target?.closest?.(".activity-day-view-event-sheet-remove")) {
                      event.preventDefault();
                      return;
                    }
                    onStartSheetDragToVault(event, entry, sheet);
                  } : undefined}
                  onDragEnd={canDragChipToVault ? () => onEndSheetDragToVault?.() : undefined}
                >
                  <a
                    href={sheet.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    draggable={false}
                    className="activity-day-view-event-sheet-link"
                    aria-label={linkTooltip}
                    title={linkTooltip}
                  >
                    <AttachmentLinkIcon url={sheet.url} size={isCompact ? 11 : 12} />
                    <span className="activity-day-view-event-sheet-title">{sheet.title}</span>
                  </a>
                  {canRemoveThis && (
                    <button
                      type="button"
                      className="activity-day-view-event-sheet-remove"
                      draggable={false}
                      onPointerDown={(event) => event.stopPropagation()}
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        onRemoveSheet(entry, sheet);
                      }}
                      aria-label={`ลบลิ้งค์ ${sheet.title}`}
                      title={`ลบลิ้งค์ ${sheet.title}`}
                    >
                      ×
                    </button>
                  )}
                </span>
              );
            })}
            {showInlineLinkPreview && (
              <span
                key={`preview:${linkDropPreview.url}`}
                className={`activity-day-view-event-sheet-chip is-${previewLinkType} is-drop-preview`}
                aria-live="polite"
              >
                <AttachmentLinkIcon url={linkDropPreview.url} size={isCompact ? 11 : 12} />
                <span className="activity-day-view-event-sheet-title">{linkDropPreview.title}</span>
              </span>
            )}
            {extraSheetCount > 0 && (
              <button
                type="button"
                className="activity-day-view-event-sheet-more"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onOpenSheetAttach?.(event, entry);
                }}
                aria-label={`ดูลิ้งค์แนบอีก ${extraSheetCount} ลิ้งค์`}
                title={`ดูลิ้งค์แนบอีก ${extraSheetCount} ลิ้งค์`}
              >
                +{extraSheetCount}
              </button>
            )}
          </span>
        )}
        {(parsedLocation || isLocationEditorOpen) && (
          showEmbeddedMap ? (
            <DayViewLocationCard
              entry={entry}
              location={entry.location || ""}
              isEditing={isLocationEditorOpen}
              isDark={isDarkTheme}
              onSaveLocation={onSaveLocation}
              onCloseEditor={onCloseLocationEditor}
            />
          ) : (
            <a
              href={parsedLocation.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              draggable={false}
              className="activity-day-view-event-location-pill"
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
              title={`เปิด ${parsedLocation.label} ใน Google Maps (ไม่สามารถเก็บเข้าคลังได้)`}
            >
              <LocationPinIcon size={10} />
              <span>{parsedLocation.label}</span>
            </a>
          )
        )}
        {!isCompact && heightPx >= 76 && !showEmbeddedMap && (
          <span className={`activity-day-view-event-meta${isLongDuration ? " is-long-duration" : ""}`}>
            <span>{durationLabel(entry.durationMin)}</span>
          </span>
        )}
      </span>

      {canDrag && (
        <span
          className={`activity-day-view-resize-handle is-bottom${dragMode === "resize-bottom" ? " is-active" : ""}`}
          onPointerDown={(event) => onStartDrag?.(event, entry, "resize-bottom")}
          onClick={(event) => event.stopPropagation()}
          aria-hidden="true"
          title="ลากเพื่อปรับเวลาจบ (ทีละ 5 นาที)"
        />
      )}
    </div>
  );
}
