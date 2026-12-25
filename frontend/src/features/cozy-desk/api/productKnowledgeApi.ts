import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { apiRequest, handleResponse } from '../../../shared/api/client.js';
import {
  getProductKnowledgeFollowUps,
  getProductKnowledgeGroups,
  getProductKnowledgeRootQuestions,
  type ProductKnowledgeGroup,
} from '../../../shared/config/product-knowledge-questions.js';
import { soundEngine } from '../lib/sound';
import type { AssistantMood, ChatMessage, WorkMode } from '../types/game';

export interface ProductKnowledgeResponse {
  reply: string;
  source: 'knowledge';
  found: boolean;
}

export const COZY_GENERAL_QUESTION_GROUPS: ProductKnowledgeGroup[] = getProductKnowledgeGroups();
export const COZY_GENERAL_ROOT_QUESTIONS: string[] = getProductKnowledgeRootQuestions();

export function getCozyKnowledgeFollowUps(question: string): string[] {
  return getProductKnowledgeFollowUps(question);
}

export function applyMinaKnowledgeMeta(
  prev: ChatMessage[],
  assistantMsgId: string,
  userMsgId: string | undefined,
  matchedQuestion: string | undefined,
  fallbackText: string
): ChatMessage[] {
  const followUpQuestions = getCozyKnowledgeFollowUps(matchedQuestion || fallbackText);
  return prev.map((m) => {
    if (m.id === assistantMsgId) {
      return {
        ...m,
        source: 'knowledge' as const,
        ...(followUpQuestions.length ? { followUpQuestions } : {}),
      };
    }
    if (userMsgId && m.id === userMsgId) {
      return { ...m, source: 'knowledge' as const };
    }
    return m;
  });
}

export async function fetchCozyProductKnowledge(
  text: string,
  signal?: AbortSignal
): Promise<ProductKnowledgeResponse> {
  const res = await apiRequest('/api/cozy-desk/product-knowledge', {
    method: 'POST',
    body: JSON.stringify({ text }),
    ...(signal ? { signal } : {}),
  });
  return handleResponse(res, 'POST /api/cozy-desk/product-knowledge') as Promise<ProductKnowledgeResponse>;
}

export interface ExecuteMinaGeneralQuestionParams {
  question: string;
  workMode: WorkMode;
  isStreaming: boolean;
  skipUserMessage?: boolean;
  abortControllerRef: MutableRefObject<AbortController | null>;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  setIsStreaming: Dispatch<SetStateAction<boolean>>;
  setApiError: Dispatch<SetStateAction<string | null>>;
  setAssistantMood: Dispatch<SetStateAction<AssistantMood>>;
  showMinaBubble: (text: string, durationMs?: number) => void;
}

export async function executeMinaGeneralQuestion({
  question,
  workMode,
  isStreaming,
  skipUserMessage = false,
  abortControllerRef,
  setMessages,
  setIsStreaming,
  setApiError,
  setAssistantMood,
  showMinaBubble,
}: ExecuteMinaGeneralQuestionParams): Promise<void> {
  const trimmed = question.trim();
  if (!trimmed || isStreaming) return;

  abortControllerRef.current?.abort();
  const controller = new AbortController();
  abortControllerRef.current = controller;

  const now = Date.now();
  const assistantMsgId = `assistant-knowledge-${now}`;

  soundEngine.playMessageSent();
  setMessages((prev) => [
    ...prev,
    ...(skipUserMessage
      ? []
      : [
          {
            id: `user-knowledge-${now}`,
            role: 'user' as const,
            content: trimmed,
            mode: workMode,
            source: 'knowledge' as const,
            createdAt: now,
          },
        ]),
    {
      id: assistantMsgId,
      role: 'assistant' as const,
      content: '',
      mode: workMode,
      source: 'knowledge' as const,
      createdAt: now + 1,
    },
  ]);

  setIsStreaming(true);
  setApiError(null);
  setAssistantMood('thinking');

  try {
    const result = await fetchCozyProductKnowledge(trimmed, controller.signal);
    if (controller.signal.aborted) return;

    const replyText =
      typeof result?.reply === 'string' && result.reply.trim()
        ? result.reply.trim()
        : 'ยังไม่พบคำตอบในคลังข้อมูลทั่วไปสำหรับคำถามนี้ครับ';
    const followUpQuestions = result?.found ? getCozyKnowledgeFollowUps(trimmed) : [];

    setMessages((prev) =>
      prev.map((m) =>
        m.id === assistantMsgId
          ? {
              ...m,
              content: replyText,
              source: 'knowledge',
              followUpQuestions,
            }
          : m
      )
    );

    soundEngine.playMessageReceived();
    setAssistantMood('speaking');
    const shortPreview = replyText.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 24);
    showMinaBubble(shortPreview ? `${shortPreview}…` : 'ตอบคำถามทั่วไปให้แล้วครับ!', 5000);
    window.setTimeout(() => {
      setAssistantMood((curr) => (curr === 'speaking' ? 'idle' : curr));
    }, 3500);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return;
    }
    const message =
      err instanceof Error ? err.message : 'โหลดคำตอบคำถามทั่วไปไม่สำเร็จ กรุณาลองอีกครั้ง';
    setApiError(message);
    setAssistantMood('idle');
    setMessages((prev) =>
      prev.filter((m) => !(m.id === assistantMsgId && m.content === ''))
    );
  } finally {
    setIsStreaming(false);
  }
}
