import { useState } from "react";
import { BookText, Calendar, Hourglass, MoreVertical, Timer, X } from "lucide-react";

const DAYS = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];

const CSS = `
.rcwdb {
  --bg-neutral: rgb(0 0 0 / 0.05);
  --bg-accent: #e5effb;
  --fill-accent: #257de0;
  --on-accent: #ffffff;
  --text-accent: #1757ac;
  --text-secondary: #666666;
  --text-muted: #878787;
  --surface-2: #ffffff;
  font-family: "Noto Sans Thai", "Sarabun", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}

.rcwdb * {
  box-sizing: border-box;
}

.rcwdb__stage {
  width: 100%;
  background: var(--bg-neutral);
  border-radius: 12px;
  padding: 1.25rem;
  display: flex;
  justify-content: center;
}

.rcwdb__sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.rcwdb__card {
  aspect-ratio: 1 / 1;
  width: 250px;
  background: var(--bg-accent);
  border-radius: 12px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  min-width: 0;
  gap: 5px;
  transition: opacity 0.15s ease;
}

.rcwdb__card.is-paused {
  opacity: 0.72;
}

.rcwdb__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.rcwdb__title-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.rcwdb__type-icon {
  width: 20px;
  height: 20px;
  border-radius: 6px;
  background: var(--fill-accent);
  color: var(--on-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.rcwdb__title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-accent);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rcwdb__status {
  font-size: 10px;
  line-height: 1.4;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--fill-accent);
  color: var(--on-accent);
  flex-shrink: 0;
}

.rcwdb__status.is-paused {
  background: var(--surface-2);
  color: var(--text-muted);
}

.rcwdb__clock-wrap {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 2px 0;
}

.rcwdb__clock {
  font-size: 26px;
  font-weight: 500;
  color: var(--text-accent);
  line-height: 1;
}

.rcwdb__countdown {
  font-size: 10px;
  color: var(--text-accent);
  margin-top: 2px;
}

.rcwdb__buffer {
  background: var(--surface-2);
  border-radius: 8px;
  padding: 4px 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
}

.rcwdb__buffer.is-idle {
  opacity: 0.4;
}

.rcwdb__buffer-left {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}

.rcwdb__buffer-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--text-accent);
  flex-shrink: 0;
}

.rcwdb__buffer-icon.is-pulsing {
  animation: rcwdb-pulse 1.5s ease-in-out infinite;
}

.rcwdb__buffer.is-idle .rcwdb__buffer-icon,
.rcwdb__buffer.is-idle .rcwdb__buffer-text {
  color: var(--text-muted);
}

.rcwdb__buffer-text {
  font-size: 10px;
  color: var(--text-accent);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rcwdb__buffer-close {
  background: none;
  border: none;
  color: var(--text-muted);
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
}

.rcwdb__buffer-close:hover {
  color: var(--text-accent);
}

.rcwdb__cozy {
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  color: var(--text-accent);
}

.rcwdb__cozy-text {
  font-size: 10px;
  color: var(--text-accent);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.rcwdb__days {
  display: flex;
  justify-content: center;
  gap: 3px;
}

.rcwdb__day {
  width: 16px;
  height: 16px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--surface-2);
  color: var(--text-muted);
  font-family: inherit;
  font-size: 8px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.rcwdb__day:hover {
  outline: 1px solid var(--fill-accent);
}

.rcwdb__day.is-selected {
  background: var(--fill-accent);
  color: var(--on-accent);
}

.rcwdb__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: auto;
}

.rcwdb__type-badge {
  font-size: 10px;
  line-height: 1.4;
  padding: 1px 6px;
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--text-secondary);
}

.rcwdb__controls {
  display: flex;
  align-items: center;
  gap: 4px;
}

.rcwdb__switch {
  position: relative;
  display: inline-block;
  width: 28px;
  height: 16px;
  cursor: pointer;
}

.rcwdb__switch input {
  opacity: 0;
  width: 0;
  height: 0;
  position: absolute;
}

.rcwdb__switch-track {
  position: absolute;
  inset: 0;
  background: #b8c4d4;
  border-radius: 999px;
  transition: background 0.15s ease;
}

.rcwdb__switch input:checked + .rcwdb__switch-track {
  background: var(--fill-accent);
}

.rcwdb__switch-thumb {
  position: absolute;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  background: var(--surface-2);
  top: 2px;
  left: 2px;
  transition: transform 0.15s ease;
}

.rcwdb__switch input:checked ~ .rcwdb__switch-thumb {
  transform: translateX(12px);
}

.rcwdb__menu-btn {
  background: none;
  border: none;
  padding: 0;
  color: var(--text-accent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.rcwdb__reset {
  border: 1px solid #cbd5e1;
  background: #ffffff;
  color: #475569;
  border-radius: 999px;
  padding: 4px 10px;
  font-family: inherit;
  font-size: 12px;
  cursor: pointer;
}

.rcwdb__reset:hover {
  border-color: var(--fill-accent);
  color: var(--text-accent);
}

@keyframes rcwdb-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}
`;

export default function ReminderCardWeeklyDualBufferMockup() {
  const [enabled, setEnabled] = useState(true);
  const [showBeforeBuffer, setShowBeforeBuffer] = useState(true);
  const [showAfterBuffer, setShowAfterBuffer] = useState(true);
  const [selectedDays, setSelectedDays] = useState([1, 3, 5]);

  const toggleDay = (index) => {
    setSelectedDays((prev) =>
      prev.includes(index) ? prev.filter((item) => item !== index) : [...prev, index]
    );
  };

  const resetBuffers = () => {
    setShowBeforeBuffer(true);
    setShowAfterBuffer(true);
  };

  return (
    <div className="rcwdb">
      <style>{CSS}</style>
      <div className="rcwdb__stage">
        <h2 className="rcwdb__sr-only">
          ตัวอย่างการ์ดรายการแจ้งเตือนรายสัปดาห์ แสดงนาฬิกาตัวเลขขนาดใหญ่ แถบบัฟเฟอร์ก่อนและหลังเหตุการณ์ และแถวเลือกวันครบเจ็ดวันอยู่ด้านล่าง
        </h2>

        <div className={`rcwdb__card${enabled ? "" : " is-paused"}`}>
          <div className="rcwdb__header">
            <div className="rcwdb__title-wrap">
              <span className="rcwdb__type-icon">
                <Calendar size={12} aria-hidden="true" />
              </span>
              <span className="rcwdb__title">ประชุมทีม</span>
            </div>
            <span className={`rcwdb__status${enabled ? "" : " is-paused"}`}>
              {enabled ? "waiting" : "paused"}
            </span>
          </div>

          <div className="rcwdb__clock-wrap">
            <span className="rcwdb__clock">09:00</span>
            <span className="rcwdb__countdown">พุธนี้ · อีก 1 ชม. 20 นาที</span>
          </div>

          {showBeforeBuffer && (
            <div className="rcwdb__buffer">
              <div className="rcwdb__buffer-left">
                <span className={`rcwdb__buffer-icon${enabled ? " is-pulsing" : ""}`}>
                  <Hourglass size={12} aria-hidden="true" />
                </span>
                <span className="rcwdb__buffer-text">ก่อน · 00:12:40</span>
              </div>
              <button
                type="button"
                className="rcwdb__buffer-close"
                aria-label="ปิดบัฟเฟอร์ก่อนประชุม"
                onClick={() => setShowBeforeBuffer(false)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          )}

          {showAfterBuffer && (
            <div className="rcwdb__buffer is-idle">
              <div className="rcwdb__buffer-left">
                <span className="rcwdb__buffer-icon">
                  <Timer size={12} aria-hidden="true" />
                </span>
                <span className="rcwdb__buffer-text">หลัง · ยังไม่เริ่ม</span>
              </div>
              <button
                type="button"
                className="rcwdb__buffer-close"
                aria-label="ปิดบัฟเฟอร์หลังประชุม"
                onClick={() => setShowAfterBuffer(false)}
              >
                <X size={12} aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="rcwdb__cozy">
            <BookText size={11} aria-hidden="true" />
            <span className="rcwdb__cozy-text">Cozy Desk · ห้องทำงาน</span>
          </div>

          <div className="rcwdb__days" role="group" aria-label="วันในสัปดาห์">
            {DAYS.map((day, index) => {
              const isSelected = selectedDays.includes(index);
              return (
                <button
                  key={day}
                  type="button"
                  className={`rcwdb__day${isSelected ? " is-selected" : ""}`}
                  aria-pressed={isSelected}
                  onClick={() => toggleDay(index)}
                >
                  {day}
                </button>
              );
            })}
          </div>

          <div className="rcwdb__footer">
            <span className="rcwdb__type-badge">Weekly</span>
            <div className="rcwdb__controls">
              <label className="rcwdb__switch" aria-label="เปิดหรือปิดการแจ้งเตือน">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={(event) => setEnabled(event.target.checked)}
                />
                <span className="rcwdb__switch-track" />
                <span className="rcwdb__switch-thumb" />
              </label>
              <button type="button" className="rcwdb__menu-btn" aria-label="ตัวเลือกเพิ่มเติม">
                <MoreVertical size={14} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {(!showBeforeBuffer || !showAfterBuffer) && (
        <button type="button" className="rcwdb__reset" onClick={resetBuffers}>
          แสดงแถบบัฟเฟอร์ทั้งหมดอีกครั้ง
        </button>
      )}
    </div>
  );
}
