import React, { useMemo, useState } from "react";
import "../styles/dashboard-cozy-panel.css";

const BASE_COZY_IMG = `${import.meta.env.BASE_URL}cozy-desk/images/`;

const COZY_SCENES = {
  morning: { label: "เช้า", src: `${BASE_COZY_IMG}cozy_window_morning_1796104407482.jpg` },
  afternoon: { label: "บ่าย", src: `${BASE_COZY_IMG}cozy_window_afternoon_1796104408795.jpg` },
  night: { label: "ค่ำ", src: `${BASE_COZY_IMG}cozy_window_night_1796104410255.jpg` }
};

function defaultSceneByHour() {
  const h = new Date().getHours();
  if (h >= 6 && h < 12) return "morning";
  if (h >= 12 && h < 18) return "afternoon";
  return "night";
}

export function formatSleepMinutesShort(minutes) {
  const safe = Math.max(0, Math.round(Number(minutes || 0)));
  if (safe === 0) return "–";
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m} น.`;
  return m > 0 ? `${h} ชม. ${m} น.` : `${h} ชม.`;
}

export function extractSleepMinutes(record) {
  if (!record) return 0;
  if (Number.isFinite(record.totalSleepMinutes) && record.totalSleepMinutes > 0) return record.totalSleepMinutes;
  if (Number.isFinite(record.durationMinutes) && record.durationMinutes > 0) return record.durationMinutes;
  if (Number.isFinite(record.totalHours) && record.totalHours > 0) return Math.round(record.totalHours * 60);
  return 0;
}

export default function DashboardCozyPanel({
  sleepLogs = [],
  unreadCount = 0,
  isGuest = false,
  onOpenCozyDesk = null
}) {
  const [sceneKey, setSceneKey] = useState(defaultSceneByHour);
  const scene = COZY_SCENES[sceneKey] || COZY_SCENES.night;

  const sleepMetrics = useMemo(() => {
    const valid = (Array.isArray(sleepLogs) ? sleepLogs : [])
      .map((rec) => ({
        id: rec.id || rec.date || String(Math.random()),
        date: rec.date || "",
        minutes: extractSleepMinutes(rec),
        score: Number.isFinite(rec.sleepScore) ? rec.sleepScore : Number.isFinite(rec.score) ? rec.score : null
      }))
      .filter((item) => item.minutes > 0);

    const recent7 = valid.slice(0, 7).reverse();
    const latest = valid[0] || null;
    const avgMinutes =
      recent7.length > 0
        ? Math.round(recent7.reduce((sum, r) => sum + r.minutes, 0) / recent7.length)
        : 0;
    const maxMinutes = Math.max(480, ...recent7.map((r) => r.minutes));
    return { latest, recent7, avgMinutes, maxMinutes };
  }, [sleepLogs]);

  return (
    <section className="db-panel db-cozy-panel" aria-label="Cozy Desk Dashboard">
      <div className="db-cozy-media">
        <img src={scene.src} alt={`Cozy Desk ${scene.label}`} className="db-cozy-media-img" />
        <div className="db-cozy-media-scrim" aria-hidden="true" />
        <div className="db-cozy-media-overlay">
          <div className="db-panel-head">
            <span className="db-cozy-kicker">Cozy Desk</span>
            <div className="db-cozy-scene-pills" role="group" aria-label="บรรยากาศห้อง">
              {Object.entries(COZY_SCENES).map(([key, item]) => (
                <button
                  key={key}
                  type="button"
                  className={`db-cozy-scene-btn${sceneKey === key ? " is-active" : ""}`}
                  onClick={() => setSceneKey(key)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="db-cozy-room-foot">
            <div>
              <strong>ห้องทำงาน 2D</strong>
              <span>{unreadCount > 0 ? `มีข้อความใหม่ ${unreadCount}` : "พร้อมโฟกัสและบันทึกการนอน"}</span>
            </div>
            {onOpenCozyDesk && (
              <button type="button" className="db-cozy-enter-btn" onClick={onOpenCozyDesk}>
                เข้าห้อง →
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="db-cozy-stats-side">
        <div className="db-panel-head">
          <h3 className="db-panel-title">สรุปการนอน (Cozy Desk)</h3>
          <span className="db-panel-meta">เป้าหมาย 8 ชม.</span>
        </div>

        <div className="db-cozy-metrics-row">
          <span className="db-cozy-metric-chip is-accent">
            ล่าสุด {isGuest ? "–" : formatSleepMinutesShort(sleepMetrics.latest?.minutes)}
          </span>
          <span className="db-cozy-metric-chip">
            เฉลี่ย {isGuest ? "–" : formatSleepMinutesShort(sleepMetrics.avgMinutes)}
          </span>
          {sleepMetrics.latest?.score != null && (
            <span className="db-cozy-metric-chip">คะแนน {sleepMetrics.latest.score}</span>
          )}
        </div>

        {sleepMetrics.recent7.length > 0 ? (
          <div className="db-cozy-sleep-bars" aria-label="กราฟการนอน 7 คืนล่าสุด">
            {sleepMetrics.recent7.map((item) => {
              const pct = Math.max(14, Math.round((item.minutes / sleepMetrics.maxMinutes) * 100));
              const dayLbl = item.date ? item.date.slice(8, 10) : "·";
              return (
                <div key={item.id} className="db-cozy-bar-col" title={`${item.date}: ${formatSleepMinutesShort(item.minutes)}`}>
                  <span className="db-cozy-bar-hrs">{(item.minutes / 60).toFixed(1)}</span>
                  <span className="db-cozy-bar-track" aria-hidden="true">
                    <span className="db-cozy-bar-fill" style={{ height: `${pct}%` }} />
                  </span>
                  <span className="db-cozy-bar-lbl">{dayLbl}</span>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="db-empty-inline">
            {isGuest
              ? "เข้าสู่ระบบเพื่อดูข้อมูลการนอนจาก Cozy Desk"
              : "ยังไม่มีบันทึกการนอน — เปิด Cozy Desk เพื่อเริ่มบันทึกคืนแรก"}
          </div>
        )}
      </div>
    </section>
  );
}
