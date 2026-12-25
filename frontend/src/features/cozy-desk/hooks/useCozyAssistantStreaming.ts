import { useCallback, useEffect } from 'react';
import type { ChatMessage, GymMusicTrack, SavedDraft, WorkMode } from '../types/game';
import { fetchGmailUnreadStatus, GmailApiError } from '../api/gmailApi';
import { soundEngine } from '../lib/sound';
import { createTask, fetchAllTaskListsWithTasks, GoogleTasksApiError } from '../api/tasksApi';
import { cozyApiFetch } from '../api/cozyApi';
import { applyMinaKnowledgeMeta, executeMinaGeneralQuestion } from '../api/productKnowledgeApi';
import { executeMinaDailySummary, executeMinaVisualOverview } from '../lib/minaDailySummary';
import { summarizeMinaTask } from '../lib/cozyDeskDefaults';
import { isMinaLocalhostAllowed, MINA_LOCALHOST_ONLY_MESSAGE } from '../lib/minaAvailability';
import { buildClientClockSnapshot } from '../lib/realTimeClock';

export function useCozyAssistantStreaming(ctx: any) {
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
    setGameState,
    showMinaBubble,
    muted,
    setMuted,
    abortControllerRef,
    setMessages,
    setIsStreaming,
    setApiError,
    setAssistantMood,
    handleUpdateCharacterActivity,
    timeOfDay,
    sleepLogs,
    assistantPrivateNotes = [],
    fetchCharacterStatuses,
    todayIsoDate,
    setMinaMission,
    scanAndRunDueMinaTasks,
    setExtraPinCount,
    messages,
    workMode,
    isStreaming,
    setDrafts,
    cozyActivityAssistantBridge,
    screenContext = null,
    isVisible = true,
    onAiPlayGymMusic,
    onAiStopGymMusic,
    onAiPlaylistsUpdated,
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
    setLocallyReadMailIds((prev) => {
      if (prev.has(messageId)) return prev;
      const next = new Set(prev);
      next.add(messageId);
      return next;
    });
    if (wasUnread) {
      setLocallyReadUnreadIds((prev) => {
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

  const handleToggleWorkspace = () => {
    if (gameState !== 'WORKING') return;
    soundEngine.playInteract();
    setGameState('PLAYING');
    showMinaBubble('ถ้ามีอะไรให้ช่วย เดินมาเรียกได้เสมอนะครับ', 3200);
  };

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundEngine.setMuted(next);
  };

  const streamAssistantResponse = useCallback(
    async (historyToSend: ChatMessage[], mode: WorkMode) => {
      if (!isMinaLocalhostAllowed()) { setApiError(MINA_LOCALHOST_ONLY_MESSAGE); return; }
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const assistantMsgId = `assistant-${Date.now()}`;
      setMessages((prev) => [
        ...prev,
        {
          id: assistantMsgId,
          role: 'assistant',
          content: '',
          mode,
          createdAt: Date.now(),
        },
      ]);

      const latestUserMessage = [...historyToSend].reverse().find((m) => m.role === 'user');
      const taskSummary = summarizeMinaTask(latestUserMessage?.content ?? '', mode);

      setIsStreaming(true);
      setApiError(null);
      setAssistantMood('thinking');
      handleUpdateCharacterActivity('mina', {
        busy: true,
        taskLabel: taskSummary,
        errorReason: null,
        errorCode: null,
      });

      let accumulated = '';
      let receivedProposal = false;

      const clockSnapshot = buildClientClockSnapshot(new Date());
      const localDate = clockSnapshot.localDate;

      type TasksContextPayload =
        | { status: 'not_signed_in' | 'auth_expired' | 'unavailable'; errorDetail?: string }
        | {
            status: 'connected';
            lists: Array<{
              id: string;
              title: string;
              tasks: Array<{
                id: string;
                title: string;
                status: 'needsAction' | 'completed';
                due?: string;
                notes?: string;
                updated?: string;
                parent?: string;
              }>;
            }>;
          };

      const serializeLists = (
        lists: GoogleTaskListWithTasks[]
      ): Extract<TasksContextPayload, { status: 'connected' }> => ({
        status: 'connected',
        lists: lists.map((list) => ({
          id: list.id,
          title: list.title,
          tasks: list.tasks.map((t) => ({
            id: t.id,
            title: t.title,
            status: t.status,
            ...(t.due ? { due: t.due } : {}),
            ...(t.notes ? { notes: t.notes } : {}),
            ...(t.updated ? { updated: t.updated } : {}),
            ...(t.parent ? { parent: t.parent } : {}),
          })),
        })),
      });

      try {
        let tasksContext: TasksContextPayload = { status: 'not_signed_in' };
        if (youtubeToken) {
          let timeoutId: number | undefined;
          try {
            const listsWithTasks = await Promise.race([
              fetchAllTaskListsWithTasks(youtubeToken),
              new Promise<never>((_, reject) => {
                timeoutId = window.setTimeout(() => reject(new Error('TASKS_TIMEOUT')), 10_000);
              }),
            ]);
            setSyncedTaskLists(listsWithTasks);
            setTasksSyncError(null);
            tasksContext = serializeLists(listsWithTasks);
          } catch (err) {
            if (err instanceof GoogleTasksApiError && err.status === 401) {
              handleYouTubeTokenExpired();
              tasksContext = { status: 'auth_expired' };
            } else if (err instanceof GoogleTasksApiError && err.status === 403) {
              setTasksScopeMissing?.(true);
              setTasksSyncError(err.message);
              tasksContext = { status: 'unavailable', errorDetail: err.message };
            } else if (syncedTaskLists) {
              // Fall back to fresh in-session snapshot if live refresh transiently timed out
              tasksContext = serializeLists(syncedTaskLists);
            } else {
              tasksContext = {
                status: 'unavailable',
                errorDetail: err instanceof Error ? err.message : undefined,
              };
            }
          } finally {
            if (timeoutId !== undefined) {
              window.clearTimeout(timeoutId);
            }
          }
        }

        if (controller.signal.aborted) {
          return;
        }

        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          ...(youtubeToken ? { 'X-Google-Access-Token': youtubeToken } : {}),
        };

        const res = await cozyApiFetch('/api/assistant/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            messages: historyToSend.map((m) => ({
              role: m.role,
              content: m.content,
            })),
            mode,
            timeOfDay,
            realTimeOfDay: clockSnapshot.realTimeOfDay,
            localDate,
            localTime: clockSnapshot.localTime,
            localTimeSeconds: clockSnapshot.localTimeSeconds,
            timeZone: clockSnapshot.timeZone,
            utcOffsetMinutes: clockSnapshot.utcOffsetMinutes,
            clientNowIso: clockSnapshot.clientNowIso,
            tasksContext,
            sleepLogsContext: sleepLogs.slice(0, 14),
            privateNotesContext: Array.isArray(assistantPrivateNotes)
              ? assistantPrivateNotes
                  .filter((note: any) => note && note.includeInAiContext === true)
                  .slice(0, 20)
                  .map((note: any) => ({
                    title: note.title,
                    content: note.content,
                    category: note.category,
                    pinned: note.pinned,
                    includeInAiContext: true,
                  }))
              : [],
            ...(screenContext ? { screenContext } : {}),
          }),
          signal: controller.signal,
        });

        if (!res.ok) {
          let errMsg = 'ไม่สามารถเชื่อมต่อกับผู้ช่วย AI ได้ในขณะนี้';
          try {
            const payload = (await res.json()) as { error?: string };
            if (payload.error) errMsg = payload.error;
          } catch {
            // Keep default message
          }
          throw new Error(errMsg);
        }

        const reader = res.body?.getReader();
        if (!reader) {
          throw new Error('ไม่พบสตรีมข้อมูลตอบกลับจากเซิร์ฟเวอร์');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split('\n\n');
          buffer = events.pop() ?? '';

          for (const rawEvent of events) {
            const dataLine = rawEvent
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!dataLine) continue;

            const parsed = JSON.parse(dataLine.slice(6)) as {
              type:
                | 'chunk'
                | 'done'
                | 'error'
                | 'task_proposal'
                | 'usage'
                | 'meta'
                | 'tool_status'
                | 'visual_overview'
                | 'music_action';
              text?: string;
              error?: string;
              label?: string;
              source?: 'ai' | 'knowledge';
              matchedQuestion?: string;
              date?: string;
              title?: string;
              svg?: string;
              task?: { title: string; notes?: string; dueDate?: string; assignToMina?: boolean; assistantId?: TaskAssistantId; scheduledTime?: string };
              action?: {
                type: 'play' | 'stop' | 'playlist_updated';
                track?: GymMusicTrack;
                playlistId?: string;
                playlistTitle?: string;
                playlistUpdated?: boolean;
              };
            };

            if (parsed.type === 'error') throw new Error(parsed.error || 'เกิดข้อผิดพลาดระหว่างรับคำตอบจาก Gemini API');
            if (parsed.type === 'usage') continue;
            if (parsed.type === 'tool_status' && typeof parsed.label === 'string' && parsed.label.trim()) {
              showMinaBubble(parsed.label.trim(), 4500);
              handleUpdateCharacterActivity('mina', {
                busy: true,
                taskLabel: parsed.label.trim(),
                errorReason: null,
                errorCode: null,
              });
              continue;
            }
            if (parsed.type === 'music_action' && parsed.action) {
              const musicAction = parsed.action;
              if (musicAction.type === 'play' && musicAction.track) {
                onAiPlayGymMusic?.(musicAction.track);
                if (musicAction.playlistUpdated) {
                  onAiPlaylistsUpdated?.(musicAction.track.title);
                }
                const currentTitle =
                  musicAction.track.queueTracks?.[musicAction.track.queueIndex ?? 0]?.title ||
                  musicAction.track.title;
                showToast(`ผู้ช่วย AI เปิดเพลง "${currentTitle}" บนตู้ลำโพงยิมแล้วครับ`, 'mina');
              } else if (musicAction.type === 'stop') {
                onAiStopGymMusic?.();
                showToast('ผู้ช่วย AI หยุดเล่นเพลงบนตู้ลำโพงยิมแล้วครับ', 'mina');
              } else if (musicAction.type === 'playlist_updated') {
                onAiPlaylistsUpdated?.(musicAction.playlistTitle);
                if (musicAction.playlistTitle) {
                  showToast(`อัปเดตเพลย์ลิสต์ "${musicAction.playlistTitle}" บน YouTube Music แล้วครับ`, 'mina');
                }
              }
              continue;
            }
            if (parsed.type === 'meta' && parsed.source === 'knowledge') {
              setMessages((prev) =>
                applyMinaKnowledgeMeta(prev, assistantMsgId, latestUserMessage?.id, parsed.matchedQuestion, latestUserMessage?.content || '')
              );
              continue;
            }

            if (parsed.type === 'task_proposal' && parsed.task?.title) {
              receivedProposal = true;
              const taskPayload = parsed.task;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? {
                        ...m,
                        taskProposal: {
                          title: taskPayload.title,
                          notes: taskPayload.notes,
                          dueDate: taskPayload.dueDate,
                          assignToMina: taskPayload.assignToMina,
                          assistantId: taskPayload.assistantId,
                          scheduledTime: taskPayload.scheduledTime,
                          status: 'pending',
                        },
                      }
                    : m
                )
              );
            }

            if (parsed.type === 'visual_overview' && typeof parsed.svg === 'string' && parsed.svg) {
              const visualPayload = {
                date: String(parsed.date || todayIsoDate),
                title: String(parsed.title || `ภาพรวมประจำวัน (${todayIsoDate})`),
                svg: parsed.svg,
              };
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantMsgId ? { ...m, visualOverview: visualPayload } : m))
              );
              continue;
            }
            if (parsed.type === 'chunk' && parsed.text) {
              accumulated += parsed.text;
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId ? { ...m, content: accumulated } : m
                )
              );
            }
          }
        }

        if (!accumulated.trim() && !receivedProposal) {
          throw new Error('ไม่ได้รับข้อความตอบกลับจากผู้ช่วย AI กรุณาลองส่งใหม่อีกครั้ง');
        }

        soundEngine.playMessageReceived();
        setAssistantMood('speaking');
        handleUpdateCharacterActivity('mina', {
          busy: false,
          taskLabel: null,
          errorReason: null,
          errorCode: null,
        });
        if (receivedProposal) {
          showMinaBubble('เตรียมงานแล้ว กดยืนยันได้เลยครับ!', 5000);
        } else {
          const shortPreview = accumulated
            .replace(/[#*`>\n]+/g, ' ')
            .trim()
            .slice(0, 24);
          showMinaBubble(shortPreview ? `${shortPreview}…` : 'เรียบร้อยแล้วครับ!', 5000);
        }
        window.setTimeout(() => {
          setAssistantMood((curr) => (curr === 'speaking' ? 'idle' : curr));
        }, 3500);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          handleUpdateCharacterActivity('mina', {
            busy: false,
            taskLabel: null,
          });
          return;
        }
        const message =
          err instanceof Error
            ? err.message
            : 'เกิดข้อผิดพลาดในการเชื่อมต่อ Gemini API';
        setApiError(message);
        setAssistantMood('idle');
        handleUpdateCharacterActivity('mina', {
          busy: false,
          taskLabel: null,
          errorReason: message,
        });
        // Remove empty placeholder assistant message on error
        setMessages((prev) =>
          prev.filter(
            (m) => !(m.id === assistantMsgId && m.content === '' && !m.taskProposal)
          )
        );
      } finally {
        setIsStreaming(false);
        void fetchCharacterStatuses();
      }
    },
    [
      fetchCharacterStatuses,
      handleUpdateCharacterActivity,
      handleYouTubeTokenExpired,
      onAiPlayGymMusic,
      onAiPlaylistsUpdated,
      onAiStopGymMusic,
      showMinaBubble,
      showToast,
      assistantPrivateNotes,
      sleepLogs,
      syncedTaskLists,
      timeOfDay,
      todayIsoDate,
      youtubeToken,
      screenContext,
    ]
  );

  const handleConfirmChatTask = useCallback(
    async (
      messageId: string,
      payload: {
        title: string;
        notes?: string;
        dueDate?: string;
        assignToMina?: boolean;
        assistantId?: TaskAssistantId;
        scheduledTime?: string;
      }
    ) => {
      if (!youtubeToken) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId && m.taskProposal
              ? {
                  ...m,
                  taskProposal: {
                    ...m.taskProposal,
                    title: payload.title,
                    notes: payload.notes,
                    dueDate: payload.dueDate,
                    assignToMina: payload.assignToMina,
                    assistantId: payload.assistantId,
                    scheduledTime: payload.scheduledTime,
                    status: 'error',
                    errorMessage: 'กรุณากด Sign in with Google เพื่อเชื่อมต่อสิทธิ์ Google Tasks ก่อนครับ',
                  },
                }
              : m
          )
        );
        return;
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId && m.taskProposal
            ? {
                ...m,
                taskProposal: {
                  ...m.taskProposal,
                  title: payload.title,
                  notes: payload.notes,
                  dueDate: payload.dueDate,
                  assignToMina: payload.assignToMina,
                  assistantId: payload.assistantId,
                  scheduledTime: payload.scheduledTime,
                  status: 'saving',
                  errorMessage: undefined,
                },
              }
            : m
        )
      );

      try {
        const effectiveDueDate = payload.dueDate || undefined;
        const created = await createTask(youtubeToken, '@default', {
          title: payload.title,
          notes: payload.notes,
          dueDate: effectiveDueDate,
        });
        setMessages((prev: ChatMessage[]) =>
          prev.map((m) =>
            m.id === messageId && m.taskProposal
              ? {
                  ...m,
                  taskProposal: {
                    ...m.taskProposal,
                    title: created.title,
                    notes: payload.notes,
                    dueDate: effectiveDueDate,
                    status: 'added',
                    createdTaskId: created.id,
                    errorMessage: undefined,
                  },
                }
              : m
          )
        );

        soundEngine.playMessageReceived();
        setAssistantMood('pinning');
        setMinaMission({ id: Date.now(), taskTitle: created.title });
        void scanAndRunDueMinaTasks();
        showToast(
          `เพิ่มงาน “${created.title}” ลง Google Tasks แล้ว — MR. Zettascale refacterกำลังเดินไปปักหมุดที่กระดานโน้ต`,
          'mina'
        );
      } catch (err) {
        if (err instanceof GoogleTasksApiError && err.status === 401) {
          handleYouTubeTokenExpired();
        } else if (err instanceof GoogleTasksApiError && err.status === 403) {
          setTasksScopeMissing?.(true);
        }
        const errorMessage =
          err instanceof Error
            ? err.message
            : 'ไม่สามารถเพิ่มงานลง Google Tasks ได้ในขณะนี้';
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId && m.taskProposal
              ? {
                  ...m,
                  taskProposal: {
                    ...m.taskProposal,
                    status: 'error',
                    errorMessage,
                  },
                }
              : m
          )
        );
      }
    },
    [handleYouTubeTokenExpired, scanAndRunDueMinaTasks, showToast, todayIsoDate, youtubeToken]
  );

  const handleCancelChatTask = useCallback((messageId: string) => {
    soundEngine.playInteract();
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId && m.taskProposal
          ? {
              ...m,
              taskProposal: {
                ...m.taskProposal,
                status: 'cancelled',
                errorMessage: undefined,
              },
            }
          : m
      )
    );
  }, []);

  const handleMinaMissionEvent = useCallback(
    (event: 'started' | 'pinned' | 'returned', _taskTitle: string) => {
      if (event === 'started') {
        setAssistantMood('pinning');
        showMinaBubble('กำลังเดินไปติดโน้ตที่กระดานครับ!', 3500);
      } else if (event === 'pinned') {
        setExtraPinCount((c) => c + 1);
        showMinaBubble('ปักหมุดงานบนกระดานเรียบร้อย!', 2800);
      } else if (event === 'returned') {
        setAssistantMood((curr) => (curr === 'pinning' ? 'idle' : curr));
        showMinaBubble('ติดโน้ตเสร็จแล้วครับ มีอะไรให้ช่วยต่อไหม?', 3600);
      }
    },
    [showMinaBubble]
  );

  const guardMinaLocalhost = () => {
    if (isMinaLocalhostAllowed()) return true;
    setApiError(MINA_LOCALHOST_ONLY_MESSAGE);
    return false;
  };

  const handleSendMessage = (text: string) => {
    if (!guardMinaLocalhost()) return;
    soundEngine.playMessageSent();
    const userMsg: ChatMessage = { id: `user-${Date.now()}`, role: 'user', content: text, mode: workMode, createdAt: Date.now() };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    void streamAssistantResponse(nextHistory, workMode);
  };

  const handleRunDailySummary = () => {
    if (!guardMinaLocalhost() || !cozyActivityAssistantBridge || isStreaming) return;
    void executeMinaDailySummary({ bridge: cozyActivityAssistantBridge, setMessages, setIsStreaming, setApiError, setAssistantMood, showMinaBubble });
  };

  const handleRunVisualOverview = () => {
    if (isStreaming) return;
    void executeMinaVisualOverview({ todayIsoDate: screenContext?.focusedDate || todayIsoDate, setMessages, setIsStreaming, setApiError, setAssistantMood, showMinaBubble });
  };

  const handleSendGeneralQuestion = (question: string) => {
    if (!guardMinaLocalhost()) return;
    void executeMinaGeneralQuestion({ question, workMode, isStreaming, abortControllerRef, setMessages, setIsStreaming, setApiError, setAssistantMood, showMinaBubble });
  };

  const handleRetryLast = () => {
    if (!guardMinaLocalhost() || isStreaming || messages.length === 0) return;
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;
    const trimmedHistory = messages.slice(0, messages.length - lastUserIdx);
    const lastUserMsg = trimmedHistory[trimmedHistory.length - 1];
    setMessages(trimmedHistory);
    if (lastUserMsg?.source === 'knowledge') {
      return void executeMinaGeneralQuestion({ question: lastUserMsg.content, workMode, isStreaming, skipUserMessage: true, abortControllerRef, setMessages, setIsStreaming, setApiError, setAssistantMood, showMinaBubble });
    }
    void streamAssistantResponse(trimmedHistory, workMode);
  };

  const handleClearChat = () => {
    abortControllerRef.current?.abort();
    setIsStreaming(false);
    setMessages([]);
    setApiError(null);
    setAssistantMood('idle');
    showMinaBubble('เริ่มหัวข้อใหม่กันได้เลยครับ!');
  };

  const handleSaveDraft = (msg: ChatMessage) => {
    const firstLine = msg.content.split('\n').map((l) => l.replace(/^#+\s*/, '').replace(/[*`]/g, '').trim()).find((l) => l.length > 0);
    const newDraft: SavedDraft = { id: `draft-${Date.now()}`, title: firstLine ? firstLine.slice(0, 48) : 'เอกสารร่างจากMR. Zettascale refacter', content: msg.content, mode: msg.mode, createdAt: Date.now() };
    setDrafts((prev) => [newDraft, ...prev]);
    soundEngine.playInteract();
    showToast('บันทึกคำตอบลงในคลังฉบับร่างเรียบร้อยครับ', 'mina');
  };

  const handleDeleteDraft = (id: string) => { setDrafts((prev) => prev.filter((d) => d.id !== id)); };

  return {
    syncGmailUnreadStatus, handleMarkMailRead, handleMarkAllMailRead, effectiveMailboxUnreadCount,
    syncGoogleTasksForMina, handleToggleWorkspace, handleToggleMute, streamAssistantResponse,
    handleConfirmChatTask, handleCancelChatTask, handleMinaMissionEvent,
    handleSendMessage, handleRunDailySummary, handleRunVisualOverview, handleSendGeneralQuestion,
    handleRetryLast, handleClearChat, handleSaveDraft, handleDeleteDraft,
  };
}
