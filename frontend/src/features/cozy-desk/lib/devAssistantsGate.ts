import type { TaskAssistantId } from '../types/game';

export const LOCAL_DEV_ONLY_MESSAGE =
  'สถานี Antigravity และ Google AI Studio เปิดให้ใช้งานเฉพาะนักพัฒนาบน localhost เท่านั้นครับ';

export function isLocalDevAssistantsEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  const host = String(window.location?.hostname || '').trim().toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

export function isAssistantAvailableInCurrentEnv(assistantId: TaskAssistantId): boolean {
  if (assistantId === 'mina') return true;
  return isLocalDevAssistantsEnabled();
}
