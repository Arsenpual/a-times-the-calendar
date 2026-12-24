import { useCallback, useEffect, useRef, useState } from "react";
import { REMINDER_TYPE, computeNextDueAt, isReminderDue, isOneShotType } from "../lib/reminder-due-logic.js";
import { formatReminderNotificationPath, formatReminderNotificationText } from "../lib/reminder-notification-format.js";
import { resolveIntervalSlotsOnDate } from "../lib/reminder-time-conflict.js";
import { localDateKey } from "../lib/reminder-date-view.js";
import { logReminderEvent } from "../lib/reminder-telemetry.js";

// Interval stays outside the actionable due/snooze checklist, while still
// emitting standard `reminder/ทำซ้ำเป็นช่วง/...` notifications identically
// across every environment (AI Studio, localhost, public app) and Telegram.
const INTERVAL_GRACE_WINDOW_MINUTES = 2;

function getIntervalNotificationSlot(reminder, nowMs, reminders, activities) {
  if (!reminder.enabled || reminder.completedAt || reminder.type !== REMINDER_TYPE.INTERVAL) return null;
  const now = new Date(nowMs);
  const minute = now.getHours() * 60 + now.getMinutes();
  const slots = resolveIntervalSlotsOnDate(reminder, now, { reminders, activities });
  const scheduleSignature = `${reminder.amount}:${reminder.unit}:${reminder.windowStart || "all-day"}:${reminder.windowEnd || "all-day"}`;
  // Allow a short grace window (<= 2 min) so browser battery-saver / background tab
  // throttling never skips an interval slot whose exact minute passed during a pause.
  let matchedSlot = null;
  for (let i = slots.length - 1; i >= 0; i -= 1) {
    const slotMinute = slots[i];
    if (slotMinute <= minute && minute - slotMinute <= INTERVAL_GRACE_WINDOW_MINUTES) {
      matchedSlot = slotMinute;
      break;
    }
  }
  const active = matchedSlot !== null;
  return {
    active,
    scheduleSignature,
    slotKey: active ? `${scheduleSignature}:${localDateKey(now)}:${matchedSlot}` : "idle"
  };
}

/** Owns the mounted Reminder view's clock, due state, delivery and due actions.
 * Scheduling rules remain in the shared reminder-due-logic module.
 */
export function useDueReminders({
  reminders,
  activities = [],
  groups = [],
  setReminders,
  updateReminders,
  firebaseUser,
  sendTelegramReminder = async () => {},
  areTelegramNotificationsEnabled = () => false
}) {
  const [dueReminders, setDueReminders] = useState([]);
  const [dueNotifications, setDueNotifications] = useState([]);
  const [intervalNotifications, setIntervalNotifications] = useState([]);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const emittedDueNotificationKeysRef = useRef(new Set());
  const sentTelegramReminderKeysRef = useRef(new Set());
  const pendingTelegramRemindersRef = useRef(new Map());
  const sendingTelegramReminderKeysRef = useRef(new Set());
  const intervalTelegramSlotRef = useRef(new Map());

  useEffect(() => {
    emittedDueNotificationKeysRef.current.clear();
    sentTelegramReminderKeysRef.current.clear();
    pendingTelegramRemindersRef.current.clear();
    sendingTelegramReminderKeysRef.current.clear();
    intervalTelegramSlotRef.current.clear();
    setDueNotifications([]);
    setIntervalNotifications([]);
  }, [firebaseUser?.uid]);

  const dismissIntervalNotification = useCallback((notificationId) => {
    setIntervalNotifications((prev) => prev.filter((item) => item.id !== notificationId));
  }, []);

  const clearDueNotifications = useCallback(() => {
    setDueNotifications([]);
  }, []);

  useEffect(() => {
    // Repair stale weekly nextDueAt values after a schedule was edited or a
    // remote mirror returned an older date. A deliberate snooze is runtime
    // state and is allowed to land on a day outside the weekly selection.
    setReminders((previous) => {
      let changed = false;
      const next = previous.map((reminder) => {
        if (
          reminder.type !== REMINDER_TYPE.WEEKLY ||
          !reminder.enabled ||
          reminder.snoozedUntil === reminder.nextDueAt ||
          !Number.isFinite(reminder.nextDueAt) ||
          reminder.days?.includes(new Date(reminder.nextDueAt).getDay())
        ) return reminder;
        changed = true;
        return { ...reminder, nextDueAt: computeNextDueAt(reminder, Date.now()) };
      });
      return changed ? next : previous;
    });
  }, [reminders, setReminders]);

  useEffect(() => {
    let timeoutId = null;
    let active = true;

    const checkDue = () => {
      const now = Date.now();
      setNowTick(now); // อัปเดตเวลา "ตอนนี้" ทุกวินาทีตามเวลาจริงของเครื่อง
      try {
        // migration plan v2 เฟส 5 — ใช้ isReminderDue() จาก ../reminder-due-logic.js
        // แทนการเขียนเงื่อนไข filter เองตรงนี้ (เดิมเฟส 4 เขียนไว้ตรงนี้) เพื่อ
        // ให้เงื่อนไข "ถึงกำหนดหรือยัง" มีจุดเดียวที่ Cloud Function (เฟส 5)
        // เรียกใช้ตรงกันได้เป๊ะๆ ในอนาคต ไม่ต้องคัดลอกเงื่อนไข if ซ้ำอีกที่
        const due = reminders.filter((r) => isReminderDue(r, now));
        setDueReminders(due);
        // Queue a due delivery before advancing state. The queue remains in
        // memory for this open client and retries safely; the backend's
        // notification key remains the final cross-device dedupe.
        const newlyEmittedNotifications = [];
        const newlyEmittedIntervalNotifications = [];
        due.forEach((reminder) => {
          const scheduledDueAt = Number(reminder.nextDueAt || reminder.atMs || reminder.startedAt || 0);
          const key = `${reminder.id}:${scheduledDueAt}`;
          const notificationPath = formatReminderNotificationPath(reminder, groups);
          const notificationText = formatReminderNotificationText(reminder, groups);
          if (!emittedDueNotificationKeysRef.current.has(key)) {
            emittedDueNotificationKeysRef.current.add(key);
            // If a reminder was already overdue by >2 minutes when the page loaded,
            // keep its original due timestamp so refresh never treats it as a fresh live alert.
            const effectiveCreatedAt =
              Number.isFinite(scheduledDueAt) && scheduledDueAt > 0 && now - scheduledDueAt > 2 * 60 * 1000
                ? scheduledDueAt
                : now;
            newlyEmittedNotifications.push({
              id: `rem:${key}`,
              reminderId: reminder.id,
              type: reminder.type,
              text: notificationText,
              createdAt: effectiveCreatedAt
            });
          }
          if (reminder.telegramMuted || !areTelegramNotificationsEnabled(firebaseUser?.uid) || sentTelegramReminderKeysRef.current.has(key)) return;
          const existing = pendingTelegramRemindersRef.current.get(key);
          pendingTelegramRemindersRef.current.set(key, {
            reminderId: reminder.id,
            title: notificationPath,
            notificationKind: "reminder",
            nextRetryAt: existing?.nextRetryAt || 0,
            attempts: existing?.attempts || 0
          });
        });
        const activeReminderIds = new Set(reminders.filter((r) => r.enabled && !r.completedAt).map((r) => r.id));
        for (const [key, delivery] of pendingTelegramRemindersRef.current) {
          if (delivery.reminderId && !activeReminderIds.has(delivery.reminderId)) {
            pendingTelegramRemindersRef.current.delete(key);
            continue;
          }
          if (sentTelegramReminderKeysRef.current.has(key) || sendingTelegramReminderKeysRef.current.has(key)) continue;
          if (delivery.nextRetryAt && now < delivery.nextRetryAt) continue;
          sendingTelegramReminderKeysRef.current.add(key);
          sendTelegramReminder(delivery.title, delivery.notificationKind, key)
            .then(() => {
              // A resolved backend response has either sent, deduplicated, or
              // intentionally declined the optional channel. In all cases it
              // must not be retried every second by this browser.
              sentTelegramReminderKeysRef.current.add(key);
              pendingTelegramRemindersRef.current.delete(key);
            })
            .catch((error) => {
              // Keep the record queued with exponential backoff (15s -> 30s -> 60s -> max 5m)
              // so transient network/Render/Telegram failures do not spam /api/telegram/notify every 1s.
              const current = pendingTelegramRemindersRef.current.get(key);
              if (current) {
                const attempts = (current.attempts || 0) + 1;
                const retrySec = Number(error?.retryAfterSeconds) || Math.min(300, 15 * Math.pow(2, attempts - 1));
                pendingTelegramRemindersRef.current.set(key, {
                  ...current,
                  attempts,
                  nextRetryAt: Date.now() + retrySec * 1000
                });
              }
            })
            .finally(() => sendingTelegramReminderKeysRef.current.delete(key));
        }

        // Seed the active interval slot on mount so opening the page halfway
        // through a slot does not fire a stale alert, then emit the standard
        // `reminder/ทำซ้ำเป็นช่วง/...` notification across both in-app alerts
        // and Telegram whenever a new active slot begins.
        const activeIntervalIds = new Set();
        reminders.forEach((reminder) => {
          const slot = getIntervalNotificationSlot(reminder, now, reminders, activities);
          if (!slot) return;
          activeIntervalIds.add(reminder.id);
          const previousSlot = intervalTelegramSlotRef.current.get(reminder.id);
          if (!previousSlot || previousSlot.scheduleSignature !== slot.scheduleSignature) {
            intervalTelegramSlotRef.current.set(reminder.id, slot);
            return;
          }
          if (previousSlot.slotKey === slot.slotKey) return;
          intervalTelegramSlotRef.current.set(reminder.id, slot);
          if (!slot.active) return;
          const intervalKey = `interval:${reminder.id}:${slot.slotKey}`;
          const notificationPath = formatReminderNotificationPath(reminder, groups);
          const notificationText = formatReminderNotificationText(reminder, groups);
          if (!emittedDueNotificationKeysRef.current.has(intervalKey)) {
            emittedDueNotificationKeysRef.current.add(intervalKey);
            const entry = {
              id: `rem:${intervalKey}`,
              reminderId: reminder.id,
              type: reminder.type,
              text: notificationText,
              createdAt: now
            };
            newlyEmittedNotifications.push(entry);
            newlyEmittedIntervalNotifications.push(entry);
          }
          if (!areTelegramNotificationsEnabled(firebaseUser?.uid)) return;
          sendTelegramReminder(
            notificationPath,
            "interval",
            intervalKey
          ).catch(() => {
            // Telegram is optional; an unavailable bot must not alter the
            // interval schedule or interrupt the timeline.
          });
        });
        if (newlyEmittedNotifications.length > 0) {
          setDueNotifications((prev) => [...prev, ...newlyEmittedNotifications].slice(-30));
        }
        if (newlyEmittedIntervalNotifications.length > 0) {
          setIntervalNotifications((prev) => {
            const existingIds = new Set(prev.map((item) => item.id));
            const additions = newlyEmittedIntervalNotifications.filter((item) => !existingIds.has(item.id));
            return [...prev, ...additions].slice(-5);
          });
        }
        setIntervalNotifications((prev) => {
          const filtered = prev.filter((item) => !item.reminderId || activeIntervalIds.has(item.reminderId));
          return filtered.length === prev.length ? prev : filtered;
        });
        for (const reminderId of intervalTelegramSlotRef.current.keys()) {
          if (!activeIntervalIds.has(reminderId)) intervalTelegramSlotRef.current.delete(reminderId);
        }
      } catch {
        // Keep the live clock ticking even if a single due-check iteration fails.
      }
    };

    const scheduleNextTick = () => {
      if (!active) return;
      if (timeoutId !== null) clearTimeout(timeoutId);
      const msUntilNextSecond = 1000 - (Date.now() % 1000);
      timeoutId = setTimeout(() => {
        if (!active) return;
        checkDue();
        scheduleNextTick();
      }, Math.max(20, msUntilNextSecond + 10));
    };

    const syncImmediately = () => {
      if (!active) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      checkDue();
      scheduleNextTick();
    };

    checkDue();
    scheduleNextTick();

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", syncImmediately);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", syncImmediately);
      window.addEventListener("pageshow", syncImmediately);
      window.addEventListener("online", syncImmediately);
    }

    return () => {
      active = false;
      if (timeoutId !== null) clearTimeout(timeoutId);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", syncImmediately);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", syncImmediately);
        window.removeEventListener("pageshow", syncImmediately);
        window.removeEventListener("online", syncImmediately);
      }
    };
  }, [reminders, activities, groups, firebaseUser?.uid]);


  /**
   * @param {string} reminderId
   * @param {number} [snoozeMinutes] ถ้าระบุ — เลื่อน nextDueAt ไปตามจำนวน
   *   นาทีนี้ตรงๆ (snooze แบบกำหนดเวลาเอง, migration plan v2 เฟส 1.3) แทน
   *   การคำนวณรอบถัดไปตาม logic ปกติของ type นั้นๆ — ใช้ได้แม้กับ one-shot
   *   type (เดิมจะปิด enabled ไปเลยถ้าไม่ระบุ snoozeMinutes) เพราะ "เลื่อน
   *   เตือนภายหลัง" ควรคงเปิดอยู่ต่อไม่ว่า type ไหน ไม่แก้ schedule fields
   *   เดิม (เช่น interval ไม่ขยับ amount/unit) แค่เขียนทับ nextDueAt ครั้งเดียว
   */
  const scheduleNext = (reminderId, snoozeMinutes) => {
    // จับ "ตอนกดปุ่ม" เพียงครั้งเดียวก่อนเข้าตัว state updater เพื่อให้
    // nextDueAt เป็น now + นาทีที่ผู้ใช้เลือกจริง ๆ ไม่ขึ้นกับจังหวะ React
    // เรียก updater ซ้ำในโหมด development.
    const snoozedUntil = typeof snoozeMinutes === "number"
      ? Date.now() + snoozeMinutes * 60 * 1000
      : null;
    updateReminders((prev) =>
      prev.map((r) => {
        if (r.id !== reminderId) return r;
        if (typeof snoozeMinutes === "number") {
          logReminderEvent("reminder_snoozed", { reminder_type: r.type, snooze_minutes: snoozeMinutes });
          return { ...r, enabled: true, nextDueAt: snoozedUntil, snoozedUntil };
        }
        if (isOneShotType(r.type)) return { ...r, enabled: false, nextDueAt: Infinity };
        return { ...r, snoozedUntil: null, nextDueAt: computeNextDueAt(r, Date.now()) };
      })
    );
  };

  /**
   * "ทำเสร็จแล้ว" บน due-banner (migration plan v2 เฟส 4) — เรียกได้เฉพาะ
   * type ที่ปรากฏใน dueReminders เท่านั้น (interval/weekly/event-anchored/
   * once-at/countdown — checkDue() กรอง routine/stopwatch ออกไปแต่ต้นอยู่
   * แล้ว ทั้งสอง type นี้จึงไม่มีทางถูกเรียกฟังก์ชันนี้ผ่าน due-banner):
   *   - one-shot (once-at/countdown): completedAt = ตอนนี้, ปิด enabled,
   *     เข้า tab "ทำเสร็จแล้ว" ถาวร — แยกจาก scheduleNext ตรงที่ scheduleNext
   *     ไม่เคยเซ็ต completedAt เลย (ปิดเฉยๆ ไม่นับว่า "ทำเสร็จ" อย่างเป็น
   *     ทางการ ผู้ใช้อาจแค่ปิดเพราะเปลี่ยนใจ ไม่ใช่ทำสำเร็จ)
   *   - ประเภทวนซ้ำ (interval/weekly/event-anchored): "ทำเสร็จแล้ว" หมายถึง
   *     จบรอบนี้แล้วเข้ารอบถัดไปทันที ไม่ค้างอยู่ tab ทำเสร็จแล้วถาวร —
   *     completedAt จึงยังเป็น null เสมอสำหรับกลุ่มนี้ พฤติกรรมเดียวกับ
   *     scheduleNext(id) แบบไม่ระบุ snooze
   */
  const markCompleted = (reminderId) => {
    updateReminders((prev) =>
      prev.map((r) => {
        if (r.id !== reminderId) return r;
        if (isOneShotType(r.type)) {
          logReminderEvent("reminder_completed", { reminder_type: r.type });
          return { ...r, completedAt: Date.now(), enabled: false, nextDueAt: Infinity, snoozedUntil: null };
        }
        logReminderEvent("reminder_completed", { reminder_type: r.type });
        return { ...r, snoozedUntil: null, nextDueAt: computeNextDueAt(r, Date.now()) };
      })
    );
  };


  return {
    dueReminders,
    dueNotifications,
    clearDueNotifications,
    intervalNotifications,
    dismissIntervalNotification,
    nowTick,
    scheduleNext,
    markCompleted
  };
}
