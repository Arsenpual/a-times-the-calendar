import ReminderComposer from "./reminder-composer.jsx";
import {
  REMINDER_SORT_MODE,
  getNextReminderSortMode,
  normalizeReminderSort
} from "../lib/reminder-upcoming-time.js";

const SORT_BUTTON_META = Object.freeze({
  [REMINDER_SORT_MODE.UPCOMING_BOTTOM]: {
    arrow: "↓",
    labelKey: "reminder.sortModeUpcomingBottom",
    hintKey: "reminder.sortModeUpcomingBottomHint"
  },
  [REMINDER_SORT_MODE.UPCOMING_TOP]: {
    arrow: "↑",
    labelKey: "reminder.sortModeUpcomingTop",
    hintKey: "reminder.sortModeUpcomingTopHint"
  },
  [REMINDER_SORT_MODE.UNSCHEDULED_TOP]: {
    arrow: "⤒",
    labelKey: "reminder.sortModeUnscheduledTop",
    hintKey: "reminder.sortModeUnscheduledTopHint"
  },
  [REMINDER_SORT_MODE.HYBRID_TOP]: {
    arrow: "⇪",
    labelKey: "reminder.sortModeHybridTop",
    hintKey: "reminder.sortModeHybridTopHint"
  }
});

/** Center dashboard presentation: heading, status tabs, composer, and filtered list. */
export default function ReminderListPanel({
  t, reminders, groups, typeOptions, composerTypeOptions = typeOptions, daysOfWeek, lineColorOptions,
  activeTypeFilter, activeGroupFilter, onClearTypeFilter, onClearGroupFilter,
  enabledReminders, pausedReminders, completedReminders,
  visibleEnabledReminders, visiblePausedReminders, visibleCompletedReminders,
  statusTab, statusTabs, onStatusTabChange, isComposerOpen, onToggleComposer, hideAddButton = false,
  reminderTimeSort, onReminderTimeSortChange,
  composerProps, renderReminder, describeActiveFilters, toolbarControls = null
}) {
  const activeSort = normalizeReminderSort(reminderTimeSort);
  const sortMeta = SORT_BUTTON_META[activeSort] || SORT_BUTTON_META[REMINDER_SORT_MODE.UPCOMING_TOP];
  const emptyMessage = (status) => {
    const filters = describeActiveFilters();
    if (status === statusTabs.ENABLED) return filters ? t("reminder.emptyFilteredEnabled", { filters }) : t("reminder.emptyEnabled");
    if (status === statusTabs.PAUSED) return filters ? t("reminder.emptyFilteredPaused", { filters }) : t("reminder.emptyPaused");
    return filters ? t("reminder.emptyFilteredCompleted", { filters }) : t("reminder.emptyCompleted");
  };
  const activeList = statusTab === statusTabs.ENABLED
    ? visibleEnabledReminders
    : statusTab === statusTabs.PAUSED ? visiblePausedReminders : visibleCompletedReminders;
  const tabs = [
    [statusTabs.ENABLED, "enabled", t("reminder.enabled"), visibleEnabledReminders.length],
    [statusTabs.PAUSED, "paused", t("reminder.paused"), visiblePausedReminders.length],
    [statusTabs.COMPLETED, "completed", t("reminder.completed"), visibleCompletedReminders.length]
  ];

  return <section className="main-panel">
    <div className="main-panel-toolbar">
      <div>
        <h2>{t("reminder.allReminders")}
          {activeTypeFilter && <span className="active-filter-chip">{t(typeOptions.find((option) => option.type === activeTypeFilter)?.labelKey)}<button type="button" onClick={onClearTypeFilter} aria-label={t("reminder.clearTypeFilter")}>✕</button></span>}
          {activeGroupFilter && <span className="active-filter-chip">{groups.find((group) => group.id === activeGroupFilter)?.name}<button type="button" onClick={onClearGroupFilter} aria-label={t("reminder.clearGroupFilter")}>✕</button></span>}
        </h2>
        <p className="toolbar-subtitle">{t("reminder.summary", { total: reminders.length, enabled: enabledReminders.length, paused: pausedReminders.length, completed: completedReminders.length })}</p>
      </div>
      <div className="main-panel-toolbar-actions">
        {toolbarControls}
        {!hideAddButton && <button type="button" className={`add-reminder-btn ${isComposerOpen ? "is-open" : ""}`} onClick={onToggleComposer}><span className="add-reminder-btn-icon">+</span> {isComposerOpen ? t("reminder.closeForm") : t("reminder.addReminder")}</button>}
      </div>
    </div>
    <div className="tab-bar" role="tablist">
      {tabs.map(([value, className, label, count]) => <button key={value} type="button" role="tab" aria-selected={statusTab === value} className={`reminder-status-tab reminder-status-tab--${className} ${statusTab === value ? "is-active" : ""}`} onClick={() => onStatusTabChange(value)}>{label} <span className="reminder-status-tab-count">{count}</span></button>)}
      <span className="tab-bar-sort" aria-label={t("reminder.sortByTime")}>
        <button
          type="button"
          className="tab-bar-sort-button is-active"
          onClick={() => onReminderTimeSortChange(getNextReminderSortMode(activeSort))}
          aria-label={`${t("reminder.sortByTime")}: ${t(sortMeta.labelKey)}`}
          title={`${t("reminder.sortByTime")} · ${t(sortMeta.hintKey)}`}
        >
          <span className="tab-bar-sort-arrow" aria-hidden="true">{sortMeta.arrow}</span>
          <span>{t(sortMeta.labelKey)}</span>
        </button>
      </span>
    </div>
    <div className="reminders-scroll-area">
      <ReminderComposer {...composerProps} open={isComposerOpen} groups={groups} typeOptions={composerTypeOptions} daysOfWeek={daysOfWeek} lineColorOptions={lineColorOptions} />
      {reminders.length === 0 && !isComposerOpen ? <p className="empty-state">{t("reminder.empty")}</p> : activeList.length > 0 ? activeList.map(renderReminder) : (!isComposerOpen || statusTab === statusTabs.COMPLETED) && <p className="empty-state">{emptyMessage(statusTab)}</p>}
    </div>
  </section>;
}
