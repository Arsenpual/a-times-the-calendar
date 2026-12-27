const { PRIMARY_MODEL } = require("./cozy-desk-state.js");
const { isValidFirestoreDocId } = require("../../shared/security/validation.js");

function toFiniteNumberOrNull(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string" && val.trim() !== "") {
    const parsed = Number(val.trim());
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function toCleanStringOrNull(val, maxLen = 240) {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

const STANDARD_HUAWEI_FIELDS_TOTAL = 8;

function sanitizeSleepStage(raw) {
  const obj = raw && typeof raw === "object" ? raw : {};
  const rawMinutes = toFiniteNumberOrNull(obj.minutes);
  const minutes = rawMinutes !== null && rawMinutes >= 0 ? Math.round(rawMinutes) : null;
  const hrs = minutes !== null ? Math.floor(minutes / 60) : 0;
  const remMins = minutes !== null ? minutes % 60 : 0;
  const fallbackText =
    minutes !== null && minutes > 0
      ? hrs > 0
        ? `${hrs} ชั่วโมง ${remMins} นาที`
        : `${remMins} นาที`
      : minutes === 0
        ? "0 นาที"
        : null;
  return {
    minutes,
    durationText: toCleanStringOrNull(obj.durationText, 80) ?? fallbackText,
    percent: toFiniteNumberOrNull(obj.percent),
    status: toCleanStringOrNull(obj.status, 40),
    referenceRange: toCleanStringOrNull(obj.referenceRange, 60),
  };
}

const THAI_MONTHS_SHORT = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];
const THAI_WEEKDAYS_SHORT = ["อา.", "จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส."];

function parseThaiHeaderParts(dateIso, dateLabel) {
  const parsed = new Date(`${dateIso}T12:00:00`);
  const validDate = !Number.isNaN(parsed.getTime());
  const defaultShort = validDate
    ? `${parsed.getDate()} ${THAI_MONTHS_SHORT[parsed.getMonth()]}`
    : dateIso;
  const defaultWeekday = validDate ? THAI_WEEKDAYS_SHORT[parsed.getDay()] : "";
  const trimmed = (dateLabel || "").trim();
  const match = trimmed.match(/^(อา\.|จ\.|อ\.|พ\.|พฤ\.|ศ\.|ส\.)\s+(.+)$/);
  return {
    date_iso: dateIso,
    date_short_th: match ? match[2].trim() : defaultShort,
    weekday_short_th: match ? match[1] : defaultWeekday,
    raw_header_text: trimmed || (defaultWeekday ? `${defaultWeekday} ${defaultShort}` : defaultShort),
  };
}

function normalizeSingleTime24h(timeStr) {
  if (!timeStr || typeof timeStr !== "string") return null;
  const cleaned = timeStr
    .trim()
    .replace(/\s*น\.?\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  const amPmMatch = cleaned.match(/^(\d{1,2})[:.](\d{2})\s*(am|pm)$/i);
  if (amPmMatch) {
    let hour = Number(amPmMatch[1]);
    const minute = Number(amPmMatch[2]);
    const meridiem = amPmMatch[3].toLowerCase();
    if (!Number.isFinite(hour) || !Number.isFinite(minute) || hour < 1 || hour > 12 || minute < 0 || minute > 59) {
      return null;
    }
    if (meridiem === "am") {
      hour = hour === 12 ? 0 : hour;
    } else {
      hour = hour === 12 ? 12 : hour + 12;
    }
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }

  const match24 = cleaned.match(/^(\d{1,2})[:.](\d{2})$/);
  if (!match24) return null;
  let hour = Number(match24[1]);
  const minute = Number(match24[2]);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return null;
  if (hour === 24 && minute === 0) {
    hour = 0;
  }
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function parseSleepTimeRangeInput(raw) {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(.+?)\s*(?:[-–—~]|ถึง|to)\s*(.+)$/i);
  if (!match) return null;
  const bedtime = normalizeSingleTime24h(match[1]);
  const wakeTime = normalizeSingleTime24h(match[2]);
  if (!bedtime || !wakeTime) return null;
  return { bedtime, wakeTime };
}

function calculateSleepWindowMinutes(bedtime, wakeTime) {
  const startNorm = normalizeSingleTime24h(bedtime);
  const wakeNorm = normalizeSingleTime24h(wakeTime);
  if (!startNorm || !wakeNorm) return null;
  const [startH, startM] = startNorm.split(":").map(Number);
  const [wakeH, wakeM] = wakeNorm.split(":").map(Number);
  const startTotal = startH * 60 + startM;
  const wakeTotal = wakeH * 60 + wakeM;
  if (startTotal === wakeTotal) return null;
  return wakeTotal > startTotal
    ? wakeTotal - startTotal
    : 24 * 60 - startTotal + wakeTotal;
}

function parseTime24hParts(timeStr) {
  if (!timeStr || typeof timeStr !== "string") {
    return { time_24h: null, hour: null, minute: null };
  }
  const normalized = normalizeSingleTime24h(timeStr);
  if (!normalized) {
    const trimmed = timeStr.trim();
    return { time_24h: trimmed || null, hour: null, minute: null };
  }
  const [hourStr, minuteStr] = normalized.split(":");
  const hour = Number(hourStr);
  const minute = Number(minuteStr);
  return {
    time_24h: normalized,
    hour: Number.isFinite(hour) ? hour : null,
    minute: Number.isFinite(minute) ? minute : null,
  };
}

function parseReferenceRangeObj(rawText, defaultUnit, unitKey = "unit") {
  const raw = (rawText || "").trim();
  if (!raw) return null;
  const betweenMatch = raw.match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)/);
  if (betweenMatch) {
    return {
      raw_text: raw,
      [unitKey]: defaultUnit,
      min_value: Number(betweenMatch[1]),
      max_value: Number(betweenMatch[2]),
      operator: "between_inclusive",
    };
  }
  const ltMatch = raw.match(/<\s*(\d+(?:\.\d+)?)/);
  if (ltMatch) {
    return {
      raw_text: raw,
      [unitKey]: defaultUnit,
      min_value: null,
      max_value: Number(ltMatch[1]),
      operator: "less_than",
    };
  }
  return {
    raw_text: raw,
    [unitKey]: defaultUnit,
    min_value: null,
    max_value: null,
    operator: "unknown",
  };
}

function formatThaiFullDuration(minutes) {
  const safe = Math.max(0, Math.round(minutes));
  const hrs = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hrs > 0 && mins > 0) return `${hrs} ชั่วโมง ${mins} นาที`;
  if (hrs > 0) return `${hrs} ชั่วโมง`;
  return `${mins} นาที`;
}

function shiftIsoDateDays(dateIso, deltaDays) {
  if (typeof dateIso !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return dateIso;
  }
  const [y, m, d] = dateIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  if (Number.isNaN(dt.getTime())) return dateIso;
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function resolveSleepStartDate(wakeDateIso, bedtime, wakeTime) {
  const start = parseTime24hParts(bedtime);
  const wake = parseTime24hParts(wakeTime);
  if (
    start.hour != null &&
    start.minute != null &&
    wake.hour != null &&
    wake.minute != null
  ) {
    const startMins = start.hour * 60 + start.minute;
    const wakeMins = wake.hour * 60 + wake.minute;
    if (startMins > wakeMins) {
      return shiftIsoDateDays(wakeDateIso, -1);
    }
  }
  return wakeDateIso;
}

function sanitizeStringList(rawList, maxItems = 12, maxLen = 120) {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const out = [];
  for (const item of rawList) {
    const clean = toCleanStringOrNull(item, maxLen);
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    out.push(clean);
    if (out.length >= maxItems) break;
  }
  return out;
}

function countStandardHuaweiFields(record) {
  if (!record || typeof record !== "object") return 0;
  let count = 0;
  if (Boolean(record.bedtime || record.wakeTime)) count += 1;
  if (typeof record.sleepScore === "number") count += 1;
  if (
    typeof record.stages?.deep?.minutes === "number" ||
    typeof record.stages?.deep?.percent === "number"
  ) {
    count += 1;
  }
  if (
    typeof record.stages?.light?.minutes === "number" ||
    typeof record.stages?.light?.percent === "number"
  ) {
    count += 1;
  }
  if (
    typeof record.stages?.rem?.minutes === "number" ||
    typeof record.stages?.rem?.percent === "number"
  ) {
    count += 1;
  }
  if (typeof record.deepSleepContinuityScore === "number") count += 1;
  if (typeof record.breathingQualityScore === "number") count += 1;
  if (typeof record.awakeCount === "number") count += 1;
  return count;
}

function sanitizeScanSummary(rawSummary, record) {
  const obj = rawSummary && typeof rawSummary === "object" ? rawSummary : {};
  const found = countStandardHuaweiFields(record);
  const rawConf = String(obj.confidence || "").trim().toLowerCase();
  const confidence =
    rawConf === "high" || rawConf === "medium" || rawConf === "low"
      ? rawConf
      : found >= 6
        ? "high"
        : found >= 2
          ? "medium"
          : "low";

  return {
    isSleepScreenshot: obj.isSleepScreenshot !== false,
    detectedApp:
      toCleanStringOrNull(obj.detectedApp, 80) ??
      toCleanStringOrNull(record.sourceApp, 80) ??
      "Health App",
    detectedLanguage: toCleanStringOrNull(obj.detectedLanguage, 24) ?? "unknown",
    scannableSections: sanitizeStringList(obj.scannableSections, 12, 100),
    skippedSections: sanitizeStringList(obj.skippedSections, 14, 120),
    confidence,
    standardFieldsFound: found,
    standardFieldsTotal: STANDARD_HUAWEI_FIELDS_TOTAL,
  };
}

function buildRawSleepInfographic(record, starRatingHint = null) {
  const header = parseThaiHeaderParts(record.date, record.dateLabel);
  const startDate = resolveSleepStartDate(record.date, record.bedtime, record.wakeTime);
  const startMmdd = /^\d{4}-\d{2}-\d{2}$/.test(startDate)
    ? `${startDate.slice(5, 7)}/${startDate.slice(8, 10)}`
    : startDate;
  const wakeMmdd = /^\d{4}-\d{2}-\d{2}$/.test(record.date)
    ? `${record.date.slice(5, 7)}/${record.date.slice(8, 10)}`
    : record.date;
  const start = parseTime24hParts(record.bedtime);
  const wake = parseTime24hParts(record.wakeTime);

  const scoreVal = typeof record.sleepScore === "number" ? record.sleepScore : null;
  const existingStarRating = toFiniteNumberOrNull(
    record.rawInfographic?.sleep_score_raw?.star_rating_raw?.derived_numeric_rating
  );
  const rawStar = starRatingHint !== null ? starRatingHint : existingStarRating;
  const derivedRating =
    typeof rawStar === "number" && rawStar >= 0 && rawStar <= 5
      ? Math.round(rawStar * 2) / 2
      : null;
  const fullStars = derivedRating != null ? Math.floor(derivedRating) : null;
  const halfStars = derivedRating != null ? (derivedRating % 1 >= 0.5 ? 1 : 0) : null;

  const buildStage = (stageKey, defaultLabel) => {
    const st = record.stages?.[stageKey] || {};
    const mins =
      typeof st.minutes === "number" && Number.isFinite(st.minutes) && st.minutes >= 0
        ? Math.round(st.minutes)
        : null;
    const pct = typeof st.percent === "number" ? st.percent : null;
    const rawRef = st.referenceRange || null;
    return {
      stage_key: stageKey,
      label_th: defaultLabel,
      duration_hours: mins != null ? Math.floor(mins / 60) : null,
      duration_minutes: mins != null ? mins % 60 : null,
      duration_total_minutes: mins,
      duration_total_seconds: mins != null ? mins * 60 : null,
      duration_raw_text:
        st.durationText || (mins != null ? formatThaiFullDuration(mins) : null),
      percentage_value: pct,
      percentage_unit: "%",
      percentage_raw_text: pct != null ? `${pct}%` : null,
      status_label_th: st.status ?? null,
      reference_range: rawRef ? parseReferenceRangeObj(rawRef, "percent", "unit") : null,
    };
  };

  const scanSummary = sanitizeScanSummary(record.scanSummary, record);

  return {
    schema_version: "2.1-huawei-standard",
    scan_metadata: {
      standard: "huawei_health_v1",
      source_app: record.sourceApp || "Health App",
      detected_language: scanSummary.detectedLanguage,
      confidence: scanSummary.confidence,
      standard_fields_found: scanSummary.standardFieldsFound,
      standard_fields_total: scanSummary.standardFieldsTotal,
      scannable_sections: scanSummary.scannableSections,
      skipped_sections: scanSummary.skippedSections,
    },
    record_header: header,
    sleep_window: {
      sleep_start_date: start.time_24h ? startDate : null,
      sleep_start_time_24h: start.time_24h,
      sleep_start_hour: start.hour,
      sleep_start_minute: start.minute,
      sleep_start_raw_label: start.time_24h ? `${startMmdd} เวลานอน ${start.time_24h} น.` : null,
      wake_up_date: wake.time_24h ? record.date : null,
      wake_up_time_24h: wake.time_24h,
      wake_up_hour: wake.hour,
      wake_up_minute: wake.minute,
      wake_up_raw_label: wake.time_24h ? `${wakeMmdd} ตื่นนอน ${wake.time_24h} น.` : null,
    },
    sleep_score_raw: {
      score_value: scoreVal,
      score_unit_th: "คะแนน",
      star_rating_raw: {
        full_stars: fullStars,
        half_stars: halfStars,
        total_displayed_stars: derivedRating != null ? 5 : null,
        derived_numeric_rating: derivedRating,
      },
    },
    sleep_stages_raw: {
      deep_sleep: buildStage("deep", "นอนหลับสนิท"),
      light_sleep: buildStage("light", "นอนหลับตื้น"),
      rem_sleep: buildStage("rem", "นอนหลับ REM"),
    },
    sub_metrics_raw: {
      deep_sleep_continuity: {
        metric_key: "deep_sleep_continuity",
        label_th: "ความต่อเนื่องของการนอนหลับลึก",
        numeric_value: record.deepSleepContinuityScore ?? null,
        unit_th: "คะแนน",
        raw_text:
          record.deepSleepContinuityScore != null
            ? `${record.deepSleepContinuityScore} คะแนน`
            : null,
        status_label_th: record.deepSleepContinuityStatus ?? null,
        reference_range: record.deepSleepContinuityReference
          ? parseReferenceRangeObj(record.deepSleepContinuityReference, "คะแนน", "unit_th")
          : null,
      },
      breathing_quality: {
        metric_key: "breathing_quality",
        label_th: "คุณภาพการหายใจ",
        numeric_value: record.breathingQualityScore ?? null,
        unit_th: "คะแนน",
        raw_text:
          record.breathingQualityScore != null ? `${record.breathingQualityScore} คะแนน` : null,
        status_label_th: record.breathingQualityStatus ?? null,
        reference_range: record.breathingQualityReference
          ? parseReferenceRangeObj(record.breathingQualityReference, "คะแนน", "unit_th")
          : null,
      },
      awakenings_count: {
        metric_key: "awakenings",
        label_th: "จำนวนครั้งที่ตื่นนอน",
        numeric_value: record.awakeCount ?? null,
        unit_th: "ครั้ง",
        raw_text: record.awakeCount != null ? `${record.awakeCount} ครั้ง` : null,
        status_label_th: record.awakeStatus ?? null,
        reference_range: record.awakeReference
          ? parseReferenceRangeObj(record.awakeReference, "ครั้ง", "unit_th")
          : null,
      },
    },
  };
}

function sanitizeSleepRecord(raw, fallbackDate = new Date().toISOString().slice(0, 10)) {
  const obj = raw && typeof raw === "object" ? raw : {};
  const nowIso = new Date().toISOString();
  const rawDate = toCleanStringOrNull(obj.date, 20);
  const date = rawDate && /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : fallbackDate;
  const rawId = toCleanStringOrNull(obj.id, 80);
  const id =
    rawId && isValidFirestoreDocId(rawId, 80) ? rawId : `sleep_${date}_${Date.now().toString(36)}`;
  const stagesObj = obj.stages && typeof obj.stages === "object" ? obj.stages : {};
  const deep = sanitizeSleepStage(stagesObj.deep);
  const light = sanitizeSleepStage(stagesObj.light);
  const rem = sanitizeSleepStage(stagesObj.rem);

  const rawBedtime = toCleanStringOrNull(obj.bedtime, 40);
  const rawWakeTime = toCleanStringOrNull(obj.wakeTime, 40);
  let bedtime = rawBedtime;
  let wakeTime = rawWakeTime;

  const bedRange = parseSleepTimeRangeInput(rawBedtime);
  const wakeRange = parseSleepTimeRangeInput(rawWakeTime);
  if (bedRange) {
    bedtime = bedRange.bedtime;
    wakeTime = bedRange.wakeTime;
  } else if (wakeRange && !rawBedtime) {
    bedtime = wakeRange.bedtime;
    wakeTime = wakeRange.wakeTime;
  } else {
    if (rawBedtime) {
      bedtime = normalizeSingleTime24h(rawBedtime) ?? rawBedtime;
    }
    if (rawWakeTime) {
      wakeTime = normalizeSingleTime24h(rawWakeTime) ?? rawWakeTime;
    }
  }

  let aiAnalysis = null;
  if (obj.aiAnalysis && typeof obj.aiAnalysis === "object") {
    const a = obj.aiAnalysis;
    const summary = toCleanStringOrNull(a.summary, 1200);
    if (summary) {
      aiAnalysis = {
        summary,
        strengths: Array.isArray(a.strengths)
          ? a.strengths.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        concerns: Array.isArray(a.concerns)
          ? a.concerns.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        actionableTips: Array.isArray(a.actionableTips)
          ? a.actionableTips.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        circadianNote: toCleanStringOrNull(a.circadianNote, 500) ?? "",
        analyzedAt: toCleanStringOrNull(a.analyzedAt, 40) ?? nowIso,
        model: toCleanStringOrNull(a.model, 60) ?? PRIMARY_MODEL,
      };
    }
  }

  const baseRecord = {
    id,
    date,
    dateLabel: toCleanStringOrNull(obj.dateLabel, 60) ?? date,
    sourceApp: toCleanStringOrNull(obj.sourceApp, 80) ?? "Health App",
    userLabel: null,
    sleepScore: toFiniteNumberOrNull(obj.sleepScore),
    bedtime,
    wakeTime,
    stages: { deep, light, rem },
    deepSleepContinuityScore: toFiniteNumberOrNull(obj.deepSleepContinuityScore),
    deepSleepContinuityStatus: toCleanStringOrNull(obj.deepSleepContinuityStatus, 40),
    deepSleepContinuityReference:
      toCleanStringOrNull(obj.deepSleepContinuityReference, 60) ??
      toCleanStringOrNull(obj.rawInfographic?.sub_metrics_raw?.deep_sleep_continuity?.reference_range?.raw_text, 60),
    awakeCount: toFiniteNumberOrNull(obj.awakeCount),
    awakeStatus: toCleanStringOrNull(obj.awakeStatus, 40),
    awakeReference:
      toCleanStringOrNull(obj.awakeReference, 60) ??
      toCleanStringOrNull(obj.rawInfographic?.sub_metrics_raw?.awakenings_count?.reference_range?.raw_text, 60),
    breathingQualityScore: toFiniteNumberOrNull(obj.breathingQualityScore),
    breathingQualityStatus: toCleanStringOrNull(obj.breathingQualityStatus, 40),
    breathingQualityReference:
      toCleanStringOrNull(obj.breathingQualityReference, 60) ??
      toCleanStringOrNull(obj.rawInfographic?.sub_metrics_raw?.breathing_quality?.reference_range?.raw_text, 60),
    previousDayStressScore: null,
    appInsights: [],
    appRecommendation: null,
    scanSummary: null,
    aiAnalysis,
    createdAt: toCleanStringOrNull(obj.createdAt, 40) ?? nowIso,
    updatedAt: nowIso,
  };

  baseRecord.scanSummary = sanitizeScanSummary(obj.scanSummary, baseRecord);

  const starHint = toFiniteNumberOrNull(
    obj.rawInfographic?.sleep_score_raw?.star_rating_raw?.derived_numeric_rating
  );
  baseRecord.rawInfographic = buildRawSleepInfographic(baseRecord, starHint);

  return baseRecord;
}

const { createSleepSummaryHelpers } = require("./cozy-desk-sleep-summary.js");
const {
  SLEEP_DATE_DETECT_RESPONSE_SCHEMA,
  SLEEP_EXTRACT_RESPONSE_SCHEMA,
  SLEEP_ANALYZE_RESPONSE_SCHEMA,
  formatSleepLogsContext,
  formatThaiMinutesText,
  formatThaiFullDate,
  formatThaiWeekdayDate,
  buildDeterministicSleepSummary,
} = createSleepSummaryHelpers({ sanitizeSleepRecord, calculateSleepWindowMinutes });

module.exports = {
  STANDARD_HUAWEI_FIELDS_TOTAL,
  toFiniteNumberOrNull,
  toCleanStringOrNull,
  normalizeSingleTime24h,
  parseSleepTimeRangeInput,
  calculateSleepWindowMinutes,
  shiftIsoDateDays,
  resolveSleepStartDate,
  sanitizeSleepStage,
  sanitizeScanSummary,
  countStandardHuaweiFields,
  buildRawSleepInfographic,
  sanitizeSleepRecord,
  SLEEP_DATE_DETECT_RESPONSE_SCHEMA,
  SLEEP_EXTRACT_RESPONSE_SCHEMA,
  SLEEP_ANALYZE_RESPONSE_SCHEMA,
  formatSleepLogsContext,
  formatThaiMinutesText,
  formatThaiFullDate,
  formatThaiWeekdayDate,
  buildDeterministicSleepSummary,
};
