import React, { useEffect, useState } from "react";
import ReminderCard from "../../features/reminder/components/reminder-card.jsx";
import { REMINDER_TYPE } from "../../features/reminder/lib/reminder-due-logic.js";
import { DAYS_OF_WEEK, TYPE_FILTER_OPTIONS } from "../../features/reminder/lib/reminder-config.js";
import "../../features/reminder/styles/reminder-mode.css";

const DEMO_GROUPS = [
  { id: "health", name: "สุขภาพ", color: "#22c55e" },
  { id: "work", name: "งาน", color: "#3b82f6" },
  { id: "home", name: "บ้าน", color: "#f59e0b" }
];

const DEMO_LABELS = {
  "reminder.type.interval": "Interval",
  "reminder.type.weekly": "Weekly",
  "reminder.type.routine": "Routine",
  "reminder.type.once-at": "Once-At",
  "reminder.type.countdown": "Timer",
  "reminder.type.stopwatch": "Stopwatch",
  "reminder.day.sun": "อา",
  "reminder.day.mon": "จ",
  "reminder.day.tue": "อ",
  "reminder.day.wed": "พ",
  "reminder.day.thu": "พฤ",
  "reminder.day.fri": "ศ",
  "reminder.day.sat": "ส",
  "reminder.weeklyDays": "วัน",
  "reminder.completed": "ทำเสร็จแล้ว",
  "reminder.status.paused": "หยุดพัก",
  "reminder.status.active": "กำลังทำงาน",
  "reminder.status.due": "ถึงเวลาแล้ว",
  "reminder.status.waiting": "รอถึงเวลา",
  "reminder.status.next": "ถัดไป"
};

function mockT(key, params) {
  if (key === "reminder.status.next" && params?.time) return `อีก ${params.time}`;
  return DEMO_LABELS[key] || key;
}

function createInitialReminders(now) {
  return [
    {
      id: "demo-interval",
      type: REMINDER_TYPE.INTERVAL,
      title: "ดื่มน้ำพักสายตา",
      enabled: true,
      groupId: "health",
      amount: 45,
      unit: "minutes",
      windowStart: "09:00",
      windowEnd: "21:00",
      nextDueAt: now + 26 * 60 * 1000 + 18 * 1000
    },
    {
      id: "demo-weekly",
      type: REMINDER_TYPE.WEEKLY,
      title: "ประชุมทีมประจำสัปดาห์",
      enabled: true,
      groupId: "work",
      cozyRoom: "office",
      days: [1, 3, 5],
      times: ["10:00"],
      time: "10:00",
      nextDueAt: now + 3 * 3600 * 1000 + 15 * 60 * 1000,
      eventAnchorCountdownMinutes: 15,
      eventAnchorCountdownTitle: "เตรียมสไลด์",
      eventAnchorStopwatchMinutes: 20,
      eventAnchorStopwatchTitle: "สรุปรายงาน"
    },
    {
      id: "demo-routine",
      type: REMINDER_TYPE.ROUTINE,
      title: "ล้างโต๊ะทำงานตอนเช้า",
      enabled: true,
      groupId: "home",
      steps: ["เก็บแก้วน้ำ", "เช็ดโต๊ะทำงาน", "จัดสายชาร์จ", "เปิดไฟโต๊ะ"],
      currentIndex: 1,
      completionCount: 12
    },
    {
      id: "demo-once",
      type: REMINDER_TYPE.ONCE_AT,
      title: "ส่งเอกสารสำคัญ",
      enabled: true,
      groupId: "work",
      atMs: now + (2 * 86400 + 5 * 3600 + 40 * 60) * 1000,
      nextDueAt: now + (2 * 86400 + 5 * 3600 + 40 * 60) * 1000,
      eventAnchorCountdownMinutes: 30,
      eventAnchorCountdownTitle: "ตรวจทานเอกสาร"
    },
    {
      id: "demo-countdown",
      type: REMINDER_TYPE.COUNTDOWN,
      title: "รดน้ำต้นไม้ก่อนเดินทาง",
      enabled: true,
      groupId: "home",
      durationMs: (59 * 3600 + 30 * 60) * 1000,
      startedAt: now,
      nextDueAt: now + (59 * 3600 + 30 * 60) * 1000
    },
    {
      id: "demo-stopwatch",
      type: REMINDER_TYPE.STOPWATCH,
      title: "โฟกัสเขียนโค้ด",
      enabled: true,
      groupId: "work",
      accumulatedMs: (1 * 3600 + 12 * 60 + 45) * 1000,
      startedAt: now
    }
  ];
}

/** Unified interactive showcase for all 6 Reminder card types using the real app grid. */
export default function ReminderModeCardsShowcaseMockup() {
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [reminders, setReminders] = useState(() => createInitialReminders(Date.now()));
  const [cardMenu, setCardMenu] = useState(null);
  const [theme, setTheme] = useState("light");
  const [toast, setToast] = useState("");

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const prevTheme = document.documentElement.getAttribute("data-theme");
    document.documentElement.setAttribute("data-theme", theme);
    return () => {
      if (prevTheme) document.documentElement.setAttribute("data-theme", prevTheme);
      else document.documentElement.removeAttribute("data-theme");
    };
  }, [theme]);

  useEffect(() => {
    if (!cardMenu) return undefined;
    const close = () => setCardMenu(null);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [cardMenu]);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(""), 2000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const handleToggleReminder = (id) => {
    const now = Date.now();
    setReminders((prev) => prev.map((item) => {
      if (item.id !== id) return item;
      if (item.enabled) return { ...item, enabled: false };
      if (item.type === REMINDER_TYPE.COUNTDOWN) {
        return { ...item, enabled: true, completedAt: null, startedAt: now, nextDueAt: now + item.durationMs };
      }
      return { ...item, enabled: true, completedAt: null };
    }));
  };

  const handleAdvanceRoutine = (id) => {
    setReminders((prev) => prev.map((item) => {
      if (item.id !== id || item.type !== REMINDER_TYPE.ROUTINE) return item;
      const nextIdx = (item.currentIndex || 0) + 1;
      if (nextIdx >= item.steps.length) {
        return { ...item, currentIndex: 0, completionCount: (item.completionCount || 0) + 1 };
      }
      return { ...item, currentIndex: nextIdx };
    }));
  };

  const handleToggleWeeklyDay = (id, dayValue) => {
    setReminders((prev) => prev.map((item) => {
      if (item.id !== id || item.type !== REMINDER_TYPE.WEEKLY) return item;
      const hasDay = item.days.includes(dayValue);
      if (hasDay && item.days.length <= 1) return item;
      const days = hasDay ? item.days.filter((d) => d !== dayValue) : [...item.days, dayValue].sort((a, b) => a - b);
      return { ...item, days };
    }));
  };

  const handleToggleStopwatch = (id) => {
    const now = Date.now();
    setReminders((prev) => prev.map((item) => {
      if (item.id !== id || item.type !== REMINDER_TYPE.STOPWATCH) return item;
      if (!item.enabled) return { ...item, enabled: true, startedAt: now };
      const elapsed = item.startedAt ? now - item.startedAt : 0;
      return { ...item, enabled: false, accumulatedMs: (item.accumulatedMs || 0) + elapsed, startedAt: null };
    }));
  };

  const handleResetStopwatch = (id) => {
    setReminders((prev) => prev.map((item) => (
      item.id === id && item.type === REMINDER_TYPE.STOPWATCH
        ? { ...item, enabled: false, accumulatedMs: 0, startedAt: null }
        : item
    )));
  };

  const handleMarkCompleted = (id) => {
    setReminders((prev) => prev.map((item) => (
      item.id === id ? { ...item, enabled: false, completedAt: Date.now() } : item
    )));
  };

  const handleToggleMenu = (event, id) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setCardMenu((current) => (
      current?.id === id
        ? null
        : { id, position: { x: rect.right, y: rect.bottom + 4 } }
    ));
  };

  const handleResetDemo = () => {
    const now = Date.now();
    setNowTick(now);
    setReminders(createInitialReminders(now));
    setCardMenu(null);
    setToast("รีเซ็ตตัวอย่างทั้ง 6 การ์ดแล้ว");
  };

  return (
    <div
      className="reminder-app-container"
      style={{
        maxWidth: "820px",
        margin: "0 auto",
        borderRadius: "14px",
        overflow: "hidden",
        boxShadow: "0 8px 30px rgb(0 0 0 / 0.08)"
      }}
    >
      <section className="main-panel" style={{ height: "auto" }}>
        <div className="main-panel-toolbar">
          <div>
            <h2>Reminder Cards (ครบทั้ง 6 ประเภท)</h2>
            <p className="toolbar-subtitle">
              Interval · Weekly · Routine · Once-At · Timer · Stopwatch
            </p>
          </div>
          <div className="main-panel-toolbar-actions">
            <button
              type="button"
              onClick={() => setTheme((current) => (current === "dark" ? "light" : "dark"))}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: "1px solid var(--g-outline-variant)",
                background: "var(--g-surface-container-low)",
                color: "var(--g-on-surface)",
                fontSize: "12px",
                cursor: "pointer"
              }}
            >
              {theme === "dark" ? "☀️ โหมดสว่าง" : "🌙 โหมดมืด"}
            </button>
            <button
              type="button"
              onClick={handleResetDemo}
              style={{
                padding: "6px 12px",
                borderRadius: "8px",
                border: "1px solid var(--g-outline-variant)",
                background: "var(--g-surface-container-low)",
                color: "var(--g-on-surface)",
                fontSize: "12px",
                cursor: "pointer"
              }}
            >
              ↺ รีเซ็ตตัวอย่าง
            </button>
          </div>
        </div>

        <div className="reminders-scroll-area" style={{ padding: "12px 14px" }}>
          {reminders.map((reminder) => (
            <ReminderCard
              key={reminder.id}
              reminder={reminder}
              nowTick={nowTick}
              t={mockT}
              groups={DEMO_GROUPS}
              typeOptions={TYPE_FILTER_OPTIONS}
              daysOfWeek={DAYS_OF_WEEK}
              cardMenu={cardMenu}
              onFocusTimeline={(item) => setToast(`โฟกัส Timeline: ${item.title}`)}
              onStartEdit={(item) => setToast(`แก้ไข: ${item.title}`)}
              onTriggerAnchor={() => {}}
              onAdvanceRoutine={handleAdvanceRoutine}
              onToggleStopwatch={handleToggleStopwatch}
              onResetStopwatch={handleResetStopwatch}
              onToggleReminder={handleToggleReminder}
              onToggleWeeklyDay={handleToggleWeeklyDay}
              onToggleMenu={handleToggleMenu}
              onCloseMenu={() => setCardMenu(null)}
              onMarkCompleted={handleMarkCompleted}
              onDelete={(id) => {
                setReminders((prev) => prev.filter((item) => item.id !== id));
                setToast("ลบการ์ดตัวอย่างแล้ว (กดรีเซ็ตเพื่อนำกลับมา)");
              }}
              onDismissEventAnchorBuffer={() => setToast("ปิดบัฟเฟอร์ชั่วคราว")}
              onRemoveEventAnchorBuffer={() => setToast("ลบบัฟเฟอร์")}
            />
          ))}
        </div>
      </section>

      {toast && (
        <div
          role="status"
          style={{
            position: "fixed",
            bottom: "20px",
            left: "50%",
            transform: "translateX(-50%)",
            padding: "8px 14px",
            borderRadius: "999px",
            background: "#0f172a",
            color: "#f8fafc",
            fontSize: "12px",
            boxShadow: "0 6px 20px rgb(0 0 0 / 0.25)",
            zIndex: 9999
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
