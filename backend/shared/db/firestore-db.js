const fs = require("fs");
const { initializeApp, getApps, applicationDefault, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getAuth } = require("firebase-admin/auth");

function isPlaceholderSecretValue(value) {
  const trimmed = String(value || "").trim();
  if (!trimmed) return true;
  if (/^(your[-_]|replace[-_]|example|<.+>|\{\s*\.\.\.\s*\})$/i.test(trimmed)) return true;
  if (/^\{\s*"\.\.\."\s*\}$/.test(trimmed)) return true;
  return false;
}

function parseServiceAccountCredentials(rawValue) {
  if (!rawValue || typeof rawValue !== "string") return { credentials: null, error: null };
  let trimmed = rawValue.trim();
  if (!trimmed || isPlaceholderSecretValue(trimmed)) return { credentials: null, error: null };

  if (
    (trimmed.startsWith("'") && trimmed.endsWith("'")) ||
    (trimmed.startsWith('"') && trimmed.endsWith('"'))
  ) {
    trimmed = trimmed.slice(1, -1).trim();
  }

  const tryParseJson = (text) => {
    const parsed = JSON.parse(text);
    if (
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.client_email === "string" &&
      typeof parsed.private_key === "string" &&
      parsed.private_key.includes("PRIVATE KEY")
    ) {
      return {
        ...parsed,
        private_key: parsed.private_key.replace(/\\n/g, "\n")
      };
    }
    return null;
  };

  try {
    const parsed = tryParseJson(trimmed);
    if (parsed) return { credentials: parsed, error: null };
  } catch {
    // Fall through to Base64 decode
  }

  try {
    const decoded = Buffer.from(trimmed, "base64").toString("utf8");
    const parsed = tryParseJson(decoded);
    if (parsed) return { credentials: parsed, error: null };
  } catch {
    // Fall through to hint
  }

  const hint =
    trimmed === "{"
      ? "พบค่าแค่ '{' — มักเกิดจากการวาง JSON แบบหลายบรรทัดในไฟล์ .env (dotenv จะตัดเหลือแค่บรรทัดแรก) กรุณาย่อ JSON เป็นบรรทัดเดียว หรือแปลงเป็น Base64 บรรทัดเดียว"
      : "GOOGLE_APPLICATION_CREDENTIALS_JSON ไม่ใช่ Service Account JSON หรือ Base64 JSON ที่สมบูรณ์ — ตรวจสอบว่าคัดลอกไฟล์ JSON ทั้งก้อนโดยไม่ถูกตัดความยาว";
  return { credentials: null, error: new Error(hint) };
}

function resolveSplitServiceAccount() {
  const clientEmail = (process.env.FIREBASE_CLIENT_EMAIL || "").trim();
  const rawPrivateKey = [
    process.env.FIREBASE_PRIVATE_KEY || "",
    process.env.FIREBASE_PRIVATE_KEY_1 || "",
    process.env.FIREBASE_PRIVATE_KEY_2 || "",
    process.env.FIREBASE_PRIVATE_KEY_3 || ""
  ]
    .filter(Boolean)
    .join("");
  if (!clientEmail || !rawPrivateKey || isPlaceholderSecretValue(clientEmail) || isPlaceholderSecretValue(rawPrivateKey)) {
    return null;
  }
  const normalizedKey = rawPrivateKey.replace(/\\n/g, "\n").trim();
  if (!normalizedKey.includes("PRIVATE KEY")) return null;
  return {
    project_id: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || undefined,
    client_email: clientEmail,
    private_key: normalizedKey
  };
}

const { credentials: parsedJsonServiceAccount, error: serviceAccountJsonError } =
  parseServiceAccountCredentials(process.env.GOOGLE_APPLICATION_CREDENTIALS_JSON);
const splitServiceAccount = parsedJsonServiceAccount ? null : resolveSplitServiceAccount();
const parsedServiceAccount = parsedJsonServiceAccount || splitServiceAccount;

const rawFileCredentialPath = (process.env.GOOGLE_APPLICATION_CREDENTIALS || "").trim();
const hasFileCredentialPath = Boolean(
  rawFileCredentialPath &&
  !isPlaceholderSecretValue(rawFileCredentialPath) &&
  fs.existsSync(rawFileCredentialPath)
);

if (serviceAccountJsonError && !parsedServiceAccount && !hasFileCredentialPath) {
  console.log(`[firestore-db] ข้าม GOOGLE_APPLICATION_CREDENTIALS_JSON ชั่วคราว (${serviceAccountJsonError.message})`);
}

const configuredProjectId = [
  process.env.FIREBASE_PROJECT_ID,
  process.env.VITE_FIREBASE_PROJECT_ID,
  parsedServiceAccount?.project_id
].find((val) => val && !isPlaceholderSecretValue(val)) || "";

const hasCredentialSource = Boolean(parsedServiceAccount) || hasFileCredentialPath;
let hasFirebaseAdminCreds = Boolean(configuredProjectId && hasCredentialSource);

function createInMemoryFirestoreStub() {
  const store = new Map();

  function makeDocRef(docPath) {
    return {
      id: docPath.split("/").pop(),
      path: docPath,
      get firestore() {
        return stubDb;
      },
      collection(subName) {
        return makeColRef(`${docPath}/${subName}`);
      },
      async get() {
        const val = store.get(docPath);
        return {
          id: docPath.split("/").pop(),
          ref: makeDocRef(docPath),
          exists: val !== undefined,
          data: () => (val !== undefined ? structuredClone(val) : undefined)
        };
      },
      async set(data, options = {}) {
        const prev = options?.merge && store.has(docPath) ? store.get(docPath) : {};
        const next = { ...prev };
        for (const [k, v] of Object.entries(data || {})) {
          if (v && typeof v === "object" && v.constructor?.name === "DeleteTransform") {
            delete next[k];
          } else {
            next[k] = v;
          }
        }
        store.set(docPath, next);
      },
      async update(data) {
        const prev = store.get(docPath) || {};
        store.set(docPath, { ...prev, ...(data || {}) });
      },
      async delete() {
        store.delete(docPath);
      }
    };
  }

  function makeColRef(colPath, limitCount = null) {
    return {
      path: colPath,
      doc(docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`) {
        return makeDocRef(`${colPath}/${docId}`);
      },
      where() {
        return this;
      },
      orderBy() {
        return this;
      },
      select() {
        return this;
      },
      startAfter() {
        return this;
      },
      limit(n) {
        return makeColRef(colPath, n);
      },
      async get() {
        const prefix = `${colPath}/`;
        const docs = [];
        for (const [k, v] of store.entries()) {
          if (k.startsWith(prefix)) {
            const rest = k.slice(prefix.length);
            if (!rest.includes("/")) {
              docs.push({
                id: rest,
                ref: makeDocRef(k),
                exists: true,
                data: () => structuredClone(v)
              });
            }
          }
        }
        const sliced = typeof limitCount === "number" ? docs.slice(0, limitCount) : docs;
        return {
          empty: sliced.length === 0,
          size: sliced.length,
          docs: sliced
        };
      }
    };
  }

  const stubDb = {
    isInMemoryFallback: true,
    collection(name) {
      return makeColRef(name);
    },
    async getAll(...refs) {
      return Promise.all(refs.map((r) => r.get()));
    },
    batch() {
      const ops = [];
      return {
        set(ref, data, opts) {
          ops.push(() => ref.set(data, opts));
        },
        update(ref, data) {
          ops.push(() => ref.update(data));
        },
        delete(ref) {
          ops.push(() => ref.delete());
        },
        async commit() {
          for (const op of ops) await op();
        }
      };
    },
    async runTransaction(fn) {
      const tx = {
        get: (refOrQuery) => refOrQuery.get(),
        set: (ref, data, opts) => {
          ref.set(data, opts);
        },
        update: (ref, data) => {
          ref.update(data);
        },
        delete: (ref) => {
          ref.delete();
        }
      };
      return fn(tx);
    }
  };

  return stubDb;
}

function isHostedOrProductionEnv(env = process.env) {
  return (
    String(env?.NODE_ENV || "").trim().toLowerCase() === "production" ||
    Boolean(env?.RENDER || env?.RENDER_SERVICE_ID || env?.K_SERVICE || env?.FIREBASE_CONFIG)
  );
}

function isSandboxFallbackAllowed(env = process.env) {
  return (
    !isHostedOrProductionEnv(env) &&
    String(env?.ALLOW_IN_MEMORY_SANDBOX || "").trim().toLowerCase() === "true"
  );
}

function createFailClosedAuth() {
  return {
    isFailClosed: true,
    async verifyIdToken() {
      throw new Error("Firebase Admin Auth is not configured");
    }
  };
}

function createInMemoryAuthStub() {
  return {
    isInMemoryFallback: true,
    async verifyIdToken(idToken) {
      if (idToken === "sandbox-preview-token") {
        return { uid: "sandbox-preview-user" };
      }
      try {
        const parts = String(idToken || "").split(".");
        if (parts.length === 3) {
          const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
          const uid = payload.user_id || payload.sub || payload.uid;
          if (typeof uid === "string" && uid.trim()) {
            return { uid: uid.trim() };
          }
        }
      } catch {
        // Fall through
      }
      throw new Error("Invalid token in sandbox fallback mode");
    }
  };
}

function resolveFallbackAuth(env = process.env) {
  return isSandboxFallbackAllowed(env) ? createInMemoryAuthStub() : createFailClosedAuth();
}

function assertProductionFirebaseConfigured(env = process.env, configured = isFirebaseAdminConfigured) {
  if (isHostedOrProductionEnv(env) && !configured) {
    throw new Error(
      "[firestore-db] FATAL: Firebase Admin credentials are missing or invalid in a hosted/production environment. Refusing to start in fail-open mode."
    );
  }
}

let app;
if (hasFirebaseAdminCreds) {
  try {
    if (getApps().length === 0) {
      let credential;
      if (parsedServiceAccount) {
        credential = cert(parsedServiceAccount);
      } else if (hasFileCredentialPath) {
        credential = applicationDefault();
      }
      if (!credential) {
        throw new Error("Missing Firebase Admin credential");
      }
      app = initializeApp({
        credential,
        projectId: configuredProjectId
      });
    } else {
      app = getApps()[0];
    }
  } catch (error) {
    console.log(
      `[firestore-db] เริ่มต้น Firebase Admin ไม่สำเร็จ (${error.message}) — สลับไปใช้โหมด In-Memory Sandbox ชั่วคราว`
    );
    hasFirebaseAdminCreds = false;
    app = undefined;
  }
}

if (!hasFirebaseAdminCreds) {
  console.warn(
    isSandboxFallbackAllowed(process.env)
      ? "[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ทำงานในโหมด local sandbox ตาม ALLOW_IN_MEMORY_SANDBOX=true"
      : "[firestore-db] ยังไม่ได้ตั้งค่า Firebase Admin credentials — ระบบยืนยันตัวตนทำงานแบบ fail-closed (ปฏิเสธทุก token)"
  );
}

const isFirebaseAdminConfigured = Boolean(hasFirebaseAdminCreds && app);
const db = isFirebaseAdminConfigured ? getFirestore(app) : createInMemoryFirestoreStub();
const auth = isFirebaseAdminConfigured ? getAuth(app) : resolveFallbackAuth(process.env);

// ---- Collection references (Phase 2: per-user, nested under users/{userId}) ----
// เดิม (Phase 0-1) เป็น collection กลางระดับ root: categories/{categoryId},
// activityCategories/{activityId}, lockedActivities/{activityId} — ทุกคนที่
// เรียก backend เห็นข้อมูลชุดเดียวกันหมด (ใช้ได้แค่ single-user)
//
// Phase 2 (Firebase Auth) ย้ายมาเป็น subcollection ใต้ users/{userId} แทน —
// เลือก nested path นี้แทนการเก็บ userId เป็น field ในเอกสารเดิม เพราะ:
//   1. Security Rules (ระยะ 3 ในแผน) เขียนกฎเดียวครอบคลุมทั้ง subtree ได้
//      (match /users/{userId}/{document=**}) แทนที่จะต้องเช็ค field ใน
//      ทุก collection แยกกัน — ปลอดภัยกว่าและพลาดยากกว่า
//   2. ไม่มีทางลืม filter query แล้วข้อมูล user อื่นรั่ว เพราะ path เองก็
//      บังคับ scope อยู่แล้ว ไม่ต้องพึ่ง .where("userId", "==", uid) ทุกจุด
//
// ทุกฟังก์ชันด้านล่างรับ userId แล้ว return collection ref ใต้ user นั้น —
// เรียกใหม่ทุกครั้งที่ต้องใช้ (ไม่ cache เป็น const เหมือนเดิม) เพราะตอนนี้
// ไม่มี "collection เดียว" ให้ผูกไว้ล่วงหน้าอีกต่อไป
function userDoc(userId) {
  return db.collection("users").doc(userId);
}

// Firestore path ต้องสลับ collection/document เสมอ จึงมี `modes` เป็น
// collection ตัวกลาง แล้วใช้ document หลักสองตัว (`reminder-mode` และ
// `activity-mode`) เป็นรากของข้อมูลแต่ละ feature.  ห้ามใช้
// users/{uid}/reminder-mode เป็น document ตรง ๆ เพราะ path นั้นเคยเป็น
// collection ของ reminder แบบเก่าอยู่แล้ว.
function reminderModeDoc(userId) {
  return userDoc(userId).collection("modes").doc("reminder-mode");
}

function activityModeDoc(userId) {
  return userDoc(userId).collection("modes").doc("activity-mode");
}

function cozyDeskModeDoc(userId) {
  return userDoc(userId).collection("modes").doc("cozy-desk-mode");
}

function cozySleepLogsCol(userId) {
  return cozyDeskModeDoc(userId).collection("sleepLogs");
}

function cozyAssistantPrivateNotesCol(userId) {
  return cozyDeskModeDoc(userId).collection("assistantPrivateNotes");
}

// เอกสารสิทธิ์ Google Calendar เป็น private server-only document: เขียน/อ่าน
// ผ่าน Firebase Admin SDK เท่านั้น ไม่เคยถูกส่งกลับ frontend และเก็บ refresh
// token ในรูปเข้ารหัส (ดู calendar-oauth.js).
function calendarAuthDoc(userId) {
  return userDoc(userId).collection("private").doc("calendarAuth");
}

function cozyGoogleAuthDoc(userId) {
  return userDoc(userId).collection("private").doc("cozyGoogleAuth");
}

function calendarOAuthStateDoc(nonce) {
  return db.collection("calendar-oauth-states").doc(String(nonce));
}

function telegramAuthDoc(userId) {
  return userDoc(userId).collection("private").doc("telegramAuth");
}

// Chat history is server-owned: the browser accesses it only through the
// authenticated Telegram routes, never directly through Firestore rules.
function telegramMessagesCol(userId) {
  return telegramAuthDoc(userId).collection("messages");
}

function telegramChatOwnerDoc(chatId) {
  return db.collection("telegram-chat-owners").doc(String(chatId));
}

function telegramLinkDoc(token) {
  return db.collection("telegram-link-tokens").doc(token);
}

// ประกาศกลางของแอปเป็นข้อมูลระดับผลิตภัณฑ์ ไม่ผูกกับผู้ใช้คนใดคนหนึ่ง
// จึงเก็บแยกจาก users/{uid}/... และเปิดให้อ่านผ่าน backend ที่ตรวจ Firebase
// token เท่านั้น ส่วนการเขียนทำได้จาก Telegram command ของแอดมินเท่านั้น.
function announcementDoc() {
  return db.collection("app-config").doc("announcement");
}

function categoriesCol(userId) {
  return activityModeDoc(userId).collection("categories");
}

function activityCategoriesCol(userId) {
  return activityModeDoc(userId).collection("activityCategories");
}

// Tags แบบ free-text ต่อกิจกรรม — เก็บ { tags: string[] } ต่อ document เดียวกับ
// รูปแบบ activityCategoriesCol (key = normalized activity id) แต่ค่าเป็น
// array แทนค่าเดียว เพราะกิจกรรมหนึ่งติดได้หลาย tag พร้อมกัน (many-to-many)
// ต่างจาก category ที่ผูกได้ทีละหมวดหมู่เท่านั้น (one-to-one)
function activityTagsCol(userId) {
  return activityModeDoc(userId).collection("activityTags");
}

function activitySheetsCol(userId) {
  return activityModeDoc(userId).collection("activitySheets");
}

function activityBuffersCol(userId) {
  return activityModeDoc(userId).collection("activityBuffers");
}

function lockedActivitiesCol(userId) {
  return activityModeDoc(userId).collection("lockedActivities");
}

// Reminder mode (Phase: initial Firebase sync — day/time/title fields
// only, see routes/reminders.js's module comment for exactly which fields
// this covers). Collection name is "reminder-mode" per request (not
// "reminders") — still nested under users/{userId}/ like every other
// collection here, NOT a top-level collection, so it stays covered by the
// same users/{userId}/{document=**} Security Rules match and the same
// data-isolation guarantee described in this file's module comment above.
// A genuinely top-level reminder-mode collection would need its own
// separate security rule (matching on a userId field inside each
// document instead of the path itself), which reopens exactly the
// "easy to forget a .where(userId==) filter" risk this file's nested
// structure was chosen specifically to avoid.
//
// Document id = the reminder's own client-generated id (same pattern as
// activityCategoriesCol/lockedActivitiesCol using the activity's own id
// as the doc key — no separate id generation needed on the backend).
function remindersCol(userId) {
  return reminderModeDoc(userId).collection("reminders");
}

// Groups/Projects สำหรับ reminder mode (migration plan v2 เฟส 3) — โครง
// เดียวกับ categoriesCol เป๊ะๆ ({ name, color } ต่อ document, id = random
// UUID จาก POST) เพราะความสัมพันธ์เป็น one-to-one แบบเดียวกับ category↔
// activity (reminder หนึ่งอันผูกได้ทีละกลุ่มเดียว ผ่าน groupId field บน
// ตัว reminder เอง ไม่ใช่ mapping แยกแบบ activityCategoriesCol — เพราะ
// reminder document อยู่ใน remindersCol อยู่แล้ว เก็บ groupId เป็นอีก
// schedule field หนึ่งตรงๆ ก็พอ ไม่ต้องมี join collection แยกเหมือนฝั่ง
// calendar ที่ activity มาจาก Google Calendar ไม่ใช่ document ของเราเอง)
function reminderGroupsCol(userId) {
  return reminderModeDoc(userId).collection("groups");
}

// FCM device tokens (migration plan v2 เฟส 5) — หนึ่ง user มีได้หลาย token
// พร้อมกัน (คนละอุปกรณ์/เบราว์เซอร์) จึงเป็น collection ไม่ใช่ field เดียว
// บน user document เก็บ { token, createdAt, userAgent } ต่อ document, id
// ของ document คือตัว FCM token เอง (ใช้ token เป็น doc id ตรงๆ ผ่าน
// encodeURIComponent เพราะ Firestore ไม่อนุญาต "/" ใน doc id ซึ่ง FCM
// token อาจมีได้) — ใช้ token เป็น id ทำให้ "ลงทะเบียนซ้ำ token เดิม" เป็น
// upsert อัตโนมัติแทนที่จะสร้างซ้ำเรื่อยๆ ทุกครั้งที่ผู้ใช้เปิดแอปในเครื่อง
// เดิม (FCM token ของเบราว์เซอร์หนึ่งๆ มักไม่เปลี่ยนบ่อย)
function fcmTokensCol(userId) {
  return reminderModeDoc(userId).collection("fcmTokens");
}

// Archive is deliberately separate from Google Calendar activities. An
// archived item stays private to this app until the user explicitly restores
// it, so it belongs in its own scalable per-user Firestore subcollection.
function activityArchiveCol(userId) {
  return activityModeDoc(userId).collection("activityArchive");
}

function activityLinkVaultCol(userId) {
  return activityModeDoc(userId).collection("linkVault");
}

// Mirror ขนาดเล็กของกิจกรรมที่ผู้ใช้สร้าง/แก้ผ่านแอป เก็บเฉพาะข้อมูลที่
// Cloud Run ต้องใช้ส่งแจ้งเตือนตอนเริ่มกิจกรรม ไม่ใช่สำเนา Google Calendar.
function activityNotificationsCol(userId) {
  return activityModeDoc(userId).collection("activity-notifications");
}

function activitySharesCol(userId) {
  return activityModeDoc(userId).collection("activityShares");
}

function sharedActivitiesCol() {
  return db.collection("shared-activities");
}

// ---------------------------------------------------------------------------
// Feature-storage migration
// ---------------------------------------------------------------------------
// ก่อนปรับโครงสร้าง ข้อมูลถูกเก็บเป็น collection ตรงใต้ users/{uid} เช่น
// users/{uid}/categories และ users/{uid}/reminder-mode/{reminderId}.  ย้าย
// แบบ copy-once ไปยัง modes/{modeId}/... เพื่อให้ผู้ใช้เดิมไม่สูญข้อมูล
// และยังเก็บ path เก่าไว้เป็น backup ชั่วคราว (ไม่ลบทิ้งอัตโนมัติ).
const FEATURE_STORAGE_SCHEMA_VERSION = 1;
const migratedUserIds = new Set();
const migrationPromises = new Map();
const repairedActivityCategoryUsers = new Set();
const activityCategoryRepairPromises = new Map();

function legacyFeatureCollections(userId) {
  const root = userDoc(userId);
  return [
    [root.collection("reminder-mode"), remindersCol(userId)],
    [root.collection("reminderGroups"), reminderGroupsCol(userId)],
    [root.collection("fcmTokens"), fcmTokensCol(userId)],
    [root.collection("categories"), categoriesCol(userId)],
    [root.collection("activityCategories"), activityCategoriesCol(userId)],
    [root.collection("activityTags"), activityTagsCol(userId)],
    [root.collection("lockedActivities"), lockedActivitiesCol(userId)],
    [root.collection("activityArchive"), activityArchiveCol(userId)],
    [root.collection("activity-notifications"), activityNotificationsCol(userId)]
  ];
}

async function migrateUserFeatureStorage(userId) {
  if (migratedUserIds.has(userId)) return;
  if (migrationPromises.has(userId)) return migrationPromises.get(userId);

  const migration = (async () => {
    const userRef = userDoc(userId);
    const userSnap = await userRef.get();
    if (userSnap.data()?.featureStorageSchemaVersion >= FEATURE_STORAGE_SCHEMA_VERSION) {
      migratedUserIds.add(userId);
      return;
    }

    const pairs = legacyFeatureCollections(userId);
    const snapshots = await Promise.all(pairs.map(([legacyCol]) => legacyCol.get()));
    const writes = [
      [reminderModeDoc(userId), { schemaVersion: FEATURE_STORAGE_SCHEMA_VERSION, migratedAt: new Date().toISOString() }],
      [activityModeDoc(userId), { schemaVersion: FEATURE_STORAGE_SCHEMA_VERSION, migratedAt: new Date().toISOString() }]
    ];

    snapshots.forEach((snapshot, index) => {
      const [, destination] = pairs[index];
      snapshot.docs.forEach((legacyDoc) => {
        writes.push([destination.doc(legacyDoc.id), legacyDoc.data()]);
      });
    });

    // จำกัด batch ละ 450 operations เผื่อเหลือ margin จากเพดาน Firestore
    // 500 operations/batch เมื่อผู้ใช้มี archive หรือ reminder จำนวนมาก.
    for (let start = 0; start < writes.length; start += 450) {
      const batch = db.batch();
      writes.slice(start, start + 450).forEach(([ref, data]) => batch.set(ref, data, { merge: true }));
      await batch.commit();
    }

    await userRef.set({ featureStorageSchemaVersion: FEATURE_STORAGE_SCHEMA_VERSION }, { merge: true });
    migratedUserIds.add(userId);
    console.log(`[firestore-db] user ${userId}: ย้ายข้อมูลเข้าโครงสร้าง mode storage แล้ว`);
  })();

  migrationPromises.set(userId, migration);
  try {
    await migration;
  } finally {
    migrationPromises.delete(userId);
  }
}

// Some accounts received the feature-storage schema marker before every
// legacy activity-category mapping had been copied. This repair only fills
// missing destination documents; current category choices are never replaced.
async function repairLegacyActivityCategoryMappings(userId) {
  if (repairedActivityCategoryUsers.has(userId)) return;
  if (activityCategoryRepairPromises.has(userId)) return activityCategoryRepairPromises.get(userId);

  const repair = (async () => {
    const marker = userDoc(userId);
    if ((await marker.get()).data()?.activityCategoryRepairVersion >= 1) {
      repairedActivityCategoryUsers.add(userId);
      return;
    }
    const legacy = userDoc(userId).collection("activityCategories");
    const destination = activityCategoriesCol(userId);
    const [legacySnapshot, destinationSnapshot] = await Promise.all([legacy.get(), destination.get()]);
    const existingIds = new Set(destinationSnapshot.docs.map((doc) => doc.id));
    const missing = legacySnapshot.docs.filter((doc) => !existingIds.has(doc.id) && typeof doc.data().categoryId === "string" && doc.data().categoryId);

    for (let start = 0; start < missing.length; start += 450) {
      const batch = db.batch();
      missing.slice(start, start + 450).forEach((legacyDoc) => {
        batch.set(destination.doc(legacyDoc.id), { categoryId: legacyDoc.data().categoryId });
      });
      await batch.commit();
    }

    // Persist only after every batch succeeds so a restart can resume a
    // partial repair, but never needs to scan completed accounts again.
    await marker.set({ activityCategoryRepairVersion: 1 }, { merge: true });
    repairedActivityCategoryUsers.add(userId);
    if (missing.length > 0) console.log(`[firestore-db] user ${userId}: กู้ ${missing.length} mapping หมวดหมู่ของกิจกรรมเก่า`);
  })();

  activityCategoryRepairPromises.set(userId, repair);
  try {
    await repair;
  } finally {
    activityCategoryRepairPromises.delete(userId);
  }
}

// 4 หมวดเริ่มต้น — เหมือนเดิมทุกประการจาก Phase 0-1 (DEFAULT_DATA เดิมใน
// db.js) แค่ตอนนี้ seed ให้ "ต่อ user" แทนที่จะ seed ครั้งเดียวตอน server
// start (ดู ensureDefaultCategoriesForUser ด้านล่าง)
const DEFAULT_CATEGORIES = [
  { id: "work", name: "งาน", color: "#1557B0" },
  { id: "personal", name: "ส่วนตัว", color: "#B71C1C" },
  { id: "health", name: "สุขภาพ", color: "#F29900" },
  { id: "family", name: "ครอบครัว", color: "#0B6B33" }
];

/**
 * เรียกแบบ lazy จาก GET /api/categories เมื่อผู้ใช้ต้องใช้หมวดหมู่จริง
 * (เช็คว่า categories subcollection ของ user นั้นว่างเปล่าหรือไม่) — ถ้าว่าง แปลว่าเป็น user
 * ใหม่ที่เพิ่ง login ครั้งแรก ใส่ 4 หมวดเริ่มต้นให้อัตโนมัติ เหมือน
 * พฤติกรรมเดิมของ ensureDefaultCategories() ใน Phase 0-1 (ตอนนั้น seed
 * ระดับ collection กลางครั้งเดียวตอน server start) แต่ตอนนี้ต้อง seed
 * "ต่อ user" แทน เพราะแต่ละ user มี categories subcollection เป็นของตัวเอง
 *
 * ไม่ทำอะไรถ้า user นั้นมีข้อมูลอยู่แล้ว (ไม่ทับของเดิม) — ปลอดภัยเรียกซ้ำได้
 * ทุก request โดยไม่มีผลข้างเคียงถ้า user เคยถูก seed ไปแล้ว
 *
 * *** แก้ไข (race condition) ***
 * เดิมใช้ check-then-write ธรรมดา (query .limit(1).get() แล้วค่อยเขียนถ้า
 * ว่าง) — ไม่ atomic เพราะ requireAuth เรียกฟังก์ชันนี้จากทุก request แบบ
 * ขนานกัน (frontend ยิงหลาย request พร้อมกันตอน mount แรกเสมอ เช่น
 * fetchCategories/fetchActivityCategoryMap/fetchLockedActivities/
 * fetchActivityTagMap ใน api.js) ผู้ใช้ใหม่คนเดียวจึงมักโดนหลาย request
 * เข้ามาพร้อมกันตั้งแต่ครั้งแรกที่ login เสมอ ไม่ใช่กรณีขอบ — ทุก request
 * เห็น snapshot ว่างเหมือนกันหมดก่อนตัวไหนจะเขียนเสร็จ ทำให้เขียนซ้ำหลายรอบ
 * (ปลอดภัยจากข้อมูลซ้ำเพราะใช้ id คงที่ + .set() แต่ยังเสีย write quota
 * โดยไม่จำเป็นทุกครั้งที่ user ใหม่ล็อกอิน)
 *
 * ใช้ Firestore transaction คร่อม "marker document" เดี่ยว (users/{userId},
 * field defaultCategoriesSeeded) แทนการเช็คทั้ง subcollection — transaction
 * รับประกันว่าถ้าหลาย request แข่งกันเข้ามา จะมีแค่ตัวเดียวที่ read เห็น
 * marker เป็น false/ไม่มี แล้วชนะเขียนได้ ตัวที่เหลือ Firestore จะ auto-retry
 * ให้เอง ตัว retry จะเห็น marker เป็น true แล้วออกจาก transaction โดยไม่
 * เขียนซ้ำ — marker เป็น field เดี่ยวบน parent doc (ไม่ใช่ query กับทั้ง
 * subcollection แบบเดิม) เพราะ transaction ของ Firestore อ่าน "document" ได้
 * เท่านั้น ไม่รองรับ query ภายใน transaction
 *
 * *** เพิ่มเติม (ลดภาษี read ต่อ request) ***
 * ก่อนหน้านี้ requireAuth เรียกฟังก์ชันนี้ (และรัน transactionข้างต้นเต็มรูปแบบ)
 * ทุกครั้งที่ token ผ่าน ไม่ใช่แค่ตอน user ใหม่ — กลายเป็นภาษี Firestore
 * read ถาวรที่ขยายตาม traffic ทั้งที่ marker เป็น true มานานแล้วก็ตาม ตอนนี้
 * เพิ่ม in-memory cache ระดับ process (seededUserIds) คร่อมไว้อีกชั้น:
 * userId ที่เคยผ่าน transaction แล้วในอายุของ process นี้จะ short-circuit
 * กลับทันทีโดยไม่แตะ Firestore เลย — cache ไม่ persist ข้าม
 * restart/redeploy แต่นั่นแค่เท่ากับพฤติกรรมเดิมของทุก request (ไม่ได้แย่
 * ลงกว่าเดิม) ในขณะที่ตัด read ที่ไม่จำเป็นออกไปเกือบทั้งหมดในสภาพ
 * การใช้งานจริงที่ process มีอายุยาวกว่าหนึ่ง request
 */
/**
 * In-memory cache (per Node process) ของ userId ที่รู้แล้วว่า seed เสร็จ
 * แล้ว — ก่อนหน้านี้ ensureDefaultCategoriesForUser() รัน Firestore
 * transaction (read+write บน marker document) ทุกครั้งที่ requireAuth
 * เรียก ซึ่งคือ "ทุก request ที่ token ผ่าน" ตลอดไป ไม่ใช่แค่ตอน user ใหม่
 * — เป็นภาษี read เปล่าๆ ที่ขยายตามปริมาณ traffic แม้ว่า marker จะ true
 * มาตั้งนานแล้วก็ตาม
 *
 * Set นี้ทำให้ transaction รันแค่ครั้งแรกที่ userId นั้น "ถูกเห็น" ในอายุ
 * ของ process ปัจจุบัน (ไม่ persist ข้าม redeploy/restart — แต่นั่นก็แค่
 * เท่ากับพฤติกรรมเดิมของทุก request ตอนนี้อยู่แล้ว ไม่ได้แย่ลง) ปลอดภัย
 * เพราะกรณีเดียวที่ cache "ผิด" (คิดว่ายังไม่ seed ทั้งที่จริง seed แล้ว
 * จาก process อื่น/ก่อน restart) ก็แค่ไปเรียก transaction ซ้ำ ซึ่ง
 * transaction เองก็ idempotent อยู่แล้ว (เช็ค marker ก่อนเขียนเสมอ) —
 * ไม่มีทาง "ผิด" ในทิศทางตรงข้าม (คิดว่า seed แล้วทั้งที่ยังไม่ได้ seed)
 * เพราะ set เข้าคีย์นี้เฉพาะหลัง transaction สำเร็จเท่านั้น
 */
const seededUserIds = new Set();
const categorySeedPromises = new Map();
const categorySeedFailures = new Map();
const CATEGORY_SEED_RETRY_DELAY_MS = 60_000;

async function ensureDefaultCategoriesForUser(userId) {
  if (seededUserIds.has(userId)) return;
  if (categorySeedPromises.has(userId)) return categorySeedPromises.get(userId);

  const previousFailure = categorySeedFailures.get(userId);
  if (previousFailure && Date.now() - previousFailure.failedAt < CATEGORY_SEED_RETRY_DELAY_MS) {
    throw previousFailure.error;
  }

  const seed = (async () => {
    await migrateUserFeatureStorage(userId);
    await repairLegacyActivityCategoryMappings(userId);

    const userRef = userDoc(userId);
    const col = categoriesCol(userId);

    const seeded = await db.runTransaction(async (tx) => {
      const userSnap = await tx.get(userRef);
      if (userSnap.exists && userSnap.data().defaultCategoriesSeeded) {
        return false;
      }
      tx.set(userRef, { defaultCategoriesSeeded: true }, { merge: true });
      for (const cat of DEFAULT_CATEGORIES) {
        const { id, ...rest } = cat;
        tx.set(col.doc(id), rest);
      }
      return true;
    });

    seededUserIds.add(userId);
    categorySeedFailures.delete(userId);

    if (seeded) {
      console.log(`[firestore-db] user ${userId}: categories ว่างเปล่า — ใส่ 4 หมวดเริ่มต้นให้แล้ว`);
    }
  })();

  categorySeedPromises.set(userId, seed);
  try {
    await seed;
  } catch (error) {
    categorySeedFailures.set(userId, { error, failedAt: Date.now() });
    throw error;
  } finally {
    categorySeedPromises.delete(userId);
  }
}

module.exports = {
  db,
  auth,
  isFirebaseAdminConfigured,
  isHostedOrProductionEnv,
  isSandboxFallbackAllowed,
  createFailClosedAuth,
  resolveFallbackAuth,
  assertProductionFirebaseConfigured,
  reminderModeDoc,
  activityModeDoc,
  cozyDeskModeDoc,
  cozySleepLogsCol,
  cozyAssistantPrivateNotesCol,
  calendarAuthDoc,
  cozyGoogleAuthDoc,
  calendarOAuthStateDoc,
  telegramAuthDoc,
  telegramMessagesCol,
  telegramChatOwnerDoc,
  telegramLinkDoc,
  announcementDoc,
  categoriesCol,
  activityCategoriesCol,
  activityTagsCol,
  activitySheetsCol,
  activityBuffersCol,
  lockedActivitiesCol,
  remindersCol,
  reminderGroupsCol,
  fcmTokensCol,
  activityArchiveCol,
  activityLinkVaultCol,
  activityNotificationsCol,
  activitySharesCol,
  sharedActivitiesCol,
  migrateUserFeatureStorage,
  repairLegacyActivityCategoryMappings,
  ensureDefaultCategoriesForUser
};
