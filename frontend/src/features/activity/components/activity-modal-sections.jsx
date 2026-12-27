import React from "react";
import {
  toDateInputValue,
  toTimeInputValue,
  combineDateAndTime
} from "../../../shared/lib/date-utils.js";
import {
  describeRepeat,
  countRepeatOccurrences,
  expandRepeatOccurrences,
  resolveDailyOnOff,
  RRULE_WEEKDAYS,
  MAX_REPEAT_OCCURRENCES,
  MIN_REPEAT_OCCURRENCES,
  MAX_DAILY_ON_OFF_DAYS,
  MAX_DAILY_OFF_DAYS
} from "../lib/rrule-utils.js";
import { minutesToTime } from "../lib/quick-activity-parser.js";
import {
  combineBufferDuration,
  formatBufferDuration,
  MAX_ACTIVITY_BUFFER_DAYS,
  splitBufferMinutes
} from "../../../domains/schedule/activity-buffer.js";

const MAX_REPEAT_COUNT = MAX_REPEAT_OCCURRENCES;
const WEEKDAY_SHORT = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

export const CATEGORY_COLOR_SWATCHES = [
  "#1557B0", "#0B6B33", "#B71C1C", "#F29900", "#6A1B9A",
  "#D84315", "#0277BD", "#237B4B", "#C0392B", "#303F9F",
  "#00838F", "#AD1457", "#5D4037", "#424242", "#7CB342"
];

export function ActivityModalCategoryCreator({
  creatingCategory,
  setCreatingCategory,
  setCategoryError,
  newCategoryName,
  setNewCategoryName,
  handleCreateCategory,
  newCategoryColor,
  setNewCategoryColor,
  categoryError,
  categorySaving
}) {
  return (
    <>
      {creatingCategory && (
        <div className="aah-field aah-new-cat">
          <div className="aah-fieldhead">
            <span>สร้างหมวดหมู่ใหม่</span>
            <button
              type="button"
              onClick={() => {
                setCreatingCategory(false);
                setCategoryError(null);
              }}
              aria-label="ปิดฟอร์มสร้างหมวดหมู่"
            >
              ✕
            </button>
          </div>
          <input
            type="text"
            className="aah-in"
            value={newCategoryName}
            onChange={(event) => setNewCategoryName(event.target.value)}
            placeholder="ชื่อหมวดหมู่ เช่น งานอดิเรก"
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                handleCreateCategory();
              }
            }}
            autoFocus
          />
          <div className="category-color-swatch-row">
            {CATEGORY_COLOR_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                className={`color-dot${newCategoryColor === hex ? " is-selected" : ""}`}
                style={{ background: hex, color: hex }}
                onClick={() => setNewCategoryColor(hex)}
                title={hex}
                aria-label={`เลือกสี ${hex}`}
              />
            ))}
            <label className="category-custom-color" title="เลือกสีเอง">
              <input
                type="color"
                value={newCategoryColor}
                onChange={(event) => setNewCategoryColor(event.target.value)}
              />
            </label>
          </div>
          {categoryError && <div className="aah-note aah-note--error">{categoryError}</div>}
          <div className="aah-new-cat-actions">
            <button
              type="button"
              className="aah-ghost aah-btn-sm"
              onClick={() => {
                setCreatingCategory(false);
                setCategoryError(null);
              }}
              disabled={categorySaving}
            >
              ยกเลิก
            </button>
            <button
              type="button"
              className="aah-primary aah-btn-sm"
              onClick={handleCreateCategory}
              disabled={categorySaving}
            >
              {categorySaving ? "กำลังสร้าง…" : "สร้างหมวดหมู่"}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function ActivityModalRepeatAndBufferSections({
  showField,
  wrapField,
  recurrenceEditable,
  isSingleOccurrenceEdit,
  onEditSeries,
  switchingToSeries,
  saving,
  handleSwitchToSeriesEdit,
  isSeries,
  isEditing,
  repeat,
  date,
  startTime,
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
  startMinutes
}) {
  return (
    <>
      {showField("repeat") && wrapField("repeat", "ทำซ้ำ", (
        !recurrenceEditable ? (
          <div className="aah-repeat-stack">
            {isSingleOccurrenceEdit && onEditSeries && (
              <div className="aah-scope-bar">
                <span className="aah-scope-bar-text">กำลังแก้ไขเฉพาะครั้งนี้เท่านั้น</span>
                <button
                  type="button"
                  className="aah-scope-switch-btn"
                  disabled={switchingToSeries || saving}
                  onClick={handleSwitchToSeriesEdit}
                >
                  {switchingToSeries ? "กำลังโหลดทั้งชุด…" : "🔁 เปลี่ยนเป็นแก้ไขทั้งชุด"}
                </button>
              </div>
            )}
            <p className="aah-subtle-note">
              {isSingleOccurrenceEdit
                ? "การแก้ไขเฉพาะครั้งนี้จะไม่เปลี่ยนรอบทำซ้ำของทั้งชุด หากต้องการแก้เวลา/วัน/ความถี่ของทุกครั้งให้กดปุ่ม \"เปลี่ยนเป็นแก้ไขทั้งชุด\" ด้านบน"
                : "กิจกรรมนี้เป็นส่วนหนึ่งของชุดทำซ้ำที่ยังไม่รองรับการแก้ไขรูปแบบในแอปนี้ (แก้ไขได้โดยตรงใน Google Calendar)"}
            </p>
          </div>
        ) : (
          <div className="aah-repeat-stack">
            {isSeries && isEditing && (
              <p className="aah-subtle-note">
                {repeat.mode === "custom" && countRepeatOccurrences(repeat, combineDateAndTime(date, startTime || "00:00")) >= MIN_REPEAT_OCCURRENCES
                  ? "ℹ กำลังแก้ไขทั้งชุด — การบันทึกจะปรับทุกครั้งในชุดให้เป็นกฎเดียวกัน และล้างการแก้ไข/การลบรายครั้งก่อนหน้า"
                  : "ℹ กำลังยกเลิกการทำซ้ำ — การบันทึกจะปลดกิจกรรมนี้ออกจากชุดทำซ้ำเป็นกิจกรรมเดี่ยว (ไม่ใช้กฎรีเซ็ตทั้งชุด)"}
              </p>
            )}
            {wasUnlimitedRepeat && (
              <p className="aah-note aah-note--warn">
                ℹ กิจกรรมนี้เดิมตั้งไว้แบบ &ldquo;ไม่มีวันสิ้นสุด&rdquo; หรือเกิน {MAX_REPEAT_COUNT} ครั้ง — หากปรับแก้การทำซ้ำจะจำกัดไม่เกิน {MAX_REPEAT_COUNT} ครั้ง
              </p>
            )}

            <div className="aah-seg" role="group" aria-label="ความถี่การทำซ้ำ">
              {[
                ["none", "ไม่ซ้ำ"],
                ["DAILY", "รายวัน"],
                ["WEEKLY", "รายสัปดาห์"],
                ["MONTHLY", "รายเดือน"]
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={activeRepeatKey === key ? "on" : ""}
                  onClick={() => selectRepeatPreset(key)}
                >
                  {label}
                </button>
              ))}
            </div>

            {repeat.mode === "custom" && repeat.freq === "WEEKLY" && (
              <div className="aah-wd" role="group" aria-label="เลือกวันในสัปดาห์">
                {RRULE_WEEKDAYS.map((code, index) => (
                  <button
                    key={code}
                    type="button"
                    className={repeat.byDay.includes(code) ? "on" : ""}
                    onClick={() => toggleWeekday(code)}
                  >
                    {WEEKDAY_SHORT[index]}
                  </button>
                ))}
              </div>
            )}

            {repeat.mode === "custom" && (() => {
              const dailyOnOff = repeat.freq === "DAILY" ? resolveDailyOnOff(repeat) : null;
              return (
                <>
                  <div className="aah-row aah-repeat-row">
                    {repeat.freq === "DAILY" ? (
                      <>
                        <span className="aah-repeat-label">ทำ</span>
                        <input
                          type="number"
                          className="aah-in aah-num-in"
                          min="1"
                          max={MAX_DAILY_ON_OFF_DAYS}
                          aria-label="จำนวนวันทำติดกัน"
                          value={dailyOnOff.onDays}
                          onChange={(event) => setDailyOnOff(event.target.value, dailyOnOff.offDays)}
                        />
                        <span className="aah-repeat-label">วัน เว้น</span>
                        <input
                          type="number"
                          className="aah-in aah-num-in"
                          min="0"
                          max={MAX_DAILY_OFF_DAYS}
                          aria-label="จำนวนวันเว้นว่าง"
                          value={dailyOnOff.offDays}
                          onChange={(event) => setDailyOnOff(dailyOnOff.onDays, event.target.value)}
                        />
                        <span className="aah-repeat-label">วัน</span>
                      </>
                    ) : (
                      <>
                        <span className="aah-repeat-label">ทุก</span>
                        <input
                          type="number"
                          className="aah-in aah-num-in"
                          min="1"
                          value={repeat.interval}
                          onChange={(event) =>
                            updateRepeat((prev) => ({
                              ...prev,
                              interval: Math.max(1, parseInt(event.target.value, 10) || 1)
                            }))
                          }
                        />
                        <span className="aah-repeat-label">
                          {repeat.freq === "WEEKLY" ? "สัปดาห์" : "เดือน"}
                        </span>
                      </>
                    )}

                    <div className="aah-seg">
                      <button
                        type="button"
                        className={repeat.end === "count" ? "on" : ""}
                        onClick={() => updateRepeat((prev) => {
                          if (prev.end === "until" && prev.until) {
                            const startObj = combineDateAndTime(date, startTime || "00:00");
                            const syncedCount = Math.min(
                              MAX_REPEAT_COUNT,
                              Math.max(MIN_REPEAT_OCCURRENCES, countRepeatOccurrences(prev, startObj))
                            );
                            return { ...prev, end: "count", count: syncedCount };
                          }
                          return { ...prev, end: "count" };
                        })}
                      >
                        จบหลัง
                      </button>
                      <button
                        type="button"
                        className={repeat.end === "until" ? "on" : ""}
                        onClick={() => updateRepeat((prev) => {
                          const startObj = combineDateAndTime(date, startTime || "00:00");
                          const occs = expandRepeatOccurrences(
                            { ...prev, end: "count" },
                            startObj,
                            new Date(startObj.getTime() + 60 * 60000),
                            MAX_REPEAT_COUNT
                          );
                          const fallbackUntil = occs.length > 0
                            ? toDateInputValue(occs[occs.length - 1].start)
                            : repeatMaximumUntil;
                          const nextUntil = prev.until && (!date || prev.until >= date) && prev.until <= repeatMaximumUntil
                            ? prev.until
                            : fallbackUntil;
                          return { ...prev, end: "until", until: nextUntil };
                        })}
                      >
                        จบวันที่
                      </button>
                    </div>

                    {repeat.end === "count" ? (
                      <span className="aah-repeat-inline">
                        <input
                          className="aah-in aah-num-in"
                          type="number"
                          min="1"
                          max={MAX_REPEAT_COUNT}
                          value={repeat.count}
                          onChange={(event) =>
                            updateRepeat((prev) => ({
                              ...prev,
                              count: Math.min(MAX_REPEAT_COUNT, Math.max(1, parseInt(event.target.value, 10) || 1))
                            }))
                          }
                        />
                        <span>ครั้ง</span>
                      </span>
                    ) : (
                      <input
                        className="aah-in aah-date-in"
                        type="date"
                        aria-label="วันที่สิ้นสุดการทำซ้ำ"
                        value={repeat.until}
                        min={date || undefined}
                        max={repeatMaximumUntil}
                        onChange={(event) => {
                          const raw = event.target.value;
                          const clamped = !raw
                            ? ""
                            : raw < date
                              ? date
                              : raw > repeatMaximumUntil
                                ? repeatMaximumUntil
                                : raw;
                          updateRepeat((prev) => ({ ...prev, until: clamped }));
                        }}
                      />
                    )}
                  </div>
                  <p className="aah-repeat-summary">
                    {describeRepeat(repeat, combineDateAndTime(date, startTime || "00:00"))}
                    {" · "}ขั้นต่ำ {MIN_REPEAT_OCCURRENCES} ครั้ง · สูงสุด {MAX_REPEAT_COUNT} ครั้ง
                  </p>
                </>
              );
            })()}
          </div>
        )
      ))}

      {showField("buffer") && wrapField("buffer", isBufferMuted ? "Buffer (ต้องเข้าสู่ระบบ · Reminder Mode)" : "Buffer", (() => {
        const beforeParts = splitBufferMinutes(bufferBeforeMinutes);
        const afterParts = splitBufferMinutes(bufferAfterMinutes);
        const updateBeforePart = (part, raw) => {
          const parsed = parseInt(raw, 10);
          const nextVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
          setBufferBeforeMinutes(combineBufferDuration({ ...beforeParts, [part]: nextVal }));
        };
        const updateAfterPart = (part, raw) => {
          const parsed = parseInt(raw, 10);
          const nextVal = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
          setBufferAfterMinutes(combineBufferDuration({ ...afterParts, [part]: nextVal }));
        };
        const formatOffsetStamp = (offsetMinutes) => {
          if (!date || !startTime) return "";
          const base = combineDateAndTime(date, startTime);
          if (Number.isNaN(base.getTime())) return "";
          const target = new Date(base.getTime() + offsetMinutes * 60_000);
          const sameCalendarDay =
            target.getFullYear() === base.getFullYear() &&
            target.getMonth() === base.getMonth() &&
            target.getDate() === base.getDate();
          const hhmm = toTimeInputValue(target);
          if (sameCalendarDay) return hhmm;
          const dayLabel = target.toLocaleDateString("th-TH", { day: "numeric", month: "short" });
          return `${dayLabel} ${hhmm}`;
        };
        const quickPresets = [
          { label: "+15น", minutes: 15 },
          { label: "+1ชม", minutes: 60 },
          { label: "+1ว", minutes: 1440 }
        ];
        const renderCompactRow = ({
          idPrefix,
          shortLabel,
          fullLabel,
          totalMinutes,
          parts,
          onChangePart,
          onSelectPreset,
          onClear
        }) => (
          <div className="aah-buffer-row">
            <span className="aah-buffer-label" title={fullLabel}>{shortLabel}</span>
            <div className="aah-buffer-inputs">
              <input
                type="number"
                className="aah-in aah-buffer-num aah-buffer-num--day"
                min="0"
                max={MAX_ACTIVITY_BUFFER_DAYS}
                step="1"
                aria-label={`${fullLabel} (วัน)`}
                value={parts.days}
                onChange={(event) => onChangePart("days", event.target.value)}
              />
              <span className="aah-buffer-unit-lbl">ว.</span>
              <input
                type="number"
                className="aah-in aah-buffer-num"
                min="0"
                max="23"
                step="1"
                aria-label={`${fullLabel} (ชั่วโมง)`}
                value={parts.hours}
                onChange={(event) => onChangePart("hours", event.target.value)}
              />
              <span className="aah-buffer-unit-lbl">ชม.</span>
              <input
                type="number"
                className="aah-in aah-buffer-num"
                min="0"
                max="59"
                step="1"
                aria-label={`${fullLabel} (นาที)`}
                value={parts.minutes}
                onChange={(event) => onChangePart("minutes", event.target.value)}
              />
              <span className="aah-buffer-unit-lbl">น.</span>
            </div>
            <div className="aah-buffer-presets" role="group" aria-label={`ตัวเลือกด่วน ${fullLabel}`}>
              {quickPresets.map((preset) => (
                <button
                  key={`${idPrefix}-${preset.minutes}`}
                  type="button"
                  className={`aah-buffer-preset${totalMinutes === preset.minutes ? " is-active" : ""}`}
                  onClick={() => onSelectPreset(preset.minutes)}
                >
                  {preset.label}
                </button>
              ))}
              {totalMinutes > 0 && (
                <button
                  type="button"
                  className="aah-buffer-clear"
                  onClick={onClear}
                  aria-label={`ล้างค่า ${fullLabel}`}
                  title="ล้าง"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        );

        return (
          <fieldset
            disabled={isBufferMuted}
            className="aah-buffer-panel"
            style={isBufferMuted ? { border: 0, margin: 0, padding: 0, opacity: 0.42, cursor: "not-allowed" } : { border: 0, margin: 0, padding: 0 }}
            title={isBufferMuted ? "Buffer ใช้งานร่วมกับ Reminder Mode — ต้องเข้าสู่ระบบก่อน" : undefined}
          >
            {renderCompactRow({
              idPrefix: "before",
              shortLabel: "ก่อน",
              fullLabel: "Timer ก่อนเริ่ม",
              totalMinutes: bufferBeforeMinutes,
              parts: beforeParts,
              onChangePart: updateBeforePart,
              onSelectPreset: (mins) => setBufferBeforeMinutes((prev) => (prev === mins ? 0 : mins)),
              onClear: () => setBufferBeforeMinutes(0)
            })}
            {renderCompactRow({
              idPrefix: "after",
              shortLabel: "หลัง",
              fullLabel: "Stopwatch หลังเริ่ม",
              totalMinutes: bufferAfterMinutes,
              parts: afterParts,
              onChangePart: updateAfterPart,
              onSelectPreset: (mins) => setBufferAfterMinutes((prev) => (prev === mins ? 0 : mins)),
              onClear: () => setBufferAfterMinutes(0)
            })}

            {(bufferBeforeMinutes > 0 || bufferAfterMinutes > 0) && (
              <p className="aah-buffer-summary">
                {bufferBeforeMinutes > 0 && (
                  <span>
                    ก่อน {formatBufferDuration(bufferBeforeMinutes, { compact: true })} ({formatOffsetStamp(-bufferBeforeMinutes)}–{startTime || minutesToTime(startMinutes)})
                  </span>
                )}
                {bufferBeforeMinutes > 0 && bufferAfterMinutes > 0 && " · "}
                {bufferAfterMinutes > 0 && (
                  <span>
                    หลัง {formatBufferDuration(bufferAfterMinutes, { compact: true })} ({startTime || minutesToTime(startMinutes)}–{formatOffsetStamp(bufferAfterMinutes)})
                  </span>
                )}
                {" · "}รวม {formatBufferDuration(bufferBeforeMinutes + bufferAfterMinutes, { compact: true })}
              </p>
            )}
          </fieldset>
        );
      })())}
    </>
  );
}
