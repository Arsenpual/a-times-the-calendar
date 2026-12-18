import { Calendar, CalendarSync, Circle, Clock, ListChecks, Play } from "lucide-react";
import { MAX_ROUTINE_STEPS } from "../lib/reminder-config.js";

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

const THAI_WEEKDAYS = [
  "วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"
];

const FALLBACK_DAYS = [
  { value: 0, shortLabel: "อา" },
  { value: 1, shortLabel: "จ" },
  { value: 2, shortLabel: "อ" },
  { value: 3, shortLabel: "พ" },
  { value: 4, shortLabel: "พฤ" },
  { value: 5, shortLabel: "ศ" },
  { value: 6, shortLabel: "ส" }
];

function formatHHMM(timestamp) {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/**
 * Live 2x-wide Hybrid Card Preview rendered inside the hovered target card
 * so the user immediately sees the exact merged layout before dropping.
 * Supports both Once-At (ticket-stub) and Weekly (calendar-header) hybrids.
 */
export default function ReminderHybridMergePreview({
  onceReminder = null,
  weeklyReminder = null,
  routineReminder,
  groups = [],
  daysOfWeek = [],
  t = null,
  isSwap = false,
  targetKind,
  targetId
}) {
  const rawSteps = Array.isArray(routineReminder?.steps) ? routineReminder.steps : [];
  const steps = rawSteps.slice(0, MAX_ROUTINE_STEPS);

  if (weeklyReminder) {
    const clockLabel = weeklyReminder.time || weeklyReminder.times?.[0] || "--:--";
    const completionCount = Number.isInteger(weeklyReminder.completionCount) ? weeklyReminder.completionCount : 0;
    const dayItems = daysOfWeek.length > 0 ? daysOfWeek : FALLBACK_DAYS;

    return (
      <article
        data-merge-target-kind={targetKind}
        data-merge-target-id={targetId}
        className="reminder-card reminder-card--weekly-hybrid cal-hybrid-card is-live-merge-preview"
        data-phase="waiting"
        aria-label="ตัวอย่างการ์ด Weekly Hybrid หลังรวมร่าง"
      >
        <header className="cal-header">
          <div className="cal-rings" aria-hidden="true">
            <span className="cal-ring" />
            <span className="cal-ring" />
          </div>
          <div className="cal-header-left">
            <span className="cal-icon-btn" aria-hidden="true">
              <CalendarSync size={13} />
            </span>
            <span className="card-title">{weeklyReminder.title || "รายสัปดาห์"}</span>
            <span className="hybrid-badge">
              <CalendarSync size={10} aria-hidden="true" />
              <span className="ic-plus">+</span>
              <ListChecks size={10} aria-hidden="true" />
            </span>
          </div>
          <div className="cal-header-right">
            <span className="rounds-pill">{completionCount} รอบ</span>
            <span className="status-pill">
              <Clock size={10} aria-hidden="true" />
              <span>พรีวิว</span>
            </span>
          </div>
        </header>

        <div className="cal-body">
          <div className="pane-left">
            <div className="hero-box">
              <div className="hero-top-line">
                <span className="hero-kicker">
                  {isSwap ? "ปล่อยเพื่อเปลี่ยน Routine" : "ปล่อยเพื่อรวมร่าง · ขยายเป็น 2 เท่า"}
                </span>
                <span className="hero-clock-badge">{clockLabel}</span>
              </div>
              <span className="hero-main">{routineReminder?.title || "Routine"}</span>
              <span className="hero-sub">
                วนซ้ำรายสัปดาห์ · {steps.length} ขั้นตอน
              </span>
            </div>

            <div className="cal-week-grid" aria-hidden="true">
              {dayItems.map((day) => {
                const isSelected = Boolean(weeklyReminder.days?.includes(day.value));
                return (
                  <span key={day.value} className={`day-cell${isSelected ? " is-on" : ""}`}>
                    {t && day.labelKey ? t(day.labelKey) : day.shortLabel}
                  </span>
                );
              })}
            </div>

            <div className="left-footer">
              <span className="hybrid-live-preview-pill">
                <ListChecks size={10} aria-hidden="true" />
                <span>{isSwap ? "เปลี่ยน" : "รวมร่าง"}</span>
              </span>
            </div>
          </div>

          <div className="pane-right">
            <div className="right-head">
              <span className="right-title">
                <ListChecks size={12} aria-hidden="true" />
                <span>{routineReminder?.title || "ขั้นตอน Routine"}</span>
              </span>
              <span className="right-progress-text">0/{steps.length}</span>
            </div>

            <div className="progress-track">
              <div className="progress-fill" style={{ width: "0%" }} />
            </div>

            <div className="steps-list">
              {steps.length === 0 ? (
                <div className="hybrid-steps-empty">ยังไม่มีขั้นตอน</div>
              ) : (
                steps.slice(0, 4).map((step, index) => (
                  <div key={`${index}-${step}`} className="step-item">
                    <Circle size={11} className="step-icon-todo" aria-hidden="true" />
                    <span className="step-item-label">{index + 1}. {step}</span>
                  </div>
                ))
              )}
              {steps.length > 4 && (
                <div className="hybrid-preview-more-steps">+{steps.length - 4} ขั้นตอน</div>
              )}
            </div>

            <div className="right-footer">
              <div className="step-dots" aria-hidden="true">
                {steps.slice(0, 8).map((_, idx) => (
                  <span key={idx} className="step-dot" />
                ))}
              </div>
              <span className="cta-btn">
                <Play size={11} fill="currentColor" aria-hidden="true" />
                <span>เริ่มทำ</span>
              </span>
            </div>
          </div>
        </div>
      </article>
    );
  }

  const targetMs = Number.isFinite(onceReminder?.atMs)
    ? onceReminder.atMs
    : (Number.isFinite(onceReminder?.nextDueAt) ? onceReminder.nextDueAt : null);
  const targetDate = Number.isFinite(targetMs) ? new Date(targetMs) : null;
  const monthLabel = targetDate ? THAI_MONTHS_SHORT[targetDate.getMonth()] : "--";
  const dayLabel = targetDate ? String(targetDate.getDate()) : "--";
  const weekdayLabel = targetDate ? THAI_WEEKDAYS[targetDate.getDay()] : "";
  const timeShort = targetDate ? formatHHMM(targetMs) : "--:--";

  return (
    <article
      data-merge-target-kind={targetKind}
      data-merge-target-id={targetId}
      className="reminder-card reminder-card--once-hybrid hybrid-card is-live-merge-preview"
      data-phase="waiting"
      aria-label="ตัวอย่างการ์ด Hybrid หลังรวมร่าง"
    >
      <div className="stub" aria-hidden="true">
        <span className="stub-month">{monthLabel}</span>
        <span className="stub-day">{dayLabel}</span>
        <span className="stub-weekday">{weekdayLabel}</span>
      </div>

      <div className="hybrid-body">
        <div className="pane-left">
          <div className="head-row">
            <span className="hybrid-badge">
              <Calendar size={11} aria-hidden="true" />
            </span>
            <span className="card-title">{onceReminder?.title || "Once-At"}</span>
            <span className="stub-state">
              <Clock size={10} aria-hidden="true" />
              <span>พรีวิว</span>
            </span>
          </div>

          <div className="hero-box">
            <span className="hero-kicker">
              {isSwap ? "ปล่อยเพื่อเปลี่ยน Routine" : "ปล่อยเพื่อรวมร่าง · ขยายเป็น 2 เท่า"}
            </span>
            <span className="hero-main">{routineReminder?.title || "Routine"}</span>
            <span className="hero-sub">
              เริ่ม {timeShort} น. · {steps.length} ขั้นตอน
            </span>
          </div>

          <div className="left-footer">
            <span className="hybrid-live-preview-pill">
              <ListChecks size={10} aria-hidden="true" />
              <span>{isSwap ? "เปลี่ยน" : "รวมร่าง"}</span>
            </span>
          </div>
        </div>

        <div className="pane-right">
          <div className="right-head">
            <span className="right-title">
              <ListChecks size={12} aria-hidden="true" />
              <span>{routineReminder?.title || "ขั้นตอน Routine"}</span>
            </span>
            <span className="right-progress-text">0/{steps.length}</span>
          </div>

          <div className="progress-track">
            <div className="progress-fill" style={{ width: "0%" }} />
          </div>

          <div className="steps-list">
            {steps.length === 0 ? (
              <div className="hybrid-steps-empty">ยังไม่มีขั้นตอน</div>
            ) : (
              steps.slice(0, 5).map((step, index) => (
                <div key={`${index}-${step}`} className="step-item">
                  <Circle size={11} className="step-icon-todo" aria-hidden="true" />
                  <span className="step-item-label">{index + 1}. {step}</span>
                </div>
              ))
            )}
            {steps.length > 5 && (
              <div className="hybrid-preview-more-steps">+{steps.length - 5} ขั้นตอน</div>
            )}
          </div>

          <div className="right-footer">
            <div className="step-dots" aria-hidden="true">
              {steps.slice(0, 8).map((_, idx) => (
                <span key={idx} className="step-dot" />
              ))}
            </div>
            <span className="cta-btn">
              <Play size={11} fill="currentColor" aria-hidden="true" />
              <span>เริ่มทำ</span>
            </span>
          </div>
        </div>
      </div>
    </article>
  );
}
