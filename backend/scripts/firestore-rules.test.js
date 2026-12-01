/**
 * Firestore Security Rules test suite (Phase 1 — Strict Server-Only Default Deny).
 *
 * All legitimate Firestore access in T.i.M.E.S. happens server-side via the
 * Firebase Admin SDK (Express backend + Cloud Functions v2). Direct Client SDK
 * reads, writes, updates, and deletes must be unconditionally denied for both
 * unauthenticated and authenticated callers — even when accessing paths under
 * their own UID.
 *
 * Run against the local Firestore emulator (from repository root):
 *   npm install --save-dev @firebase/rules-unit-testing mocha
 *   firebase emulators:exec --only firestore "npx mocha backend/scripts/firestore-rules.test.js"
 */
const {
  initializeTestEnvironment,
  assertFails
} = require("@firebase/rules-unit-testing");
const fs = require("fs");
const path = require("path");

const PROJECT_ID = "times-the-calendar-rules-test";
const USER_A = "user-a-uid";
const USER_B = "user-b-uid";

const PROTECTED_DOCS = [
  {
    label: "users/{uid}/private/telegramAuth",
    path: `users/${USER_A}/private/telegramAuth`,
    seed: { chatId: "12345", linkedAt: "2026-12-01T00:00:00.000Z" }
  },
  {
    label: "users/{uid}/private/calendarAuth",
    path: `users/${USER_A}/private/calendarAuth`,
    seed: { encryptedRefreshToken: "enc-token", scope: "calendar" }
  },
  {
    label: "users/{uid}/private/telegramAuth/gemini-usage-days/2026-12-01",
    path: `users/${USER_A}/private/telegramAuth/gemini-usage-days/2026-12-01`,
    seed: { count: 10 }
  },
  {
    label: "users/{uid}/private/telegramAuth/notification-limits/2026-12-01",
    path: `users/${USER_A}/private/telegramAuth/notification-limits/2026-12-01`,
    seed: { sent: 5 }
  },
  {
    label: "users/{uid}/modes/activity-mode/activityCategories/act-1",
    path: `users/${USER_A}/modes/activity-mode/activityCategories/act-1`,
    seed: { categoryId: "work" }
  },
  {
    label: "users/{uid}/modes/activity-mode/lockedActivities/act-1",
    path: `users/${USER_A}/modes/activity-mode/lockedActivities/act-1`,
    seed: { locked: true }
  },
  {
    label: "users/{uid}/modes/reminder-mode/reminders/rem-1",
    path: `users/${USER_A}/modes/reminder-mode/reminders/rem-1`,
    seed: { title: "Check calendar", day: "2026-12-01" }
  },
  {
    label: "users/{uid}/modes/reminder-mode/fcmTokens/tok-1",
    path: `users/${USER_A}/modes/reminder-mode/fcmTokens/tok-1`,
    seed: { token: "tok-1", userAgent: "rules-test" }
  },
  {
    label: "telegram-chat-owners/12345",
    path: "telegram-chat-owners/12345",
    seed: { userId: USER_A }
  },
  {
    label: "app-config/announcement",
    path: "app-config/announcement",
    seed: { message: "Maintenance notice", active: true }
  },
  {
    label: "app-usage/gemini-chat-2026-12-01",
    path: "app-usage/gemini-chat-2026-12-01",
    seed: { count: 42 }
  }
];

let testEnv;

before(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: fs.readFileSync(
        path.join(__dirname, "..", "..", "firestore.rules"),
        "utf8"
      )
    }
  });
});

after(async () => {
  await testEnv.cleanup();
});

afterEach(async () => {
  await testEnv.clearFirestore();
});

function asAnonymous() {
  return testEnv.unauthenticatedContext().firestore();
}

function asUser(uid, tokenOptions) {
  return testEnv.authenticatedContext(uid, tokenOptions).firestore();
}

async function seedDoc(docPath, data) {
  await testEnv.withSecurityRulesDisabled(async (adminCtx) => {
    await adminCtx.firestore().doc(docPath).set(data);
  });
}

function parentCollectionPath(docPath) {
  const segments = docPath.split("/");
  return segments.slice(0, -1).join("/");
}

async function assertDocFullyDenied(db, docPath, seed) {
  // 1. Create on non-existent document must fail
  await assertFails(db.doc(docPath).set(seed));

  // Seed existing document via Admin context (bypasses rules)
  await seedDoc(docPath, seed);

  // 2. Get existing document must fail
  await assertFails(db.doc(docPath).get());

  // 3. List parent collection must fail
  await assertFails(db.collection(parentCollectionPath(docPath)).get());

  // 4. Overwrite (set) existing document must fail
  await assertFails(db.doc(docPath).set({ ...seed, tampered: true }));

  // 5. Partial update on existing document must fail
  await assertFails(db.doc(docPath).update({ tampered: true }));

  // 6. Delete existing document must fail
  await assertFails(db.doc(docPath).delete());
}

describe("Firestore Security Rules — T.i.M.E.S. (Strict Server-Only Default Deny)", () => {
  describe("Unauthenticated clients are denied read/write/delete on all paths", () => {
    for (const entry of PROTECTED_DOCS) {
      it(`denies unauthenticated access to ${entry.label}`, async () => {
        await assertDocFullyDenied(asAnonymous(), entry.path, entry.seed);
      });
    }
  });

  describe("Authenticated owner (same UID) is denied read/write/delete on all paths", () => {
    for (const entry of PROTECTED_DOCS) {
      it(`denies owner (${USER_A}) access to ${entry.label}`, async () => {
        await assertDocFullyDenied(asUser(USER_A), entry.path, entry.seed);
      });
    }
  });

  describe("Authenticated other user is denied read/write/delete on all paths", () => {
    for (const entry of PROTECTED_DOCS) {
      it(`denies other user (${USER_B}) access to ${entry.label}`, async () => {
        await assertDocFullyDenied(asUser(USER_B), entry.path, entry.seed);
      });
    }
  });

  describe("Authenticated user with custom admin claim is still denied direct client access", () => {
    it("denies custom-claim admin client on private auth and global config paths", async () => {
      const adminClient = asUser(USER_A, { admin: true, role: "admin" });
      await assertDocFullyDenied(
        adminClient,
        `users/${USER_A}/private/telegramAuth`,
        { chatId: "12345" }
      );
      await assertDocFullyDenied(
        adminClient,
        "app-config/announcement",
        { message: "Notice", active: true }
      );
    });
  });
});
