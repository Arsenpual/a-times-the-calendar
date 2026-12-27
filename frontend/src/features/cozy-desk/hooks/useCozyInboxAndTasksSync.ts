import { useCallback, useEffect } from 'react';
import { fetchGmailUnreadStatus, GmailApiError } from '../api/gmailApi';
import { soundEngine } from '../lib/sound';
import {
  fetchAllTaskListsWithTasks,
  GoogleTasksApiError,
  type GoogleTaskListWithTasks,
} from '../../../domains/ai/tasksApi';

export function useCozyInboxAndTasksSync(ctx: any) {
  const {
    youtubeToken,
    setGmailUnreadTotal,
    setGmailFreshArrival,
    setGmailScopeMissing,
    knownGmailUnreadIdsRef,
    hasPolledGmailOnceRef,
    freshArrivalTimerRef,
    showToast,
    handleYouTubeTokenExpired,
    gmailScopeMissing,
    setLocallyReadMailIds,
    setLocallyReadUnreadIds,
    gmailUnreadTotal,
    locallyReadUnreadIds,
    suppressedUnreadBaseline,
    setSuppressedUnreadBaseline,
    setSyncedTaskLists,
    setTasksSyncError,
    tasksScopeMissing = false,
    setTasksScopeMissing,
    setIsSyncingTasks,
    gameState,
    syncedTaskLists,
    isVisible = true,
  } = ctx;

  const syncGmailUnreadStatus = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride ?? youtubeToken;
      if (!token) {
        setGmailUnreadTotal(0);
        setGmailFreshArrival(false);
        return;
      }
      try {
        const status = await fetchGmailUnreadStatus(token);
        setGmailScopeMissing(false);
        setGmailUnreadTotal(status.unreadCount);
        setSuppressedUnreadBaseline?.((prev: number | null) =>
          prev !== null && status.unreadCount < prev ? status.unreadCount : prev
        );

        const prevKnown = knownGmailUnreadIdsRef.current;
        const incomingNewIds = status.latestUnreadIds.filter((id) => !prevKnown.has(id));

        if (hasPolledGmailOnceRef.current && incomingNewIds.length > 0) {
          soundEngine.playMessageReceived();
          setGmailFreshArrival(true);
          if (freshArrivalTimerRef.current) {
            window.clearTimeout(freshArrivalTimerRef.current);
          }
          freshArrivalTimerRef.current = window.setTimeout(() => {
            setGmailFreshArrival(false);
          }, 8000);
          showToast(
            `มีอีเมลใหม่เข้าที่ตู้ไปรษณีย์ริมถนน (${incomingNewIds.length} ฉบับ)! เดินไปกด E หรือคลิกที่ตู้ไปรษณีย์เพื่อเปิดอ่านได้เลย`,
            'house'
          );
        }

        hasPolledGmailOnceRef.current = true;
        knownGmailUnreadIdsRef.current = new Set(status.latestUnreadIds);
      } catch (err) {
        if (err instanceof GmailApiError) {
          if (err.status === 401) {
            handleYouTubeTokenExpired();
          } else if (err.status === 403 && err.isScopeError) {
            setGmailScopeMissing(true);
          }
        }
      }
    },
    [handleYouTubeTokenExpired, showToast, youtubeToken]
  );

  // Poll Gmail unread inbox status every 30s only while Cozy Desk is visible and signed in
  useEffect(() => {
    if (!isVisible || !youtubeToken || gmailScopeMissing) {
      if (!youtubeToken) {
        setGmailUnreadTotal(0);
        setGmailFreshArrival(false);
        knownGmailUnreadIdsRef.current = new Set();
        hasPolledGmailOnceRef.current = false;
      }
      return;
    }

    void syncGmailUnreadStatus(youtubeToken);
    const interval = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void syncGmailUnreadStatus(youtubeToken);
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [gmailScopeMissing, isVisible, syncGmailUnreadStatus, youtubeToken]);

  const handleMarkMailRead = useCallback((messageId: string, wasUnread: boolean) => {
    setLocallyReadMailIds((prev: Set<string>) => {
      if (prev.has(messageId)) return prev;
      const next = new Set(prev);
      next.add(messageId);
      return next;
    });
    if (wasUnread) {
      setLocallyReadUnreadIds((prev: Set<string>) => {
        if (prev.has(messageId)) return prev;
        const next = new Set(prev);
        next.add(messageId);
        return next;
      });
    }
  }, []);

  const handleMarkAllMailRead = useCallback(
    (messageIds: string[]) => {
      if (messageIds.length > 0) {
        setLocallyReadMailIds((prev: Set<string>) => {
          const next = new Set(prev);
          for (const id of messageIds) next.add(id);
          return next;
        });
      }
      setLocallyReadUnreadIds(new Set());
      setSuppressedUnreadBaseline?.(gmailUnreadTotal);
      setGmailFreshArrival(false);
    },
    [gmailUnreadTotal]
  );

  const baseUnread =
    suppressedUnreadBaseline !== null
      ? Math.max(0, gmailUnreadTotal - suppressedUnreadBaseline)
      : gmailUnreadTotal;
  const effectiveMailboxUnreadCount = Math.max(0, baseUnread - locallyReadUnreadIds.size);

  const syncGoogleTasksForMina = useCallback(
    async (tokenOverride?: string | null): Promise<GoogleTaskListWithTasks[] | null> => {
      const token = tokenOverride ?? youtubeToken;
      if (!token) {
        setSyncedTaskLists(null);
        setTasksSyncError(null);
        return null;
      }
      setIsSyncingTasks(true);
      setTasksSyncError(null);
      try {
        const lists = await fetchAllTaskListsWithTasks(token);
        setTasksScopeMissing?.(false);
        setSyncedTaskLists(lists);
        return lists;
      } catch (err) {
        if (err instanceof GoogleTasksApiError && err.status === 401) {
          handleYouTubeTokenExpired();
          setTasksSyncError('สิทธิ์ Google Tasks หมดอายุ กรุณาเข้าสู่ระบบใหม่');
        } else if (err instanceof GoogleTasksApiError && err.status === 403) {
          setTasksScopeMissing?.(true);
          setTasksSyncError(err.message);
        } else {
          setTasksSyncError(
            err instanceof Error ? err.message : 'ดึงข้อมูล Google Tasks ไม่สำเร็จชั่วคราว'
          );
        }
        return null;
      } finally {
        setIsSyncingTasks(false);
      }
    },
    [handleYouTubeTokenExpired, setTasksScopeMissing, youtubeToken]
  );

  // Auto-sync Google Tasks whenever signed in, opening Mina's Workspace, or refocusing the window
  useEffect(() => {
    if (!youtubeToken || tasksScopeMissing) {
      if (!youtubeToken) {
        setSyncedTaskLists(null);
        setTasksSyncError(null);
      }
      return;
    }
    if (gameState === 'WORKING' || !syncedTaskLists) {
      void syncGoogleTasksForMina(youtubeToken);
    }

    if (gameState !== 'WORKING') return;

    const handleWindowFocus = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void syncGoogleTasksForMina(youtubeToken);
    };
    window.addEventListener('focus', handleWindowFocus);
    return () => {
      window.removeEventListener('focus', handleWindowFocus);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [youtubeToken, gameState, tasksScopeMissing]);

  return {
    syncGmailUnreadStatus,
    handleMarkMailRead,
    handleMarkAllMailRead,
    effectiveMailboxUnreadCount,
    syncGoogleTasksForMina,
  };
}
