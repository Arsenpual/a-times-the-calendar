import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Loader2,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import '../styles/google-tasks.css';
import '../styles/google-tasks-rows.css';
import type { GoogleTask } from '../types/game';
import {
  fetchAllTaskListsWithTasks,
  fetchTasks,
  GoogleTasksApiError,
  type GoogleTaskListWithTasks,
} from '../../../domains/ai/tasksApi';
import {
  loadTaskMetaMap,
  loadTasksUiPrefs,
  saveTaskMetaMap,
  saveTasksUiPrefs,
  type GoogleTasksUiPrefs,
  type TaskMetaMap,
  type TaskSortMode,
  type TasksSidebarView,
} from '../lib/googleTasksLocalMeta';
import {
  QuickCreateTaskModal,
  TasksScheduleModal,
} from './TasksScheduleModal';
import {
  GoogleSignInButton,
  GoogleTasksMark,
  GoogleTasksSidebar,
  TaskListNameDialog,
  TasksPinboardConfirmDialog,
  type PendingConfirmation,
} from './TasksPinboardSubsections';
import { GoogleTasksStarredCard } from './TasksPinboardRow';
import { GoogleTaskListCard } from './TasksPinboardListCard';
import {
  useTasksPinboardMutations,
  type TaskListDialogState,
  type TasksSnackbarState,
} from '../hooks/useTasksPinboardMutations';

interface TasksPinboardModalProps {
  googleUser: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  onTasksChanged?: () => void;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onTokenExpired: () => void;
  tasksScopeMissing?: boolean;
  onTasksScopeError?: () => void;
  onClose: () => void;
}

export function TasksPinboardModal({
  googleUser,
  accessToken,
  isSigningIn,
  authError,
  onTasksChanged,
  onGoogleSignIn,
  onGoogleSignOut,
  onTokenExpired,
  tasksScopeMissing = false,
  onTasksScopeError,
  onClose,
}: TasksPinboardModalProps) {
  const isAuthenticated = Boolean(googleUser && accessToken);
  const userKey = googleUser?.uid || googleUser?.email || 'default';

  const [listsWithTasks, setListsWithTasks] = useState<GoogleTaskListWithTasks[]>([]);
  const [isLoadingAll, setIsLoadingAll] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const [metaMap, setMetaMap] = useState<TaskMetaMap>(() => loadTaskMetaMap(userKey));
  const [uiPrefs, setUiPrefs] = useState<GoogleTasksUiPrefs>(() => loadTasksUiPrefs(userKey));

  // Dialog states
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [quickCreateStarred, setQuickCreateStarred] = useState(false);
  const [listDialog, setListDialog] = useState<TaskListDialogState>(null);
  const [scheduleTarget, setScheduleTarget] = useState<{
    listId: string;
    task: GoogleTask;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);

  // Snackbar
  const [snackbar, setSnackbar] = useState<TasksSnackbarState | null>(null);
  const snackbarTimerRef = useRef<number | null>(null);

  const showSnackbar = useCallback((next: TasksSnackbarState) => {
    if (snackbarTimerRef.current) {
      window.clearTimeout(snackbarTimerRef.current);
    }
    setSnackbar(next);
    snackbarTimerRef.current = window.setTimeout(() => {
      setSnackbar(null);
      snackbarTimerRef.current = null;
    }, 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (snackbarTimerRef.current) {
        window.clearTimeout(snackbarTimerRef.current);
      }
    };
  }, []);

  // Reload per-user local metadata & UI preferences when Google account changes
  useEffect(() => {
    setMetaMap(loadTaskMetaMap(userKey));
    setUiPrefs(loadTasksUiPrefs(userKey));
  }, [userKey]);

  const updateMetaMap = useCallback(
    (updater: (prev: TaskMetaMap) => TaskMetaMap) => {
      setMetaMap((prev) => {
        const next = updater(prev);
        saveTaskMetaMap(userKey, next);
        return next;
      });
    },
    [userKey]
  );

  const updateUiPrefs = useCallback(
    (updater: (prev: GoogleTasksUiPrefs) => GoogleTasksUiPrefs) => {
      setUiPrefs((prev) => {
        const next = updater(prev);
        saveTasksUiPrefs(userKey, next);
        return next;
      });
    },
    [userKey]
  );

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof GoogleTasksApiError) {
        if (err.status === 401) {
          onTokenExpired();
        } else if (err.status === 403 && err.isScopeError) {
          onTasksScopeError?.();
        }
        setApiError(err.message);
        return;
      }
      console.error('[GoogleTasks] Unexpected error:', err);
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setApiError('ไม่มีการเชื่อมต่ออินเทอร์เน็ต กรุณาตรวจสอบเครือข่ายแล้วกดลองใหม่');
        return;
      }
      if (err instanceof TypeError) {
        setApiError(
          'เบราว์เซอร์ไม่สามารถเชื่อมต่อกับ tasks.googleapis.com ได้ (อาจถูกบล็อกโดยเครือข่าย/ส่วนขยาย หรือการเชื่อมต่อหลุด) กรุณากดลองใหม่'
        );
        return;
      }
      const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
      setApiError(`ไม่สามารถเชื่อมต่อกับ Google Tasks ได้ในขณะนี้${detail} กรุณาลองใหม่อีกครั้ง`);
    },
    [onTasksScopeError, onTokenExpired]
  );

  const loadAllData = useCallback(async () => {
    if (!accessToken) return;
    setIsLoadingAll(true);
    setApiError(null);
    try {
      const loaded = await fetchAllTaskListsWithTasks(accessToken);
      setListsWithTasks(loaded);

      // Ensure at least one valid list is checked for the board
      setUiPrefs((prev) => {
        const validIds = new Set(loaded.map((l) => l.id));
        const kept = prev.visibleListIds.filter((id) => validIds.has(id));
        const nextVisible =
          kept.length > 0 ? kept : loaded.map((l) => l.id);
        if (
          nextVisible.length === prev.visibleListIds.length &&
          nextVisible.every((id, idx) => id === prev.visibleListIds[idx])
        ) {
          return prev;
        }
        const next = { ...prev, visibleListIds: nextVisible };
        saveTasksUiPrefs(userKey, next);
        return next;
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsLoadingAll(false);
    }
  }, [accessToken, handleApiError, userKey]);

  const refreshSingleList = useCallback(
    async (listId: string) => {
      if (!accessToken) return;
      try {
        const updatedTasks = await fetchTasks(accessToken, listId);
        setListsWithTasks((prev) =>
          prev.map((l) => (l.id === listId ? { ...l, tasks: updatedTasks } : l))
        );
      } catch (err) {
        handleApiError(err);
      }
    },
    [accessToken, handleApiError]
  );

  useEffect(() => {
    if (isAuthenticated) {
      void loadAllData();
    } else {
      setListsWithTasks([]);
      setApiError(null);
      setPendingConfirm(null);
      setScheduleTarget(null);
      setQuickCreateOpen(false);
      setListDialog(null);
    }
  }, [isAuthenticated, googleUser?.uid, accessToken]); // eslint-disable-line react-hooks/exhaustive-deps

  // Close modal on Escape when no sub-dialog is open
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pendingConfirm) {
        setPendingConfirm(null);
      } else if (scheduleTarget) {
        setScheduleTarget(null);
      } else if (quickCreateOpen) {
        setQuickCreateOpen(false);
      } else if (listDialog) {
        setListDialog(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [listDialog, pendingConfirm, quickCreateOpen, scheduleTarget]);

  // Derived counts & visible columns
  const { totalPendingCount, starredPendingCount, visibleLists } = useMemo(() => {
    let pending = 0;
    let starred = 0;
    for (const list of listsWithTasks) {
      for (const t of list.tasks) {
        if (t.status !== 'completed') {
          pending += 1;
          if (metaMap[t.id]?.starred) {
            starred += 1;
          }
        }
      }
    }
    const visibleSet = new Set(uiPrefs.visibleListIds);
    const visible = listsWithTasks.filter((l) => visibleSet.has(l.id));
    return {
      totalPendingCount: pending,
      starredPendingCount: starred,
      visibleLists: visible,
    };
  }, [listsWithTasks, metaMap, uiPrefs.visibleListIds]);

  const handleSelectView = (view: TasksSidebarView) => {
    updateUiPrefs((prev) => ({ ...prev, activeView: view }));
  };

  const handleToggleListVisible = (listId: string) => {
    updateUiPrefs((prev) => {
      const exists = prev.visibleListIds.includes(listId);
      const nextVisible = exists
        ? prev.visibleListIds.filter((id) => id !== listId)
        : [...prev.visibleListIds, listId];
      return { ...prev, activeView: 'all', visibleListIds: nextVisible };
    });
  };

  const handleChangeSortMode = (listId: string, mode: TaskSortMode) => {
    updateUiPrefs((prev) => ({
      ...prev,
      sortByListId: { ...prev.sortByListId, [listId]: mode },
    }));
  };

  const {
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
  } = useTasksPinboardMutations({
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
  });

  const defaultCreateListId =
    visibleLists[0]?.id || listsWithTasks[0]?.id || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Google Tasks"
      onClick={onClose}
      className="gtasks-overlay"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="gtasks-shell"
      >
        {/* Top Authentic Google Tasks Header */}
        <header className="gtasks-header">
          <div className="gtasks-header-left">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() =>
                  updateUiPrefs((prev) => ({ ...prev, sidebarOpen: !prev.sidebarOpen }))
                }
                aria-label="สลับแถบเมนูด้านข้าง"
                className="gtasks-icon-btn"
              >
                <Menu className="h-5 w-5" />
              </button>
            )}

            <GoogleTasksMark className="h-8 w-8 shrink-0" />
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="gtasks-header-title">Tasks</h2>
              {isLoadingAll && (
                <Loader2 className="h-4 w-4 animate-spin gtasks-icon-blue" />
              )}
            </div>
          </div>

          <div className="gtasks-header-right">
            {isAuthenticated && googleUser && (
              <>
                {googleUser.email && (
                  <span className="gtasks-email-chip">{googleUser.email}</span>
                )}
                <button
                  type="button"
                  onClick={() => void loadAllData()}
                  disabled={isLoadingAll}
                  title="รีเฟรชรายการทั้งหมด"
                  aria-label="รีเฟรชรายการทั้งหมด"
                  className="gtasks-icon-btn gtasks-icon-btn--sm"
                >
                  <RefreshCw className={`h-4 w-4 ${isLoadingAll ? 'animate-spin' : ''}`} />
                </button>
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  title="ออกจากระบบเพื่อเปลี่ยนบัญชี Google"
                  className="gtasks-pill-btn"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">ออกจากระบบ</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="gtasks-pill-btn"
            >
              <X className="h-4 w-4" />
              <span>ปิด</span>
            </button>
          </div>
        </header>

        {/* Auth or API Error Banner */}
        {(authError || apiError) && (
          <div role="alert" className="gtasks-error-bar">
            <span>{authError || apiError}</span>
            <button
              type="button"
              onClick={
                isAuthenticated && !tasksScopeMissing
                  ? () => void loadAllData()
                  : onGoogleSignIn
              }
              className="gtasks-pill-btn gtasks-pill-btn--danger gtasks-pill-btn--sm"
            >
              {isAuthenticated && !tasksScopeMissing ? 'ลองใหม่' : 'Sign in with Google'}
            </button>
          </div>
        )}

        {/* Unauthenticated Welcome Screen */}
        {!isAuthenticated ? (
          <div className="gtasks-welcome">
            <div className="gtasks-welcome-card">
              <div className="mx-auto flex h-14 w-14 items-center justify-center">
                <GoogleTasksMark className="h-14 w-14" />
              </div>
              <h3 className="gtasks-welcome-title">เชื่อมต่อ Google Tasks</h3>
              <p className="gtasks-welcome-desc">
                จัดการงานหลายชุดรายการ ตั้งวันเวลานัดหมาย จัดเรียงลำดับ และติดดาวงานสำคัญ ซิงก์กับบัญชี Google Tasks ของคุณโดยตรง
              </p>
              <GoogleSignInButton onClick={onGoogleSignIn} disabled={isSigningIn} />
            </div>
          </div>
        ) : (
          /* Authentic Google Tasks Workspace Shell */
          <div className="gtasks-body">
            <GoogleTasksSidebar
              isOpen={uiPrefs.sidebarOpen}
              lists={listsWithTasks}
              visibleListIds={uiPrefs.visibleListIds}
              activeView={uiPrefs.activeView}
              starredCount={starredPendingCount}
              totalPendingCount={totalPendingCount}
              onSelectView={handleSelectView}
              onToggleListVisible={handleToggleListVisible}
              onOpenCreateTask={() => {
                setQuickCreateStarred(uiPrefs.activeView === 'starred');
                setQuickCreateOpen(true);
              }}
              onOpenCreateList={() => setListDialog({ mode: 'create' })}
            />

            {/* Main Board Canvas */}
            <main className="cozy-scroll gtasks-canvas">
              {isLoadingAll && listsWithTasks.length === 0 ? (
                <div className="gtasks-loading-center">
                  <Loader2 className="h-5 w-5 animate-spin gtasks-icon-blue" />
                  <span>กำลังโหลดรายการจาก Google Tasks...</span>
                </div>
              ) : uiPrefs.activeView === 'starred' ? (
                <div className="gtasks-centered-wrap">
                  <GoogleTasksStarredCard
                    lists={listsWithTasks}
                    metaMap={metaMap}
                    sortMode={uiPrefs.starredSort}
                    isMutating={isMutating}
                    onChangeSort={(mode) =>
                      updateUiPrefs((prev) => ({ ...prev, starredSort: mode }))
                    }
                    onOpenCreateStarred={() => {
                      setQuickCreateStarred(true);
                      setQuickCreateOpen(true);
                    }}
                    onToggleComplete={(listId, task) => void handleToggleComplete(listId, task)}
                    onToggleStar={handleToggleStar}
                    onSaveEdit={handleSaveTaskEdit}
                    onOpenSchedulePicker={(listId, task) =>
                      setScheduleTarget({ listId, task })
                    }
                    onMoveToList={(src, dst, task) => void handleMoveToList(src, dst, task)}
                    onDeleteTask={(listId, task) => void handleDeleteTask(listId, task)}
                  />
                </div>
              ) : visibleLists.length === 0 ? (
                <div className="gtasks-welcome">
                  <div className="gtasks-welcome-card">
                    <p className="gtasks-welcome-title">ยังไม่ได้เลือกรายการที่จะแสดง</p>
                    <p className="gtasks-welcome-desc">
                      ติ๊กเลือกชุดรายการจากแถบด้านซ้ายเพื่อแสดงบนกระดาน หรือสร้างชุดรายการใหม่ได้ทันที
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {listsWithTasks.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            updateUiPrefs((prev) => ({
                              ...prev,
                              visibleListIds: listsWithTasks.map((l) => l.id),
                            }))
                          }
                          className="gtasks-pill-btn gtasks-pill-btn--blue-ghost"
                        >
                          แสดงรายการทั้งหมด
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setListDialog({ mode: 'create' })}
                        className="gtasks-pill-btn gtasks-pill-btn--primary"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        <span>สร้างรายการใหม่</span>
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="gtasks-columns">
                  {visibleLists.map((list) => (
                    <GoogleTaskListCard
                      key={list.id}
                      list={list}
                      allLists={listsWithTasks}
                      isSingleColumn={visibleLists.length === 1}
                      sortMode={uiPrefs.sortByListId[list.id] ?? 'my_order'}
                      metaMap={metaMap}
                      isMutating={isMutating}
                      canDeleteList={listsWithTasks.length > 1}
                      onChangeSortMode={handleChangeSortMode}
                      onRenameList={(target) => setListDialog({ mode: 'rename', list: target })}
                      onClearCompleted={handleRequestClearCompleted}
                      onDeleteList={handleRequestDeleteList}
                      onInlineAddTask={handleAddTask}
                      onToggleComplete={(listId, task) => void handleToggleComplete(listId, task)}
                      onToggleStar={handleToggleStar}
                      onSaveEdit={handleSaveTaskEdit}
                      onOpenSchedulePicker={(listId, task) =>
                        setScheduleTarget({ listId, task })
                      }
                      onReorderTask={handleReorderTask}
                      onDragReorder={handleDragReorder}
                      onMoveToList={(src, dst, task) => void handleMoveToList(src, dst, task)}
                      onDeleteTask={(listId, task) => void handleDeleteTask(listId, task)}
                    />
                  ))}

                  {visibleLists.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setListDialog({ mode: 'create' })}
                      className="gtasks-new-list-card"
                    >
                      <Plus className="h-4 w-4" />
                      <span>สร้างรายการใหม่</span>
                    </button>
                  )}
                </div>
              )}
            </main>
          </div>
        )}

        {/* Quick Create Task Dialog */}
        {quickCreateOpen && listsWithTasks.length > 0 && (
          <QuickCreateTaskModal
            taskLists={listsWithTasks}
            defaultListId={defaultCreateListId}
            defaultStarred={quickCreateStarred}
            isSaving={isMutating}
            onCreate={handleQuickCreateSubmit}
            onClose={() => setQuickCreateOpen(false)}
          />
        )}

        {/* Date / Time / Appointment Schedule Modal */}
        {scheduleTarget && (
          <TasksScheduleModal
            title={scheduleTarget.task.title}
            initialValue={{
              dueDate: scheduleTarget.task.due ? scheduleTarget.task.due.slice(0, 10) : '',
              dueTime: metaMap[scheduleTarget.task.id]?.dueTime ?? '',
              repeatRule: metaMap[scheduleTarget.task.id]?.repeatRule ?? 'none',
              location: metaMap[scheduleTarget.task.id]?.location ?? '',
            }}
            onSave={(val) => void handleSaveSchedule(val)}
            onClose={() => setScheduleTarget(null)}
          />
        )}

        {/* Create / Rename Task List Dialog */}
        {listDialog && (
          <TaskListNameDialog
            mode={listDialog.mode}
            initialTitle={listDialog.mode === 'rename' ? listDialog.list.title : ''}
            isSaving={isMutating}
            onSubmit={handleSubmitListName}
            onClose={() => setListDialog(null)}
          />
        )}

        {/* Destructive Action Confirmation Dialog */}
        <TasksPinboardConfirmDialog
          pendingConfirm={pendingConfirm}
          setPendingConfirm={setPendingConfirm}
          runConfirmedMutation={runConfirmedMutation}
        />

        {/* Google-style Bottom Snackbar with Undo */}
        {snackbar && (
          <div role="status" className="gtasks-snackbar">
            <span>{snackbar.message}</span>
            {snackbar.undoLabel && snackbar.onUndo && (
              <button
                type="button"
                onClick={() => {
                  const fn = snackbar.onUndo;
                  setSnackbar(null);
                  if (fn) void fn();
                }}
                className="gtasks-snackbar-undo"
              >
                {snackbar.undoLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
