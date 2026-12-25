import type { GoogleTask, GoogleTaskList } from '../types/game';

const TASKS_API_BASE = 'https://tasks.googleapis.com/tasks/v1';

export class GoogleTasksApiError extends Error {
  public readonly status: number;
  public readonly isScopeError: boolean;
  public readonly reason?: string;

  constructor(
    status: number,
    message: string,
    options?: { isScopeError?: boolean; reason?: string }
  ) {
    super(message);
    this.name = 'GoogleTasksApiError';
    this.status = status;
    this.isScopeError = options?.isScopeError ?? status === 403;
    this.reason = options?.reason;
  }
}

async function parseGoogleTasksErrorDetail(
  res: Response
): Promise<{ reason?: string; rawMessage?: string }> {
  try {
    const body = (await res.json()) as {
      error?: {
        message?: string;
        status?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    const reason = body?.error?.errors?.[0]?.reason || body?.error?.status;
    const rawMessage = body?.error?.message || body?.error?.errors?.[0]?.message;
    return { reason, rawMessage };
  } catch {
    return {};
  }
}

async function tasksFetch<T>(
  path: string,
  accessToken: string,
  options: RequestInit = {},
  retryAttempt = 0
): Promise<T> {
  const hasJsonBody = typeof options.body === 'string' && options.body.length > 0;
  const method = (options.method || 'GET').toUpperCase();

  const res = await fetch(`${TASKS_API_BASE}${path}`, {
    ...options,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
      ...(hasJsonBody ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers,
    },
  });

  if (!res.ok) {
    if (res.status === 401) {
      throw new GoogleTasksApiError(
        401,
        'เซสชัน Google หมดอายุ กรุณากด Sign in with Google ใหม่อีกครั้ง',
        { isScopeError: false }
      );
    }

    const { reason, rawMessage } = await parseGoogleTasksErrorDetail(res);
    const lower = (rawMessage || '').toLowerCase();

    // Auto-retry idempotent GET once on transient rate-limit / server hiccup
    const isTransient =
      res.status === 429 ||
      res.status === 503 ||
      reason === 'rateLimitExceeded' ||
      reason === 'userRateLimitExceeded';
    if (method === 'GET' && isTransient && retryAttempt < 1) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      return tasksFetch<T>(path, accessToken, options, retryAttempt + 1);
    }

    if (res.status === 403) {
      if (
        reason === 'accessNotConfigured' ||
        lower.includes('has not been used in project') ||
        lower.includes('api has not been enabled') ||
        lower.includes('is disabled')
      ) {
        throw new GoogleTasksApiError(
          403,
          'ยังไม่ได้เปิดใช้งาน Google Tasks API ใน Google Cloud Project ของระบบ กรุณาเปิด Tasks API ใน Google Cloud Console ก่อนใช้งาน',
          { isScopeError: false, reason }
        );
      }
      if (reason === 'rateLimitExceeded' || reason === 'userRateLimitExceeded') {
        throw new GoogleTasksApiError(
          403,
          'เรียกใช้งาน Google Tasks ถี่เกินขีดจำกัดชั่วคราว กรุณารอสักครู่แล้วกดลองใหม่',
          { isScopeError: false, reason }
        );
      }
      throw new GoogleTasksApiError(
        403,
        'ยังไม่มีสิทธิ์เข้าถึง Google Tasks กรุณากด Sign in with Google เพื่ออนุญาตสิทธิ์ Tasks ใหม่อีกครั้ง',
        { isScopeError: true, reason }
      );
    }

    if (res.status === 400) {
      if (lower.includes('default') && lower.includes('delete')) {
        throw new GoogleTasksApiError(
          400,
          'ไม่สามารถลบชุดรายการหลักเริ่มต้นของ Google Tasks ได้',
          { isScopeError: false, reason }
        );
      }
      throw new GoogleTasksApiError(
        400,
        rawMessage
          ? `Google Tasks ปฏิเสธคำขอ (400): ${rawMessage}`
          : 'Google Tasks ปฏิเสธคำขอ (400) กรุณาลองใหม่อีกครั้ง',
        { isScopeError: false, reason }
      );
    }

    if (res.status === 404) {
      throw new GoogleTasksApiError(
        404,
        'ไม่พบรายการหรืองานนี้ใน Google Tasks แล้ว กรุณากดรีเฟรชเพื่ออัปเดตข้อมูลล่าสุด',
        { isScopeError: false, reason }
      );
    }

    if (res.status === 429) {
      throw new GoogleTasksApiError(
        429,
        'เรียกใช้งาน Google Tasks ถี่เกินขีดจำกัดชั่วคราว กรุณารอสักครู่แล้วกดลองใหม่',
        { isScopeError: false, reason }
      );
    }

    if (res.status >= 500) {
      throw new GoogleTasksApiError(
        res.status,
        `เซิร์ฟเวอร์ Google Tasks ขัดข้องชั่วคราว (${res.status}) กรุณากดลองใหม่อีกครั้ง`,
        { isScopeError: false, reason }
      );
    }

    throw new GoogleTasksApiError(
      res.status,
      rawMessage
        ? `ไม่สามารถเชื่อมต่อ Google Tasks ได้ (${res.status}): ${rawMessage}`
        : `ไม่สามารถเชื่อมต่อ Google Tasks ได้ (${res.status})`,
      { isScopeError: false, reason }
    );
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

export async function fetchTaskLists(accessToken: string): Promise<GoogleTaskList[]> {
  interface ListsResponse {
    nextPageToken?: string;
    items?: Array<{ id?: string; title?: string; updated?: string }>;
  }

  const allItems: NonNullable<ListsResponse['items']> = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  do {
    const query = new URLSearchParams({ maxResults: '100' });
    if (pageToken) {
      query.set('pageToken', pageToken);
    }

    const data = await tasksFetch<ListsResponse>(
      `/users/@me/lists?${query.toString()}`,
      accessToken
    );
    if (data.items?.length) {
      allItems.push(...data.items);
    }
    pageToken = data.nextPageToken;
    pageCount += 1;
  } while (pageToken && pageCount < 5);

  return allItems
    .filter((item): item is { id: string; title?: string; updated?: string } => Boolean(item.id))
    .map((item) => ({
      id: item.id,
      title: item.title || 'รายการงาน',
      updated: item.updated,
    }));
}

export async function createTaskList(
  accessToken: string,
  title: string
): Promise<GoogleTaskList> {
  const created = await tasksFetch<{ id: string; title?: string; updated?: string }>(
    '/users/@me/lists',
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({ title: title.trim() }),
    }
  );
  return {
    id: created.id,
    title: created.title || title.trim(),
    updated: created.updated,
  };
}

export async function updateTaskList(
  accessToken: string,
  taskListId: string,
  title: string
): Promise<GoogleTaskList> {
  const updated = await tasksFetch<{ id: string; title?: string; updated?: string }>(
    `/users/@me/lists/${encodeURIComponent(taskListId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify({ title: title.trim() }),
    }
  );
  return {
    id: updated.id,
    title: updated.title || title.trim(),
    updated: updated.updated,
  };
}

export async function deleteTaskList(
  accessToken: string,
  taskListId: string
): Promise<void> {
  await tasksFetch<void>(
    `/users/@me/lists/${encodeURIComponent(taskListId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}

interface RawGoogleTaskItem {
  id?: string;
  title?: string;
  notes?: string;
  due?: string;
  status?: string;
  updated?: string;
  completed?: string;
  parent?: string;
  position?: string;
  deleted?: boolean;
}

function normalizeTask(item: RawGoogleTaskItem, fallbackTitle = '(ไม่มีชื่องาน)'): GoogleTask {
  return {
    id: item.id || '',
    title: item.title || fallbackTitle,
    notes: item.notes,
    due: item.due,
    status: item.status === 'completed' ? 'completed' : 'needsAction',
    updated: item.updated,
    completed: item.completed,
    parent: item.parent,
    position: item.position,
  };
}

export async function fetchTasks(
  accessToken: string,
  taskListId: string
): Promise<GoogleTask[]> {
  interface TasksResponse {
    nextPageToken?: string;
    items?: RawGoogleTaskItem[];
  }

  const allItems: RawGoogleTaskItem[] = [];
  let pageToken: string | undefined;
  let pageCount = 0;

  do {
    const query = new URLSearchParams({
      showCompleted: 'true',
      showHidden: 'true',
      maxResults: '100',
    });
    if (pageToken) {
      query.set('pageToken', pageToken);
    }

    const data = await tasksFetch<TasksResponse>(
      `/lists/${encodeURIComponent(taskListId)}/tasks?${query.toString()}`,
      accessToken
    );

    if (data.items?.length) {
      allItems.push(...data.items);
    }
    pageToken = data.nextPageToken;
    pageCount += 1;
  } while (pageToken && pageCount < 10);

  return allItems
    .filter((item) => Boolean(item.id) && !item.deleted)
    .map((item) => normalizeTask(item));
}

export interface GoogleTaskListWithTasks extends GoogleTaskList {
  tasks: GoogleTask[];
}

export async function fetchAllTaskListsWithTasks(
  accessToken: string
): Promise<GoogleTaskListWithTasks[]> {
  const lists = await fetchTaskLists(accessToken);
  const results: GoogleTaskListWithTasks[] = new Array(lists.length);
  let firstError: unknown = null;

  // Throttle list fetches (max 3 concurrent) to avoid hitting Google Tasks per-user QPS limits
  const concurrency = 3;
  let nextIndex = 0;

  async function worker() {
    while (nextIndex < lists.length) {
      const idx = nextIndex;
      nextIndex += 1;
      const list = lists[idx];
      try {
        const tasks = await fetchTasks(accessToken, list.id);
        results[idx] = { ...list, tasks };
      } catch (err) {
        if (err instanceof GoogleTasksApiError && (err.status === 401 || err.status === 403)) {
          throw err;
        }
        if (!firstError) firstError = err;
        results[idx] = { ...list, tasks: [] };
      }
    }
  }

  const workerCount = Math.min(concurrency, lists.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (results.length === 0 && firstError) {
    throw firstError;
  }

  return results;
}

export async function createTask(
  accessToken: string,
  taskListId: string,
  payload: {
    title: string;
    notes?: string;
    dueDate?: string;
    parent?: string;
    previous?: string;
  }
): Promise<GoogleTask> {
  const body: Record<string, string> = {
    title: payload.title.trim(),
  };
  if (payload.notes?.trim()) {
    body.notes = payload.notes.trim();
  }
  if (payload.dueDate) {
    body.due = `${payload.dueDate}T00:00:00.000Z`;
  }

  const query = new URLSearchParams();
  if (payload.parent) query.set('parent', payload.parent);
  if (payload.previous) query.set('previous', payload.previous);
  const qs = query.toString() ? `?${query.toString()}` : '';

  const created = await tasksFetch<RawGoogleTaskItem>(
    `/lists/${encodeURIComponent(taskListId)}/tasks${qs}`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify(body),
    }
  );

  return normalizeTask(created, payload.title.trim());
}

export async function updateTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  patch: {
    title?: string;
    notes?: string;
    dueDate?: string | null;
    status?: 'needsAction' | 'completed';
  }
): Promise<GoogleTask> {
  const body: Record<string, string | null> = {};
  if (patch.title !== undefined) body.title = patch.title.trim();
  if (patch.notes !== undefined) body.notes = patch.notes.trim();
  if (patch.status !== undefined) {
    body.status = patch.status;
    if (patch.status === 'needsAction') {
      body.completed = null;
    }
  }
  if (patch.dueDate !== undefined) {
    body.due = patch.dueDate ? `${patch.dueDate}T00:00:00.000Z` : null;
  }

  const updated = await tasksFetch<RawGoogleTaskItem>(
    `/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      body: JSON.stringify(body),
    }
  );

  return normalizeTask(updated);
}

export async function moveTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  options?: { parent?: string | null; previous?: string | null }
): Promise<GoogleTask> {
  const query = new URLSearchParams();
  if (options?.parent) query.set('parent', options.parent);
  if (options?.previous) query.set('previous', options.previous);
  const qs = query.toString() ? `?${query.toString()}` : '';

  const moved = await tasksFetch<RawGoogleTaskItem>(
    `/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}/move${qs}`,
    accessToken,
    {
      method: 'POST',
      body: '',
    }
  );

  return normalizeTask(moved);
}

export async function clearCompletedTasks(
  accessToken: string,
  taskListId: string
): Promise<void> {
  await tasksFetch<void>(
    `/lists/${encodeURIComponent(taskListId)}/clear`,
    accessToken,
    {
      method: 'POST',
      body: '',
    }
  );
}

export async function deleteTask(
  accessToken: string,
  taskListId: string,
  taskId: string
): Promise<void> {
  await tasksFetch<void>(
    `/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    { method: 'DELETE' }
  );
}
