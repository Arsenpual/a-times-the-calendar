import { useCallback, useEffect, useState } from "react";

const REMINDER_TIMELINE_COLORS_STORAGE_KEY = "reminder-timeline-colors";
const REMINDER_DARK_MODE_KEY = "reminder-dark-mode";
const DEFAULT_REMINDER_TIMELINE_COLORS = {
  nowIndicator: "#ea4335"
};
const NOW_INDICATOR_RESET_SECONDS_KEY = "reminder-now-indicator-reset-seconds";
export const DEFAULT_NOW_INDICATOR_RESET_SECONDS = 3;
export const MIN_NOW_INDICATOR_RESET_SECONDS = 1;
export const MAX_NOW_INDICATOR_RESET_SECONDS = 120;

export function normalizeNowIndicatorResetSeconds(value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < MIN_NOW_INDICATOR_RESET_SECONDS) {
    return DEFAULT_NOW_INDICATOR_RESET_SECONDS;
  }
  return Math.min(MAX_NOW_INDICATOR_RESET_SECONDS, Math.round(numeric));
}

function loadNowIndicatorResetSeconds() {
  try {
    const saved = window.localStorage.getItem(NOW_INDICATOR_RESET_SECONDS_KEY);
    return saved === null ? DEFAULT_NOW_INDICATOR_RESET_SECONDS : normalizeNowIndicatorResetSeconds(saved);
  } catch {
    return DEFAULT_NOW_INDICATOR_RESET_SECONDS;
  }
}

function loadReminderTimelineColors() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(REMINDER_TIMELINE_COLORS_STORAGE_KEY));
    if (!saved || typeof saved !== "object") return DEFAULT_REMINDER_TIMELINE_COLORS;
    const isColor = (value) => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
    return {
      nowIndicator: isColor(saved.nowIndicator) ? saved.nowIndicator : DEFAULT_REMINDER_TIMELINE_COLORS.nowIndicator
    };
  } catch {
    return DEFAULT_REMINDER_TIMELINE_COLORS;
  }
}

/** Device-local display preferences shared by both modes. */
export function useDisplayPreferences() {
  // Use the current light base while the app's color system is being redesigned.
  useEffect(() => { document.documentElement.setAttribute("data-theme", "light"); }, []);

  const [reminderDarkMode, setReminderDarkMode] = useState(() => {
    try {
      return window.localStorage.getItem(REMINDER_DARK_MODE_KEY) === "true";
    } catch {
      return false;
    }
  });
  useEffect(() => {
    document.documentElement.setAttribute("data-reminder-theme", reminderDarkMode ? "dark" : "light");
    try {
      window.localStorage.setItem(REMINDER_DARK_MODE_KEY, String(reminderDarkMode));
    } catch {
      // localStorage ไม่พร้อมใช้: เปลี่ยนโหมดมืดใน session ปัจจุบันได้ตามปกติ
    }
  }, [reminderDarkMode]);

  // สีของเอฟเฟกต์เวลาใน Reminder Timeline เป็น preference ฝั่งเครื่อง:
  // ไม่เกี่ยวกับข้อมูล Activity/Reminder จึงไม่ควร sync ขึ้น Calendar หรือ Firebase.
  const [reminderTimelineColors, setReminderTimelineColorsState] = useState(loadReminderTimelineColors);
  const setReminderTimelineColors = useCallback((partialColors) => {
    setReminderTimelineColorsState((previous) => {
      const next = { ...previous, ...partialColors };
      try {
        window.localStorage.setItem(REMINDER_TIMELINE_COLORS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // localStorage ไม่พร้อมใช้: เปลี่ยนสีใน session ปัจจุบันได้ตามปกติ
      }
      return next;
    });
  }, []);

  const [nowIndicatorResetSeconds, setNowIndicatorResetSecondsState] = useState(loadNowIndicatorResetSeconds);
  const setNowIndicatorResetSeconds = useCallback((value) => {
    const next = normalizeNowIndicatorResetSeconds(value);
    setNowIndicatorResetSecondsState(next);
    try {
      window.localStorage.setItem(NOW_INDICATOR_RESET_SECONDS_KEY, String(next));
    } catch {
      // localStorage ไม่พร้อมใช้: เปลี่ยนเวลา reset ใน session ปัจจุบันได้ตามปกติ
    }
  }, []);

  return {
    reminderTimelineColors, setReminderTimelineColors,
    nowIndicatorResetSeconds, setNowIndicatorResetSeconds,
    reminderDarkMode, setReminderDarkMode
  };
}
