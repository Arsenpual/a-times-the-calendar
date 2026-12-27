import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { GoogleTask, GoogleTaskList } from '../types/game';
import {
  clearCompletedTasks,
  createTask,
  createTaskList,
  deleteTask,
  deleteTaskList,
  moveTask,
  updateTask,
  updateTaskList,
  type GoogleTaskListWithTasks,
} from '../../../domains/ai/tasksApi';
import {
  sortTasksByMode,
  type GoogleTaskLocalMeta,
  type GoogleTasksUiPrefs,
  type TaskMetaMap,
} from '../lib/googleTasksLocalMeta';
import type { ScheduleFormValue } from '../components/TasksScheduleModal';
import type {
  InlineAddTaskPayload,
  PendingConfirmation,
} from '../components/TasksPinboardSubsections';

export interface TasksSnackbarState {
  message: string;
  undoLabel?: string;
  onUndo?: () => Promise<void>;
}

export type TaskListDialogState =
  | { mode: 'create' }
  | { mode: 'rename'; list: GoogleTaskList }
  | null;

interface UseTasksPinboardMutationsOptions {
  accessToken: string | null;
  listsWithTasks: GoogleTaskListWithTasks[];
  setListsWithTasks: Dispatch<SetStateAction<GoogleTaskListWithTasks[]>>;
  metaMap: TaskMetaMap;
  updateMetaMap: (updater: (prev: TaskMetaMap) => TaskMetaMap) => void;
  updateUiPrefs: (updater: (prev: GoogleTasksUiPrefs) => GoogleTasksUiPrefs) => void;
  isMutating: boolean;
  setIsMutating: Dispatch<SetStateAction<boolean>>;
  setApiError: Dispatch<SetStateAction<string | null>>;
  listDialog: TaskListDialogState;
  setListDialog: Dispatch<SetStateAction<TaskListDialogState>>;
  scheduleTarget: { listId: string; task: GoogleTask } | null;
  setScheduleTarget: Dispatch<SetStateAction<{ listId: string; task: GoogleTask } | null>>;
  pendingConfirm: PendingConfirmation | null;
  setPendingConfirm: Dispatch<SetStateAction<PendingConfirmation | null>>;
  setQuickCreateOpen: Dispatch<SetStateAction<boolean>>;
  refreshSingleList: (listId: string) => Promise<void>;
  handleApiError: (err: unknown) => void;
  showSnackbar: (next: TasksSnackbarState) => void;
  onTasksChanged?: () => void;
}

export function useTasksPinboardMutations({
  accessToken,
  listsWithTasks,
  setListsWithTasks,
  metaMap,
  updateMetaMap,
  updateUiPrefs,
  isMutating,
  setIsMutating,
  setApiError,
  listDialog,
  setListDialog,
  scheduleTarget,
  setScheduleTarget,
  pendingConfirm,
  setPendingConfirm,
  setQuickCreateOpen,
  refreshSingleList,
  handleApiError,
  showSnackbar,
  onTasksChanged,
}: UseTasksPinboardMutationsOptions) {
  const handleSubmitListName = async (title: string) => {
    if (!accessToken || !listDialog) return;
    setIsMutating(true);
    setApiError(null);
    try {
      if (listDialog.mode === 'create') {
        const created = await createTaskList(accessToken, title);
        setListsWithTasks((prev) => [...prev, { ...created, tasks: [] }]);
        updateUiPrefs((prev) => ({
          ...prev,
          activeView: 'all',
          visibleListIds: prev.visibleListIds.includes(created.id)
            ? prev.visibleListIds
            : [...prev.visibleListIds, created.id],
        }));
        showSnackbar({ message: `สร้างรายการ "${created.title}" แล้ว` });
      } else {
        const updated = await updateTaskList(accessToken, listDialog.list.id, title);
        setListsWithTasks((prev) =>
          prev.map((l) => (l.id === updated.id ? { ...l, title: updated.title } : l))
        );
        showSnackbar({ message: `เปลี่ยนชื่อรายการเป็น "${updated.title}" แล้ว` });
      }
      setListDialog(null);
      onTasksChanged?.();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleRequestClearCompleted = (list: GoogleTaskList) => {
    if (!accessToken) return;
    setPendingConfirm({
      title: 'ลบงานที่เสร็จแล้วทั้งหมด?',
      description: `งานที่ทำเสร็จแล้วทั้งหมดในรายการ "${list.title}" จะถูกซ่อนและล้างออกจาก Google Tasks`,
      confirmLabel: 'ลบทั้งหมด',
      tone: 'danger',
      execute: async () => {
        await clearCompletedTasks(accessToken, list.id);
        await refreshSingleList(list.id);
        showSnackbar({ message: `ล้างงานที่เสร็จแล้วใน "${list.title}" แล้ว` });
        onTasksChanged?.();
      },
    });
  };

  const handleRequestDeleteList = (list: GoogleTaskList) => {
    if (!accessToken || listsWithTasks.length <= 1) return;
    setPendingConfirm({
      title: `ลบรายการ "${list.title}"?`,
      description: 'งานทั้งหมดภายในชุดรายการนี้จะถูกลบออกจาก Google Tasks อย่างถาวร',
      confirmLabel: 'ลบรายการ',
      tone: 'danger',
      execute: async () => {
        await deleteTaskList(accessToken, list.id);
        setListsWithTasks((prev) => prev.filter((l) => l.id !== list.id));
        updateUiPrefs((prev) => {
          const nextVisible = prev.visibleListIds.filter((id) => id !== list.id);
          return { ...prev, visibleListIds: nextVisible };
        });
        showSnackbar({ message: `ลบรายการ "${list.title}" แล้ว` });
        onTasksChanged?.();
      },
    });
  };

  const runConfirmedMutation = async () => {
    if (!pendingConfirm) return;
    const action = pendingConfirm.execute;
    setPendingConfirm(null);
    setIsMutating(true);
    setApiError(null);
    try {
      await action();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleAddTask = async (listId: string, payload: InlineAddTaskPayload) => {
    if (!accessToken) return;
    setIsMutating(true);
    setApiError(null);
    try {
      const created = await createTask(accessToken, listId, {
        title: payload.title,
        notes: payload.notes || undefined,
        dueDate: payload.dueDate || undefined,
        parent: payload.parentId,
      });

      const localMeta: GoogleTaskLocalMeta = {};
      if (payload.starred) {
        localMeta.starred = true;
        localMeta.starredAt = Date.now();
      }
      if (payload.dueTime) localMeta.dueTime = payload.dueTime;
      if (payload.repeatRule && payload.repeatRule !== 'none') {
        localMeta.repeatRule = payload.repeatRule;
      }
      if (payload.location) localMeta.location = payload.location;

      if (Object.keys(localMeta).length > 0) {
        updateMetaMap((prev) => ({ ...prev, [created.id]: localMeta }));
      }

      await refreshSingleList(listId);
      showSnackbar({ message: 'เพิ่มงานใหม่แล้ว' });
      onTasksChanged?.();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleQuickCreateSubmit = async (payload: {
    listId: string;
    title: string;
    notes: string;
    dueDate: string;
    dueTime: string;
    repeatRule: InlineAddTaskPayload['repeatRule'];
    location: string;
    starred: boolean;
  }) => {
    await handleAddTask(payload.listId, {
      title: payload.title,
      notes: payload.notes,
      dueDate: payload.dueDate,
      dueTime: payload.dueTime,
      repeatRule: payload.repeatRule,
      location: payload.location,
      starred: payload.starred,
    });
    updateUiPrefs((prev) => ({
      ...prev,
      visibleListIds: prev.visibleListIds.includes(payload.listId)
        ? prev.visibleListIds
        : [...prev.visibleListIds, payload.listId],
    }));
    setQuickCreateOpen(false);
  };

  const handleToggleComplete = useCallback(
    async (listId: string, task: GoogleTask) => {
      if (!accessToken) return;
      const nextStatus = task.status === 'completed' ? 'needsAction' : 'completed';

      setListsWithTasks((prev) =>
        prev.map((l) =>
          l.id === listId
            ? {
                ...l,
                tasks: l.tasks.map((t) =>
                  t.id === task.id
                    ? {
                        ...t,
                        status: nextStatus,
                        completed:
                          nextStatus === 'completed' ? new Date().toISOString() : undefined,
                      }
                    : t
                ),
              }
            : l
        )
      );

      setApiError(null);
      try {
        const updated = await updateTask(accessToken, listId, task.id, {
          status: nextStatus,
        });
        setListsWithTasks((prev) =>
          prev.map((l) =>
            l.id === listId
              ? { ...l, tasks: l.tasks.map((t) => (t.id === task.id ? updated : t)) }
              : l
          )
        );
        onTasksChanged?.();

        if (nextStatus === 'completed') {
          showSnackbar({
            message: 'ทำเครื่องหมายงานว่าเสร็จแล้ว',
            undoLabel: 'เลิกทำ',
            onUndo: async () => {
              const reverted = await updateTask(accessToken, listId, task.id, {
                status: 'needsAction',
              });
              setListsWithTasks((prev) =>
                prev.map((l) =>
                  l.id === listId
                    ? { ...l, tasks: l.tasks.map((t) => (t.id === task.id ? reverted : t)) }
                    : l
                )
              );
              onTasksChanged?.();
            },
          });
        } else {
          showSnackbar({ message: 'ย้ายกลับเป็นงานที่ต้องทำแล้ว' });
        }
      } catch (err) {
        void refreshSingleList(listId);
        handleApiError(err);
      }
    },
    [accessToken, handleApiError, onTasksChanged, refreshSingleList, setApiError, setListsWithTasks, showSnackbar]
  );

  const handleToggleStar = useCallback(
    (taskId: string) => {
      updateMetaMap((prev) => {
        const current = prev[taskId] || {};
        const nextStarred = !current.starred;
        return {
          ...prev,
          [taskId]: {
            ...current,
            starred: nextStarred,
            starredAt: nextStarred ? Date.now() : undefined,
          },
        };
      });
    },
    [updateMetaMap]
  );

  const handleSaveTaskEdit = async (
    listId: string,
    task: GoogleTask,
    patch: { title: string; notes: string }
  ) => {
    if (!accessToken) return;
    setIsMutating(true);
    setApiError(null);
    try {
      const updated = await updateTask(accessToken, listId, task.id, {
        title: patch.title,
        notes: patch.notes,
      });
      setListsWithTasks((prev) =>
        prev.map((l) =>
          l.id === listId
            ? { ...l, tasks: l.tasks.map((t) => (t.id === task.id ? updated : t)) }
            : l
        )
      );
      onTasksChanged?.();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleSaveSchedule = async (value: ScheduleFormValue) => {
    if (!accessToken || !scheduleTarget) return;
    const { listId, task } = scheduleTarget;
    setScheduleTarget(null);
    setIsMutating(true);
    setApiError(null);
    try {
      const updated = await updateTask(accessToken, listId, task.id, {
        dueDate: value.dueDate || null,
      });

      updateMetaMap((prev) => {
        const current = prev[task.id] || {};
        const next: GoogleTaskLocalMeta = {
          ...current,
          dueTime: value.dueTime || undefined,
          repeatRule:
            value.dueDate && value.repeatRule !== 'none' ? value.repeatRule : undefined,
          location: value.location || undefined,
        };
        return { ...prev, [task.id]: next };
      });

      setListsWithTasks((prev) =>
        prev.map((l) =>
          l.id === listId
            ? { ...l, tasks: l.tasks.map((t) => (t.id === task.id ? updated : t)) }
            : l
        )
      );
      showSnackbar({
        message:
          value.dueDate || value.dueTime ? 'อัปเดตวันและเวลานัดหมายแล้ว' : 'ล้างวันนัดหมายแล้ว',
      });
      onTasksChanged?.();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const applyManualReorder = useCallback(
    async (listId: string, orderedTopIds: string[], movedTaskId: string) => {
      if (!accessToken) return;
      const newIndex = orderedTopIds.indexOf(movedTaskId);
      if (newIndex < 0) return;
      const previousId = newIndex > 0 ? orderedTopIds[newIndex - 1] : undefined;

      setIsMutating(true);
      setApiError(null);
      try {
        await moveTask(accessToken, listId, movedTaskId, {
          previous: previousId ?? null,
        });
        await refreshSingleList(listId);
        onTasksChanged?.();
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsMutating(false);
      }
    },
    [accessToken, handleApiError, onTasksChanged, refreshSingleList, setApiError, setIsMutating]
  );

  const handleReorderTask = useCallback(
    (listId: string, taskId: string, direction: 'up' | 'down' | 'top') => {
      const list = listsWithTasks.find((l) => l.id === listId);
      if (!list) return;
      const topPending = sortTasksByMode(
        list.tasks.filter((t) => t.status !== 'completed' && !t.parent),
        'my_order',
        metaMap
      );
      const ids = topPending.map((t) => t.id);
      const idx = ids.indexOf(taskId);
      if (idx < 0) return;

      const nextIds = [...ids];
      nextIds.splice(idx, 1);
      if (direction === 'top') {
        nextIds.unshift(taskId);
      } else if (direction === 'up') {
        nextIds.splice(Math.max(0, idx - 1), 0, taskId);
      } else {
        nextIds.splice(Math.min(nextIds.length, idx + 1), 0, taskId);
      }

      void applyManualReorder(listId, nextIds, taskId);
    },
    [applyManualReorder, listsWithTasks, metaMap]
  );

  const handleDragReorder = useCallback(
    (listId: string, draggedTaskId: string, targetTaskId: string) => {
      const list = listsWithTasks.find((l) => l.id === listId);
      if (!list || draggedTaskId === targetTaskId) return;
      const topPending = sortTasksByMode(
        list.tasks.filter((t) => t.status !== 'completed' && !t.parent),
        'my_order',
        metaMap
      );
      const ids = topPending.map((t) => t.id);
      const fromIdx = ids.indexOf(draggedTaskId);
      const toIdx = ids.indexOf(targetTaskId);
      if (fromIdx < 0 || toIdx < 0) return;

      const nextIds = [...ids];
      nextIds.splice(fromIdx, 1);
      const adjustedTarget = nextIds.indexOf(targetTaskId);
      nextIds.splice(adjustedTarget < 0 ? 0 : adjustedTarget, 0, draggedTaskId);

      void applyManualReorder(listId, nextIds, draggedTaskId);
    },
    [applyManualReorder, listsWithTasks, metaMap]
  );

  const handleMoveToList = async (
    sourceListId: string,
    targetListId: string,
    task: GoogleTask
  ) => {
    if (!accessToken || sourceListId === targetListId) return;
    setIsMutating(true);
    setApiError(null);
    try {
      const created = await createTask(accessToken, targetListId, {
        title: task.title,
        notes: task.notes,
        dueDate: task.due ? task.due.slice(0, 10) : undefined,
      });

      const oldMeta = metaMap[task.id];
      if (oldMeta) {
        updateMetaMap((prev) => {
          const next = { ...prev, [created.id]: { ...oldMeta } };
          delete next[task.id];
          return next;
        });
      }

      await deleteTask(accessToken, sourceListId, task.id);
      await Promise.all([refreshSingleList(sourceListId), refreshSingleList(targetListId)]);

      const targetName =
        listsWithTasks.find((l) => l.id === targetListId)?.title ?? 'รายการใหม่';
      showSnackbar({ message: `ย้ายงานไปยัง "${targetName}" แล้ว` });
      onTasksChanged?.();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleDeleteTask = async (listId: string, task: GoogleTask) => {
    if (!accessToken || isMutating) return;
    setIsMutating(true);
    setApiError(null);
    try {
      await deleteTask(accessToken, listId, task.id);
      setListsWithTasks((prev) =>
        prev.map((l) =>
          l.id === listId
            ? { ...l, tasks: l.tasks.filter((t) => t.id !== task.id && t.parent !== task.id) }
            : l
        )
      );
      updateMetaMap((prev) => {
        if (!prev[task.id]) return prev;
        const next = { ...prev };
        delete next[task.id];
        return next;
      });
      showSnackbar({ message: 'ลบงานแล้ว' });
      onTasksChanged?.();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  return {
    handleSubmitListName,
    handleRequestClearCompleted,
    handleRequestDeleteList,
    runConfirmedMutation,
    handleAddTask,
    handleQuickCreateSubmit,
    handleToggleComplete,
    handleToggleStar,
    handleSaveTaskEdit,
    handleSaveSchedule,
    handleReorderTask,
    handleDragReorder,
    handleMoveToList,
    handleDeleteTask,
  };
}
