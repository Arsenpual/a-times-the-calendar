import { useCallback, useEffect, useRef } from 'react';
import type { AssistantTaskDelivery, TaskAssistantId } from '../types/game';
import { soundEngine } from '../lib/sound';
import { compileSleepLogsCollection } from '../lib/sleepReportCompiler';
import { fetchAllTaskListsWithTasks, GoogleTasksApiError } from '../api/tasksApi';
import { isMinaLocalhostAllowed, MINA_LOCALHOST_ONLY_MESSAGE } from '../lib/minaAvailability';

function formatThaiShortDateTime(date = new Date()): string {
  const dateLabel = date.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
  });
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${dateLabel} ${hh}:${mm} น.`;
}

function formatDeliveryChatMessage(delivery: AssistantTaskDelivery): string {
  if (!delivery.success) {
    return [
      `⚠️ **แจ้งข้อผิดพลาดระหว่างรวบรวมข้อมูลการนอน: ${delivery.cleanTitle}**`,
      `🕒 เวลาที่ตรวจพบ: ${delivery.completedAtLabel}`,
      '',
      `**สาเหตุ:** ${delivery.errorMessage || 'ไม่สามารถดำเนินงานได้ในขณะนี้'}`,
      '',
      'สามารถกดรวบรวมข้อมูลการนอนใหม่อีกครั้งจากสมุดบันทึกการนอนได้เลยครับ',
    ].join('\n');
  }

  return [
    `🌙 **รวบรวมข้อมูลการนอน: ${delivery.cleanTitle}**`,
    `✅ เสร็จเมื่อ ${delivery.completedAtLabel}`,
    '',
    (delivery.summary ?? '').trim(),
    '',
    '---',
    'สามารถคัดลอก เก็บเป็นดราฟต์ หรือส่งออกลง Google Docs / Sheets ได้เลยครับ',
  ].join('\n');
}

export function useCozyTaskDeliveryAndScheduler(ctx: any) {
  const {
    setPlayerSeat,
    setMinaActionMenu,
    setMessages,
    workMode,
    setGameState,
    setAssistantMood,
    showMinaBubble,
    inFlightDeliveryRef,
    pendingDeliveriesRef,
    uiBlockersRef,
    setIsPinboardOpen,
    showToast,
    setDeliveryWalkCommand,
    isTvOpen,
    isGymSpeakerOpen,
    isDriveOpen,
    isMailboxOpen,
    isSleepLogOpen,
    isPrivateNotesOpen,
    gameState,
    setMinaSummonCommand,
    youtubeToken,
    sleepLogs,
    setSyncedTaskLists,
    setMinaReadyReviewCount,
    handleYouTubeTokenExpired,
    tasksScopeMissing = false,
    setTasksScopeMissing,
    setIsSleepLogOpen,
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
      const content = formatDeliveryChatMessage(delivery);
      setMessages((prev: any[]) => [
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
          ? `มาถึงแล้วครับ! ส่ง "${shortTitle}" ในแชทเรียบร้อยแล้ว`
          : `ขออภัยครับ มีข้อผิดพลาดใน "${shortTitle}" แจ้งในแชทแล้ว`,
        4500
      );
      window.setTimeout(() => {
        setAssistantMood((curr: string) => (curr === 'greeting' ? 'idle' : curr));
      }, 2000);
    },
    [showMinaBubble, workMode]
  );

  const dispatchNextDelivery = useCallback(() => {
    if (inFlightDeliveryRef.current || pendingDeliveriesRef.current.length === 0) {
      return;
    }
    const ui = uiBlockersRef.current;
    if (
      ui.isTvOpen ||
      ui.isGymSpeakerOpen ||
      ui.isDriveOpen ||
      ui.isMailboxOpen ||
      ui.isSleepLogOpen ||
      ui.isPrivateNotesOpen
    ) {
      return;
    }

    const next = pendingDeliveriesRef.current[0];
    const isTargetChatAlreadyOpen = ui.gameState === 'WORKING';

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
      ? `เตรียม "${shortTitle}" เสร็จแล้ว กำลังเดินไปส่งในแชทครับ!`
      : `รายการ "${shortTitle}" พบข้อผิดพลาด กำลังเดินไปแจ้งในแชทครับ`;

    if (next.assistantId === 'mina') {
      showMinaBubble(bubbleText, 5500);
    }
    showToast(
      next.success
        ? `${next.assistantName} เตรียม "${shortTitle}" เสร็จแล้ว — กำลังเดินมาเปิดแชทส่งงาน`
        : `${next.assistantName} พบข้อผิดพลาดระหว่างดำเนินการ "${shortTitle}" — กำลังเดินมาแจ้งในแชท`,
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

  // Resume queued chat deliveries as soon as blocking modals close
  useEffect(() => {
    if (
      !isTvOpen &&
      !isGymSpeakerOpen &&
      !isDriveOpen &&
      !isMailboxOpen &&
      !isSleepLogOpen &&
      !isPrivateNotesOpen &&
      gameState === 'PLAYING'
    ) {
      dispatchNextDelivery();
    }
  }, [
    dispatchNextDelivery,
    gameState,
    isDriveOpen,
    isGymSpeakerOpen,
    isMailboxOpen,
    isPrivateNotesOpen,
    isSleepLogOpen,
    isTvOpen,
  ]);

  const handleOpenAssistantChatFromPinboard = useCallback(
    (_assistantId?: TaskAssistantId | string) => {
      if (!isMinaLocalhostAllowed()) {
        soundEngine.playInteract();
        showToast(MINA_LOCALHOST_ONLY_MESSAGE, 'mina');
        return;
      }
      soundEngine.playInteract();
      setIsPinboardOpen(false);
      setPlayerSeat(null);
      setGameState('WORKING');
      setMinaSummonCommand({ id: Date.now(), mode: 'chat_then_walk' });
    },
    [showToast]
  );

  const runningSleepAnalysisRef = useRef(false);

  const handleAskMinaAnalyzeSleep = useCallback(async () => {
    if (!isMinaLocalhostAllowed()) {
      showMinaBubble(MINA_LOCALHOST_ONLY_MESSAGE, 4200);
      showToast(MINA_LOCALHOST_ONLY_MESSAGE, 'mina');
      return;
    }
    if (runningSleepAnalysisRef.current || sleepLogs.length === 0) return;
    runningSleepAnalysisRef.current = true;

    const totalDays = sleepLogs.length;
    const taskTitle = `รวบรวมข้อมูลการนอนทั้งหมด (${totalDays} วัน)`;
    soundEngine.playInteract();
    setIsSleepLogOpen(false);
    setGameState('PLAYING');
    showMinaBubble(`รับทราบครับ! รวบรวมข้อมูลการนอน ${totalDays} วันเรียบร้อยแล้ว เดี๋ยวเดินไปส่งในแชทนะครับ`, 4500);
    showToast(`MR. Zettascale refacterรวบรวมข้อมูลการนอน ${totalDays} วันเรียบร้อยแล้ว — กำลังเดินมาส่งในแชท`, 'mina');

    try {
      const compiledText = compileSleepLogsCollection(sleepLogs);
      if (!compiledText) {
        throw new Error('ไม่พบข้อมูลการนอนสำหรับรวบรวม');
      }

      enqueueTaskDelivery({
        id: Date.now(),
        assistantId: 'mina',
        assistantName: 'MR. Zettascale refacter',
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
        assistantName: 'MR. Zettascale refacter',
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
  }, [enqueueTaskDelivery, showMinaBubble, showToast, sleepLogs]);

  // Sync Google Tasks lists only (no automatic AI task delegation or execution)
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
      setMinaReadyReviewCount(0);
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
    gameState,
    googleUser,
    handleYouTubeTokenExpired,
    setMinaReadyReviewCount,
    setSyncedTaskLists,
    setTasksScopeMissing,
    setTasksSyncError,
    tasksScopeMissing,
    youtubeToken,
  ]);

  useEffect(() => {
    if (!googleUser || !youtubeToken || tasksScopeMissing || gameState === 'TITLE_MENU') {
      setMinaReadyReviewCount(0);
      return;
    }

    void scanAndRunDueMinaTasks();
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void scanAndRunDueMinaTasks();
    }, 30_000);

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
  }, [gameState, googleUser, scanAndRunDueMinaTasks, setMinaReadyReviewCount, tasksScopeMissing, youtubeToken]);

  const executeMinaScheduledTask = useCallback(async () => false, []);

  return {
    deliverTaskToAssistantChat,
    dispatchNextDelivery,
    enqueueTaskDelivery,
    handleAssistantDeliveryArrived,
    handleOpenAssistantChatFromPinboard,
    executeMinaScheduledTask,
    handleAskMinaAnalyzeSleep,
    scanAndRunDueMinaTasks,
  };
}
