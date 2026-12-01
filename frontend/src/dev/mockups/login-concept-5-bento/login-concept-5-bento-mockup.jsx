import React, { useEffect, useMemo, useState } from "react";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import "../login-concept-cozy-window.css";
import "./login-concept-bento.css";

const BASE_COZY_IMG = `${import.meta.env.BASE_URL}cozy-desk/images/`;
const DEFAULT_PRIVACY_URL = `${import.meta.env.BASE_URL}privacy.html`;

const BENTO_WEEK = [
  { key: "mon", label: "จ", full: "วันจันทร์", hours: 6.5, focus: 4.5, other: 2.0 },
  { key: "tue", label: "อ", full: "วันอังคาร", hours: 6.0, focus: 4.0, other: 2.0 },
  { key: "wed", label: "พ", full: "วันพุธ", hours: 7.0, focus: 5.0, other: 2.0 },
  { key: "thu", label: "พฤ", full: "วันพฤหัสบดี", hours: 6.5, focus: 4.5, other: 2.0 },
  { key: "fri", label: "ศ", full: "วันศุกร์", hours: 5.5, focus: 3.0, other: 2.5 },
  { key: "sat", label: "ส", full: "วันเสาร์", hours: 5.0, focus: 1.5, other: 3.5 },
  { key: "sun", label: "อา", full: "วันอาทิตย์", hours: 5.0, focus: 1.0, other: 4.0 },
];

const INITIAL_REMINDERS = [
  { id: "b1", time: "09:00", text: "เช็กตารางวันนี้จาก Google Calendar", done: true },
  { id: "b2", time: "18:30", text: "ออกกำลังกาย 45 นาที", done: false },
  { id: "b3", time: "21:30", text: "สรุปวันและบันทึกการนอน", done: false },
];

const COZY_PREVIEWS = {
  night: {
    label: "โหมดค่ำ",
    nextLabel: "สลับแสงเช้า",
    src: `${BASE_COZY_IMG}cozy_window_night_1796104410255.jpg`,
    alt: "ตัวอย่างห้องทำงาน Cozy Desk ยามค่ำพร้อมแสงโคมไฟอุ่น",
  },
  morning: {
    label: "โหมดเช้า",
    nextLabel: "สลับแสงค่ำ",
    src: `${BASE_COZY_IMG}cozy_window_morning_1796104407482.jpg`,
    alt: "ตัวอย่างห้องทำงาน Cozy Desk ยามเช้าพร้อมแสงแดดอ่อนริมหน้าต่าง",
  },
};

function navigateToMockup(mockupId) {
  const url = new URL(window.location.href);
  if (mockupId) {
    url.searchParams.set("activity-mode-mockup", "1");
    url.searchParams.set("mockup", mockupId);
  } else {
    url.searchParams.delete("activity-mode-mockup");
    url.searchParams.delete("mockup");
  }
  window.location.assign(url.toString());
}

export default function LoginConcept5BentoMockup({
  privacyPolicyUrl = DEFAULT_PRIVACY_URL,
  handleLogin,
  variantSwitcher,
}) {
  const [now, setNow] = useState(() => new Date());
  const [selectedDayIdx, setSelectedDayIdx] = useState(2);
  const [reminders, setReminders] = useState(INITIAL_REMINDERS);
  const [cozyLighting, setCozyLighting] = useState(() => {
    const h = new Date().getHours();
    return h >= 6 && h < 18 ? "morning" : "night";
  });
  const [cozyImgError, setCozyImgError] = useState(false);
  const [previewNotice, setPreviewNotice] = useState("");

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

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

  const selectedDay = BENTO_WEEK[selectedDayIdx] || BENTO_WEEK[0];
  const doneCount = useMemo(
    () => reminders.filter((item) => item.done).length,
    [reminders]
  );
  const cozyScene = COZY_PREVIEWS[cozyLighting] || COZY_PREVIEWS.night;

  const toggleReminder = (id) => {
    setReminders((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
    );
  };

  const onSignInClick = () => {
    if (typeof handleLogin === "function") {
      handleLogin();
      return;
    }
    setPreviewNotice("โหมด Mockup: กดปุ่มเข้าสู่ระบบด้วย Google แล้ว — กด \"กลับหน้า Login ปกติ\" เพื่อล็อกอินจริง");
  };

  const resolvedSwitcher = variantSwitcher || (
    <div className="login-variant-bar" role="group" aria-label="สลับตัวอย่างหน้าเข้าสู่ระบบ">
      <button
        type="button"
        className="login-variant-btn"
        aria-pressed="false"
        onClick={() => navigateToMockup("login-concept-2-cozy-desk-mockup")}
      >
        Concept 2 · Cozy Desk
      </button>
      <button type="button" className="login-variant-btn is-active" aria-pressed="true">
        Concept 5 · Bento
      </button>
      <button
        type="button"
        className="login-variant-btn"
        onClick={() => navigateToMockup(null)}
      >
        กลับหน้า Login ปกติ
      </button>
    </div>
  );

  return (
    <div className="login-screen bento-login-screen">
      <div className="bento-login-shell">
        <header className="bento-login-topbar">
          <div className="bento-topbar-brand">
            <BrandWordmark className="bento-topbar-wordmark" />
          </div>
          <div className="bento-topbar-right">
            <div className="bento-topbar-clock" aria-label="วันและเวลาปัจจุบัน">
              <span>{clock.dateText}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={now.toISOString()}>{clock.timeText}</time>
            </div>
            {resolvedSwitcher}
          </div>
        </header>

        <div className="bento-main-grid">
          <section className="bento-showcase" aria-label="ภาพรวม 3 โหมดหลักของ T.i.M.E.S.">
            <article className="bento-tile bento-tile--activity">
              <div className="bento-tile-head">
                <div>
                  <span className="bento-tile-meta">01 · Activity Mode · Google Calendar Sync</span>
                  <h2>Week Spine และสรุปเวลาชีวิตทุกสัปดาห์</h2>
                </div>
                <div className="bento-activity-readout" aria-live="polite">
                  <strong>{selectedDay.full}</strong>
                  <span>
                    {selectedDay.hours.toFixed(1)} ชม. · โฟกัส {selectedDay.focus.toFixed(1)} ชม.
                  </span>
                </div>
              </div>

              <div className="bento-week-bars" role="group" aria-label="เลือกดูชั่วโมงแต่ละวันในสัปดาห์">
                {BENTO_WEEK.map((day, idx) => {
                  const isSelected = idx === selectedDayIdx;
                  const focusPct = Math.round((day.focus / 8) * 100);
                  const otherPct = Math.round((day.other / 8) * 100);
                  return (
                    <button
                      key={day.key}
                      type="button"
                      className={`bento-day-bar${isSelected ? " is-selected" : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedDayIdx(idx)}
                    >
                      <span className="bento-day-hours">{day.hours.toFixed(1)}</span>
                      <span className="bento-bar-column" aria-hidden="true">
                        <span
                          className="bento-bar-other"
                          style={{ height: `${otherPct}%` }}
                        />
                        <span
                          className="bento-bar-focus"
                          style={{ height: `${focusPct}%` }}
                        />
                      </span>
                      <span className="bento-day-label">{day.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="bento-activity-foot">
                <span>รวมสัปดาห์นี้ 41.5 ชม.</span>
                <span aria-hidden="true">·</span>
                <span>งานโฟกัส 47%</span>
                <span aria-hidden="true">·</span>
                <span>เรียนรู้ 20%</span>
                <span aria-hidden="true">·</span>
                <span>สุขภาพ 17%</span>
                <span aria-hidden="true">·</span>
                <span>พักผ่อน 16%</span>
              </div>
            </article>

            <article className="bento-tile bento-tile--reminder">
              <div className="bento-tile-head bento-tile-head--compact">
                <div>
                  <span className="bento-tile-meta">02 · Reminder Mode</span>
                  <h2>แจ้งเตือนตรงเวลา</h2>
                </div>
                <span className="bento-reminder-counter">
                  {doneCount}/{reminders.length} เสร็จแล้ว
                </span>
              </div>

              <ul className="bento-reminder-list">
                {reminders.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`bento-reminder-btn${item.done ? " is-done" : ""}`}
                      aria-pressed={item.done}
                      onClick={() => toggleReminder(item.id)}
                    >
                      <span className="bento-check" aria-hidden="true">
                        {item.done ? "✓" : ""}
                      </span>
                      <time>{item.time}</time>
                      <span className="bento-reminder-text">{item.text}</span>
                    </button>
                  </li>
                ))}
              </ul>

              <p className="bento-tile-foot-note">
                รองรับการแจ้งเตือนผ่าน Web Push และ Telegram
              </p>
            </article>

            <article className="bento-tile bento-tile--cozy">
              <div className="bento-cozy-media">
                {!cozyImgError ? (
                  <img
                    src={cozyScene.src}
                    alt={cozyScene.alt}
                    referrerPolicy="no-referrer"
                    className="bento-cozy-img"
                    onError={() => setCozyImgError(true)}
                  />
                ) : (
                  <div className="bento-cozy-fallback">Cozy Desk</div>
                )}
                <div className="bento-cozy-scrim" aria-hidden="true" />
                <div className="bento-cozy-caption">
                  <span>03 · Cozy Desk &amp; MR.Zettascale</span>
                  <button
                    type="button"
                    className="bento-cozy-toggle"
                    onClick={() =>
                      setCozyLighting((prev) => (prev === "night" ? "morning" : "night"))
                    }
                  >
                    {cozyScene.nextLabel}
                  </button>
                </div>
              </div>

              <div className="bento-cozy-body">
                <h2>โต๊ะทำงาน 2D และผู้ช่วย AI</h2>
                <p>
                  ร่างกิจกรรมด้วยภาษาธรรมชาติ รอคุณตรวจสอบและกดยืนยันก่อนบันทึกลงปฏิทิน พร้อมบันทึกการนอนรายวัน
                </p>
              </div>
            </article>
          </section>

          <aside className="bento-auth-col" aria-labelledby="bento-auth-heading">
            <div className="bento-auth-panel">
              <div className="bento-auth-top">
                <p className="bento-auth-kicker">เข้าสู่ระบบ T.i.M.E.S.</p>
                <h1 id="bento-auth-heading" className="bento-auth-title">
                  รวมทุกจังหวะชีวิตไว้ในพื้นที่เดียว
                </h1>
                <p className="bento-auth-desc">
                  จัดการปฏิทิน ดูสรุปเวลาชีวิตประจำสัปดาห์ ตั้ง Reminder และเปิดห้องทำงาน Cozy Desk ด้วยบัญชี Google เดียว
                </p>
              </div>

              <div className="bento-auth-summary">
                <div className="bento-auth-fact">
                  <strong>ซิงก์ Google Calendar สองทาง</strong>
                  <span>ดู สร้าง แก้ไข และลบกิจกรรมได้ตรงจากหน้าปฏิทินเมื่อคุณเลือกเชื่อมต่อ</span>
                </div>
                <div className="bento-auth-fact">
                  <strong>คุณควบคุมการบันทึกเสมอ</strong>
                  <span>ผู้ช่วย AI จะสร้างเป็นร่างให้ตรวจสอบและกดยืนยันก่อนลงปฏิทินจริง</span>
                </div>
              </div>

              <div className="bento-auth-actions">
                <button
                  type="button"
                  className="google-signin-btn bento-google-btn"
                  onClick={onSignInClick}
                >
                  <svg className="google-signin-icon" viewBox="0 0 18 18" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
                    />
                    <path
                      fill="#34A853"
                      d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.81.54-1.85.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"
                    />
                    <path
                      fill="#EA4335"
                      d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.59-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"
                    />
                  </svg>
                  <span>เข้าสู่ระบบด้วย Google</span>
                </button>

                {previewNotice && (
                  <p className="bento-privacy-note" role="status">
                    {previewNotice}
                  </p>
                )}

                <p className="bento-privacy-note">
                  การเข้าสู่ระบบใช้สำหรับระบุตัวตนเท่านั้น คุณจะเลือกเชื่อมต่อ Google Calendar ในขั้นตอนถัดไป{" "}
                  <a href={privacyPolicyUrl} target="_blank" rel="noreferrer">
                    อ่านนโยบายความเป็นส่วนตัว
                  </a>
                </p>
              </div>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
