const { test } = require('node:test');
const assert = require('node:assert/strict');

test('frontend and Functions share the same scheduling implementations', async () => {
  const rules = await import('./domain/reminder-due-logic.js');
  const ui = await import('../frontend/src/features/reminder/lib/reminder-due-logic.js');
  const intervals = await import('./domain/interval-schedule.js');
  const uiIntervals = await import('../frontend/src/features/reminder/lib/interval-schedule.js');
  assert.equal(ui.computeNextDueAt, rules.computeNextDueAt);
  assert.equal(ui.isReminderDue, rules.isReminderDue);
  assert.equal(uiIntervals.intervalScheduleMinutes, intervals.intervalScheduleMinutes);
  assert.deepEqual(intervals.intervalScheduleMinutes({
    amount: 6, unit: 'hours', windowStart: '18:00', windowEnd: '06:00'
  }), [0, 360, 1080]);
  assert.equal(intervals.intervalScheduleMinutes({ amount: 1, unit: 'minutes' }).length, 1440);
  assert.equal(rules.computeNextDueAt({ type: 'countdown', startedAt: 100, durationMs: 200 }, 0), 300);
  const due = { enabled: true, nextDueAt: 1, type: 'once-at' };
  assert.equal(rules.isReminderDue(due, 2), true);
  assert.equal(rules.isReminderDue({ ...due, completedAt: 1 }, 2), false);
  for (const type of ['interval', 'routine', 'stopwatch']) {
    assert.equal(rules.isReminderDue({ ...due, type }, 2), false);
  }
});

test('frontend and Functions share canonical reminder/<type>/... notification formatting', async () => {
  const domainFmt = await import('./domain/reminder-notification-format.js');
  const uiFmt = await import('../frontend/src/features/reminder/lib/reminder-notification-format.js');
  assert.equal(uiFmt.formatReminderNotificationText, domainFmt.formatReminderNotificationText);
  assert.equal(uiFmt.formatReminderNotificationPath, domainFmt.formatReminderNotificationPath);
  assert.equal(uiFmt.normalizeReminderNotificationText, domainFmt.normalizeReminderNotificationText);

  assert.equal(
    uiFmt.formatReminderNotificationText({ type: 'interval', title: 'ทดสอบ' }),
    'reminder/ทำซ้ำเป็นช่วง/ทดสอบ'
  );
  assert.equal(
    uiFmt.formatReminderNotificationText(
      { type: 'weekly', groupId: 'g1', cozyRoom: 'office', title: 'ส่งงาน' },
      [{ id: 'g1', name: 'งานหลัก' }]
    ),
    'reminder/รายสัปดาห์/งานหลัก/ห้องทำงาน/ส่งงาน'
  );
  assert.equal(
    uiFmt.normalizeReminderNotificationText('reminder/ทำซ้ำเป็นช่วง/ทดสอบ'),
    'reminder/ทำซ้ำเป็นช่วง/ทดสอบ'
  );

  const sharedFmt = await import('../frontend/src/domains/reminder-core/reminder-notification-format.js');
  assert.equal(sharedFmt.formatActivityNotificationText, domainFmt.formatActivityNotificationText);
  assert.equal(
    sharedFmt.formatActivityNotificationText({ id: 'a1', summary: 'ทดสอบ' }),
    'activity/ทดสอบ'
  );
  assert.equal(
    sharedFmt.formatActivityNotificationText(
      { id: 'a1', summary: 'ประชุมทีม' },
      { categories: [{ id: 'c1', name: 'งาน' }], activityCategoryMap: { a1: 'c1' }, normalizedId: 'a1' }
    ),
    'activity/งาน/ประชุมทีม'
  );
  assert.equal(
    sharedFmt.normalizeActivityNotificationText('🔔 ถึงเวลาของกิจกรรม: ทดสอบ'),
    'activity/ทดสอบ'
  );
  assert.equal(
    sharedFmt.normalizeActivityNotificationText('activity/งาน/ประชุมทีม'),
    'activity/งาน/ประชุมทีม'
  );
});
