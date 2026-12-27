import { useEffect, useMemo, useRef, useState } from "react";
import { reminderSlotsOnDate, localDateKey } from "../lib/reminder-date-view.js";
import { resolveIntervalSlotsOnDate } from "../lib/reminder-time-conflict.js";
import { REMINDER_TYPE } from "../lib/reminder-due-logic.js";
import { activityDate } from "../../../shared/lib/date-utils.js";
import { getDisplayColor } from "../../../domains/schedule/activity-colors.js";
import { layoutOverlaps } from "../../../domains/schedule/timeline-layout.js";

export const ZOOM_LEVELS_MINUTES = [60, 15, 5, 1];
export const ZOOM_MULTIPLIERS = ["×1", "×4", "×12", "×60"];
export const ROW_HEIGHT_PX = 32;
const DEFAULT_SPACER_HEIGHT_PX = 240;
const DEFAULT_ZOOM_INDEX = ZOOM_LEVELS_MINUTES.indexOf(15);
export const DEFAULT_NOW_INDICATOR_RESET_SECONDS = 7;

function getReminderTimeSlots(reminder, dateMs, reminders, activities) {
  const date = new Date(dateMs);
  if (reminder?.type === REMINDER_TYPE.INTERVAL) {
    return resolveIntervalSlotsOnDate(reminder, date, { reminders, activities });
  }
  return reminderSlotsOnDate(reminder, date);
}

function getIndicatorOffsetY(container) {
  if (!container) return 0;
  // `.now-indicator` is positioned at `top: 50%` of `.timeline-viewport`,
  // which matches `.tape-scroll-container`'s outer height (`offsetHeight`),
  // even when a horizontal scrollbar reduces `clientHeight`.
  const height = container.offsetHeight > 0 ? container.offsetHeight : container.clientHeight;
  return height / 2;
}

function measureTimelineGeometry(container, fallbackSpacerPx, fallbackDayHeight) {
  const firstRow = container.querySelector?.(".time-row");
  const bottomSpacer = container.querySelector?.(".tape-spacer-bottom");
  const dayStartY = firstRow && Number.isFinite(firstRow.offsetTop) && firstRow.offsetTop > 0
    ? firstRow.offsetTop
    : fallbackSpacerPx;
  const dayHeight = firstRow && bottomSpacer &&
    Number.isFinite(bottomSpacer.offsetTop) &&
    bottomSpacer.offsetTop > dayStartY
    ? bottomSpacer.offsetTop - dayStartY
    : fallbackDayHeight;

  let indicatorOffsetY = getIndicatorOffsetY(container);
  const indicatorEl = container.parentElement?.querySelector?.(".now-indicator");
  if (
    indicatorEl &&
    !indicatorEl.hidden &&
    typeof indicatorEl.getBoundingClientRect === "function" &&
    typeof container.getBoundingClientRect === "function"
  ) {
    const indRect = indicatorEl.getBoundingClientRect();
    const contRect = container.getBoundingClientRect();
    const indCenterY = indRect.top + indRect.height / 2;
    if (
      contRect.height > 0 &&
      indRect.width > 0 &&
      indCenterY > contRect.top &&
      indCenterY < contRect.bottom
    ) {
      indicatorOffsetY = indCenterY - contRect.top;
    }
  }

  const maxScrollTop = Number.isFinite(container.scrollHeight) && container.scrollHeight > container.clientHeight
    ? container.scrollHeight - container.clientHeight
    : Math.max(0, fallbackSpacerPx * 2 + fallbackDayHeight - container.clientHeight);

  return { dayStartY, dayHeight, indicatorOffsetY, maxScrollTop };
}

/** Timeline projection and viewport lifecycle; does not mutate reminders. */
export function useReminderTimeline({
  reminders, activities, categories, activityCategoryMap,
  selectedDate, selectedDateKey, activeTypeFilter, activeGroupFilter,
  nowTick, defaultLineColor, formatDurationClock, nowIndicatorResetSeconds = DEFAULT_NOW_INDICATOR_RESET_SECONDS,
  isVisible = true
}) {
  const DEFAULT_LINE_COLOR = defaultLineColor;
  const [zoomIndex, setZoomIndex] = useState(DEFAULT_ZOOM_INDEX);
  const [showZoomIndicator, setShowZoomIndicator] = useState(false);
  const [viewportHeight, setViewportHeight] = useState(0);
  const timelineViewportRef = useRef(null);
  const tapeScrollRef = useRef(null);
  const zoomIndexRef = useRef(zoomIndex);
  zoomIndexRef.current = zoomIndex;
  const pendingZoomMinuteRef = useRef(null);
  const zoomToastTimerRef = useRef(null);
  const isUserInteractingRef = useRef(false);
  const returningFromUserRef = useRef(false);
  const idleTimeoutRef = useRef(null);
  const needsImmediateSnapRef = useRef(true);
  const lastProgrammaticScrollTopRef = useRef(null);
  const resetDelayMsRef = useRef(DEFAULT_NOW_INDICATOR_RESET_SECONDS * 1000);
  const normalizedResetSeconds = Number(nowIndicatorResetSeconds);
  resetDelayMsRef.current = (Number.isFinite(normalizedResetSeconds) && normalizedResetSeconds >= 1 ? normalizedResetSeconds : DEFAULT_NOW_INDICATOR_RESET_SECONDS) * 1000;

  const minutesPerRow = ZOOM_LEVELS_MINUTES[zoomIndex];
  const zoomMultiplier = ZOOM_MULTIPLIERS[zoomIndex] || `×${Math.round(60 / minutesPerRow)}`;
  const totalRows = 1440 / minutesPerRow;
  const singleDayHeight = totalRows * ROW_HEIGHT_PX;

  // แสดงวันเดียว (00:00 - 24:00) ต่อ track เดียวเท่านั้น และใส่ spacer บน/ล่าง
  // ให้สูงอย่างน้อยครึ่งหนึ่งของ viewport เสมอ เพื่อให้ now-indicator กลางจอ
  // ชี้เวลาจริงได้ครบทุกวินาทีตั้งแต่ 00:00 ถึง 24:00 ในทุกสเกล (60/15/5/1 นาที)
  const SPACER_HEIGHT_PX = Math.max(DEFAULT_SPACER_HEIGHT_PX, Math.ceil(viewportHeight / 2) + 16);
  const zoomContextRef = useRef(null);
  zoomContextRef.current = { selectedDateKey, spacerHeight: SPACER_HEIGHT_PX, singleDayHeight };

  useEffect(() => {
    const container = tapeScrollRef.current;
    if (!isVisible || !container) return undefined;

    let rafId = null;
    let lastMeasuredHeight = 0;
    const measure = () => {
      const nextHeight = container.offsetHeight > 0 ? container.offsetHeight : container.clientHeight;
      if (nextHeight > 0 && nextHeight !== lastMeasuredHeight) {
        lastMeasuredHeight = nextHeight;
        if (!isUserInteractingRef.current) {
          needsImmediateSnapRef.current = true;
        }
        setViewportHeight(nextHeight);
      }
    };

    measure();
    if (typeof ResizeObserver !== "function") return undefined;
    const observer = new ResizeObserver(() => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        measure();
      });
    });
    observer.observe(container);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [isVisible]);

  const tapeRows = useMemo(() => {
    const rows = [];
    const now = selectedDate;
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    // Timeline ใช้ filter ชุดเดียวกับ nav-sidebar/main-panel: แสดงเฉพาะ
    // reminder ที่ใช้งานอยู่และตรงกับประเภท/กลุ่มที่ผู้ใช้เลือก. รายการที่
    // พักหรือทำสำเร็จแล้วต้องไม่ทิ้ง chip/slot ค้างบน timeline.
    const reminderSlots = reminders
      .filter((r) => (
        r.enabled &&
        !r.completedAt &&
        (!activeTypeFilter || r.type === activeTypeFilter) &&
        (!activeGroupFilter || r.groupId === activeGroupFilter)
      ))
      .map((r) => ({
      reminder: r,
      minutes: getReminderTimeSlots(r, startOfToday, reminders, activities)
      }));

    for (let i = 0; i < totalRows; i++) {
      const startMinute = i * minutesPerRow;
      const isMajor = startMinute % 60 === 0;
      const hours = Math.floor(startMinute / 60);
      const mins = startMinute % 60;
      const endMinute = startMinute + minutesPerRow;

      const label = `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;

      const flags = [];
      for (const { reminder, minutes } of reminderSlots) {
        for (const slotMinute of minutes) {
          if (slotMinute >= startMinute && slotMinute < endMinute) {
            flags.push(reminder);
            break; // กันไม่ให้ reminder เดียวกันถูกนับซ้ำในแถวเดียวกัน (เช่น interval ถี่กว่า minutesPerRow)
          }
        }
      }

      rows.push({
        key: `row-${startMinute}`,
        startMinute,
        isMajor,
        label,
        flags
      });
    }

    return rows;
  }, [reminders, activities, minutesPerRow, totalRows, activeTypeFilter, activeGroupFilter, selectedDateKey]);

  // ให้ track กว้างตามจำนวน reminder ที่อยู่เวลาเดียวกัน เพื่อให้ผู้ใช้
  // เลื่อนดูทุก chip ทางแนวนอนได้ แทนการซ่อนรายการส่วนเกินในแต่ละแถว.
  const maxConcurrentReminderChips = useMemo(
    () => Math.max(1, ...tapeRows.map((row) => row.flags.length)),
    [tapeRows]
  );
  const timelineTrackMinWidth = 48 + (maxConcurrentReminderChips * 204) + 8;

  // Activity Mode และ Reminder Mode ใช้ข้อมูล Google Calendar ชุดเดียวกัน:
  // timeline นี้จึงแสดงเฉพาะกิจกรรมที่ทับกับ "วันนี้" และคำนวณตำแหน่งจาก
  // เวลาเริ่ม/จบจริง (รองรับกิจกรรมข้ามเที่ยงคืนด้วย) โดยไม่สร้างสำเนาข้อมูล
  // activity ไว้ใน reminder store อีกชุดหนึ่ง
  const calendarTimelineBlocks = useMemo(() => {
    const dayStart = new Date(selectedDateKey + "T00:00:00");
    dayStart.setHours(0, 0, 0, 0);
    const dayStartMs = dayStart.getTime();
    const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;
    const pixelsPerMinute = ROW_HEIGHT_PX / minutesPerRow;

    const blocks = activities
      .map((activity) => {
        // All-day activities belong only to Activity Mode. They have no
        // concrete time-of-day and must not appear on Reminder's timeline.
        if (!activity.start?.dateTime) return null;
        const start = activityDate(activity.start);
        if (!start || Number.isNaN(start.getTime())) return null;

        const parsedEnd = activityDate(activity.end);
        const end = parsedEnd && !Number.isNaN(parsedEnd.getTime())
          ? parsedEnd
          : new Date(start.getTime() + 30 * 60 * 1000);
        const actualStartMs = start.getTime();
        const actualEndMs = Math.max(end.getTime(), actualStartMs + 60 * 1000);
        const startMs = Math.max(actualStartMs, dayStartMs);
        const endMs = Math.min(actualEndMs, dayEndMs);
        if (endMs <= dayStartMs || startMs >= dayEndMs || endMs <= startMs) return null;

        const color = getDisplayColor(activity, activityCategoryMap, categories);
        const isActive = nowTick >= actualStartMs && nowTick < actualEndMs;
        const isUpcoming = nowTick < actualStartMs;
        const elapsedSeconds = Math.max(0, Math.floor((nowTick - actualStartMs) / 1000));
        const countdownSeconds = Math.max(0, Math.ceil((actualStartMs - nowTick) / 1000));
        return {
          id: activity.id,
          activity,
          title: activity.summary || "(ไม่มีชื่อกิจกรรม)",
          top: SPACER_HEIGHT_PX + ((startMs - dayStartMs) / 60000) * pixelsPerMinute,
          height: Math.max(22, ((endMs - startMs) / 60000) * pixelsPerMinute),
          startMin: (startMs - dayStartMs) / 60000,
          endMin: (endMs - dayStartMs) / 60000,
          color,
          actualStartMs,
          actualEndMs,
          isActive,
          isUpcoming,
          elapsedSeconds,
          countdownSeconds,
          remainingSeconds: Math.max(0, Math.ceil((actualEndMs - nowTick) / 1000))
        };
      })
      .filter(Boolean);

    // Match Week Spine's puzzle layout exactly: activities with intersecting
    // time ranges receive adjacent lanes instead of covering one another.
    const lanes = layoutOverlaps(blocks.map((block) => ({
      id: block.id,
      startMin: block.startMin,
      endMin: block.endMin
    })));
    return blocks.map((block) => ({
      ...block,
      stackIndex: lanes[block.id]?.stackIndex || 0,
      hidden: lanes[block.id]?.hidden || false,
      hiddenCount: lanes[block.id]?.hiddenCount || 0,
      laneCount: lanes[block.id]?.columns || 1,
      stackZ: lanes[block.id]?.stackZ || 1,
      titleBelow: lanes[block.id]?.titleBelow || false,
      titleOffsetMinutes: lanes[block.id]?.titleOffsetMinutes || 0
    }));
  }, [activities, activityCategoryMap, categories, minutesPerRow, nowTick, SPACER_HEIGHT_PX, selectedDateKey]);

  // แถบสีของ Timer/Stopwatch เป็นคนละ layer กับ now-indicator และ Activity:
  // countdown แสดงช่วงเริ่มจนถึงเวลาสิ้นสุด, stopwatch แสดงช่วงเริ่มจนถึง
  // เวลาปัจจุบันเท่านั้น จึงไม่ไปเปลี่ยนความหมายของเส้น now-indicator เลย.
  const runningReminderSpans = useMemo(() => {
    const dayStart = new Date(selectedDateKey + "T00:00:00");
    dayStart.setHours(0, 0, 0, 0);
    const dayStartMs = dayStart.getTime();
    const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;
    const pixelsPerMinute = ROW_HEIGHT_PX / minutesPerRow;

    return reminders.flatMap((reminder) => {
      if (!reminder.enabled || reminder.completedAt ||
          (activeTypeFilter && reminder.type !== activeTypeFilter) ||
          (activeGroupFilter && reminder.groupId !== activeGroupFilter)) return [];

      // Snooze Timer แฝงของ Hybrid (Once-At / Weekly): แสดงแถบนับถอยหลังบน Timeline เหมือน Timer
      const isActiveSnoozeTimer =
        (reminder.type === REMINDER_TYPE.ONCE_AT || reminder.type === REMINDER_TYPE.WEEKLY) &&
        Boolean(reminder.routineId) &&
        reminder.snoozedUntil === reminder.nextDueAt &&
        Number.isFinite(reminder.snoozedUntil) &&
        reminder.snoozedUntil > nowTick;

      if (isActiveSnoozeTimer) {
        const startMs = Math.max(nowTick, dayStartMs);
        const endMs = Math.min(reminder.snoozedUntil, dayEndMs);
        if (endMs <= startMs) return [];
        return [{
          id: `${reminder.id}:snooze`,
          title: `Snooze · ${reminder.title}`,
          type: REMINDER_TYPE.COUNTDOWN,
          top: SPACER_HEIGHT_PX + ((startMs - dayStartMs) / 60000) * pixelsPerMinute,
          height: Math.max(4, ((endMs - startMs) / 60000) * pixelsPerMinute),
          color: reminder.type === REMINDER_TYPE.WEEKLY ? "#257de0" : "#a855f7"
        }];
      }

      if (!reminder.startedAt) return [];
      const isCountdown = reminder.type === REMINDER_TYPE.COUNTDOWN;
      const isStopwatch = reminder.type === REMINDER_TYPE.STOPWATCH;
      if (!isCountdown && !isStopwatch) return [];

      const actualEndMs = isCountdown
        ? reminder.startedAt + (reminder.durationMs || 0)
        : nowTick;
      if (actualEndMs <= reminder.startedAt || actualEndMs <= dayStartMs || reminder.startedAt >= dayEndMs) return [];

      // Timer ต้องหดเข้าหาเวลาจบ: จุดเริ่มของแถบจึงตาม nowTick เสมอ
      // ขณะที่ Stopwatch ยืดจากจุดเริ่มมาหา nowTick.
      const startMs = Math.max(
        isCountdown ? nowTick : reminder.startedAt,
        dayStartMs
      );
      const endMs = Math.min(actualEndMs, dayEndMs);
      if (endMs <= startMs) return [];
      return [{
        id: reminder.id,
        title: reminder.title,
        type: reminder.type,
        top: SPACER_HEIGHT_PX + ((startMs - dayStartMs) / 60000) * pixelsPerMinute,
        height: Math.max(4, ((endMs - startMs) / 60000) * pixelsPerMinute),
        color: reminder.lineColor || DEFAULT_LINE_COLOR
      }];
    });
  }, [reminders, nowTick, minutesPerRow, SPACER_HEIGHT_PX, selectedDateKey, activeTypeFilter, activeGroupFilter]);

  // ข้อความบน now-indicator สงวนไว้ให้สถานะของ Activity เท่านั้น:
  // ถ้ามีกิจกรรมกำลังทำให้ความสำคัญกับเวลาที่เหลือก่อนจบ; ถ้าไม่มีจึงแสดง
  // เวลาที่เหลือก่อนถึงกิจกรรมถัดไป.
  const activityNowStatus = useMemo(() => {
    const active = calendarTimelineBlocks.find((block) => block.isActive);
    if (active) {
      return { title: active.title, text: `จะจบใน ${formatDurationClock(active.remainingSeconds)}`, color: active.color };
    }
    const next = calendarTimelineBlocks
      .filter((block) => block.isUpcoming)
      .sort((a, b) => a.actualStartMs - b.actualStartMs)[0];
    return next
      ? { title: next.title, text: `จะถึงใน ${formatDurationClock(next.countdownSeconds)}`, color: next.color }
      : null;
  }, [calendarTimelineBlocks]);

  // ตำแหน่ง scrollTop ที่ต้องการ ให้เวลาปัจจุบันตรงกับเส้น now-indicator กลาง viewport พอดี
  const calculateTargetScrollTop = () => {
    const container = tapeScrollRef.current;
    if (!container) return 0;
    const now = new Date(Date.now());

    // คำนวณจำนวนนาทีทั้งหมดนับตั้งแต่เที่ยงคืนของวันนี้ (00:00)
    const currentExactMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60 + now.getMilliseconds() / 60000;
    const { dayStartY, dayHeight, indicatorOffsetY, maxScrollTop } = measureTimelineGeometry(
      container,
      SPACER_HEIGHT_PX,
      singleDayHeight
    );
    const currentDayOffset = (currentExactMinutes / 1440) * dayHeight;

    const idealScrollTop = dayStartY + currentDayOffset - indicatorOffsetY;
    return Math.min(Math.max(idealScrollTop, 0), maxScrollTop);
  };

  const applyProgrammaticScrollTop = (container, nextTop) => {
    container.scrollTop = nextTop;
    lastProgrammaticScrollTopRef.current = container.scrollTop;
  };

  // Auto-scroll Engine: คำนวณตำแหน่งเป้าหมายจากเวลาจริง (wall-clock) และพิกัด
  // DOM จริงโดยตรง พร้อม snap ทันทีเมื่อเปิดโหมด/เปลี่ยนสเกล/ตื่นจากสลีปหรือสลับแท็บ
  // และมี backup timer 1 วินาทีควบคู่กับ rAF เพื่อกันเบราว์เซอร์ throttle เฟรม
  useEffect(() => {
    if (!isVisible) {
      if (idleTimeoutRef.current) {
        clearTimeout(idleTimeoutRef.current);
        idleTimeoutRef.current = null;
      }
      isUserInteractingRef.current = false;
      returningFromUserRef.current = false;
      needsImmediateSnapRef.current = true;
      return undefined;
    }

    let rafId;
    let backupIntervalId = null;
    let virtualScrollTop = null;
    needsImmediateSnapRef.current = true;

    const syncNow = () => {
      const container = tapeScrollRef.current;
      if (!container || container.clientHeight <= 0) return;

      const todayKey = localDateKey(new Date(Date.now()));
      if (selectedDateKey !== todayKey || isUserInteractingRef.current) {
        virtualScrollTop = null;
        return;
      }

      const trueTarget = calculateTargetScrollTop();

      if (needsImmediateSnapRef.current) {
        virtualScrollTop = trueTarget;
        applyProgrammaticScrollTop(container, trueTarget);
        needsImmediateSnapRef.current = false;
        returningFromUserRef.current = false;
        return;
      }

      if (returningFromUserRef.current) {
        if (virtualScrollTop === null) virtualScrollTop = container.scrollTop;
        const diff = trueTarget - virtualScrollTop;
        if (Math.abs(diff) <= 1) {
          virtualScrollTop = trueTarget;
          returningFromUserRef.current = false;
        } else {
          virtualScrollTop += diff * 0.18;
        }
        applyProgrammaticScrollTop(container, virtualScrollTop);
        return;
      }

      virtualScrollTop = trueTarget;
      if (Math.abs(trueTarget - container.scrollTop) >= 0.25) {
        applyProgrammaticScrollTop(container, trueTarget);
      }
    };

    const handleWake = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (idleTimeoutRef.current) {
        clearTimeout(idleTimeoutRef.current);
        idleTimeoutRef.current = null;
      }
      isUserInteractingRef.current = false;
      returningFromUserRef.current = false;
      needsImmediateSnapRef.current = true;
      syncNow();
    };

    syncNow();
    const tick = () => {
      syncNow();
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    if (typeof setInterval === "function") {
      backupIntervalId = setInterval(syncNow, 1000);
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleWake);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("focus", handleWake);
      window.addEventListener("pageshow", handleWake);
      window.addEventListener("resize", handleWake);
    }

    return () => {
      cancelAnimationFrame(rafId);
      if (backupIntervalId !== null && typeof clearInterval === "function") {
        clearInterval(backupIntervalId);
      }
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleWake);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("focus", handleWake);
        window.removeEventListener("pageshow", handleWake);
        window.removeEventListener("resize", handleWake);
      }
    };
  }, [isVisible, minutesPerRow, singleDayHeight, SPACER_HEIGHT_PX, selectedDateKey]);

  const handleUserInteraction = () => {
    isUserInteractingRef.current = true;
    returningFromUserRef.current = true;
    needsImmediateSnapRef.current = false;
    lastProgrammaticScrollTopRef.current = null;

    // เคลียร์ Timeout เก่าทิ้งก่อนทุกครั้งที่ขยับจอ
    if (idleTimeoutRef.current) {
      clearTimeout(idleTimeoutRef.current);
    }

    // ตั้งเวลาถอยหลัง (Idle Timeout) ตามค่าที่ตั้งไว้ นับจากขยับครั้งสุดท้าย
    idleTimeoutRef.current = setTimeout(() => {
      isUserInteractingRef.current = false;
    }, resetDelayMsRef.current);
  };

  // แยก scroll event ที่เกิดจากการเขียน scrollTop ของ auto-scroll เอง
  // หรือการ clamp ของเบราว์เซอร์ระหว่างเปลี่ยนสเกล/ขนาดหน้าจอ ออกจากการเลื่อนของผู้ใช้
  const handleTapeScroll = () => {
    const container = tapeScrollRef.current;
    if (!container) return;
    if (isUserInteractingRef.current) {
      handleUserInteraction();
      return;
    }
    if (needsImmediateSnapRef.current) {
      return;
    }
    const lastProgrammatic = lastProgrammaticScrollTopRef.current;
    if (lastProgrammatic !== null && Math.abs(container.scrollTop - lastProgrammatic) <= 2) {
      return;
    }
    handleUserInteraction();
  };

  // พา slot ของ reminder มาทับตำแหน่งกลาง viewport ซึ่งเป็นตำแหน่งเดียวกับ
  // now-indicator. หยุด auto-follow ชั่วคราวผ่าน handleUserInteraction() แล้ว
  // ให้กลับตามเวลาปัจจุบันเองหลังผู้ใช้หยุดโต้ตอบตามค่า reset.
  const focusReminderOnTimeline = (reminder) => {
    const container = tapeScrollRef.current;
    if (!container || !reminder.enabled || reminder.completedAt) return;

    const startOfSelectedDay = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), selectedDate.getDate()).getTime();
    const slots = getReminderTimeSlots(reminder, startOfSelectedDay, reminders, activities);
    if (slots.length === 0) return; // routine/stopwatch ไม่มีเวลาตายตัวบน timeline

    const liveNow = new Date(Date.now());
    const referenceNow = selectedDateKey === localDateKey(liveNow) ? liveNow : selectedDate;
    const currentMinute = referenceNow.getHours() * 60 + referenceNow.getMinutes() + referenceNow.getSeconds() / 60;
    const targetMinute = slots.reduce((nearest, candidate) => (
      Math.abs(candidate - currentMinute) < Math.abs(nearest - currentMinute) ? candidate : nearest
    ));
    const { dayStartY, dayHeight, indicatorOffsetY, maxScrollTop } = measureTimelineGeometry(
      container,
      SPACER_HEIGHT_PX,
      singleDayHeight
    );
    const selectedOffset = (targetMinute / 1440) * dayHeight;
    const targetScrollTop = Math.min(
      Math.max(dayStartY + selectedOffset - indicatorOffsetY, 0),
      maxScrollTop
    );

    handleUserInteraction();
    container.scrollTo({ top: targetScrollTop, behavior: "smooth" });
  };

  const resetInteractionForZoom = () => {
    if (idleTimeoutRef.current) {
      clearTimeout(idleTimeoutRef.current);
      idleTimeoutRef.current = null;
    }
    isUserInteractingRef.current = false;
    returningFromUserRef.current = false;
    needsImmediateSnapRef.current = true;
  };

  const stepZoom = (delta) => {
    const current = zoomIndexRef.current;
    const next = Math.max(0, Math.min(ZOOM_LEVELS_MINUTES.length - 1, current + delta));
    if (next === current) return;
    const container = tapeScrollRef.current;
    const ctx = zoomContextRef.current;
    const todayKey = localDateKey(new Date(Date.now()));
    if (container && ctx && ctx.selectedDateKey !== todayKey) {
      const { dayStartY, dayHeight, indicatorOffsetY } = measureTimelineGeometry(
        container,
        ctx.spacerHeight,
        ctx.singleDayHeight
      );
      if (dayHeight > 0) {
        const centerMinute = ((container.scrollTop + indicatorOffsetY - dayStartY) / dayHeight) * 1440;
        pendingZoomMinuteRef.current = Math.min(1440, Math.max(0, centerMinute));
      }
    } else {
      pendingZoomMinuteRef.current = null;
    }
    resetInteractionForZoom();
    zoomIndexRef.current = next;
    setZoomIndex(next);
  };

  useEffect(() => {
    const targetMinute = pendingZoomMinuteRef.current;
    if (targetMinute == null) return;
    pendingZoomMinuteRef.current = null;
    const container = tapeScrollRef.current;
    if (!container) return;
    const { dayStartY, dayHeight, indicatorOffsetY, maxScrollTop } = measureTimelineGeometry(
      container,
      SPACER_HEIGHT_PX,
      singleDayHeight
    );
    const idealTop = dayStartY + (targetMinute / 1440) * dayHeight - indicatorOffsetY;
    applyProgrammaticScrollTop(container, Math.min(Math.max(idealTop, 0), maxScrollTop));
  }, [minutesPerRow, singleDayHeight, SPACER_HEIGHT_PX]);

  const triggerZoomIndicator = () => {
    setShowZoomIndicator(true);
    if (zoomToastTimerRef.current) clearTimeout(zoomToastTimerRef.current);
    zoomToastTimerRef.current = setTimeout(() => {
      setShowZoomIndicator(false);
      zoomToastTimerRef.current = null;
    }, 1400);
  };

  useEffect(() => {
    const target = timelineViewportRef.current || tapeScrollRef.current?.parentElement || tapeScrollRef.current;
    if (!target || typeof target.addEventListener !== "function") return undefined;
    const onNativeWheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.deltaY !== 0) {
        stepZoom(event.deltaY < 0 ? 1 : -1);
      }
      triggerZoomIndicator();
    };
    target.addEventListener("wheel", onNativeWheel, { passive: false });
    return () => {
      target.removeEventListener("wheel", onNativeWheel);
      if (zoomToastTimerRef.current) {
        clearTimeout(zoomToastTimerRef.current);
        zoomToastTimerRef.current = null;
      }
    };
  }, [isVisible]);

  useEffect(() => () => {
    clearTimeout(idleTimeoutRef.current);
    if (zoomToastTimerRef.current) {
      clearTimeout(zoomToastTimerRef.current);
      zoomToastTimerRef.current = null;
    }
  }, []);
  const zoomOut = () => stepZoom(-1);
  const zoomIn = () => stepZoom(1);
  return {
    zoomIndex, zoomIn, zoomOut, minutesPerRow, zoomMultiplier, showZoomIndicator,
    tapeRows, timelineViewportRef, tapeScrollRef,
    timelineTrackMinWidth, calendarTimelineBlocks, runningReminderSpans,
    activityNowStatus, handleUserInteraction, handleTapeScroll, focusReminderOnTimeline,
    SPACER_HEIGHT_PX
  };
}
