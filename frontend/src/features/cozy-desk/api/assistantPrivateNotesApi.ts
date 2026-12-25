import type {
  AssistantPrivateNote,
  AssistantPrivateNoteCategory,
} from '../types/game';
import { cozyApiFetch, cozyStorageKey } from './cozyApi';

const STORAGE_KEY = 'cozy_desk_assistant_private_notes_v1';
const PENDING_DELETES_KEY = 'cozy_desk_assistant_private_notes_pending_deletes_v1';
const VALID_CATEGORIES = new Set<AssistantPrivateNoteCategory>([
  'profile',
  'preference',
  'work',
  'general',
]);

export interface AssistantPrivateNotesSyncResult {
  notes: AssistantPrivateNote[];
  synced: boolean;
  syncError?: string;
}

export function isValidAssistantPrivateNote(value: unknown): value is AssistantPrivateNote {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Record<string, unknown>;
  return (
    typeof obj.id === 'string' &&
    obj.id.trim().length > 0 &&
    typeof obj.title === 'string' &&
    typeof obj.content === 'string' &&
    typeof obj.createdAt === 'string' &&
    typeof obj.updatedAt === 'string'
  );
}

export function normalizeAssistantPrivateNote(
  raw: Partial<AssistantPrivateNote> & { id?: string }
): AssistantPrivateNote {
  const nowIso = new Date().toISOString();
  const id =
    typeof raw.id === 'string' && raw.id.trim()
      ? raw.id.trim().slice(0, 100)
      : `pnote_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const category =
    typeof raw.category === 'string' &&
    VALID_CATEGORIES.has(raw.category as AssistantPrivateNoteCategory)
      ? (raw.category as AssistantPrivateNoteCategory)
      : 'general';
  return {
    id,
    title: String(raw.title ?? '').trim().slice(0, 120) || 'บันทึกไม่มีชื่อ',
    content: String(raw.content ?? '').trim().slice(0, 4000),
    category,
    pinned: Boolean(raw.pinned),
    includeInAiContext: Boolean(raw.includeInAiContext),
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt.trim() ? raw.createdAt : nowIso,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt.trim() ? raw.updatedAt : nowIso,
  };
}

export function sortAssistantPrivateNotes(notes: AssistantPrivateNote[]): AssistantPrivateNote[] {
  return [...notes].sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
  });
}

function mergePrivateNoteLists(
  serverNotes: AssistantPrivateNote[],
  localNotes: AssistantPrivateNote[],
  pendingDeletes: Set<string>
): AssistantPrivateNote[] {
  const map = new Map<string, AssistantPrivateNote>();
  for (const item of localNotes) {
    if (!pendingDeletes.has(item.id)) {
      map.set(item.id, normalizeAssistantPrivateNote(item));
    }
  }
  for (const item of serverNotes) {
    if (pendingDeletes.has(item.id)) continue;
    const normalized = normalizeAssistantPrivateNote(item);
    const existing = map.get(normalized.id);
    if (!existing || normalized.updatedAt >= existing.updatedAt) {
      map.set(normalized.id, normalized);
    }
  }
  return sortAssistantPrivateNotes(Array.from(map.values()));
}

export function loadLocalAssistantPrivateNotes(): AssistantPrivateNote[] {
  try {
    const raw = window.localStorage.getItem(cozyStorageKey(STORAGE_KEY));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortAssistantPrivateNotes(
      parsed.filter(isValidAssistantPrivateNote).map((n) => normalizeAssistantPrivateNote(n))
    );
  } catch {
    return [];
  }
}

export function saveLocalAssistantPrivateNotes(notes: AssistantPrivateNote[]): void {
  try {
    window.localStorage.setItem(
      cozyStorageKey(STORAGE_KEY),
      JSON.stringify(sortAssistantPrivateNotes(notes))
    );
  } catch {
    // Ignore storage quota issues
  }
}

function loadPendingDeleteIds(): Set<string> {
  try {
    const raw = window.localStorage.getItem(cozyStorageKey(PENDING_DELETES_KEY));
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    return new Set(parsed.filter((v): v is string => typeof v === 'string' && v.trim().length > 0));
  } catch {
    return new Set();
  }
}

function savePendingDeleteIds(ids: Set<string>): void {
  try {
    if (ids.size === 0) {
      window.localStorage.removeItem(cozyStorageKey(PENDING_DELETES_KEY));
    } else {
      window.localStorage.setItem(
        cozyStorageKey(PENDING_DELETES_KEY),
        JSON.stringify(Array.from(ids))
      );
    }
  } catch {
    // Ignore storage quota issues
  }
}

export async function fetchAssistantPrivateNotes(): Promise<AssistantPrivateNote[]> {
  const local = loadLocalAssistantPrivateNotes();
  const pendingDeletes = loadPendingDeleteIds();
  try {
    if (pendingDeletes.size > 0) {
      const remaining = new Set(pendingDeletes);
      for (const delId of pendingDeletes) {
        try {
          const delRes = await cozyApiFetch(
            `/api/assistant/private-notes/${encodeURIComponent(delId)}`,
            { method: 'DELETE' }
          );
          if (delRes.ok) {
            remaining.delete(delId);
          }
        } catch {
          // Keep pending delete for next retry
        }
      }
      savePendingDeleteIds(remaining);
    }

    const activePending = loadPendingDeleteIds();
    const res = await cozyApiFetch('/api/assistant/private-notes', {
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return local.filter((item) => !activePending.has(item.id));
    }
    const data = (await res.json()) as { notes?: AssistantPrivateNote[] };
    const serverNotes = Array.isArray(data.notes)
      ? data.notes.filter(isValidAssistantPrivateNote).map((n) => normalizeAssistantPrivateNote(n))
      : [];
    const merged = mergePrivateNoteLists(serverNotes, local, activePending);
    saveLocalAssistantPrivateNotes(merged);
    return merged;
  } catch {
    return local.filter((item) => !pendingDeletes.has(item.id));
  }
}

export async function persistAssistantPrivateNote(
  note: AssistantPrivateNote
): Promise<AssistantPrivateNotesSyncResult> {
  const normalized = normalizeAssistantPrivateNote({
    ...note,
    updatedAt: new Date().toISOString(),
  });
  const local = loadLocalAssistantPrivateNotes();
  const optimistic = sortAssistantPrivateNotes([
    normalized,
    ...local.filter((item) => item.id !== normalized.id),
  ]);
  saveLocalAssistantPrivateNotes(optimistic);

  const pendingDeletes = loadPendingDeleteIds();
  if (pendingDeletes.delete(normalized.id)) {
    savePendingDeleteIds(pendingDeletes);
  }

  try {
    const res = await cozyApiFetch('/api/assistant/private-notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ note: normalized }),
    });
    if (res.ok) {
      const data = (await res.json()) as { notes?: AssistantPrivateNote[] };
      if (Array.isArray(data.notes)) {
        const syncedNotes = sortAssistantPrivateNotes(
          data.notes.filter(isValidAssistantPrivateNote).map((n) => normalizeAssistantPrivateNote(n))
        );
        saveLocalAssistantPrivateNotes(syncedNotes);
        return { notes: syncedNotes, synced: true };
      }
      return { notes: optimistic, synced: true };
    }
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      notes: optimistic,
      synced: false,
      syncError: errData.error || `ซิงก์บันทึกส่วนตัวขึ้นคลาวด์ไม่สำเร็จ (HTTP ${res.status})`,
    };
  } catch (err) {
    return {
      notes: optimistic,
      synced: false,
      syncError:
        err instanceof Error ? err.message : 'ไม่สามารถเชื่อมต่อเซิร์ฟเวอร์เพื่อซิงก์บันทึกส่วนตัวได้',
    };
  }
}

export async function removeAssistantPrivateNote(
  id: string
): Promise<AssistantPrivateNotesSyncResult> {
  const local = loadLocalAssistantPrivateNotes().filter((item) => item.id !== id);
  saveLocalAssistantPrivateNotes(local);

  const pendingDeletes = loadPendingDeleteIds();
  pendingDeletes.add(id);
  savePendingDeleteIds(pendingDeletes);

  try {
    const res = await cozyApiFetch(`/api/assistant/private-notes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (res.ok) {
      pendingDeletes.delete(id);
      savePendingDeleteIds(pendingDeletes);
      const data = (await res.json()) as { notes?: AssistantPrivateNote[] };
      if (Array.isArray(data.notes)) {
        const syncedNotes = sortAssistantPrivateNotes(
          data.notes.filter(isValidAssistantPrivateNote).map((n) => normalizeAssistantPrivateNote(n))
        );
        saveLocalAssistantPrivateNotes(syncedNotes);
        return { notes: syncedNotes, synced: true };
      }
      return { notes: local, synced: true };
    }
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    return {
      notes: local,
      synced: false,
      syncError:
        errData.error || `ลบบนคลาวด์ไม่สำเร็จ (HTTP ${res.status}) ระบบจะลองลบซ้ำเมื่อเชื่อมต่อได้`,
    };
  } catch (err) {
    return {
      notes: local,
      synced: false,
      syncError:
        err instanceof Error
          ? `${err.message} (ลบในเครื่องแล้ว และจะซิงก์การลบบนคลาวด์อัตโนมัติเมื่อเชื่อมต่อได้)`
          : 'ลบบนคลาวด์ไม่สำเร็จ ระบบจะลองลบซ้ำเมื่อเชื่อมต่อได้',
    };
  }
}
