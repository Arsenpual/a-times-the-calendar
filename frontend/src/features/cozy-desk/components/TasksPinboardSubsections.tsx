import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  Clock,
  CornerDownRight,
  FolderInput,
  GripVertical,
  ListChecks,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Repeat,
  Star,
  Trash2,
} from 'lucide-react';
import type { GoogleTask, GoogleTaskList } from '../types/game';
import type { GoogleTaskListWithTasks } from '../api/tasksApi';
import {
  formatTaskSchedule,
  getLocalDateIso,
  groupTasksByDate,
  sortTasksByMode,
  type GoogleTaskLocalMeta,
  type TaskMetaMap,
  type TaskRepeatRule,
  type TaskSortMode,
  type TasksSidebarView,
} from '../lib/googleTasksLocalMeta';
import type { ScheduleFormValue } from './TasksScheduleModal';

export interface PendingConfirmation {
  title: string;
  description: string;
  confirmLabel: string;
  tone: 'primary' | 'danger';
  execute: () => Promise<void>;
}

export function GoogleTasksMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="24" cy="24" r="21" fill="#E8F0FE" />
      <path
        d="M24 5C13.5 5 5 13.5 5 24C5 34.5 13.5 43 24 43C34.5 43 43 34.5 43 24"
        stroke="#4285F4"
        strokeWidth="4.2"
        strokeLinecap="round"
      />
      <path
        d="M15.5 23.5L22 30L39.5 12.5"
        stroke="#0B57D0"
        strokeWidth="4.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="gtasks-google-signin"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="h-4 w-4 shrink-0"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{disabled ? 'กำลังเข้าสู่ระบบ...' : 'Sign in with Google'}</span>
    </button>
  );
}

export function GoogleTasksSidebar({
  isOpen,
  lists,
  visibleListIds,
  activeView,
  starredCount,
  totalPendingCount,
  onSelectView,
  onToggleListVisible,
  onOpenCreateTask,
  onOpenCreateList,
}: {
  isOpen: boolean;
  lists: GoogleTaskListWithTasks[];
  visibleListIds: string[];
  activeView: TasksSidebarView;
  starredCount: number;
  totalPendingCount: number;
  onSelectView: (view: TasksSidebarView) => void;
  onToggleListVisible: (listId: string) => void;
  onOpenCreateTask: () => void;
  onOpenCreateList: () => void;
}) {
  const [listsExpanded, setListsExpanded] = useState(true);

  if (!isOpen) return null;

  return (
    <aside className="gtasks-sidebar">
      <div className="gtasks-fab-wrap">
        <button
          type="button"
          onClick={onOpenCreateTask}
          className="gtasks-fab"
        >
          <Plus className="h-5 w-5 gtasks-icon-blue" />
          <span>สร้าง</span>
        </button>
      </div>

      <nav aria-label="มุมมองหลัก" className="gtasks-nav">
        <button
          type="button"
          onClick={() => onSelectView('all')}
          className={`gtasks-nav-item ${
            activeView === 'all' ? 'gtasks-nav-item--active' : ''
          }`}
        >
          <span className="gtasks-nav-label">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>งานทั้งหมด</span>
          </span>
          {totalPendingCount > 0 && (
            <span className="gtasks-count">{totalPendingCount}</span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectView('starred')}
          className={`gtasks-nav-item ${
            activeView === 'starred' ? 'gtasks-nav-item--active' : ''
          }`}
        >
          <span className="gtasks-nav-label">
            <Star
              className={`h-4 w-4 shrink-0 ${
                activeView === 'starred' ? 'fill-current' : ''
              }`}
            />
            <span>ติดดาว</span>
          </span>
          {starredCount > 0 && (
            <span className="gtasks-count">{starredCount}</span>
          )}
        </button>
      </nav>

      <div className="gtasks-lists-section">
        <button
          type="button"
          onClick={() => setListsExpanded((prev) => !prev)}
          className="gtasks-lists-toggle"
        >
          <span>รายการ ({lists.length})</span>
          {listsExpanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
        </button>

        {listsExpanded && (
          <div className="cozy-scroll gtasks-lists-scroll">
            {lists.map((list) => {
              const checked = visibleListIds.includes(list.id);
              const pendingCount = list.tasks.filter(
                (t) => t.status !== 'completed'
              ).length;
              return (
                <label
                  key={list.id}
                  onClick={() => {
                    if (activeView !== 'all') onSelectView('all');
                  }}
                  className="gtasks-list-check-row"
                >
                  <span className="gtasks-list-check-left">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleListVisible(list.id)}
                      className="gtasks-list-checkbox"
                    />
                    <span className="gtasks-list-check-title">{list.title}</span>
                  </span>
                  {pendingCount > 0 && (
                    <span className="gtasks-count">{pendingCount}</span>
                  )}
                </label>
              );
            })}

            <button
              type="button"
              onClick={onOpenCreateList}
              className="gtasks-create-list-btn"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>สร้างรายการใหม่</span>
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}

interface InlineAddTaskPayload {
  title: string;
  notes: string;
  dueDate: string;
  dueTime: string;
  repeatRule: TaskRepeatRule;
  location: string;
  starred: boolean;
  parentId?: string;
}

interface TaskRowProps {
  listId: string;
  task: GoogleTask;
  allLists: GoogleTaskList[];
  meta?: GoogleTaskLocalMeta;
  isSubtask?: boolean;
  canReorder: boolean;
  isFirst: boolean;
  isLast: boolean;
  isMutating: boolean;
  showListBadge?: string;
  isDragOver?: boolean;
  onDragStart?: () => void;
  onDragOver?: (e: React.DragEvent) => void;
  onDrop?: () => void;
  onDragEnd?: () => void;
  onToggleComplete: (listId: string, task: GoogleTask) => void;
  onToggleStar: (taskId: string) => void;
  onSaveEdit: (
    listId: string,
    task: GoogleTask,
    patch: { title: string; notes: string }
  ) => Promise<void>;
  onOpenSchedulePicker: (listId: string, task: GoogleTask) => void;
  onReorderTask: (
    listId: string,
    taskId: string,
    direction: 'up' | 'down' | 'top'
  ) => void;
  onAddSubtask?: (listId: string, parentTask: GoogleTask) => void;
  onMoveToList: (sourceListId: string, targetListId: string, task: GoogleTask) => void;
  onDeleteTask: (listId: string, task: GoogleTask) => void;
}

function GoogleTaskRow({
  listId,
  task,
  allLists,
  meta,
  isSubtask = false,
  canReorder,
  isFirst,
  isLast,
  isMutating,
  showListBadge,
  isDragOver = false,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  onToggleComplete,
  onToggleStar,
  onSaveEdit,
  onOpenSchedulePicker,
  onReorderTask,
  onAddSubtask,
  onMoveToList,
  onDeleteTask,
}: TaskRowProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [editTitle, setEditTitle] = useState(task.title);
  const [editNotes, setEditNotes] = useState(task.notes ?? '');
  const [menuOpen, setMenuOpen] = useState(false);
  const [showMoveListSubmenu, setShowMoveListSubmenu] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setShowMoveListSubmenu(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const isDone = task.status === 'completed';
  const isStarred = Boolean(meta?.starred);
  const schedule = formatTaskSchedule(task.due, meta);
  const cleanNotes = (task.notes ?? '').trim();
  const otherLists = allLists.filter((l) => l.id !== listId);

  const openEditor = () => {
    setEditTitle(task.title);
    setEditNotes(task.notes ?? '');
    setIsEditing(true);
    setMenuOpen(false);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editTitle.trim();
    if (!trimmed) return;
    await onSaveEdit(listId, task, { title: trimmed, notes: editNotes.trim() });
    setIsEditing(false);
  };

  const scheduleChipModifier =
    schedule?.state === 'overdue'
      ? 'gtasks-schedule-chip--overdue'
      : schedule?.state === 'today'
        ? 'gtasks-schedule-chip--today'
        : '';

  if (isEditing) {
    return (
      <form
        onSubmit={(e) => void handleSave(e)}
        className={`gtasks-edit-box ${isSubtask ? 'gtasks-edit-box--subtask' : ''}`}
      >
        <input
          type="text"
          autoFocus
          value={editTitle}
          onChange={(e) => setEditTitle(e.target.value)}
          placeholder="ชื่องาน"
          className="gtasks-composer-input"
        />
        <textarea
          rows={2}
          value={editNotes}
          onChange={(e) => setEditNotes(e.target.value)}
          placeholder="เพิ่มรายละเอียด"
          className="gtasks-composer-notes"
        />
        <div className="gtasks-edit-footer">
          <button
            type="button"
            onClick={() => onOpenSchedulePicker(listId, task)}
            className="gtasks-chip-btn"
          >
            <Calendar className="h-3.5 w-3.5 gtasks-icon-blue" />
            <span>{schedule ? schedule.label : 'เพิ่มวัน/เวลา'}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="gtasks-pill-btn gtasks-pill-btn--ghost gtasks-pill-btn--sm"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={!editTitle.trim() || isMutating}
              className="gtasks-pill-btn gtasks-pill-btn--primary gtasks-pill-btn--sm"
            >
              บันทึก
            </button>
          </div>
        </div>
      </form>
    );
  }

  return (
    <div
      draggable={canReorder && !isDone && !isSubtask}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      className={`gtasks-row ${isSubtask ? 'gtasks-row--subtask' : ''} ${
        isDragOver ? 'gtasks-row--drag-over' : ''
      }`}
    >
      {canReorder && !isDone && !isSubtask && (
        <span title="ลากเพื่อจัดลำดับ" className="gtasks-drag-handle">
          <GripVertical className="h-4 w-4" />
        </span>
      )}

      <button
        type="button"
        onClick={() => onToggleComplete(listId, task)}
        disabled={isMutating}
        aria-label={isDone ? 'ทำเครื่องหมายว่ายังไม่เสร็จ' : 'ทำเครื่องหมายว่าเสร็จแล้ว'}
        className="gtasks-check-btn"
      >
        {isDone ? (
          <Check className="h-4 w-4 gtasks-icon-blue" />
        ) : (
          <span className="gtasks-check-ring">
            <Check className="h-3 w-3 stroke-[2.5]" />
          </span>
        )}
      </button>

      <div
        onClick={() => {
          if (!isDone) openEditor();
        }}
        className={`gtasks-row-body ${isDone ? '' : 'cursor-pointer'}`}
      >
        <p className={`gtasks-row-title ${isDone ? 'gtasks-row-title--done' : ''}`}>
          {task.title}
        </p>

        {cleanNotes && <p className="gtasks-row-notes">{cleanNotes}</p>}

        {(schedule || meta?.location || showListBadge) && (
          <div className="gtasks-row-meta">
            {schedule && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!isDone) onOpenSchedulePicker(listId, task);
                }}
                className={`gtasks-schedule-chip ${scheduleChipModifier}`}
              >
                {schedule.timePart ? (
                  <Clock className="h-3 w-3 shrink-0" />
                ) : (
                  <Calendar className="h-3 w-3 shrink-0" />
                )}
                <span>{schedule.label}</span>
                {schedule.repeatLabel && (
                  <span title={`เกิดซ้ำ${schedule.repeatLabel}`} className="inline-flex">
                    <Repeat className="h-3 w-3" />
                  </span>
                )}
              </button>
            )}

            {meta?.location && (
              <span className="gtasks-location-chip">
                <MapPin className="h-3 w-3 shrink-0 gtasks-icon-muted" />
                <span className="truncate">{meta.location}</span>
              </span>
            )}

            {showListBadge && (
              <span className="gtasks-source-chip">{showListBadge}</span>
            )}
          </div>
        )}
      </div>

      <div className="gtasks-row-actions">
        {!isDone && (
          <div ref={menuRef} className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
                setShowMoveListSubmenu(false);
              }}
              aria-label="ตัวเลือกเพิ่มเติมของงาน"
              className={`gtasks-row-action-btn ${
                menuOpen ? 'gtasks-row-action-btn--visible' : ''
              }`}
            >
              <MoreVertical className="h-4 w-4" />
            </button>

            {menuOpen && (
              <div onClick={(e) => e.stopPropagation()} className="gtasks-menu">
                <button
                  type="button"
                  onClick={openEditor}
                  className="gtasks-menu-item"
                >
                  <span className="gtasks-menu-item-left">
                    <Pencil className="h-3.5 w-3.5 gtasks-icon-muted" />
                    <span>แก้ไขรายละเอียด</span>
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onOpenSchedulePicker(listId, task);
                  }}
                  className="gtasks-menu-item"
                >
                  <span className="gtasks-menu-item-left">
                    <Calendar className="h-3.5 w-3.5 gtasks-icon-muted" />
                    <span>ตั้งวัน / เวลา / นัดหมาย</span>
                  </span>
                </button>

                {!isSubtask && onAddSubtask && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onAddSubtask(listId, task);
                    }}
                    className="gtasks-menu-item"
                  >
                    <span className="gtasks-menu-item-left">
                      <CornerDownRight className="h-3.5 w-3.5 gtasks-icon-muted" />
                      <span>เพิ่มงานย่อย</span>
                    </span>
                  </button>
                )}

                {canReorder && !isSubtask && (
                  <>
                    <div className="gtasks-menu-divider" />
                    {!isFirst && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onReorderTask(listId, task.id, 'top');
                          }}
                          className="gtasks-menu-item"
                        >
                          <span className="gtasks-menu-item-left">
                            <ArrowUpToLine className="h-3.5 w-3.5 gtasks-icon-muted" />
                            <span>ย้ายไปด้านบนสุด</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuOpen(false);
                            onReorderTask(listId, task.id, 'up');
                          }}
                          className="gtasks-menu-item"
                        >
                          <span className="gtasks-menu-item-left">
                            <ArrowUp className="h-3.5 w-3.5 gtasks-icon-muted" />
                            <span>เลื่อนขึ้น</span>
                          </span>
                        </button>
                      </>
                    )}
                    {!isLast && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          onReorderTask(listId, task.id, 'down');
                        }}
                        className="gtasks-menu-item"
                      >
                        <span className="gtasks-menu-item-left">
                          <ArrowDown className="h-3.5 w-3.5 gtasks-icon-muted" />
                          <span>เลื่อนลง</span>
                        </span>
                      </button>
                    )}
                  </>
                )}

                {otherLists.length > 0 && !isSubtask && (
                  <>
                    <div className="gtasks-menu-divider" />
                    <button
                      type="button"
                      onClick={() => setShowMoveListSubmenu((prev) => !prev)}
                      className="gtasks-menu-item"
                    >
                      <span className="gtasks-menu-item-left">
                        <FolderInput className="h-3.5 w-3.5 gtasks-icon-muted" />
                        <span>ย้ายไปรายการอื่น</span>
                      </span>
                      <ChevronRight className="h-3.5 w-3.5 gtasks-icon-muted" />
                    </button>
                    {showMoveListSubmenu && (
                      <div className="gtasks-submenu">
                        {otherLists.map((target) => (
                          <button
                            key={target.id}
                            type="button"
                            onClick={() => {
                              setMenuOpen(false);
                              setShowMoveListSubmenu(false);
                              onMoveToList(listId, target.id, task);
                            }}
                            className="gtasks-submenu-item"
                          >
                            {target.title}
                          </button>
                        ))}
                      </div>
                    )}
                  </>
                )}

                <div className="gtasks-menu-divider" />
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onDeleteTask(listId, task);
                  }}
                  className="gtasks-menu-item gtasks-menu-item--danger"
                >
                  <span className="gtasks-menu-item-left">
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>ลบ</span>
                  </span>
                </button>
              </div>
            )}
          </div>
        )}

        {isDone ? (
          <button
            type="button"
            onClick={() => onDeleteTask(listId, task)}
            disabled={isMutating}
            aria-label="ลบงานที่เสร็จแล้ว"
            className="gtasks-row-action-btn gtasks-row-action-btn--danger"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleStar(task.id);
            }}
            aria-label={isStarred ? 'นำดาวออก' : 'ติดดาว'}
            title={isStarred ? 'นำดาวออก' : 'เพิ่มลงรายการติดดาว'}
            className={`gtasks-row-action-btn ${
              isStarred ? 'gtasks-row-action-btn--starred' : ''
            }`}
          >
            <Star className={`h-4 w-4 ${isStarred ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
}

export function GoogleTaskListCard({
  list,
  allLists,
  isSingleColumn,
  sortMode,
  metaMap,
  isMutating,
  canDeleteList,
  onChangeSortMode,
  onRenameList,
  onClearCompleted,
  onDeleteList,
  onInlineAddTask,
  onToggleComplete,
  onToggleStar,
  onSaveEdit,
  onOpenSchedulePicker,
  onReorderTask,
  onDragReorder,
  onMoveToList,
  onDeleteTask,
}: {
  list: GoogleTaskListWithTasks;
  allLists: GoogleTaskList[];
  isSingleColumn: boolean;
  sortMode: TaskSortMode;
  metaMap: TaskMetaMap;
  isMutating: boolean;
  canDeleteList: boolean;
  onChangeSortMode: (listId: string, mode: TaskSortMode) => void;
  onRenameList: (list: GoogleTaskList) => void;
  onClearCompleted: (list: GoogleTaskList) => void;
  onDeleteList: (list: GoogleTaskList) => void;
  onInlineAddTask: (listId: string, payload: InlineAddTaskPayload) => Promise<void>;
  onToggleComplete: (listId: string, task: GoogleTask) => void;
  onToggleStar: (taskId: string) => void;
  onSaveEdit: (
    listId: string,
    task: GoogleTask,
    patch: { title: string; notes: string }
  ) => Promise<void>;
  onOpenSchedulePicker: (listId: string, task: GoogleTask) => void;
  onReorderTask: (
    listId: string,
    taskId: string,
    direction: 'up' | 'down' | 'top'
  ) => void;
  onDragReorder: (listId: string, draggedTaskId: string, targetTaskId: string) => void;
  onMoveToList: (sourceListId: string, targetListId: string, task: GoogleTask) => void;
  onDeleteTask: (listId: string, task: GoogleTask) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [composerOpen, setComposerOpen] = useState(false);
  const [subtaskParent, setSubtaskParent] = useState<GoogleTask | null>(null);
  const [completedExpanded, setCompletedExpanded] = useState(false);

  const [draftTitle, setDraftTitle] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftDueTime, setDraftDueTime] = useState('');
  const [draftRepeat, setDraftRepeat] = useState<TaskRepeatRule>('none');
  const [draftLocation, setDraftLocation] = useState('');
  const [draftStarred, setDraftStarred] = useState(false);
  const [showScheduleInline, setShowScheduleInline] = useState(false);

  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const { topLevelPending, subtasksByParent, completedTasks } = useMemo(() => {
    const pending: GoogleTask[] = [];
    const completed: GoogleTask[] = [];
    const subMap: Record<string, GoogleTask[]> = {};

    for (const task of list.tasks) {
      if (task.status === 'completed') {
        completed.push(task);
      } else if (task.parent) {
        if (!subMap[task.parent]) subMap[task.parent] = [];
        subMap[task.parent].push(task);
      } else {
        pending.push(task);
      }
    }

    const pendingIds = new Set(pending.map((t) => t.id));
    for (const [parentId, children] of Object.entries(subMap)) {
      if (!pendingIds.has(parentId)) {
        pending.push(...children);
        delete subMap[parentId];
      } else {
        subMap[parentId] = sortTasksByMode(children, 'my_order', metaMap);
      }
    }

    const sortedPending = sortTasksByMode(pending, sortMode, metaMap);
    const sortedCompleted = [...completed].sort((a, b) =>
      (b.completed || b.updated || '').localeCompare(a.completed || a.updated || '')
    );

    return {
      topLevelPending: sortedPending,
      subtasksByParent: subMap,
      completedTasks: sortedCompleted,
    };
  }, [list.tasks, metaMap, sortMode]);

  const dateGroups = useMemo(
    () => (sortMode === 'date' ? groupTasksByDate(topLevelPending, metaMap) : null),
    [metaMap, sortMode, topLevelPending]
  );

  const todayIso = getLocalDateIso(0);
  const tomorrowIso = getLocalDateIso(1);

  const resetComposer = () => {
    setDraftTitle('');
    setDraftNotes('');
    setDraftDueDate('');
    setDraftDueTime('');
    setDraftRepeat('none');
    setDraftLocation('');
    setDraftStarred(false);
    setShowScheduleInline(false);
    setSubtaskParent(null);
    setComposerOpen(false);
  };

  const handleSubmitInline = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed || isMutating) return;
    await onInlineAddTask(list.id, {
      title: trimmed,
      notes: draftNotes.trim(),
      dueDate: draftDueDate,
      dueTime: draftDueTime,
      repeatRule: draftDueDate ? draftRepeat : 'none',
      location: draftLocation.trim(),
      starred: draftStarred,
      parentId: subtaskParent?.id,
    });
    resetComposer();
  };

  const handleStartAddSubtask = (_listId: string, parentTask: GoogleTask) => {
    setSubtaskParent(parentTask);
    setComposerOpen(true);
  };

  const sortLabels: Array<{ id: TaskSortMode; label: string }> = [
    { id: 'my_order', label: 'ลำดับของฉัน' },
    { id: 'date', label: 'วันที่' },
    { id: 'starred', label: 'ติดดาวล่าสุด' },
    { id: 'title', label: 'ชื่อเรื่อง' },
  ];

  const activeSortLabel = sortLabels.find((s) => s.id === sortMode)?.label ?? 'ลำดับของฉัน';

  return (
    <section className={`gtasks-card ${isSingleColumn ? 'gtasks-card--wide' : ''}`}>
      <div className="gtasks-card-header">
        <div className="min-w-0">
          <h3 className="gtasks-card-title">{list.title}</h3>
          {sortMode !== 'my_order' && (
            <p className="gtasks-card-subtitle">เรียงตาม: {activeSortLabel}</p>
          )}
        </div>

        <div ref={menuRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label={`ตัวเลือกของรายการ ${list.title}`}
            className="gtasks-icon-btn gtasks-icon-btn--sm"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="gtasks-menu">
              <div className="gtasks-menu-section">จัดเรียงตาม</div>
              {sortLabels.map((option) => (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    onChangeSortMode(list.id, option.id);
                    setMenuOpen(false);
                  }}
                  className="gtasks-menu-item"
                >
                  <span>{option.label}</span>
                  {sortMode === option.id && (
                    <Check className="h-3.5 w-3.5 gtasks-icon-blue" />
                  )}
                </button>
              ))}

              <div className="gtasks-menu-divider" />

              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onRenameList(list);
                }}
                className="gtasks-menu-item"
              >
                <span className="gtasks-menu-item-left">
                  <Pencil className="h-3.5 w-3.5 gtasks-icon-muted" />
                  <span>เปลี่ยนชื่อรายการ</span>
                </span>
              </button>

              <button
                type="button"
                disabled={completedTasks.length === 0}
                onClick={() => {
                  setMenuOpen(false);
                  onClearCompleted(list);
                }}
                className="gtasks-menu-item"
              >
                <span className="gtasks-menu-item-left">
                  <ListChecks className="h-3.5 w-3.5 gtasks-icon-muted" />
                  <span>ลบงานที่เสร็จแล้วทั้งหมด</span>
                </span>
              </button>

              <button
                type="button"
                disabled={!canDeleteList}
                onClick={() => {
                  setMenuOpen(false);
                  onDeleteList(list);
                }}
                title={
                  canDeleteList
                    ? 'ลบชุดรายการนี้'
                    : 'ไม่สามารถลบรายการหลักเพียงรายการเดียวได้'
                }
                className="gtasks-menu-item gtasks-menu-item--danger"
              >
                <span className="gtasks-menu-item-left">
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>ลบรายการ</span>
                </span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Inline "+ เพิ่มงาน" Trigger or Composer */}
      <div className="gtasks-add-area">
        {!composerOpen ? (
          <button
            type="button"
            onClick={() => {
              setSubtaskParent(null);
              setComposerOpen(true);
            }}
            className="gtasks-add-trigger"
          >
            <span className="gtasks-add-trigger-icon">
              <Plus className="h-3.5 w-3.5" />
            </span>
            <span>เพิ่มงาน</span>
          </button>
        ) : (
          <form onSubmit={(e) => void handleSubmitInline(e)} className="gtasks-composer">
            {subtaskParent && (
              <div className="gtasks-subtask-banner">
                <span className="flex items-center gap-1 truncate">
                  <CornerDownRight className="h-3 w-3 shrink-0" />
                  <span className="truncate">งานย่อยของ: {subtaskParent.title}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setSubtaskParent(null)}
                  className="shrink-0 cursor-pointer underline"
                >
                  ยกเลิก
                </button>
              </div>
            )}

            <div className="flex items-start gap-2">
              <Circle className="mt-1 h-4 w-4 shrink-0 gtasks-icon-muted" />
              <div className="min-w-0 flex-1">
                <input
                  type="text"
                  autoFocus
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  placeholder="ชื่อเรื่อง"
                  className="gtasks-composer-input"
                />
                <textarea
                  rows={2}
                  value={draftNotes}
                  onChange={(e) => setDraftNotes(e.target.value)}
                  placeholder="รายละเอียด"
                  className="gtasks-composer-notes"
                />
              </div>
              <button
                type="button"
                onClick={() => setDraftStarred((prev) => !prev)}
                title={draftStarred ? 'นำดาวออก' : 'ติดดาว'}
                className={`gtasks-icon-btn gtasks-icon-btn--xs ${
                  draftStarred ? 'gtasks-row-action-btn--starred' : ''
                }`}
              >
                <Star className={`h-4 w-4 ${draftStarred ? 'fill-current' : ''}`} />
              </button>
            </div>

            <div className="gtasks-quick-chips">
              <button
                type="button"
                onClick={() => setDraftDueDate(draftDueDate === todayIso ? '' : todayIso)}
                className={`gtasks-chip-btn ${
                  draftDueDate === todayIso ? 'gtasks-chip-btn--active' : ''
                }`}
              >
                วันนี้
              </button>
              <button
                type="button"
                onClick={() =>
                  setDraftDueDate(draftDueDate === tomorrowIso ? '' : tomorrowIso)
                }
                className={`gtasks-chip-btn ${
                  draftDueDate === tomorrowIso ? 'gtasks-chip-btn--active' : ''
                }`}
              >
                พรุ่งนี้
              </button>
              <button
                type="button"
                onClick={() => setShowScheduleInline((prev) => !prev)}
                className={`gtasks-chip-btn ${
                  showScheduleInline ||
                  draftDueTime ||
                  draftLocation ||
                  draftRepeat !== 'none'
                    ? 'gtasks-chip-btn--active'
                    : ''
                }`}
              >
                <Calendar className="h-3 w-3" />
                <span>
                  {draftDueDate || draftDueTime
                    ? formatTaskSchedule(
                        draftDueDate ? `${draftDueDate}T00:00:00.000Z` : undefined,
                        {
                          dueTime: draftDueTime,
                          repeatRule: draftRepeat,
                        }
                      )?.label || 'วัน/เวลา'
                    : 'วัน/เวลา/นัดหมาย'}
                </span>
              </button>
            </div>

            {showScheduleInline && (
              <div className="gtasks-inline-schedule-box">
                <div className="gtasks-grid-2">
                  <input
                    type="date"
                    value={draftDueDate}
                    onChange={(e) => setDraftDueDate(e.target.value)}
                    aria-label="วันที่"
                    className="gtasks-field tabular-nums"
                  />
                  <input
                    type="time"
                    value={draftDueTime}
                    onChange={(e) => {
                      setDraftDueTime(e.target.value);
                      if (e.target.value && !draftDueDate) setDraftDueDate(todayIso);
                    }}
                    aria-label="เวลา"
                    className="gtasks-field tabular-nums"
                  />
                </div>
                <div className="gtasks-grid-2">
                  <select
                    value={draftRepeat}
                    onChange={(e) => {
                      const next = e.target.value as TaskRepeatRule;
                      setDraftRepeat(next);
                      if (next !== 'none' && !draftDueDate) setDraftDueDate(todayIso);
                    }}
                    aria-label="การเกิดซ้ำ"
                    className="gtasks-field"
                  >
                    <option value="none">ไม่เกิดซ้ำ</option>
                    <option value="daily">ทุกวัน</option>
                    <option value="weekly">ทุกสัปดาห์</option>
                    <option value="monthly">ทุกเดือน</option>
                    <option value="yearly">ทุกปี</option>
                  </select>
                  <input
                    type="text"
                    value={draftLocation}
                    onChange={(e) => setDraftLocation(e.target.value)}
                    placeholder="สถานที่นัดหมาย"
                    className="gtasks-field"
                  />
                </div>
              </div>
            )}

            <div className="mt-3 flex items-center justify-end gap-1.5">
              <button
                type="button"
                onClick={resetComposer}
                className="gtasks-pill-btn gtasks-pill-btn--ghost gtasks-pill-btn--sm"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={!draftTitle.trim() || isMutating}
                className="gtasks-pill-btn gtasks-pill-btn--primary gtasks-pill-btn--sm"
              >
                เพิ่ม
              </button>
            </div>
          </form>
        )}
      </div>

      {/* Scrollable Task Rows */}
      <div className="cozy-scroll gtasks-list-scroll">
        {topLevelPending.length === 0 ? (
          <div className="gtasks-empty">
            <div className="gtasks-empty-icon">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <p className="gtasks-empty-title">ยังไม่มีงานค้างอยู่</p>
            <p className="gtasks-empty-desc">
              กด &quot;เพิ่มงาน&quot; ด้านบนเพื่อบันทึกงานหรือตารางนัดหมายใหม่
            </p>
          </div>
        ) : dateGroups ? (
          <div>
            {dateGroups.map((group) => (
              <div key={group.key} className="mb-2">
                <div
                  className={`gtasks-date-group-heading ${
                    group.key === 'overdue'
                      ? 'gtasks-date-group-heading--overdue'
                      : group.key === 'today'
                        ? 'gtasks-date-group-heading--today'
                        : ''
                  }`}
                >
                  {group.label}
                </div>
                {group.tasks.map((task) => (
                  <div key={task.id}>
                    <GoogleTaskRow
                      listId={list.id}
                      task={task}
                      allLists={allLists}
                      meta={metaMap[task.id]}
                      canReorder={false}
                      isFirst={false}
                      isLast={false}
                      isMutating={isMutating}
                      onToggleComplete={onToggleComplete}
                      onToggleStar={onToggleStar}
                      onSaveEdit={onSaveEdit}
                      onOpenSchedulePicker={onOpenSchedulePicker}
                      onReorderTask={onReorderTask}
                      onAddSubtask={handleStartAddSubtask}
                      onMoveToList={onMoveToList}
                      onDeleteTask={onDeleteTask}
                    />
                    {subtasksByParent[task.id]?.map((sub) => (
                      <GoogleTaskRow
                        key={sub.id}
                        listId={list.id}
                        task={sub}
                        allLists={allLists}
                        meta={metaMap[sub.id]}
                        isSubtask
                        canReorder={false}
                        isFirst={false}
                        isLast={false}
                        isMutating={isMutating}
                        onToggleComplete={onToggleComplete}
                        onToggleStar={onToggleStar}
                        onSaveEdit={onSaveEdit}
                        onOpenSchedulePicker={onOpenSchedulePicker}
                        onReorderTask={onReorderTask}
                        onMoveToList={onMoveToList}
                        onDeleteTask={onDeleteTask}
                      />
                    ))}
                  </div>
                ))}
              </div>
            ))}
          </div>
        ) : (
          <div>
            {topLevelPending.map((task, idx) => (
              <div key={task.id}>
                <GoogleTaskRow
                  listId={list.id}
                  task={task}
                  allLists={allLists}
                  meta={metaMap[task.id]}
                  canReorder={sortMode === 'my_order'}
                  isFirst={idx === 0}
                  isLast={idx === topLevelPending.length - 1}
                  isMutating={isMutating}
                  isDragOver={dragOverId === task.id && draggedId !== task.id}
                  onDragStart={() => setDraggedId(task.id)}
                  onDragOver={(e) => {
                    if (sortMode !== 'my_order' || !draggedId || draggedId === task.id) return;
                    e.preventDefault();
                    setDragOverId(task.id);
                  }}
                  onDrop={() => {
                    if (draggedId && draggedId !== task.id) {
                      onDragReorder(list.id, draggedId, task.id);
                    }
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  onDragEnd={() => {
                    setDraggedId(null);
                    setDragOverId(null);
                  }}
                  onToggleComplete={onToggleComplete}
                  onToggleStar={onToggleStar}
                  onSaveEdit={onSaveEdit}
                  onOpenSchedulePicker={onOpenSchedulePicker}
                  onReorderTask={onReorderTask}
                  onAddSubtask={handleStartAddSubtask}
                  onMoveToList={onMoveToList}
                  onDeleteTask={onDeleteTask}
                />
                {subtasksByParent[task.id]?.map((sub) => (
                  <GoogleTaskRow
                    key={sub.id}
                    listId={list.id}
                    task={sub}
                    allLists={allLists}
                    meta={metaMap[sub.id]}
                    isSubtask
                    canReorder={false}
                    isFirst={false}
                    isLast={false}
                    isMutating={isMutating}
                    onToggleComplete={onToggleComplete}
                    onToggleStar={onToggleStar}
                    onSaveEdit={onSaveEdit}
                    onOpenSchedulePicker={onOpenSchedulePicker}
                    onReorderTask={onReorderTask}
                    onMoveToList={onMoveToList}
                    onDeleteTask={onDeleteTask}
                  />
                ))}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Collapsible Completed Section */}
      {completedTasks.length > 0 && (
        <div className="gtasks-completed-section">
          <button
            type="button"
            onClick={() => setCompletedExpanded((prev) => !prev)}
            className="gtasks-completed-toggle"
          >
            {completedExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
            <span>เสร็จแล้ว ({completedTasks.length})</span>
          </button>

          {completedExpanded && (
            <div className="cozy-scroll gtasks-completed-list">
              {completedTasks.map((task) => (
                <GoogleTaskRow
                  key={task.id}
                  listId={list.id}
                  task={task}
                  allLists={allLists}
                  meta={metaMap[task.id]}
                  canReorder={false}
                  isFirst={false}
                  isLast={false}
                  isMutating={isMutating}
                  onToggleComplete={onToggleComplete}
                  onToggleStar={onToggleStar}
                  onSaveEdit={onSaveEdit}
                  onOpenSchedulePicker={onOpenSchedulePicker}
                  onReorderTask={onReorderTask}
                  onMoveToList={onMoveToList}
                  onDeleteTask={onDeleteTask}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function GoogleTasksStarredCard({
  lists,
  metaMap,
  sortMode,
  isMutating,
  onChangeSort,
  onOpenCreateStarred,
  onToggleComplete,
  onToggleStar,
  onSaveEdit,
  onOpenSchedulePicker,
  onMoveToList,
  onDeleteTask,
}: {
  lists: GoogleTaskListWithTasks[];
  metaMap: TaskMetaMap;
  sortMode: 'starred_recent' | 'date';
  isMutating: boolean;
  onChangeSort: (mode: 'starred_recent' | 'date') => void;
  onOpenCreateStarred: () => void;
  onToggleComplete: (listId: string, task: GoogleTask) => void;
  onToggleStar: (taskId: string) => void;
  onSaveEdit: (
    listId: string,
    task: GoogleTask,
    patch: { title: string; notes: string }
  ) => Promise<void>;
  onOpenSchedulePicker: (listId: string, task: GoogleTask) => void;
  onMoveToList: (sourceListId: string, targetListId: string, task: GoogleTask) => void;
  onDeleteTask: (listId: string, task: GoogleTask) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuOpen]);

  const starredEntries = useMemo(() => {
    const entries: Array<{ listId: string; listTitle: string; task: GoogleTask }> = [];
    for (const list of lists) {
      for (const task of list.tasks) {
        if (task.status !== 'completed' && metaMap[task.id]?.starred) {
          entries.push({ listId: list.id, listTitle: list.title, task });
        }
      }
    }

    if (sortMode === 'date') {
      entries.sort((a, b) => {
        const da = a.task.due?.slice(0, 10) || '9999-12-31';
        const db = b.task.due?.slice(0, 10) || '9999-12-31';
        if (da !== db) return da.localeCompare(db);
        const ta = metaMap[a.task.id]?.dueTime || '23:59';
        const tb = metaMap[b.task.id]?.dueTime || '23:59';
        return ta.localeCompare(tb);
      });
    } else {
      entries.sort(
        (a, b) =>
          (metaMap[b.task.id]?.starredAt ?? 0) - (metaMap[a.task.id]?.starredAt ?? 0)
      );
    }

    return entries;
  }, [lists, metaMap, sortMode]);

  return (
    <section className="gtasks-card gtasks-card--wide">
      <div className="gtasks-card-header">
        <div>
          <h3 className="gtasks-card-title">งานที่ติดดาว</h3>
          <p className="gtasks-card-subtitle">
            {sortMode === 'date' ? 'เรียงตามวันที่' : 'เรียงตามติดดาวล่าสุด'}
          </p>
        </div>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-label="ตัวเลือกการเรียงลำดับงานที่ติดดาว"
            className="gtasks-icon-btn gtasks-icon-btn--sm"
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {menuOpen && (
            <div className="gtasks-menu">
              <div className="gtasks-menu-section">จัดเรียงตาม</div>
              <button
                type="button"
                onClick={() => {
                  onChangeSort('starred_recent');
                  setMenuOpen(false);
                }}
                className="gtasks-menu-item"
              >
                <span>ติดดาวล่าสุด</span>
                {sortMode === 'starred_recent' && (
                  <Check className="h-3.5 w-3.5 gtasks-icon-blue" />
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  onChangeSort('date');
                  setMenuOpen(false);
                }}
                className="gtasks-menu-item"
              >
                <span>วันที่</span>
                {sortMode === 'date' && <Check className="h-3.5 w-3.5 gtasks-icon-blue" />}
              </button>
            </div>
          )}
        </div>
      </div>

      <div className="gtasks-add-area">
        <button
          type="button"
          onClick={onOpenCreateStarred}
          className="gtasks-add-trigger"
        >
          <span className="gtasks-add-trigger-icon">
            <Plus className="h-3.5 w-3.5" />
          </span>
          <span>เพิ่มงานที่ติดดาว</span>
        </button>
      </div>

      <div className="cozy-scroll gtasks-list-scroll">
        {starredEntries.length === 0 ? (
          <div className="gtasks-empty">
            <div className="gtasks-empty-icon gtasks-empty-icon--star">
              <Star className="h-7 w-7" />
            </div>
            <p className="gtasks-empty-title">ยังไม่มีงานที่ติดดาว</p>
            <p className="gtasks-empty-desc">
              กดไอคอนรูปดาวท้ายงานสำคัญ เพื่อรวบรวมไว้ดูและติดตามอย่างรวดเร็วที่นี่
            </p>
          </div>
        ) : (
          <div>
            {starredEntries.map(({ listId, listTitle, task }) => (
              <GoogleTaskRow
                key={`${listId}:${task.id}`}
                listId={listId}
                task={task}
                allLists={lists}
                meta={metaMap[task.id]}
                showListBadge={listTitle}
                canReorder={false}
                isFirst={false}
                isLast={false}
                isMutating={isMutating}
                onToggleComplete={onToggleComplete}
                onToggleStar={onToggleStar}
                onSaveEdit={onSaveEdit}
                onOpenSchedulePicker={onOpenSchedulePicker}
                onReorderTask={() => {}}
                onMoveToList={onMoveToList}
                onDeleteTask={onDeleteTask}
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function TaskListNameDialog({
  mode,
  initialTitle,
  isSaving,
  onSubmit,
  onClose,
}: {
  mode: 'create' | 'rename';
  initialTitle: string;
  isSaving: boolean;
  onSubmit: (title: string) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(initialTitle);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || isSaving) return;
    await onSubmit(title.trim());
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'create' ? 'สร้างรายการใหม่' : 'เปลี่ยนชื่อรายการ'}
      onClick={onClose}
      className="gtasks-dialog-backdrop"
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="gtasks-dialog gtasks-dialog--sm"
      >
        <div className="gtasks-dialog-head">
          <h3 className="gtasks-dialog-title">
            {mode === 'create' ? 'สร้างรายการใหม่' : 'เปลี่ยนชื่อรายการ'}
          </h3>
        </div>
        <div className="gtasks-dialog-body">
          <input
            type="text"
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="ป้อนชื่อรายการ เช่น งานด่วน, เรื่องส่วนตัว..."
            className="gtasks-field gtasks-field--lg"
          />
        </div>
        <div className="gtasks-dialog-foot">
          <button
            type="button"
            onClick={onClose}
            className="gtasks-pill-btn gtasks-pill-btn--ghost"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={!title.trim() || isSaving}
            className="gtasks-pill-btn gtasks-pill-btn--primary"
          >
            {isSaving ? 'กำลังบันทึก...' : 'เสร็จสิ้น'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function TasksPinboardConfirmDialog({
  pendingConfirm,
  setPendingConfirm,
  runConfirmedMutation,
}: {
  pendingConfirm: PendingConfirmation | null;
  setPendingConfirm: (next: PendingConfirmation | null) => void;
  runConfirmedMutation: () => Promise<void>;
}) {
  if (!pendingConfirm) return null;

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="tasks-confirm-title"
      onClick={() => setPendingConfirm(null)}
      className="gtasks-dialog-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="gtasks-dialog gtasks-dialog--sm"
      >
        <div className="gtasks-dialog-body">
          <div className="flex items-start gap-3">
            <span
              className={`gtasks-empty-icon h-9 w-9 shrink-0 ${
                pendingConfirm.tone === 'danger' ? 'gtasks-icon-danger' : ''
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h3 id="tasks-confirm-title" className="gtasks-dialog-title">
                {pendingConfirm.title}
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed gtasks-text-muted">
                {pendingConfirm.description}
              </p>
            </div>
          </div>
        </div>

        <div className="gtasks-dialog-foot">
          <button
            type="button"
            onClick={() => setPendingConfirm(null)}
            className="gtasks-pill-btn gtasks-pill-btn--ghost"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            onClick={() => void runConfirmedMutation()}
            className={`gtasks-pill-btn ${
              pendingConfirm.tone === 'danger'
                ? 'gtasks-pill-btn--danger'
                : 'gtasks-pill-btn--primary'
            }`}
          >
            {pendingConfirm.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export type { InlineAddTaskPayload, ScheduleFormValue };
