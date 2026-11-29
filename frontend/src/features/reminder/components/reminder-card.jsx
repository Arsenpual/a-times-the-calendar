import { formatDurationClock, describeReminder } from "../lib/reminder-formatters.js";
import { createPortal } from "react-dom";
import { getCozyReminderRoom } from "../lib/reminder-config.js";

const WEEKLY_ACCENT_COLOR = "var(--g-green)";

function priorityFor(reminder, nowTick, t, hasRunningBuffer = false) {
  if (reminder.completedAt) return { label: t("reminder.completed"), tone: "completed" };
  if (!reminder.enabled) return { label: t("reminder.status.paused"), tone: "paused" };
  if (hasRunningBuffer) return { label: t("reminder.status.active"), tone: "active" };
  if (Number.isFinite(reminder.nextDueAt)) {
    const remainingSeconds = Math.ceil((reminder.nextDueAt - nowTick) / 1000);
    if (remainingSeconds <= 0) return { label: t("reminder.status.due"), tone: "due" };
    return { label: t("reminder.status.next", { time: formatDurationClock(remainingSeconds) }), tone: "next" };
  }
  return { label: t("reminder.status.active"), tone: "active" };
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

/** Presentational weekly reminder card; all state mutations remain in ReminderDashboard hooks. */
export default function ReminderCard({
  reminder, nowTick, t, groups, typeOptions, daysOfWeek, cardMenu,
  onFocusTimeline, onStartEdit, onToggleReminder, onToggleMenu,
  onCloseMenu, onDelete
}) {
  const typeLabel = t(typeOptions.find((option) => option.type === reminder.type)?.labelKey || "reminder.type.weekly");
  const group = reminder.groupId ? groups.find((item) => item.id === reminder.groupId) : null;
  const cozyRoom = getCozyReminderRoom(reminder.cozyRoom);
  const weeklyDaysLabel = daysOfWeek
    .filter((day) => reminder.days?.includes(day.value))
    .map((day) => t(day.labelKey))
    .join(" · ");
  const isMenuOpen = cardMenu?.id === reminder.id;
  const isDerivedSession = Boolean(reminder.isEventAnchorDerived);
  const sourceReminder = reminder.sourceReminder || reminder;
  const activeEventAnchorSessions = reminder.activeEventAnchorSessions || [];
  const priority = priorityFor(reminder, nowTick, t, activeEventAnchorSessions.length > 0);
  const activeBufferPhases = new Set(activeEventAnchorSessions.map((session) => session.eventAnchorPhase));
  const hasCountdownBuffer = Number(sourceReminder.eventAnchorCountdownMinutes) > 0;
  const hasStopwatchBuffer = Number(sourceReminder.eventAnchorStopwatchMinutes) > 0;
  const hasEventBuffer = hasCountdownBuffer || hasStopwatchBuffer;
  const countdownBufferDescription = hasCountdownBuffer ? `ก่อน ${formatBufferDuration(Number(sourceReminder.eventAnchorCountdownMinutes))}` : "";
  const stopwatchBufferDescription = hasStopwatchBuffer ? `หลัง ${formatBufferDuration(Number(sourceReminder.eventAnchorStopwatchMinutes))}` : "";
  const activeBufferDescription = [countdownBufferDescription, stopwatchBufferDescription].filter(Boolean).join(" · ");
  const lastPrimaryAt = Number(sourceReminder.eventAnchorStartedAt);
  const isCurrentBufferDay = Number.isFinite(lastPrimaryAt) && isSameLocalDay(lastPrimaryAt, nowTick);
  const countdownCompleted = hasCountdownBuffer && !activeBufferPhases.has("countdown") && isCurrentBufferDay && nowTick >= lastPrimaryAt;
  const stopwatchCompleted = hasStopwatchBuffer && !activeBufferPhases.has("stopwatch") && isCurrentBufferDay && nowTick >= lastPrimaryAt + Number(sourceReminder.eventAnchorStopwatchMinutes) * 60_000;
  const countdownVisualState = activeBufferPhases.has("countdown") ? " is-running" : countdownCompleted ? " is-completed" : "";
  const stopwatchVisualState = activeBufferPhases.has("stopwatch") ? " is-running" : stopwatchCompleted ? " is-completed" : "";

  return <div className={`reminder-card ${reminder.enabled ? "active" : ""}${hasEventBuffer ? " has-event-buffer" : ""}${isMenuOpen ? " menu-open" : ""}`} style={{ borderLeftColor: WEEKLY_ACCENT_COLOR }}>
    <button type="button" className="reminder-type-icon" style={{ backgroundColor: WEEKLY_ACCENT_COLOR, color: "#fff" }} onClick={() => onFocusTimeline(reminder)} title="เลื่อน Timeline มาที่เวลาของ Reminder" aria-label={`เลื่อน Timeline มาที่ ${reminder.title}`}>📅</button>
    <div className="reminder-info" role="button" tabIndex={0} onClick={() => onStartEdit(sourceReminder)} onKeyDown={(event) => {
      if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onStartEdit(sourceReminder); }
    }} title="คลิกเพื่อแก้ไข Reminder">
      <div className="reminder-card-title-row"><p className="title">{reminder.title}</p><span className={`reminder-priority reminder-priority--${priority.tone}`}>{priority.label}</span></div>
      <p className="reminder-schedule-detail">{describeReminder(reminder, nowTick)}</p>
      {weeklyDaysLabel && <p className="reminder-weekly-days-detail"><span>{t("reminder.weeklyDays")}</span>{weeklyDaysLabel}</p>}
      {reminder.completedAt && <span className="reminder-completed-badge">✓ ทำเสร็จแล้ว</span>}
      <div className="reminder-card-metadata"><span className="reminder-type-chip">{typeLabel}</span>{group && <span className="reminder-group-chip"><span className="reminder-group-chip-dot" style={{ background: group.color }} />{group.name}</span>}{cozyRoom && <span className="reminder-group-chip" title={`แจ้งเตือนบนสมุดบันทึกใน${cozyRoom.label}`}><span className="reminder-group-chip-dot" style={{ background: cozyRoom.color }} />📓 {cozyRoom.label}</span>}</div>
    </div>
    {hasEventBuffer && <div className="reminder-active-buffer-status" role="status" aria-label={activeBufferDescription} title={activeBufferDescription}>
      {hasCountdownBuffer && <div className="reminder-active-buffer-slot reminder-active-buffer-slot--countdown">
        <span className={`reminder-active-buffer-icon reminder-active-buffer-icon--countdown${countdownVisualState}`} aria-hidden="true">⏳</span>
        <span className="reminder-active-buffer-description">{countdownBufferDescription}</span>
      </div>}
      {hasStopwatchBuffer && <div className="reminder-active-buffer-slot reminder-active-buffer-slot--stopwatch">
        <span className={`reminder-active-buffer-icon reminder-active-buffer-icon--stopwatch${stopwatchVisualState}`} aria-hidden="true">⏱️</span>
        <span className="reminder-active-buffer-description">{stopwatchBufferDescription}</span>
      </div>}
    </div>}
    {!isDerivedSession && <button type="button" className={`toggle-switch ${reminder.enabled ? "on" : ""}`} onClick={() => onToggleReminder(reminder.id)} aria-label="สวิตช์เปิดปิด" />}
    {!isDerivedSession && <div className={`reminder-card-actions ${isMenuOpen ? "menu-open" : ""}`}><button type="button" className="icon-btn" onClick={(event) => onToggleMenu(event, reminder.id)} title="ตัวเลือกเพิ่มเติม" aria-haspopup="true" aria-expanded={isMenuOpen}>⋮</button>
      {isMenuOpen && createPortal(<div className="card-dropdown-menu" role="menu" onPointerDown={(event) => event.stopPropagation()} style={{ "--card-menu-x": `${cardMenu.position.x}px`, "--card-menu-y": `${cardMenu.position.y}px` }}><button type="button" role="menuitem" onClick={() => { onCloseMenu(); onStartEdit(reminder); }}>✏️ แก้ไข</button><button type="button" role="menuitem" className="is-danger" onClick={() => { onCloseMenu(); onDelete(reminder.id); }}>🗑️ ลบ</button></div>, document.body)}
    </div>}
  </div>;
}
