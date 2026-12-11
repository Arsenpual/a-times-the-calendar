import React, { useState } from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import { durationLabel } from "../lib/daily-planner-layout.js";
import { attachmentLinkServiceLabel, detectAttachmentLinkType } from "../lib/google-sheet-links.js";
import { parseActivityLocation } from "../lib/activity-location.js";
import { AttachmentLinkIcon, LinkAttachIcon } from "./day-view-sheet-popover.jsx";
import DayViewLocationCard, { LocationPinIcon } from "./day-view-location-popover.jsx";

export default function DayViewEventBlock({
  entry,
  placement,
  hourHeight,
  language,
  isSelected,
  isDirty,
  isDragging,
  isDragOrigin = false,
  dragMode = null,
  isStagingOverflow = false,
  isConflicting,
  isSaving,
  isQuickMoveTarget = false,
  onOpen,
  onContextMenu,
  onStartDrag,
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
  const triggerLockShimmer = () => {
    if (entry.isLocked) {
      setShimmerKey((current) => current + 1);
    }
  };
  const visibleCols = Math.max(placement.visibleCols || Math.max(placement.columns || 1, 1), 1);
  const baseColWidth = 100 / visibleCols;
  const colSpan = Math.min(visibleCols - placement.stackIndex, Math.max(1, placement.span || 1));
  const colWidth = baseColWidth * colSpan;
  const leftPct = placement.stackIndex * baseColWidth;
  const topPx = (entry.startMin / 60) * hourHeight;
  const heightPx = Math.max(24, ((entry.endMin - entry.startMin) / 60) * hourHeight - 2);
  const isCompact = heightPx < 44;
  const canDrag = !entry.isLocked && !entry.source?.isOnboardingSample && !isLocationEditorOpen;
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
      className={`activity-day-view-event${isCompact && !isLocationEditorOpen ? " is-compact" : ""}${showEmbeddedMap ? " has-embedded-map" : ""}${isLocationEditorOpen ? " is-location-editing" : ""}${entry.isLocked ? " is-locked" : ""}${isSelected ? " is-series-selected" : ""}${isDirty ? " is-dirty" : ""}${isDragging ? " is-dragging" : ""}${isDragOrigin ? " is-drag-origin" : ""}${isStagingOverflow ? " is-staging-overflow" : ""}${isConflicting ? " is-conflicting" : ""}${isQuickMoveTarget ? " is-quick-move-ready" : ""}${canDrag ? " is-draggable" : ""}${canDropLink ? " is-link-drop-ready" : ""}${isLinkDropHover ? " is-link-drop-hover" : ""}${isLinkDropInvalid ? " is-link-drop-invalid" : ""}`}
      style={{
        top: `${topPx}px`,
        height: isLocationEditorOpen ? "auto" : `${heightPx}px`,
        minHeight: isLocationEditorOpen ? `${heightPx}px` : undefined,
        left: `calc(${leftPct}% + 4px)`,
        width: `calc(${colWidth}% - 8px)`,
        zIndex: isLocationEditorOpen ? 40 : isDragging || isLinkDropHover ? 20 : isDirty ? 12 + placement.stackIndex : 2 + placement.stackIndex,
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
        <span>{formatTime(entry.start, language)} – {formatTime(entry.end, language)}</span>
        {isDirty ? (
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
              title={isStagingOverflow ? "อยู่ในพื้นที่เสริม (3+1) — ย้ายออกก่อนบันทึก" : "บันทึกเวลาใหม่"}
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
          <span className="activity-day-view-event-time-actions">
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
            title="พื้นที่เสริม (3+1) ใช้สำหรับพักจัดเรียงกิจกรรมชั่วคราว ไม่สามารถบันทึกได้จนกว่าจะเหลือซ้อนกันไม่เกิน 3 กิจกรรม"
          >
            ⚠ พื้นที่เสริม · บันทึกไม่ได้
          </span>
        )}
        <strong className="activity-day-view-event-title">
          {entry.isLocked ? "🔒 " : ""}
          {entry.continuesFromPreviousDay ? "↳ " : ""}
          {entry.title}
          {entry.continuesIntoNextDay ? " ↳" : ""}
        </strong>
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
          <span className="activity-day-view-event-meta">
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
