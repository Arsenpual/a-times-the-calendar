import type { Dispatch, SetStateAction } from 'react';
import type {
  AssistantMood,
  ChatMessage,
  CozyActivityAssistantBridge,
  CozyVisualOverview,
} from './types';
import { cozyApiFetch } from './cozyApi';
import { soundEngine } from '../../shared/lib/cozy-sound';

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

export async function executeMinaVisualOverview({
  todayIsoDate,
  setMessages,
  setIsStreaming,
  setApiError,
  setAssistantMood,
  showMinaBubble,
}: {
  todayIsoDate: string;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setIsStreaming: Dispatch<SetStateAction<boolean>>;
  setApiError: Dispatch<SetStateAction<string | null>>;
  setAssistantMood: Dispatch<SetStateAction<AssistantMood>>;
  showMinaBubble: (text: string, durationMs?: number) => void;
}): Promise<void> {
  const now = Date.now();
  soundEngine.playMessageSent();
  setMessages((prev) => [
    ...prev,
    {
      id: `user-visual-overview-${now}`,
      role: 'user',
      content: 'ขอภาพรวมวันนี้',
      mode: 'qa',
      source: 'knowledge',
      createdAt: now,
    },
  ]);
  setIsStreaming(true);
  setApiError(null);
  setAssistantMood('thinking');
  showMinaBubble('กำลังวาดภาพรวมประจำวันด้วย Python...', 4000);

  try {
    const res = await cozyApiFetch(
      `/api/cozy-desk/visual-overview/daily?date=${encodeURIComponent(todayIsoDate)}`,
      { cache: 'no-store' }
    );
    const data = (await res.json().catch(() => ({}))) as Partial<CozyVisualOverview> & {
      error?: string;
    };
    if (!res.ok || !data.svg) {
      throw new Error(data.error || 'ไม่สามารถสร้างภาพรวมประจำวันได้ในขณะนี้');
    }
    const visual: CozyVisualOverview = {
      date: data.date || todayIsoDate,
      title: data.title || `ภาพรวมประจำวัน (${todayIsoDate})`,
      svg: data.svg,
    };
    setMessages((prev) => [
      ...prev,
      {
        id: `assistant-visual-overview-${Date.now()}`,
        role: 'assistant',
        content: 'วาดภาพรวมกิจกรรม ช่วงเวลาว่าง และ Reminder ของวันนี้ให้แล้วครับ คลิกที่ภาพเพื่อขยายเต็มจอหรือบันทึกเป็น PNG ได้เลย',
        mode: 'qa',
        source: 'knowledge',
        createdAt: Date.now(),
        visualOverview: visual,
      },
    ]);
    soundEngine.playMessageReceived();
    setAssistantMood('speaking');
    showMinaBubble('วาดภาพรวมวันนี้เสร็จแล้ว คลิกขยายดูได้เลยครับ!', 4200);
  } catch (err) {
    setApiError(
      err instanceof Error ? err.message : 'ไม่สามารถสร้างภาพรวมประจำวันได้ในขณะนี้'
    );
    setAssistantMood('idle');
  } finally {
    setIsStreaming(false);
  }
}
