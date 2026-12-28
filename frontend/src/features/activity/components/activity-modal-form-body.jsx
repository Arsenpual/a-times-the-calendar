import React from "react";
import { isReminderModeSuggestedError } from "../../../domains/schedule/timeline-layout.js";
import ActivitySheetField from "./activity-sheet-field.jsx";
import {
  ActivityModalCategoryCreator,
  ActivityModalRepeatAndBufferSections
} from "./activity-modal-sections.jsx";

const TAGS_MAX_COUNT = 20;

export default function ActivityModalFormBody({
  isFull,
  closeField,
  isReadOnlySharedPreview,
  handleFormSubmit,
  onImportSharedToLocal,
  onClose,
  initialWarning,
  title,
  setTitle,
  handleQuickEnter,
  quickParsed,
  startMissing,
  date,
  handleDateChange,
  startTime,
  handleStartTimeChange,
  endMissing,
  endTime,
  handleEndTimeChange,
  isMultiDay,
  endDate,
  setEndDate,
  setRemainingRequiredFields,
  categoryFieldRef,
  setCategoryDropdownOpen,
  setCategoryMenuPos,
  computeCategoryMenuPosition,
  setConfirmDeleteCategoryId,
  categoryDropdownOpen,
  selectedCategory,
  creatingCategory,
  setCreatingCategory,
  setCategoryError,
  newCategoryName,
  setNewCategoryName,
  handleCreateCategory,
  newCategoryColor,
  setNewCategoryColor,
  categoryError,
  categorySaving,
  isOvernight,
  liveClash,
  showField,
  tags,
  removeTag,
  tagDraft,
  addTagValue,
  setTagDraft,
  handleTagInputKeyDown,
  recurrenceEditable,
  isSingleOccurrenceEdit,
  onEditSeries,
  switchingToSeries,
  saving,
  handleSwitchToSeriesEdit,
  isSeries,
  isEditing,
  repeat,
  wasUnlimitedRepeat,
  activeRepeatKey,
  selectRepeatPreset,
  toggleWeekday,
  setDailyOnOff,
  updateRepeat,
  repeatMaximumUntil,
  isBufferMuted,
  bufferBeforeMinutes,
  setBufferBeforeMinutes,
  bufferAfterMinutes,
  setBufferAfterMinutes,
  startMinutes,
  sheets,
  setSheets,
  sheetUrlDraft,
  setSheetUrlDraft,
  sheetTitleDraft,
  setSheetTitleDraft,
  notes,
  setNotes,
  shown,
  openField,
  formError,
  liveScheduleViolationMessage,
  onSwitchToReminderMode,
  setViewMode,
  onSyncGoogleCalendar,
  googleCalendarSyncing,
  handleDeleteClick,
  confirmingDelete,
  initialActivity
}) {
  const wrapField = (key, label, body) => (
    <div className="aah-field">
      <div className="aah-fieldhead">
        <span>{label}</span>
        {!isFull && (
          <button type="button" onClick={() => closeField(key)} aria-label={`ซ่อน ${label}`}>
            ✕
          </button>
        )}
      </div>
      {body}
    </div>
  );

  const formBody = (
    <form id="activity-hybrid-form" onSubmit={(event) => {
      if (isReadOnlySharedPreview) {
        event.preventDefault();
        return;
      }
      handleFormSubmit(event);
    }} className={`aah-form${isFull ? " aah-form--full" : ""}`}>
      {isReadOnlySharedPreview && (
        <div
          className="aah-note aah-note--warn"
          role="alert"
          style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}
        >
          <span>💾 กิจกรรมที่แชร์นี้ยังไม่ได้บันทึกลงอุปกรณ์ — กรุณากดบันทึกลงไทม์ไลน์ก่อน เพื่อแก้ไขกิจกรรมต่อ</span>
          {onImportSharedToLocal && (
            <button
              type="button"
              className="aah-primary"
              style={{ padding: "5px 10px", fontSize: "12px", minHeight: "unset" }}
              onClick={async () => {
                const saved = await onImportSharedToLocal();
                if (saved !== false) onClose();
              }}
            >
              บันทึกลงไทม์ไลน์
            </button>
          )}
        </div>
      )}

      {initialWarning && (
        <div className="aah-note aah-note--warn" role="alert">
          <strong>ต้องกรอกข้อมูลเพิ่มเติม:</strong> {initialWarning}
        </div>
      )}

      <fieldset
        disabled={isReadOnlySharedPreview}
        style={{ border: 0, margin: 0, padding: 0, minWidth: 0, display: "contents" }}
      >
      <input
        className="aah-titlein"
        type="text"
        autoFocus
        value={title}
        placeholder="ชื่อกิจกรรม เช่น ประชุมทีม 10-11 #งาน"
        onChange={(event) => setTitle(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            handleQuickEnter();
          }
        }}
      />

      {(quickParsed.tags.length > 0 || quickParsed.time) && (
        <div className="aah-note">
          ⚡ กด Enter เพื่อบันทึกทันที
          {quickParsed.time ? ` · ${quickParsed.time.startTime}–${quickParsed.time.endTime}` : ""}
          {quickParsed.tags.length ? ` · ${quickParsed.tags.map((t) => `#${t}`).join(" ")}` : ""}
        </div>
      )}

      <div className="aah-row">
        <input
          className={`aah-in aah-date-in${startMissing ? " is-missing" : ""}`}
          type="date"
          aria-label="วันที่"
          value={date}
          onChange={(event) => handleDateChange(event.target.value)}
          required
        />
        <input
          className={`aah-in aah-time-in${startMissing ? " is-missing" : ""}`}
          type="time"
          aria-label="เวลาเริ่ม"
          value={startTime}
          onChange={(event) => handleStartTimeChange(event.target.value)}
          required
        />
        <span className="aah-dash">–</span>
        <input
          className={`aah-in aah-time-in${endMissing ? " is-missing" : ""}`}
          type="time"
          aria-label="เวลาสิ้นสุด"
          value={endTime}
          onChange={(event) => handleEndTimeChange(event.target.value)}
          required
        />
        {isMultiDay && (
          <input
            className={`aah-in aah-date-in${endMissing ? " is-missing" : ""}`}
            type="date"
            aria-label="วันที่สิ้นสุด"
            value={endDate}
            min={date || undefined}
            onChange={(event) => {
              setEndDate(event.target.value);
              setRemainingRequiredFields((prev) => prev.filter((f) => f !== "end"));
            }}
            required
          />
        )}

        <div className="aah-cat" ref={categoryFieldRef}>
          <button
            type="button"
            className="aah-in aah-catbtn"
            onClick={() => {
              setCategoryDropdownOpen((openState) => {
                const nextOpen = !openState;
                if (nextOpen) {
                  setCategoryMenuPos(computeCategoryMenuPosition(categoryFieldRef.current));
                }
                return nextOpen;
              });
              setConfirmDeleteCategoryId(null);
            }}
            aria-haspopup="listbox"
            aria-expanded={categoryDropdownOpen}
            aria-label="หมวดหมู่"
          >
            <span
              className="aah-dot"
              style={{ background: selectedCategory?.color || "#9aa5b4" }}
            />
            <span className="aah-catlabel">{selectedCategory ? selectedCategory.name : "ไม่ระบุ"}</span>
            <span className="aah-caret">▾</span>
          </button>
        </div>
      </div>

      <ActivityModalCategoryCreator
        creatingCategory={creatingCategory}
        setCreatingCategory={setCreatingCategory}
        setCategoryError={setCategoryError}
        newCategoryName={newCategoryName}
        setNewCategoryName={setNewCategoryName}
        handleCreateCategory={handleCreateCategory}
        newCategoryColor={newCategoryColor}
        setNewCategoryColor={setNewCategoryColor}
        categoryError={categoryError}
        categorySaving={categorySaving}
      />

      {!creatingCategory && categoryError && (
        <div className="aah-note aah-note--error" role="alert">{categoryError}</div>
      )}

      {isOvernight && (
        <div className="aah-note">
          🌙 {isMultiDay ? `จบวันที่ ${endDate} เวลา ${endTime}` : `จบวันถัดไป ${endTime}`}
        </div>
      )}

      {liveClash && (
        <div className="aah-note aah-note--warn">
          ⚠ ซ้อนกับ &ldquo;{liveClash.title}&rdquo; {liveClash.actualStartTime}–{liveClash.actualEndTime}
        </div>
      )}

      {showField("tag") && wrapField("tag", `Tag (${tags.length}/${TAGS_MAX_COUNT})`, (
        <div className="aah-tags">
          {tags.map((tag) => (
            <span className="aah-tag" key={tag}>
              #{tag}
              <button type="button" onClick={() => removeTag(tag)} aria-label={`ลบ tag ${tag}`}>
                ✕
              </button>
            </span>
          ))}
          <input
            type="text"
            className="aah-taginput"
            placeholder={tags.length >= TAGS_MAX_COUNT ? "ครบจำนวน tag สูงสุดแล้ว" : "พิมพ์แล้วกด Enter หรือ ,"}
            value={tagDraft}
            disabled={tags.length >= TAGS_MAX_COUNT}
            onChange={(event) => {
              const val = event.target.value;
              if (val.endsWith(",")) {
                addTagValue(val.slice(0, -1));
              } else {
                setTagDraft(val);
              }
            }}
            onKeyDown={handleTagInputKeyDown}
            onBlur={() => {
              if (tagDraft.trim()) addTagValue(tagDraft);
            }}
          />
        </div>
      ))}

      <ActivityModalRepeatAndBufferSections
        showField={showField}
        wrapField={wrapField}
        recurrenceEditable={recurrenceEditable}
        isSingleOccurrenceEdit={isSingleOccurrenceEdit}
        onEditSeries={onEditSeries}
        switchingToSeries={switchingToSeries}
        saving={saving}
        handleSwitchToSeriesEdit={handleSwitchToSeriesEdit}
        isSeries={isSeries}
        isEditing={isEditing}
        repeat={repeat}
        date={date}
        startTime={startTime}
        wasUnlimitedRepeat={wasUnlimitedRepeat}
        activeRepeatKey={activeRepeatKey}
        selectRepeatPreset={selectRepeatPreset}
        toggleWeekday={toggleWeekday}
        setDailyOnOff={setDailyOnOff}
        updateRepeat={updateRepeat}
        repeatMaximumUntil={repeatMaximumUntil}
        isBufferMuted={isBufferMuted}
        bufferBeforeMinutes={bufferBeforeMinutes}
        setBufferBeforeMinutes={setBufferBeforeMinutes}
        bufferAfterMinutes={bufferAfterMinutes}
        setBufferAfterMinutes={setBufferAfterMinutes}
        startMinutes={startMinutes}
      />

      {showField("sheet") && wrapField("sheet", "แนบลิ้งค์", (
        <div className="aah-sheet-wrap">
          <ActivitySheetField
            sheets={sheets}
            setSheets={setSheets}
            sheetUrlDraft={sheetUrlDraft}
            setSheetUrlDraft={setSheetUrlDraft}
            sheetTitleDraft={sheetTitleDraft}
            setSheetTitleDraft={setSheetTitleDraft}
          />
        </div>
      ))}

      {showField("memo") && wrapField("memo", "โน้ต", (
        <textarea
          className="aah-in aah-textarea"
          rows={isFull ? 4 : 2}
          placeholder="รายละเอียดเพิ่มเติม เช่น ลิงก์ประชุม, สิ่งที่ต้องเตรียม..."
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      ))}

      {!isFull && (
        <div className="aah-addrow">
          {!shown.tag && (
            <button type="button" className="aah-addchip" onClick={() => openField("tag")}>
              + Tag
            </button>
          )}
          {!shown.repeat && (
            <button type="button" className="aah-addchip" onClick={() => openField("repeat")}>
              + ทำซ้ำ
            </button>
          )}
          {!shown.buffer && (
            <button
              type="button"
              className="aah-addchip"
              disabled={isBufferMuted}
              aria-disabled={isBufferMuted || undefined}
              style={isBufferMuted ? { opacity: 0.42, cursor: "not-allowed" } : undefined}
              title={isBufferMuted ? "Buffer ใช้งานร่วมกับ Reminder Mode — ต้องเข้าสู่ระบบก่อน" : undefined}
              onClick={() => openField("buffer")}
            >
              + Buffer
            </button>
          )}
          {!shown.sheet && (
            <button type="button" className="aah-addchip" onClick={() => openField("sheet")}>
              + แนบลิ้งค์
            </button>
          )}
          {!shown.memo && (
            <button type="button" className="aah-addchip" onClick={() => openField("memo")}>
              + โน้ต
            </button>
          )}
        </div>
      )}

      {(formError || liveScheduleViolationMessage) && (
        <div className="aah-note aah-note--error" role="alert">
          <p className="aah-error-text">{formError || liveScheduleViolationMessage}</p>
          {onSwitchToReminderMode && isReminderModeSuggestedError(formError || liveScheduleViolationMessage) && (
            <button
              type="button"
              className="modal-error-action"
              onClick={() => {
                if (typeof document !== "undefined" && document.fullscreenElement) {
                  document.exitFullscreen?.().catch(() => {});
                }
                onClose();
                onSwitchToReminderMode();
              }}
            >
              ไปที่ Reminder Mode
            </button>
          )}
        </div>
      )}

      </fieldset>

      {!isFull && (
        <div className="aah-acts">
          <div className="aah-acts-left">
            <button type="button" className="aah-link" onClick={() => setViewMode("full")}>
              ⤢ ขยาย + ไทม์ไลน์
            </button>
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
            {isEditing && (
              <button
                type="button"
                className="aah-danger-link"
                onClick={handleDeleteClick}
                disabled={saving || switchingToSeries || isReadOnlySharedPreview}
              >
                {confirmingDelete
                  ? "ยืนยันลบ?"
                  : isSeries
                    ? "ลบทั้งชุด"
                    : initialActivity?.recurringEventId
                      ? "ลบครั้งนี้"
                      : "ลบ"}
              </button>
            )}
          </div>
          <div className="aah-row">
            <button type="button" className="aah-ghost" onClick={onClose} disabled={saving || switchingToSeries}>
              {isReadOnlySharedPreview ? "ปิด" : "ยกเลิก"}
            </button>
            <button type="submit" className="aah-primary" disabled={saving || switchingToSeries || isReadOnlySharedPreview}>
              {saving ? "กำลังบันทึก…" : isSeries && isEditing ? "บันทึกทั้งชุด" : "บันทึก"}
            </button>
          </div>
        </div>
      )}
    </form>
  );

  return formBody;
}
