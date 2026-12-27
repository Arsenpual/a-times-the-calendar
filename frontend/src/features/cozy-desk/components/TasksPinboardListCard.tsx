import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Circle,
  CornerDownRight,
  ListChecks,
  MoreVertical,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react';
import type { GoogleTask, GoogleTaskList } from '../types/game';
import type { GoogleTaskListWithTasks } from '../../../domains/ai/tasksApi';
import {
  formatTaskSchedule,
  getLocalDateIso,
  groupTasksByDate,
  sortTasksByMode,
  type TaskMetaMap,
  type TaskRepeatRule,
  type TaskSortMode,
} from '../lib/googleTasksLocalMeta';
import type { InlineAddTaskPayload } from './TasksPinboardSubsections';
import { GoogleTaskRow } from './TasksPinboardRow';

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
