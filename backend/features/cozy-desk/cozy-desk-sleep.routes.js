const {
  PRIMARY_MODEL,
  FALLBACK_MODEL,
  beginCharacterTask,
  endCharacterTask,
  recordCharacterError,
  recordTokenUsage,
  estimateFallbackTokens,
  checkCharacterAllowance,
} = require("./cozy-desk-state.js");
const { DEFAULT_MODEL, normalizeGeminiModel } = require("../../shared/ai/gemini-api.js");
const { releaseGeminiChatUsage } = require("../../shared/ai/gemini-chat.js");
const {
  toFiniteNumberOrNull,
  toCleanStringOrNull,
  countStandardHuaweiFields,
  buildRawSleepInfographic,
  sanitizeSleepRecord,
  SLEEP_DATE_DETECT_RESPONSE_SCHEMA,
  SLEEP_EXTRACT_RESPONSE_SCHEMA,
  SLEEP_ANALYZE_RESPONSE_SCHEMA,
} = require("./cozy-desk-sleep.js");
const { classifyGeminiError } = require("../ai/ai-prompts.js");
const { isValidFirestoreDocId } = require("../../shared/security/validation.js");

const MAX_SLEEP_IMAGE_BASE64_LENGTH = 5_500_000; // ~4 MB decoded image max
const MID_TIER_SLEEP_MODEL = "gemini-3.6-flash";

function registerCozySleepRoutes(router, {
  sleepLogsCol,
  cozySleepReadLimiter,
  cozyMutationLimiter,
  cozyAiLimiter,
  requireCozyAiAccess,
  resolvedGenerateContent,
  hasCustomGenerateContent,
  shouldSkipFallbackRetry,
  env,
}) {
  async function readSleepLogs(userId) {
    const col = sleepLogsCol(userId);
    const query = typeof col.limit === "function" ? col.limit(180) : col;
    const snap = await query.get();
    return snap.docs
      .map((doc) => sanitizeSleepRecord({ ...doc.data(), id: doc.id }))
      .sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt.localeCompare(a.updatedAt));
  }

  router.get("/sleep/logs", cozySleepReadLimiter, async (req, res) => {
    try {
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to read sleep logs:", err);
      res.status(500).json({ error: "ไม่สามารถอ่านคลังข้อมูลการนอนได้" });
    }
  });

  router.post("/sleep/logs", cozyMutationLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.record || typeof body.record !== "object") {
        return res.status(400).json({ error: "ข้อมูลการนอนไม่ถูกต้อง" });
      }
      if (body.record.id !== undefined && body.record.id !== null && !isValidFirestoreDocId(String(body.record.id).trim(), 100)) {
        return res.status(400).json({ error: "รหัสบันทึกการนอนไม่ถูกต้อง" });
      }
      const cleanRecord = sanitizeSleepRecord(body.record);
      await sleepLogsCol(req.userId).doc(cleanRecord.id).set(cleanRecord, { merge: true });
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, record: cleanRecord, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to save sleep log:", err);
      res.status(500).json({ error: "ไม่สามารถบันทึกไฟล์ข้อมูลการนอนได้" });
    }
  });

  router.post("/sleep/logs/batch", cozyMutationLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!Array.isArray(body.records) || body.records.length === 0) {
        return res.status(400).json({ error: "ไม่พบรายการข้อมูลการนอนที่ต้องการนำเข้า" });
      }
      const rawRecords = body.records
        .filter((r) => r && typeof r === "object")
        .slice(0, 31);
      for (const r of rawRecords) {
        if (r.id !== undefined && r.id !== null && !isValidFirestoreDocId(String(r.id).trim(), 100)) {
          return res.status(400).json({ error: "รหัสบันทึกการนอนไม่ถูกต้อง" });
        }
      }
      const validRecords = rawRecords.map((r) => sanitizeSleepRecord(r));

      if (validRecords.length === 0) {
        return res.status(400).json({ error: "ข้อมูลการนอนไม่ถูกต้อง" });
      }

      const col = sleepLogsCol(req.userId);
      await Promise.all(
        validRecords.map((rec) => col.doc(rec.id).set(rec, { merge: true }))
      );
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, importedCount: validRecords.length, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to batch save sleep logs:", err);
      res.status(500).json({ error: "ไม่สามารถนำเข้าชุดข้อมูลการนอนได้" });
    }
  });

  router.delete("/sleep/logs/:id", cozyMutationLimiter, async (req, res) => {
    try {
      const targetId = String(req.params.id || "").trim();
      if (!isValidFirestoreDocId(targetId, 100)) {
        return res.status(400).json({ error: "รหัสบันทึกการนอนไม่ถูกต้อง" });
      }
      await sleepLogsCol(req.userId).doc(targetId).delete();
      const logs = await readSleepLogs(req.userId);
      res.json({ ok: true, logs });
    } catch (err) {
      console.error("[cozy-desk] Failed to delete sleep log:", err);
      res.status(500).json({ error: "ไม่สามารถลบบันทึกการนอนได้" });
    }
  });

  router.post("/sleep/extract", requireCozyAiAccess, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64.trim() : "";
    const mimeType = typeof body.mimeType === "string" ? body.mimeType.trim() : "image/jpeg";
    const defaultDate =
      typeof body.defaultDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.defaultDate.trim())
        ? body.defaultDate.trim()
        : new Date().toISOString().slice(0, 10);
    const forceRescan = body.forceRescan === true;
    const existingDatesSet = new Set(
      (Array.isArray(body.existingDates) ? body.existingDates : [])
        .filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim()))
        .slice(0, 400)
        .map((d) => d.trim())
    );

    const allowedMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
    if (!imageBase64 || imageBase64.length < 100 || !allowedMimes.has(mimeType)) {
      return res.status(400).json({ error: "กรุณาอัปโหลดไฟล์รูปภาพ (.jpg, .png หรือ .webp) ที่ชัดเจนครับ" });
    }
    if (imageBase64.length > MAX_SLEEP_IMAGE_BASE64_LENGTH) {
      return res.status(413).json({
        code: "PAYLOAD_TOO_LARGE",
        error: "ไฟล์รูปภาพมีขนาดใหญ่เกินกำหนด (สูงสุด ~4 MB) กรุณาย่อขนาดภาพก่อนอัปโหลดครับ",
      });
    }

    const allowance = checkCharacterAllowance(req.userId, "mina", env);
    if (!allowance.allowed) {
      if (allowance.retryAfterSeconds) {
        res.set("Retry-After", String(allowance.retryAfterSeconds));
      }
      return res.status(allowance.status).json({
        error: allowance.message,
        code: allowance.code,
        retryAfterSeconds: allowance.retryAfterSeconds,
      });
    }

    const extractPrompt = [
      "You are a Sleep Screenshot Structured JSON Extractor using HUAWEI HEALTH as the strict CANONICAL STANDARD.",
      "This screenshot may come from Huawei Health (Thai or English — primary reference layout) OR any other health app (Apple Health, Samsung Health, Garmin Connect, Fitbit, Oura, WHOOP, Zepp, Mi Fitness, Sleep Cycle, etc.).",
      `Reference local date: ${defaultDate}. If the screenshot shows only day/month without a year (e.g. 'จ. 23 พ.ย.' or 'Nov 23'), infer the year from this reference date. Format date as YYYY-MM-DD (use the wake-up / report date shown). Put the original date header text in dateLabel.`,
      "",
      "HUAWEI HEALTH CANONICAL STANDARD — PERFECT EXTRACTION RULES:",
      "1. First decide isSleepScreenshot (true if the image displays sleep data; false if it is an unrelated photo/document).",
      "2. Identify sourceApp accurately (e.g. 'Huawei Health', 'Apple Health', 'Samsung Health', 'Garmin Connect', 'Fitbit', 'Oura', 'WHOOP', 'Zepp', or 'Health App' if unclear) and detectedLanguage ('th', 'en', 'zh', 'ja', etc.).",
      "3. IMPORTANT LAYOUT RULES FOR HUAWEI HEALTH:",
      "   - Card order is DYNAMIC: when any metric is abnormal (e.g. 'ความต่อเนื่องของการนอนหลับลึก 67 คะแนน ต่ำ'), Huawei Health moves that card to the TOP-LEFT position ahead of 'การนอนกลางคืน'. ALWAYS match each metric by its heading label, NEVER by card position.",
      "   - ZERO (0) IS A REAL EXTRACTED VALUE: e.g. 'จำนวนครั้งที่ตื่นนอน 0 ครั้ง ปกติ' MUST be returned as awakeCount: 0 (NEVER -1). Use -1 ONLY when a field does not appear anywhere in the image.",
      "   - Same-day / daytime sleep windows are valid: e.g. '11/23 เวลานอน 11:02 น.' to '11/23 ตื่นนอน 18:06 น.' -> bedtime: '11:02', wakeTime: '18:06'.",
      "   - Preserve exact printed status words such as 'ปกติ', 'ต่ำ', 'สูง' (or 'Normal', 'Low', 'High').",
      "   - Ignore historical bars in the mini trend bar chart next to the score; read today's values from the summary header, donut legend, and the 7 metric cards.",
      "4. Extract ONLY the fields that exist in the Huawei Health canonical standard below. Use -1 for any ABSENT numeric field and \"\" for any ABSENT text field. NEVER guess, interpolate from unlabeled bars, or fill Huawei default reference ranges when not printed in the image:",
      "   - Header: date (YYYY-MM-DD), dateLabel (original header text e.g. 'จ. 23 พ.ย.').",
      "   - Sleep Window (24-hour HH:mm, convert AM/PM cleanly): bedtime (Huawei: 'เวลานอน 11:02 น.' -> '11:02'), wakeTime (Huawei: 'ตื่นนอน 18:06 น.' -> '18:06').",
      "   - Score Card (ONLY if printed in the image): sleepScore (e.g. 84), starRating (count exact stars out of 5 including half-stars, e.g. 4.5; return -1 if no stars are displayed). DO NOT extract 'ดีกว่า X% ของผู้ใช้' percentile comparisons.",
      "   - 3 Canonical Sleep Stages (combine duration from donut/list + percentage/status/reference from stage cards):",
      "     * Deep sleep (Huawei: 'นอนหลับสนิท'): deepMinutes, deepText, deepPercent, deepStatus, deepReference (ONLY if printed, e.g. 'ข้อมูลอ้างอิง: 20–60%').",
      "     * Light sleep (Huawei donut: 'นอนน้อย' AND Huawei card: 'นอนหลับตื้น'; Apple Health: 'Core'): lightMinutes, lightText, lightPercent, lightStatus, lightReference (ONLY if printed, e.g. 'ข้อมูลอ้างอิง: <55%').",
      "     * REM sleep (Huawei: 'นอนหลับ REM' / 'ช่วงการหลับแบบ REM'): remMinutes, remText, remPercent, remStatus, remReference (ONLY if printed, e.g. 'ข้อมูลอ้างอิง: 10–30%').",
      "   - 3 Canonical Huawei Health Sub-Metrics (ONLY if printed in the image):",
      "     * Deep sleep continuity (Huawei: 'ความต่อเนื่องของการนอนหลับลึก'): deepSleepContinuityScore, deepSleepContinuityStatus (e.g. 'ต่ำ' or 'ปกติ'), deepSleepContinuityReference (e.g. 'ข้อมูลอ้างอิง: 70–100 คะแนน').",
      "     * Awakenings count (Huawei: 'จำนวนครั้งที่ตื่นนอน'): awakeCount (integer count including 0), awakeStatus, awakeReference (e.g. 'ข้อมูลอ้างอิง: 0–1 ครั้ง').",
      "     * Breathing quality score (Huawei: 'คุณภาพการหายใจ'): breathingQualityScore, breathingQualityStatus, breathingQualityReference (e.g. 'ข้อมูลอ้างอิง: 70–100 คะแนน').",
      "5. STRICT NON-HUAWEI EXCLUSION RULE:",
      "   - If another app shows metrics that do NOT exist in Huawei Health (such as HRV, SpO2 / Blood Oxygen, Heart Rate / BPM, Respiratory Rate brpm, Skin Temperature, Awake Duration in minutes, Sleep Efficiency %, Sleep Latency, Time in Bed, Body Battery, Recovery/Readiness Score, Snoring, etc.), DO NOT extract them into any field.",
      "   - Instead, record their section/metric names in `skippedSections` (e.g. 'HRV (นอกมาตรฐาน Huawei Health)', 'SpO2 (นอกมาตรฐาน Huawei Health)', 'ระยะเวลาตื่น (นอกมาตรฐาน Huawei Health)').",
      "   - Always exclude and list in `skippedSections`: account usernames/IDs (e.g. K96380T), 'ดีกว่า X% ของผู้ใช้' user-percentile comparisons, redundant total sleep duration summary (derived from bedtime–wakeTime), prose advice/recommendations ('การวิเคราะห์และคำแนะนำ'), historical mini comparison bar chart, previous-day stress score, meditation/relaxation tips, ads, and unlabeled hypnogram timeline charts.",
      "6. List the canonical Huawei Health sections successfully found with explicit numbers in `scannableSections`.",
    ].join("\n");

    const parseGeminiJsonPayload = (payload) => {
      const rawText = (
        payload?.text ||
        payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ||
        ""
      )
        .trim()
        .replace(/^```json\s*/i, "")
        .replace(/^```\s*/i, "")
        .replace(/\s*```$/i, "")
        .trim();
      if (!rawText) {
        throw new Error("โมเดลส่งข้อมูลกลับมาว่างเปล่า");
      }
      const parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("โครงสร้าง JSON ที่สกัดได้ไม่ถูกต้อง");
      }
      return { parsed, rawText };
    };

    beginCharacterTask(
      req.userId,
      "mina",
      existingDatesSet.size > 0 && !forceRescan
        ? "ตรวจวันที่และสแกนข้อมูลการนอนมาตรฐาน Huawei Health"
        : "สแกนและสกัดข้อมูลการนอนมาตรฐาน Huawei Health"
    );

    const wantsStream =
      body.stream === true ||
      String(req.headers?.accept || "").toLowerCase().includes("text/event-stream");
    let sseStarted = false;
    const ensureSseStarted = () => {
      if (!wantsStream || sseStarted) return;
      sseStarted = true;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.setHeader("X-Accel-Buffering", "no");
      if (typeof res.flushHeaders === "function") {
        res.flushHeaders();
      }
    };
    const emitProgress = (stage, message) => {
      if (!wantsStream || res.writableEnded) return;
      ensureSseStarted();
      res.write(`data: ${JSON.stringify({ type: "status", stage, message })}\n\n`);
    };
    const sendResult = (payloadObj) => {
      if (wantsStream) {
        ensureSseStarted();
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify({ type: "result", ...payloadObj })}\n\n`);
          res.end();
        }
        return;
      }
      res.json(payloadObj);
    };
    const sendError = (statusCode, payloadObj, retryAfterSeconds) => {
      if (wantsStream && sseStarted) {
        if (!res.writableEnded) {
          res.write(
            `data: ${JSON.stringify({
              type: "error",
              status: statusCode,
              ...payloadObj,
              ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
            })}\n\n`
          );
          res.end();
        }
        return;
      }
      if (retryAfterSeconds) {
        res.set("Retry-After", String(retryAfterSeconds));
      }
      res.status(statusCode).json({
        ...payloadObj,
        ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
      });
    };

    try {
      // Cost-first model chain for sleep screenshot extraction:
      // 1. Cheapest model first (gemini-3.1-flash-lite)
      // 2. Mid-tier Flash fallback (gemini-3.6-flash)
      // 3. Strongest model last (configured GEMINI_MODEL / gemini-4-hydrogen)
      const configuredStrongModel = normalizeGeminiModel(env.GEMINI_MODEL || PRIMARY_MODEL);
      const sleepModelChain = Array.from(
        new Set([FALLBACK_MODEL, MID_TIER_SLEEP_MODEL, configuredStrongModel, DEFAULT_MODEL])
      );
      const unavailableModels = new Set();

      // Step 1: Fast lightweight date pre-scan when we already have known dates
      // so screenshots for an already-scanned date skip full heavy extraction.
      if (existingDatesSet.size > 0 && !forceRescan) {
        const dateCheckModel = sleepModelChain[0];
        emitProgress("date_prescan", `กำลังสแกนหาวันที่ในภาพก่อน (${dateCheckModel})...`);
        const dateCheckPrompt = [
          "You are a fast date detector for sleep tracking screenshots (Huawei Health or other health apps).",
          `Reference local date: ${defaultDate}. If the screenshot shows only day/month without a year (e.g. 'จ. 23 พ.ย.', '11/23', 'Nov 23'), infer the year from this reference date.`,
          "Read ONLY:",
          "1. isSleepScreenshot: true if this image shows sleep data/statistics, false if it is an unrelated photo/document.",
          "2. date: the report / wake-up date in strict YYYY-MM-DD format (or \"\" if no date is visible).",
          "3. dateLabel: the exact date text printed in the header (e.g. 'จ. 23 พ.ย.').",
        ].join("\n");

        try {
          const datePayload = await resolvedGenerateContent(
            {
              contents: [
                {
                  role: "user",
                  parts: [
                    { inlineData: { mimeType, data: imageBase64 } },
                    { text: dateCheckPrompt },
                  ],
                },
              ],
              generationConfig: {
                responseMimeType: "application/json",
                responseSchema: SLEEP_DATE_DETECT_RESPONSE_SCHEMA,
                maxOutputTokens: 256,
              },
              thinkingLevel: "LOW",
            },
            { env: { ...env, GEMINI_MODEL: dateCheckModel }, model: dateCheckModel }
          );
          const { parsed: dateParsed, rawText: dateRawText } = parseGeminiJsonPayload(datePayload);
          const dateCheckTokens =
            datePayload?.usageMetadata?.totalTokenCount ??
            estimateFallbackTokens(dateCheckPrompt.length + 600, dateRawText.length);
          recordTokenUsage(req.userId, dateCheckTokens);

          if (dateParsed.isSleepScreenshot === false) {
            return sendError(422, {
              code: "NOT_A_SLEEP_IMAGE",
              error:
                "ไม่พบข้อมูลสถิติการนอนที่ตรงตามมาตรฐาน Huawei Health ในภาพนี้ กรุณาอัปโหลดภาพหน้าจอสรุปการนอนที่มีตัวเลขชัดเจนครับ",
            });
          }

          const detectedDate =
            typeof dateParsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateParsed.date.trim())
              ? dateParsed.date.trim()
              : null;

          if (detectedDate && existingDatesSet.has(detectedDate)) {
            return sendResult({
              ok: true,
              skippedDuplicate: true,
              duplicateDate: detectedDate,
              dateLabel: toCleanStringOrNull(dateParsed.dateLabel, 60) ?? detectedDate,
              model: dateCheckModel,
            });
          }
        } catch (dateErr) {
          const dateClassified = classifyGeminiError(dateErr);
          if (
            dateClassified.code === "API_KEY_INVALID" ||
            dateClassified.code === "PERMISSION_DENIED" ||
            dateClassified.code === "LOCATION_NOT_SUPPORTED"
          ) {
            throw dateErr;
          }
          if (
            dateClassified.code === "RESOURCE_EXHAUSTED" ||
            dateClassified.code === "SERVICE_UNAVAILABLE"
          ) {
            unavailableModels.add(dateCheckModel);
          }
          console.warn(
            "[cozy-desk] /sleep/extract date pre-scan failed, proceeding to full extraction:",
            dateErr?.message || dateErr
          );
          emitProgress(
            "date_prescan_fallback",
            "ข้ามขั้นตรวจวันที่ล่วงหน้า กำลังสลับไปสแกนข้อมูลการนอนเต็มรูปแบบ..."
          );
        }
      }

      const fallbackPrompt = [
        extractPrompt,
        "",
        "Return ONLY a valid JSON object (no markdown fences) with keys:",
        "isSleepScreenshot (boolean), detectedLanguage, confidence ('high'|'medium'|'low'), scannableSections (string[]), skippedSections (string[]), date (YYYY-MM-DD), dateLabel, sourceApp, sleepScore, starRating, bedtime (HH:mm), wakeTime (HH:mm), deepMinutes, deepText, deepPercent, deepStatus, deepReference, lightMinutes, lightText, lightPercent, lightStatus, lightReference, remMinutes, remText, remPercent, remStatus, remReference, deepSleepContinuityScore, deepSleepContinuityStatus, deepSleepContinuityReference, awakeCount, awakeStatus, awakeReference, breathingQualityScore, breathingQualityStatus, breathingQualityReference.",
      ].join("\n");

      const candidateModels = sleepModelChain.filter((m) => !unavailableModels.has(m));
      if (candidateModels.length === 0) {
        candidateModels.push(sleepModelChain[sleepModelChain.length - 1]);
      }

      let payload;
      let parsed;
      let rawText;
      let usedModel = candidateModels[0];
      let primaryTokensRecorded = false;
      let lastAttemptErr = null;

      for (let idx = 0; idx < candidateModels.length; idx += 1) {
        const targetModel = candidateModels[idx];
        const isFirstAttempt = idx === 0;
        usedModel = targetModel;

        if (isFirstAttempt) {
          emitProgress(
            "extract_primary",
            `กำลังสแกนและสกัดข้อมูลการนอนด้วยโมเดลประหยัด (${targetModel})...`
          );
        } else {
          const prevModel = candidateModels[idx - 1];
          const prevClassified = lastAttemptErr ? classifyGeminiError(lastAttemptErr) : null;
          const stageKey = idx === 1 ? "extract_fallback" : "extract_tertiary";
          const reasonBusy =
            prevClassified?.code === "SERVICE_UNAVAILABLE" ||
            prevClassified?.code === "RESOURCE_EXHAUSTED";
          emitProgress(
            stageKey,
            reasonBusy
              ? `โมเดล ${prevModel} หนาแน่น กำลังสลับไปใช้โมเดลสำรอง (${targetModel})...`
              : `กำลังสลับไปใช้โมเดลสำรอง (${targetModel}) เพื่อสกัดข้อมูลใหม่...`
          );
          if (prevClassified?.code === "SERVICE_UNAVAILABLE" && !hasCustomGenerateContent) {
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        }

        try {
          payload = await resolvedGenerateContent(
            {
              contents: [
                {
                  role: "user",
                  parts: [
                    { inlineData: { mimeType, data: imageBase64 } },
                    { text: isFirstAttempt ? extractPrompt : fallbackPrompt },
                  ],
                },
              ],
              generationConfig: isFirstAttempt
                ? {
                    responseMimeType: "application/json",
                    responseSchema: SLEEP_EXTRACT_RESPONSE_SCHEMA,
                    maxOutputTokens: 2048,
                  }
                : {
                    responseMimeType: "application/json",
                    maxOutputTokens: 2048,
                  },
              thinkingLevel: "LOW",
            },
            { env: { ...env, GEMINI_MODEL: targetModel }, model: targetModel }
          );
          if (payload?.usageMetadata?.totalTokenCount) {
            recordTokenUsage(req.userId, payload.usageMetadata.totalTokenCount);
            primaryTokensRecorded = true;
          } else {
            primaryTokensRecorded = false;
          }
          ({ parsed, rawText } = parseGeminiJsonPayload(payload));
          lastAttemptErr = null;
          break;
        } catch (attemptErr) {
          lastAttemptErr = attemptErr;
          const attemptClassified = classifyGeminiError(attemptErr);
          const isFatalError =
            attemptClassified.code === "API_KEY_INVALID" ||
            attemptClassified.code === "PERMISSION_DENIED" ||
            attemptClassified.code === "LOCATION_NOT_SUPPORTED" ||
            attemptClassified.code === "TIMEOUT";
          if (isFatalError || idx === candidateModels.length - 1) {
            throw attemptErr;
          }
          console.warn(
            `[cozy-desk] /sleep/extract attempt (${targetModel}) failed, retrying with next model (${candidateModels[idx + 1]}):`,
            attemptErr?.message || attemptErr
          );
        }
      }

      emitProgress(
        "sanitizing",
        `AI อ่านภาพเสร็จแล้ว (${usedModel}) กำลังจัดโครงสร้างข้อมูลมาตรฐาน Huawei Health...`
      );

      const numOrNull = (v) => {
        const n = toFiniteNumberOrNull(v);
        return n !== null && n >= 0 ? n : null;
      };
      const extractedDate =
        typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date.trim())
          ? parsed.date.trim()
          : defaultDate;

      const sourceApp = toCleanStringOrNull(parsed.sourceApp, 80) ?? "Health App";

      const baseExtracted = {
        id: `sleep_${extractedDate}`,
        date: extractedDate,
        dateLabel: toCleanStringOrNull(parsed.dateLabel, 60) ?? extractedDate,
        sourceApp,
        userLabel: null,
        sleepScore: numOrNull(parsed.sleepScore),
        bedtime: toCleanStringOrNull(parsed.bedtime, 20),
        wakeTime: toCleanStringOrNull(parsed.wakeTime, 20),
        stages: {
          deep: {
            minutes: numOrNull(parsed.deepMinutes),
            durationText: toCleanStringOrNull(parsed.deepText, 80),
            percent: numOrNull(parsed.deepPercent),
            status: toCleanStringOrNull(parsed.deepStatus, 40),
            referenceRange: toCleanStringOrNull(parsed.deepReference, 60),
          },
          light: {
            minutes: numOrNull(parsed.lightMinutes),
            durationText: toCleanStringOrNull(parsed.lightText, 80),
            percent: numOrNull(parsed.lightPercent),
            status: toCleanStringOrNull(parsed.lightStatus, 40),
            referenceRange: toCleanStringOrNull(parsed.lightReference, 60),
          },
          rem: {
            minutes: numOrNull(parsed.remMinutes),
            durationText: toCleanStringOrNull(parsed.remText, 80),
            percent: numOrNull(parsed.remPercent),
            status: toCleanStringOrNull(parsed.remStatus, 40),
            referenceRange: toCleanStringOrNull(parsed.remReference, 60),
          },
        },
        deepSleepContinuityScore: numOrNull(parsed.deepSleepContinuityScore),
        deepSleepContinuityStatus: toCleanStringOrNull(parsed.deepSleepContinuityStatus, 40),
        deepSleepContinuityReference: toCleanStringOrNull(parsed.deepSleepContinuityReference, 60),
        awakeCount: numOrNull(parsed.awakeCount),
        awakeStatus: toCleanStringOrNull(parsed.awakeStatus, 40),
        awakeReference: toCleanStringOrNull(parsed.awakeReference, 60),
        breathingQualityScore: numOrNull(parsed.breathingQualityScore),
        breathingQualityStatus: toCleanStringOrNull(parsed.breathingQualityStatus, 40),
        breathingQualityReference: toCleanStringOrNull(parsed.breathingQualityReference, 60),
        previousDayStressScore: null,
        appInsights: [],
        appRecommendation: null,
        scanSummary: {
          isSleepScreenshot: parsed.isSleepScreenshot !== false,
          detectedApp: sourceApp,
          detectedLanguage: toCleanStringOrNull(parsed.detectedLanguage, 24) ?? "unknown",
          scannableSections: Array.isArray(parsed.scannableSections) ? parsed.scannableSections : [],
          skippedSections: Array.isArray(parsed.skippedSections) ? parsed.skippedSections : [],
          confidence: toCleanStringOrNull(parsed.confidence, 20),
        },
      };

      if (!primaryTokensRecorded) {
        const usedTokens =
          payload?.usageMetadata?.totalTokenCount ??
          estimateFallbackTokens(extractPrompt.length + 1200, rawText.length);
        recordTokenUsage(req.userId, usedTokens);
      }

      const standardFieldsFound = countStandardHuaweiFields(baseExtracted);
      if (parsed.isSleepScreenshot === false && standardFieldsFound === 0) {
        return sendError(422, {
          code: "NOT_A_SLEEP_IMAGE",
          error:
            "ไม่พบข้อมูลสถิติการนอนที่ตรงตามมาตรฐาน Huawei Health ในภาพนี้ กรุณาอัปโหลดภาพหน้าจอสรุปการนอนที่มีตัวเลขชัดเจนครับ",
        });
      }

      const starHint = numOrNull(parsed.starRating);
      baseExtracted.rawInfographic = buildRawSleepInfographic(baseExtracted, starHint);

      const record = sanitizeSleepRecord(baseExtracted, defaultDate);

      sendResult({ ok: true, record, model: usedModel });
    } catch (err) {
      console.error("[cozy-desk] /sleep/extract failed:", err);
      if (req.cozyAiClaim?.refs && typeof releaseGeminiChatUsage === "function") {
        releaseGeminiChatUsage(req.cozyAiClaim).catch(() => {});
      }
      const classified = classifyGeminiError(err);
      const cooldownSeconds = recordCharacterError(
        req.userId,
        "mina",
        classified.code,
        classified.message,
        {
          retryAfterSeconds: err?.retryAfterSeconds,
          quotaWindow: err?.quotaWindow,
        }
      );
      const retryAfterSeconds =
        classified.status === 429
          ? (typeof err?.retryAfterSeconds === "number" && err.retryAfterSeconds > 0
              ? err.retryAfterSeconds
              : cooldownSeconds)
          : undefined;
      const detail = err instanceof Error ? err.message.slice(0, 220) : undefined;
      sendError(
        classified.status,
        {
          error: classified.message,
          code: classified.code,
          detail,
        },
        retryAfterSeconds
      );
    } finally {
      endCharacterTask(req.userId, "mina");
    }
  });

  router.post("/sleep/analyze", requireCozyAiAccess, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    if (!body.targetRecord || typeof body.targetRecord !== "object") {
      return res.status(400).json({ error: "กรุณาเลือกข้อมูลการนอนที่ต้องการวิเคราะห์" });
    }

    const allowance = checkCharacterAllowance(req.userId, "mina", env);
    if (!allowance.allowed) {
      if (allowance.retryAfterSeconds) {
        res.set("Retry-After", String(allowance.retryAfterSeconds));
      }
      return res.status(allowance.status).json({
        error: allowance.message,
        code: allowance.code,
        retryAfterSeconds: allowance.retryAfterSeconds,
      });
    }

    const target = sanitizeSleepRecord(body.targetRecord);
    const history = Array.isArray(body.historyRecords)
      ? body.historyRecords
          .slice(0, 14)
          .map((r) => sanitizeSleepRecord(r))
          .filter((r) => r.id !== target.id)
      : [];

    const analyzePrompt = [
      "คุณคือผู้เชี่ยวชาญด้านเวชศาสตร์การนอนหลับและโค้ชสุขภาพประจำบ้าน Cozy Desk ที่อบอุ่นและวิเคราะห์เชิงลึกจากข้อมูลจริง",
      "จงวิเคราะห์ข้อมูลการนอนมาตรฐาน Huawei Health ในรูปแบบ JSON ด้านล่างเป็นภาษาไทยที่อ่านง่าย ตรงจุด และอ้างอิงเฉพาะตัวเลขที่มีจริง (ค่าที่เป็น null คือไม่มีข้อมูลในภาพ ห้ามเดา):",
      JSON.stringify({ ...target, aiAnalysis: undefined }, null, 2),
      history.length > 0
        ? `\nประวัติการนอนวันอื่นๆ ย้อนหลัง (${history.length} วัน):\n${JSON.stringify(history, null, 2)}`
        : "",
    ].join("\n");

    beginCharacterTask(req.userId, "mina", "วิเคราะห์ข้อมูลการนอน");

    try {
      const parseAnalyzePayload = (resp) => {
        const text = (
          resp?.text ||
          resp?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ||
          ""
        )
          .trim()
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();
        if (!text) throw new Error("โมเดลส่งผลวิเคราะห์กลับมาว่างเปล่า");
        return { parsed: JSON.parse(text), rawText: text };
      };

      let payload;
      let parsed;
      let rawText;
      const primaryModel = normalizeGeminiModel(env.GEMINI_MODEL || PRIMARY_MODEL);
      let usedModel = primaryModel;
      let analyzeTokensRecorded = false;
      try {
        payload = await resolvedGenerateContent(
          {
            contents: [{ role: "user", parts: [{ text: analyzePrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: SLEEP_ANALYZE_RESPONSE_SCHEMA,
              maxOutputTokens: 1500,
            },
            thinkingLevel: "LOW",
          },
          { env, model: primaryModel }
        );
        if (payload?.usageMetadata?.totalTokenCount) {
          recordTokenUsage(req.userId, payload.usageMetadata.totalTokenCount);
          analyzeTokensRecorded = true;
        }
        ({ parsed, rawText } = parseAnalyzePayload(payload));
      } catch (primaryErr) {
        if (shouldSkipFallbackRetry(primaryErr)) {
          throw primaryErr;
        }
        const fallbackModel =
          primaryModel === FALLBACK_MODEL ? DEFAULT_MODEL : FALLBACK_MODEL;
        usedModel = fallbackModel;
        payload = await resolvedGenerateContent(
          {
            contents: [{ role: "user", parts: [{ text: analyzePrompt }] }],
            generationConfig: {
              responseMimeType: "application/json",
              maxOutputTokens: 1500,
            },
            thinkingLevel: "LOW",
          },
          { env: { ...env, GEMINI_MODEL: fallbackModel }, model: fallbackModel }
        );
        analyzeTokensRecorded = false;
        ({ parsed, rawText } = parseAnalyzePayload(payload));
      }

      const analysis = {
        summary: toCleanStringOrNull(parsed.summary, 1200) ?? "วิเคราะห์ข้อมูลการนอนเรียบร้อยแล้ว",
        strengths: Array.isArray(parsed.strengths)
          ? parsed.strengths.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        concerns: Array.isArray(parsed.concerns)
          ? parsed.concerns.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        circadianNote: toCleanStringOrNull(parsed.circadianNote, 500) ?? "",
        actionableTips: Array.isArray(parsed.actionableTips)
          ? parsed.actionableTips.map((s) => toCleanStringOrNull(s, 300)).filter(Boolean).slice(0, 6)
          : [],
        analyzedAt: new Date().toISOString(),
        model: usedModel,
      };
      if (!analyzeTokensRecorded) {
        const usedTokens =
          payload?.usageMetadata?.totalTokenCount ??
          estimateFallbackTokens(analyzePrompt.length, rawText.length);
        recordTokenUsage(req.userId, usedTokens);
      }
      res.json({ ok: true, analysis });
    } catch (err) {
      console.error("[cozy-desk] /sleep/analyze failed:", err);
      const classified = classifyGeminiError(err);
      recordCharacterError(req.userId, "mina", classified.code, classified.message);
      const detail = err instanceof Error ? err.message.slice(0, 220) : undefined;
      res.status(classified.status).json({ error: classified.message, code: classified.code, detail });
    } finally {
      endCharacterTask(req.userId, "mina");
    }
  });
}

module.exports = { registerCozySleepRoutes };
