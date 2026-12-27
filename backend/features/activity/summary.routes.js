const express = require("express");
const {
  db: defaultDb,
  categoriesCol: defaultCategoriesCol,
  activityCategoriesCol: defaultActivityCategoriesCol
} = require("../../shared/db/firestore-db.js");
const { isValidFirestoreDocId, normalizeActivityId, isPlainObject } = require("../../shared/security/validation.js");

const UNCATEGORIZED = { id: null, name: "ไม่ระบุหมวดหมู่", color: "#9AA0A6" };
const MAX_ACTIVITIES_PER_REQUEST = 2000;
const MAX_ISO_STRING_LENGTH = 64;

function normalizeId(activityId) {
  return normalizeActivityId(activityId);
}

function validateSummaryActivities(activities) {
  if (!Array.isArray(activities)) {
    return "ต้องส่ง activities เป็น array";
  }
  if (activities.length > MAX_ACTIVITIES_PER_REQUEST) {
    return `activities เกินจำนวนสูงสุดที่รองรับ (${MAX_ACTIVITIES_PER_REQUEST} รายการ)`;
  }
  for (const activity of activities) {
    if (!isPlainObject(activity)) {
      return "รายการกิจกรรมไม่ถูกต้อง";
    }
    const normalizedId = normalizeId(activity.id);
    if (!isValidFirestoreDocId(normalizedId)) {
      return "รายการกิจกรรมมี id ไม่ถูกต้อง";
    }
    if (typeof activity.start !== "string" || !activity.start.trim() || activity.start.length > MAX_ISO_STRING_LENGTH) {
      return "รายการกิจกรรมมีเวลาเริ่มต้น (start) ไม่ถูกต้อง";
    }
    if (activity.end !== undefined && activity.end !== null && (typeof activity.end !== "string" || activity.end.length > MAX_ISO_STRING_LENGTH)) {
      return "รายการกิจกรรมมีเวลาสิ้นสุด (end) ไม่ถูกต้อง";
    }
  }
  return null;
}

const WEEKDAY_TH = ["อา", "จ", "อ", "พ", "พฤ", "ศ", "ส"];
const WEEKDAY_TH_FULL = {
  "อา": "อาทิตย์", "จ": "จันทร์", "อ": "อังคาร", "พ": "พุธ",
  "พฤ": "พฤหัสบดี", "ศ": "ศุกร์", "ส": "เสาร์"
};

function weekdayFromLocalStartDate(startDate, fallbackStart) {
  if (typeof startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    const [year, month, day] = startDate.split("-").map(Number);
    // UTC noon preserves the intended calendar day in every server timezone.
    return WEEKDAY_TH[new Date(Date.UTC(year, month - 1, day, 12)).getUTCDay()];
  }
  const dayIndex = fallbackStart.getDay();
  return WEEKDAY_TH[Number.isInteger(dayIndex) && dayIndex >= 0 && dayIndex <= 6 ? dayIndex : 0];
}

function buildInsight(byCategory, busiestDay, totalActivities) {
  if (totalActivities === 0) {
    return "สัปดาห์นี้ยังไม่มีกิจกรรม";
  }
  const top = byCategory[0];
  const parts = [];
  if (top && top.percent >= 40) {
    parts.push(`สัปดาห์นี้เวลาส่วนใหญ่ (${top.percent}%) อยู่ที่หมวด "${top.name}"`);
  }
  if (busiestDay) {
    parts.push(`วัน${WEEKDAY_TH_FULL[busiestDay.day]}ยุ่งที่สุด ด้วย ${busiestDay.count} กิจกรรม`);
  }
  return parts.length > 0 ? parts.join(" — ") : `สัปดาห์นี้มี ${totalActivities} กิจกรรม กระจายค่อนข้างสมดุล`;
}

function createSummaryRouter({
  db = defaultDb,
  categoriesCol = defaultCategoriesCol,
  activityCategoriesCol = defaultActivityCategoriesCol
} = {}) {
  const router = express.Router();

  /**
   * POST /api/summary/week
   */
  router.post("/week", async (req, res, next) => {
    try {
      if (!req.userId) {
        return res.status(401).json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" });
      }
      const { activities } = req.body || {};
      const validationError = validateSummaryActivities(activities);
      if (validationError) {
        return res.status(400).json({ error: validationError });
      }

      const categoriesSnapshot = await categoriesCol(req.userId).get();
      const categoryById = {};
      categoriesSnapshot.docs.forEach((doc) => {
        categoryById[doc.id] = { id: doc.id, ...doc.data() };
      });

      const normalizedIds = [...new Set(activities.map((a) => normalizeId(a.id)))];
      const activityCategoryById = {};
      if (normalizedIds.length > 0) {
        const refs = normalizedIds.map((id) => activityCategoriesCol(req.userId).doc(id));
        const docs = await db.getAll(...refs);
        docs.forEach((doc) => {
          if (doc.exists) activityCategoryById[doc.id] = doc.data().categoryId;
        });
      }

      const minutesByCategory = {}; // categoryId -> minutes
      const countByDay = {}; // "อา".."ส" -> count
      let totalMinutes = 0;

      for (const activity of activities) {
        const start = new Date(activity.start);
        const end = new Date(activity.end);
        const durationMin = Math.max(0, (end - start) / 60000) || 30;

        const categoryId = activityCategoryById[normalizeId(activity.id)] || null;
        minutesByCategory[categoryId] = (minutesByCategory[categoryId] || 0) + durationMin;
        totalMinutes += durationMin;

        const dayLabel = weekdayFromLocalStartDate(activity.startDate, start);
        countByDay[dayLabel] = (countByDay[dayLabel] || 0) + 1;
      }

      const byCategory = Object.entries(minutesByCategory)
        .map(([categoryId, minutes]) => {
          const cat = categoryId === "null" || categoryId === null
            ? UNCATEGORIZED
            : categoryById[categoryId] || UNCATEGORIZED;
          return {
            categoryId: cat.id,
            name: cat.name,
            color: cat.color,
            minutes: Math.round(minutes),
            percent: totalMinutes > 0 ? Math.round((minutes / totalMinutes) * 100) : 0
          };
        })
        .sort((a, b) => b.minutes - a.minutes);

      const busiestDayEntry = Object.entries(countByDay).sort((a, b) => b[1] - a[1])[0];
      const busiestDay = busiestDayEntry
        ? { day: busiestDayEntry[0], count: busiestDayEntry[1] }
        : null;

      const insight = buildInsight(byCategory, busiestDay, activities.length);

      res.json({
        totalActivities: activities.length,
        busiestDay,
        byCategory,
        insight
      });
    } catch (err) {
      next(err);
    }
  });

  /**
   * POST /api/summary/day
   */
  router.post("/day", async (req, res, next) => {
    try {
      if (!req.userId) {
        return res.status(401).json({ error: "กรุณาเข้าสู่ระบบก่อนใช้งาน" });
      }
      const { activities, date } = req.body || {};
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date || "")) || !Array.isArray(activities)) {
        return res.status(400).json({ error: "ต้องส่ง date (YYYY-MM-DD) และ activities" });
      }
      const validationError = validateSummaryActivities(activities);
      if (validationError) {
        return res.status(400).json({ error: validationError });
      }

      const categoriesSnapshot = await categoriesCol(req.userId).get();
      const categoryById = Object.fromEntries(categoriesSnapshot.docs.map((doc) => [doc.id, { id: doc.id, ...doc.data() }]));
      const normalizedIds = [...new Set(activities.map((activity) => normalizeId(activity.id)).filter(Boolean))];
      const activityCategoryById = {};
      if (normalizedIds.length) {
        const docs = await db.getAll(...normalizedIds.map((id) => activityCategoriesCol(req.userId).doc(id)));
        docs.forEach((doc) => { if (doc.exists) activityCategoryById[doc.id] = doc.data().categoryId; });
      }

      const byCategoryMinutes = {};
      const normalized = activities.map((activity) => {
        const start = new Date(activity.start);
        const end = new Date(activity.end);
        const minutes = Math.max(0, Math.round((end - start) / 60000)) || (activity.allDay ? 24 * 60 : 30);
        const categoryId = activityCategoryById[normalizeId(activity.id)] || null;
        byCategoryMinutes[categoryId] = (byCategoryMinutes[categoryId] || 0) + minutes;
        return { id: activity.id, title: String(activity.summary || "(ไม่มีชื่อกิจกรรม)"), start: activity.start, end: activity.end, allDay: Boolean(activity.allDay), minutes };
      }).sort((a, b) => a.start.localeCompare(b.start));
      const totalMinutes = normalized.reduce((total, activity) => total + activity.minutes, 0);
      const byCategory = Object.entries(byCategoryMinutes).map(([categoryId, minutes]) => {
        const category = categoryId === "null" ? UNCATEGORIZED : categoryById[categoryId] || UNCATEGORIZED;
        return { categoryId: category.id, name: category.name, color: category.color, minutes, percent: totalMinutes ? Math.round((minutes / totalMinutes) * 100) : 0 };
      }).sort((a, b) => b.minutes - a.minutes);
      const timedActivities = normalized.filter((activity) => !activity.allDay);
      res.json({
        date,
        totalActivities: normalized.length,
        allDayActivities: normalized.filter((activity) => activity.allDay).length,
        totalMinutes,
        byCategory,
        firstActivity: timedActivities[0] || null,
        lastActivity: timedActivities.at(-1) || null,
        activities: normalized
      });
    } catch (error) { next(error); }
  });

  return router;
}

const defaultRouter = createSummaryRouter();
defaultRouter.createSummaryRouter = createSummaryRouter;
module.exports = defaultRouter;
