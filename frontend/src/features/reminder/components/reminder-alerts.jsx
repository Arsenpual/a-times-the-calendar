import { SNOOZE_OPTIONS_MINUTES } from "../lib/reminder-config.js";
import { formatReminderNotificationText } from "../lib/reminder-notification-format.js";
import { PopupLayerItem } from "../../../shared/ui/popup-layer.jsx";

export default function ReminderAlerts({
  t,
  groups = [],
  cardMenu,
  snoozeMenuForId,
  closeAllMenus,
  dueReminders = [],
  intervalNotifications = [],
  onDismissIntervalNotification,
  toggleSnoozeMenu,
  scheduleNext,
  closeSnoozeMenu,
  markCompleted
}) {
  return (<>
      {(cardMenu || snoozeMenuForId) && (
        <div className="dropdown-backdrop" onClick={closeAllMenus} />
      )}

      {/* Alert Banner (actionable due reminders) */}
      {dueReminders.length > 0 && (
        <PopupLayerItem id="due-reminders" region="top-left" priority={85} className="reminder-popup-surface"><div className="due-alert-banner" role="alert">
          <span className="due-alert-standard-text">🔔 {dueReminders.map((r) => formatReminderNotificationText(r, groups)).join(", ")}</span>
          <div className="due-alert-actions">
            {dueReminders.map((r) => (
              <span key={r.id} className="due-alert-item-actions">
                <div className="snooze-dropdown-wrap">
                  <button
                    type="button"
                    className="btn-snooze"
                    onClick={() => toggleSnoozeMenu(r.id)}
                    aria-haspopup="true"
                    aria-expanded={snoozeMenuForId === r.id}
                  >
                    {t("reminder.snooze", { title: r.title })}
                  </button>
                  {snoozeMenuForId === r.id && (
                    <div className="snooze-menu" role="menu">
                      <button type="button" role="menuitem" onClick={() => { scheduleNext(r.id); closeSnoozeMenu(); }}>
                        {t("reminder.normalSchedule")}
                      </button>
                      {SNOOZE_OPTIONS_MINUTES.map((m) => (
                        <button key={m} type="button" role="menuitem" onClick={() => { scheduleNext(r.id, m); closeSnoozeMenu(); }}>
                          {t("reminder.snoozeMinutes", { minutes: m })}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {/* migration plan v2 เฟส 4 — ผูก markCompleted() จริงแล้ว
                    (เดิมเป็น placeholder disabled รอ field completedAt) */}
                <button type="button" className="btn-mark-done" onClick={() => markCompleted(r.id)}>
                  ✓ {t("reminder.complete")}
                </button>
              </span>
            ))}
          </div>
        </div></PopupLayerItem>
      )}

      {/* Standard interval reminder notifications (consistent across AI Studio, localhost, and public app) */}
      {intervalNotifications.map((notification) => (
        <PopupLayerItem
          key={notification.id}
          id={notification.id}
          region="top-left"
          priority={84}
          className="reminder-popup-surface"
        >
          <div className="due-alert-banner due-alert-banner--standard" role="alert">
            <span className="due-alert-standard-text">🔔 {notification.text}</span>
            {onDismissIntervalNotification && (
              <div className="due-alert-actions">
                <button
                  type="button"
                  className="btn-snooze"
                  onClick={() => onDismissIntervalNotification(notification.id)}
                >
                  รับทราบ
                </button>
              </div>
            )}
          </div>
        </PopupLayerItem>
      ))}
  </>);
}
