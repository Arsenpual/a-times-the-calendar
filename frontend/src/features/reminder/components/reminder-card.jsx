import { formatDurationClock, describeReminder } from "../lib/reminder-formatters.js";
import { createPortal } from "react-dom";
import { REMINDER_TYPE, isOneShotType } from "../lib/reminder-due-logic.js";
import { getIntervalWorkSummary } from "../lib/interval-schedule.js";
import { getCozyReminderRoom } from "../lib/reminder-config.js";
import ReminderWeeklyCard from "./reminder-weekly-card.jsx";
import ReminderIntervalCard from "./reminder-interval-card.jsx";
import ReminderRoutineCard from "./reminder-routine-card.jsx";
import ReminderOnceCard from "./reminder-once-card.jsx";
import ReminderCountdownCard from "./reminder-countdown-card.jsx";
import ReminderStopwatchCard from "./reminder-stopwatch-card.jsx";

const TYPE_ACCENT_COLOR = {
  [REMINDER_TYPE.INTERVAL]: "var(--g-blue)",
  [REMINDER_TYPE.WEEKLY]: "var(--g-green)",
  [REMINDER_TYPE.EVENT_ANCHORED]: "var(--g-purple)",
  [REMINDER_TYPE.ROUTINE]: "var(--g-teal)",
  [REMINDER_TYPE.ONCE_AT]: "var(--g-red)",
  [REMINDER_TYPE.COUNTDOWN]: "var(--g-yellow)",
  [REMINDER_TYPE.STOPWATCH]: "var(--g-on-surface-variant)"
};

function priorityFor(reminder, nowTick, t, hasRunningBuffer = false) {
  if (reminder.completedAt) return { label: t("reminder.completed"), tone: "completed" };
  if (!reminder.enabled) return { label: t("reminder.status.paused"), tone: "paused" };
  if (hasRunningBuffer) return { label: t("reminder.status.active"), tone: "active" };
  if (Number.isFinite(reminder.nextDueAt)) {
    const remainingSeconds = Math.ceil((reminder.nextDueAt - nowTick) / 1000);
    if (remainingSeconds <= 0) return { label: t("reminder.status.due"), tone: "due" };
    return { label: t("reminder.status.next", { time: formatDurationClock(remainingSeconds) }), tone: "next" };
  }
  if (reminder.type === REMINDER_TYPE.EVENT_ANCHORED) return { label: t("reminder.status.waiting"), tone: "waiting" };
  return { label: t("reminder.status.active"), tone: "active" };
}

function typeIcon(type) {
  if (type === REMINDER_TYPE.WEEKLY) return "📅";
  if (type === REMINDER_TYPE.EVENT_ANCHORED) return "⚓";
  if (type === REMINDER_TYPE.ROUTINE) return "📋";
  if (type === REMINDER_TYPE.ONCE_AT) return "1x";
  if (type === REMINDER_TYPE.COUNTDOWN) return "⏱";
  if (type === REMINDER_TYPE.STOPWATCH) return "⏱️";
  return "↻";
}

function formatBufferDuration(minutes) {
  if (minutes % 60 === 0) return `${minutes / 60} ชม.`;
  return `${minutes} นาที`;
}

function isSameLocalDay(firstTimestamp, secondTimestamp) {
  const first = new Date(firstTimestamp);
  const second = new Date(secondTimestamp);
  return first.getFullYear() === second.getFullYear() &&
    first.getMonth() === second.getMonth() &&
    first.getDate() === second.getDate();
}

/** Presentational card; all state mutations remain in ReminderDashboard hooks. */
export default function ReminderCard({
  reminder, nowTick, t, groups, typeOptions, daysOfWeek, cardMenu,
  onFocusTimeline, onStartEdit, onTriggerAnchor, onAdvanceRoutine,
  onToggleStopwatch, onResetStopwatch, onToggleReminder, onToggleWeeklyDay,
  onToggleMenu, onCloseMenu, onMarkCompleted, onDelete, onDismissEventAnchorBuffer,
  onRemoveEventAnchorBuffer
}) {
  const typeLabel = t(typeOptions.find((option) => option.type === reminder.type)?.labelKey || "reminder.type.interval");
  if (reminder.type === REMINDER_TYPE.INTERVAL && !reminder.isEventAnchorDerived) {
    return (
      <ReminderIntervalCard
        reminder={reminder}
        nowTick={nowTick}
        groups={groups}
        typeLabel={typeLabel}
        cardMenu={cardMenu}
        onFocusTimeline={onFocusTimeline}
        onStartEdit={onStartEdit}
        onToggleReminder={onToggleReminder}
        onToggleMenu={onToggleMenu}
        onCloseMenu={onCloseMenu}
        onDelete={onDelete}
      />
    );
  }
  if (reminder.type === REMINDER_TYPE.ROUTINE && !reminder.isEventAnchorDerived) {
    return (
      <ReminderRoutineCard
        reminder={reminder}
        groups={groups}
        typeLabel={typeLabel}
        cardMenu={cardMenu}
        onStartEdit={onStartEdit}
        onAdvanceRoutine={onAdvanceRoutine}
        onToggleReminder={onToggleReminder}
        onToggleMenu={onToggleMenu}
        onCloseMenu={onCloseMenu}
        onDelete={onDelete}
      />
    );
  }
  if (reminder.type === REMINDER_TYPE.ONCE_AT && !reminder.isEventAnchorDerived) {
    return (
      <ReminderOnceCard
        reminder={reminder}
        nowTick={nowTick}
        groups={groups}
        typeLabel={typeLabel}
        cardMenu={cardMenu}
        onFocusTimeline={onFocusTimeline}
        onStartEdit={onStartEdit}
        onToggleReminder={onToggleReminder}
        onToggleMenu={onToggleMenu}
        onCloseMenu={onCloseMenu}
        onMarkCompleted={onMarkCompleted}
        onDelete={onDelete}
        onDismissEventAnchorBuffer={onDismissEventAnchorBuffer}
        onRemoveEventAnchorBuffer={onRemoveEventAnchorBuffer}
      />
    );
  }
  if (reminder.type === REMINDER_TYPE.WEEKLY && !reminder.isEventAnchorDerived) {
    return (
      <ReminderWeeklyCard
        reminder={reminder}
        nowTick={nowTick}
        t={t}
        groups={groups}
        typeLabel={typeLabel}
        daysOfWeek={daysOfWeek}
        cardMenu={cardMenu}
        onFocusTimeline={onFocusTimeline}
        onStartEdit={onStartEdit}
        onToggleReminder={onToggleReminder}
        onToggleWeeklyDay={onToggleWeeklyDay}
        onToggleMenu={onToggleMenu}
        onCloseMenu={onCloseMenu}
        onDelete={onDelete}
        onDismissEventAnchorBuffer={onDismissEventAnchorBuffer}
        onRemoveEventAnchorBuffer={onRemoveEventAnchorBuffer}
      />
    );
  }
  if (reminder.type === REMINDER_TYPE.COUNTDOWN && !reminder.isEventAnchorDerived) {
    return (
      <ReminderCountdownCard
        reminder={reminder}
        nowTick={nowTick}
        groups={groups}
        typeLabel={typeLabel}
        cardMenu={cardMenu}
        onStartEdit={onStartEdit}
        onToggleReminder={onToggleReminder}
        onToggleMenu={onToggleMenu}
        onCloseMenu={onCloseMenu}
        onMarkCompleted={onMarkCompleted}
        onDelete={onDelete}
      />
    );
  }
  if (reminder.type === REMINDER_TYPE.STOPWATCH && !reminder.isEventAnchorDerived) {
    return (
      <ReminderStopwatchCard
        reminder={reminder}
        nowTick={nowTick}
        groups={groups}
        typeLabel={typeLabel}
        cardMenu={cardMenu}
        onStartEdit={onStartEdit}
        onToggleStopwatch={onToggleStopwatch}
        onResetStopwatch={onResetStopwatch}
        onToggleMenu={onToggleMenu}
        onCloseMenu={onCloseMenu}
        onDelete={onDelete}
      />
    );
  }
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const cozyRoom = reminder.type === REMINDER_TYPE.WEEKLY ? getCozyReminderRoom(reminder.cozyRoom) : null;
  const weeklyDaysLabel = reminder.type === REMINDER_TYPE.WEEKLY
    ? daysOfWeek.filter((day) => reminder.days?.includes(day.value)).map((day) => t(day.labelKey)).join(" · ")
    : null;
  const intervalWorkSummary = reminder.type === REMINDER_TYPE.INTERVAL ? getIntervalWorkSummary(reminder) : null;
  const intervalHours = intervalWorkSummary && intervalWorkSummary.workMinutes / 60;
  const intervalWorkLabel = intervalHours % 1 === 0 ? `${intervalHours} ชม.` : `${intervalWorkSummary?.workMinutes} นาที`;
  const isMenuOpen = cardMenu?.id === reminder.id;
  const accentColor = TYPE_ACCENT_COLOR[reminder.type] || TYPE_ACCENT_COLOR[REMINDER_TYPE.INTERVAL];
  const isDerivedSession = Boolean(reminder.isEventAnchorDerived);
  const sourceReminder = reminder.sourceReminder || reminder;
  const activeEventAnchorSessions = reminder.activeEventAnchorSessions || [];
  const priority = priorityFor(reminder, nowTick, t, activeEventAnchorSessions.length > 0);
  const activeBufferPhases = new Set(activeEventAnchorSessions.map((session) => session.eventAnchorPhase));
  const hasCountdownBuffer = Number(sourceReminder.eventAnchorCountdownMinutes) > 0;
  const hasStopwatchBuffer = Number(sourceReminder.eventAnchorStopwatchMinutes) > 0;
  const hasEventBuffer = hasCountdownBuffer || hasStopwatchBuffer;
  const countdownBufferTitle = sourceReminder.eventAnchorCountdownTitle?.trim() || "ก่อน";
  const stopwatchBufferTitle = sourceReminder.eventAnchorStopwatchTitle?.trim() || "หลัง";
  const countdownBufferDescription = hasCountdownBuffer ? `${countdownBufferTitle} ${formatBufferDuration(Number(sourceReminder.eventAnchorCountdownMinutes))}` : "";
  const stopwatchBufferDescription = hasStopwatchBuffer ? `${stopwatchBufferTitle} ${formatBufferDuration(Number(sourceReminder.eventAnchorStopwatchMinutes))}` : "";
  const activeBufferDescription = [countdownBufferDescription, stopwatchBufferDescription].filter(Boolean).join(" · ");
  const lastPrimaryAt = Number(sourceReminder.eventAnchorStartedAt);
  const isCurrentBufferDay = Number.isFinite(lastPrimaryAt) && isSameLocalDay(lastPrimaryAt, nowTick);
  const countdownCompleted = hasCountdownBuffer && !activeBufferPhases.has("countdown") && isCurrentBufferDay && nowTick >= lastPrimaryAt;
  const stopwatchCompleted = hasStopwatchBuffer && !activeBufferPhases.has("stopwatch") && isCurrentBufferDay && nowTick >= lastPrimaryAt + Number(sourceReminder.eventAnchorStopwatchMinutes) * 60_000;
  const countdownVisualState = activeBufferPhases.has("countdown") ? " is-running" : countdownCompleted ? " is-completed" : "";
  const stopwatchVisualState = activeBufferPhases.has("stopwatch") ? " is-running" : stopwatchCompleted ? " is-completed" : "";

  return <div className={`reminder-card ${reminder.enabled ? "active" : ""}${hasEventBuffer ? " has-event-buffer" : ""}${isMenuOpen ? " menu-open" : ""}`} style={{ borderLeftColor: accentColor }}>
    <button type="button" className="reminder-type-icon" style={{ backgroundColor: accentColor, color: "#fff" }} onClick={() => onFocusTimeline(reminder)} title="เลื่อน Timeline มาที่เวลาของ Reminder" aria-label={`เลื่อน Timeline มาที่ ${reminder.title}`}>{typeIcon(reminder.type)}</button>
    <div className="reminder-info" role="button" tabIndex={0} onClick={() => onStartEdit(sourceReminder)} onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onStartEdit(sourceReminder); }
    }} title="คลิกเพื่อแก้ไข Reminder">
      <div className="reminder-card-title-row"><p className="title">{reminder.title}</p><span className={`reminder-priority reminder-priority--${priority.tone}`}>{priority.label}</span></div>
      <p className="reminder-schedule-detail">{describeReminder(reminder, nowTick)}</p>
      {weeklyDaysLabel && <p className="reminder-weekly-days-detail"><span>{t("reminder.weeklyDays")}</span>{weeklyDaysLabel}</p>}
      {reminder.completedAt && <span className="reminder-completed-badge">✓ ทำเสร็จแล้ว{reminder.type === REMINDER_TYPE.ROUTINE ? ` · ทำครบ ${reminder.completionCount || 0} ครั้ง` : ""}</span>}
      {intervalWorkSummary && <p className="reminder-interval-summary" title={`ช่วงทำงาน ${intervalWorkSummary.range || "ตลอดวัน"} · แจ้งเตือน ${intervalWorkSummary.notificationCount} ครั้ง`}><span>{intervalWorkLabel}</span><span aria-hidden="true">·</span><strong>{intervalWorkSummary.notificationCount} รอบ</strong></p>}
      <div className="reminder-card-metadata"><span className="reminder-type-chip">{typeLabel}</span>{group && <span className="reminder-group-chip"><span className="reminder-group-chip-dot" style={{ background: group.color }} />{group.name}</span>}{cozyRoom && <span className="reminder-group-chip" title={`แจ้งเตือนบนสมุดบันทึกใน${cozyRoom.label}`}><span className="reminder-group-chip-dot" style={{ background: cozyRoom.color }} />📓 {cozyRoom.label}</span>}</div>
      {reminder.type === REMINDER_TYPE.EVENT_ANCHORED && <button type="button" className="btn-action-small" onClick={(event) => { event.stopPropagation(); onTriggerAnchor(reminder.id); }}>⚡ เริ่มเหตุการณ์ "{reminder.eventName}"</button>}
      {reminder.type === REMINDER_TYPE.ROUTINE && reminder.enabled && <button type="button" className="btn-action-small" onClick={(event) => { event.stopPropagation(); onAdvanceRoutine(reminder.id); }}>✓ ทำเสร็จแล้ว ({reminder.steps[reminder.currentIndex]})</button>}
    </div>
    {hasEventBuffer && <div className="reminder-active-buffer-status" role="status" aria-label={activeBufferDescription} title={activeBufferDescription}>
      {hasCountdownBuffer && <div className="reminder-active-buffer-slot reminder-active-buffer-slot--countdown">
        <span className={`reminder-active-buffer-icon reminder-active-buffer-icon--countdown${countdownVisualState}`} aria-hidden="true">⏳</span>
        <span className="reminder-active-buffer-description" title={countdownBufferDescription}>{countdownBufferDescription}</span>
        <button
          type="button"
          className="reminder-buffer-slot-dismiss"
          onClick={(event) => {
            event.stopPropagation();
            (onRemoveEventAnchorBuffer || onDismissEventAnchorBuffer)?.(sourceReminder.id, "countdown");
          }}
          title={`ลบบัฟเฟอร์ ${countdownBufferTitle}`}
          aria-label={`ลบบัฟเฟอร์ ${countdownBufferTitle} ของ ${sourceReminder.title}`}
        >
          ✕
        </button>
      </div>}
      {hasStopwatchBuffer && <div className="reminder-active-buffer-slot reminder-active-buffer-slot--stopwatch">
        <span className={`reminder-active-buffer-icon reminder-active-buffer-icon--stopwatch${stopwatchVisualState}`} aria-hidden="true">⏱️</span>
        <span className="reminder-active-buffer-description" title={stopwatchBufferDescription}>{stopwatchBufferDescription}</span>
        <button
          type="button"
          className="reminder-buffer-slot-dismiss"
          onClick={(event) => {
            event.stopPropagation();
            (onRemoveEventAnchorBuffer || onDismissEventAnchorBuffer)?.(sourceReminder.id, "stopwatch");
          }}
          title={`ลบบัฟเฟอร์ ${stopwatchBufferTitle}`}
          aria-label={`ลบบัฟเฟอร์ ${stopwatchBufferTitle} ของ ${sourceReminder.title}`}
        >
          ✕
        </button>
      </div>}
    </div>}
    {isDerivedSession && (
      <button
        type="button"
        className="icon-btn reminder-buffer-dismiss-btn"
        onClick={(event) => {
          event.stopPropagation();
          onDismissEventAnchorBuffer?.(sourceReminder.id, reminder.eventAnchorPhase);
        }}
        title="ลบบัฟเฟอร์นี้"
        aria-label={`ลบบัฟเฟอร์ ${reminder.title}`}
      >
        ✕
      </button>
    )}
    {!isDerivedSession && (reminder.type === REMINDER_TYPE.STOPWATCH ? <div className="stopwatch-controls"><button type="button" className={`btn-stopwatch ${reminder.enabled ? "stop" : "start"}`} onClick={() => onToggleStopwatch(reminder.id)}>{reminder.enabled ? "⏸ Stop" : "▶ Start"}</button><button type="button" className="icon-btn" onClick={() => onResetStopwatch(reminder.id)} title="รีเซ็ตเป็น 0">↺</button></div> : <button type="button" className={`toggle-switch ${reminder.enabled ? "on" : ""}`} onClick={() => onToggleReminder(reminder.id)} aria-label="สวิตช์เปิดปิด" />)}
    {!isDerivedSession && <div className={`reminder-card-actions ${isMenuOpen ? "menu-open" : ""}`}><button type="button" className="icon-btn" onClick={(event) => onToggleMenu(event, reminder.id)} title="ตัวเลือกเพิ่มเติม" aria-haspopup="true" aria-expanded={isMenuOpen}>⋮</button>
      {isMenuOpen && createPortal(<div className="card-dropdown-menu" role="menu" onPointerDown={(event) => event.stopPropagation()} style={{ "--card-menu-x": `${cardMenu.position.x}px`, "--card-menu-y": `${cardMenu.position.y}px` }}><button type="button" role="menuitem" onClick={() => { onCloseMenu(); onStartEdit(reminder); }}>✏️ แก้ไข</button>{isOneShotType(reminder.type) && !reminder.completedAt && <button type="button" role="menuitem" onClick={() => { onCloseMenu(); onMarkCompleted(reminder.id); }}>✓ ทำเสร็จแล้ว</button>}<button type="button" role="menuitem" className="is-danger" onClick={() => { onCloseMenu(); onDelete(reminder.id); }}>🗑️ ลบ</button></div>, document.body)}
    </div>}
  </div>;
}
