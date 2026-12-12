import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ROOM_NOTEBOOK_IDS, ROOM_NOTEBOOK_META } from '../game/houseLayout';
import { soundEngine } from '../lib/sound';
import type {
  CozyReminderBridge,
  CozyReminderItem,
  GameState,
  RoomNotebookDueEntry,
  RoomNotebookRoomId,
  RoomNotebookStatusSummary,
  WorldToast,
} from '../types/game';

interface UseRoomNotebookRemindersParams {
  cozyReminderBridge: CozyReminderBridge | null;
  isVisible: boolean;
  gameState: GameState;
  showToast: (text: string, speaker?: WorldToast['speaker']) => void;
}

function isValidNotebookRoom(room: unknown): room is RoomNotebookRoomId {
  return typeof room === 'string' && room in ROOM_NOTEBOOK_META;
}

/**
 * Connects Reminder Mode's live weekly reminders & due state to the 7 room notebooks in Cozy Desk,
 * triggering a warm chime + toast once per newly due room reminder while Cozy Desk is visible.
 */
export function useRoomNotebookReminders({
  cozyReminderBridge,
  isVisible,
  gameState,
  showToast,
}: UseRoomNotebookRemindersParams) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const notifiedKeysRef = useRef<Set<string>>(new Set());
  const hasSeededInitialDueRef = useRef(false);

  // Tick every second while Cozy Desk is active so countdown labels stay accurate
  useEffect(() => {
    if (gameState === 'TITLE_MENU') return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [gameState]);

  const acknowledgeIntervalAlert = useCallback((_alertKey: string) => {}, []);

  const roomNotebookStatuses = useMemo(() => {
    const reminders = (cozyReminderBridge?.reminders ?? []).filter((r) => r.type === 'weekly');
    const dueReminders = (cozyReminderBridge?.dueReminders ?? []).filter((r) => r.type === 'weekly');

    const assignedByRoom: Record<RoomNotebookRoomId, CozyReminderItem[]> = {
      bedroom: [],
      living: [],
      office: [],
      kitchen: [],
      bathroom: [],
      entryway: [],
      garage: [],
      gym: [],
    };
    const dueByRoom: Record<RoomNotebookRoomId, RoomNotebookDueEntry[]> = {
      bedroom: [],
      living: [],
      office: [],
      kitchen: [],
      bathroom: [],
      entryway: [],
      garage: [],
      gym: [],
    };

    for (const reminder of reminders) {
      if (!isValidNotebookRoom(reminder.cozyRoom)) continue;
      assignedByRoom[reminder.cozyRoom].push(reminder);
    }

    for (const dueItem of dueReminders) {
      if (!isValidNotebookRoom(dueItem.cozyRoom)) continue;
      if (dueItem.completedAt || !dueItem.enabled) continue;
      const roomId = dueItem.cozyRoom;
      const alertKey = `due:${dueItem.id}:${dueItem.nextDueAt ?? dueItem.snoozedUntil ?? 'now'}`;
      dueByRoom[roomId].push({
        reminder: dueItem,
        source: 'due',
        alertKey,
      });
    }

    const summary = {} as Record<RoomNotebookRoomId, RoomNotebookStatusSummary>;
    for (const roomId of ROOM_NOTEBOOK_IDS) {
      const meta = ROOM_NOTEBOOK_META[roomId];
      const assigned = assignedByRoom[roomId];
      const due = dueByRoom[roomId];
      const activeCount = assigned.filter((r) => r.enabled && !r.completedAt).length;
      summary[roomId] = {
        roomId,
        label: meta.label,
        shortLabel: meta.shortLabel,
        accentColor: meta.accentColor,
        dueItems: due,
        assignedItems: assigned,
        dueCount: due.length,
        activeCount,
        totalCount: assigned.length,
        alertTitle: due[0]?.reminder.title ?? null,
      };
    }
    return summary;
  }, [cozyReminderBridge]);

  const totalDueCount = useMemo(
    () => ROOM_NOTEBOOK_IDS.reduce((sum, id) => sum + roomNotebookStatuses[id].dueCount, 0),
    [roomNotebookStatuses]
  );

  // Trigger warm chime + world toast whenever a new room-assigned reminder becomes due
  useEffect(() => {
    const activeEntries: Array<{ roomId: RoomNotebookRoomId; entry: RoomNotebookDueEntry }> = [];
    for (const roomId of ROOM_NOTEBOOK_IDS) {
      for (const entry of roomNotebookStatuses[roomId].dueItems) {
        activeEntries.push({ roomId, entry });
      }
    }

    if (!cozyReminderBridge) return;

    // On initial mount before entering Cozy Desk, seed already-overdue standard items
    // so switching into Cozy Desk doesn't spam old historical alerts at once,
    // while still keeping their flashing visual badges active on the room notebooks.
    if (!hasSeededInitialDueRef.current) {
      hasSeededInitialDueRef.current = true;
      for (const { roomId, entry } of activeEntries) {
        if (entry.source === 'due') {
          notifiedKeysRef.current.add(`${roomId}:${entry.alertKey}`);
        }
      }
      return;
    }

    const newlyDue: Array<{ roomId: RoomNotebookRoomId; entry: RoomNotebookDueEntry }> = [];
    for (const item of activeEntries) {
      const key = `${item.roomId}:${item.entry.alertKey}`;
      if (!notifiedKeysRef.current.has(key)) {
        notifiedKeysRef.current.add(key);
        newlyDue.push(item);
      }
    }

    // Prune stale keys from notified set
    if (notifiedKeysRef.current.size > 200) {
      const liveKeys = new Set(activeEntries.map((item) => `${item.roomId}:${item.entry.alertKey}`));
      notifiedKeysRef.current = liveKeys;
    }

    if (newlyDue.length > 0 && isVisible && gameState !== 'TITLE_MENU') {
      const first = newlyDue[0];
      const roomLabel = ROOM_NOTEBOOK_META[first.roomId].label;
      soundEngine.playNotebookReminderChime();
      const extraSuffix = newlyDue.length > 1 ? ` (+อีก ${newlyDue.length - 1} รายการ)` : '';
      const standardText =
        cozyReminderBridge.formatNotificationText?.(first.entry.reminder) ??
        `reminder/รายสัปดาห์/${roomLabel}/${first.entry.reminder.title}`;
      showToast(
        `🔔 ${standardText}${extraSuffix}`,
        'house'
      );
    }
  }, [cozyReminderBridge, gameState, isVisible, roomNotebookStatuses, showToast]);

  return {
    roomNotebookStatuses,
    totalDueCount,
    nowMs,
    acknowledgeIntervalAlert,
  };
}
