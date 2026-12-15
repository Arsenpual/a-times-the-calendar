import { Calendar, Circle, Clock, ListChecks, Play } from "lucide-react";
import { MAX_ROUTINE_STEPS } from "../lib/reminder-config.js";

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
];

const THAI_WEEKDAYS = [
  "วันอาทิตย์", "วันจันทร์", "วันอังคาร", "วันพุธ", "วันพฤหัสบดี", "วันศุกร์", "วันเสาร์"
];

function formatHHMM(timestamp) {
  const date = new Date(timestamp);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

/**
 * Live 2x-wide Hybrid Card Preview rendered inside the hovered target card
 * so the user immediately sees the exact merged layout before dropping.
 */
export default function ReminderHybridMergePreview({
  onceReminder,
  routineReminder,
  groups = [],
  isSwap = false,
  targetKind,
  targetId
}) {
  const targetMs = Number.isFinite(onceReminder?.atMs)
    ? onceReminder.atMs
    : (Number.isFinite(onceReminder?.nextDueAt) ? onceReminder.nextDueAt : null);
  const targetDate = Number.isFinite(targetMs) ? new Date(targetMs) : null;
  const monthLabel = targetDate ? THAI_MONTHS_SHORT[targetDate.getMonth()] : "--";
  const dayLabel = targetDate ? String(targetDate.getDate()) : "--";
  const weekdayLabel = targetDate ? THAI_WEEKDAYS[targetDate.getDay()] : "";
  const timeShort = targetDate ? formatHHMM(targetMs) : "--:--";

  const rawSteps = Array.isArray(routineReminder?.steps) ? routineReminder.steps : [];
  const steps = rawSteps.slice(0, MAX_ROUTINE_STEPS);
  const group = onceReminder?.groupId
    ? groups.find((item) => item.id === onceReminder.groupId)
    : null;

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
            <span className="group-indicator">
              <span
                className="group-indicator-dot"
                style={group?.color ? { background: group.color } : undefined}
                aria-hidden="true"
              />
              <span className="group-indicator-name">
                {group ? group.name : (routineReminder?.title || "Hybrid Routine")}
              </span>
            </span>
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
