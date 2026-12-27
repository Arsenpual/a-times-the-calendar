function createSleepSummaryHelpers({ sanitizeSleepRecord, calculateSleepWindowMinutes }) {
const SLEEP_DATE_DETECT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    isSleepScreenshot: { type: "BOOLEAN" },
    date: { type: "STRING" },
    dateLabel: { type: "STRING" },
  },
  required: ["isSleepScreenshot", "date"],
};

const SLEEP_EXTRACT_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    isSleepScreenshot: { type: "BOOLEAN" },
    detectedLanguage: { type: "STRING" },
    confidence: { type: "STRING" },
    scannableSections: { type: "ARRAY", items: { type: "STRING" } },
    skippedSections: { type: "ARRAY", items: { type: "STRING" } },
    date: { type: "STRING" },
    dateLabel: { type: "STRING" },
    sourceApp: { type: "STRING" },
    sleepScore: { type: "NUMBER" },
    starRating: { type: "NUMBER" },
    bedtime: { type: "STRING" },
    wakeTime: { type: "STRING" },
    deepMinutes: { type: "NUMBER" },
    deepText: { type: "STRING" },
    deepPercent: { type: "NUMBER" },
    deepStatus: { type: "STRING" },
    deepReference: { type: "STRING" },
    lightMinutes: { type: "NUMBER" },
    lightText: { type: "STRING" },
    lightPercent: { type: "NUMBER" },
    lightStatus: { type: "STRING" },
    lightReference: { type: "STRING" },
    remMinutes: { type: "NUMBER" },
    remText: { type: "STRING" },
    remPercent: { type: "NUMBER" },
    remStatus: { type: "STRING" },
    remReference: { type: "STRING" },
    deepSleepContinuityScore: { type: "NUMBER" },
    deepSleepContinuityStatus: { type: "STRING" },
    deepSleepContinuityReference: { type: "STRING" },
    awakeCount: { type: "NUMBER" },
    awakeStatus: { type: "STRING" },
    awakeReference: { type: "STRING" },
    breathingQualityScore: { type: "NUMBER" },
    breathingQualityStatus: { type: "STRING" },
    breathingQualityReference: { type: "STRING" },
  },
  required: ["isSleepScreenshot", "sourceApp", "scannableSections", "skippedSections"],
};

const SLEEP_ANALYZE_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    strengths: { type: "ARRAY", items: { type: "STRING" } },
    concerns: { type: "ARRAY", items: { type: "STRING" } },
    circadianNote: { type: "STRING" },
    actionableTips: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["summary", "strengths", "concerns", "circadianNote", "actionableTips"],
};

function deriveSleepDurationMinutes(log) {
  if (!log || typeof log !== "object") return null;
  const fromWindow = calculateSleepWindowMinutes(log.bedtime, log.wakeTime);
  if (fromWindow != null) return fromWindow;
  const deep = typeof log.stages?.deep?.minutes === "number" ? log.stages.deep.minutes : 0;
  const light = typeof log.stages?.light?.minutes === "number" ? log.stages.light.minutes : 0;
  const rem = typeof log.stages?.rem?.minutes === "number" ? log.stages.rem.minutes : 0;
  const stageSum = deep + light + rem;
  return stageSum > 0 ? stageSum : null;
}

const MAX_SLEEP_CONTEXT_LOGS = 14;

function formatSleepLogsContext(sleepLogs) {
  const rawLogs = Array.isArray(sleepLogs) ? sleepLogs : [];
  const logs = rawLogs
    .filter((entry) => entry && typeof entry === "object")
    .slice(0, MAX_SLEEP_CONTEXT_LOGS)
    .map((entry) => sanitizeSleepRecord(entry));
  if (logs.length === 0) {
    return [
      "ข้อมูลบันทึกการนอนประจำวัน (จากภารกิจในห้องนอน): ยังไม่มีข้อมูลการนอนที่บันทึกไว้",
      "- หากผู้ใช้ถามถึงข้อมูลการนอน ให้แนะนำว่าให้เดินไปที่โต๊ะข้างเตียงฝั่งขวาในห้องนอนใหญ่เพื่ออัปโหลดภาพสถิติการนอน (จากเครื่องหรือ Google Drive) เก็บสะสมเป็นไฟล์ .json รายวัน แล้วส่งให้ผมช่วยสรุปภาพรวมทางแชทนี้ได้เลย",
    ].join("\n");
  }
  const lines = logs.map((log) => {
    const derivedMins = deriveSleepDurationMinutes(log);
    const dur =
      derivedMins != null
        ? `${Math.floor(derivedMins / 60)} ชม. ${derivedMins % 60} นาที`
        : "ไม่ระบุ";
    const score = typeof log.sleepScore === "number" ? `${log.sleepScore} คะแนน` : "ไม่ระบุคะแนน";
    const windowStr = log.bedtime && log.wakeTime ? `เวลานอน ${log.bedtime}–${log.wakeTime}` : "ไม่ระบุช่วงเวลา";
    const deep = log.stages?.deep;
    const light = log.stages?.light;
    const rem = log.stages?.rem;
    const stageParts = [];
    if (deep && (deep.minutes != null || deep.percent != null)) {
      stageParts.push(
        `หลับลึก ${deep.durationText || (deep.minutes != null ? `${deep.minutes}น.` : "—")}${deep.percent != null ? ` (${deep.percent}%)` : ""}`
      );
    }
    if (light && (light.minutes != null || light.percent != null)) {
      stageParts.push(
        `หลับตื้น ${light.durationText || (light.minutes != null ? `${light.minutes}น.` : "—")}${light.percent != null ? ` (${light.percent}%)` : ""}`
      );
    }
    if (rem && (rem.minutes != null || rem.percent != null)) {
      stageParts.push(
        `REM ${rem.durationText || (rem.minutes != null ? `${rem.minutes}น.` : "—")}${rem.percent != null ? ` (${rem.percent}%)` : ""}`
      );
    }
    const extraParts = [];
    if (typeof log.deepSleepContinuityScore === "number") extraParts.push(`ต่อเนื่องหลับลึก ${log.deepSleepContinuityScore}`);
    if (typeof log.breathingQualityScore === "number") extraParts.push(`หายใจ ${log.breathingQualityScore}`);
    if (typeof log.awakeCount === "number") extraParts.push(`ตื่น ${log.awakeCount} ครั้ง`);
    const stagesText = stageParts.length > 0 ? ` | ${stageParts.join(", ")}` : "";
    const extraText = extraParts.length > 0 ? ` | ${extraParts.join(", ")}` : "";
    return `- วันที่ ${log.date} (${log.dateLabel || log.date}): ${score} | ${dur} | ${windowStr}${stagesText}${extraText}`;
  });
  return [
    `ข้อมูลบันทึกการนอนประจำวันจริง (.json มาตรฐาน Huawei Health ทั้งหมด ${logs.length} วัน):`,
    "- ห้ามกล่าวถึงข้อมูลที่ไม่เกี่ยวข้องกับการนอนเด็ดขาด (เช่น ข้อมูลส่วนตัว/ชื่อบัญชีผู้ใช้ หรือคำแนะนำสุขภาพที่ไม่ได้อยู่ในข้อมูลจริง)",
    ...lines,
  ].join("\n");
}

function formatThaiMinutesText(minutes) {
  if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes < 0) return "—";
  const rounded = Math.round(minutes);
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs > 0 && mins > 0) return `${hrs} ชั่วโมง ${mins} นาที`;
  if (hrs > 0) return `${hrs} ชั่วโมง`;
  return `${mins} นาที`;
}

const THAI_FULL_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];
const THAI_FULL_WEEKDAYS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสบดี", "ศุกร์", "เสาร์"];

function formatThaiFullDate(dateIso) {
  const parsed = new Date(`${dateIso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  const day = parsed.getDate();
  const month = THAI_FULL_MONTHS[parsed.getMonth()];
  const year = parsed.getFullYear();
  return `${day} ${month} ${year}`;
}

function formatThaiWeekdayDate(dateIso) {
  const parsed = new Date(`${dateIso}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateIso;
  const weekday = THAI_FULL_WEEKDAYS[parsed.getDay()];
  return `วัน${weekday}ที่ ${formatThaiFullDate(dateIso)}`;
}

function buildDeterministicSleepSummary(sleepLogs) {
  const logs = (Array.isArray(sleepLogs) ? sleepLogs : [])
    .slice()
    .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

  if (logs.length === 0) {
    return "ยังไม่มีข้อมูลบันทึกการนอนที่สะสมไว้ในระบบครับ";
  }

  const avg = (arr) =>
    arr.length > 0 ? Math.round(arr.reduce((s, v) => s + v, 0) / arr.length) : null;

  const scores = logs.map((l) => l.sleepScore).filter((n) => typeof n === "number");
  const durations = logs
    .map((l) => deriveSleepDurationMinutes(l))
    .filter((n) => typeof n === "number" && n > 0);
  const deepMins = logs.map((l) => l.stages?.deep?.minutes).filter((n) => typeof n === "number" && n > 0);
  const deepPcts = logs.map((l) => l.stages?.deep?.percent).filter((n) => typeof n === "number");
  const lightMins = logs.map((l) => l.stages?.light?.minutes).filter((n) => typeof n === "number" && n > 0);
  const lightPcts = logs.map((l) => l.stages?.light?.percent).filter((n) => typeof n === "number");
  const remMins = logs.map((l) => l.stages?.rem?.minutes).filter((n) => typeof n === "number" && n > 0);
  const remPcts = logs.map((l) => l.stages?.rem?.percent).filter((n) => typeof n === "number");
  const continuities = logs
    .map((l) => l.deepSleepContinuityScore)
    .filter((n) => typeof n === "number");
  const breathings = logs
    .map((l) => l.breathingQualityScore)
    .filter((n) => typeof n === "number");
  const awakes = logs.map((l) => l.awakeCount).filter((n) => typeof n === "number");

  const oldest = logs[logs.length - 1];
  const newest = logs[0];
  const dateRangeText =
    logs.length === 1 || oldest.date === newest.date
      ? `${formatThaiFullDate(newest.date)} (${newest.date})`
      : `${formatThaiFullDate(oldest.date)} – ${formatThaiFullDate(newest.date)}`;

  const bedtimes = logs.map((l) => l.bedtime).filter(Boolean);
  const waketimes = logs.map((l) => l.wakeTime).filter(Boolean);
  const windowSummary =
    bedtimes.length > 0 && waketimes.length > 0
      ? `${bedtimes[0]} น. – ${waketimes[0]} น.`
      : "—";

  const lines = [
    `สวัสดีครับคุณ ผมจัดเตรียมสรุปภาพรวมข้อมูลการนอนประจำห้องทำงาน Cozy Desk มาให้แล้วครับ เรียบเรียงข้อมูลจริงจากไฟล์ \`.json\` ทั้งหมด ${logs.length} วัน แบบกระชับ อ่านง่าย และพร้อมนำไปใช้ต่อได้ทันทีครับ`,
    "",
    "---",
    "",
    "### 📊 ภาพรวมสถิติการนอนทั้งหมด",
    "",
    `* **จำนวนวันที่บันทึก:** ${logs.length} วัน`,
    `* **ช่วงวันที่:** ${dateRangeText}`,
    "* **คะแนนการนอน (Sleep Score):**",
    `  * ค่าเฉลี่ย: ${avg(scores) != null ? `${avg(scores)} คะแนน` : "—"}`,
    `  * ต่ำสุด: ${scores.length > 0 ? `${Math.min(...scores)} คะแนน` : "—"}`,
    `  * สูงสุด: ${scores.length > 0 ? `${Math.max(...scores)} คะแนน` : "—"}`,
    "* **ระยะเวลานอนรวม:**",
    `  * ค่าเฉลี่ย: ${formatThaiMinutesText(avg(durations))}`,
    `  * ต่ำสุด / สูงสุด: ${
      durations.length > 0
        ? `${formatThaiMinutesText(Math.min(...durations))} / ${formatThaiMinutesText(Math.max(...durations))}`
        : "—"
    }`,
    `* **ช่วงเวลาเข้านอน – ตื่นนอน (โดยรวม):** ${windowSummary}`,
    "* **สัดส่วนและระยะเวลาเฉลี่ยของคุณภาพการนอน:**",
    `  * **หลับลึก (Deep Sleep):** ${formatThaiMinutesText(avg(deepMins))}${avg(deepPcts) != null ? ` (${avg(deepPcts)}%)` : ""}`,
    `  * **หลับตื้น (Light Sleep):** ${formatThaiMinutesText(avg(lightMins))}${avg(lightPcts) != null ? ` (${avg(lightPcts)}%)` : ""}`,
    `  * **REM Sleep:** ${formatThaiMinutesText(avg(remMins))}${avg(remPcts) != null ? ` (${avg(remPcts)}%)` : ""}`,
    "* **ค่าตัวชี้วัดเสริม (ภาพรวม):**",
    `  * ความต่อเนื่องในการหลับลึก: ${avg(continuities) ?? "—"}`,
    `  * คะแนนการหายใจ: ${avg(breathings) ?? "—"}`,
    `  * จำนวนครั้งที่ตื่น: ${avg(awakes) != null ? `${avg(awakes)} ครั้ง` : "—"}`,
    "",
    "---",
    "",
    "### 📅 รายการสรุปรายวัน",
    "",
  ];

  logs.forEach((log, idx) => {
    const scoreStr = typeof log.sleepScore === "number" ? `${log.sleepScore} คะแนน` : "—";
    const durStr = formatThaiMinutesText(deriveSleepDurationMinutes(log));
    const timeStr =
      log.bedtime && log.wakeTime ? `เข้านอน ${log.bedtime} น. – ตื่นนอน ${log.wakeTime} น.` : "—";
    const deep = log.stages?.deep;
    const light = log.stages?.light;
    const rem = log.stages?.rem;
    const contStr = log.deepSleepContinuityScore ?? "—";
    const breathStr = log.breathingQualityScore ?? "—";
    const awakeStr = log.awakeCount != null ? `${log.awakeCount} ครั้ง` : "—";

    lines.push(`**${idx + 1}. ${formatThaiWeekdayDate(log.date)}**`);
    lines.push(`* **คะแนนการนอน:** ${scoreStr}`);
    lines.push(`* **ระยะเวลานอน:** ${durStr}`);
    lines.push(`* **ช่วงเวลา:** ${timeStr}`);
    lines.push("* **โครงสร้างการนอน:**");
    lines.push(
      `  * หลับลึก: ${deep?.durationText || formatThaiMinutesText(deep?.minutes)}${deep?.percent != null ? ` (${deep.percent}%)` : ""}`
    );
    lines.push(
      `  * หลับตื้น: ${light?.durationText || formatThaiMinutesText(light?.minutes)}${light?.percent != null ? ` (${light.percent}%)` : ""}`
    );
    lines.push(
      `  * REM: ${rem?.durationText || formatThaiMinutesText(rem?.minutes)}${rem?.percent != null ? ` (${rem.percent}%)` : ""}`
    );
    lines.push(
      `* **ตัวชี้วัดอื่น ๆ:** ต่อเนื่องหลับลึก ${contStr} | คะแนนหายใจ ${breathStr} | ตื่น ${awakeStr}`
    );
    lines.push("");
  });

  lines.push("---");
  lines.push("");
  lines.push(
    "หากคุณต้องการให้ผมช่วยจัดการข้อมูลส่วนไหนเพิ่มเติม แจ้งมาได้เลยครับ ขอให้วันนี้เป็นวันที่สดใสครับ! ✨"
  );

  return lines.join("\n");
}

  return {
    SLEEP_DATE_DETECT_RESPONSE_SCHEMA,
    SLEEP_EXTRACT_RESPONSE_SCHEMA,
    SLEEP_ANALYZE_RESPONSE_SCHEMA,
    deriveSleepDurationMinutes,
    formatSleepLogsContext,
    formatThaiMinutesText,
    formatThaiFullDate,
    formatThaiWeekdayDate,
    buildDeterministicSleepSummary,
  };
}

module.exports = { createSleepSummaryHelpers };
