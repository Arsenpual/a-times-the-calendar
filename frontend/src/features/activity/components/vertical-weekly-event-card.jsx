import React, { useEffect, useRef, useState } from "react";
import { formatTime } from "../../../shared/lib/date-utils.js";
import { durationLabel } from "../lib/daily-planner-layout.js";
import { attachmentLinkServiceLabel, detectAttachmentLinkType } from "../lib/google-sheet-links.js";
import { parseActivityLocation } from "../lib/activity-location.js";
import { AttachmentLinkIcon, LinkAttachIcon } from "./day-view-sheet-popover.jsx";
import DayViewLocationCard, { LocationPinIcon } from "./day-view-location-popover.jsx";

const LONG_DURATION_META_MINUTES = 180;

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

function getTitleSizeClass(title, isOverlapping = false) {
  if (isOverlapping) return "is-title-sm";
  const len = String(title || "").trim().length;
  if (len <= 14) return "is-title-lg";
  if (len <= 28) return "is-title-md";
  return "is-title-sm";
}

export default function VerticalWeeklyEventCard({
  entry,
  col,
  hourHeight,
  language,
  isDarkTheme,
  isStagingOverflow = false,
  isLocationEditorOpen,
  suppressClickRef,
  onSelectDay,
  onEditActivity,
  onContextMenu,
  onBeginInteraction,
  onOpenLocationAttach,
  onOpenSheetAttach,
  onRemoveSheet,
  onSaveLocation,
  onCloseLocationEditor,
  onQuickRenameActivity,
  onQueueTimeChange,
  canAttachLocation,
  canAttachSheet
}) {
  const [shimmerKey, setShimmerKey] = useState(0);
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [isRenaming, setIsRenaming] = useState(false);
  const [isEditingTime, setIsEditingTime] = useState(false);
  const [startTimeDraft, setStartTimeDraft] = useState("");
  const [endTimeDraft, setEndTimeDraft] = useState("");
  const titleInputRef = useRef(null);
  const startTimeInputRef = useRef(null);
  const triggerLockShimmer = () => {
    if (entry.isLocked) {
      setShimmerKey((current) => current + 1);
    }
  };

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

  const topPx = (entry.startMin / 60) * hourHeight;
  const heightPx = Math.max(22, ((entry.endMin - entry.startMin) / 60) * hourHeight - 2);
  const widthPct = (entry.box.span / Math.max(1, entry.box.columns)) * 100;
  const leftPct = (entry.box.column / Math.max(1, entry.box.columns)) * 100;
  const isCompact = heightPx < 48;
  const durationMins = Math.max(0, entry.endMin - entry.startMin);
  const isLongDuration = durationMins >= LONG_DURATION_META_MINUTES;
  const isPending = Boolean(entry.isStaged || entry.isDirty);
  const sheets = Array.isArray(entry.sheets) ? entry.sheets : [];
  const parsedLocation = parseActivityLocation(entry.location);
  const isInlineEditing = isEditingTitle || isEditingTime || isLocationEditorOpen;
  const showEmbeddedMap = Boolean(isLocationEditorOpen || (parsedLocation && !isCompact && heightPx >= 104));
  const maxVisibleSheets = isCompact ? 1 : (heightPx >= 96 ? 3 : 2);
  const visibleSheets = sheets.slice(0, maxVisibleSheets);
  const extraSheetCount = Math.max(0, sheets.length - visibleSheets.length);

  const canInlineRename = Boolean(
    onQuickRenameActivity &&
    !entry.isLocked &&
    !isPending &&
    !entry.source?.isOnboardingSample
  );
  const canInlineEditTime = Boolean(
    onQueueTimeChange &&
    !entry.isLocked &&
    !entry.source?.isOnboardingSample &&
    !entry.continuesFromPreviousDay &&
    !entry.continuesIntoNextDay
  );
  const isOverlapping = (entry.box?.columns || 1) > 1;
  const titleSizeClass = getTitleSizeClass(entry.title, isOverlapping);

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
    const trimmed = titleDraft.trim();
    if (!trimmed || trimmed === (entry.title || "").trim()) {
      setIsEditingTitle(false);
      return;
    }
    setIsRenaming(true);
    try {
      await onQuickRenameActivity?.(entry.source, trimmed);
    } finally {
      setIsRenaming(false);
      setIsEditingTitle(false);
    }
  };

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
    if (!canInlineEditTime) {
      setIsEditingTime(false);
      return;
    }
    const nextStart = parseTimeInputToDate(col.day, startTimeDraft, { allowMidnightEnd: false });
    const nextEnd = parseTimeInputToDate(col.day, endTimeDraft, { allowMidnightEnd: true });
    if (!nextStart || !nextEnd || nextEnd <= nextStart) return;
    onQueueTimeChange?.(col.dayKey, {
      id: entry.calendarId,
      start: nextStart,
      end: nextEnd
    });
    setIsEditingTime(false);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      className={`vertical-weekly-event${isCompact && !isLocationEditorOpen && !isEditingTime ? " is-compact" : ""}${showEmbeddedMap ? " has-embedded-map" : ""}${isPending ? " is-staged-duplicate" : ""}${isStagingOverflow ? " is-staging-overflow" : ""}${entry.isDragging ? " is-dragging" : ""}${entry.isLocked ? " is-locked" : ""}${isLocationEditorOpen ? " is-location-editing" : ""}${isEditingTime || isEditingTitle ? " is-inline-editing" : ""}`}
      style={{
        top: `${topPx}px`,
        height: `${heightPx}px`,
        left: `calc(${leftPct}% + 3px)`,
        width: `calc(${widthPct}% - 6px)`,
        zIndex: isLocationEditorOpen ? 60 : (isEditingTime || isEditingTitle) ? 50 : entry.isDragging ? 40 : (entry.box.stackZ || 1) + (isPending ? 20 : 0),
        "--block-color": entry.color?.border || "#16a34a"
      }}
      onPointerDown={(event) => {
        if (entry.isLocked && (event.button === 0 || event.pointerType !== "mouse")) {
          triggerLockShimmer();
        }
        if (isInlineEditing) return;
        onBeginInteraction?.(event, entry, col, "move");
      }}
      onClick={(event) => {
        event.stopPropagation();
        if (suppressClickRef.current || entry.isLocked || isInlineEditing) return;
        onSelectDay?.(col.day);
        if (entry.isStaged) {
          onEditActivity?.({
            ...entry.source,
            start: { dateTime: entry.start.toISOString() },
            end: { dateTime: entry.end.toISOString() }
          });
        } else {
          onEditActivity?.(entry.source);
        }
      }}
      onKeyDown={(event) => {
        if (isInlineEditing) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (entry.isLocked) {
            triggerLockShimmer();
            return;
          }
          onSelectDay?.(col.day);
          onEditActivity?.(entry.isStaged
            ? { ...entry.source, start: { dateTime: entry.start.toISOString() }, end: { dateTime: entry.end.toISOString() } }
            : entry.source
          );
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        onContextMenu?.(event, entry);
      }}
      title={`${entry.title} (${formatTime(entry.start, language)}–${formatTime(entry.end, language)})`}
    >
      {entry.isLocked && shimmerKey > 0 && (
        <span
          key={shimmerKey}
          className="activity-day-view-lock-shimmer"
          onAnimationEnd={() => setShimmerKey(0)}
          aria-hidden="true"
        />
      )}
      {!entry.isLocked && !isInlineEditing && (
        <span
          className="vertical-weekly-event-resize-handle is-top"
          aria-hidden="true"
          onPointerDown={(event) => onBeginInteraction?.(event, entry, col, "resize-start")}
        />
      )}

      <span className="activity-day-view-event-time">
        {isEditingTime ? (
          <form
            className="activity-day-view-inline-time-form"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => event.stopPropagation()}
            onSubmit={commitInlineTimeEdit}
          >
            <input
              ref={startTimeInputRef}
              type="time"
              className="activity-day-view-inline-time-input"
              value={startTimeDraft}
              onChange={(event) => setStartTimeDraft(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") {
                  event.preventDefault();
                  setIsEditingTime(false);
                }
              }}
              aria-label="เวลาเริ่ม (เฉพาะครั้งนี้)"
            />
            <span className="activity-day-view-inline-time-sep" aria-hidden="true">–</span>
            <input
              type="time"
              className="activity-day-view-inline-time-input"
              value={endTimeDraft}
              onChange={(event) => setEndTimeDraft(event.target.value)}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") {
                  event.preventDefault();
                  setIsEditingTime(false);
                }
              }}
              aria-label="เวลาจบ (เฉพาะครั้งนี้)"
            />
            <button
              type="submit"
              className="activity-day-view-inline-time-apply"
              aria-label="ยืนยันเวลาใหม่ (รอบันทึก)"
              title="ยืนยันเวลาใหม่ (เฉพาะครั้งนี้)"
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
                  ? "คลิกเพื่อแก้ไขเวลาเริ่ม–จบ (เฉพาะครั้งนี้)"
                  : undefined
            }
          >
            {formatTime(entry.start, language)} – {formatTime(entry.end, language)}
          </span>
        )}

        {isEditingTime ? null : isPending ? (
          <span className="vertical-weekly-event-badge">รอบันทึก</span>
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
                onClick={(event) => onOpenLocationAttach?.(event, entry)}
                aria-label={parsedLocation ? `จัดการพิกัด GPS / สถานที่ (${parsedLocation.label})` : "แนบ GPS / สถานที่"}
                title={parsedLocation ? `แก้ไขสถานที่: ${parsedLocation.label}` : "แนบ GPS / สถานที่"}
              >
                <LocationPinIcon size={11} />
              </button>
            )}
            {canAttachSheet && (
              <button
                type="button"
                className={`activity-day-view-event-sheet-btn${sheets.length > 0 ? " has-sheets" : ""}`}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => onOpenSheetAttach?.(event, entry)}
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
            className={`activity-day-view-event-title vertical-weekly-event-title ${titleSizeClass}${canInlineRename ? " is-editable" : ""}`}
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

        {sheets.length > 0 && (
          <span className="activity-day-view-event-sheets">
            {visibleSheets.map((sheet) => {
              const linkType = detectAttachmentLinkType(sheet.url) || "web";
              const serviceLabel = attachmentLinkServiceLabel(sheet.url);
              const canRemoveThis = Boolean(onRemoveSheet && !entry.isLocked && !sheet.readOnly && !isPending);
              const linkTooltip = sheet.title && sheet.title !== serviceLabel
                ? `เปิด ${serviceLabel}: ${sheet.title}`
                : `เปิด ${sheet.title || serviceLabel}`;
              return (
                <span
                  key={sheet.url}
                  className={`activity-day-view-event-sheet-chip is-${linkType}${canRemoveThis ? " has-remove" : ""}`}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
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
            {extraSheetCount > 0 && (
              <button
                type="button"
                className="activity-day-view-event-sheet-more"
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => onOpenSheetAttach?.(event, entry)}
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
              onSaveLocation={(targetEntry, nextLocation) => (
                onSaveLocation?.(targetEntry?.source || targetEntry, nextLocation)
              )}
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
              title={`เปิด ${parsedLocation.label} ใน Google Maps`}
            >
              <LocationPinIcon size={10} />
              <span>{parsedLocation.label}</span>
            </a>
          )
        )}

        {!isCompact && heightPx >= 76 && !showEmbeddedMap && (
          <span className={`activity-day-view-event-meta${isLongDuration ? " is-long-duration" : ""}`}>
            <span>{durationLabel(durationMins)}</span>
          </span>
        )}
      </span>

      {!entry.isLocked && !isInlineEditing && (
        <span
          className="vertical-weekly-event-resize-handle is-bottom"
          aria-hidden="true"
          onPointerDown={(event) => onBeginInteraction?.(event, entry, col, "resize-end")}
        />
      )}
    </div>
  );
}
