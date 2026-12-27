import React, { useEffect, useMemo, useState } from "react";
import BrandWordmark from "../../../shared/ui/brand-wordmark.jsx";
import "./login-concept-cozy-window.css";

const BASE_COZY_IMG = `${import.meta.env.BASE_URL}cozy-desk/images/`;
const DEFAULT_PRIVACY_URL = `${import.meta.env.BASE_URL}privacy.html`;

const TIME_SCENES = {
  morning: {
    id: "morning",
    label: "เช้า",
    atmosphere: "แสงเช้าอ่อนๆ ริมหน้าต่าง",
    greeting: "เริ่มต้นวันใหม่ด้วยจังหวะที่ชัดเจน",
    subline: "เช็กตารางวันนี้และจัดเวลาให้สิ่งที่สำคัญก่อนใคร",
    image: `${BASE_COZY_IMG}cozy_window_morning_1796104407482.jpg`,
    alt: "ห้องทำงาน Cozy Desk สไตล์พิกเซลอาร์ตในยามเช้า แสงแดดอ่อนส่องผ่านหน้าต่างไม้ลงบนโต๊ะทำงานและหน้าจอตารางเวลา",
    defaultLampOn: false,
  },
  afternoon: {
    id: "afternoon",
    label: "บ่าย",
    atmosphere: "แสงบ่ายสีอำพันอบอุ่น",
    greeting: "รักษาจังหวะโฟกัสในช่วงบ่ายให้ลงตัว",
    subline: "ทบทวนงานที่คืบหน้าและปรับตารางเวลาที่เหลือได้ทันที",
    image: `${BASE_COZY_IMG}cozy_window_afternoon_1796104408795.jpg`,
    alt: "ห้องทำงาน Cozy Desk สไตล์พิกเซลอาร์ตช่วงบ่ายแก่ แสงสีทองอุ่นส่องเฉียงผ่านหน้าต่างไม้ลงบนโต๊ะและต้นไม้",
    defaultLampOn: true,
  },
  night: {
    id: "night",
    label: "ค่ำ",
    atmosphere: "โคมไฟอุ่นในห้องทำงานยามค่ำ",
    greeting: "ยินดีต้อนรับกลับโต๊ะทำงานยามค่ำ",
    subline: "สรุปวันนี้อย่างสงบ เก็บข้อมูลการนอน และวางแผนวันพรุ่งนี้ไว้ก่อนพักผ่อน",
    image: `${BASE_COZY_IMG}cozy_window_night_1796104410255.jpg`,
    alt: "ห้องทำงาน Cozy Desk สไตล์พิกเซลอาร์ตยามค่ำคืน ท้องฟ้าสีครามมีดาวนอกหน้าต่างและแสงโคมไฟสีอำพันอุ่นบนโต๊ะทำงาน",
    defaultLampOn: true,
  },
};

const ROOM_STATIONS = [
  {
    id: "activity",
    num: "01",
    label: "Activity Mode",
    title: "ปฏิทิน Week Spine และสรุปเวลาชีวิตทุกสัปดาห์",
    detail:
      "ซิงก์สองทางกับ Google Calendar มองเห็นสัดส่วนเวลาตามหมวดหมู่ชีวิตและวันที่โฟกัสมากที่สุดโดยไม่ต้องจดซ้ำ",
    deskNote: "หน้าจอบนโต๊ะ · Google Calendar Sync",
  },
  {
    id: "reminder",
    num: "02",
    label: "Reminder Mode",
    title: "บอร์ดเตือนความจำและไทม์ไลน์ประจำวัน",
    detail:
      "จัดกลุ่มสิ่งที่ต้องทำ ตั้งเวลาแจ้งเตือนตรงจังหวะผ่าน Web Push และ Telegram เพื่อไม่ให้พลาดเรื่องสำคัญ",
    deskNote: "บอร์ดโน้ตข้างผนัง · Web Push & Telegram",
  },
  {
    id: "cozy",
    num: "03",
    label: "Cozy Desk & AI",
    title: "ห้องทำงาน 2D พิกเซลอาร์ตพร้อมผู้ช่วยส่วนตัว",
    detail:
      "วางแผนกิจกรรมกับ MR.Zettascale และMR. Zettascale พร้อมบันทึกสถิติการนอนรายวันให้ทุกอย่างอยู่ในพื้นที่เดียว",
    deskNote: "โต๊ะทำงานและห้องนอน · MR.Zettascale & MR. Zettascale",
  },
];

function resolveAutoPeriod(date) {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 18) return "afternoon";
  return "night";
}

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

export default function LoginConcept2CozyDeskMockup({
  privacyPolicyUrl = DEFAULT_PRIVACY_URL,
  handleLogin,
  variantSwitcher,
}) {
  const [now, setNow] = useState(() => new Date());
  const [sceneMode, setSceneMode] = useState("auto");
  const [lampOverride, setLampOverride] = useState(null);
  const [activeStationId, setActiveStationId] = useState("activity");
  const [imageFailed, setImageFailed] = useState({});
  const [previewNotice, setPreviewNotice] = useState("");

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);

  const resolvedPeriod = useMemo(
    () => (sceneMode === "auto" ? resolveAutoPeriod(now) : sceneMode),
    [sceneMode, now]
  );
  const currentScene = TIME_SCENES[resolvedPeriod] || TIME_SCENES.night;
  const lampOn = lampOverride !== null ? lampOverride : currentScene.defaultLampOn;

  const liveClock = useMemo(() => {
    const datePart = new Intl.DateTimeFormat("th-TH", {
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(now);
    const timePart = new Intl.DateTimeFormat("th-TH", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(now);
    return { datePart, timePart };
  }, [now]);

  const activeStation =
    ROOM_STATIONS.find((station) => station.id === activeStationId) || ROOM_STATIONS[0];

  const handleSelectScene = (nextMode) => {
    setSceneMode(nextMode);
    setLampOverride(null);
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
      <button type="button" className="login-variant-btn is-active" aria-pressed="true">
        Concept 2 · Cozy Desk
      </button>
      <button
        type="button"
        className="login-variant-btn"
        aria-pressed="false"
        onClick={() => navigateToMockup("login-concept-5-bento-mockup")}
      >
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
    <div className={`login-screen cozy-window-screen is-period-${resolvedPeriod}`}>
      <div className="cozy-window-shell">
        <header className="cozy-window-topbar">
          <div className="cozy-window-brand">
            <BrandWordmark className="cozy-window-wordmark" />
          </div>
          <div className="cozy-window-topbar-right">
            <div className="cozy-window-clock" aria-label="วันและเวลาปัจจุบัน">
              <span>{liveClock.datePart}</span>
              <span aria-hidden="true">·</span>
              <time dateTime={now.toISOString()}>{liveClock.timePart}</time>
            </div>
            {resolvedSwitcher}
          </div>
        </header>

        <div className="cozy-window-grid">
          <section className="cozy-window-stage" aria-labelledby="cozy-window-heading">
            <div className="cozy-window-frame">
              <div className="cozy-window-toolbar">
                <div className="cozy-window-meta">
                  <span>{currentScene.atmosphere}</span>
                  <span aria-hidden="true">·</span>
                  <span>Cozy Desk</span>
                </div>

                <div className="cozy-window-controls">
                  <div
                    className="cozy-window-time-switch"
                    role="group"
                    aria-label="เลือกบรรยากาศแสงของห้อง"
                  >
                    <button
                      type="button"
                      className={`cozy-window-time-btn${sceneMode === "auto" ? " is-active" : ""}`}
                      aria-pressed={sceneMode === "auto"}
                      onClick={() => handleSelectScene("auto")}
                    >
                      ตามเวลาจริง
                    </button>
                    {Object.values(TIME_SCENES).map((scene) => (
                      <button
                        key={scene.id}
                        type="button"
                        className={`cozy-window-time-btn${sceneMode === scene.id ? " is-active" : ""}`}
                        aria-pressed={sceneMode === scene.id}
                        onClick={() => handleSelectScene(scene.id)}
                      >
                        {scene.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    className={`cozy-window-lamp-btn${lampOn ? " is-on" : ""}`}
                    aria-pressed={lampOn}
                    onClick={() =>
                      setLampOverride((prev) => !(prev !== null ? prev : currentScene.defaultLampOn))
                    }
                  >
                    {lampOn ? "โคมไฟ: เปิด" : "โคมไฟ: ปิด"}
                  </button>
                </div>
              </div>

              <div className={`cozy-window-viewport${lampOn ? " is-lamp-on" : ""}`}>
                {!imageFailed[currentScene.id] ? (
                  <img
                    key={currentScene.id}
                    src={currentScene.image}
                    alt={currentScene.alt}
                    referrerPolicy="no-referrer"
                    className="cozy-window-art"
                    onError={() =>
                      setImageFailed((prev) => ({ ...prev, [currentScene.id]: true }))
                    }
                  />
                ) : (
                  <div className="cozy-window-fallback" aria-label={currentScene.alt}>
                    <strong>T.i.M.E.S. Cozy Desk</strong>
                    <span>{currentScene.atmosphere}</span>
                  </div>
                )}

                <div className="cozy-window-lamp-glow" aria-hidden="true" />
                <div className="cozy-window-scrim" aria-hidden="true" />

                <div className="cozy-window-overlay">
                  <div className="cozy-window-overlay-time">
                    <time dateTime={now.toISOString()}>{liveClock.timePart}</time>
                    <span>{liveClock.datePart}</span>
                  </div>
                  <div className="cozy-window-overlay-copy">
                    <h1 id="cozy-window-heading">{currentScene.greeting}</h1>
                    <p>{currentScene.subline}</p>
                  </div>
                </div>
              </div>

              <div className="cozy-window-stations">
                <div className="cozy-window-station-tabs" role="tablist" aria-label="สำรวจโหมดในห้องทำงาน">
                  {ROOM_STATIONS.map((station) => {
                    const isActive = station.id === activeStation.id;
                    return (
                      <button
                        key={station.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        className={`cozy-window-station-tab${isActive ? " is-active" : ""}`}
                        onClick={() => setActiveStationId(station.id)}
                      >
                        <span className="cozy-window-station-num">{station.num}</span>
                        <span>{station.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="cozy-window-station-detail" role="tabpanel" aria-live="polite">
                  <div className="cozy-window-station-head">
                    <strong>{activeStation.title}</strong>
                    <span>{activeStation.deskNote}</span>
                  </div>
                  <p>{activeStation.detail}</p>
                </div>
              </div>
            </div>
          </section>

          <aside className="cozy-window-auth" aria-labelledby="cozy-auth-heading">
            <div className="cozy-window-auth-panel">
              <p className="cozy-window-auth-kicker">T.i.M.E.S. · โต๊ะทำงานส่วนตัว</p>
              <h2 id="cozy-auth-heading" className="cozy-window-auth-title">
                เปิดประตูเข้าสู่พื้นที่เวลาของคุณ
              </h2>
              <p className="cozy-window-auth-desc">
                ลงชื่อเข้าใช้ด้วยบัญชี Google เพื่อเปิดตารางกิจกรรม สรุปชีวิตประจำสัปดาห์ Reminder และห้องทำงาน Cozy Desk ของคุณ
              </p>

              <div className="cozy-window-steps" aria-label="ขั้นตอนการเชื่อมต่อ">
                <div className="cozy-window-step">
                  <span className="cozy-window-step-num">1</span>
                  <div>
                    <strong>ยืนยันตัวตนด้วย Google</strong>
                    <span>เข้าใช้งานพื้นที่ส่วนตัวและซิงก์การตั้งค่าของคุณ</span>
                  </div>
                </div>
                <div className="cozy-window-step">
                  <span className="cozy-window-step-num">2</span>
                  <div>
                    <strong>เลือกเชื่อม Google Calendar เมื่อพร้อม</strong>
                    <span>คุณควบคุมสิทธิ์การเชื่อมต่อปฏิทินเองได้ในขั้นถัดไป</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="google-signin-btn cozy-window-google-btn"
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
                <p className="cozy-window-privacy" role="status">
                  {previewNotice}
                </p>
              )}

              <p className="cozy-window-privacy">
                การเข้าสู่ระบบใช้สำหรับระบุตัวตนเท่านั้น ข้อมูลปฏิทินจะถูกดึงเฉพาะเมื่อคุณกดยินยอม{" "}
                <a href={privacyPolicyUrl} target="_blank" rel="noreferrer">
                  อ่านนโยบายความเป็นส่วนตัว
                </a>
              </p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
