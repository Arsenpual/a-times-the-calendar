import React from "react";
import { createPortal } from "react-dom";
import ActivityModalTimeline from "./activity-modal-timeline.jsx";

const POP_FALLBACK_TOP = 112;
const POP_EDGE_MARGIN = 12;
const POP_MAX_WIDTH = 440;

export function getFullscreenPortalTarget() {
  if (typeof document === "undefined") return null;
  const target = document.fullscreenElement || document.webkitFullscreenElement || null;
  if (!target || target === document.documentElement || target === document.body) return null;
  return target.isConnected ? target : null;
}

export function computeAddButtonPopAnchor(portalTarget) {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return { top: POP_FALLBACK_TOP, right: 16 };
  }
  const viewportW = window.innerWidth || 1280;
  const viewportH = window.innerHeight || 720;
  const popWidth = Math.min(POP_MAX_WIDTH, viewportW - POP_EDGE_MARGIN * 2);
  const scope = portalTarget && portalTarget.isConnected ? portalTarget : document;
  const candidates = scope.querySelectorAll(".activity-day-view-add-btn, .week-spine-view-add-btn");
  let anchorRect = null;
  for (const el of candidates) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < viewportH) {
      anchorRect = rect;
      break;
    }
  }
  if (!anchorRect) {
    return { top: POP_FALLBACK_TOP, right: 16 };
  }
  const top = Math.max(
    POP_EDGE_MARGIN,
    Math.min(Math.round(anchorRect.bottom + 8), Math.max(POP_EDGE_MARGIN, viewportH - 220))
  );
  const desiredRight = Math.max(POP_EDGE_MARGIN, Math.round(viewportW - anchorRect.right));
  const maxRight = Math.max(POP_EDGE_MARGIN, viewportW - popWidth - POP_EDGE_MARGIN);
  const right = Math.min(desiredRight, maxRight);
  return { top, right };
}

export function computeCategoryMenuPosition(triggerEl) {
  if (!triggerEl || typeof window === "undefined") return null;
  const rect = triggerEl.getBoundingClientRect();
  const viewportW = window.innerWidth || 1280;
  const viewportH = window.innerHeight || 720;
  const margin = 12;
  const minWidth = Math.min(Math.max(256, Math.round(rect.width)), viewportW - margin * 2);
  const left = Math.max(margin, Math.min(Math.round(rect.left), viewportW - minWidth - margin));
  const spaceBelow = viewportH - (rect.bottom + 6) - margin;
  const spaceAbove = rect.top - 6 - margin;
  const openAbove = spaceBelow < 220 && spaceAbove > spaceBelow;
  if (openAbove) {
    return {
      left,
      bottom: Math.max(margin, Math.round(viewportH - rect.top + 6)),
      minWidth,
      maxHeight: Math.min(360, Math.max(160, Math.floor(spaceAbove)))
    };
  }
  return {
    left,
    top: Math.max(margin, Math.round(rect.bottom + 6)),
    minWidth,
    maxHeight: Math.min(360, Math.max(160, Math.floor(spaceBelow)))
  };
}

export default function ActivityModalShell({
  isFull,
  onClose,
  popAnchor,
  isEditing,
  formBody,
  isSeries,
  isSingleOccurrenceEdit,
  onEditSeries,
  switchingToSeries,
  saving,
  handleSwitchToSeriesEdit,
  onSyncGoogleCalendar,
  googleCalendarSyncing,
  setViewMode,
  quickParsed,
  title,
  startMinutes,
  endMinutes,
  isOvernight,
  selectedCategory,
  dayBusyBlocks,
  handleTimelineChange,
  handleDeleteClick,
  isReadOnlySharedPreview,
  confirmingDelete,
  initialActivity,
  setConfirmingDelete,
  categoryDropdownOpen,
  categoryMenuPos,
  categoryMenuRef,
  categoryId,
  setCategoryId,
  setCategoryDropdownOpen,
  categories,
  confirmDeleteCategoryId,
  setConfirmDeleteCategoryId,
  onUpdateCategoryColor,
  handleUpdateColor,
  onDeleteCategory,
  deletingCategoryId,
  handleDeleteCategoryClick,
  onCreateCategory,
  setCreatingCategory,
  setCategoryError,
  fullscreenTarget
}) {
  const modalContent = (
    <div
      className={`aah-modal-root${isFull ? " is-full" : " is-pop"}`}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className={`aah-veil${isFull ? " aah-veil--dim" : ""}`}
        onClick={(event) => {
          event.stopPropagation();
          onClose();
        }}
      />

      {!isFull ? (
        <div
          className="aah-pop"
          style={{
            "--aah-pop-top": `${popAnchor.top}px`,
            "--aah-pop-right": `${popAnchor.right}px`
          }}
          role="dialog"
          aria-modal="true"
          aria-label={isEditing ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}
          onClick={(event) => event.stopPropagation()}
        >
          {formBody}
        </div>
      ) : (
        <div
          className="aah-drawer"
          role="dialog"
          aria-modal="true"
          aria-label={isEditing ? "แก้ไขกิจกรรม" : "เพิ่มกิจกรรม"}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="aah-dhead">
            <div className="aah-dhead-title">
              <h2>
                {isSeries && isEditing
                  ? "แก้ไขกิจกรรมทั้งชุด"
                  : isEditing
                    ? "แก้ไขกิจกรรม"
                    : "เพิ่มกิจกรรม"}
              </h2>
              {isSeries && isEditing && (
                <span className="aah-series-pill">🔁 ทั้งชุด</span>
              )}
              {isSingleOccurrenceEdit && onEditSeries && (
                <button
                  type="button"
                  className="aah-scope-switch-btn aah-scope-switch-btn--head"
                  disabled={switchingToSeries || saving}
                  onClick={handleSwitchToSeriesEdit}
                >
                  {switchingToSeries ? "กำลังโหลด…" : "🔁 แก้ไขทั้งชุด"}
                </button>
              )}
            </div>
            <div className="aah-dhead-actions">
              {onSyncGoogleCalendar && (
                <button
                  type="button"
                  className="header-google-calendar-sync-btn"
                  onClick={onSyncGoogleCalendar}
                  disabled={googleCalendarSyncing}
                  aria-busy={googleCalendarSyncing}
                  aria-label={googleCalendarSyncing ? "กำลังซิงค์ Google Calendar" : "ซิงค์ Google Calendar"}
                  title="ดึงกิจกรรมสัปดาห์นี้"
                >
                  <img src={`${import.meta.env.BASE_URL}logo/google-calendar.svg`} alt="" />
                  <span>{googleCalendarSyncing ? "กำลังซิงค์" : "Sync"}</span>
                </button>
              )}
              <button type="button" className="aah-link" onClick={() => setViewMode("pop")}>
                ⤡ ย่อ
              </button>
              <button type="button" className="aah-close" onClick={onClose} aria-label="ปิด">
                ✕
              </button>
            </div>
          </div>

          <div className="aah-dbody">
            <div className="aah-dleft">{formBody}</div>
            <div className="aah-dright">
              <h3>ลากบล็อกเพื่อกำหนดเวลา · ลากขอบล่างเพื่อยืด</h3>
              <ActivityModalTimeline
                title={quickParsed.title || title}
                startMin={startMinutes}
                endMin={endMinutes}
                overnight={isOvernight}
                color={selectedCategory?.color || "#2f5bd8"}
                busyBlocks={dayBusyBlocks}
                onChangeTimes={handleTimelineChange}
              />
            </div>
          </div>

          <div className="aah-dfoot">
            {isEditing && (
              <div className="aah-dfoot-left">
                <button
                  type="button"
                  className="aah-danger-btn"
                  onClick={handleDeleteClick}
                  disabled={saving || switchingToSeries || isReadOnlySharedPreview}
                >
                  {confirmingDelete
                    ? isSeries
                      ? "กดอีกครั้งเพื่อยืนยันลบทั้งชุด"
                      : "กดอีกครั้งเพื่อยืนยันการลบ"
                    : isSeries
                      ? "ลบทั้งชุด"
                      : initialActivity?.recurringEventId
                        ? "ลบครั้งนี้"
                        : "ลบกิจกรรม"}
                </button>
                {confirmingDelete && (
                  <button
                    type="button"
                    className="aah-ghost aah-btn-sm"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={saving || switchingToSeries}
                  >
                    ไม่ลบ
                  </button>
                )}
              </div>
            )}
            <div className="aah-dfoot-right">
              <button type="button" className="aah-ghost" onClick={onClose} disabled={saving || switchingToSeries}>
                {isReadOnlySharedPreview ? "ปิด" : "ยกเลิก"}
              </button>
              <button
                type="submit"
                form="activity-hybrid-form"
                className="aah-primary"
                disabled={saving || switchingToSeries || isReadOnlySharedPreview}
              >
                {saving
                  ? "กำลังบันทึก…"
                  : isSeries && isEditing
                    ? "บันทึกการแก้ไขทั้งชุด"
                    : isEditing
                      ? "บันทึกการแก้ไข"
                      : "บันทึกลง Google Calendar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {categoryDropdownOpen && categoryMenuPos && (
        <div
          ref={categoryMenuRef}
          className="aah-menu"
          role="listbox"
          aria-label="รายการหมวดหมู่"
          style={{
            left: `${categoryMenuPos.left}px`,
            top: categoryMenuPos.top !== undefined ? `${categoryMenuPos.top}px` : "auto",
            bottom: categoryMenuPos.bottom !== undefined ? `${categoryMenuPos.bottom}px` : "auto",
            minWidth: `${categoryMenuPos.minWidth}px`,
            maxHeight: `${categoryMenuPos.maxHeight}px`
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <div
            className={`aah-opt${categoryId === "" ? " is-active" : ""}`}
            role="option"
            aria-selected={categoryId === ""}
            onClick={() => {
              setCategoryId("");
              setCategoryDropdownOpen(false);
            }}
          >
            <span className="aah-dot" style={{ background: "#cbd5e1" }} />
            <span className="aah-opt-name">ไม่ระบุ</span>
          </div>

          {categories.map((cat) => {
            const isConfirming = confirmDeleteCategoryId === cat.id;
            return (
              <div
                className={`aah-opt${categoryId === cat.id ? " is-active" : ""}`}
                key={cat.id}
                role="option"
                aria-selected={categoryId === cat.id}
                onClick={() => {
                  setCategoryId(cat.id);
                  setCategoryDropdownOpen(false);
                  setConfirmDeleteCategoryId(null);
                }}
              >
                {onUpdateCategoryColor ? (
                  <input
                    type="color"
                    className="aah-color-input"
                    value={cat.color}
                    aria-label={`เปลี่ยนสีหมวดหมู่ ${cat.name}`}
                    title="เปลี่ยนสีหมวดหมู่"
                    onClick={(event) => event.stopPropagation()}
                    onChange={(event) => handleUpdateColor(cat.id, event.target.value)}
                  />
                ) : (
                  <span className="aah-dot" style={{ background: cat.color }} />
                )}
                <span className="aah-opt-name">{cat.name}</span>
                {onDeleteCategory && (
                  <button
                    type="button"
                    className={`aah-del${isConfirming ? " is-confirm" : ""}`}
                    disabled={deletingCategoryId === cat.id}
                    aria-label={isConfirming ? `ยืนยันลบหมวดหมู่ ${cat.name}` : `ลบหมวดหมู่ ${cat.name}`}
                    title={isConfirming ? "กดอีกครั้งเพื่อยืนยันการลบ" : `ลบหมวดหมู่ "${cat.name}"`}
                    onClick={(event) => handleDeleteCategoryClick(event, cat)}
                  >
                    {deletingCategoryId === cat.id ? "…" : isConfirming ? "ลบ?" : "🗑"}
                  </button>
                )}
              </div>
            );
          })}

          {onCreateCategory && (
            <button
              type="button"
              className="aah-opt aah-opt-create"
              onClick={() => {
                setCreatingCategory(true);
                setCategoryError(null);
                setCategoryDropdownOpen(false);
              }}
            >
              + สร้างหมวดหมู่ใหม่
            </button>
          )}
        </div>
      )}
    </div>
  );

  return fullscreenTarget && fullscreenTarget.isConnected
    ? createPortal(modalContent, fullscreenTarget)
    : modalContent;
}
