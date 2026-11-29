import { useCallback, useEffect, useRef, useState } from "react";
import {
  continueActivityAssistant,
  continueFreeConversation,
  createActivityTemplateDraft,
  getActivityAssistantStatus,
  fetchProductKnowledge,
} from "../api/activity-assistant-api.js";
import { activityDate, toDateInputValue, toTimeInputValue } from "../../../../shared/lib/date-utils.js";
import {
  getActivityAssistantConversationNode,
  getActivityAssistantKnowledgeFollowUps,
  getActivityAssistantRootQuestions,
} from "../config/activity-assistant-conversation-tree.js";
import { buildDailySummaryChat } from "../lib/daily-summary-chat.js";
import { createActivityPopupHandoff } from "../lib/activity-popup-handoff.js";
import {
  INITIAL_ASSISTANT_MESSAGE,
  useInitialAssistantChat,
  usePersistAssistantChat,
} from "../hooks/use-assistant-chat-storage.js";
import {
  assessAssistantDraftOverlap,
  buildAssistantScheduleContext,
  collectUserTags,
} from "../lib/activity-schedule-context.js";

import { formatScheduleOption, formatScheduleRange } from "../lib/schedule-format.js";
import { assistantSourceLabel } from "../lib/assistant-source-label.js";
import { validateGuidedActivity } from "../lib/guided-activity-validation.js";

function toAssistantInsightContext(insight) {
  if (!insight || typeof insight.type !== "string") return null;
  const metrics = (Array.isArray(insight.metrics) ? insight.metrics : [])
    .slice(0, 4)
    .filter((metric) => metric && typeof metric.key === "string" && Number.isInteger(metric.value))
    .map(({ key, value }) => ({ key, value }));
  return metrics.length ? { type: insight.type, metrics } : null;
}

function isBlockedScheduleStatus(status) {
  return status === "overlap-limit" || status === "same-start-time";
}

function describeScheduleConflict(schedule) {
  const conflicts = Array.isArray(schedule?.conflicts)
    ? schedule.conflicts
    : [];
  const labels = conflicts
    .slice(0, 3)
    .map((activity) => `${activity.title}${activity.locked ? " 🔒" : ""}`);
  const suffix =
    conflicts.length > 3 ? ` และอีก ${conflicts.length - 3} กิจกรรม` : "";
  const reason = schedule?.status === "same-start-time"
    ? `ห้ามมีกิจกรรมที่มีเวลาเริ่มพร้อมกัน${labels.length ? ` (ชนเวลาเริ่มกับ: ${labels.join(", ")}${suffix})` : ""}`
    : `ช่วงเวลาที่ร่างไว้มีงานซ้อนกันเกิน 3 รายการ${labels.length ? `: ${labels.join(", ")}${suffix}` : ""}`;
  return `${reason}\nเลือกช่วงเวลาใกล้เคียงด้านล่าง หรือหากต้องการตารางเวลาที่มีรายละเอียดซับซ้อนขึ้น แนะนำให้ไปใช้ Reminder Mode เพื่อช่วยแบ่งเบาภาระได้ครับ`;
}

function resolveGuidedDateInput(text, today = new Date()) {
  const value = text.trim();
  const offsets = { "วันนี้": 0, "พรุ่งนี้": 1, "มะรืน": 2, "มะรืนนี้": 2, "สัปดาห์หน้า": 7 };
  const daysFromNow = /^อีก\s*(\d{1,2})\s*วัน$/.exec(value);
  const offset = offsets[value] ?? (daysFromNow ? Number(daysFromNow[1]) : null);
  if (Number.isInteger(offset) && offset >= 0 && offset <= 31) {
    const date = new Date(today);
    date.setDate(date.getDate() + offset);
    return toDateInputValue(date);
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day ? value : "";
}

export function useActivityAssistantConversation({
  userId,
  open,
  closeOnEscape = true,
  clearTelegramOnReset = true,
  freeConversation = false,
  openFormOnGuidedStart = true,
  createTemplateDraft = createActivityTemplateDraft,
  continueFreeChat = continueFreeConversation,
  continuePlanningChat = continueActivityAssistant,
  onClose,
  categories,
  activities = [],
  activityTagMap = {},
  lockedActivities = {},
  assistantPreferences = {},
  assistantInsight = null,
  onOpenTelegramChat,
  onSendTelegramMessage,
  onClearTelegramMessages,
  onOpenActivityForm,
  onUpdateActivityForm,
  onConfirmActivityPlan,
  onUpdateActivityFromRail,
  onDeleteActivityFromRail,
  onOpenDailySummary,
  activityFormOpen = false,
  startActivityCreationRequest = 0,
  startDailySummaryRequest = 0,
}) {
  const initialChat = useInitialAssistantChat(userId);
  const [messages, setMessages] = useState(initialChat.messages);
  const [input, setInput] = useState("");
  const [chatStyle, setChatStyle] = useState(freeConversation ? "free" : "planning");
  const [pending, setPending] = useState(false);
  const [pendingSource, setPendingSource] = useState("");
  const [error, setError] = useState("");
  const [calendarFailure, setCalendarFailure] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [guidedActivity, setGuidedActivity] = useState(
    initialChat.guidedActivity,
  );
  const [conversationNodeId, setConversationNodeId] = useState(
    initialChat.conversationNodeId,
  );
  const [guidedConversationMode, setGuidedConversationMode] = useState(
    initialChat.guidedConversationMode,
  );
  const [railMode, setRailMode] = useState(initialChat.railMode);
  const [editingActivity, setEditingActivity] = useState(null);
  const [railSaving, setRailSaving] = useState(false);
  const railSaveInFlightRef = useRef(false);
  const [scheduleResolution, setScheduleResolution] = useState(null);
  const [now, setNow] = useState(Date.now());
  const bottomRef = useRef(null);
  const activeSessionRef = useRef({ open, userId, version: 0 });
  const conversationEpochRef = useRef(0);
  useEffect(() => {
    const version = activeSessionRef.current.version + 1;
    activeSessionRef.current = { open, userId, version };
    if (!open) {
      setPending(false);
      setPendingSource("");
    }
    return () => { activeSessionRef.current = { open: false, userId: null, version: version + 1 }; };
  }, [open, userId]);
  const isCurrentConversation = (version, epoch) =>
    activeSessionRef.current.open &&
    activeSessionRef.current.userId === userId &&
    activeSessionRef.current.version === version &&
    conversationEpochRef.current === epoch;
  const handledStartActivityCreationRequest = useRef(
    startActivityCreationRequest,
  );
  const handledStartDailySummaryRequest = useRef(startDailySummaryRequest);
  const runDailySummary = useCallback(async () => {
    if (!onOpenDailySummary || pending) return;
    const requestVersion = activeSessionRef.current.version;
    const requestEpoch = conversationEpochRef.current;
    const isCurrent = () =>
      activeSessionRef.current.open && activeSessionRef.current.userId === userId &&
      activeSessionRef.current.version === requestVersion && conversationEpochRef.current === requestEpoch;
    setMessages((current) => [
      ...current,
      { role: "user", text: "สรุปกิจกรรมวันนี้", source: "template", commandTone: "calendar" },
    ]);
    setPending(true);
    setPendingSource("template");
    setError("");
    setCalendarFailure(null);
    try {
      const summary = await onOpenDailySummary();
      if (!isCurrent()) return;
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: buildDailySummaryChat(summary),
          source: "template",
          commandTone: "calendar",
        },
      ]);
    } catch (requestError) {
      if (isCurrent()) setCalendarFailure({
        kind: requestError.code === "CALENDAR_REAUTH_REQUIRED" || /สิทธิ์|เชื่อม Google Calendar/.test(requestError.message || "") ? "reauth" : "unavailable",
        requestKind: "daily-summary",
      });
    } finally {
      if (isCurrent()) {
        setPending(false);
        setPendingSource("");
      }
    }
  }, [onOpenDailySummary, pending, userId]);
  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [open, messages, pending, error]);
  useEffect(() => {
    if (!open || !closeOnEscape) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose, closeOnEscape]);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getActivityAssistantStatus()
      .then((result) => { if (!cancelled) setAiStatus(result.aiChat); })
      .catch((requestError) => { if (!cancelled) setError(requestError.message); });
    return () => { cancelled = true; };
  }, [open, userId]);
  useEffect(() => {
    if (open) onOpenTelegramChat?.();
  }, [open, onOpenTelegramChat]);
  // Opening the assistant from an empty Activity Popup is a deliberate
  // create-activity intent, not a generic chat launch. Keep the chat history
  // intact, but add the same two normal chat turns that selecting the
  // "สร้างกิจกรรม" quick reply would have produced.
  useEffect(() => {
    if (
      !open ||
      !startActivityCreationRequest ||
      handledStartActivityCreationRequest.current ===
        startActivityCreationRequest
    )
      return;
    handledStartActivityCreationRequest.current = startActivityCreationRequest;
    const dateNode = getActivityAssistantConversationNode("activity.date");

    setError("");
    setInput("");
    setGuidedActivity({});
    setEditingActivity(null);
    setRailMode(false);
    setConversationNodeId("activity.date");
    setGuidedConversationMode("template");
    setMessages((current) => [
      ...current,
      { role: "user", text: "สร้างกิจกรรม", source: "template" },
      { role: "assistant", text: dateNode.prompt, source: "template" },
    ]);
  }, [open, startActivityCreationRequest]);
  // The left-side Summary button triggers this same conversation flow, so
  // both entry points create identical chat messages and deterministic data.
  useEffect(() => {
    if (
      !open ||
      !startDailySummaryRequest ||
      handledStartDailySummaryRequest.current === startDailySummaryRequest
    )
      return;
    handledStartDailySummaryRequest.current = startDailySummaryRequest;
    runDailySummary();
  }, [open, startDailySummaryRequest, runDailySummary]);
  useEffect(() => {
    if (!cooldownUntil || cooldownUntil <= Date.now()) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, [cooldownUntil]);
  usePersistAssistantChat({
    messages,
    conversationNodeId,
    guidedActivity,
    guidedConversationMode,
    railMode,
    userId,
  });
  const cooldownSeconds = Math.max(0, Math.ceil((cooldownUntil - now) / 1000));
  const cooldownLabel =
    cooldownSeconds > 0
      ? `${Math.floor(cooldownSeconds / 60)}:${String(cooldownSeconds % 60).padStart(2, "0")}`
      : "";
  const canUseGemini =
    aiStatus?.isDeveloper === true && aiStatus?.enabled === true;
  const aiRequestCount = messages.filter(
    (message) =>
      ["ai", "free-ai", "calendar"].includes(message.source) && message.role === "user",
  ).length;
  const reset = async () => {
    // One clear action owns every disposable transcript shown in this dialog.
    // Telegram's native app history is intentionally not touched; this clears
    // only the authenticated T.i.M.E.S. mirror and its notification cards.
    conversationEpochRef.current += 1;
    setPending(false);
    setPendingSource("");
    setMessages([INITIAL_ASSISTANT_MESSAGE]);
    setError("");
    setCalendarFailure(null);
    setInput("");
    setGuidedActivity(null);
    setEditingActivity(null);
    setRailMode(false);
    setConversationNodeId("home");
    setGuidedConversationMode("template");
    setScheduleResolution(null);
    if (!clearTelegramOnReset || !onClearTelegramMessages) return;
    setPending(true);
    setPendingSource("telegram");
    try {
      await onClearTelegramMessages();
    } catch (requestError) {
      setError(requestError.message || "ล้างประวัติ Telegram ในเว็บไม่สำเร็จ");
    } finally {
      setPending(false);
      setPendingSource("");
    }
  };
  const addMessages = (...newMessages) =>
    setMessages((current) => [...current, ...newMessages]);
  const describeDraftForReview = (draft) =>
    `ร่างกิจกรรม: ${draft.title}\n${draft.startLocal.slice(0, 10)} · ${formatScheduleRange(draft.startLocal, draft.endLocal)}${draft.endLocal.slice(0, 10) !== draft.startLocal.slice(0, 10) ? ` (สิ้นสุด ${draft.endLocal.slice(0, 10)})` : ""}\nตรวจรายละเอียดในฟอร์ม แล้วกดบันทึกเมื่อพร้อมครับ`;
  const openDraftForReview = (draft, values = {}) => {
    if (activityFormOpen) {
      if (!onUpdateActivityForm) throw new Error("ไม่สามารถส่งร่างไปยังฟอร์มกิจกรรมได้");
      onUpdateActivityForm({ values: { ...values, formDraft: draft }, changedField: "activityDraft" });
    } else {
      if (!onOpenActivityForm) throw new Error("ไม่สามารถเปิดฟอร์มตรวจร่างกิจกรรมได้");
      onOpenActivityForm(draft);
    }
    setGuidedActivity(null);
    setEditingActivity(null);
    setRailMode(false);
    setConversationNodeId("home");
    setGuidedConversationMode("template");
  };
  const updateGuidedActivityField = (field, value) => {
    if (!guidedActivity || pending || !["title", "date", "time", "durationMinutes"].includes(field)) return;
    const selected = { ...guidedActivity, [field]: value };
    setGuidedActivity(selected);
    setScheduleResolution(null);
    setError("");
    if (activityFormOpen) onUpdateActivityForm?.({ values: selected, changedField: field });
  };
  const startGuidedActivityFromRail = () => {
    if (pending || railSaving) return;
    setError("");
    setInput("");
    setScheduleResolution(null);
    setGuidedActivity({});
    setEditingActivity(null);
    setConversationNodeId("activity.date");
    setGuidedConversationMode("template");
    setRailMode(true);
  };
  const startGuidedActivityEditFromRail = (activity) => {
    if (!activity || pending || railSaving) return;
    const start = activityDate(activity.start);
    const end = activityDate(activity.end);
    const durationMinutes = start && end ? Math.round((end.getTime() - start.getTime()) / 60_000) : 0;
    if (!start || !Number.isInteger(durationMinutes) || durationMinutes < 30 || durationMinutes > 720 || Boolean(activity.start?.date && !activity.start?.dateTime)) {
      setError("กิจกรรมนี้แก้ไขจากแผงงานไม่ได้ กรุณาเปิดฟอร์มกิจกรรม");
      return;
    }
    setError("");
    setInput("");
    setScheduleResolution(null);
    setGuidedActivity({ date: toDateInputValue(start), title: activity.summary || "", time: toTimeInputValue(start), durationMinutes });
    setEditingActivity({ id: activity.id, updated: activity.updated });
    setConversationNodeId("activity.date");
    setGuidedConversationMode("template");
    setRailMode(true);
  };
  const deleteGuidedActivityFromRail = async () => {
    if (!editingActivity || pending || railSaving) return;
    if (!onDeleteActivityFromRail) { setError("ยังลบกิจกรรมจากแผงงานไม่ได้"); return; }
    const requestEpoch = conversationEpochRef.current;
    const title = guidedActivity?.title || "กิจกรรมนี้";
    railSaveInFlightRef.current = true;
    setRailSaving(true);
    setPending(true);
    setPendingSource("rail-delete");
    setError("");
    try {
      await onDeleteActivityFromRail(editingActivity.id);
      if (conversationEpochRef.current !== requestEpoch || activeSessionRef.current.userId !== userId) return;
      setGuidedActivity(null);
      setEditingActivity(null);
      setConversationNodeId("home");
      setGuidedConversationMode("template");
      setScheduleResolution(null);
      setRailMode(false);
      addMessages({ role: "assistant", text: `ลบกิจกรรม “${title}” เรียบร้อยแล้วครับ`, source: "template" });
    } catch (requestError) {
      if (conversationEpochRef.current === requestEpoch && activeSessionRef.current.userId === userId)
        setError(requestError.message || "ลบกิจกรรมไม่สำเร็จ");
    } finally {
      railSaveInFlightRef.current = false;
      if (activeSessionRef.current.userId === userId) {
        setRailSaving(false);
        setPending(false);
        setPendingSource("");
      }
    }
  };
  const advanceGuidedStepFromRail = (nextNode) => {
    if (guidedActivity && !pending) setConversationNodeId(nextNode);
  };
  const cancelGuidedActivityFromRail = () => {
    if (pending || railSaving) return;
    setGuidedActivity(null);
    setEditingActivity(null);
    setConversationNodeId("home");
    setGuidedConversationMode("template");
    setScheduleResolution(null);
    setRailMode(false);
    setError("");
  };
  const saveGuidedActivityFromRail = async (repeatDates = []) => {
    if (!guidedActivity || pending || railSaving || railSaveInFlightRef.current) return;
    const validationError = validateGuidedActivity(guidedActivity);
    if (validationError) { setError(validationError); return; }
    if (editingActivity ? !onUpdateActivityFromRail : !onConfirmActivityPlan) { setError("ยังบันทึกกิจกรรมจากแผงงานไม่ได้"); return; }
    const requestEpoch = conversationEpochRef.current;
    const selected = { ...guidedActivity };
    const selectedDates = [...new Set(Array.isArray(repeatDates) ? repeatDates : [])]
      .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date));
    const dates = editingActivity ? [selected.date] : (selectedDates.length ? selectedDates : [selected.date]);
    if (dates.length > 28) { setError("เลือกวันซ้ำได้สูงสุด 28 วันต่อครั้ง"); return; }
    const drafts = dates.map((date) => {
      const selectedStart = new Date(`${date}T${selected.time}`);
      const selectedEnd = new Date(selectedStart.getTime() + Number(selected.durationMinutes) * 60_000);
      const selectedLocalEnd = `${toDateInputValue(selectedEnd)}T${String(selectedEnd.getHours()).padStart(2, "0")}:${String(selectedEnd.getMinutes()).padStart(2, "0")}`;
      return { title: selected.title.trim(), startLocal: `${date}T${selected.time}`, endLocal: selectedLocalEnd, allDay: false, categoryName: "", tags: [], notes: "" };
    });
    railSaveInFlightRef.current = true;
    setRailSaving(true);
    setPending(true);
    setPendingSource("rail-save");
    setError("");
    try {
      const result = editingActivity
        ? await onUpdateActivityFromRail({ ...editingActivity, draft: drafts[0] })
        : await onConfirmActivityPlan(drafts);
      if (conversationEpochRef.current !== requestEpoch || activeSessionRef.current.userId !== userId) return;
      if (!editingActivity && result?.created?.length !== drafts.length) {
        setError(result?.failed?.[0]?.error || "ยังยืนยันผลการบันทึกไม่ได้ กรุณาตรวจ Google Calendar ก่อนลองอีกครั้ง");
        return;
      }
      setGuidedActivity(null);
      const savedEditingActivity = editingActivity;
      setEditingActivity(null);
      setConversationNodeId("home");
      setGuidedConversationMode("template");
      setScheduleResolution(null);
      setRailMode(false);
      addMessages({ role: "assistant", text: `${savedEditingActivity ? "แก้ไข" : "สร้าง"}กิจกรรม “${drafts[0].title}” ${savedEditingActivity || drafts.length === 1 ? `วันที่ ${selected.date}` : `จำนวน ${drafts.length} วัน`} เวลา ${selected.time} น. เรียบร้อยแล้วครับ${result?.warnings?.length ? "\nมีข้อมูลประกอบบางส่วนที่บันทึกไม่สำเร็จ กรุณาตรวจรายละเอียดใน Calendar" : ""}`, source: "template" });
    } catch (requestError) {
      if (conversationEpochRef.current === requestEpoch && activeSessionRef.current.userId === userId)
        setError(requestError.message || "บันทึกกิจกรรมไม่สำเร็จ");
    } finally {
      railSaveInFlightRef.current = false;
      if (activeSessionRef.current.userId === userId) {
        setRailSaving(false);
        setPending(false);
        setPendingSource("");
      }
    }
  };
  const finishGuidedActivity = async (selected) => {
    const validationError = validateGuidedActivity(selected);
    if (validationError) {
      setError(validationError);
      return;
    }
    setPending(true);
    setPendingSource("template");
    setError("");
    const requestVersion = activeSessionRef.current.version;
    const requestEpoch = conversationEpochRef.current;
    try {
      const result = await createTemplateDraft({
        title: selected.title,
        date: selected.date,
        time: selected.time,
        durationMinutes: selected.durationMinutes,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        categories: categories.map((category) => category.name),
        assistantPreferences,
        insightContext: toAssistantInsightContext(assistantInsight),
        scheduleContext: buildAssistantScheduleContext(
          activities,
          lockedActivities,
          selected.date,
        ),
      });
      if (!isCurrentConversation(requestVersion, requestEpoch)) {
        if (conversationEpochRef.current === requestEpoch && activeSessionRef.current.open && activeSessionRef.current.userId === userId)
          setError("คำขอสร้างร่างก่อนหน้านี้หมดอายุ เลือกระยะเวลาอีกครั้งเพื่อลองใหม่");
        return;
      }
      const activityDraft = createActivityPopupHandoff(result)?.values.formDraft;
      if (!activityDraft) throw new Error("ระบบสร้างร่างกิจกรรมไม่ครบ กรุณาลองอีกครั้ง");
      // A guided conversation can begin from the compact assistant without
      // an already-open ActivityPopup. Updating a closed form loses the
      // review surface, so open it with the completed draft in that case.
      const localSchedule = assessAssistantDraftOverlap(
        activityDraft,
        activities,
        lockedActivities,
      );
      const schedule = localSchedule;
      if (isBlockedScheduleStatus(schedule?.status)) {
        const resolution = {
          formDraft: activityDraft,
          alternatives: schedule.alternatives || [],
        };
        setScheduleResolution(resolution);
        setMessages((current) => [
          ...current,
          {
            role: "assistant",
            text: describeScheduleConflict(schedule),
            source: "template",
            scheduleAlternatives: resolution.alternatives,
            scheduleResolution: resolution,
          },
        ]);
        return;
      }
      openDraftForReview(activityDraft, selected);
      addMessages({
        role: "assistant",
        text: describeDraftForReview(activityDraft),
        source: "template",
        sourceLabel: "ร่างจากข้อความ",
      });
    } catch (requestError) {
      if (isCurrentConversation(requestVersion, requestEpoch))
        setError(requestError.message || "สร้างร่างจากข้อความสำเร็จรูปไม่สำเร็จ");
    } finally {
      if (isCurrentConversation(requestVersion, requestEpoch)) {
        setPending(false);
        setPendingSource("");
      }
    }
  };
  const selectQuickReply = async (option) => {
    if (option.kind === "home") {
      const homeNode = getActivityAssistantConversationNode("home");
      setGuidedActivity(null);
      setRailMode(false);
      setConversationNodeId("home");
      setScheduleResolution(null);
      addMessages(
        { role: "user", text: option.label, source: "template" },
        { role: "assistant", text: homeNode.prompt, source: "template" },
      );
      return;
    }
    if (option.kind === "branch") {
      const nextNode = getActivityAssistantConversationNode(option.next);
      setGuidedActivity(null);
      setRailMode(false);
      setConversationNodeId(option.next);
      addMessages(
        { role: "user", text: option.label, source: "template" },
        { role: "assistant", text: nextNode.prompt, source: "template" },
      );
      return;
    }
    if (option.kind === "start") {
      const nextNode = getActivityAssistantConversationNode(option.next);
      setError("");
      setGuidedActivity({});
      setRailMode(false);
      setConversationNodeId(option.next);
      setScheduleResolution(null);
      setGuidedConversationMode("template");
      addMessages({
        role: "user",
        text: "ฉันต้องการสร้างกิจกรรม",
        source: "template",
      });
      addMessages({
        role: "assistant",
        text: nextNode.prompt,
        source: "template",
        commandTone: "create",
      });
      if (openFormOnGuidedStart) openFullActivityForm({});
      return;
    }
    const node = getActivityAssistantConversationNode(conversationNodeId);
    const value =
      option.dateOffset === undefined
        ? option.value
        : (() => {
            const date = new Date();
            date.setDate(date.getDate() + option.dateOffset);
            return toDateInputValue(date);
          })();
    const selected = { ...guidedActivity, [node.field]: value };
    addMessages({ role: "user", text: option.label, source: "template" });
    onUpdateActivityForm?.({ values: selected, changedField: node.field });
    if (option.complete) {
      setGuidedActivity(selected);
      await finishGuidedActivity(selected);
      return;
    }
    const nextNodeId = node.field === "date" && selected.title ? "activity.time" : node.field === "title" && !selected.date ? "activity.date" : option.next;
    const nextNode = getActivityAssistantConversationNode(nextNodeId);
    setGuidedActivity(selected);
    setConversationNodeId(nextNodeId);
    setGuidedConversationMode("template");
    addMessages({
      role: "assistant",
      text: nextNode.prompt,
      source: "template",
      commandTone: "create",
    });
  };
  const conversationNode =
    getActivityAssistantConversationNode(conversationNodeId);
  const quickReplies = conversationNode.options.filter(
    (option) => option.available !== false,
  );
  const rootQuestions = getActivityAssistantRootQuestions();
  const sendKnowledge = async (text, commandTone = "knowledge") => {
    if (!text || pending) return;
    const requestVersion = activeSessionRef.current.version;
    const requestEpoch = conversationEpochRef.current;
    setPending(true);
    setPendingSource("knowledge");
    setError("");
    setMessages((current) => [...current, { role: "user", text, source: "knowledge", commandTone }]);
    try {
      const result = await fetchProductKnowledge(text);
      if (!isCurrentConversation(requestVersion, requestEpoch)) return;
      setMessages((current) => [...current, {
        role: "assistant",
        text: result.reply,
        source: "knowledge",
        commandTone,
        followUpQuestions: result.found ? getActivityAssistantKnowledgeFollowUps(text) : [],
      }]);
    } catch (requestError) {
      if (isCurrentConversation(requestVersion, requestEpoch)) setError(requestError.message || "โหลดคำตอบไม่สำเร็จ กรุณาลองอีกครั้ง");
    } finally {
      if (isCurrentConversation(requestVersion, requestEpoch)) {
        setPending(false);
        setPendingSource("");
      }
    }
  };
  const applyActivitySuggestion = (suggestion) => {
    if (!railMode || !guidedActivity || pending || !suggestion || typeof suggestion !== "object") return;
    const selected = { ...guidedActivity };
    if (typeof suggestion.title === "string" && suggestion.title.trim() && suggestion.title.length <= 120) selected.title = suggestion.title.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(suggestion.date || "")) selected.date = suggestion.date;
    if (/^([01]\d|2[0-3]):[0-5]\d$/.test(suggestion.time || "")) selected.time = suggestion.time;
    if (Number.isInteger(suggestion.durationMinutes) && suggestion.durationMinutes >= 30 && suggestion.durationMinutes <= 720) selected.durationMinutes = suggestion.durationMinutes;
    setGuidedActivity(selected);
    setScheduleResolution(null);
    setError("");
  };
  const send = async (event, suggestedText = "", commandTone = "") => {
    event?.preventDefault();
    const text = (suggestedText || input).trim();
    if (!text || pending || (cooldownSeconds > 0 && !suggestedText && (!guidedActivity || railMode))) return;
    const requestVersion = activeSessionRef.current.version;
    const requestEpoch = conversationEpochRef.current;
    const isCurrentRequest = () => isCurrentConversation(requestVersion, requestEpoch);
    if (!suggestedText && railMode && guidedActivity) {
      const history = messages.filter((message) => ["user", "assistant"].includes(message.role)).slice(-10).map(({ role, text: turnText }) => ({ role, text: turnText }));
      setMessages((current) => [...current, { role: "user", text, source: "ai", commandTone: "create" }]);
      setInput("");
      setPending(true);
      setPendingSource("ai");
      setError("");
      try {
        const result = await continuePlanningChat({
          text,
          history,
          referenceDate: toDateInputValue(new Date()),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          categories: categories.map((category) => category.name),
          userTags: collectUserTags(activityTagMap),
          assistantPreferences,
          insightContext: toAssistantInsightContext(assistantInsight),
          scheduleContext: buildAssistantScheduleContext(activities, lockedActivities, toDateInputValue(new Date())),
          guidedStep: conversationNodeId,
          guidedTask: editingActivity ? "edit" : "create",
          guidedActivity,
        });
        if (!isCurrentRequest()) return;
        const collected = result.collected || {};
        const activitySuggestion = {
          ...(typeof collected.title === "string" && collected.title.trim() ? { title: collected.title.trim() } : {}),
          ...(/^\d{4}-\d{2}-\d{2}$/.test(collected.date || "") ? { date: collected.date } : {}),
          ...(/^([01]\d|2[0-3]):[0-5]\d$/.test(collected.time || "") ? { time: collected.time } : {}),
          ...(Number.isInteger(collected.durationMinutes) && collected.durationMinutes >= 30 && collected.durationMinutes <= 720 ? { durationMinutes: collected.durationMinutes } : {}),
        };
        const responseSource = result.source === "knowledge" ? "knowledge" : "ai";
        setMessages((current) => [
          ...current.map((message, index) => index === current.length - 1 && responseSource !== "ai" ? { ...message, source: responseSource } : message),
          { role: "assistant", text: result.reply, source: responseSource, sourceLabel: assistantSourceLabel(result), commandTone: "create", activitySuggestion: Object.keys(activitySuggestion).length ? activitySuggestion : null },
        ]);
      } catch (requestError) {
        if (isCurrentRequest()) {
          setError(requestError.message || "MR.Zettascale ยังตอบไม่ได้ในขณะนี้");
          if (requestError.retryAfterSeconds) setCooldownUntil(Date.now() + requestError.retryAfterSeconds * 1000);
        }
      } finally {
        if (isCurrentRequest()) {
          setPending(false);
          setPendingSource("");
          getActivityAssistantStatus().then((result) => { if (isCurrentRequest()) setAiStatus(result.aiChat); }).catch(() => {});
        }
      }
      return;
    }
    if (!suggestedText && (freeConversation && chatStyle === "free" && !guidedActivity)) {
      const history = messages.filter((message) => message.source === "free-ai" && ["user", "assistant"].includes(message.role)).slice(-16).map(({ role, text: turnText }) => ({ role, text: turnText }));
      setMessages((current) => [...current, { role: "user", text, source: "free-ai" }]);
      setInput("");
      setPending(true);
      setPendingSource("ai");
      setError("");
      try {
        const orangeContext = railMode && guidedActivity
          ? {
              mode: "activity-management",
              task: "create",
              currentStep: conversationNodeId,
              activity: {
                title: guidedActivity.title || "",
                date: guidedActivity.date || "",
                time: guidedActivity.time || "",
                durationMinutes: guidedActivity.durationMinutes || 0,
              },
            }
          : null;
        const result = await continueFreeChat({ text, history, ...(orangeContext ? { orangeContext } : {}) });
        if (!isCurrentRequest()) return;
        if (result.source === "knowledge") setMessages((current) => current.map((message, index) => index === current.length - 1 ? { ...message, source: "knowledge" } : message));
        setMessages((current) => [...current, { role: "assistant", text: result.reply, source: result.source === "knowledge" ? "knowledge" : "free-ai" }]);
      } catch (requestError) {
        if (!isCurrentRequest()) return;
        setError(requestError.message || "MR.Zettascale ยังตอบไม่ได้ในขณะนี้");
        if (requestError.retryAfterSeconds) setCooldownUntil(Date.now() + requestError.retryAfterSeconds * 1000);
      } finally {
        if (isCurrentRequest()) {
          setPending(false);
          setPendingSource("");
          getActivityAssistantStatus().then((result) => { if (isCurrentRequest()) setAiStatus(result.aiChat); }).catch(() => {});
        }
      }
      return;
    }
    if (guidedActivity && conversationNodeId === "activity.date" && !suggestedText) {
      const date = resolveGuidedDateInput(text);
      if (!date) {
        setError("เลือกวันที่ด้านบนหรือในแผงงาน หรือพิมพ์วันที่แบบ YYYY-MM-DD ครับ");
        return;
      }
      const selected = { ...guidedActivity, date };
      const nextNodeId = selected.title ? "activity.time" : "activity.title";
      setGuidedActivity(selected);
      setConversationNodeId(nextNodeId);
      setInput("");
      setError("");
      setGuidedConversationMode("template");
      onUpdateActivityForm?.({ values: selected, changedField: "date" });
      addMessages(
        { role: "user", text, source: "template" },
        { role: "assistant", text: getActivityAssistantConversationNode(nextNodeId).prompt, source: "template", commandTone: "create" },
      );
      return;
    }
    if (guidedActivity && conversationNodeId === "activity.title" && !suggestedText) {
      if (text.length > 120) {
        setError("ชื่อกิจกรรมต้องไม่เกิน 120 ตัวอักษรครับ");
        return;
      }
      const selected = { ...guidedActivity, title: text };
      const nextNodeId = selected.date ? "activity.time" : "activity.date";
      setGuidedActivity(selected);
      setConversationNodeId(nextNodeId);
      setInput("");
      setError("");
      setGuidedConversationMode("template");
      onUpdateActivityForm?.({ values: selected, changedField: "title" });
      addMessages(
        { role: "user", text, source: "template" },
        { role: "assistant", text: getActivityAssistantConversationNode(nextNodeId).prompt, source: "template", commandTone: "create" },
      );
      return;
    }
    const immediateGuidedActivity = guidedActivity;
    const immediateGuidedStep = conversationNodeId;
    const nextMessages = [...messages, { role: "user", text, source: "ai", commandTone }];
    setMessages(nextMessages);
    setInput("");
    setPending(true);
    setPendingSource(canUseGemini ? "ai" : "template");
    setError("");
    setCalendarFailure(null);
    if (guidedActivity && canUseGemini) setGuidedConversationMode("ai");
    try {
      const history = messages.slice(1);
      // `text` is the current turn. Keep an accidentally duplicated current
      // message out of history so it cannot be interpreted as stale intent.
      if (
        history.at(-1)?.role === "user" &&
        history.at(-1).text.trim() === text
      )
        history.pop();
      const result = await continuePlanningChat({
        text,
        history,
        referenceDate: toDateInputValue(new Date()),
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        categories: categories.map((category) => category.name),
        userTags: collectUserTags(activityTagMap),
        assistantPreferences,
        insightContext: toAssistantInsightContext(assistantInsight),
        scheduleContext: buildAssistantScheduleContext(
          activities,
          lockedActivities,
          toDateInputValue(new Date()),
        ),
        guidedStep: immediateGuidedActivity ? immediateGuidedStep : "",
        guidedActivity: immediateGuidedActivity,
      });
      if (!isCurrentRequest()) return;
      // A complete explicit request is parsed by the backend without Gemini.
      // Render it like other quota-free knowledge responses so this turn does
      // not inflate the local AI usage indicator either.
      const responseSource = ["knowledge", "deterministic", "scheduling", "planning"].includes(
        result.source,
      )
        ? "knowledge"
        : result.source === "calendar"
          ? "calendar"
          : "ai";
      const currentNode =
        getActivityAssistantConversationNode(conversationNodeId);
      const collectedFieldValue =
        result.collected?.[currentNode.field] ||
        immediateGuidedActivity?.[currentNode.field];
      const canAdvanceGuidedFlow =
        responseSource === "ai" &&
        immediateGuidedActivity &&
        currentNode.field &&
        collectedFieldValue;
      const nextNodeId = canAdvanceGuidedFlow
        ? currentNode.options.find((option) => option.next)?.next
        : "";
      const completedGuidedActivity = canAdvanceGuidedFlow
        ? { ...immediateGuidedActivity, ...result.collected }
        : null;
      if (canAdvanceGuidedFlow) {
        setGuidedActivity(completedGuidedActivity);
        onUpdateActivityForm?.({
          values: completedGuidedActivity,
          changedField: currentNode.field,
        });
        if (nextNodeId) setConversationNodeId(nextNodeId);
        // Gemini has finished this turn. The next answer is the person's
        // choice again: tap a template option or type to ask Gemini directly.
        setGuidedConversationMode("template");
      } else if (responseSource === "ai") {
        setGuidedActivity(null);
        setConversationNodeId("home");
        setGuidedConversationMode("template");
      }
      setMessages((current) => {
        const withCorrectedUserSource =
          responseSource !== "ai"
            ? current.map((message, index) =>
                index === current.length - 1
                  ? { ...message, source: responseSource }
                  : message,
              )
            : current;
        const nextMessages = [
          ...withCorrectedUserSource,
          {
            role: "assistant",
            text: result.reply,
            source: responseSource,
            sourceLabel: assistantSourceLabel(result),
            toolKind: result.calendarRange?.label ? "calendar" : ["scheduling", "planning"].includes(result.source) ? result.source : "",
            toolResultCount: result.source === "scheduling" ? result.scheduling?.options?.length || 0 : result.source === "planning" ? result.planning?.drafts?.length || 0 : 0,
            calendarRange: result.calendarRange?.label ? { label: result.calendarRange.label } : null,
            commandTone,
            scheduleOptions: result.scheduling?.options || [],
            planDrafts: result.planning?.drafts || [],
            followUpQuestions:
              !result.ready && responseSource === "knowledge"
                ? getActivityAssistantKnowledgeFollowUps(text)
                : [],
          },
        ];
        return nextMessages;
      });
      if (
        canAdvanceGuidedFlow &&
        !nextNodeId &&
        completedGuidedActivity?.title &&
        completedGuidedActivity.date &&
        completedGuidedActivity.time &&
        completedGuidedActivity.durationMinutes
      ) {
        await finishGuidedActivity(completedGuidedActivity);
      }
      if (!isCurrentRequest()) return;
      if (result.ready) {
        const popupHandoff = createActivityPopupHandoff(result);
        if (!popupHandoff)
          throw new Error("ร่างกิจกรรมไม่ครบ จึงยังเปิดฟอร์มบันทึกไม่ได้");
        const localSchedule = assessAssistantDraftOverlap(
          popupHandoff.values.formDraft,
          activities,
          lockedActivities,
        );
        const schedule = localSchedule;
        if (isBlockedScheduleStatus(schedule?.status)) {
          const resolution = {
            formDraft: popupHandoff.values.formDraft,
            alternatives: schedule.alternatives || [],
          };
          setScheduleResolution(resolution);
          setMessages((current) => [
            ...current,
            {
              role: "assistant",
              text: describeScheduleConflict(schedule),
              source: "template",
              scheduleAlternatives: resolution.alternatives,
              scheduleResolution: resolution,
            },
          ]);
          return;
        }

        if (activityFormOpen) onUpdateActivityForm?.(popupHandoff);
        else onOpenActivityForm?.(popupHandoff.values.formDraft);
      }
    } catch (requestError) {
      if (!isCurrentRequest()) return;
      if (["CALENDAR_REAUTH_REQUIRED", "CALENDAR_READ_FAILED"].includes(requestError.code)) {
        setCalendarFailure({ kind: requestError.code === "CALENDAR_REAUTH_REQUIRED" ? "reauth" : "unavailable", requestKind: "chat", text, commandTone });
      } else {
        setError(requestError.message || "MR.Zettascale ยังตอบไม่ได้ในขณะนี้");
      }
      if (requestError.retryAfterSeconds)
        setCooldownUntil(Date.now() + requestError.retryAfterSeconds * 1000);
    } finally {
      if (isCurrentRequest()) {
        setPending(false);
        setPendingSource("");
        getActivityAssistantStatus()
          .then((result) => { if (isCurrentRequest()) setAiStatus(result.aiChat); })
          .catch(() => {});
      }
    }
  };
  const sendToTelegram = async () => {
    const text = input.trim();
    if (!text || pending || !onSendTelegramMessage) return;
    setPending(true);
    setPendingSource("telegram");
    setError("");
    try {
      await onSendTelegramMessage(text);
      setInput("");
    } catch (requestError) {
      setError(requestError.message || "ส่งข้อความไป Telegram ไม่สำเร็จ");
    } finally {
      setPending(false);
      setPendingSource("");
    }
  };
  const retryCalendarFailure = () => {
    if (!calendarFailure || pending) return;
    const failed = calendarFailure;
    setCalendarFailure(null);
    if (failed.requestKind === "daily-summary") runDailySummary();
    else send(null, failed.text, failed.commandTone);
  };
  const selectScheduleAlternative = (
    alternative,
    resolution = scheduleResolution,
  ) => {
    if (
      !resolution?.formDraft ||
      !alternative?.startLocal ||
      !alternative?.endLocal
    )
      return;
    const formDraft = {
      ...resolution.formDraft,
      startLocal: alternative.startLocal,
      endLocal: alternative.endLocal,
      assumptions: [
        ...(resolution.formDraft.assumptions || []),
        `เลือกช่วงเวลาที่ไม่ชนเกินขีดจำกัด ${formatScheduleRange(alternative.startLocal, alternative.endLocal)}`,
      ],
    };
    const schedule = assessAssistantDraftOverlap(
      formDraft,
      activities,
      lockedActivities,
    );
    if (isBlockedScheduleStatus(schedule.status)) {
      setError(
        schedule.status === "same-start-time"
          ? "ตารางเปลี่ยนแล้ว ช่วงเวลานี้มีกิจกรรมเริ่มพร้อมกัน กรุณาเลือกเวลาอื่น หรือใช้ Reminder Mode เพื่อช่วยแบ่งเบาภาระ"
          : "ตารางเปลี่ยนแล้ว ช่วงเวลานี้ชนเกิน 3 กิจกรรม กรุณาร่างใหม่หรือเลือกเวลาอื่น หรือใช้ Reminder Mode เพื่อช่วยแบ่งเบาภาระ",
      );
      return;
    }
    try {
      openDraftForReview(formDraft);
      // Each message keeps its resolution, so another offered slot remains
      // selectable if the person returns after reviewing the form.
      setScheduleResolution({ ...resolution, selected: alternative });
      addMessages(
        { role: "user", text: `เลือกเวลา ${formatScheduleOption(alternative.startLocal, alternative.endLocal)}`, source: "template" },
        { role: "assistant", text: describeDraftForReview(formDraft), source: "template", sourceLabel: "ร่างจากข้อความ" },
      );
      setError("");
    } catch (requestError) {
      setError(requestError.message || "เปิดร่างกิจกรรมไม่สำเร็จ");
    }
  };
  const selectScheduleOption = (option) => {
    const formDraft = option?.draft;
    if (!formDraft?.startLocal || !formDraft?.endLocal) return;
    const schedule = assessAssistantDraftOverlap(formDraft, activities, lockedActivities);
    if (isBlockedScheduleStatus(schedule.status)) {
      setError(
        schedule.status === "same-start-time"
          ? "ตารางเปลี่ยนแล้ว ช่วงเวลานี้มีกิจกรรมเริ่มพร้อมกัน กรุณาหาช่วงเวลาใหม่ หรือใช้ Reminder Mode เพื่อช่วยแบ่งเบาภาระ"
          : "ตารางเปลี่ยนแล้ว ช่วงเวลานี้ชนเกิน 3 กิจกรรม กรุณาหาช่วงเวลาใหม่อีกครั้ง หรือใช้ Reminder Mode เพื่อช่วยแบ่งเบาภาระ"
      );
      return;
    }
    try {
      openDraftForReview(formDraft);
      addMessages(
        { role: "user", text: `เลือกเวลา ${formatScheduleRange(formDraft.startLocal, formDraft.endLocal)}`, source: "template" },
        { role: "assistant", text: describeDraftForReview(formDraft), source: "template", sourceLabel: "ร่างจากข้อความ" },
      );
      setError("");
    } catch (requestError) {
      setError(requestError.message || "เปิดร่างกิจกรรมไม่สำเร็จ");
    }
  };
  const confirmActivityPlan = async (drafts) => {
    if (!onConfirmActivityPlan || pending || !Array.isArray(drafts) || drafts.length === 0) return false;
    setPending(true);
    setPendingSource("template");
    setError("");
    try {
      const result = await onConfirmActivityPlan(drafts);
      const created = result?.created || [];
      const failed = result?.failed || [];
      const warnings = result?.warnings || [];
      setMessages((current) => [
        ...current,
        { role: "user", text: `ยืนยันสร้าง ${drafts.length} กิจกรรม`, source: "template" },
        {
          role: "assistant",
          text: created.length + failed.length === 0
            ? "ยังยืนยันผลการบันทึกไม่ได้ กรุณาตรวจ Google Calendar ก่อนเริ่มสร้างแผนใหม่ เพื่อป้องกันรายการซ้ำ"
            : `${failed.length
              ? `สร้างสำเร็จ ${created.length} รายการ และไม่สำเร็จ ${failed.length} รายการ: ${failed.map((item) => `“${item.title}”`).join(", ")}`
              : `สร้างกิจกรรม ${created.length} รายการเรียบร้อยแล้วครับ`}${warnings.length ? `\nมี ${warnings.length} ขั้นตอนหลังบันทึกที่ไม่สำเร็จ กรุณาตรวจข้อมูลประกอบหรือลองโหลดตารางใหม่` : ""}${failed.length ? "\nกรุณาตรวจ Google Calendar ก่อนเริ่มสร้างแผนใหม่ เพื่อป้องกันรายการซ้ำ" : ""}`,
          source: "template"
        }
      ]);
      return { created, failed, warnings };
    } catch (requestError) {
      setError(requestError.message || "สร้างแผนกิจกรรมไม่สำเร็จ");
      return false;
    } finally {
      setPending(false);
      setPendingSource("");
    }
  };
  const openFullActivityForm = (activityValues = guidedActivity) => {
    const seed = (() => {
      const now = new Date();
      const date = activityValues?.date || toDateInputValue(now);
      const time =
        activityValues?.time ||
        `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      const start = `${date}T${time}`;
      const end = new Date(start);
      end.setMinutes(
        end.getMinutes() + (activityValues?.durationMinutes || 60),
      );
      return {
        title: activityValues?.title || "",
        startLocal: start,
        endLocal: `${toDateInputValue(end)}T${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}`,
        allDay: false,
        categoryName: "",
        tags: [],
        notes: "",
      };
    })();
    onOpenActivityForm?.(seed);
  };
  return {
    messages,
    pending,
    pendingSource,
    error,
    calendarFailure,
    aiStatus,
    cooldownSeconds,
    cooldownLabel,
    canUseGemini,
    aiRequestCount,
    guidedActivity,
    editingActivity,
    railMode,
    railSaving,
    scheduleResolution,
    conversationNodeId,
    guidedConversationMode,
    input,
    setInput,
    bottomRef,
    rootQuestions,
    quickReplies,
    reset,
    send,
    sendKnowledge,
    selectQuickReply,
    updateGuidedActivityField,
    startGuidedActivityFromRail,
    startGuidedActivityEditFromRail,
    deleteGuidedActivityFromRail,
    advanceGuidedStepFromRail,
    cancelGuidedActivityFromRail,
    saveGuidedActivityFromRail,
    retryGuidedActivityDraft: () => finishGuidedActivity(guidedActivity),
    applyActivitySuggestion,
    runDailySummary,
    retryCalendarFailure,
    selectScheduleAlternative,
    selectScheduleOption,
    confirmActivityPlan,
    sendToTelegram,
    chatStyle,
    setChatStyle,
  };
}
