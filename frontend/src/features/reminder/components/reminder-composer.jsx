import React, { useEffect, useState } from "react";
import { REMINDER_TYPE, supportsEventAnchorSession } from "../lib/reminder-due-logic.js";
import { COZY_REMINDER_ROOMS } from "../lib/reminder-config.js";
import { useLanguage } from "../../../shared/i18n/i18n.jsx";

const TYPE_CARD_META = {
  [REMINDER_TYPE.INTERVAL]: { ic: "🔁", ex: "ทุก 1 ชม. · ดื่มน้ำ" },
  [REMINDER_TYPE.WEEKLY]: { ic: "📆", ex: "จ–ศ 08:00 · กินยา" },
  [REMINDER_TYPE.EVENT_ANCHORED]: { ic: "⚓", ex: "หลังประชุมจบ 10 นาที" },
  [REMINDER_TYPE.ROUTINE]: { ic: "☑", ex: "ยืดเส้น → อาบน้ำ → กินข้าว" },
  [REMINDER_TYPE.ONCE_AT]: { ic: "🕘", ex: "12 ธ.ค. 09:00" },
  [REMINDER_TYPE.COUNTDOWN]: { ic: "⏳", ex: "โฟกัส 25 นาที" },
  [REMINDER_TYPE.STOPWATCH]: { ic: "⏱", ex: "ทำงานต่อเนื่อง" }
};

const ARC_PRESETS = [
  {
    ic: "💧",
    label: "ดื่มน้ำทุกชั่วโมง",
    patch: { type: REMINDER_TYPE.INTERVAL, title: "ดื่มน้ำ", amount: "1", unit: "hours", runAllDay: false, windowStart: "08:00", windowEnd: "18:00" }
  },
  {
    ic: "💊",
    label: "กินยาเช้า–เย็น",
    patch: { type: REMINDER_TYPE.WEEKLY, title: "กินยา", days: [0, 1, 2, 3, 4, 5, 6], times: ["08:00", "20:00"], time: "08:00" }
  },
  {
    ic: "🍅",
    label: "โฟกัส 25 นาที",
    patch: { type: REMINDER_TYPE.COUNTDOWN, title: "โฟกัส", countdownMinutes: "25" }
  },
  {
    ic: "🧘",
    label: "พักสายตาทุก 20 นาที",
    patch: { type: REMINDER_TYPE.INTERVAL, title: "พักสายตา", amount: "20", unit: "minutes", runAllDay: false, windowStart: "09:00", windowEnd: "18:00" }
  }
];

function ColorSubBox({ draft, setDraft, options, onClose }) {
  return (
    <div className="arc__sub-box">
      <div className="arc__sub-head">
        <span>สีเส้นบน Timeline</span>
        {onClose && <button type="button" onClick={onClose} aria-label="ปิดการเลือกสี">✕</button>}
      </div>
      <div className="arc__sw">
        {options.map((color) => (
          <button
            key={color.value}
            type="button"
            className={draft.lineColor === color.value ? "on" : ""}
            style={{ backgroundColor: color.value }}
            title={color.label}
            aria-label={color.label}
            onClick={() => setDraft((current) => ({ ...current, lineColor: color.value }))}
          />
        ))}
        <input
          type="color"
          value={draft.lineColor}
          onChange={(event) => setDraft((current) => ({ ...current, lineColor: event.target.value }))}
          style={{ width: 28, height: 28, border: 0, padding: 0, background: "none", cursor: "pointer" }}
          aria-label="เลือกสีเอง"
        />
      </div>
    </div>
  );
}

/** Add/Edit reminder modal styled with the arc__panel template. */
export default function ReminderComposer({
  open, draft, setDraft, editingId, groups, typeOptions, daysOfWeek, lineColorOptions,
  preview, cardRef, onSubmit, onCancel, onDelete, onToggleDay
}) {
  const { t } = useLanguage();
  const [pickingType, setPickingType] = useState(false);
  const [quotaExpanded, setQuotaExpanded] = useState(false);
  const [cozyBoxOpen, setCozyBoxOpen] = useState(false);
  const [colorBoxOpen, setColorBoxOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setPickingType(!editingId && !draft.title.trim());
    setQuotaExpanded(false);
    setCozyBoxOpen(Boolean(draft.cozyRoom));
    setColorBoxOpen(false);
  }, [open, editingId]);

  if (!open) return null;

  const update = (patch) => setDraft((current) => ({ ...current, ...patch }));
  const activeTypeOption = typeOptions.find((option) => option.type === draft.type) || typeOptions[0];
  const activeTypeMeta = TYPE_CARD_META[draft.type] || { ic: "⏰", ex: "" };
  const quota = preview.notificationQuota;
  const totalQuota = quota.projectedNotificationCount;
  const isOverQuota = totalQuota > quota.limit;
  const isFullQuota = totalQuota === quota.limit;
  const isNearQuota = !isOverQuota && !isFullQuota && totalQuota >= quota.limit * 0.9;
  const countdownNum = Number(draft.countdownMinutes);
  const countdownInvalid = draft.type === REMINDER_TYPE.COUNTDOWN && !(countdownNum >= 1 && countdownNum <= 1440);
  const canSave = !pickingType && Boolean(draft.title.trim()) && !countdownInvalid;
  const summaryText = preview.fields.map((f) => `${f.label}: ${f.value}`).join(" · ");
  const times = draft.times || [draft.time];

  const pickPreset = (preset) => {
    update(preset.patch);
    setCozyBoxOpen(false);
    setColorBoxOpen(false);
    setPickingType(false);
  };

  const pickType = (type) => {
    update({ type });
    setPickingType(false);
  };

  return (
    <div className="composer-backdrop" onMouseDown={onCancel}>
      <form
        ref={cardRef}
        className="composer-card arc__panel"
        role="dialog"
        aria-label={editingId ? "แก้ไขการแจ้งเตือน" : "เพิ่มการแจ้งเตือน"}
        onMouseDown={(event) => event.stopPropagation()}
        onSubmit={onSubmit}
      >
        <div className="arc__body">
          {pickingType ? (
            <>
              <h2 className="arc__h">เริ่มจากแม่แบบ</h2>
              <div className="arc__presets">
                {ARC_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    className="arc__preset"
                    onClick={() => pickPreset(preset)}
                  >
                    {preset.ic} {preset.label}
                  </button>
                ))}
              </div>
              <h2 className="arc__h">หรือเลือกแบบการเตือน</h2>
              <div className="arc__cards">
                {typeOptions.map((option) => {
                  const meta = TYPE_CARD_META[option.type] || { ic: "⏰", ex: "" };
                  return (
                    <button
                      key={option.type}
                      type="button"
                      className="arc__tcard"
                      onClick={() => pickType(option.type)}
                    >
                      <span className="ic" aria-hidden="true">{meta.ic}</span>
                      <span>
                        <b>{t(option.labelKey)}</b>
                        {meta.ex && <small>{meta.ex}</small>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                className="arc__typechip"
                onClick={() => setPickingType(true)}
                title="เปลี่ยนแบบการเตือน (ข้อมูลที่กรอกไว้ยังอยู่)"
              >
                {activeTypeMeta.ic} {t(activeTypeOption?.labelKey || "reminder.type.interval")} · เปลี่ยน ▾
              </button>

              <div className="arc__sent">
                <div className="arc__line">
                  <label htmlFor="reminder-title" className="arc__lbl">เตือน</label>
                  <input
                    id="reminder-title"
                    className="arc__in arc__in--name"
                    autoFocus
                    value={draft.title}
                    onChange={(event) => update({ title: event.target.value })}
                    placeholder={t("reminder.titlePlaceholder")}
                  />
                  {groups.length > 0 && (
                    <>
                      <label htmlFor="reminder-group" className="arc__lbl">กลุ่ม</label>
                      <select
                        id="reminder-group"
                        className="arc__in"
                        value={draft.groupId ?? ""}
                        onChange={(event) => update({ groupId: event.target.value || null })}
                      >
                        <option value="">{t("reminder.noGroup")}</option>
                        {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                      </select>
                    </>
                  )}
                </div>

                {draft.type === REMINDER_TYPE.INTERVAL && (
                  <div className="arc__line">
                    <span>ทุก</span>
                    <input
                      id="reminder-amount"
                      className="arc__in arc__in--num"
                      type="number"
                      min="1"
                      value={draft.amount}
                      onChange={(event) => update({ amount: event.target.value })}
                      aria-label={t("reminder.frequency")}
                    />
                    <select
                      className="arc__in"
                      value={draft.unit}
                      onChange={(event) => update({ unit: event.target.value })}
                    >
                      <option value="minutes">{t("reminder.minutes")}</option>
                      <option value="hours">{t("reminder.hours")}</option>
                    </select>
                    <div className="arc__seg" role="group" aria-label={t("reminder.activeWindow")}>
                      <button
                        type="button"
                        className={draft.runAllDay ? "on" : ""}
                        onClick={() => update({ runAllDay: true, windowStart: "", windowEnd: "" })}
                      >
                        ทั้งวัน
                      </button>
                      <button
                        type="button"
                        className={!draft.runAllDay ? "on" : ""}
                        onClick={() => update({ runAllDay: false, windowStart: draft.windowStart || "08:00", windowEnd: draft.windowEnd || "18:00" })}
                      >
                        ช่วงเวลา
                      </button>
                    </div>
                    {!draft.runAllDay && (
                      <>
                        <span>จาก</span>
                        <input
                          id="window-start"
                          className="arc__in"
                          type="time"
                          value={draft.windowStart}
                          onChange={(event) => update({ windowStart: event.target.value })}
                          aria-label={t("reminder.from")}
                        />
                        <span>ถึง</span>
                        <input
                          id="window-end"
                          className="arc__in"
                          type="time"
                          value={draft.windowEnd}
                          onChange={(event) => update({ windowEnd: event.target.value })}
                          aria-label={t("reminder.to")}
                        />
                      </>
                    )}
                  </div>
                )}

                {draft.type === REMINDER_TYPE.WEEKLY && (
                  <>
                    <div className="arc__line">
                      <span>ทุกวัน</span>
                      <div className="arc__wd" role="group" aria-label={t("reminder.selectWeekdays")}>
                        {daysOfWeek.map((day) => (
                          <button
                            key={day.value}
                            type="button"
                            className={draft.days.includes(day.value) ? "on" : ""}
                            onClick={() => onToggleDay(day.value)}
                          >
                            {t(day.labelKey)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="arc__line">
                      <span>เวลา</span>
                      {times.map((time, index) => (
                        <span className="arc__time" key={`${time}-${index}`}>
                          <input
                            className="arc__in"
                            type="time"
                            value={time}
                            style={{ border: 0, background: "none", padding: 2 }}
                            onChange={(event) => setDraft((current) => ({
                              ...current,
                              times: (current.times || [current.time]).map((value, itemIndex) => (itemIndex === index ? event.target.value : value))
                            }))}
                          />
                          {times.length > 1 && (
                            <button
                              type="button"
                              onClick={() => setDraft((current) => ({
                                ...current,
                                times: (current.times || [current.time]).filter((_, itemIndex) => itemIndex !== index)
                              }))}
                              aria-label="ลบเวลา"
                            >
                              ✕
                            </button>
                          )}
                        </span>
                      ))}
                      <button
                        type="button"
                        className="arc__addchip"
                        onClick={() => setDraft((current) => ({ ...current, times: [...(current.times || [current.time]), "12:00"] }))}
                      >
                        {t("reminder.addTime")}
                      </button>
                    </div>
                  </>
                )}

                {draft.type === REMINDER_TYPE.EVENT_ANCHORED && (
                  <div className="arc__line">
                    <span>เตือนหลังจาก</span>
                    <input
                      className="arc__in"
                      style={{ flex: 1, minWidth: 120 }}
                      value={draft.eventName}
                      onChange={(event) => update({ eventName: event.target.value })}
                      placeholder={t("reminder.eventNamePlaceholder")}
                    />
                    <input
                      className="arc__in arc__in--num"
                      type="number"
                      min="1"
                      value={draft.afterAmount}
                      onChange={(event) => update({ afterAmount: event.target.value })}
                    />
                    <select
                      className="arc__in"
                      value={draft.afterUnit}
                      onChange={(event) => update({ afterUnit: event.target.value })}
                    >
                      <option value="minutes">{t("reminder.minutes")}</option>
                      <option value="hours">{t("reminder.hours")}</option>
                    </select>
                  </div>
                )}

                {draft.type === REMINDER_TYPE.ROUTINE && (
                  <div className="arc__line">
                    <label htmlFor="reminder-routine-steps" className="arc__lbl">{t("reminder.steps")}</label>
                    <input
                      id="reminder-routine-steps"
                      className="arc__in"
                      style={{ flex: 1, minWidth: 180 }}
                      value={draft.routineSteps}
                      onChange={(event) => update({ routineSteps: event.target.value })}
                      placeholder={t("reminder.stepsPlaceholder")}
                    />
                  </div>
                )}

                {draft.type === REMINDER_TYPE.ONCE_AT && (
                  <div className="arc__line">
                    <span>ครั้งเดียว วันที่</span>
                    <input
                      id="at-date"
                      className="arc__in"
                      type="date"
                      value={draft.atDate}
                      onChange={(event) => update({ atDate: event.target.value })}
                      aria-label={t("reminder.date")}
                    />
                    <span>เวลา</span>
                    <input
                      id="at-time"
                      className="arc__in"
                      type="time"
                      value={draft.atTime}
                      onChange={(event) => update({ atTime: event.target.value })}
                      aria-label={t("reminder.time")}
                    />
                  </div>
                )}

                {draft.type === REMINDER_TYPE.COUNTDOWN && (
                  <div className="arc__line">
                    <span>นับถอยหลัง</span>
                    <input
                      id="countdown-minutes"
                      className={`arc__in arc__in--num${countdownInvalid ? " arc__in--bad" : ""}`}
                      type="number"
                      min="1"
                      max="1440"
                      value={draft.countdownMinutes}
                      onChange={(event) => update({ countdownMinutes: event.target.value })}
                      aria-label={t("reminder.durationMinutes")}
                    />
                    <span>นาที</span>
                    {countdownInvalid && <span className="arc__err">ต้องอยู่ระหว่าง 1–1,440 นาที</span>}
                  </div>
                )}

                {draft.type === REMINDER_TYPE.STOPWATCH && (
                  <div className="arc__line">
                    <span>{t("reminder.stopwatchHint")}</span>
                  </div>
                )}

                {summaryText && <div className="arc__result" aria-live="polite">→ {summaryText}</div>}
              </div>

              {(draft.type === REMINDER_TYPE.WEEKLY || supportsEventAnchorSession(draft.type)) && (
                <div className="arc__addrow">
                  {draft.type === REMINDER_TYPE.WEEKLY && !cozyBoxOpen && !draft.cozyRoom && (
                    <button type="button" className="arc__addchip" onClick={() => setCozyBoxOpen(true)}>
                      + ผูกสมุดบันทึก Cozy Desk
                    </button>
                  )}
                  {supportsEventAnchorSession(draft.type) && !draft.eventAnchorCountdownEnabled && (
                    <button type="button" className="arc__addchip" onClick={() => update({ eventAnchorCountdownEnabled: true })}>
                      + {t("reminder.eventAnchorCountdown")}
                    </button>
                  )}
                  {supportsEventAnchorSession(draft.type) && !draft.eventAnchorStopwatchEnabled && (
                    <button type="button" className="arc__addchip" onClick={() => update({ eventAnchorStopwatchEnabled: true })}>
                      + {t("reminder.eventAnchorStopwatch")}
                    </button>
                  )}
                  {supportsEventAnchorSession(draft.type) && !colorBoxOpen && (
                    <button type="button" className="arc__addchip" onClick={() => setColorBoxOpen(true)}>
                      + {t("reminder.timelineColor")}
                    </button>
                  )}
                </div>
              )}

              {draft.type === REMINDER_TYPE.WEEKLY && (cozyBoxOpen || draft.cozyRoom) && (
                <div className="arc__sub-box">
                  <div className="arc__sub-head">
                    <label htmlFor="reminder-cozy-room">สมุดบันทึกแจ้งเตือนในบ้าน (Cozy Desk)</label>
                    <button type="button" onClick={() => { setCozyBoxOpen(false); update({ cozyRoom: null }); }} aria-label="ลบสมุดบันทึก Cozy Desk">✕</button>
                  </div>
                  <select
                    id="reminder-cozy-room"
                    className="arc__in"
                    value={draft.cozyRoom ?? ""}
                    onChange={(event) => update({ cozyRoom: event.target.value || null })}
                  >
                    <option value="">ไม่ระบุห้อง (ไม่แจ้งเตือนบนสมุด)</option>
                    {COZY_REMINDER_ROOMS.map((room) => <option key={room.id} value={room.id}>{room.label}</option>)}
                  </select>
                </div>
              )}

              {supportsEventAnchorSession(draft.type) && draft.eventAnchorCountdownEnabled && (
                <div className="arc__sub-box">
                  <div className="arc__sub-head">
                    <span>{t("reminder.eventAnchorCountdown")}</span>
                    <button type="button" onClick={() => update({ eventAnchorCountdownEnabled: false })} aria-label="ปิด Countdown">✕</button>
                  </div>
                  <div className="arc__line">
                    <input
                      className="arc__in"
                      style={{ flex: 1 }}
                      placeholder="ชื่อ Countdown (ไม่บังคับ)"
                      value={draft.eventAnchorCountdownTitle}
                      onChange={(event) => update({ eventAnchorCountdownTitle: event.target.value })}
                    />
                    <input
                      className="arc__in arc__in--num"
                      type="number"
                      min="1"
                      max={draft.eventAnchorCountdownUnit === "hours" ? 24 : 1440}
                      value={draft.eventAnchorCountdownAmount}
                      onChange={(event) => update({ eventAnchorCountdownAmount: event.target.value })}
                    />
                    <select
                      className="arc__in"
                      value={draft.eventAnchorCountdownUnit}
                      onChange={(event) => update({ eventAnchorCountdownUnit: event.target.value })}
                    >
                      <option value="minutes">{t("reminder.minutes")}</option>
                      <option value="hours">{t("reminder.hours")}</option>
                    </select>
                  </div>
                </div>
              )}

              {supportsEventAnchorSession(draft.type) && draft.eventAnchorStopwatchEnabled && (
                <div className="arc__sub-box">
                  <div className="arc__sub-head">
                    <span>{t("reminder.eventAnchorStopwatch")}</span>
                    <button type="button" onClick={() => update({ eventAnchorStopwatchEnabled: false })} aria-label="ปิด Stopwatch">✕</button>
                  </div>
                  <div className="arc__line">
                    <input
                      className="arc__in"
                      style={{ flex: 1 }}
                      placeholder="ชื่อ Stopwatch (ไม่บังคับ)"
                      value={draft.eventAnchorStopwatchTitle}
                      onChange={(event) => update({ eventAnchorStopwatchTitle: event.target.value })}
                    />
                    <input
                      className="arc__in arc__in--num"
                      type="number"
                      min="1"
                      max={draft.eventAnchorStopwatchUnit === "hours" ? 24 : 1440}
                      value={draft.eventAnchorStopwatchAmount}
                      onChange={(event) => update({ eventAnchorStopwatchAmount: event.target.value })}
                    />
                    <select
                      className="arc__in"
                      value={draft.eventAnchorStopwatchUnit}
                      onChange={(event) => update({ eventAnchorStopwatchUnit: event.target.value })}
                    >
                      <option value="minutes">{t("reminder.minutes")}</option>
                      <option value="hours">{t("reminder.hours")}</option>
                    </select>
                  </div>
                </div>
              )}

              {(colorBoxOpen || draft.type === REMINDER_TYPE.COUNTDOWN || draft.type === REMINDER_TYPE.STOPWATCH) && (
                <ColorSubBox
                  draft={draft}
                  setDraft={setDraft}
                  options={lineColorOptions}
                  onClose={draft.type !== REMINDER_TYPE.COUNTDOWN && draft.type !== REMINDER_TYPE.STOPWATCH ? () => setColorBoxOpen(false) : null}
                />
              )}
            </>
          )}
        </div>

        <div className="arc__foot">
          {(isOverQuota || isFullQuota || isNearQuota) && !pickingType && (
            <div className={`arc__banner ${isOverQuota ? "arc__banner--over" : "arc__banner--warn"}`} role="alert">
              <span>
                {isOverQuota
                  ? `⚠ เกินโควตา ${totalQuota - quota.limit} ครั้ง — รายการนี้เพิ่ม ${quota.draftNotificationCount} ครั้ง`
                  : isFullQuota
                    ? `⚠ ครบโควตา ${quota.limit} ครั้ง/วันพอดี`
                    : "⚠ ใกล้เต็มโควตาแล้ว"}
              </span>
            </div>
          )}

          <button
            type="button"
            className="arc__qbtn"
            onClick={() => setQuotaExpanded((prev) => !prev)}
            aria-expanded={quotaExpanded}
          >
            <span className="arc__qhead">
              <span>โควตาวันนี้ {quotaExpanded ? "▴" : "▾"}</span>
              <b className={isOverQuota ? "over" : ""}>{totalQuota}/{quota.limit} ครั้ง</b>
            </span>
            <span className="arc__qtrack">
              <span className="arc__qseg" style={{ width: `${(quota.existingReminderCount / quota.limit) * 100}%`, background: "#94a3b8" }} />
              <span className="arc__qseg" style={{ width: `${(quota.activityNotificationCount / quota.limit) * 100}%`, background: "#cbd5e1" }} />
              <span className="arc__qseg" style={{ width: `${(Math.min(quota.draftNotificationCount, Math.max(0, quota.limit - quota.existingReminderCount - quota.activityNotificationCount)) / quota.limit) * 100}%`, background: "var(--g-blue)" }} />
              {isOverQuota && (
                <span className="arc__qseg" style={{ width: `${Math.min(100, ((totalQuota - quota.limit) / quota.limit) * 100)}%`, background: "var(--g-red-dark)" }} />
              )}
            </span>
          </button>

          {quotaExpanded && (
            <div className="arc__legend">
              <span><i style={{ background: "#94a3b8" }} />Reminder เดิม {quota.existingReminderCount}</span>
              <span><i style={{ background: "#cbd5e1" }} />Activity {quota.activityNotificationCount}</span>
              <span><i style={{ background: "var(--g-blue)" }} />รายการนี้ {quota.draftNotificationCount}</span>
            </div>
          )}

          <div className="arc__acts">
            {editingId && (
              <button type="button" className="arc__ghost arc__danger" onClick={onDelete}>
                {t("reminder.delete")}
              </button>
            )}
            <button type="button" className="arc__ghost" onClick={onCancel}>
              {t("reminder.cancel")}
            </button>
            <button
              type="submit"
              className="arc__primary"
              disabled={!canSave}
              title={pickingType ? "เลือกแบบการเตือนก่อน" : !draft.title.trim() ? "ตั้งชื่อรายการก่อน" : ""}
            >
              {editingId ? t("reminder.save") : t("reminder.addReminder")}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
