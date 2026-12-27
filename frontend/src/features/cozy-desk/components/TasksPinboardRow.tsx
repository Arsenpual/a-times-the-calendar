import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Calendar,
  Check,
  ChevronRight,
  Clock,
  CornerDownRight,
  FolderInput,
  GripVertical,
  MapPin,
  MoreVertical,
  Pencil,
  Plus,
  Repeat,
  Star,
  Trash2,
} from 'lucide-react';
import type { GoogleTask, GoogleTaskList } from '../types/game';
import type { GoogleTaskListWithTasks } from '../../../domains/ai/tasksApi';
import {
  formatTaskSchedule,
  type GoogleTaskLocalMeta,
  type TaskMetaMap,
} from '../lib/googleTasksLocalMeta';

export interface TaskRowProps {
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

export function GoogleTaskRow({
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
