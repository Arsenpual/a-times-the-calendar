const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');

for (const folder of ['functions']) {
  test(`${folder}: current schema routes notifications to the correct user`, async () => {
    const groups = [];
    const reads = [];
    const updates = [];
    const revisions = [];
    const deletes = [];
    let handler;
    const document = (path) => ({
      id: path.split('/').at(-1), ref: { path, id: path.split('/').at(-1) },
      data: () => path.includes('/activity-notifications/')
        ? { title: 'Standup', categoryName: 'งาน', type: 'activity-notification', enabled: true, nextDueAt: 1 }
        : { title: 'Due', type: 'once-at', enabled: true, nextDueAt: 1 }
    });
    const reference = (path) => ({
      path,
      collection: (name) => reference(`${path}/${name}`),
      doc: (id) => reference(`${path}/${id}`),
      get: async () => {
        reads.push(path);
        return { docs: [{ data: () => ({ token: 'device-token' }) }] };
      },
      delete: async () => { deletes.push(path); }
    });
    const db = {
      collection: reference,
      collectionGroup: (name) => {
        const filters = [];
        groups.push({ name, filters });
        const query = {
          where: (...args) => { filters.push(args); return query; },
          get: async () => {
            const paths = name === 'reminders' ? [
              'users/alice/modes/reminder-mode/reminders/r1',
              'users/bob/modes/reminder-mode/reminders/r2',
              'users/alice/reminders/legacy',
              'other/alice/modes/reminder-mode/reminders/unrelated'
            ] : [
              'users/alice/modes/activity-mode/activity-notifications/a1',
              'users/alice/activity-notifications/legacy'
            ];
            return { docs: paths.map(document), size: paths.length };
          }
        };
        return query;
      },
      batch: () => ({
        update: (ref) => updates.push(ref.path),
        set: (ref, data) => revisions.push({ path: ref.path, data }),
        commit: async () => {}
      })
    };
    const sentMessages = [];
    const admin = {
      initializeApp() {}, firestore: () => db,
      messaging: () => ({ sendEachForMulticast: async (message) => {
        sentMessages.push(message);
        return {
          successCount: 0,
          responses: [{ success: false, error: { code: 'messaging/registration-token-not-registered' } }]
        };
      } })
    };
    const context = {
      require: (name) => {
        if (name === 'node:crypto') return require(name);
        if (name === 'firebase-admin') return admin;
        if (name === 'firebase-admin/app') return { initializeApp: admin.initializeApp };
        if (name === 'firebase-admin/firestore') return { getFirestore: admin.firestore };
        if (name === 'firebase-admin/messaging') return { getMessaging: admin.messaging };
        if (name === 'firebase-functions/v2/scheduler') return { onSchedule: (_, fn) => { handler = fn; return fn; } };
        if (name === 'firebase-functions/v2') return { setGlobalOptions() {} };
        return { isOneShotType: () => true, computeNextDueAt: () => null };
      },
      rules: await import('./domain/reminder-due-logic.js'),
      exports: {}, console: { log() {}, warn() {}, error() {} }, process: {}
    };
    let source = readFileSync(join(__dirname, '..', folder, 'index.js'), 'utf8');
    source = source.replace('await import("./domain/reminder-due-logic.js")', 'globalThis.rules');
    vm.runInNewContext(source, context);
    await handler();
    assert.equal(context.process.exitCode, undefined);
    assert.deepEqual(reads, ['alice', 'bob'].map(uid => `users/${uid}/modes/reminder-mode/fcmTokens`));
    assert.ok(sentMessages.some(msg => msg.data?.title === 'reminder/ครั้งเดียว/Due'));
    assert.ok(sentMessages.some(msg => msg.data?.title === 'activity/งาน/Standup'));
    assert.ok(deletes.length >= 2);
    assert.ok(deletes.every(path => /^users\/(alice|bob)\/modes\/reminder-mode\/fcmTokens\/device-token$/.test(path)));
    assert.equal(updates.length, 3);
    assert.equal(revisions.length, 2);
    assert.ok(revisions.every(item => item.path.endsWith('/modes/reminder-mode') && item.data.syncRevision));
    assert.ok(updates.every(path => path.includes('/modes/')));
    const indexes = JSON.parse(readFileSync(join(__dirname, '..', 'firestore.indexes.json'), 'utf8')).indexes;
    for (const { name, filters } of groups) {
      assert.equal(filters[0][0], 'enabled');
      assert.equal(filters[1][0], 'nextDueAt');
      if (name === 'reminders') {
        assert.equal(filters[2][0], 'type');
        assert.ok(!filters[2][2].includes('interval'));
        assert.ok(indexes.some(index => index.collectionGroup === name && index.queryScope === 'COLLECTION_GROUP'
          && index.fields.map(field => field.fieldPath).join(',') === 'enabled,type,nextDueAt'));
      }
      assert.ok(indexes.some(index => index.collectionGroup === name && index.queryScope === 'COLLECTION_GROUP'
        && index.fields[0].fieldPath === 'enabled' && index.fields[1].fieldPath === 'nextDueAt'));
    }
  });
}
