import React from "react";

export default function ActivitySummaryHero({ weekName, header, period = "week" }) {
  const periodClass = period === "cycle" ? " is-cycle" : period === "day" ? " is-day" : "";
  const ariaLabel = period === "cycle" ? "ส่วนหัว Cycle" : period === "day" ? "ส่วนหัวรายวัน" : "ส่วนหัว 7 วัน";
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
