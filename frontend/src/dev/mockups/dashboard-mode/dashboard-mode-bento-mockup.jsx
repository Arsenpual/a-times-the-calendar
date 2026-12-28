import React, { useEffect, useMemo, useState } from "react";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import "./dashboard-mode-bento-mockup.css";

const BASE_COZY_IMG = `${import.meta.env.BASE_URL}cozy-desk/images/`;
const AI_AVATAR_URL = `${import.meta.env.BASE_URL}mr_zettascale_avatar_profile.png`;

const WEEK_DATA = [
  { key: "mon", label: "จ", full: "วันจันทร์", hours: 6.5, focus: 4.5, other: 2.0 },
  { key: "tue", label: "อ", full: "วันอังคาร", hours: 6.0, focus: 4.0, other: 2.0 },
  { key: "wed", label: "พ", full: "วันพุธ", hours: 7.5, focus: 5.2, other: 2.3 },
  { key: "thu", label: "พฤ", full: "วันพฤหัสบดี", hours: 6.5, focus: 4.5, other: 2.0 },
  { key: "fri", label: "ศ", full: "วันศุกร์", hours: 5.5, focus: 3.5, other: 2.0 },
  { key: "sat", label: "ส", full: "วันเสาร์", hours: 4.5, focus: 1.5, other: 3.0 },
  { key: "sun", label: "อา", full: "วันอาทิตย์", hours: 4.0, focus: 1.0, other: 3.0 },
];

const TODAY_AGENDA = [
  { id: "a1", time: "10:00", title: "สรุปแผน Sprint & รีวิว UI", sub: "งานโฟกัส · Google Calendar", toneClass: "is-orange-dark", isNow: true },
  { id: "a2", time: "13:30", title: "ออกแบบ Bento Dashboard Mode", sub: "โปรเจกต์หลัก · 90 นาที", toneClass: "is-orange-light", isNow: false },
  { id: "a3", time: "15:30", title: "ตรวจ PR & ปรับจูนธีมสีครีม-ส้ม", sub: "Frontend · 45 นาที", toneClass: "is-orange-dark", isNow: false },
  { id: "a4", time: "17:30", title: "วิ่งโซน 2 รอบสวน 45 นาที", sub: "สุขภาพ · Activity Mode", toneClass: "is-charcoal", isNow: false },
  { id: "a5", time: "20:30", title: "อ่านหนังสือ & สรุปบันทึกประจำวัน", sub: "พักผ่อน · 60 นาที", toneClass: "is-orange-light", isNow: false },
];

const INITIAL_REMINDERS = [
  { id: "r1", time: "09:00", text: "เช็กตารางวันนี้จาก Google Calendar", type: "Routine", done: true },
  { id: "r2", time: "11:30", text: "ดื่มน้ำ 1 แก้ว & พักสายตา 20 วินาที", type: "Interval", done: true },
  { id: "r3", time: "14:00", text: "ส่งสรุปฟีดแบ็ก Mockup ให้ทีม", type: "Once-At", done: false },
  { id: "r4", time: "16:00", text: "ยืดเหยียดคอและไหล่ 5 นาที", type: "Interval", done: false },
  { id: "r5", time: "18:30", text: "ยืดเส้นหลังออกกำลังกาย 10 นาที", type: "Routine", done: false },
  { id: "r6", time: "21:00", text: "เตรียมชุดและอุปกรณ์สำหรับพรุ่งนี้", type: "Once-At", done: false },
  { id: "r7", time: "22:00", text: "บันทึกเวลานอนใน Cozy Desk", type: "Routine", done: false },
];

const COZY_SCENES = {
  morning: {
    label: "เช้า",
    src: `${BASE_COZY_IMG}cozy_window_morning_1796104407482.jpg`,
    alt: "ห้อง Cozy Desk ยามเช้าพร้อมแสงแดดอ่อน",
  },
  afternoon: {
    label: "บ่าย",
    src: `${BASE_COZY_IMG}cozy_window_afternoon_1796104408795.jpg`,
    alt: "ห้อง Cozy Desk ยามบ่าย",
  },
  night: {
    label: "ค่ำ",
    src: `${BASE_COZY_IMG}cozy_window_night_1796104410255.jpg`,
    alt: "ห้อง Cozy Desk ยามค่ำพร้อมแสงโคมไฟอุ่น",
  },
};

const INITIAL_NOTIFICATIONS = [
  {
    id: "n1",
    channel: "Telegram",
    channelClass: "is-telegram",
    time: "2 นาทีที่แล้ว",
    title: "แจ้งเตือนก่อนเริ่มกิจกรรม 15 นาที",
    desc: "สรุปแผน Sprint & รีวิว UI เริ่มเวลา 10:00 น.",
    unread: true,
  },
  {
    id: "n2",
    channel: "MR. Zettascale",
    channelClass: "is-ai",
    time: "18 นาทีที่แล้ว",
    title: "พร้อมร่างตารางช่วงบ่ายให้คุณแล้ว",
    desc: "พบช่วงว่าง 15:00–16:30 น. แนะนำจัดเป็น Deep Work 1 บล็อก",
    unread: true,
  },
  {
    id: "n3",
    channel: "Web Push",
    channelClass: "is-push",
    time: "1 ชม. ที่แล้ว",
    title: "Reminder: ดื่มน้ำ & พักสายตา",
    desc: "ทำสำเร็จต่อเนื่อง 4 รอบวันนี้แล้ว",
    unread: true,
  },
  {
    id: "n4",
    channel: "Google Calendar",
    channelClass: "is-calendar",
    time: "วันนี้ 08:30",
    title: "ซิงก์ปฏิทินเรียบร้อย",
    desc: "อัปเดต 3 กิจกรรมใหม่สำหรับสัปดาห์นี้",
    unread: false,
  },
  {
    id: "n5",
    channel: "Telegram",
    channelClass: "is-telegram",
    time: "เมื่อวาน 22:15",
    title: "สรุปเวลานอนประจำวัน",
    desc: "บันทึกการนอน 7 ชม. 20 นาที ตรงตามเป้าหมายแล้ว",
    unread: false,
  },
  {
    id: "n6",
    channel: "Web Push",
    channelClass: "is-push",
    time: "เมื่อวาน 18:30",
    title: "Reminder: ออกกำลังกายครบตามเป้า",
    desc: "สะสมครบ 4 วันติดต่อกันในสัปดาห์นี้",
    unread: false,
  },
];

const INITIAL_AI_MESSAGES = [
  {
    id: "m1",
    role: "assistant",
    text: "สวัสดีครับ วันนี้คุณมีกิจกรรมหลัก 3 รายการ และมีช่วงว่าง 15:00–16:30 น. เหมาะกับการทำ Deep Work หรือเปิด Cozy Desk โฟกัสสั้นๆ ครับ",
    draft: {
      title: "Deep Work · เก็บงาน Bento Dashboard",
      time: "วันนี้ 15:00 – 16:00",
      status: "pending",
    },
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
        <path d="M8 3v4m8-4v4M4 10h16m-12 4h3m2 3h3" />
      </>
    ),
    reminder: <path d="M6 9a6 6 0 0 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9m4 12h4" />,
    cozy: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z" />,
  };
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[name]}
    </svg>
  );
}

export default function DashboardModeBentoMockup() {
  const [darkMode, setDarkMode] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [selectedDayIdx, setSelectedDayIdx] = useState(2);
  const [reminders, setReminders] = useState(INITIAL_REMINDERS);
  const [reminderFilter, setReminderFilter] = useState("all");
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
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(now);
    const timeText = new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
    return { dateText, timeText };
  }, [now]);

  const selectedDay = WEEK_DATA[selectedDayIdx] || WEEK_DATA[0];
  const doneReminders = reminders.filter((r) => r.done).length;
  const unreadNotifs = notifications.filter((n) => n.unread).length;
  const cozyScene = COZY_SCENES[cozySceneKey] || COZY_SCENES.night;

  const filteredReminders = useMemo(() => {
    if (reminderFilter === "all") return reminders;
    return reminders.filter((r) => r.type.toLowerCase() === reminderFilter);
  }, [reminders, reminderFilter]);

  const formattedTimer = useMemo(() => {
    const m = String(Math.floor(timerSeconds / 60)).padStart(2, "0");
    const s = String(timerSeconds % 60).padStart(2, "0");
    return `${m}:${s}`;
  }, [timerSeconds]);

  const triggerModeJump = (label) => {
    setToast(`Mockup: จำลองการสลับไปที่ ${label}`);
  };

  const toggleReminder = (id) => {
    setReminders((prev) => prev.map((r) => (r.id === id ? { ...r, done: !r.done } : r)));
  };

  const markNotifRead = (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
  };

  const markAllNotifsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  };

  const handleDraftAction = (msgId, status) => {
    setAiMessages((prev) =>
      prev.map((m) => (m.id === msgId && m.draft ? { ...m, draft: { ...m.draft, status } } : m))
    );
    setToast(
      status === "confirmed"
        ? "ยืนยันร่างกิจกรรมลง Activity Mode แล้ว (จำลอง)"
        : "ยกเลิกร่างกิจกรรมแล้ว"
    );
  };

  const sendAiPrompt = (promptText) => {
    const text = promptText.trim();
    if (!text) return;
    const userMsg = { id: `u-${Date.now()}`, role: "user", text };
    const replyMsg = {
      id: `a-${Date.now() + 1}`,
      role: "assistant",
      text: `รับทราบครับเรื่อง "${text}" — ผมเตรียมร่างกิจกรรมให้คุณตรวจสอบก่อนบันทึกครับ`,
      draft: {
        title: text.length > 28 ? `${text.slice(0, 28)}…` : text,
        time: "วันนี้ 16:00 – 16:45",
        status: "pending",
      },
    };
    setAiMessages((prev) => [...prev, userMsg, replyMsg]);
    setAiInput("");
  };

  return (
    <div className={`bento-dash-page${darkMode ? " is-dark" : ""}`}>
      {toast && (
        <div className="bento-dash-toast" role="status">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast("")}>ปิด</button>
        </div>
      )}

      <main className="bento-dash-grid" aria-label="Bento Dashboard Mode">
        {/* 0. Command Hub & Mode Switcher Tile */}
        <article className="bd-card bd-card--hub">
          <div className="bd-hub-top">
            <BrandWordmark className="bd-hub-wordmark" />
            <button
              type="button"
              className="bd-theme-btn"
              onClick={() => setDarkMode((d) => !d)}
              title={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
              aria-label={darkMode ? "สลับเป็นโหมดสว่าง" : "สลับเป็นโหมดมืด"}
            >
              {darkMode ? "☀" : "☾"}
            </button>
          </div>

          <div className="bd-hub-clock-box" aria-label="วันและเวลาปัจจุบัน">
            <time className="bd-hub-time" dateTime={now.toISOString()}>
              {clock.timeText}
            </time>
            <span className="bd-hub-date">{clock.dateText}</span>
          </div>

          <nav className="bd-hub-modes" aria-label="สลับ 4 โหมดหลัก">
            <button type="button" className="bd-mode-tile-btn is-active" aria-current="page">
              <ModeIcon name="dashboard" />
              <span>Dashboard</span>
            </button>
            <button
              type="button"
              className="bd-mode-tile-btn"
              onClick={() => triggerModeJump("Activity Mode")}
            >
              <ModeIcon name="activity" />
              <span>Activity</span>
            </button>
            <button
              type="button"
              className="bd-mode-tile-btn"
              onClick={() => triggerModeJump("Reminder Mode")}
            >
              <ModeIcon name="reminder" />
              <span>Reminder</span>
            </button>
            <button
              type="button"
              className="bd-mode-tile-btn"
              onClick={() => triggerModeJump("Cozy Desk")}
            >
              <ModeIcon name="cozy" />
              <span>Cozy Desk</span>
              {unreadNotifs > 0 && <span className="bd-mode-badge">{unreadNotifs}</span>}
            </button>
          </nav>

          <div className="bd-hub-kpis">
            <div className="bd-hub-kpi">
              <span>สัปดาห์นี้</span>
              <strong>40.5 ชม.</strong>
            </div>
            <div className="bd-hub-kpi">
              <span>Reminder</span>
              <strong>{doneReminders}/{reminders.length} เสร็จ</strong>
            </div>
            <div className="bd-hub-kpi">
              <span>Cozy Focus</span>
              <strong>45 นาที</strong>
            </div>
            <div className="bd-hub-kpi">
              <span>แจ้งเตือนใหม่</span>
              <strong>{unreadNotifs} รายการ</strong>
            </div>
          </div>

          <div className="bd-hub-foot">
            <span>Mode 4 · Bento</span>
            <span className="bd-hub-kbd" title="คีย์ลัดเปิด/ปิด Mockup นี้">
              <kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>D</kbd>
            </span>
          </div>
        </article>

        {/* 1. Activity Mode Bento Tile */}
        <article className="bd-card bd-card--activity">
          <div className="bd-card-head">
            <div>
              <span className="bd-card-eyebrow">01 · Activity Mode</span>
              <h2 className="bd-card-title">Week Spine &amp; คิวกิจกรรมวันนี้</h2>
            </div>
            <button
              type="button"
              className="bd-jump-btn"
              onClick={() => triggerModeJump("Activity Mode")}
            >
              เปิด Activity →
            </button>
          </div>

          <div className="bd-activity-stack">
            <div className="bd-week-panel">
              <div className="bd-week-summary-row">
                <strong>{selectedDay.full}</strong>
                <span>
                  รวม {selectedDay.hours.toFixed(1)} ชม. · โฟกัส {selectedDay.focus.toFixed(1)} ชม.
                </span>
              </div>

              <div className="bd-week-bars" role="group" aria-label="เลือกดูชั่วโมงแต่ละวัน">
                {WEEK_DATA.map((day, idx) => {
                  const isSelected = idx === selectedDayIdx;
                  const focusPct = Math.round((day.focus / 8) * 100);
                  const otherPct = Math.round((day.other / 8) * 100);
                  return (
                    <button
                      key={day.key}
                      type="button"
                      className={`bd-day-bar${isSelected ? " is-selected" : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedDayIdx(idx)}
                    >
                      <span className="bd-day-hrs">{day.hours.toFixed(1)}</span>
                      <span className="bd-bar-track" aria-hidden="true">
                        <span className="bd-bar-other" style={{ height: `${otherPct}%` }} />
                        <span className="bd-bar-focus" style={{ height: `${focusPct}%` }} />
                      </span>
                      <span className="bd-day-lbl">{day.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bd-agenda-panel">
              <div className="bd-agenda-head">
                <span>คิวกิจกรรมถัดไป</span>
                <span className="bd-gcal-badge">● GCal ซิงก์แล้ว</span>
              </div>
              <ul className="bd-agenda-list bd-scroll">
                {TODAY_AGENDA.map((item) => (
                  <li key={item.id} className={`bd-agenda-item${item.isNow ? " is-now" : ""}`}>
                    <span className={`bd-agenda-stripe ${item.toneClass}`} />
                    <time className="bd-agenda-time">{item.time}</time>
                    <div>
                      <span className="bd-agenda-title">{item.title}</span>
                      <span className="bd-agenda-sub">{item.sub}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </article>

        {/* 2. AI Assistant (MR. Zettascale) Bento Tile */}
        <article className="bd-card bd-card--ai">
          <div className="bd-card-head">
            <div className="bd-ai-profile">
              <img
                src={AI_AVATAR_URL}
                alt="MR. Zettascale"
                className="bd-ai-avatar"
                onError={(e) => {
                  e.currentTarget.style.display = "none";
                }}
              />
              <div>
                <span className="bd-card-eyebrow">02 · AI Assistant</span>
                <h2 className="bd-card-title">MR. Zettascale</h2>
              </div>
            </div>
            <span className="bd-ai-status-pill">● พร้อมช่วย</span>
          </div>

          <div className="bd-ai-chat-feed bd-scroll" aria-live="polite">
            {aiMessages.map((msg) => (
              <div key={msg.id} className={`bd-ai-bubble is-${msg.role}`}>
                <div>{msg.text}</div>
                {msg.draft && (
                  <div className="bd-ai-draft-card">
                    <div>
                      <strong>ร่างกิจกรรม: {msg.draft.title}</strong>
                      <span>
                        {msg.draft.time} ·{" "}
                        {msg.draft.status === "confirmed"
                          ? "บันทึกแล้ว"
                          : msg.draft.status === "dismissed"
                            ? "ยกเลิกแล้ว"
                            : "รอยืนยันก่อนลงปฏิทิน"}
                      </span>
                    </div>
                    {msg.draft.status === "pending" && (
                      <div className="bd-ai-draft-actions">
                        <button
                          type="button"
                          className="bd-ai-btn-confirm"
                          onClick={() => handleDraftAction(msg.id, "confirmed")}
                        >
                          ยืนยัน
                        </button>
                        <button
                          type="button"
                          className="bd-ai-btn-dismiss"
                          onClick={() => handleDraftAction(msg.id, "dismissed")}
                        >
                          ข้าม
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="bd-ai-chips">
            {["สรุปงานวันนี้", "จัดเวลาพักช่วงบ่าย", "ร่างแผนอ่านหนังสือ"].map((chip) => (
              <button
                key={chip}
                type="button"
                className="bd-ai-chip"
                onClick={() => sendAiPrompt(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <form
            className="bd-ai-composer"
            onSubmit={(e) => {
              e.preventDefault();
              sendAiPrompt(aiInput);
            }}
          >
            <input
              type="text"
              value={aiInput}
              onChange={(e) => setAiInput(e.target.value)}
              placeholder="สั่ง MR. Zettascale ร่างกิจกรรมหรือสรุปวัน..."
              aria-label="ส่งข้อความถึงผู้ช่วย AI"
            />
            <button type="submit">ส่ง</button>
          </form>
        </article>

        {/* 3. Reminder Mode Bento Tile */}
        <article className="bd-card bd-card--reminder">
          <div className="bd-card-head">
            <div>
              <span className="bd-card-eyebrow">03 · Reminder Mode</span>
              <h2 className="bd-card-title">แจ้งเตือน &amp; โฟกัสไทเมอร์</h2>
            </div>
            <button
              type="button"
              className="bd-jump-btn"
              onClick={() => triggerModeJump("Reminder Mode")}
            >
              ทั้งหมด →
            </button>
          </div>

          <div className="bd-timer-strip">
            <div>
              <strong>{formattedTimer}</strong>
              <span>Pomodoro Timer · รอบที่ 2/4</span>
            </div>
            <button
              type="button"
              className="bd-timer-btn"
              onClick={() => setTimerRunning((r) => !r)}
            >
              {timerRunning ? "พักไว้" : "เริ่มจับเวลา"}
            </button>
          </div>

          <div className="bd-reminder-toolbar">
            <div className="bd-filter-group" role="group" aria-label="กรองประเภท Reminder">
              {[
                { id: "all", label: "ทั้งหมด" },
                { id: "routine", label: "Routine" },
                { id: "once-at", label: "Once-At" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`bd-filter-btn${reminderFilter === f.id ? " is-active" : ""}`}
                  onClick={() => setReminderFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span style={{ fontSize: 11.5, color: "var(--bd-muted)", fontVariantNumeric: "tabular-nums" }}>
              {doneReminders}/{reminders.length} เสร็จแล้ว
            </span>
          </div>

          <ul className="bd-reminder-list bd-scroll">
            {filteredReminders.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={`bd-reminder-btn${item.done ? " is-done" : ""}`}
                  aria-pressed={item.done}
                  onClick={() => toggleReminder(item.id)}
                >
                  <span className="bd-check" aria-hidden="true">
                    {item.done ? "✓" : ""}
                  </span>
                  <time>{item.time}</time>
                  <span className="bd-reminder-text">{item.text}</span>
                  <span className="bd-type-tag">{item.type}</span>
                </button>
              </li>
            ))}
          </ul>
        </article>

        {/* 4. Cozy Desk Bento Tile */}
        <article className="bd-card bd-card--cozy">
          <div className="bd-cozy-media">
            <img src={cozyScene.src} alt={cozyScene.alt} className="bd-cozy-img" />
            <div className="bd-cozy-scrim" aria-hidden="true" />
            <div className="bd-cozy-overlay">
              <span style={{ fontSize: 11.5, fontWeight: 700 }}>04 · Cozy Desk</span>
              <div className="bd-cozy-scene-pills" role="group" aria-label="เลือกบรรยากาศห้อง">
                {Object.entries(COZY_SCENES).map(([key, scene]) => (
                  <button
                    key={key}
                    type="button"
                    className={`bd-cozy-scene-btn${cozySceneKey === key ? " is-active" : ""}`}
                    onClick={() => setCozySceneKey(key)}
                  >
                    {scene.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="bd-cozy-body">
            <div className="bd-card-head">
              <h2 className="bd-card-title">สถานะโต๊ะทำงาน &amp; การนอน</h2>
              <button
                type="button"
                className="bd-jump-btn"
                onClick={() => triggerModeJump("Cozy Desk")}
              >
                เข้าห้อง →
              </button>
            </div>

            <div className="bd-cozy-stats">
              <div className="bd-cozy-stat-box">
                <span>โฟกัสวันนี้</span>
                <strong>45 นาที · 2 รอบ</strong>
              </div>
              <div className="bd-cozy-stat-box">
                <span>การนอนล่าสุด</span>
                <strong>7 ชม. 20 นาที</strong>
              </div>
            </div>

            <div className="bd-sound-row">
              {[
                { id: "rain", label: "🌧 ฝนตก" },
                { id: "lofi", label: "🎧 Lo-fi" },
                { id: "cafe", label: "☕ คาเฟ่" },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`bd-sound-pill${activeSound === s.id ? " is-active" : ""}`}
                  onClick={() => setActiveSound(s.id)}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </article>

        {/* 5. Notifications Center Bento Tile */}
        <article className="bd-card bd-card--notifications">
          <div className="bd-card-head">
            <div>
              <span className="bd-card-eyebrow">05 · Notifications</span>
              <h2 className="bd-card-title">ศูนย์การแจ้งเตือนรวม</h2>
            </div>
            {unreadNotifs > 0 && (
              <button type="button" className="bd-link-btn" onClick={markAllNotifsRead}>
                อ่านทั้งหมด ({unreadNotifs})
              </button>
            )}
          </div>

          <ul className="bd-notif-list bd-scroll">
            {notifications.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  className={`bd-notif-item${n.unread ? " is-unread" : ""}`}
                  onClick={() => markNotifRead(n.id)}
                >
                  <div className="bd-notif-top">
                    <span className={`bd-notif-channel ${n.channelClass}`}>{n.channel}</span>
                    <span className="bd-notif-time">{n.time}</span>
                  </div>
                  <span className="bd-notif-title">{n.title}</span>
                  <span className="bd-notif-desc">{n.desc}</span>
                </button>
              </li>
            ))}
          </ul>

          <div className="bd-notif-foot">
            <span>Web Push · Telegram · Calendar</span>
            <span>คลิกเพื่ออ่าน</span>
          </div>
        </article>
      </main>
    </div>
  );
}
