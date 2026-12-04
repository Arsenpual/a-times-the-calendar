import { useEffect, useRef, type Dispatch, type SetStateAction } from 'react';
import type {
  ChatMessage,
  CozyReminderDueNotification,
  TelegramMirrorMessage,
} from '../types/game';
import { cozyStorageKey } from '../api/cozyApi';
import { soundEngine } from '../lib/sound';

const SEEN_TG_NOTIF_KEY = 'cozy_desk_seen_tg_notif_ids_v1';
const MAX_SEEN_IDS = 160;
const DUPLICATE_CONTENT_WINDOW_MS = 2 * 60 * 1000;
const NOTIFICATION_TEXT_PATTERN = /^(?:🔔|reminder\/|⚡\s*ข่าวด่วน:|⚠️\s*แจ้งเตือน|🚨\s*แจ้งเตือน)/u;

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
  reminderNotifications?: CozyReminderDueNotification[];
  isVisible: boolean;
  setMessages: Dispatch<SetStateAction<ChatMessage[]>>;
  showToast: (text: string, speaker?: 'player' | 'mina' | 'house') => void;
  showMinaBubble: (text: string, durationMs?: number) => void;
}

export function useTelegramMinaNotifications({
  telegramMessages,
  reminderNotifications = [],
  isVisible,
  setMessages,
  showToast,
  showMinaBubble,
}: UseTelegramMinaNotificationsParams) {
  const seenIdsRef = useRef<Set<string> | null>(null);
  const initializedTelegramRef = useRef(false);

  const ensureSeenIds = (): Set<string> => {
    if (!seenIdsRef.current) {
      seenIdsRef.current = loadSeenNotificationIds();
    }
    return seenIdsRef.current;
  };

  const appendNotifications = (incoming: ChatMessage[], announceLive: boolean) => {
    if (incoming.length === 0) return;

    let addedMessages: ChatMessage[] = [];
    setMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      const existingSystemMessages = prev.filter(
        (m) => m.role === 'system' || m.source === 'telegram_notification' || m.source === 'system'
      );

      const fresh: ChatMessage[] = [];
      for (const candidate of incoming) {
        if (existingIds.has(candidate.id)) continue;
        const isNearDuplicate = [...existingSystemMessages, ...fresh].some(
          (existing) =>
            existing.content.trim() === candidate.content.trim() &&
            Math.abs(existing.createdAt - candidate.createdAt) <= DUPLICATE_CONTENT_WINDOW_MS
        );
        if (isNearDuplicate) continue;
        existingIds.add(candidate.id);
        fresh.push(candidate);
      }

      addedMessages = fresh;
      if (fresh.length === 0) return prev;
      return [...prev, ...fresh];
    });

    if (announceLive && isVisible && addedMessages.length > 0) {
      const latest = addedMessages[addedMessages.length - 1];
      const firstLine = latest.content.split('\n')[0]?.trim() || 'มีข้อความแจ้งเตือนใหม่';
      const shortPreview = firstLine.length > 72 ? `${firstLine.slice(0, 72)}…` : firstLine;
      soundEngine.playMessageReceived();
      showMinaBubble('มีแจ้งเตือนใหม่เข้าในแชทแล้วครับ', 4200);
      showToast(shortPreview, 'mina');
    }
  };

  // 1) Mirror Telegram system notifications into Mina's chat
  useEffect(() => {
    if (!Array.isArray(telegramMessages) || telegramMessages.length === 0) return;

    const seenIds = ensureSeenIds();
    const notifications = telegramMessages.filter(isTelegramSystemNotification);
    if (notifications.length === 0) {
      initializedTelegramRef.current = true;
      return;
    }

    const isInitialBatch = !initializedTelegramRef.current;
    initializedTelegramRef.current = true;

    const toAppend: ChatMessage[] = [];
    let seenChanged = false;

    for (const item of notifications) {
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      seenChanged = true;

      if (isInitialBatch && item.readAt) continue;

      toAppend.push({
        id: `tg-notif-${item.id}`,
        role: 'system',
        source: 'telegram_notification',
        content: String(item.text || '').trim(),
        mode: 'qa',
        createdAt:
          typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
            ? item.createdAt
            : Date.now(),
      });
    }

    if (seenChanged) saveSeenNotificationIds(seenIds);
    appendNotifications(toAppend, !isInitialBatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, setMessages, showMinaBubble, showToast, telegramMessages]);

  // 2) Mirror ALL due Reminder notifications immediately (including reminders without a Cozy Desk room)
  useEffect(() => {
    if (!Array.isArray(reminderNotifications) || reminderNotifications.length === 0) return;

    const seenIds = ensureSeenIds();
    const toAppend: ChatMessage[] = [];
    let seenChanged = false;

    for (const item of reminderNotifications) {
      if (!item?.id || !item.text?.trim()) continue;
      if (seenIds.has(item.id)) continue;
      seenIds.add(item.id);
      seenChanged = true;

      toAppend.push({
        id: `tg-notif-${item.id}`,
        role: 'system',
        source: 'telegram_notification',
        content: item.text.trim(),
        mode: 'qa',
        createdAt:
          typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
            ? item.createdAt
            : Date.now(),
      });
    }

    if (seenChanged) saveSeenNotificationIds(seenIds);
    appendNotifications(toAppend, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVisible, reminderNotifications, setMessages, showMinaBubble, showToast]);
}
