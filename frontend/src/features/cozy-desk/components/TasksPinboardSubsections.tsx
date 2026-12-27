import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Plus,
  Star,
} from 'lucide-react';
import type { GoogleTaskListWithTasks } from '../../../domains/ai/tasksApi';
import type {
  TaskRepeatRule,
  TasksSidebarView,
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
