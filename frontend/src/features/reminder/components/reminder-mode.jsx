import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useReminderMenus } from "../hooks/use-reminder-menus.js";
import { useReminderCalendar } from "../hooks/use-reminder-calendar.js";
import { useDueReminders } from "../hooks/use-due-reminders.js";
import { useReminderComposerState } from "../hooks/use-reminder-composer-state.js";
import { useReminderComposerActions } from "../hooks/use-reminder-composer-actions.js";
import { useReminderActions } from "../hooks/use-reminder-actions.js";
import { useRoutineMergeDrag } from "../hooks/use-routine-merge-drag.js";
import { Calendar, CalendarSync, ClipboardList } from "lucide-react";
import { useReminderComposerPreview } from "../hooks/use-reminder-composer-preview.js";
import { useReminderGroups } from "../hooks/use-reminder-groups.js";
import { useReminderStore } from "../hooks/use-reminder-store.js";
import { useActivityContextMenu } from "../hooks/use-activity-context-menu.js";
import { useReminderFilters } from "../hooks/use-reminder-filters.js";
import ReminderSidebar from "./reminder-sidebar.jsx";
import ReminderCard from "./reminder-card.jsx";
import ReminderListPanel from "./reminder-list-panel.jsx";
import ReminderRoutinePickerModal from "./reminder-routine-picker-modal.jsx";
import { REMINDER_TYPE } from "../lib/reminder-due-logic.js";
import ReminderTimelinePanel, { readInitialTimelineWidth } from "./reminder-timeline-panel.jsx";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import { buildActivityBufferReminders } from "../../../domains/schedule/activity-buffer.js";
import { PopupLayerItem } from "../../../shared/ui/popup-layer.jsx";
import { useLanguage } from "../../../shared/i18n/i18n.jsx";
import { useReminderExport } from "../hooks/use-reminder-export.js";
import { useReminderTimeline } from "../hooks/use-reminder-timeline.js";
import "../styles/reminder-material.css";
import "../styles/reminder-mode.css";
import { STORAGE_KEY, REMINDER_STATUS_TAB, TYPE_FILTER_OPTIONS, REMINDER_DISPLAY_TYPE_OPTIONS, REMINDER_COMPOSER_TYPE_OPTIONS, DAYS_OF_WEEK, LINE_COLOR_OPTIONS, DEFAULT_LINE_COLOR } from "../lib/reminder-config.js";
import { extractScheduleFields } from "../lib/reminder-sync-fields.js";
import { createBlankDraft, DEFAULT_REMINDERS } from "../lib/reminder-defaults.js";
import { describeReminder, formatDurationClock } from "../lib/reminder-formatters.js";
import { reminderSlotsOnDate } from "../lib/reminder-date-view.js";
import { resolveIntervalSlotsOnDate } from "../lib/reminder-time-conflict.js";
import { formatReminderNotificationText } from "../lib/reminder-notification-format.js";
import ReminderTimelineRows from "./reminder-timeline-rows.jsx";
import ReminderTopbar from "./reminder-topbar.jsx";
import ReminderAlerts from "./reminder-alerts.jsx";

export default function ReminderDashboard({
  firebaseUser,
  headerTarget,
  calendarAccessToken,
  onReauthRequired,
  archivedActivityIds,
  isVisible = true,
  activities = [],
  categories = [],
  activityCategoryMap = {},
  activityBufferMap = {},
  lockedActivities = {},
  onEditActivity,
  onToggleActivityLock,
  timelineColors,
  telegramIntegration,
  telegramChat,
  isPushEnabled = false,
  headerCenterTarget = null,
  headerActionTarget = null,
  tagSearchTerms = [],
  tagSearchDraft = "",
  ActivityPopupComponent = null,
  onCozyReminderBridgeChange = null
}) {
  const { t } = useLanguage();
  const TIMELINE_WIDTH_STORAGE_KEY = "times.reminder.timeline.width.v1";
  const [isTimelineOpen, setIsTimelineOpen] = useState(true);
  const [timelineWidth, setTimelineWidth] = useState(() => readInitialTimelineWidth(TIMELINE_WIDTH_STORAGE_KEY));
  const dashboardBodyRef = useRef(null);
  useEffect(() => {
    try {
      window.localStorage.setItem(TIMELINE_WIDTH_STORAGE_KEY, String(timelineWidth));
    } catch {
      // Ignore storage errors.
    }
  }, [timelineWidth]);
  // Runtime reminder state belongs to a person, not to this browser. The
  // previous shared key exposed the prior account's reminders after logout.
  const userStorageKey = `${STORAGE_KEY}:${firebaseUser?.uid || "guest"}`;
  const { reminders, setReminders, updateReminders, getExportReminders, syncError } = useReminderStore({
    firebaseUser,
    storageKey: userStorageKey,
    defaultReminders: DEFAULT_REMINDERS,
    extractScheduleFields
  });
  const { groups, groupsError, addGroup, removeGroup } = useReminderGroups({ firebaseUser });

  const {
    telegramConnection,
    areTelegramAlertsEnabled,
    handleTelegramAlertToggle,
    dismissTelegramStatus,
    sendTelegramReminder,
    areTelegramNotificationsEnabled,
    TelegramConnectionToast
  } = telegramIntegration;
  const { activityContextMenu, openActivityContextMenu, closeActivityContextMenu } = useActivityContextMenu();
  const [dismissedBufferIds, setDismissedBufferIds] = useState({});
  useEffect(() => {
    setDismissedBufferIds({});
  }, [firebaseUser?.uid]);
  const dueSourceBufferReminders = useMemo(
    () => buildActivityBufferReminders(activityBufferMap, { dismissedIds: dismissedBufferIds }),
    [activityBufferMap, dismissedBufferIds]
  );
  const dueSourceReminders = useMemo(
    () => [...reminders, ...dueSourceBufferReminders],
    [reminders, dueSourceBufferReminders]
  );
  const {
    dueReminders,
    dueNotifications,
    clearDueNotifications,
    intervalNotifications,
    dismissIntervalNotification,
    nowTick,
    scheduleNext,
    markCompleted
  } = useDueReminders({
    reminders: dueSourceReminders,
    activities,
    groups,
    setReminders,
    updateReminders,
    firebaseUser,
    sendTelegramReminder,
    areTelegramNotificationsEnabled
  });
  const activityBufferReminders = useMemo(
    () => buildActivityBufferReminders(activityBufferMap, { nowMs: nowTick, dismissedIds: dismissedBufferIds }),
    [activityBufferMap, nowTick, dismissedBufferIds]
  );
  const allReminders = useMemo(
    () => [...reminders, ...activityBufferReminders],
    [reminders, activityBufferReminders]
  );
  const handleMarkCompleted = useCallback((id) => {
    if (typeof id === "string" && id.startsWith("buffer:")) {
      setDismissedBufferIds((prev) => ({ ...prev, [id]: Date.now() }));
      return;
    }
    markCompleted(id);
  }, [markCompleted]);
  const { draft, setDraft, editingId, setEditingId, isComposerOpen, setIsComposerOpen, composerCardRef } = useReminderComposerState(createBlankDraft);


  const composerPreview = useReminderComposerPreview({
    draft, editingId, reminders, activities, t,
    typeOptions: REMINDER_DISPLAY_TYPE_OPTIONS, daysOfWeek: DAYS_OF_WEEK
  });

  // Tab ของรายการ reminder (migration plan v2 เฟส 1.2) — เดิมแสดง
  // active/paused พร้อมกันทั้งคู่คั่นด้วย section header, ตอนนี้เลือกดูได้
  // ทีละ tab แบบ mockup "completed" ยังเป็น placeholder เฉยๆ (รอ field
  // completedAt จริงจากเฟส 4) กด disabled ไว้ก่อน
  // สถานะของรายการที่กำลังแสดง ไม่ใช่ "active" ของ UI ทั่วไป.
  const { reminderDateFilter, setReminderDateFilter, selectedDateKey, selectedDate, selectDate, todayReminderCount, reminderStatusTab, setReminderStatusTab, reminderTimeSort, setReminderTimeSort, activeTypeFilter, setActiveTypeFilter, activeGroupFilter, setActiveGroupFilter, toggleTypeFilter, toggleGroupFilter, enabledReminders, pausedReminders, completedReminders, visibleEnabledReminders, visiblePausedReminders, visibleCompletedReminders } = useReminderFilters(allReminders, { tagSearchTerms, tagSearchDraft, groups, nowTick });

  const reminderCalendar = useReminderCalendar({
    userId: firebaseUser?.uid, calendarAccessToken, selectedDateKey,
    enabled: isVisible, activityRevision: activities, archivedActivityIds, onReauthRequired
  });
  const timelineActivities = reminderCalendar.loaded ? reminderCalendar.activities : activities;

  // ฟอร์มสร้างกลุ่มใหม่แบบ inline ใน nav sidebar — เปิด/ปิดด้วยปุ่ม "+
  // เพิ่มกลุ่มใหม่" เก็บแค่ชื่อ (สีสุ่ม/วนจาก GROUP_COLOR_PALETTE อัตโนมัติ
  // ไม่ให้ผู้ใช้เลือกเอง เพื่อลดขั้นตอนเหลือแค่พิมพ์ชื่อ + Enter)
  /**
   * ลบกลุ่ม — backend เคลียร์ groupId ของ reminder ที่เคยผูกไว้เป็น null
   * ให้แล้ว (ดู routes/reminder-groups.js) แต่ local `reminders` state ที่
   * นี่ยังไม่รู้เรื่อง ต้อง patch เองให้ตรงกัน (useReminderGroups ไม่รู้จัก
   * reminders state จึงทำให้ไม่ได้ — ดู hook's module comment) พร้อมเคลียร์
   * activeGroupFilter ถ้ากำลังกรองด้วยกลุ่มที่เพิ่งถูกลบไปพอดี
   */
  const handleDeleteGroup = async (groupId) => {
    try {
      await removeGroup(groupId);
      setReminders((prev) => prev.map((r) => (r.groupId === groupId ? { ...r, groupId: null } : r)));
      setActiveGroupFilter((prev) => (prev === groupId ? null : prev));
    } catch {
      // groupsError จาก hook แสดงผลอยู่แล้ว
    }
  };

  // เมนู "⋮" บนการ์ด (แทนปุ่ม edit/delete แยก) + เมนู snooze บน due-banner
  // (migration plan v2 เฟส 1.3/1.4) — เก็บเป็น id เดียวต่อเมนู เพราะเปิด
  // ได้ทีละอันในแต่ละกลุ่มเสมออยู่แล้ว ไม่ต้องเป็น Set
  const {
    cardMenu, snoozeMenuForId, toggleCardMenu, toggleSnoozeMenu,
    closeCardMenu, closeSnoozeMenu, closeAllMenus
  } = useReminderMenus();
  const {
    zoomMultiplier, showZoomIndicator, tapeRows, timelineViewportRef, tapeScrollRef,
    timelineTrackMinWidth, calendarTimelineBlocks, runningReminderSpans,
    handleUserInteraction, handleTapeScroll, focusReminderOnTimeline, SPACER_HEIGHT_PX
  } = useReminderTimeline({
    reminders: allReminders, activities: timelineActivities, categories, activityCategoryMap, selectedDate, selectedDateKey,
    activeTypeFilter, activeGroupFilter, nowTick,
    defaultLineColor: DEFAULT_LINE_COLOR, formatDurationClock,
    isVisible: isVisible && isTimelineOpen
  });
  const { isExporting, exportTimelineImage } = useReminderExport({
    getExportReminders, selectedDate, activities: timelineActivities, categories, activityCategoryMap,
    groups, activeTypeFilter, activeGroupFilter
  });

  const {
    triggerAnchorEvent,
    advanceRoutine,
    toggleStopwatch,
    resetStopwatch,
    resetCountdown,
    updateUtilityReminder,
    toggleReminder,
    toggleWeeklyDay,
    attachRoutineToOnce,
    detachRoutineFromOnce,
    startHybridRoutine,
    advanceHybridStep,
    resetHybridRoutine,
    reorderHybridSteps,
    insertHybridStep,
    removeHybridStep,
    toggleTelegramMute,
    snoozeHybridOnce,
    cancelHybridSnooze
  } = useReminderActions({
    updateReminders,
    onWarning: (message) => window.alert(message)
  });

  const [routinePickerTargetId, setRoutinePickerTargetId] = useState(null);
  const { activeMergeDrag, startMergeDrag, consumeJustDragged } = useRoutineMergeDrag({
    onMergeRoutine: attachRoutineToOnce
  });
  const routineReminders = reminders.filter((item) => item.type === REMINDER_TYPE.ROUTINE);
  const mergedRoutineIds = new Set(
    reminders
      .filter((item) => (item.type === REMINDER_TYPE.ONCE_AT || item.type === REMINDER_TYPE.WEEKLY) && Boolean(item.routineId))
      .map((item) => item.routineId)
  );
  const routinePickerTarget = routinePickerTargetId
    ? reminders.find(
      (item) =>
        item.id === routinePickerTargetId &&
        (item.type === REMINDER_TYPE.ONCE_AT || item.type === REMINDER_TYPE.WEEKLY)
    ) || null
    : null;
  const pickerRoutineReminders = routineReminders.filter(
    (item) => !mergedRoutineIds.has(item.id) || item.id === routinePickerTarget?.routineId
  );

  const { toggleDayInDraft, submitReminderForm, deleteReminder, deleteEditingReminder, startEdit, cancelEditing, toggleComposer } = useReminderComposerActions({
    draft, setDraft, editingId, setEditingId, isComposerOpen, setIsComposerOpen,
    reminders, updateReminders, createBlankDraft, defaultLineColor: DEFAULT_LINE_COLOR
  });

  const visibleDueKey = dueReminders
    .map((r) => `${r.id}:${r.nextDueAt ?? ""}:${r.snoozedUntil ?? ""}:${r.cozyRoom ?? ""}:${r.title ?? ""}`)
    .join("|");
  const visibleDueRemindersRef = useRef(dueReminders);
  visibleDueRemindersRef.current = dueReminders;
  const cozyBridgeActionsRef = useRef({
    markCompleted,
    scheduleNext,
    advanceRoutine,
    toggleReminder,
    updateReminders,
    startEdit
  });
  cozyBridgeActionsRef.current = {
    markCompleted,
    scheduleNext,
    advanceRoutine,
    toggleReminder,
    updateReminders,
    startEdit
  };
  const bridgeMarkCompleted = useCallback((reminderId) => {
    cozyBridgeActionsRef.current.markCompleted(reminderId);
  }, []);
  const bridgeScheduleNext = useCallback((reminderId, snoozeMinutes) => {
    cozyBridgeActionsRef.current.scheduleNext(reminderId, snoozeMinutes);
  }, []);
  const bridgeAdvanceRoutine = useCallback((reminderId) => {
    cozyBridgeActionsRef.current.advanceRoutine(reminderId);
  }, []);
  const bridgeToggleReminder = useCallback((reminderId) => {
    cozyBridgeActionsRef.current.toggleReminder(reminderId);
  }, []);
  const bridgeStartEdit = useCallback((reminder) => {
    cozyBridgeActionsRef.current.startEdit?.(reminder);
  }, []);
  const bridgeAssignRoom = useCallback((reminderId, roomId) => {
    const normalizedRoom = roomId || null;
    cozyBridgeActionsRef.current.updateReminders((prev) =>
      prev.map((item) => (item.id === reminderId ? { ...item, cozyRoom: normalizedRoom } : item))
    );
  }, []);

  const bridgeFormatNotificationText = useCallback(
    (reminder) => formatReminderNotificationText(reminder, groups),
    [groups]
  );

  const bridgeGetSlotsOnDate = useCallback(
    (reminder, date) => (
      reminder?.type === REMINDER_TYPE.INTERVAL
        ? resolveIntervalSlotsOnDate(reminder, date, { reminders, activities })
        : reminderSlotsOnDate(reminder, date)
    ),
    [reminders, activities]
  );

  useEffect(() => {
    if (!onCozyReminderBridgeChange) return;
    onCozyReminderBridgeChange({
      reminders,
      dueReminders: visibleDueRemindersRef.current,
      dueNotifications,
      clearDueNotifications,
      markCompleted: bridgeMarkCompleted,
      scheduleNext: bridgeScheduleNext,
      assignRoom: bridgeAssignRoom,
      advanceRoutine: bridgeAdvanceRoutine,
      toggleReminder: bridgeToggleReminder,
      startEdit: bridgeStartEdit,
      getSlotsOnDate: bridgeGetSlotsOnDate,
      describeReminder,
      formatNotificationText: bridgeFormatNotificationText
    });
  }, [
    reminders,
    visibleDueKey,
    dueNotifications,
    clearDueNotifications,
    onCozyReminderBridgeChange,
    bridgeMarkCompleted,
    bridgeScheduleNext,
    bridgeAssignRoom,
    bridgeAdvanceRoutine,
    bridgeToggleReminder,
    bridgeStartEdit,
    bridgeGetSlotsOnDate,
    bridgeFormatNotificationText
  ]);

  // Filter ตามประเภท (เฟส 2) ใช้ร่วมกันทั้ง active/paused — reminders ที่
  // enabled/paused คำนวณจาก reminders เต็มชุดก่อน (ไม่ใช่ผลลัพธ์ที่กรอง
  // แล้ว) เพราะ toolbar-subtitle ด้านบนยังต้องโชว์ยอดรวมทั้งหมดแยกจากที่
  // กำลังกรองอยู่ — ตัวแปรสองชุดนี้แทน "รายการทั้งหมดของ tab นั้น" ส่วน
  // ตัวที่ map ขึ้นจอจริงจะกรองซ้ำอีกชั้นด้วย activeTypeFilter ที่จุด render
  //
  // migration plan v2 เฟส 4 — เพิ่มเงื่อนไข !r.completedAt เข้า
  // enabledReminders/pausedReminders ทั้งคู่ (reminder ที่ทำเสร็จแล้วต้อง
  // ไม่ปรากฏใน tab เดิมอีกต่อไป ย้ายไป completedReminders แทน) และเพิ่ม
  // completedReminders เป็น tab ที่ 3
  /** ข้อความอธิบาย filter ที่กำลังเปิดอยู่ (ทั้งคู่พร้อมกันได้) สำหรับ empty-state — คืน "" ถ้าไม่มี filter ใดเปิดอยู่เลย */
  const describeActiveFilters = () => {
    const parts = [];
    if (activeTypeFilter) {
      const type = TYPE_FILTER_OPTIONS.find((option) => option.type === activeTypeFilter);
      parts.push(t("reminder.filterType", { type: t(type?.labelKey) }));
    }
    if (activeGroupFilter) parts.push(t("reminder.filterGroup", { group: groups.find((group) => group.id === activeGroupFilter)?.name }));
    return parts.join(" ");
  };



  const renderReminder = (reminder) => {
    // ขณะ hover เป้าหมายรวมร่าง ให้นำการ์ดต้นทางออกจาก grid ชั่วคราว (ส่วนการ์ดเป้าหมาย
    // แทนที่ด้วยพรีวิว Hybrid 2 เท่า) เพื่อไม่ให้การ์ดเดิมดันพรีวิวขยับหนี pointer
    if (
      activeMergeDrag?.hoveredTargetId &&
      activeMergeDrag.sourceId === reminder.id
    ) {
      return null;
    }
    return (
      <ReminderCard
        key={reminder.id}
        reminder={reminder}
        nowTick={nowTick}
        t={t}
        groups={groups}
        routineReminders={routineReminders}
        typeOptions={REMINDER_DISPLAY_TYPE_OPTIONS}
        daysOfWeek={DAYS_OF_WEEK}
        cardMenu={cardMenu}
        onFocusTimeline={focusReminderOnTimeline}
        onStartEdit={startEdit}
        onEditActivity={onEditActivity}
        onTriggerAnchor={triggerAnchorEvent}
        onAdvanceRoutine={advanceRoutine}
        onToggleStopwatch={toggleStopwatch}
        onResetStopwatch={resetStopwatch}
        onResetCountdown={resetCountdown}
        onUpdateUtilityReminder={updateUtilityReminder}
        onToggleReminder={toggleReminder}
        onToggleWeeklyDay={toggleWeeklyDay}
        onToggleMenu={toggleCardMenu}
        onCloseMenu={closeCardMenu}
        onMarkCompleted={handleMarkCompleted}
        onDelete={deleteReminder}
        onOpenRoutinePicker={setRoutinePickerTargetId}
        onDetachRoutine={detachRoutineFromOnce}
        onStartHybridRoutine={startHybridRoutine}
        onAdvanceHybridStep={advanceHybridStep}
        onResetHybridRoutine={resetHybridRoutine}
        onReorderHybridSteps={reorderHybridSteps}
        onInsertHybridStep={insertHybridStep}
        onRemoveHybridStep={removeHybridStep}
        onToggleTelegramMute={toggleTelegramMute}
        onSnoozeHybrid={snoozeHybridOnce}
        onCancelHybridSnooze={cancelHybridSnooze}
        activeMergeDrag={activeMergeDrag}
        onStartMergeDrag={startMergeDrag}
        consumeJustDragged={consumeJustDragged}
      />
    );
  };
  const topbarNode = (
    <ReminderTopbar
      headerTarget={headerTarget} inline={headerTarget === undefined} isVisible={isVisible}
      t={t}
      telegramConnection={telegramConnection} areTelegramAlertsEnabled={areTelegramAlertsEnabled}
      handleTelegramAlertToggle={handleTelegramAlertToggle} unreadTelegramMessages={telegramChat.unreadCount}
      openTelegramChat={telegramChat.openChat} isPushEnabled={isPushEnabled}
    />
  );

  return (
    <div
      className={`reminder-app-container${activeMergeDrag ? " is-dragging-routine" : ""}`}
      style={{
        "--timeline-now-color": timelineColors?.nowIndicator || "#ea4335"
      }}
    >

      {headerTarget !== undefined && topbarNode}
      {(headerCenterTarget || headerActionTarget) && isVisible && createPortal(
        <label
          className={`reminder-date-picker${reminderDateFilter === "date" ? " is-active" : ""}`}
          title="เลือกวันที่ / Select date"
        >
          <span>📅 {selectedDateKey}</span>
          <input
            type="date"
            aria-label="เลือกวันที่ / Select date"
            value={selectedDateKey}
            onChange={(event) => selectDate(event.target.value)}
            onClick={(event) => {
              try {
                event.currentTarget.showPicker?.();
              } catch {
                // Cross-origin iframes block programmatic showPicker(); native calendar indicator still opens on click.
              }
            }}
          />
        </label>,
        headerCenterTarget || headerActionTarget
      )}
      {headerActionTarget && isVisible && createPortal(
        <>
          <button
            type="button"
            className={`timeline-toggle-btn${isTimelineOpen ? " is-active" : ""}`}
            aria-expanded={isTimelineOpen}
            aria-controls="reminder-timeline-panel"
            onClick={() => setIsTimelineOpen((open) => !open)}
            title={isTimelineOpen ? "ซ่อน Timeline" : "เปิด Timeline"}
          >
            <span>Timeline</span>
          </button>
          <button
            type="button"
            className={`add-reminder-btn ${isComposerOpen ? "is-open" : ""}`}
            onClick={toggleComposer}
          >
            <span className="add-reminder-btn-icon">+</span> {isComposerOpen ? t("reminder.closeForm") : t("reminder.addReminder")}
          </button>
        </>,
        headerActionTarget
      )}

      {TelegramConnectionToast && <TelegramConnectionToast telegramConnection={telegramConnection} onClose={dismissTelegramStatus} />}

      {/* Backdrop ปิดเมนู "⋮" การ์ด / snooze dropdown เมื่อคลิกนอกเมนู —
          ใช้ตัวเดียวร่วมกันทั้งสองระบบเมนู (migration plan v2 เฟส 1.3/1.4)
          เพราะเปิดได้ทีละเมนูอยู่แล้วในทางปฏิบัติ ไม่ต้อง portal/listener
          แยกต่างหาก */}
      {/* Popup alert banners disabled: due & interval reminders notify directly inside Mina's AI chat */}
      <ReminderAlerts
        t={t}
        groups={groups}
        cardMenu={cardMenu}
        snoozeMenuForId={snoozeMenuForId}
        closeAllMenus={closeAllMenus}
        dueReminders={[]}
        intervalNotifications={[]}
        onDismissIntervalNotification={dismissIntervalNotification}
        toggleSnoozeMenu={toggleSnoozeMenu}
        scheduleNext={scheduleNext}
        closeSnoozeMenu={closeSnoozeMenu}
        markCompleted={handleMarkCompleted}
      />

      {/* Main Body Grid — 3 คอลัมน์: nav ซ้าย / list กลาง / timeline ขวา
          (เดิม 2 คอลัมน์: timeline ซ้าย / list ขวา — ย้าย timeline ไปขวาสุด
          ตาม reminder-dashboard-mockup.jsx, migration plan v2 เฟส 1.1) */}
      {syncError && <PopupLayerItem id="reminder-sync-error" region="top-right" priority={75}><p className="error-banner" role="alert">{syncError}</p></PopupLayerItem>}
      {reminderCalendar.error && <PopupLayerItem id="reminder-calendar-error" region="top-right" priority={74}><p className="error-banner" role="alert">{reminderCalendar.error}</p></PopupLayerItem>}
      {reminderCalendar.loading && (
        <PopupLayerItem id="reminder-calendar-loading" region="bottom-right" priority={15}><div className="reminder-calendar-loading-float" role="status" aria-live="polite">
          <span className="reminder-calendar-loading-spinner" aria-hidden="true" />
          <span>กำลังโหลดกิจกรรมในปฏิทิน…</span>
        </div></PopupLayerItem>
      )}
      <div
        ref={dashboardBodyRef}
        className={`dashboard-body${isTimelineOpen ? "" : " is-timeline-closed"}`}
        style={isTimelineOpen ? { "--reminder-timeline-width": `${timelineWidth}px` } : undefined}
      >
        {/* Left Nav — มุมมองทั้งหมด/วันนี้/วันที่เลือก, ตัวกรองประเภท และ
            กลุ่ม/โปรเจกต์ ใช้ reminderDateFilter ชุดเดียวกับ list/timeline */}
        <ReminderSidebar
          reminderDateFilter={reminderDateFilter}
          setReminderDateFilter={setReminderDateFilter}
          todayReminderCount={todayReminderCount}
          reminders={allReminders}
          groups={groups}
          groupsError={groupsError}
          addGroup={addGroup}
          handleDeleteGroup={handleDeleteGroup}
          activeTypeFilter={activeTypeFilter}
          setActiveTypeFilter={setActiveTypeFilter}
          activeGroupFilter={activeGroupFilter}
          setActiveGroupFilter={setActiveGroupFilter}
          toggleGroupFilter={toggleGroupFilter}
          toggleTypeFilter={toggleTypeFilter}
          typeFilterOptions={TYPE_FILTER_OPTIONS}
        />

        <ReminderListPanel
          t={t}
          reminders={allReminders}
          groups={groups}
          typeOptions={TYPE_FILTER_OPTIONS}
          composerTypeOptions={editingId && ["event-anchored", "countdown", "stopwatch"].includes(draft.type) ? REMINDER_DISPLAY_TYPE_OPTIONS : REMINDER_COMPOSER_TYPE_OPTIONS}
          daysOfWeek={DAYS_OF_WEEK}
          lineColorOptions={LINE_COLOR_OPTIONS}
          activeTypeFilter={activeTypeFilter}
          activeGroupFilter={activeGroupFilter}
          onClearTypeFilter={() => setActiveTypeFilter(null)}
          onClearGroupFilter={() => setActiveGroupFilter(null)}
          enabledReminders={enabledReminders}
          pausedReminders={pausedReminders}
          completedReminders={completedReminders}
          visibleEnabledReminders={visibleEnabledReminders}
          visiblePausedReminders={visiblePausedReminders}
          visibleCompletedReminders={visibleCompletedReminders}
          statusTab={reminderStatusTab}
          statusTabs={REMINDER_STATUS_TAB}
          onStatusTabChange={setReminderStatusTab}
          reminderTimeSort={reminderTimeSort}
          onReminderTimeSortChange={setReminderTimeSort}
          isComposerOpen={isComposerOpen}
          onToggleComposer={toggleComposer}
          hideAddButton={Boolean(headerActionTarget)}
          composerProps={{
            draft, setDraft, editingId, preview: composerPreview, cardRef: composerCardRef,
            onSubmit: submitReminderForm, onCancel: cancelEditing,
            onDelete: deleteEditingReminder, onToggleDay: toggleDayInDraft
          }}
          renderReminder={renderReminder}
          describeActiveFilters={describeActiveFilters}
          toolbarControls={headerTarget === undefined ? topbarNode : null}
        />
        {isTimelineOpen && (
          <ReminderTimelinePanel
            selectedDateKey={selectedDateKey}
            nowTick={nowTick}
            zoomMultiplier={zoomMultiplier}
            showZoomIndicator={showZoomIndicator}
            timelineViewportRef={timelineViewportRef}
            tapeScrollRef={tapeScrollRef}
            onTapeScroll={handleTapeScroll}
            onUserInteraction={handleUserInteraction}
            timelineTrackMinWidth={timelineTrackMinWidth}
            spacerHeight={SPACER_HEIGHT_PX}
            timelineRows={
              <ReminderTimelineRows
                tapeRows={tapeRows}
                nowTick={nowTick}
                onEditReminder={(item) => {
                  if (item?.isActivityBuffer && item.activity) {
                    onEditActivity?.(item.activity);
                    return;
                  }
                  startEdit(item);
                }}
              />
            }
            runningReminderSpans={runningReminderSpans}
            calendarTimelineBlocks={calendarTimelineBlocks}
            onEditActivity={onEditActivity}
            onOpenActivityMenu={openActivityContextMenu}
            timelineWidth={timelineWidth}
            onWidthChange={setTimelineWidth}
            isExporting={isExporting}
            onExport={exportTimelineImage}
            onClose={() => setIsTimelineOpen(false)}
            bodyRef={dashboardBodyRef}
          />
        )}
        {activityContextMenu && ActivityPopupComponent && (
          <ActivityPopupComponent
            activity={activityContextMenu.block.activity}
            start={new Date(activityContextMenu.block.actualStartMs)}
            end={new Date(activityContextMenu.block.actualEndMs)}
            position={activityContextMenu.position}
            locked={Boolean(lockedActivities[normalizeActivityId(activityContextMenu.block.activity.id)])}
            categories={categories}
            categoryId={activityCategoryMap[normalizeActivityId(activityContextMenu.block.activity.id)] || null}
            tags={[]}
            displayColor={activityContextMenu.block.color.border}
            onClose={closeActivityContextMenu}
            onToggleLock={(isLocked) => onToggleActivityLock?.(normalizeActivityId(activityContextMenu.block.activity.id), isLocked)}
            restrictedToLock
          />
        )}
        <ReminderRoutinePickerModal
          open={Boolean(routinePickerTarget)}
          targetReminder={routinePickerTarget}
          routineReminders={pickerRoutineReminders}
          groups={groups}
          onSelectRoutine={(routineId) => {
            if (routinePickerTarget) {
              attachRoutineToOnce(routinePickerTarget.id, routineId);
            }
            setRoutinePickerTargetId(null);
          }}
          onCreateRoutine={() => {
            setEditingId(null);
            setDraft({ ...createBlankDraft(), type: REMINDER_TYPE.ROUTINE });
            setIsComposerOpen(true);
          }}
          onClose={() => setRoutinePickerTargetId(null)}
        />
        {activeMergeDrag && createPortal(
          activeMergeDrag.sourceKind === "routine" ? (
            <div
              className={`routine-merge-drag-ghost${activeMergeDrag.hoveredTargetId ? " is-hidden-in-preview" : ""}`}
              style={{
                left: `${Math.round(activeMergeDrag.clientX - activeMergeDrag.width / 2)}px`,
                top: `${Math.round(activeMergeDrag.clientY - activeMergeDrag.height / 2)}px`,
                width: `${activeMergeDrag.width}px`
              }}
              aria-hidden="true"
            >
              <div className="routine-merge-drag-ghost-head">
                <span className="routine-merge-drag-ghost-icon">
                  <ClipboardList size={12} aria-hidden="true" />
                </span>
                <strong className="routine-merge-drag-ghost-title">
                  {activeMergeDrag.sourceReminder.title}
                </strong>
                <span className="routine-merge-drag-ghost-count">
                  {(activeMergeDrag.sourceReminder.steps || []).length} ขั้น
                </span>
              </div>
              {(activeMergeDrag.sourceReminder.steps || []).length > 0 && (
                <div className="routine-merge-drag-ghost-steps">
                  {activeMergeDrag.sourceReminder.steps.slice(0, 3).map((step, index) => (
                    <span key={`${index}-${step}`} className="routine-merge-drag-ghost-step">
                      {index + 1}. {step}
                    </span>
                  ))}
                </div>
              )}
              <span className="routine-merge-drag-ghost-hint">
                ลากไปวางบนการ์ดครั้งเดียว หรือ รายสัปดาห์ เพื่อรวมร่าง
              </span>
            </div>
          ) : activeMergeDrag.sourceKind === "weekly" ? (
            <div
              className={`weekly-merge-drag-ghost${activeMergeDrag.hoveredTargetId ? " is-hidden-in-preview" : ""}`}
              style={{
                left: `${Math.round(activeMergeDrag.clientX - activeMergeDrag.width / 2)}px`,
                top: `${Math.round(activeMergeDrag.clientY - activeMergeDrag.height / 2)}px`,
                width: `${activeMergeDrag.width}px`
              }}
              aria-hidden="true"
            >
              <div className="weekly-merge-drag-ghost-head">
                <span className="weekly-merge-drag-ghost-icon">
                  <CalendarSync size={12} aria-hidden="true" />
                </span>
                <strong className="weekly-merge-drag-ghost-title">
                  {activeMergeDrag.sourceReminder.title}
                </strong>
              </div>
              <span className="weekly-merge-drag-ghost-hint">
                ลากไปวางบนการ์ด Routine เพื่อรวมร่างเป็นปฏิทิน 2 เท่า
              </span>
            </div>
          ) : (
            <div
              className={`once-merge-drag-ghost${activeMergeDrag.hoveredTargetId ? " is-hidden-in-preview" : ""}`}
              style={{
                left: `${Math.round(activeMergeDrag.clientX - activeMergeDrag.width / 2)}px`,
                top: `${Math.round(activeMergeDrag.clientY - activeMergeDrag.height / 2)}px`,
                width: `${activeMergeDrag.width}px`
              }}
              aria-hidden="true"
            >
              <div className="once-merge-drag-ghost-head">
                <span className="once-merge-drag-ghost-icon">
                  <Calendar size={12} aria-hidden="true" />
                </span>
                <strong className="once-merge-drag-ghost-title">
                  {activeMergeDrag.sourceReminder.title}
                </strong>
              </div>
              <span className="once-merge-drag-ghost-hint">
                ลากไปวางบนการ์ด Routine เพื่อรวมร่างเป็น 2 เท่า
              </span>
            </div>
          ),
          document.body
        )}
      </div>
    </div>
  );
}
