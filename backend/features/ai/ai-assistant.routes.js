const {
  PRIMARY_MODEL,
  FALLBACK_MODEL,
  summarizeTaskLabel,
  beginCharacterTask,
  endCharacterTask,
  recordCharacterError,
  recordTokenUsage,
  estimateFallbackTokens,
  checkCharacterAllowance,
} = require("../cozy-desk/cozy-desk-state.js");
const { DEFAULT_MODEL, normalizeGeminiModel } = require("../../shared/ai/gemini-api.js");
const { formatSleepLogsContext, buildDeterministicSleepSummary } = require("../cozy-desk/cozy-desk-sleep.js");
const {
  classifyGeminiError,
  resolveRealtimeClockContext,
  formatRealtimeClockPromptBlock,
  buildMinaSystemInstruction,
} = require("./ai-prompts.js");
const { isValidFirestoreDocId } = require("../../shared/security/validation.js");
const { MINA_TOOL_DECLARATIONS } = require("./mina-tools.js");
const { redactSensitiveOutput, isValidIsoDate } = require("./mina-tool-security.js");
const { buildDailyVisualOverview } = require("../activity/python-visual-renderer.js");

function registerCozyAssistantRoutes(router, {
  assistantPrivateNotesCol,
  sleepLogsCol,
  cozyGoogleOAuth,
  cozySleepReadLimiter,
  cozyMutationLimiter,
  cozyAiLimiter,
  requireMinaLocalhostOnly,
  resolvedGenerateContent,
  createToolExecutor,
  renderVisualSvg,
  matchKnowledge,
  matchMinaProductKnowledge,
  shouldSkipFallbackRetry,
  env,
}) {
  const ALLOWED_PRIVATE_NOTE_CATEGORIES = new Set(["profile", "preference", "work", "general"]);

  function sanitizeAssistantPrivateNote(raw) {
    const nowIso = new Date().toISOString();
    const rawId = typeof raw?.id === "string" ? raw.id.trim() : "";
    const id =
      rawId && isValidFirestoreDocId(rawId, 100)
        ? rawId
        : `pnote_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const title = String(raw?.title ?? "").trim().slice(0, 120);
    const content = String(raw?.content ?? "").trim().slice(0, 4000);
    const rawCat = typeof raw?.category === "string" ? raw.category.trim() : "general";
    const category = ALLOWED_PRIVATE_NOTE_CATEGORIES.has(rawCat) ? rawCat : "general";
    const pinned = Boolean(raw?.pinned);
    const includeInAiContext = Boolean(raw?.includeInAiContext);
    const createdAt =
      typeof raw?.createdAt === "string" && raw.createdAt.trim()
        ? raw.createdAt.trim().slice(0, 64)
        : nowIso;
    const updatedAt =
      typeof raw?.updatedAt === "string" && raw.updatedAt.trim()
        ? raw.updatedAt.trim().slice(0, 64)
        : nowIso;
    return {
      id,
      title: title || "บันทึกไม่มีชื่อ",
      content,
      category,
      pinned,
      includeInAiContext,
      createdAt,
      updatedAt,
    };
  }

  function sortPrivateNotes(notes) {
    return [...notes].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });
  }

  async function readAssistantPrivateNotes(userId) {
    const col = assistantPrivateNotesCol(userId);
    const query = typeof col.limit === "function" ? col.limit(100) : col;
    const snap = await query.get();
    return sortPrivateNotes(
      snap.docs.map((doc) => sanitizeAssistantPrivateNote({ ...doc.data(), id: doc.id }))
    );
  }

  router.get("/assistant/private-notes", cozySleepReadLimiter, async (req, res) => {
    try {
      const notes = await readAssistantPrivateNotes(req.userId);
      res.json({ ok: true, notes });
    } catch (err) {
      console.error("[cozy-desk] Failed to read assistant private notes:", err);
      res.status(500).json({ error: "ไม่สามารถอ่านสมุดบันทึกส่วนตัวได้" });
    }
  });

  router.post("/assistant/private-notes", cozyMutationLimiter, async (req, res) => {
    try {
      const body = req.body ?? {};
      if (!body.note || typeof body.note !== "object") {
        return res.status(400).json({ error: "ข้อมูลบันทึกส่วนตัวไม่ถูกต้อง" });
      }
      if (
        body.note.id !== undefined &&
        body.note.id !== null &&
        String(body.note.id).trim() !== "" &&
        !isValidFirestoreDocId(String(body.note.id).trim(), 100)
      ) {
        return res.status(400).json({ error: "รหัสบันทึกส่วนตัวไม่ถูกต้อง" });
      }
      const rawTitle = String(body.note.title ?? "").trim();
      const rawContent = String(body.note.content ?? "").trim();
      if (!rawTitle && !rawContent) {
        return res.status(400).json({ error: "กรุณากรอกหัวข้อหรือเนื้อหาบันทึกก่อนบันทึกครับ" });
      }
      const cleanNote = sanitizeAssistantPrivateNote({
        ...body.note,
        updatedAt: new Date().toISOString(),
      });
      await assistantPrivateNotesCol(req.userId).doc(cleanNote.id).set(cleanNote, { merge: true });
      const notes = await readAssistantPrivateNotes(req.userId);
      res.json({ ok: true, note: cleanNote, notes });
    } catch (err) {
      console.error("[cozy-desk] Failed to save assistant private note:", err);
      res.status(500).json({ error: "ไม่สามารถบันทึกข้อมูลลงสมุดบันทึกส่วนตัวได้" });
    }
  });

  router.delete("/assistant/private-notes/:id", cozyMutationLimiter, async (req, res) => {
    try {
      const targetId = String(req.params.id || "").trim();
      if (!isValidFirestoreDocId(targetId, 100)) {
        return res.status(400).json({ error: "รหัสบันทึกส่วนตัวไม่ถูกต้อง" });
      }
      await assistantPrivateNotesCol(req.userId).doc(targetId).delete();
      const notes = await readAssistantPrivateNotes(req.userId);
      res.json({ ok: true, notes });
    } catch (err) {
      console.error("[cozy-desk] Failed to delete assistant private note:", err);
      res.status(500).json({ error: "ไม่สามารถลบบันทึกส่วนตัวได้" });
    }
  });

  function sanitizeIncomingMessages(rawMessages) {
    const filtered = (Array.isArray(rawMessages) ? rawMessages : [])
      .filter(
        (m) =>
          Boolean(m) &&
          (m.role === "user" || m.role === "assistant") &&
          typeof m.content === "string" &&
          m.content.trim().length > 0
      )
      .slice(-20);

    const sanitized = [];
    for (const m of filtered) {
      const role = m.role === "assistant" ? "model" : "user";
      const text = m.content.trim().slice(0, 6000);
      const prev = sanitized[sanitized.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text = `${prev.parts[0].text}\n\n${text}`.slice(0, 8000);
      } else {
        sanitized.push({ role, parts: [{ text }] });
      }
    }
    return sanitized;
  }

  router.post("/assistant/chat", requireMinaLocalhostOnly, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    const mode = body.mode === "brainstorm" || body.mode === "draft" ? body.mode : "qa";
    const clockContext = resolveRealtimeClockContext(
      {
        localDate: body.localDate,
        localTime: body.localTime,
        localTimeSeconds: body.localTimeSeconds,
        timeZone: body.timeZone,
        utcOffsetMinutes: body.utcOffsetMinutes,
      },
      body.localDate
    );
    const timeOfDay =
      body.timeOfDay === "morning" || body.timeOfDay === "afternoon" || body.timeOfDay === "evening"
        ? body.timeOfDay
        : clockContext.realTimeOfDay;
    const localDate = clockContext.localDate;
    const sanitizedMessages = sanitizeIncomingMessages(body.messages);

    if (sanitizedMessages.length === 0 || sanitizedMessages[sanitizedMessages.length - 1].role !== "user") {
      return res.status(400).json({ error: "กรุณาพิมพ์ข้อความก่อนส่งให้ผู้ช่วย AI ครับ" });
    }

    const latestPrompt = sanitizedMessages[sanitizedMessages.length - 1].parts[0].text;

    // Shared MR.Zettascale keyword detection: answer T.i.M.E.S. product questions
    // deterministically before enforcing Gemini quota or calling Gemini.
    const knowledgeMatch = matchMinaProductKnowledge(latestPrompt, matchKnowledge);
    if (knowledgeMatch) {
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("Connection", "keep-alive");
      res.flushHeaders?.();
      res.write(
        `data: ${JSON.stringify({
          type: "meta",
          source: "knowledge",
          ...(knowledgeMatch.question ? { matchedQuestion: knowledgeMatch.question } : {}),
        })}\n\n`
      );
      res.write(`data: ${JSON.stringify({ type: "chunk", text: knowledgeMatch.answer })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "usage", tokensUsed: 0 })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
      return res.end();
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

    beginCharacterTask(req.userId, "mina", summarizeTaskLabel(latestPrompt, "ตอบคำถามช่วยงาน"));

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    try {
      const focusedScreenDate = isValidIsoDate(body.screenContext?.focusedDate)
        ? body.screenContext.focusedDate.trim()
        : localDate;
      const systemInstruction = buildMinaSystemInstruction(
        mode,
        timeOfDay,
        localDate,
        body.tasksContext,
        body.sleepLogsContext,
        body.screenContext,
        clockContext,
        body.privateNotesContext
      );

      const rawGoogleTokenHeader = req.get?.("x-google-access-token");
      const fallbackGoogleAccessToken =
        typeof rawGoogleTokenHeader === "string" && rawGoogleTokenHeader.trim()
          ? rawGoogleTokenHeader.trim()
          : null;

      const toolExecutor = createToolExecutor({
        userId: req.userId,
        localDate: focusedScreenDate,
        cozyGoogleOAuth,
        fallbackGoogleAccessToken,
        getSleepLogsCol: sleepLogsCol,
      });

      const MAX_TOOL_ROUNDS = 3;
      const MAX_TOOL_CALLS = 6;
      const conversationContents = sanitizedMessages.map((m) => ({
        role: m.role,
        parts: m.parts.map((p) => ({ ...p })),
      }));

      let totalToolCalls = 0;
      let totalTokensFromApi = 0;
      let hasApiTokenCount = false;
      let emittedText = "";
      const collectedToolResults = {};
      let visualTargetDate = focusedScreenDate;
      let shouldAttachDailyVisual = false;
      const VISUAL_TRIGGER_TOOLS = new Set([
        "get_calendar_events",
        "get_free_slots",
        "get_reminders",
      ]);

      for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
        const allowToolsThisRound = round < MAX_TOOL_ROUNDS && totalToolCalls < MAX_TOOL_CALLS;
        const payload = await resolvedGenerateContent(
          {
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents: conversationContents,
            ...(allowToolsThisRound
              ? { tools: [{ functionDeclarations: MINA_TOOL_DECLARATIONS }] }
              : {}),
            generationConfig: { maxOutputTokens: 2048 },
            thinkingLevel: "LOW",
          },
          { env }
        );

        if (typeof payload?.usageMetadata?.totalTokenCount === "number") {
          totalTokensFromApi += payload.usageMetadata.totalTokenCount;
          hasApiTokenCount = true;
        }

        const parts = payload?.candidates?.[0]?.content?.parts || [];
        const functionCalls = [];
        for (const part of parts) {
          if (part?.functionCall && typeof part.functionCall.name === "string") {
            functionCalls.push(part.functionCall);
          }
        }
        if (functionCalls.length === 0 && Array.isArray(payload?.functionCalls)) {
          for (const fc of payload.functionCalls) {
            if (fc && typeof fc.name === "string") {
              functionCalls.push(fc);
            }
          }
        }

        if (functionCalls.length > 0 && allowToolsThisRound) {
          const callsToRun = functionCalls.slice(0, MAX_TOOL_CALLS - totalToolCalls);
          const modelParts = parts.length > 0
            ? parts
            : callsToRun.map((fc) => ({ functionCall: { name: fc.name, args: fc.args || {} } }));
          conversationContents.push({ role: "model", parts: modelParts });

          const responseParts = [];
          for (const fc of callsToRun) {
            totalToolCalls += 1;
            const statusLabel = toolExecutor.getStatusLabel(fc.name);
            res.write(
              `data: ${JSON.stringify({ type: "tool_status", tool: fc.name, label: statusLabel })}\n\n`
            );
            const rawResult = await toolExecutor.executeTool(fc.name, fc.args || {});
            let resultForModel = rawResult;
            if (rawResult && typeof rawResult === "object" && rawResult._speakerAction) {
              const { _speakerAction, ...cleanResult } = rawResult;
              resultForModel = cleanResult;
              res.write(
                `data: ${JSON.stringify({ type: "music_action", action: _speakerAction })}\n\n`
              );
            }
            if (VISUAL_TRIGGER_TOOLS.has(fc.name)) {
              shouldAttachDailyVisual = true;
              collectedToolResults[fc.name] = resultForModel;
              const argDate = fc.args?.date || fc.args?.startDate;
              if (isValidIsoDate(argDate)) {
                visualTargetDate = argDate;
              }
            }
            responseParts.push({
              functionResponse: {
                name: fc.name,
                response: { result: resultForModel },
              },
            });
          }
          conversationContents.push({ role: "user", parts: responseParts });
          continue;
        }

        for (const part of parts) {
          if (typeof part.text === "string" && !part.thought) {
            emittedText += part.text;
          }
        }
        break;
      }

      // Layer 5 Security: always redact any leaked secrets or internal paths before SSE output
      const safeOutput = redactSensitiveOutput(emittedText, env);

      if (safeOutput.trim()) {
        res.write(`data: ${JSON.stringify({ type: "chunk", text: safeOutput })}\n\n`);
      }

      // Attach a Python-rendered static SVG daily overview for the user whenever schedule/reminder/task tools ran
      if (shouldAttachDailyVisual) {
        try {
          const visual = await buildDailyVisualOverview({
            toolExecutor,
            date: visualTargetDate,
            collectedResults: collectedToolResults,
            env,
            renderSvg: renderVisualSvg,
          });
          res.write(
            `data: ${JSON.stringify({
              type: "visual_overview",
              date: visual.date,
              title: visual.title,
              svg: visual.svg,
            })}\n\n`
          );
        } catch (visualErr) {
          console.warn("[cozy-desk] Python visual overview skipped:", visualErr?.message || visualErr);
        }
      }

      const inputChars =
        systemInstruction.length + sanitizedMessages.reduce((acc, m) => acc + m.parts[0].text.length, 0);
      const usedTokens = hasApiTokenCount
        ? totalTokensFromApi
        : estimateFallbackTokens(inputChars, safeOutput.length);
      recordTokenUsage(req.userId, usedTokens);

      res.write(`data: ${JSON.stringify({ type: "usage", tokensUsed: usedTokens })}\n\n`);
      res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
    } catch (err) {
      const classified = classifyGeminiError(err);
      recordCharacterError(req.userId, "mina", classified.code, classified.message);
      res.write(`data: ${JSON.stringify({ type: "error", error: classified.message })}\n\n`);
    } finally {
      endCharacterTask(req.userId, "mina");
      res.end();
    }
  });

  const rejectUnsupportedTaskAssistants = (req, res, next) => {
    const requested = req.body?.assistantId;
    if (requested && requested !== "mina") {
      return res.status(400).json({
        code: "ASSISTANT_DELEGATION_DISABLED",
        error: "รองรับการสั่งงานผ่าน Google Tasks เฉพาะ MR. Zettascale เท่านั้นครับ",
      });
    }
    return next();
  };

  router.post("/assistant/execute-task", rejectUnsupportedTaskAssistants, requireMinaLocalhostOnly, cozyAiLimiter, async (req, res) => {
    const body = req.body ?? {};
    const assistantId = "mina";
    const rawTitle = typeof body.title === "string" ? body.title.trim().slice(0, 200) : "";
    if (!rawTitle) {
      return res.status(400).json({ error: "กรุณาระบุชื่องานที่ต้องการให้ผู้ช่วย AI ทำครับ" });
    }

    const isSleepSummaryTask = body.taskType === "sleep_summary" || body.taskType === "sleep_analysis";
    const hasDeterministicSleepFallback =
      isSleepSummaryTask && Array.isArray(body.sleepLogsContext) && body.sleepLogsContext.length > 0;

    const allowance = checkCharacterAllowance(req.userId, assistantId, env);
    if (!allowance.allowed && !hasDeterministicSleepFallback) {
      if (allowance.retryAfterSeconds) {
        res.set("Retry-After", String(allowance.retryAfterSeconds));
      }
      return res.status(allowance.status).json({
        error: allowance.message,
        code: allowance.code,
        retryAfterSeconds: allowance.retryAfterSeconds,
      });
    }

    const rawNotes = typeof body.notes === "string" ? body.notes.trim().slice(0, 3000) : "";
    const dueDate = typeof body.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate.trim()) ? body.dueDate.trim() : "";
    const scheduledTime = typeof body.scheduledTime === "string" && /^\d{2}:\d{2}$/.test(body.scheduledTime.trim()) ? body.scheduledTime.trim() : "";
    const taskClockContext = resolveRealtimeClockContext(
      {
        localDate: body.localDate,
        localTime: body.localTime,
        localTimeSeconds: body.localTimeSeconds,
        timeZone: body.timeZone,
        utcOffsetMinutes: body.utcOffsetMinutes,
      },
      body.localDate
    );
    const refineInstruction = typeof body.refineInstruction === "string" ? body.refineInstruction.trim().slice(0, 600) : "";
    const previousSummary = typeof body.previousSummary === "string" ? body.previousSummary.trim().slice(0, 2000) : "";

    const personaHeader =
      'คุณคือ "MR. Zettascale" ผู้ช่วย AI ประจำห้องทำงานในบ้าน Cozy Desk — เวลาคุยปกติให้ใช้คำว่า "ผม" และ "คุณ" เพื่อเลี่ยงการพูดชื่อเต็มที่ยาว แต่หากถูกถามชื่อให้ตอบ "MR. Zettascale" ตามปกติ';

    const sleepContextBlock =
      Array.isArray(body.sleepLogsContext) && body.sleepLogsContext.length > 0
        ? formatSleepLogsContext(body.sleepLogsContext)
        : "";

    const systemInstruction = [
      personaHeader,
      formatRealtimeClockPromptBlock(taskClockContext),
      isSleepSummaryTask
        ? [
            "ผู้ใช้ส่งข้อมูลบันทึกการนอนประจำวัน (.json) ทั้งหมดที่เก็บสะสมไว้มาให้คุณสรุปภาพรวมและส่งงานทางแชท",
            "กฎเหล็ก — ห้ามมีข้อมูลที่ไม่เกี่ยวข้องกับการนอนเด็ดขาด:",
            "- ห้ามกล่าวถึงความเครียด (แม้แต่คำว่า 'ค่าความเครียด: ไม่พบข้อมูล' ก็ห้ามใส่), ชื่อแอป (เช่น Huawei Health), ชื่อบัญชี, น้ำตาลในเลือด, อินซูลิน หรือบทวิเคราะห์/คำแนะนำสุขภาพ",
            "- ใช้เทมเพลต Markdown ต่อไปนี้ในการตอบเสมอ:",
            "สวัสดีครับคุณ ผมจัดเตรียมสรุปภาพรวมข้อมูลการนอนมาให้แล้วครับ ...",
            "---",
            "### 📊 ภาพรวมสถิติการนอนทั้งหมด",
            "* **จำนวนวันที่บันทึก:** ... วัน",
            "* **ช่วงวันที่:** ...",
            "* **คะแนนการนอน (Sleep Score):** ค่าเฉลี่ย / ต่ำสุด / สูงสุด",
            "* **ระยะเวลานอนรวม:** ค่าเฉลี่ย / ต่ำสุด / สูงสุด",
            "* **ช่วงเวลาเข้านอน – ตื่นนอน (โดยรวม):** ...",
            "* **สัดส่วนและระยะเวลาเฉลี่ยของคุณภาพการนอน:** หลับลึก (Deep Sleep), หลับตื้น (Light Sleep), REM Sleep",
            "* **ค่าตัวชี้วัดเสริม (ภาพรวม):** ความต่อเนื่องในการหลับลึก, คะแนนการหายใจ, จำนวนครั้งที่ตื่น",
            "---",
            "### 📅 รายการสรุปรายวัน",
            "**1. วัน...ที่ ...** (คะแนนการนอน, ระยะเวลานอน, ช่วงเวลาเข้านอน–ตื่นนอน, โครงสร้างการนอน 3 ระยะ, ตัวชี้วัดอื่น ๆ: ต่อเนื่องหลับลึก | คะแนนหายใจ | ตื่น ... ครั้ง)",
          ].join("\n")
        : 'ผู้ใช้ได้มอบหมายงานนี้เพื่อให้คุณลงมือทำและเขียน "สรุปผลงาน"',
      "- ตอบเป็นภาษาไทยที่สุภาพ กระชับ ชัดเจน อ่านง่าย และนำไปใช้ต่อได้จริงทันที",
      isSleepSummaryTask
        ? "- ความยาวไม่เกิน 3,400 ตัวอักษร และยึดตามตัวเลขจริงที่บันทึกไว้เท่านั้น"
        : "- ความยาวกระชับพอดีอ่าน (ประมาณ 4–14 บรรทัด หรือไม่เกิน 1,800 ตัวอักษร)",
      sleepContextBlock,
    ]
      .filter(Boolean)
      .join("\n\n");

    const userPrompt = [
      `ชื่องาน (Task): ${rawTitle}`,
      dueDate ? `กำหนดวันที่: ${dueDate}${scheduledTime ? ` เวลา ${scheduledTime} น.` : ""}` : "",
      rawNotes ? `คำสั่งและรายละเอียดจากผู้ใช้:\n${rawNotes}` : "",
      refineInstruction && previousSummary
        ? `ผลงานเดิม:\n${previousSummary}\n\nคำสั่งปรับแก้:\n${refineInstruction}`
        : refineInstruction
          ? `คำสั่งเพิ่มเติม:\n${refineInstruction}`
          : "",
    ]
      .filter(Boolean)
      .join("\n");

    beginCharacterTask(req.userId, assistantId, summarizeTaskLabel(rawTitle, "ทำงานตาม Task"));

    try {
      let payload = null;
      let fallbackSummary = null;
      if (!allowance.allowed && hasDeterministicSleepFallback) {
        fallbackSummary = buildDeterministicSleepSummary(body.sleepLogsContext);
      } else {
        try {
          payload = await resolvedGenerateContent(
            {
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents: [{ role: "user", parts: [{ text: userPrompt }] }],
              generationConfig: { maxOutputTokens: 2048 },
              thinkingLevel: "LOW",
            },
            { env }
          );
        } catch (primaryErr) {
          if (shouldSkipFallbackRetry(primaryErr)) {
            if (hasDeterministicSleepFallback) {
              fallbackSummary = buildDeterministicSleepSummary(body.sleepLogsContext);
            } else {
              throw primaryErr;
            }
          } else {
            console.warn(
              "[cozy-desk] /assistant/execute-task primary attempt failed, retrying with fallback model:",
              primaryErr?.message || primaryErr
            );
            const currentModel = normalizeGeminiModel(env.GEMINI_MODEL || PRIMARY_MODEL);
            const fallbackModel =
              currentModel === FALLBACK_MODEL ? DEFAULT_MODEL : FALLBACK_MODEL;
            try {
              payload = await resolvedGenerateContent(
                {
                  systemInstruction: { parts: [{ text: systemInstruction }] },
                  contents: [{ role: "user", parts: [{ text: userPrompt }] }],
                  generationConfig: { maxOutputTokens: 2048 },
                  thinkingLevel: "LOW",
                },
                { env: { ...env, GEMINI_MODEL: fallbackModel }, model: fallbackModel }
              );
            } catch (secondaryErr) {
              if (hasDeterministicSleepFallback) {
                console.warn(
                  "[cozy-desk] /assistant/execute-task using deterministic sleep summary fallback:",
                  secondaryErr?.message || secondaryErr
                );
                fallbackSummary = buildDeterministicSleepSummary(body.sleepLogsContext);
              } else {
                throw secondaryErr;
              }
            }
          }
        }
      }
      const text =
        fallbackSummary ??
        (payload?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "").trim();
      const summary = (text || "ดำเนินการตามรายการนี้เรียบร้อยแล้ว กรุณาตรวจสอบรายละเอียดได้เลยครับ").slice(
        0,
        isSleepSummaryTask ? 3600 : 2400
      );
      const usedTokens =
        fallbackSummary != null
          ? 0
          : payload?.usageMetadata?.totalTokenCount ??
            estimateFallbackTokens(systemInstruction.length + userPrompt.length, summary.length);
      if (usedTokens > 0) {
        recordTokenUsage(req.userId, usedTokens);
      }

      res.json({
        assistantId,
        summary,
        tokensUsed: usedTokens,
        completedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error("[cozy-desk] /assistant/execute-task failed:", err);
      const classified = classifyGeminiError(err);
      const detail = err instanceof Error ? err.message.slice(0, 220) : undefined;
      recordCharacterError(req.userId, assistantId, classified.code, classified.message);
      res.status(classified.status).json({ error: classified.message, code: classified.code, detail });
    } finally {
      endCharacterTask(req.userId, assistantId);
    }
  });
}

module.exports = { registerCozyAssistantRoutes };
