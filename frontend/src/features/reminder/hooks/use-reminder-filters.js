import { useState } from "react";
import { localDateKey, reminderSlotsOnDate } from "../lib/reminder-date-view.js";
import {
  DEFAULT_REMINDER_SORT,
  compareRemindersByUpcomingTime,
  normalizeReminderSort
} from "../lib/reminder-upcoming-time.js";

const REMINDER_SORT_STORAGE_KEY = "times-reminder-card-sort-v1";

function loadReminderSort() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return DEFAULT_REMINDER_SORT;
    const raw = window.localStorage.getItem(REMINDER_SORT_STORAGE_KEY);
    if (!raw) return DEFAULT_REMINDER_SORT;
    try {
      return normalizeReminderSort(JSON.parse(raw));
    } catch {
      return normalizeReminderSort(raw);
    }
  } catch {
    return DEFAULT_REMINDER_SORT;
  }
}

// One filter state feeds both the list and timeline.
export function useReminderFilters(reminders, { tagSearchTerms = [], tagSearchDraft = "", groups = [], nowTick = Date.now() } = {}) {
  // Explicit names keep the two primary date filters distinguishable from
  // the status/type/group filters used by the rest of Reminder Mode.
  const [reminderDateFilter, setReminderDateFilter] = useState("all");
  const [pickedDate, setPickedDate] = useState(localDateKey);
  const selectedDateKey = reminderDateFilter === "date" ? pickedDate : localDateKey();
  const selectedDate = new Date(selectedDateKey + "T00:00:00");
  const todayDate = new Date(localDateKey() + "T00:00:00");
  const selectDate = (value) => { if (value) { setPickedDate(value); setReminderDateFilter("date"); } };
  const [reminderStatusTab, setReminderStatusTab] = useState("enabled");
  // Controls the visual order only. It does not change any schedule field.
  const [reminderTimeSort, setReminderTimeSortState] = useState(loadReminderSort);
  const setReminderTimeSort = (nextValue) => {
    setReminderTimeSortState((previous) => {
      const resolved = typeof nextValue === "function" ? nextValue(previous) : nextValue;
      const normalized = normalizeReminderSort(resolved);
      try {
        if (typeof window !== "undefined" && window.localStorage) {
          window.localStorage.setItem(REMINDER_SORT_STORAGE_KEY, JSON.stringify(normalized));
        }
      } catch {
        // Ignore storage quota / private mode failures.
      }
      return normalized;
    });
  };

  // ตัวกรองประเภทใน left nav (migration plan v2 เฟส 2) — null = ไม่กรอง
  // (แสดงทุกประเภท) client-side ล้วนๆ ไม่กระทบ backend หรือ query ใด ๆ
  const [activeTypeFilter, setActiveTypeFilter] = useState(null);
  const toggleTypeFilter = (type) => {
    setActiveTypeFilter((prev) => (prev === type ? null : type));
  };

  // ตัวกรองกลุ่ม/โปรเจกต์ (migration plan v2 เฟส 3) — ทำงานคู่ขนานกับ
  // activeTypeFilter (AND กัน ถ้าเปิดทั้งคู่พร้อมกัน) client-side เช่นกัน
  const [activeGroupFilter, setActiveGroupFilter] = useState(null);
  const toggleGroupFilter = (groupId) => {
    setActiveGroupFilter((prev) => (prev === groupId ? null : groupId));
  };


  const isAlwaysEnabledClock = (r) => r.type === "countdown" || r.type === "stopwatch";
  // Routine ที่ถูกรวมร่างเข้ากับ Once-At หรือ Weekly แล้ว จะอยู่ใน Hybrid Card จนกว่าจะแยกออก
  // จึงไม่แสดงเป็น Routine Card ซ้ำแยกอีกใบในรายการ
  const mergedRoutineIds = new Set(
    reminders
      .filter((r) => (r.type === "once-at" || r.type === "weekly") && Boolean(r.routineId))
      .map((r) => r.routineId)
  );
  const isStandaloneVisible = (r) => !(r.type === "routine" && mergedRoutineIds.has(r.id));
  const enabledReminders = reminders.filter((r) => isStandaloneVisible(r) && ((r.enabled && !r.completedAt) || isAlwaysEnabledClock(r)));
  const pausedReminders = reminders.filter((r) => isStandaloneVisible(r) && !r.enabled && !r.completedAt && !isAlwaysEnabledClock(r));
  const completedReminders = reminders.filter((r) => isStandaloneVisible(r) && !!r.completedAt && !isAlwaysEnabledClock(r));
  const filterByType = (list) => (activeTypeFilter ? list.filter((r) => r.type === activeTypeFilter) : list);
  const filterByGroup = (list) => (activeGroupFilter ? list.filter((r) => r.groupId === activeGroupFilter) : list);
  const effectiveTagTerms = [...tagSearchTerms, tagSearchDraft.trim()]
    .map((term) => String(term).replace(/^#/, "").trim().toLowerCase())
    .filter(Boolean);
  const groupNameById = new Map(groups.map((group) => [group.id, String(group.name || "").toLowerCase()]));
  const filterByTagSearch = (list) => {
    if (effectiveTagTerms.length === 0) return list;
    return list.filter((reminder) => {
      const tags = Array.isArray(reminder.tags) ? reminder.tags.join(" ") : "";
      const haystack = [
        reminder.title || "",
        reminder.note || "",
        reminder.eventName || "",
        tags,
        groupNameById.get(reminder.groupId) || ""
      ].join(" ").toLowerCase();
      return effectiveTagTerms.some((term) => haystack.includes(term));
    });
  };
  const isReminderOnSelectedDate = (reminder) => reminderSlotsOnDate(reminder, selectedDate).length > 0;
  const applyFilters = (list) => filterByTagSearch(filterByGroup(filterByType(list))).filter((r) => reminderDateFilter === "all" || isReminderOnSelectedDate(r));
  const sortByDueTime = (list) => [...list].sort((left, right) =>
    compareRemindersByUpcomingTime(left, right, nowTick, reminderTimeSort)
  );
  const visibleEnabledReminders = sortByDueTime(applyFilters(enabledReminders));
  const visiblePausedReminders = sortByDueTime(applyFilters(pausedReminders));
  const visibleCompletedReminders = sortByDueTime(applyFilters(completedReminders));
  const todayReminderCount = reminders.filter((reminder) => reminderSlotsOnDate(reminder, todayDate).length > 0).length;

  return {
    reminderDateFilter,
    setReminderDateFilter,
    selectedDateKey,
    selectedDate,
    selectDate,
    todayReminderCount,
    reminderStatusTab,
    setReminderStatusTab,
    reminderTimeSort,
    setReminderTimeSort,
    activeTypeFilter,
    setActiveTypeFilter,
    activeGroupFilter,
    setActiveGroupFilter,
    toggleTypeFilter,
    toggleGroupFilter,
    enabledReminders,
    pausedReminders,
    completedReminders,
    visibleEnabledReminders,
    visiblePausedReminders,
    visibleCompletedReminders
  };
}
