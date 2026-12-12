const { onSchedule } = require("firebase-functions/v2/scheduler");
const { setGlobalOptions } = require("firebase-functions/v2");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");
const { getMessaging } = require("firebase-admin/messaging");
const { randomUUID } = require("node:crypto");


initializeApp();
const db = getFirestore();

// ให้ Function อยู่ภูมิภาคเดียวกับ Firestore default database ของโปรเจกต์
// (`asia-southeast3` / Bangkok) เพื่อลด latency และหลีกเลี่ยงทรัพยากร
// serverless ข้ามภูมิภาคโดยไม่จำเป็น.
setGlobalOptions({ region: "asia-southeast3" });

// ไม่ renotify ซ้ำสำหรับ "รอบเดิม" ของ reminder เดียวกัน — เก็บ lastNotifiedAt
// ไว้เทียบกับ nextDueAt ปัจจุบัน (lastNotifiedAt >= nextDueAt = เคยแจ้งรอบ
// นี้ไปแล้ว ข้าม) เพราะ scheduler รันทุก 1 นาที ถ้าไม่มีเกราะนี้ reminder ที่
// due ค้างอยู่ (ผู้ใช้ยังไม่เปิดแอปมา snooze/complete) จะโดนส่ง push ซ้ำ
// ทุก 1 นาทีไม่จบไม่สิ้น — เป็น "การตัดสินใจเพิ่มเติม" ที่ scaffold นี้ทำ
// เอง เพราะแผนเดิม (migration plan v2 เฟส 5) ไม่ได้ระบุ renotify policy
// ไว้ชัดเจน ควรทบทวนกับทีมอีกครั้งก่อน deploy จริงว่าพฤติกรรมนี้ตรงกับที่
// ต้องการหรือไม่ (ทางเลือกอื่นที่เป็นไปได้: renotify ทุก N นาทีจนกว่าจะ
// ถูก acknowledge, หรือ escalate หลัง renotify ครบ M ครั้ง)
const RENOTIFY_GUARD_FIELD = "lastNotifiedAt";

/**
 * Scheduled function หลัก — รันทุก 1 นาที (ปรับ schedule ได้ที่ onSchedule
 * options ด้านล่าง) เช็ค reminder ทุก user ที่ due แล้วส่ง FCM push
 *
 * Query strategy: ใช้ Firestore Collection Group Query ข้าม user ทุกคน
 * ใช้ collection group "reminders" และ composite index
 * (enabled ASC, nextDueAt ASC) จาก firestore.indexes.json.
 * อ่านเฉพาะ enabled=true และ nextDueAt<=now แล้วตรวจสถานะที่เหลือใน memory.
 * รับเฉพาะ users/{uid}/modes/reminder-mode/reminders/{id} ตาม schema ปัจจุบัน.
 */
exports.checkDueReminders = onSchedule("every 1 minutes", async () => {
  const rules = await import("./domain/reminder-due-logic.js");
  const now = Date.now();

  // ใช้ index collection-group (enabled ASC, nextDueAt ASC) ที่ประกาศใน
  // firestore.indexes.json เพื่ออ่านเฉพาะ reminder ที่ถึงเวลาแล้ว แทนการ
  // โหลด reminder enabled ทั้งระบบมา filter ใน memory.
  const snapshot = await db
    .collectionGroup("reminders")
    .where("enabled", "==", true)
    .where("nextDueAt", "<=", now)
    // Interval/routine/stopwatch are local clocks, not push schedules.
    .where("type", "in", ["weekly", "once-at", "countdown", "event-anchored"])
    .where("nextDueAt", ">", 0)
    .get();

  console.log(`[checkDueReminders] พบ reminder enabled=true ทั้งหมด ${snapshot.size} รายการ ทุก user รวมกัน`);

  const activities = await db.collectionGroup("activity-notifications")
    .where("enabled", "==", true).where("nextDueAt", "<=", now).where("nextDueAt", ">", 0).get();

  const dueDocsGroupedByUser = new Map(); // userId -> [{ ref, data }]

  for (const doc of [...snapshot.docs, ...activities.docs]) {
    const reminder = doc.data();

    // filter เงื่อนไขที่เหลือใน memory (ดูเหตุผลใน docstring ด้านบน)
    if (!rules.isReminderDue(reminder, now)) continue;

    // renotify guard — ข้ามถ้าเคยแจ้งรอบนี้ไปแล้ว (ดูคอมเมนต์ RENOTIFY_GUARD_FIELD ด้านบน)
    const lastNotifiedAt = reminder[RENOTIFY_GUARD_FIELD] || 0;
    if (lastNotifiedAt >= reminder.nextDueAt) continue;

    // Validate the full path: the immediate parent document is a mode, not a user.
    const userId = /^users\/([^/]+)\/modes\/(?:reminder-mode\/reminders|activity-mode\/activity-notifications)\/[^/]+$/.exec(doc.ref.path)?.[1];
    if (!userId) {
      console.warn(`[checkDueReminders] reminder ${doc.id} ไม่มี parent user document ที่คาดไว้ — ข้าม`);
      continue;
    }

    if (!dueDocsGroupedByUser.has(userId)) dueDocsGroupedByUser.set(userId, []);
    dueDocsGroupedByUser.get(userId).push({ ref: doc.ref, data: reminder });
  }

  console.log(`[checkDueReminders] due จริง (ผ่าน filter ครบ) ${[...dueDocsGroupedByUser.values()].flat().length} รายการ จาก ${dueDocsGroupedByUser.size} user`);

  // ประมวลผลทีละ user (ดึง FCM token ของ user นั้นครั้งเดียว ใช้ส่งให้ทุก
  // reminder ที่ due พร้อมกันของ user คนนั้น ประหยัด Firestore read กว่า
  // ดึง token ซ้ำทุก reminder)
  for (const [userId, dueReminders] of dueDocsGroupedByUser) {
    await processUserDueReminders(userId, dueReminders, now, rules);
  }
});

async function processUserDueReminders(userId, dueReminders, now, {
  computeNextDueAt, isOneShotType, formatReminderNotificationText, formatActivityNotificationText
}) {
  const tokensSnapshot = await db.collection("users").doc(userId)
    .collection("modes").doc("reminder-mode").collection("fcmTokens").get();
  const tokens = tokensSnapshot.docs.map((d) => d.data().token).filter(Boolean);

  if (tokens.length === 0) {
    console.log(`[checkDueReminders] user ${userId} ไม่มี FCM token ลงทะเบียนไว้ — ข้ามการส่ง push แต่ยัง update nextDueAt/lastNotifiedAt ตามปกติ`);
  }

  let batch = db.batch();
  let pendingWrites = 0;
  let reminderChanged = false;
  const commit = async () => {
    if (reminderChanged) batch.set(db.collection("users").doc(userId)
      .collection("modes").doc("reminder-mode"), { syncRevision: randomUUID() }, { merge: true });
    await batch.commit();
    batch = db.batch();
    pendingWrites = 0;
    reminderChanged = false;
  };

  for (const { ref, data: reminder } of dueReminders) {
    if (tokens.length > 0) {
      // ส่ง data-only message เพื่อให้ service worker เป็นจุดเดียวที่แสดง
      // notification ใน background; ไม่เกิด native notification ซ้ำใน
      // foreground ที่ React มี due banner ของตัวเองอยู่แล้ว.
      const isActivity = reminder.type === "activity-notification";
      const standardText = isActivity
        ? (typeof formatActivityNotificationText === "function" ? formatActivityNotificationText(reminder) : null)
        : (typeof formatReminderNotificationText === "function" ? formatReminderNotificationText(reminder) : null);
      const message = {
        data: {
          reminderId: ref.id,
          title: standardText || "ถึงเวลาแล้ว",
          body: standardText ? "" : (reminder.title || "(ไม่มีชื่อ)")
        },
        tokens
      };
      try {
        const response = await getMessaging().sendEachForMulticast(message);
        console.log(`[checkDueReminders] ส่ง push reminder ${ref.id} ให้ user ${userId}: สำเร็จ ${response.successCount}/${tokens.length}`);

        // เก็บ token ที่ส่งไม่สำเร็จเพราะไม่ valid แล้ว (unregistered/
        // expired) ไปลบทิ้งจาก fcmTokens — กัน token เก่าค้างอยู่เรื่อยๆ
        // ทำให้ sendEachForMulticast เสียเวลา/error ซ้ำในรอบถัดไปเปล่าๆ
        await Promise.all(response.responses.map(async (r, idx) => {
          if (!r.success && (r.error?.code === "messaging/registration-token-not-registered")) {
            const deadToken = tokens[idx];
            await db.collection("users").doc(userId).collection("modes").doc("reminder-mode")
              .collection("fcmTokens").doc(encodeURIComponent(deadToken)).delete()
              .catch((e) => console.error(`[checkDueReminders] ลบ dead token ไม่สำเร็จ:`, e));
          }
        }));
      } catch (err) {
        console.error(`[checkDueReminders] ส่ง push ให้ user ${userId} ล้มเหลว:`, err);
        // ส่ง push ล้มเหลวไม่ควรบล็อกการ update nextDueAt ด้านล่าง — ผู้ใช้
        // พลาด push รอบนี้ไปก็ยังเห็น due-banner ปกติเมื่อเปิดแอปครั้งถัดไป
      }
    }

    // อัปเดต lastNotifiedAt เสมอ (ส่งสำเร็จหรือไม่ก็ตาม กัน retry storm ถ้า
    // FCM ส่ง error กลับมาซ้ำๆ) + คำนวณ nextDueAt รอบถัดไปให้ type ที่วนซ้ำ
    // (เหมือน markCompleted()/scheduleNext() ฝั่ง client ทำตอนผู้ใช้กด
    // "เตือนอีกครั้ง" — ที่นี่ทำอัตโนมัติแทนเพราะไม่มีใครเปิดแอปอยู่ให้กด)
    const updates = { [RENOTIFY_GUARD_FIELD]: now };
    if (isOneShotType(reminder.type) || reminder.type === "activity-notification") {
      // one-shot ที่ยิงแล้วไม่มีใคร acknowledge — ปิด enabled เฉยๆ (ไม่ตั้ง
      // completedAt เพราะนั่นเป็น "ผู้ใช้กดทำเสร็จแล้ว" ไม่ใช่ระบบยิงเอง
      // ระวัง: completedAt ก็ไม่ sync ขึ้น backend ตาม design เดิมของเฟส 4
      // อยู่แล้ว ต่อให้ set ที่นี่ frontend ก็จะไม่เห็นค่านี้เมื่อ sync กลับไป)
      updates.enabled = false;
    } else if (reminder.type === "interval" || reminder.type === "weekly") {
      updates.nextDueAt = computeNextDueAt(reminder, now);
    } else if (reminder.type === "event-anchored") {
      // Event-anchored ถูก arm ใหม่เมื่อผู้ใช้ trigger เหตุการณ์รอบถัดไป;
      // ห้ามคำนวณจาก lastTriggeredAt เดิมซ้ำ เพราะจะได้ due เวลาเดิมและ
      // scheduler จะเห็นมันค้างอยู่ตลอด.
      updates.nextDueAt = null;
    }
    batch.update(ref, updates);
    if (ref.path.includes("/reminder-mode/reminders/")) reminderChanged = true;
    if (++pendingWrites === 450) {
      await commit();
    }
  }

  if (pendingWrites) await commit();
}
