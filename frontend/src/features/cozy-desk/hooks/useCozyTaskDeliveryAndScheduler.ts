import { useCallback, useEffect, useRef } from 'react';
import type {
  AssistantTaskDelivery,
  ChatMessage,
  GoogleTask,
  TaskAssistantId,
} from '../types/game';
import {
  formatTaskDeliveryChatMessage,
  formatThaiShortDateTime,
  markMinaTaskStatusInNotes,
  markTaskDeliveredInChat,
  parseMinaTaskMeta,
} from '../lib/minaTaskScheduler';
import { formatSleepTimeSummary } from '../api/sleepLogsApi';
import { soundEngine } from '../lib/sound';
import { compileSleepLogsCollection } from '../lib/sleepReportCompiler';
import {
  fetchAllTaskListsWithTasks,
  GoogleTasksApiError,
  updateTask,
  type GoogleTaskListWithTasks,
} from '../api/tasksApi';
import { cozyApiFetch } from '../api/cozyApi';
import {
  isAssistantAvailableInCurrentEnv,
  isLocalDevAssistantsEnabled,
  LOCAL_DEV_ONLY_MESSAGE,
} from '../lib/devAssistantsGate';


export function useCozyTaskDeliveryAndScheduler(ctx: any) {
  const {
    setPlayerSeat,
    setMinaActionMenu,
    setMessages,
    workMode,
    setGameState,
    setAssistantMood,
    showMinaBubble,
    setDeliveredChatTaskAgy,
    setIsAntigravityOpen,
    setDeliveredChatTaskAiStudio,
    setIsAiStudioOpen,
    inFlightDeliveryRef,
    pendingDeliveriesRef,
    uiBlockersRef,
    setIsPinboardOpen,
    showToast,
    setDeliveryWalkCommand,
    isTvOpen,
    isDriveOpen,
    isMailboxOpen,
    isSleepLogOpen,
    isAntigravityOpen,
    isAiStudioOpen,
    gameState,
    setMinaSummonCommand,
    youtubeToken,
    runningMinaTaskIdsRef,
    setRunningMinaTaskIds,
    syncedTaskLists,
    todayIsoDate,
    timeOfDay,
    sleepLogs,
    setSyncedTaskLists,
    setMinaReadyReviewCount,
    setTasksBoardRefreshNonce,
    fetchCharacterStatuses,
    handleYouTubeTokenExpired,
    tasksScopeMissing = false,
    setTasksScopeMissing,
    setIsSleepLogOpen,
    handleUpdateCharacterActivity,
    googleUser,
    isScanningMinaTasksRef,
    setTasksSyncError,
  } = ctx;

  const deliverTaskToAssistantChat = useCallback(
    (delivery: AssistantTaskDelivery) => {
      const shortTitle =
        delivery.cleanTitle.length > 32
          ? `${delivery.cleanTitle.slice(0, 32)}…`
          : delivery.cleanTitle;

      setPlayerSeat(null);
      setMinaActionMenu(null);
      soundEngine.playEnterOffice();
      soundEngine.playMessageReceived();

      if (delivery.assistantId !== 'mina') {
        return;
      }
      const content = formatTaskDeliveryChatMessage(delivery);
      setMessages((prev) => [
        ...prev,
        {
          id: `mina-task-${delivery.id}`,
          role: 'assistant',
          content,
          mode: workMode,
          createdAt: Date.now(),
        },
      ]);
      setGameState('WORKING');
      setAssistantMood(delivery.success ? 'greeting' : 'idle');
      showMinaBubble(
        delivery.success
          ? `มาถึงแล้วครับ! ส่งงาน "${shortTitle}" ในแชทเรียบร้อยแล้ว`
          : `ขออภัยครับ มีข้อผิดพลาดในงาน "${shortTitle}" แจ้งในแชทแล้ว`,
        4500
      );
      window.setTimeout(() => {
        setAssistantMood((curr) => (curr === 'greeting' ? 'idle' : curr));
      }, 2000);
    },
    [showMinaBubble, workMode]
  );

  const dispatchNextDelivery = useCallback(() => {
    if (inFlightDeliveryRef.current || pendingDeliveriesRef.current.length === 0) {
      return;
    }
    const ui = uiBlockersRef.current;
    if (ui.isTvOpen || ui.isDriveOpen || ui.isMailboxOpen || ui.isSleepLogOpen) {
      return;
    }

    const next = pendingDeliveriesRef.current[0];
    const isTargetChatAlreadyOpen =
      (next.assistantId === 'mina' && ui.gameState === 'WORKING') ||
      (next.assistantId === 'antigravity' && ui.isAntigravityOpen) ||
      (next.assistantId === 'ai_studio' && ui.isAiStudioOpen);

    // If a DIFFERENT assistant's chat is currently open, wait until user finishes and closes it
    const isAnotherChatOpen =
      !isTargetChatAlreadyOpen &&
      (ui.gameState === 'WORKING' || ui.isAntigravityOpen || ui.isAiStudioOpen);
    if (isAnotherChatOpen) {
      return;
    }

    pendingDeliveriesRef.current.shift();

    if (ui.isPinboardOpen) {
      setIsPinboardOpen(false);
    }

    if (isTargetChatAlreadyOpen) {
      deliverTaskToAssistantChat(next);
      return;
    }

    inFlightDeliveryRef.current = next;
    const shortTitle =
      next.cleanTitle.length > 28 ? `${next.cleanTitle.slice(0, 28)}…` : next.cleanTitle;
    const bubbleText = next.success
      ? `ทำงาน "${shortTitle}" เสร็จแล้ว กำลังเดินไปส่งในแชทครับ!`
      : `งาน "${shortTitle}" พบข้อผิดพลาด กำลังเดินไปแจ้งในแชทครับ`;

    if (next.assistantId === 'mina') {
      showMinaBubble(bubbleText, 5500);
    }
    showToast(
      next.success
        ? `${next.assistantName} ทำงาน "${shortTitle}" เสร็จแล้ว — กำลังเดินมาเปิดแชทส่งงาน`
        : `${next.assistantName} พบข้อผิดพลาดระหว่างทำงาน "${shortTitle}" — กำลังเดินมาแจ้งในแชท`,
      next.assistantId === 'mina' ? 'mina' : 'house'
    );

    setDeliveryWalkCommand({
      id: next.id,
      assistantId: next.assistantId,
      bubbleText,
    });
  }, [deliverTaskToAssistantChat, showMinaBubble, showToast]);

  const enqueueTaskDelivery = useCallback(
    (delivery: AssistantTaskDelivery) => {
      pendingDeliveriesRef.current.push(delivery);
      dispatchNextDelivery();
    },
    [dispatchNextDelivery]
  );

  const handleAssistantDeliveryArrived = useCallback(
    (commandId: number, assistantId: TaskAssistantId) => {
      const pending = inFlightDeliveryRef.current;
      if (!pending || (pending.id !== commandId && pending.assistantId !== assistantId)) {
        return;
      }
      inFlightDeliveryRef.current = null;
      deliverTaskToAssistantChat(pending);
    },
    [deliverTaskToAssistantChat]
  );

  // Resume queued chat deliveries as soon as blocking modals or another assistant chat closes
  useEffect(() => {
    if (
      !isTvOpen &&
      !isDriveOpen &&
      !isMailboxOpen &&
      !isSleepLogOpen &&
      !isAntigravityOpen &&
      !isAiStudioOpen &&
      gameState === 'PLAYING'
    ) {
      dispatchNextDelivery();
    }
  }, [
    dispatchNextDelivery,
    gameState,
    isAiStudioOpen,
    isAntigravityOpen,
    isDriveOpen,
    isMailboxOpen,
    isSleepLogOpen,
    isTvOpen,
  ]);

  const handleOpenAssistantChatFromPinboard = useCallback(
    (assistantId: TaskAssistantId) => {
      soundEngine.playInteract();
      setIsPinboardOpen(false);
      setPlayerSeat(null);
      if (assistantId === 'mina') {
        setGameState('WORKING');
        setMinaSummonCommand({ id: Date.now(), mode: 'chat_then_walk' });
      } else if (!isLocalDevAssistantsEnabled()) {
        showToast(LOCAL_DEV_ONLY_MESSAGE, 'house');
      } else if (assistantId === 'antigravity') {
        setIsAntigravityOpen(true);
      } else {
        setIsAiStudioOpen(true);
      }
    },
    []
  );

  const countMinaReadyReviewTasks = useCallback((lists: GoogleTaskListWithTasks[]): number => {
    let total = 0;
    for (const list of lists) {
      for (const task of list.tasks) {
        if (task.status === 'completed') continue;
        const meta = parseMinaTaskMeta(task);
        if (meta.assignedToMina && meta.status === 'ready_for_review') {
          total += 1;
        }
      }
    }
    return total;
  }, []);

  const executeMinaScheduledTask = useCallback(
    async (
      taskListId: string,
      task: GoogleTask,
      options?: { triggerSource?: 'schedule' | 'manual'; refineInstruction?: string }
    ) => {
      if (!youtubeToken || runningMinaTaskIdsRef.current.has(task.id)) {
        return;
      }

      runningMinaTaskIdsRef.current.add(task.id);
      setRunningMinaTaskIds(Array.from(runningMinaTaskIdsRef.current));

      const shortTitle = task.title.length > 36 ? `${task.title.slice(0, 36)}…` : task.title;
      const meta = parseMinaTaskMeta(task);
      if (!meta.assignedToMina) {
        runningMinaTaskIdsRef.current.delete(task.id);
        setRunningMinaTaskIds(Array.from(runningMinaTaskIdsRef.current));
        return false;
      }
      const assistantLabel = meta.assistantName;
      const refineInstruction = options?.refineInstruction?.trim() || '';

      setAssistantMood('thinking');
      showMinaBubble(
        refineInstruction
          ? `รับทราบครับ! ${assistantLabel} กำลังปรับปรุงผลงาน "${shortTitle}" ตามคำสั่งใหม่อยู่ครับ`
          : options?.triggerSource === 'manual'
            ? `รับทราบครับ! ${assistantLabel} เริ่มทำงาน "${shortTitle}" แล้ว เสร็จแล้วจะเขียนสรุปลงโน้ต Task ให้นะครับ`
            : `ถึงเวลานัดแล้วครับ! ${assistantLabel} เริ่มทำงานตาม Task "${shortTitle}" แล้วนะครับ`,
        5500
      );

      try {
        const pendingTasksContext: Array<{
          listTitle: string;
          title: string;
          dueDate?: string;
        }> = [];
        for (const list of syncedTaskLists ?? []) {
          for (const item of list.tasks) {
            if (item.id === task.id || item.status === 'completed') continue;
            pendingTasksContext.push({
              listTitle: list.title,
              title: item.title,
              dueDate: item.due ? item.due.slice(0, 10) : undefined,
            });
            if (pendingTasksContext.length >= 25) break;
          }
          if (pendingTasksContext.length >= 25) break;
        }

        const res = await cozyApiFetch('/api/assistant/execute-task', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assistantId: meta.assistantId,
            title: meta.cleanTaskTitle || task.title,
            notes: meta.userPromptNotes,
            dueDate: meta.scheduledDateIso ?? undefined,
            scheduledTime: meta.scheduledTime ?? undefined,
            localDate: todayIsoDate,
            timeOfDay,
            sleepLogsContext: sleepLogs.slice(0, 14),
            pendingTasksContext,
            ...(refineInstruction ? { refineInstruction } : {}),
            ...(refineInstruction && meta.minaSummary
              ? { previousSummary: meta.minaSummary }
              : {}),
          }),
        });

        if (!res.ok) {
          let errMsg = `${assistantLabel} ไม่สามารถรันงานตาม Task ได้ในขณะนี้`;
          try {
            const payload = (await res.json()) as { error?: string };
            if (payload.error) errMsg = payload.error;
          } catch {
            // Keep default message
          }
          throw new Error(errMsg);
        }

        const data = (await res.json()) as { summary?: string };
        const summaryText = (data.summary ?? '').trim();
        if (!summaryText) {
          throw new Error(`ไม่ได้รับข้อความสรุปผลงานจาก ${assistantLabel}`);
        }

        const completedDate = new Date();
        const updatedNotes = markTaskDeliveredInChat(task, completedDate);

        // Keep Task notes clean with chat-delivery status while keeping status='needsAction' so user reviews in chat & checks off manually
        const updatedTask = await updateTask(youtubeToken, taskListId, task.id, {
          notes: updatedNotes,
        });

        setSyncedTaskLists((prev) => {
          if (!prev) return prev;
          const nextLists = prev.map((list) =>
            list.id !== taskListId
              ? list
              : {
                  ...list,
                  tasks: list.tasks.map((t) => (t.id === task.id ? updatedTask : t)),
                }
          );
          setMinaReadyReviewCount(countMinaReadyReviewTasks(nextLists));
          return nextLists;
        });

        setTasksBoardRefreshNonce((n) => n + 1);
        void fetchCharacterStatuses();

        enqueueTaskDelivery({
          id: Date.now(),
          assistantId: meta.assistantId,
          assistantName: assistantLabel,
          taskListId,
          taskId: task.id,
          taskTitle: task.title,
          cleanTitle: meta.cleanTaskTitle || task.title,
          scheduledTime: meta.scheduledTime,
          completedAtLabel: formatThaiShortDateTime(completedDate),
          success: true,
          summary: summaryText,
        });
      } catch (err) {
        if (err instanceof GoogleTasksApiError && (err.status === 401 || err.status === 403)) {
          handleYouTubeTokenExpired();
        }
        const msg =
          err instanceof Error
            ? err.message
            : `เกิดข้อผิดพลาดระหว่างให้ ${assistantLabel} ทำงานตาม Task`;
        // Persist failed status in Google Tasks notes so scheduled polling does not infinitely retry every 20s
        if (!(err instanceof GoogleTasksApiError && (err.status === 401 || err.status === 403))) {
          try {
            const failedNotes = markMinaTaskStatusInNotes(task, 'failed', msg);
            const failedTask = await updateTask(youtubeToken, taskListId, task.id, {
              notes: failedNotes,
            });
            setSyncedTaskLists((prev) =>
              prev
                ? prev.map((list) =>
                    list.id !== taskListId
                      ? list
                      : {
                          ...list,
                          tasks: list.tasks.map((t) => (t.id === task.id ? failedTask : t)),
                        }
                  )
                : prev
            );
            setTasksBoardRefreshNonce((n) => n + 1);
          } catch {
            // Ignore secondary update failure
          }
        }
        enqueueTaskDelivery({
          id: Date.now(),
          assistantId: meta.assistantId,
          assistantName: assistantLabel,
          taskListId,
          taskId: task.id,
          taskTitle: task.title,
          cleanTitle: meta.cleanTaskTitle || task.title,
          scheduledTime: meta.scheduledTime,
          completedAtLabel: formatThaiShortDateTime(new Date()),
          success: false,
          errorMessage: msg,
        });
      } finally {
        runningMinaTaskIdsRef.current.delete(task.id);
        setRunningMinaTaskIds(Array.from(runningMinaTaskIdsRef.current));
        setAssistantMood('idle');
      }
    },
    [
      countMinaReadyReviewTasks,
      enqueueTaskDelivery,
      fetchCharacterStatuses,
      handleYouTubeTokenExpired,
      showMinaBubble,
      sleepLogs,
      syncedTaskLists,
      timeOfDay,
      todayIsoDate,
      youtubeToken,
    ]
  );

  const runningSleepAnalysisRef = useRef(false);

  const handleAskMinaAnalyzeSleep = useCallback(async () => {
    if (runningSleepAnalysisRef.current || sleepLogs.length === 0) return;
    runningSleepAnalysisRef.current = true;

    const totalDays = sleepLogs.length;
    const taskTitle = `รวบรวมข้อมูลการนอนทั้งหมด (${totalDays} วัน)`;
    soundEngine.playInteract();
    setIsSleepLogOpen(false);
    setGameState('PLAYING');
    showMinaBubble(`รับทราบครับ! รวบรวมข้อมูลการนอน ${totalDays} วันเรียบร้อยแล้ว เดี๋ยวเดินไปส่งในแชทนะครับ`, 4500);
    showToast(`มีน่ารวบรวมข้อมูลการนอน ${totalDays} วันเรียบร้อยแล้ว — กำลังเดินมาส่งในแชท`, 'mina');

    try {
      const compiledText = compileSleepLogsCollection(sleepLogs);
      if (!compiledText) {
        throw new Error('ไม่พบข้อมูลการนอนสำหรับรวบรวม');
      }

      enqueueTaskDelivery({
        id: Date.now(),
        assistantId: 'mina',
        assistantName: 'มีน่า (Mina)',
        taskListId: 'sleep-analysis',
        taskId: `sleep-collection-${Date.now()}`,
        taskTitle,
        cleanTitle: taskTitle,
        scheduledTime: null,
        completedAtLabel: formatThaiShortDateTime(new Date()),
        success: true,
        summary: compiledText,
      });
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'เกิดข้อผิดพลาดระหว่างรวบรวมข้อมูลการนอน';
      enqueueTaskDelivery({
        id: Date.now(),
        assistantId: 'mina',
        assistantName: 'มีน่า (Mina)',
        taskListId: 'sleep-analysis',
        taskId: `sleep-collection-${Date.now()}`,
        taskTitle,
        cleanTitle: taskTitle,
        scheduledTime: null,
        completedAtLabel: formatThaiShortDateTime(new Date()),
        success: false,
        errorMessage: msg,
      });
    } finally {
      runningSleepAnalysisRef.current = false;
    }
  }, [
    enqueueTaskDelivery,
    showMinaBubble,
    showToast,
    sleepLogs,
  ]);

  const scanAndRunDueMinaTasks = useCallback(async () => {
    if (
      !googleUser ||
      !youtubeToken ||
      tasksScopeMissing ||
      gameState === 'TITLE_MENU' ||
      isScanningMinaTasksRef.current
    ) {
      return;
    }
    isScanningMinaTasksRef.current = true;
    try {
      const lists = await fetchAllTaskListsWithTasks(youtubeToken);
      setTasksScopeMissing?.(false);
      setSyncedTaskLists(lists);
      setTasksSyncError(null);
      setMinaReadyReviewCount(countMinaReadyReviewTasks(lists));

      const dueItems: Array<{ listId: string; task: GoogleTask; scheduledAtMs: number }> = [];
      const nowMs = Date.now();
      for (const list of lists) {
        for (const task of list.tasks) {
          if (task.status === 'completed') continue;
          if (runningMinaTaskIdsRef.current.has(task.id)) continue;
          const meta = parseMinaTaskMeta(task, nowMs);
          if (meta.isDueNow) {
            dueItems.push({
              listId: list.id,
              task,
              scheduledAtMs: meta.scheduledAtMs ?? nowMs,
            });
          }
        }
      }

      dueItems.sort((a, b) => a.scheduledAtMs - b.scheduledAtMs);

      for (const item of dueItems.slice(0, 2)) {
        await executeMinaScheduledTask(item.listId, item.task, { triggerSource: 'schedule' });
      }
    } catch (err) {
      if (err instanceof GoogleTasksApiError) {
        if (err.status === 401) {
          handleYouTubeTokenExpired();
        } else if (err.status === 403) {
          setTasksScopeMissing?.(true);
          setTasksSyncError(err.message);
        }
      }
    } finally {
      isScanningMinaTasksRef.current = false;
    }
  }, [
    countMinaReadyReviewTasks,
    executeMinaScheduledTask,
    gameState,
    googleUser,
    handleYouTubeTokenExpired,
    setTasksScopeMissing,
    setTasksSyncError,
    tasksScopeMissing,
    youtubeToken,
  ]);

  useEffect(() => {
    if (!googleUser || !youtubeToken || tasksScopeMissing || gameState === 'TITLE_MENU') {
      if (!googleUser || !youtubeToken || gameState === 'TITLE_MENU') {
        setMinaReadyReviewCount(0);
      }
      return;
    }

    void scanAndRunDueMinaTasks();
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void scanAndRunDueMinaTasks();
    }, 20_000);

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void scanAndRunDueMinaTasks();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [gameState, googleUser, scanAndRunDueMinaTasks, youtubeToken]);

  return {
    deliverTaskToAssistantChat,
    dispatchNextDelivery,
    enqueueTaskDelivery,
    handleAssistantDeliveryArrived,
    handleOpenAssistantChatFromPinboard,
    countMinaReadyReviewTasks,
    executeMinaScheduledTask,
    handleAskMinaAnalyzeSleep,
    scanAndRunDueMinaTasks,
  };
}
