import { useCallback, useEffect, useState } from "react";

const REMINDER_TIMELINE_COLORS_STORAGE_KEY = "reminder-timeline-colors";
const APP_DARK_MODE_KEY = "times-app-dark-mode";
const LEGACY_REMINDER_DARK_MODE_KEY = "reminder-dark-mode";
const LEGACY_ACTIVITY_THEME_KEY = "times-activity-day-view-theme";
const DEFAULT_REMINDER_TIMELINE_COLORS = {
  nowIndicator: "#ea4335"
};

function readInitialDarkMode() {
  try {
    const unified = window.localStorage.getItem(APP_DARK_MODE_KEY);
    if (unified === "true" || unified === "false") return unified === "true";
    const legacyReminder = window.localStorage.getItem(LEGACY_REMINDER_DARK_MODE_KEY);
    if (legacyReminder === "true") return true;
    const legacyActivity = window.localStorage.getItem(LEGACY_ACTIVITY_THEME_KEY);
    if (legacyActivity === "dark") return true;
    return false;
  } catch {
    return false;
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
  const [darkMode, setDarkMode] = useState(readInitialDarkMode);
  useEffect(() => {
    const nextTheme = darkMode ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", nextTheme);
    document.documentElement.setAttribute("data-reminder-theme", nextTheme);
    try {
      window.localStorage.setItem(APP_DARK_MODE_KEY, String(darkMode));
      window.localStorage.setItem(LEGACY_REMINDER_DARK_MODE_KEY, String(darkMode));
      window.localStorage.setItem(LEGACY_ACTIVITY_THEME_KEY, nextTheme);
    } catch {
      // localStorage ไม่พร้อมใช้: เปลี่ยนโหมดมืดใน session ปัจจุบันได้ตามปกติ
    }
  }, [darkMode]);

  const setTheme = useCallback((nextTheme) => {
    setDarkMode(nextTheme === "dark");
  }, []);

  // สีของเอฟเฟกต์เวลาใน Reminder Timeline เป็น preference ฝั่งเครื่อง:
  // ไม่เกี่ยวกับข้อมูล Activity/Reminder จึงไม่ควร sync ขึ้น Calendar หรือ Firebase.
  const [reminderTimelineColors, setReminderTimelineColorsState] = useState(loadReminderTimelineColors);
  useEffect(() => {
    if (typeof document === "undefined") return;
    const color = reminderTimelineColors?.nowIndicator || DEFAULT_REMINDER_TIMELINE_COLORS.nowIndicator;
    document.documentElement.style.setProperty("--app-now-indicator-color", color);
  }, [reminderTimelineColors?.nowIndicator]);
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

  return {
    reminderTimelineColors, setReminderTimelineColors,
    darkMode, setDarkMode,
    theme: darkMode ? "dark" : "light", setTheme
  };
}
