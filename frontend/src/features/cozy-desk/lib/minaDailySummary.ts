import type { Dispatch, SetStateAction } from 'react';
import type {
  AssistantMood,
  ChatMessage,
  CozyActivityAssistantBridge,
} from '../types/game';
import { soundEngine } from './sound';

function isCalendarReauthError(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code;
  const status = (err as { status?: number } | null)?.status;
  return code === 'CALENDAR_REAUTH_REQUIRED' || status === 428;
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
      mode: 'qa',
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
        mode: 'qa',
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
          mode: 'qa',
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
