import type { Dispatch, SetStateAction } from 'react';
import type {
  AssistantMood,
  ChatMessage,
  CozyActivityAssistantBridge,
  CozyActivityDraft,
} from '../types/game';
import { getCozyKnowledgeFollowUps } from '../api/productKnowledgeApi';
import { soundEngine } from './sound';

function isValidActivityDraft(draft: CozyActivityDraft | null | undefined): draft is CozyActivityDraft {
  if (!draft || typeof draft.title !== 'string' || !draft.title.trim()) return false;
  if (typeof draft.startLocal !== 'string' || typeof draft.endLocal !== 'string') return false;
  const start = new Date(draft.startLocal);
  const end = new Date(draft.endLocal);
  return Number.isFinite(start.getTime()) && Number.isFinite(end.getTime()) && end > start;
}

function isCalendarReauthError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  const status = (err as { status?: number } | null)?.status;
  return code === 'CALENDAR_REAUTH_REQUIRED' || status === 428;
}

export async function executeMinaActivityCreation({
  text,
  history,
  bridge,
  setMessages,
  setIsStreaming,
  setApiError,
  setAssistantMood,
  showMinaBubble,
}: {
  text: string;
  history: ChatMessage[];
  bridge: CozyActivityAssistantBridge;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setIsStreaming: Dispatch<SetStateAction<boolean>>;
  setApiError: Dispatch<SetStateAction<string | null>>;
  setAssistantMood: Dispatch<SetStateAction<AssistantMood>>;
  showMinaBubble: (text: string, durationMs?: number) => void;
}): Promise<void> {
  setIsStreaming(true);
  setApiError(null);
  setAssistantMood('thinking');

  try {
    const compactHistory = history
      .filter((m) => m.mode === 'activity' && (m.role === 'user' || m.role === 'assistant') && m.content.trim())
      .slice(-12)
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        text: m.content.trim(),
      }));

    if (compactHistory.at(-1)?.role === 'user' && compactHistory.at(-1)?.text === text.trim()) {
      compactHistory.pop();
    }

    const result = await bridge.continueActivityConversation(text.trim(), compactHistory);
    const readyDraft = result.ready && isValidActivityDraft(result.draft) ? result.draft : undefined;
    const scheduleOptions = Array.isArray(result.scheduling?.options)
      ? result.scheduling.options.filter((opt) => opt?.startLocal && opt?.endLocal)
      : [];
    const planDrafts = Array.isArray(result.planning?.drafts)
      ? result.planning.drafts.filter((draft) => isValidActivityDraft(draft))
      : [];

    const replyText =
      String(result.reply || '').trim() ||
      (readyDraft
        ? `เตรียมร่างกิจกรรม "${readyDraft.title}" ให้แล้วครับ ตรวจสอบและกดบันทึกในฟอร์มได้เลย`
        : 'รับทราบครับ บอกรายละเอียดวันเวลาเพิ่มเติมได้เลยนะครับ');

    const isKnowledgeReply = result.source === 'knowledge';
    const followUpQuestions = isKnowledgeReply ? getCozyKnowledgeFollowUps(text) : [];
    const lastUserMsgId = [...history].reverse().find((m) => m.role === 'user')?.id;

    setMessages((prev) => [
      ...(isKnowledgeReply && lastUserMsgId
        ? prev.map((m) => (m.id === lastUserMsgId ? { ...m, source: 'knowledge' as const } : m))
        : prev),
      {
        id: `assistant-activity-${Date.now()}`,
        role: 'assistant',
        content: replyText,
        mode: 'activity',
        createdAt: Date.now(),
        source: result.source === 'deterministic' || isKnowledgeReply ? 'knowledge' : 'ai',
        ...(followUpQuestions.length ? { followUpQuestions } : {}),
        ...(readyDraft ? { activityDraft: readyDraft } : {}),
        ...(scheduleOptions.length > 0 ? { activityScheduleOptions: scheduleOptions } : {}),
        ...(planDrafts.length > 0 ? { activityPlanDrafts: planDrafts } : {}),
      },
    ]);

    soundEngine.playMessageReceived();
    setAssistantMood('speaking');

    if (readyDraft) {
      bridge.openActivityDraftForm(readyDraft);
      showMinaBubble('เปิดฟอร์มร่างกิจกรรมให้ตรวจสอบแล้วครับ!', 4200);
    } else if (planDrafts.length > 0) {
      showMinaBubble(`จัดแผนให้ ${planDrafts.length} กิจกรรมแล้ว กดบันทึกได้เลยครับ`, 4200);
    } else if (scheduleOptions.length > 0) {
      showMinaBubble('มีช่วงเวลาว่างให้เลือกแล้ว กดเลือกได้เลยครับ', 4200);
    } else {
      showMinaBubble('เรียบร้อยครับ ลองดูรายละเอียดในแชทได้เลย', 3500);
    }
  } catch (err) {
    if (isCalendarReauthError(err)) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'การเชื่อมต่อ Google Calendar หมดอายุ กรุณาเชื่อมต่อใหม่ก่อนดูตารางครับ';
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-calendar-reauth-${Date.now()}`,
          role: 'assistant',
          content: msg,
          mode: 'activity',
          source: 'knowledge',
          createdAt: Date.now(),
          calendarReauthNeeded: true,
        },
      ]);
      setAssistantMood('idle');
    } else {
      setApiError(
        err instanceof Error ? err.message : 'ไม่สามารถร่างกิจกรรมได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'
      );
      setAssistantMood('idle');
    }
  } finally {
    setIsStreaming(false);
  }
}

export async function executeMinaDailySummary({
  bridge,
  setMessages,
  setIsStreaming,
  setApiError,
  setAssistantMood,
  showMinaBubble,
}: {
  bridge: CozyActivityAssistantBridge;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setIsStreaming: Dispatch<SetStateAction<boolean>>;
  setApiError: Dispatch<SetStateAction<string | null>>;
  setAssistantMood: Dispatch<SetStateAction<AssistantMood>>;
  showMinaBubble: (text: string, durationMs?: number) => void;
}): Promise<void> {
  if (!bridge.fetchDailySummaryChat) return;
  const now = Date.now();
  soundEngine.playMessageSent();
  setMessages((prev) => [
    ...prev,
    {
      id: `user-daily-summary-${now}`,
      role: 'user',
      content: 'สรุปวันนี้',
      mode: 'activity',
      source: 'knowledge',
      createdAt: now,
    },
  ]);
  setIsStreaming(true);
  setApiError(null);
  setAssistantMood('thinking');

  try {
    const summaryText = await bridge.fetchDailySummaryChat();
    setMessages((prev) => [
      ...prev,
      {
        id: `assistant-daily-summary-${Date.now()}`,
        role: 'assistant',
        content: summaryText,
        mode: 'activity',
        source: 'knowledge',
        createdAt: Date.now(),
      },
    ]);
    soundEngine.playMessageReceived();
    setAssistantMood('speaking');
    showMinaBubble('สรุปกิจกรรมวันนี้ให้แล้วครับ!', 4000);
  } catch (err) {
    if (isCalendarReauthError(err)) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'กรุณาเชื่อมต่อ Google Calendar ก่อนดูสรุปวันนี้ครับ';
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-daily-summary-reauth-${Date.now()}`,
          role: 'assistant',
          content: msg,
          mode: 'activity',
          source: 'knowledge',
          createdAt: Date.now(),
          calendarReauthNeeded: true,
        },
      ]);
    } else {
      setApiError(
        err instanceof Error ? err.message : 'ดึงสรุปกิจกรรมวันนี้ไม่สำเร็จ กรุณาลองอีกครั้ง'
      );
    }
    setAssistantMood('idle');
  } finally {
    setIsStreaming(false);
  }
}
