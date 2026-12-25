import type { GoogleTask } from '../types/game';

export type TaskSortMode = 'my_order' | 'date' | 'starred' | 'title';
export type TaskRepeatRule = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type TasksSidebarView = 'all' | 'starred';

export interface GoogleTaskLocalMeta {
  starred?: boolean;
  starredAt?: number;
  /** Optional HH:mm 24h appointment time (Google Tasks REST API v1 stores date-only in `due`) */
  dueTime?: string;
  repeatRule?: TaskRepeatRule;
  location?: string;
}

export interface GoogleTasksUiPrefs {
  activeView: TasksSidebarView;
  visibleListIds: string[];
  sortByListId: Record<string, TaskSortMode>;
  starredSort: 'starred_recent' | 'date';
  sidebarOpen: boolean;
}

export type TaskMetaMap = Record<string, GoogleTaskLocalMeta>;

const META_PREFIX = 'cozy_google_tasks_meta_v1:';
const PREFS_PREFIX = 'cozy_google_tasks_prefs_v1:';

function safeStorageKey(prefix: string, userId?: string | null): string {
  return `${prefix}${userId || 'default'}`;
}

export function loadTaskMetaMap(userId?: string | null): TaskMetaMap {
  try {
    const raw = window.localStorage.getItem(safeStorageKey(META_PREFIX, userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as TaskMetaMap;
  } catch {
    return {};
  }
}

export function saveTaskMetaMap(userId: string | null | undefined, map: TaskMetaMap): void {
  try {
    window.localStorage.setItem(safeStorageKey(META_PREFIX, userId), JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTasksUiPrefs(userId?: string | null): GoogleTasksUiPrefs {
  const defaults: GoogleTasksUiPrefs = {
    activeView: 'all',
    visibleListIds: [],
    sortByListId: {},
    starredSort: 'starred_recent',
    sidebarOpen: true,
  };
  try {
    const raw = window.localStorage.getItem(safeStorageKey(PREFS_PREFIX, userId));
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<GoogleTasksUiPrefs>;
    return {
      activeView: parsed.activeView === 'starred' ? 'starred' : 'all',
      visibleListIds: Array.isArray(parsed.visibleListIds)
        ? parsed.visibleListIds.filter((id): id is string => typeof id === 'string')
        : [],
      sortByListId:
        parsed.sortByListId && typeof parsed.sortByListId === 'object'
          ? (parsed.sortByListId as Record<string, TaskSortMode>)
          : {},
      starredSort: parsed.starredSort === 'date' ? 'date' : 'starred_recent',
      sidebarOpen: typeof parsed.sidebarOpen === 'boolean' ? parsed.sidebarOpen : true,
    };
  } catch {
    return defaults;
  }
}

export function saveTasksUiPrefs(
  userId: string | null | undefined,
  prefs: GoogleTasksUiPrefs
): void {
  try {
    window.localStorage.setItem(safeStorageKey(PREFS_PREFIX, userId), JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalDateIso(offsetDays = 0): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offsetDays);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getRepeatLabel(rule?: TaskRepeatRule): string | null {
  switch (rule) {
    case 'daily':
      return 'ทุกวัน';
    case 'weekly':
      return 'ทุกสัปดาห์';
    case 'monthly':
      return 'ทุกเดือน';
    case 'yearly':
      return 'ทุกปี';
    default:
      return null;
  }
}

export type DueDateState = 'overdue' | 'today' | 'tomorrow' | 'upcoming' | 'none';

export interface FormattedDueSchedule {
  label: string;
  state: DueDateState;
  datePart: string | null;
  timePart: string | null;
  repeatLabel: string | null;
}

export function formatTaskSchedule(
  dueIso?: string,
  meta?: GoogleTaskLocalMeta
): FormattedDueSchedule | null {
  const datePart = dueIso ? dueIso.slice(0, 10) : null;
  const timePart = meta?.dueTime?.trim() ? meta.dueTime.trim() : null;
  const repeatLabel = getRepeatLabel(meta?.repeatRule);

  if (!datePart && !timePart) return null;

  const todayIso = getLocalDateIso(0);
  const tomorrowIso = getLocalDateIso(1);
  const yesterdayIso = getLocalDateIso(-1);

  let state: DueDateState = 'none';
  let dateLabel = '';

  if (datePart) {
    if (datePart < todayIso) {
      state = 'overdue';
      if (datePart === yesterdayIso) {
        dateLabel = 'เมื่อวาน';
      } else {
        const parsed = new Date(`${datePart}T00:00:00`);
        dateLabel = Number.isNaN(parsed.getTime())
          ? datePart
          : parsed.toLocaleDateString('th-TH', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            });
      }
    } else if (datePart === todayIso) {
      state = 'today';
      dateLabel = 'วันนี้';
    } else if (datePart === tomorrowIso) {
      state = 'tomorrow';
      dateLabel = 'พรุ่งนี้';
    } else {
      state = 'upcoming';
      const parsed = new Date(`${datePart}T00:00:00`);
      const nowYear = new Date().getFullYear();
      dateLabel = Number.isNaN(parsed.getTime())
        ? datePart
        : parsed.toLocaleDateString('th-TH', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            ...(parsed.getFullYear() !== nowYear ? { year: '2-digit' } : {}),
          });
    }
  }

  // If scheduled for today with a specific time that has already passed, treat as overdue
  if (state === 'today' && timePart) {
    const [hh, mm] = timePart.split(':').map((n) => Number.parseInt(n, 10));
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      const now = new Date();
      const target = new Date();
      target.setHours(hh, mm, 0, 0);
      if (target.getTime() < now.getTime()) {
        state = 'overdue';
      }
    }
  }

  const parts: string[] = [];
  if (dateLabel) parts.push(dateLabel);
  if (timePart) parts.push(`${timePart} น.`);

  return {
    label: parts.join(', '),
    state,
    datePart,
    timePart,
    repeatLabel,
  };
}

export function getTaskSortTimestamp(task: GoogleTask, meta?: GoogleTaskLocalMeta): number {
  const datePart = task.due?.slice(0, 10);
  if (!datePart) return Number.POSITIVE_INFINITY;
  const timePart = meta?.dueTime?.trim() || '23:59';
  const dt = new Date(`${datePart}T${timePart}:00`);
  const ts = dt.getTime();
  return Number.isNaN(ts) ? Number.POSITIVE_INFINITY : ts;
}

export function sortTasksByMode(
  tasks: GoogleTask[],
  mode: TaskSortMode,
  metaMap: TaskMetaMap
): GoogleTask[] {
  const copy = [...tasks];
  if (mode === 'my_order') {
    copy.sort((a, b) => {
      const pa = a.position ?? '';
      const pb = b.position ?? '';
      if (pa && pb && pa !== pb) return pa.localeCompare(pb);
      return 0;
    });
    return copy;
  }

  if (mode === 'date') {
    copy.sort((a, b) => {
      const ta = getTaskSortTimestamp(a, metaMap[a.id]);
      const tb = getTaskSortTimestamp(b, metaMap[b.id]);
      if (ta !== tb) return ta - tb;
      return (a.position ?? '').localeCompare(b.position ?? '');
    });
    return copy;
  }

  if (mode === 'starred') {
    copy.sort((a, b) => {
      const ma = metaMap[a.id];
      const mb = metaMap[b.id];
      const sa = ma?.starred ? 1 : 0;
      const sb = mb?.starred ? 1 : 0;
      if (sa !== sb) return sb - sa;
      if (sa === 1 && sb === 1) {
        const atA = ma?.starredAt ?? 0;
        const atB = mb?.starredAt ?? 0;
        if (atA !== atB) return atB - atA;
      }
      return (a.position ?? '').localeCompare(b.position ?? '');
    });
    return copy;
  }

  // 'title'
  copy.sort((a, b) => a.title.localeCompare(b.title, 'th', { sensitivity: 'base' }));
  return copy;
}

export interface DateGroupedTasks {
  key: DueDateState;
  label: string;
  tasks: GoogleTask[];
}

export function groupTasksByDate(
  tasks: GoogleTask[],
  metaMap: TaskMetaMap
): DateGroupedTasks[] {
  const buckets: Record<DueDateState, GoogleTask[]> = {
    overdue: [],
    today: [],
    tomorrow: [],
    upcoming: [],
    none: [],
  };

  for (const task of tasks) {
    const sched = formatTaskSchedule(task.due, metaMap[task.id]);
    const state: DueDateState = sched?.state ?? 'none';
    buckets[state].push(task);
  }

  const ordered: Array<{ key: DueDateState; label: string }> = [
    { key: 'overdue', label: 'เลยกำหนด' },
    { key: 'today', label: 'วันนี้' },
    { key: 'tomorrow', label: 'พรุ่งนี้' },
    { key: 'upcoming', label: 'กำลังจะมาถึง' },
    { key: 'none', label: 'ไม่มีวันที่' },
  ];

  return ordered
    .filter((b) => buckets[b.key].length > 0)
    .map((b) => ({
      key: b.key,
      label: b.label,
      tasks: buckets[b.key],
    }));
}
