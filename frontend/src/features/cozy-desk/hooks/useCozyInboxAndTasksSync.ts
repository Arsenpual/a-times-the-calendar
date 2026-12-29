import { useCallback, useEffect } from 'react';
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

  // Plan A (Google OAuth Least-Privilege Compliance):
  // T.i.M.E.S. does not request the restricted `gmail.readonly` scope in production.
  // The roadside mailbox acts as a direct launcher to Gmail without polling inbox contents.
  const syncGmailUnreadStatus = useCallback(
    async (_tokenOverride?: string | null) => {
      setGmailUnreadTotal(0);
      setGmailFreshArrival(false);
      setGmailScopeMissing(false);
    },
    [setGmailFreshArrival, setGmailScopeMissing, setGmailUnreadTotal]
  );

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
