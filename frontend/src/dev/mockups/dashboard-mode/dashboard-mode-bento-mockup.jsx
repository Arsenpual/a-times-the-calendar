import React, { useEffect, useMemo, useState } from "react";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import "./dashboard-mode-bento-mockup.css";

const BASE_COZY_IMG = `${import.meta.env.BASE_URL}cozy-desk/images/`;
const AI_AVATAR_URL = `${import.meta.env.BASE_URL}mr_zettascale_avatar_profile.png`;

const WEEK_DATA = [
  { key: "mon", label: "จ", full: "วันจันทร์", hours: 6.5, focus: 4.5, other: 2.0 },
  { key: "tue", label: "อ", full: "วันอังคาร", hours: 6.0, focus: 4.0, other: 2.0 },
  { key: "wed", label: "พ", full: "วันพุธ", hours: 7.5, focus: 5.4, other: 2.1 },
  { key: "thu", label: "พฤ", full: "วันพฤหัสบดี", hours: 6.5, focus: 4.5, other: 2.0 },
  { key: "fri", label: "ศ", full: "วันศุกร์", hours: 5.5, focus: 3.5, other: 2.0 },
  { key: "sat", label: "ส", full: "วันเสาร์", hours: 4.5, focus: 1.8, other: 2.7 },
  { key: "sun", label: "อา", full: "วันอาทิตย์", hours: 4.0, focus: 1.2, other: 2.8 },
];

const INITIAL_REMINDERS = [
  { id: "r1", time: "09:00", text: "เช็กตาราง Google Calendar", done: true },
  { id: "r2", time: "14:00", text: "ส่งสรุปฟีดแบ็ก Mockup", done: false },
  { id: "r3", time: "18:30", text: "วิ่งโซน 2 รอบสวน", done: false },
  { id: "r4", time: "22:00", text: "บันทึกเวลานอน Cozy Desk", done: false },
];

const COZY_SCENES = {
  morning: { label: "เช้า", src: `${BASE_COZY_IMG}cozy_window_morning_1796104407482.jpg` },
  afternoon: { label: "บ่าย", src: `${BASE_COZY_IMG}cozy_window_afternoon_1796104408795.jpg` },
  night: { label: "ค่ำ", src: `${BASE_COZY_IMG}cozy_window_night_1796104410255.jpg` },
};

const INITIAL_NOTIFICATIONS = [
  { id: "n1", channel: "Telegram", time: "2 น.", title: "อีก 15 นาทีเริ่ม: สรุปแผน Sprint", unread: true },
  { id: "n2", channel: "MR. Zettascale", time: "18 น.", title: "พร้อมร่างตาราง Deep Work 15:00 น.", unread: true },
  { id: "n3", channel: "Web Push", time: "1 ชม.", title: "Reminder: ดื่มน้ำ & พักสายตาครบ 4 รอบ", unread: true },
  { id: "n4", channel: "Google Calendar", time: "08:30", title: "ซิงก์กิจกรรม 3 รายการเรียบร้อย", unread: false },
  { id: "n5", channel: "Telegram", time: "เมื่อวาน", title: "บันทึกการนอน 7 ชม. 20 นาทีแล้ว", unread: false },
];

const INITIAL_AI_MESSAGES = [
  {
    id: "m1",
    role: "assistant",
    text: "ช่วง 15:00–16:30 น. วันนี้คุณว่างอยู่ครับ ให้ผมจองเป็น Deep Work ลงปฏิทินให้ไหม?",
    draft: { title: "Deep Work · Bento Widget", time: "วันนี้ 15:00 – 16:00", status: "pending" },
  },
];

function ModeIcon({ name }) {
  const icons = {
    dashboard: (
      <>
        <rect x="3" y="3" width="8" height="8" rx="2" />
        <rect x="13" y="3" width="8" height="5" rx="2" />
        <rect x="13" y="10" width="8" height="11" rx="2" />
        <rect x="3" y="13" width="8" height="8" rx="2" />
      </>
    ),
    activity: (
      <>
        <rect x="4" y="5" width="16" height="16" rx="3" />
        <path d="M8 3v4m8-4v4M4 10h16" />
      </>
    ),
    reminder: <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" />,
    cozy: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" />,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

export default function DashboardModeBentoMockup() {
  const [darkMode, setDarkMode] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [selectedDayIdx, setSelectedDayIdx] = useState(2);
  const [reminders, setReminders] = useState(INITIAL_REMINDERS);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(25 * 60);
  const [cozySceneKey, setCozySceneKey] = useState("night");
  const [activeSound, setActiveSound] = useState("rain");
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [aiMessages, setAiMessages] = useState(INITIAL_AI_MESSAGES);
  const [aiInput, setAiInput] = useState("");
  const [toast, setToast] = useState("");

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!timerRunning) return undefined;
    const id = setInterval(() => {
      setTimerSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const clock = useMemo(() => {
    const dateText = new Intl.DateTimeFormat("th-TH", {
      weekday: "long",
      day: "numeric",
      month: "short",
    }).format(now);
    const hours = String(now.getHours()).padStart(2, "0");
    const minutes = String(now.getMinutes()).padStart(2, "0");
    return { dateText, hours, minutes };
  }, [now]);

  const selectedDay = WEEK_DATA[selectedDayIdx] || WEEK_DATA[0];
  const unreadNotifs = notifications.filter((n) => n.unread).length;
  const cozyScene = COZY_SCENES[cozySceneKey] || COZY_SCENES.night;

  const formattedTimer = useMemo(() => {
    const m = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
    const s = String(timerSeconds % 60).padStart(2, "0");
    return `${m}:${s}`;
  }, [timerSeconds]);

  const triggerJump = (label) => setToast(`Mockup: เปิด ${label}`);

  const toggleReminder = (id) => {
    setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, done: !r.done } : r)));
  };

  const markNotifRead = (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
  };

  const markAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const confirmDraft = (msgId) => {
    setAiMessages((prev) =>
      prev.map((m) => (m.id === msgId && m.draft ? { ...m, draft: { ...m.draft, status: "confirmed" } } : m))
    );
    setToast("ยืนยันร่างกิจกรรมลง Activity Mode แล้ว (จำลอง)");
  };

  const sendAiPrompt = (e) => {
    e.preventDefault();
    const text = aiInput.trim();
    if (!text) return;
    setAiMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text },
      {
        id: `a-${Date.now() + 1}`,
        role: "assistant",
        text: `เตรียมร่าง "${text}" ไว้ให้แล้วครับ กดยืนยันเพื่อลงปฏิทินได้เลย`,
        draft: { title: text.slice(0, 26), time: "วันนี้ 16:00 – 16:45", status: "pending" },
      },
    ]);
    setAiInput("");
  };

  return (
    <div className={`bento-dash-page${darkMode ? " is-dark" : ""}`}>
      {toast && (
        <div className="gw-toast" role="status">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast("")}>ปิด</button>
        </div>
      )}

      <main className="gw-grid" aria-label="Bento Giant Widgets Dashboard">
        {/* WIDGET 1: GIANT CLOCK & MODE DOCK */}
        <section className="gw-tile gw-tile--clock" aria-label="เวลาและสลับโหมด">
          <div className="gw-top">
            <BrandWordmark className="gw-wordmark" />
            <div className="gw-clock-tools">
              <span className="gw-kbd-pill">Ctrl+Alt+D</span>
              <button
                type="button"
                className="gw-icon-circle"
                onClick={() => setDarkMode((d) => !d)}
                aria-label="สลับธีม"
              >
                {darkMode ? "☀" : "☾"}
              </button>
            </div>
          </div>

          <div className="gw-giant-clock">
            <time className="gw-giant-time" dateTime={now.toISOString()}>
              {clock.hours}
              <em>:</em>
              {clock.minutes}
            </time>
            <span className="gw-giant-date">{clock.dateText}</span>
          </div>

          <nav className="gw-mode-dock" aria-label="4 โหมดหลัก">
            <button type="button" className="gw-mode-btn is-active" aria-current="page">
              <ModeIcon name="dashboard" />
              <span>Bento</span>
            </button>
            <button type="button" className="gw-mode-btn" onClick={() => triggerJump("Activity Mode")}>
              <ModeIcon name="activity" />
              <span>Activity</span>
            </button>
            <button type="button" className="gw-mode-btn" onClick={() => triggerJump("Reminder Mode")}>
              <ModeIcon name="reminder" />
              <span>Reminder</span>
            </button>
            <button type="button" className="gw-mode-btn" onClick={() => triggerJump("Cozy Desk")}>
              <ModeIcon name="cozy" />
              <span>Cozy</span>
            </button>
          </nav>
        </section>

        {/* WIDGET 2: GIANT ACTIVITY FOCUS WIDGET */}
        <section className="gw-tile gw-tile--activity" aria-label="Activity Mode Widget">
          <div className="gw-top">
            <span className="gw-label">Activity · Week Spine</span>
            <button type="button" className="gw-pill-btn" onClick={() => triggerJump("Activity Mode")}>
              เปิดเต็มจอ →
            </button>
          </div>

          <div className="gw-activity-hero">
            <div className="gw-big-metric">
              <strong>40.5</strong>
              <span>ชม. สัปดาห์นี้</span>
            </div>
            <span className="gw-selected-day-pill">
              {selectedDay.full} · โฟกัส {selectedDay.focus.toFixed(1)} ชม.
            </span>
          </div>

          <div className="gw-capsule-bars" role="group" aria-label="กราฟชั่วโมงรายวัน">
            {WEEK_DATA.map((day, idx) => {
              const isSelected = idx === selectedDayIdx;
              return (
                <button
                  key={day.key}
                  type="button"
                  className={`gw-capsule-col${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => setSelectedDayIdx(idx)}
                >
                  <span className="gw-capsule-track" aria-hidden="true">
                    <span className="gw-capsule-other" style={{ height: `${Math.round((day.other / 8) * 100)}%` }} />
                    <span className="gw-capsule-focus" style={{ height: `${Math.round((day.focus / 8) * 100)}%` }} />
                  </span>
                  <span className="gw-capsule-lbl">{day.label}</span>
                </button>
              );
            })}
          </div>

          <div className="gw-next-up-bar">
            <div className="gw-next-up-info">
              <time className="gw-next-time">13:30</time>
              <div>
                <span className="gw-next-title">ออกแบบ Bento Widget Mode</span>
                <span className="gw-next-sub">ถัดไป · ซิงก์ Google Calendar แล้ว</span>
              </div>
            </div>
          </div>
        </section>

        {/* WIDGET 3: GIANT ORANGE POMODORO & REMINDER HERO */}
        <section className="gw-tile gw-tile--reminder" aria-label="Reminder & Timer Widget">
          <div className="gw-top">
            <span className="gw-label">Reminder · Focus</span>
            <button type="button" className="gw-pill-btn" onClick={() => triggerJump("Reminder Mode")}>
              ทั้งหมด →
            </button>
          </div>

          <div className="gw-timer-block">
            <strong className="gw-giant-timer">{formattedTimer}</strong>
            <button type="button" className="gw-timer-play" onClick={() => setTimerRunning((r) => !r)}>
              {timerRunning ? "⏸ พัก" : "▶ เริ่ม"}
            </button>
          </div>

          <ul className="gw-rem-pills gw-scroll">
            {reminders.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`gw-rem-pill${item.done ? " is-done" : ""}`}
                  aria-pressed={item.done}
                  onClick={() => toggleReminder(item.id)}
                >
                  <span className="gw-rem-dot" aria-hidden="true">{item.done ? "✓" : ""}</span>
                  <span>{item.text}</span>
                  <time>{item.time}</time>
                </button>
              </li>
            ))}
          </ul>
        </section>

        {/* WIDGET 4: GIANT FULL-BLEED COZY DESK WIDGET */}
        <section className="gw-tile gw-tile--cozy" aria-label="Cozy Desk Widget">
          <img src={cozyScene.src} alt={`Cozy Desk ${cozyScene.label}`} className="gw-cozy-bg" />
          <div className="gw-cozy-scrim" aria-hidden="true" />
          <div className="gw-cozy-content">
            <div className="gw-top">
              <div className="gw-cozy-badges">
                <span className="gw-glass-chip">● โฟกัส 45 นาที</span>
                <span className="gw-glass-chip">💤 นอน 7h 20m</span>
              </div>
              <button type="button" className="gw-pill-btn" onClick={() => triggerJump("Cozy Desk")}>
                เข้าห้อง →
              </button>
            </div>

            <div className="gw-cozy-bottom">
              <div>
                <h2 className="gw-cozy-title">Cozy Desk</h2>
                <div className="gw-cozy-controls">
                  {Object.entries(COZY_SCENES).map(([key, scene]) => (
                    <button
                      key={key}
                      type="button"
                      className={`gw-cozy-btn${cozySceneKey === key ? " is-active" : ""}`}
                      onClick={() => setCozySceneKey(key)}
                    >
                      {scene.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="gw-cozy-controls">
                {[
                  { id: "rain", label: "🌧 ฝนตก" },
                  { id: "lofi", label: "🎧 Lo-fi" },
                  { id: "cafe", label: "☕ คาเฟ่" },
                ].map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`gw-cozy-btn${activeSound === s.id ? " is-active" : ""}`}
                    onClick={() => setActiveSound(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* WIDGET 5: GIANT MR. ZETTASCALE AI WIDGET */}
        <section className="gw-tile gw-tile--ai" aria-label="AI Assistant Widget">
          <div className="gw-top">
            <div className="gw-ai-head">
              <img
                src={AI_AVATAR_URL}
                alt="MR. Zettascale"
                className="gw-ai-avatar"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <div>
                <h2>MR. Zettascale</h2>
                <span>● ผู้ช่วย AI พร้อมร่างตาราง</span>
              </div>
            </div>
          </div>

          <div className="gw-ai-feed gw-scroll" aria-live="polite">
            {aiMessages.map((msg) => (
              <div key={msg.id} className={`gw-ai-msg is-${msg.role}`}>
                <div>{msg.text}</div>
                {msg.draft && (
                  <div className="gw-ai-draft">
                    <div>
                      <strong>{msg.draft.title}</strong>
                      <span>
                        {msg.draft.time} · {msg.draft.status === "confirmed" ? "บันทึกแล้ว ✓" : "รอยืนยัน"}
                      </span>
                    </div>
                    {msg.draft.status === "pending" && (
                      <button type="button" className="gw-ai-confirm" onClick={() => confirmDraft(msg.id)}>
                        ยืนยัน
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <form className="gw-ai-input-bar" onSubmit={sendAiPrompt}>
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="พิมพ์สั่งผู้ช่วย AI..."
              aria-label="ส่งข้อความถึง MR. Zettascale"
            />
            <button type="submit">ส่ง</button>
          </form>
        </section>

        {/* WIDGET 6: GIANT NOTIFICATIONS STACK WIDGET */}
        <section className="gw-tile gw-tile--notifications" aria-label="Notifications Widget">
          <div className="gw-top">
            <span className="gw-label">การแจ้งเตือน</span>
            {unreadNotifs > 0 && (
              <button type="button" className="gw-pill-btn" onClick={markAllRead}>
                อ่านทั้งหมด
              </button>
            )}
          </div>

          <div className="gw-notif-hero">
            <strong>{unreadNotifs}</strong>
            <span>รายการใหม่</span>
          </div>

          <ul className="gw-notif-stack gw-scroll">
            {notifications.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={`gw-notif-card${n.unread ? " is-unread" : ""}`}
                  onClick={() => markNotifRead(n.id)}
                >
                  <div className="gw-notif-meta">
                    <span>{n.channel}</span>
                    <time>{n.time}</time>
                  </div>
                  <span className="gw-notif-title">{n.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
