import React, { useEffect, useMemo, useRef, useState } from "react";
import { isSameDay, toDateInputValue } from "../../../shared/lib/date-utils.js";
import {
  ACTIVITY_SERIES_WARN_LIMIT,
  formatActivityDuration,
  formatActivityTimeLabel,
  shouldWarnBeforeSeriesAction
} from "../lib/activity-popup-logic.js";
import { formatSharedActivitySchedule } from "../lib/activity-share-utils.js";

const THAI_WEEKDAYS = ["จ", "อ", "พ", "พฤ", "ศ", "ส", "อา"];
const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

function getWeekDaysForDate(anchorDate) {
  const base = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  const jsDay = base.getDay(); // 0=Sun..6=Sat
  const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(base);
  monday.setDate(base.getDate() + mondayOffset);
  return Array.from({ length: 7 }, (_, index) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + index);
    return {
      date: d,
      dateStr: toDateInputValue(d),
      weekdayLabel: THAI_WEEKDAYS[index],
      dayNumber: d.getDate()
    };
  });
}

function formatThaiShortDate(date) {
  const jsDay = date.getDay();
  const wd = THAI_WEEKDAYS[jsDay === 0 ? 6 : jsDay - 1];
  return `${wd}. ${date.getDate()} ${THAI_MONTHS_SHORT[date.getMonth()]}`;
}

export function ActivityPopupHeader({
  effectiveTitle,
  start,
  end,
  isAllDay,
  effectiveColor,
  locked,
  isReadOnly,
  isRecurring,
  seriesCount,
  tags,
  busy,
  editField,
  setEditField,
  catBtnRef,
  catMenuRef,
  catMenuPos,
  setCatMenuPos,
  computeCategoryMenuPos,
  categories,
  categoryId,
  canEditCategory,
  canEditTitle,
  canEditTime,
  canEditTags,
  draftTitle,
  setDraftTitle,
  draftStartTime,
  setDraftStartTime,
  draftEndTime,
  setDraftEndTime,
  tagText,
  setTagText,
  onAssignCategory,
  onCommitTitle,
  onCommitTime,
  onAddTag,
  onRemoveTag,
  onClose
}) {
  const isOvernight = !isAllDay && !isSameDay(start, end);

  return (
    <div className="aap-head">
      <div className="aap-toprow">
        <div className="aap-badges">
          {locked && <span className="aap-badge aap-badge--lock">🔒 ล็อกอยู่</span>}
          {isRecurring && (
            <span className="aap-badge">
              🔁 ซ้ำ{seriesCount != null ? ` ${seriesCount} ครั้ง` : ""}
            </span>
          )}
        </div>
        <button
          type="button"
          className="aap-close"
          onClick={onClose}
          aria-label="ปิด"
          title="ปิด"
        >
          ✕
        </button>
      </div>

      <div className="aap-titlerow">
        <button
          ref={catBtnRef}
          type="button"
          className="aap-dotbtn"
          data-nav=""
          disabled={!canEditCategory || busy}
          onClick={() => {
            setEditField((current) => {
              const next = current === "cat" ? null : "cat";
              if (next === "cat") setCatMenuPos(computeCategoryMenuPos(catBtnRef.current));
              return next;
            });
          }}
          aria-label="เปลี่ยนหมวดหมู่"
          aria-haspopup="listbox"
          aria-expanded={editField === "cat"}
          title={canEditCategory ? "เปลี่ยนหมวดหมู่" : "หมวดหมู่"}
        >
          <span className="aap-dot" style={{ background: effectiveColor }} />
          {canEditCategory && <span className="aap-dotcaret" aria-hidden="true">▾</span>}
        </button>

        {editField === "cat" && catMenuPos && (
          <div
            ref={catMenuRef}
            className="aap-menu"
            role="listbox"
            aria-label="เลือกหมวดหมู่"
            style={{
              left: `${catMenuPos.left}px`,
              top: catMenuPos.top !== undefined ? `${catMenuPos.top}px` : "auto",
              bottom: catMenuPos.bottom !== undefined ? `${catMenuPos.bottom}px` : "auto",
              minWidth: `${catMenuPos.minWidth}px`,
              maxHeight: `${catMenuPos.maxHeight}px`
            }}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className={`aap-opt${!categoryId ? " is-active" : ""}`}
              role="option"
              aria-selected={!categoryId}
              onClick={() => onAssignCategory(null)}
            >
              <span className="aap-dot" style={{ background: "#cbd5e1" }} />
              <span className="aap-opt-name">ไม่ระบุ</span>
              {!categoryId && <span className="aap-opt-check">✓</span>}
            </button>
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                className={`aap-opt${cat.id === categoryId ? " is-active" : ""}`}
                role="option"
                aria-selected={cat.id === categoryId}
                onClick={() => onAssignCategory(cat.id)}
              >
                <span className="aap-dot" style={{ background: cat.color }} />
                <span className="aap-opt-name">{cat.name}</span>
                {cat.id === categoryId && <span className="aap-opt-check">✓</span>}
              </button>
            ))}
          </div>
        )}

        {editField === "title" && canEditTitle ? (
          <input
            className="aap-titlein"
            type="text"
            autoFocus
            value={draftTitle}
            onChange={(event) => setDraftTitle(event.target.value)}
            onBlur={onCommitTitle}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.blur();
              } else if (event.key === "Escape") {
                event.stopPropagation();
                setDraftTitle(effectiveTitle);
                setEditField(null);
              }
            }}
          />
        ) : (
          <button
            type="button"
            className="aap-title"
            data-nav=""
            disabled={!canEditTitle || busy}
            onClick={() => {
              if (!canEditTitle) return;
              setDraftTitle(effectiveTitle === "(ไม่มีชื่อ)" ? "" : effectiveTitle);
              setEditField("title");
            }}
            title={canEditTitle ? "คลิกเพื่อแก้ไขชื่อกิจกรรม" : effectiveTitle}
          >
            {effectiveTitle}
          </button>
        )}
      </div>

      <div className="aap-time">
        {editField === "time" && canEditTime ? (
          <>
            <input
              className="aap-in"
              type="time"
              autoFocus
              aria-label="เวลาเริ่ม"
              value={draftStartTime}
              onChange={(event) => setDraftStartTime(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onCommitTime();
                }
              }}
            />
            <span>–</span>
            <input
              className="aap-in"
              type="time"
              aria-label="เวลาสิ้นสุด"
              value={draftEndTime}
              onChange={(event) => setDraftEndTime(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onCommitTime();
                }
              }}
            />
            <button
              type="button"
              className="aap-time-ok"
              onClick={onCommitTime}
              aria-label="บันทึกเวลา"
              title="บันทึกเวลา"
            >
              ✓
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className="aap-timebtn"
              data-nav=""
              disabled={!canEditTime || busy}
              onClick={() => canEditTime && setEditField("time")}
              title={canEditTime ? "คลิกเพื่อปรับเวลา" : undefined}
            >
              {formatThaiShortDate(start)} · {isAllDay
                ? "ตลอดวัน"
                : `${formatActivityTimeLabel(start)}–${formatActivityTimeLabel(end)}`}
            </button>
            {!isAllDay && (
              <span className="aap-dur">
                {formatActivityDuration(start, end)}
                {isOvernight ? " · จบวันถัดไป" : ""}
              </span>
            )}
          </>
        )}
      </div>

      {(tags.length > 0 || canEditTags) && (
        <div className="aap-tags">
          {tags.map((tag) => (
            <span className="aap-tag" key={tag}>
              #{tag}
              {canEditTags && !isReadOnly && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRemoveTag(tag)}
                  aria-label={`ลบแท็ก ${tag}`}
                >
                  ✕
                </button>
              )}
            </span>
          ))}
          {canEditTags && !isReadOnly && tags.length < 20 && (
            <input
              className="aap-taginput"
              type="text"
              placeholder="+ แท็ก"
              value={tagText}
              disabled={busy}
              onChange={(event) => setTagText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  onAddTag();
                }
              }}
            />
          )}
        </div>
      )}
    </div>
  );
}

export function ActivityPopupRecurringScope({
  scope,
  setScope,
  seriesCount,
  seriesCountLoading
}) {
  return (
    <div className="aap-scope">
      <div className="aap-seg" role="group" aria-label="ขอบเขตการจัดการกิจกรรมซ้ำ">
        <button
          type="button"
          data-nav=""
          className={scope === "this" ? "on" : ""}
          onClick={() => setScope("this")}
        >
          แค่ครั้งนี้
        </button>
        <button
          type="button"
          data-nav=""
          className={scope === "all" ? "on" : ""}
          onClick={() => setScope("all")}
        >
          ทั้งชุด{seriesCountLoading ? "…" : seriesCount != null ? ` (${seriesCount})` : ""}
        </button>
      </div>
    </div>
  );
}

export function ActivityPopupPrimaryTier({
  start,
  locked,
  busy,
  applyToAll = false,
  weekOpen,
  setWeekOpen,
  moveDate,
  setMoveDate,
  onEdit,
  onDuplicate,
  onMoveToNextDay,
  onMoveToDate
}) {
  const weekDays = useMemo(() => getWeekDaysForDate(start), [start]);
  const currentDateStr = toDateInputValue(start);

  return (
    <div className="aap-tier">
      <div className="aap-icons aap-icons--4">
        <button
          type="button"
          className="aap-act"
          data-nav=""
          disabled={locked || busy}
          onClick={onEdit}
          title={locked ? "ปลดล็อกก่อนแก้ไข" : applyToAll ? "เปิดหน้าต่างแก้ไขกิจกรรมทั้งชุด" : "เปิดหน้าต่างแก้ไขเต็ม"}
        >
          <span className="aap-act-icon">✎</span>
          <span>{applyToAll ? "แก้ไขทั้งชุด" : "แก้ไข"}</span>
        </button>
        <button
          type="button"
          className={`aap-act${weekOpen ? " aap-act--on" : ""}`}
          data-nav=""
          disabled={locked || busy}
          onClick={() => setWeekOpen((open) => !open)}
          aria-expanded={weekOpen}
          title={locked ? "ปลดล็อกก่อนย้ายวัน" : applyToAll ? "เลื่อนวันของกิจกรรมทั้งชุด" : "เลือกวันปลายทาง"}
        >
          <span className="aap-act-icon">📅</span>
          <span>{applyToAll ? "ย้ายทั้งชุด" : "ย้ายวัน"}</span>
        </button>
        <button
          type="button"
          className="aap-act"
          data-nav=""
          disabled={locked || busy}
          onClick={onDuplicate}
          title={locked ? "ปลดล็อกก่อนทำสำเนา" : "ทำสำเนากิจกรรมนี้"}
        >
          <span className="aap-act-icon">⧉</span>
          <span>สำเนา</span>
        </button>
        <button
          type="button"
          className="aap-act"
          data-nav=""
          disabled={locked || busy}
          onClick={onMoveToNextDay}
          title={locked ? "ปลดล็อกก่อนย้ายวัน" : applyToAll ? "เลื่อนทั้งชุดไปข้างหน้า 1 วัน" : "เลื่อนไปวันพรุ่งนี้"}
        >
          <span className="aap-act-icon">→</span>
          <span>{applyToAll ? "+1 วันชุด" : "พรุ่งนี้"}</span>
        </button>
      </div>

      {weekOpen && !locked && (
        <div className="aap-week-wrap">
          <div className="aap-week" role="group" aria-label="เลือกวันในสัปดาห์นี้">
            {weekDays.map((day) => {
              const isCurrent = day.dateStr === currentDateStr;
              return (
                <button
                  key={day.dateStr}
                  type="button"
                  data-nav=""
                  disabled={busy || isCurrent}
                  className={`aap-wk${isCurrent ? " cur" : ""}`}
                  onClick={() => onMoveToDate(day.dateStr)}
                  title={isCurrent ? "วันปัจจุบันของกิจกรรม" : `ย้ายไปวันที่ ${day.dateStr}`}
                >
                  <span>{day.weekdayLabel}</span>
                  <i />
                  <span>{day.dayNumber}</span>
                </button>
              );
            })}
          </div>
          <div className="aap-week-custom">
            <input
              type="date"
              className="aap-in aap-week-date"
              aria-label="เลือกวันอื่น"
              value={moveDate}
              disabled={busy}
              onChange={(event) => setMoveDate(event.target.value)}
            />
            <button
              type="button"
              className="aap-week-go"
              disabled={busy || !moveDate || moveDate === currentDateStr}
              onClick={() => onMoveToDate(moveDate)}
            >
              ย้าย
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ActivityPopupManagementTier({
  locked,
  restrictedToLock,
  busy,
  lockFeedback,
  isRecurring,
  hasSafeGoogleLink,
  googleLink,
  googleLinkLabel = "เปิดใน GCal",
  shareOpen = false,
  shareLoading = false,
  shareRevoking = false,
  shareUrl = "",
  sharePreviewData = null,
  sharePreviewVersion = 0,
  shareCopied = false,
  shareNotice = null,
  shareError = null,
  onToggleShare = null,
  onCopyShareUrl = null,
  onRevokeShare = null,
  onRetryShare = null,
  onToggleLock,
  onArchive,
  onSelectSeriesDrag
}) {
  const [previewImgFailed, setPreviewImgFailed] = useState(false);

  useEffect(() => {
    setPreviewImgFailed(false);
  }, [shareUrl, sharePreviewVersion]);

  const previewOgImageUrl = useMemo(() => {
    if (!shareUrl || !/\/share\/[A-Za-z0-9_-]{8,32}$/.test(shareUrl)) return "";
    return `${shareUrl}/og.png${sharePreviewVersion ? `?v=${encodeURIComponent(String(sharePreviewVersion))}` : ""}`;
  }, [shareUrl, sharePreviewVersion]);

  const previewSchedule = useMemo(
    () => (sharePreviewData ? formatSharedActivitySchedule(sharePreviewData) : null),
    [sharePreviewData]
  );

  const previewHasRecurrence = Array.isArray(sharePreviewData?.recurrence) && sharePreviewData.recurrence.length > 0;
  const previewLinkCount = Array.isArray(sharePreviewData?.links) ? sharePreviewData.links.length : 0;
  const previewHasLocation = Boolean(typeof sharePreviewData?.location === "string" && sharePreviewData.location.trim());
  const previewCategory = sharePreviewData?.category?.name ? sharePreviewData.category : null;
  const hasPreviewBadges = Boolean(previewCategory || previewHasRecurrence || previewLinkCount > 0 || previewHasLocation);
  if (restrictedToLock) {
    return (
      <div className="aap-tier">
        <div className="aap-icons aap-icons--1">
          <button
            type="button"
            className={`aap-act${locked ? " aap-act--unlock" : ""}`}
            data-nav=""
            disabled={busy}
            onClick={onToggleLock}
          >
            <span className={`aap-act-icon${lockFeedback ? " is-lock-feedback" : ""}`}>
              {lockFeedback || (locked ? "🔓" : "🔒")}
            </span>
            <span>{locked ? "ปลดล็อก" : "ล็อก"}</span>
          </button>
        </div>
      </div>
    );
  }

  const showSelectSeries = isRecurring && Boolean(onSelectSeriesDrag);

  return (
    <div className="aap-tier">
      <div className={`aap-icons ${showSelectSeries ? "aap-icons--5" : "aap-icons--4"}`}>
        <button
          type="button"
          className={`aap-act${locked ? " aap-act--unlock" : ""}`}
          data-nav=""
          disabled={busy}
          onClick={onToggleLock}
          title={locked ? "ปลดล็อกกิจกรรม" : "ล็อกกิจกรรมเพื่อป้องกันการแก้ไข"}
        >
          <span className={`aap-act-icon${lockFeedback ? " is-lock-feedback" : ""}`}>
            {lockFeedback || (locked ? "🔓" : "🔒")}
          </span>
          <span>{locked ? "ปลดล็อก" : "ล็อก"}</span>
        </button>

        <button
          type="button"
          className={`aap-act${shareOpen ? " aap-act--on" : ""}`}
          data-nav=""
          disabled={busy || !onToggleShare}
          onClick={onToggleShare || undefined}
          aria-expanded={shareOpen}
          title="สร้างลิงก์แชร์ให้เพื่อนเพิ่มลง Google Calendar โดยไม่ต้องสมัครสมาชิก"
        >
          <span className="aap-act-icon">🔗</span>
          <span>แชร์ลิงก์</span>
        </button>

        <button
          type="button"
          className="aap-act"
          data-nav=""
          disabled={locked || busy || !onArchive}
          onClick={onArchive || undefined}
          title={locked ? "ปลดล็อกก่อนเก็บเข้าคลัง" : "เก็บสำเนาไว้ในคลังกิจกรรม"}
        >
          <span className="aap-act-icon">🗄</span>
          <span>เก็บเข้าคลัง</span>
        </button>

        {hasSafeGoogleLink ? (
          <a
            href={googleLink}
            target="_blank"
            rel="noopener noreferrer"
            className="aap-act aap-act--link"
            data-nav=""
            title={googleLinkLabel === "เพิ่มใน GCal" ? "ส่งกิจกรรมนี้ไปเพิ่มใน Google Calendar" : "เปิดกิจกรรมนี้ใน Google Calendar"}
          >
            <span className="aap-act-icon">↗</span>
            <span>{googleLinkLabel}</span>
          </a>
        ) : (
          <button
            type="button"
            className="aap-act"
            data-nav=""
            disabled
            title="กิจกรรมนี้ไม่มีลิงก์ Google Calendar"
          >
            <span className="aap-act-icon">↗</span>
            <span>เปิดใน GCal</span>
          </button>
        )}

        {showSelectSeries && (
          <button
            type="button"
            className="aap-act"
            data-nav=""
            disabled
            aria-disabled="true"
            onClick={onSelectSeriesDrag}
            title="ปิดใช้งานชั่วคราว"
          >
            <span className="aap-act-icon">✓</span>
            <span>เลือกรายการ</span>
          </button>
        )}
      </div>

      {shareOpen && (
        <div className="aap-share-wrap">
          {shareLoading ? (
            <div className="aap-share-status">กำลังสร้างลิงก์แชร์…</div>
          ) : shareError ? (
            <div className="aap-share-err">
              <span>{shareError}</span>
              {onRetryShare && (
                <button
                  type="button"
                  className="aap-share-btn aap-share-btn--primary"
                  onClick={onRetryShare}
                >
                  ลองใหม่
                </button>
              )}
            </div>
          ) : shareUrl ? (
            <>
              {sharePreviewData && (
                <div className="aap-share-preview-card">
                  {previewOgImageUrl && !previewImgFailed ? (
                    <img
                      src={previewOgImageUrl}
                      alt={`พรีวิวการ์ดแชร์ ${sharePreviewData.summary || ""}`}
                      className="aap-share-preview-img"
                      loading="lazy"
                      onError={() => setPreviewImgFailed(true)}
                    />
                  ) : (
                    <div className="aap-share-preview-fallback">
                      <div className="aap-share-preview-kicker">T.i.M.E.S. · SHARED ACTIVITY</div>
                      <div className="aap-share-preview-title">
                        {sharePreviewData.summary || "กิจกรรมที่แชร์"}
                      </div>
                      {previewSchedule?.dateText && (
                        <div className="aap-share-preview-time">
                          📅 {previewSchedule.dateText}
                          {previewSchedule.timeText ? ` · ${previewSchedule.timeText}` : ""}
                        </div>
                      )}
                      {sharePreviewData.description && (
                        <div className="aap-share-preview-desc">{sharePreviewData.description}</div>
                      )}
                    </div>
                  )}
                  {hasPreviewBadges && (
                    <div className="aap-share-badges" aria-label="ป้ายข้อมูลที่แชร์">
                      {previewCategory && (
                        <span
                          className="aap-share-badge aap-share-badge--cat"
                          style={{ borderColor: previewCategory.color || "#2f5bd8" }}
                        >
                          <span
                            className="aap-share-badge-dot"
                            style={{ background: previewCategory.color || "#2f5bd8" }}
                            aria-hidden="true"
                          />
                          <span>{previewCategory.name}</span>
                        </span>
                      )}
                      {previewHasRecurrence && (
                        <span className="aap-share-badge aap-share-badge--repeat">กิจกรรมทำซ้ำ</span>
                      )}
                      {previewLinkCount > 0 && (
                        <span className="aap-share-badge aap-share-badge--link">
                          แนบลิ้งค์{previewLinkCount > 1 ? ` (${previewLinkCount})` : ""}
                        </span>
                      )}
                      {previewHasLocation && (
                        <span className="aap-share-badge aap-share-badge--loc">แนบโลเคชั่น</span>
                      )}
                    </div>
                  )}
                </div>
              )}
              <div className="aap-share-row">
                <input
                  type="text"
                  readOnly
                  value={shareUrl}
                  aria-label="ลิงก์แชร์กิจกรรม"
                  className="aap-in aap-share-input"
                  onFocus={(event) => event.target.select()}
                />
                <button
                  type="button"
                  className="aap-share-btn aap-share-btn--primary"
                  onClick={onCopyShareUrl || undefined}
                >
                  {shareCopied ? "คัดลอกแล้ว ✓" : "คัดลอก"}
                </button>
              </div>
              <div className="aap-share-links">
                <a
                  href={shareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="aap-share-link"
                >
                  เปิดหน้าพรีวิว ↗
                </a>
                {onRevokeShare && (
                  <button
                    type="button"
                    className="aap-share-revoke"
                    disabled={shareRevoking}
                    onClick={onRevokeShare}
                  >
                    {shareRevoking ? "กำลังยกเลิก…" : "ยกเลิกการแชร์"}
                  </button>
                )}
              </div>
              <div className="aap-share-hint">
                เพื่อนเปิดลิงก์แล้วเพิ่มลง Google Calendar ได้ทันทีโดยไม่ต้องสมัครสมาชิก (แชร์ชื่อ วัน-เวลา หมวดหมู่ สถานที่ ลิ้งค์แนบ และรายละเอียด)
              </div>
            </>
          ) : (
            <div className="aap-share-revoked">
              <span>{shareNotice || "ยกเลิกการแชร์แล้ว"}</span>
              {onRetryShare && (
                <button
                  type="button"
                  className="aap-share-btn aap-share-btn--primary"
                  onClick={onRetryShare}
                >
                  สร้างลิงก์ใหม่
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ActivityPopupDangerZone({
  locked,
  busy,
  applyToAll,
  seriesCount,
  onDelete
}) {
  const [holding, setHolding] = useState(false);
  const [armed, setArmed] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    setArmed(false);
    setHolding(false);
    clearTimeout(timerRef.current);
  }, [applyToAll, locked]);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  const startHold = () => {
    if (locked || busy) return;
    setArmed(false);
    setHolding(true);
    clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      setHolding(false);
      onDelete();
    }, 700);
  };

  const cancelHold = () => {
    clearTimeout(timerRef.current);
    setHolding(false);
  };

  const handleKeyDown = (event) => {
    if (locked || busy) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (armed) {
        setArmed(false);
        onDelete();
      } else {
        setArmed(true);
      }
    }
  };

  const showSeriesWarning = applyToAll && shouldWarnBeforeSeriesAction(seriesCount);

  return (
    <div className="aap-tier aap-tier--danger">
      {showSeriesWarning && (
        <div className="aap-note aap-note--inline">
          ⚠ {seriesCount != null
            ? `ชุดนี้มี ${seriesCount} ครั้ง การลบจะซิงก์ไปลบใน Google Calendar ทั้งหมด`
            : `ชุดนี้อาจมีมากกว่า ${ACTIVITY_SERIES_WARN_LIMIT} ครั้ง การลบจะซิงก์ไปลบใน Google Calendar ทั้งหมด`}
        </div>
      )}
      <button
        type="button"
        className={`aap-del${holding ? " hold" : ""}`}
        data-nav=""
        disabled={locked || busy}
        onPointerDown={startHold}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onKeyDown={handleKeyDown}
        onBlur={() => setArmed(false)}
      >
        <i className="aap-fill" aria-hidden="true" />
        <span>
          🗑 {armed
            ? "กด Enter อีกครั้งเพื่อลบ"
            : applyToAll
              ? `ลบทั้งชุด${seriesCount != null ? ` ${seriesCount} ครั้ง` : ""}`
              : "ลบกิจกรรม"}
        </span>
      </button>
      {!locked && (
        <div className="aap-tiny">กดค้างเพื่อลบ หรือกด Enter สองครั้ง</div>
      )}
    </div>
  );
}
