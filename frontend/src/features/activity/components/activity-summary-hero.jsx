import React from "react";

export default function ActivitySummaryHero({ weekName, header, period = "week" }) {
  const periodClass =
    period === "month"
      ? " is-month"
      : period === "lonth" || period === "cycle"
        ? " is-lonth is-cycle"
        : period === "day"
          ? " is-day"
          : " is-week";
  const ariaLabel =
    period === "month"
      ? "ส่วนหัวรายเดือน"
      : period === "lonth" || period === "cycle"
        ? "ส่วนหัว Lonth"
        : period === "day"
          ? "ส่วนหัวรายวัน"
          : "ส่วนหัว 7 วัน";
  return (
    <section
      className={`activity-summary-hero${periodClass}`}
      aria-label={ariaLabel}
    >
      <div className="activity-summary-hero-header">
        {header}
        {weekName && <div className="activity-summary-week-info">{weekName}</div>}
      </div>
    </section>
  );
}
