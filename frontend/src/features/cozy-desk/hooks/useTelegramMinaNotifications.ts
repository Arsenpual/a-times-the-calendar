import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type { ChatMessage, TelegramMirrorMessage } from '../types/game';
import { cozyStorageKey } from '../api/cozyApi';
import { soundEngine } from '../lib/sound';

const SEEN_TG_NOTIF_KEY = 'cozy_desk_seen_tg_notif_ids_v1';
const MAX_SEEN_IDS = 120;
const NOTIFICATION_TEXT_PATTERN = /^(?:🔔|⚡\s*ข่าวด่วน:|⚠️\s*แจ้งเตือน|🚨\s*แจ้งเตือน)/u;

export function isTelegramSystemNotification(message: TelegramMirrorMessage): boolean {
  if (!message || typeof message.id !== 'string' || !message.id) return false;
  if (message.direction === 'incoming') return false;
  const text = String(message.text || '').trim();
  if (!text) return false;
  return message.kind === 'notification' || NOTIFICATION_TEXT_PATTERN.test(text);
}

function loadSeenNotificationIds(): Set<string> {
  try {
    const raw = localStorage.getItem(cozyStorageKey(SEEN_TG_NOTIF_KEY));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((id) => typeof id === 'string')) : new Set();
  } catch {
    return new Set();
  }
}

function saveSeenNotificationIds(ids: Set<string>): void {
  try {
    const list = Array.from(ids).slice(-MAX_SEEN_IDS);
    localStorage.setItem(cozyStorageKey(SEEN_TG_NOTIF_KEY), JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

interface UseTelegramMinaNotificationsParams {
  telegramMessages: TelegramMirrorMessage[];
  isVisible: boolean;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  showToast: (text: string, speaker?: 'player' | 'mina' | 'house') => void;
  showMinaBubble: (text: string, durationMs?: number) => void;
}

export function useTelegramMinaNotifications({
  telegramMessages,
  isVisible,
  setMessages,
  showToast,
  showMinaBubble,
}: UseTelegramMinaNotificationsParams) {
  const seenIdsRef = useRef<Set<string> | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (!Array.isArray(telegramMessages) || telegramMessages.length === 0) return;

    if (!seenIdsRef.current) {
      seenIdsRef.current = loadSeenNotificationIds();
    }
    const seenIds = seenIdsRef.current;
    const notifications = telegramMessages.filter(isTelegramSystemNotification);
    if (notifications.length === 0) {
      initializedRef.current = true;
      return;
    }

    const isInitialBatch = !initializedRef.current;
    initializedRef.current = true;

    const toAppend: ChatMessage[] = [];
    let seenChanged = false;

    for (const item of notifications) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      seenChanged = true;

      // On the initial hydration batch, only surface unread notifications so old
      // historical alerts do not flood Mina's chat. Live arrivals always appear.
      if (isInitialBatch && item.readAt) continue;

      toAppend.push({
        id: `tg-notif-${item.id}`,
        role: 'system',
        source: 'telegram_notification',
        content: String(item.text || '').trim(),
        mode: 'qa',
        createdAt: typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
      });
    }

    if (seenChanged) {
      saveSeenNotificationIds(seenIds);
    }

    if (toAppend.length === 0) return;

    setMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const fresh = toAppend.filter((m) => !existingIds.has(m.id));
      if (fresh.length === 0) return prev;
      return [...prev, ...fresh];
    });

    if (isVisible) {
      const latest = toAppend[toAppend.length - 1];
      const firstLine = latest.content.split('\n')[0]?.trim() || 'มีข้อความแจ้งเตือนจาก Telegram';
      const shortPreview = firstLine.length > 72 ? `${firstLine.slice(0, 72)}…` : firstLine;
      soundEngine.playMessageReceived();
      showMinaBubble('มีแจ้งเตือนจาก Telegram เข้าในแชทแล้วครับ', 4200);
      showToast(shortPreview, 'mina');
    }
  }, [isVisible, setMessages, showMinaBubble, showToast, telegramMessages]);
}
