import { useMemo, useState } from 'react';
import {
  BookLock,
  Check,
  Eye,
  EyeOff,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { soundEngine } from '../../../shared/lib/cozy-sound';
import { normalizeAssistantPrivateNote } from '../../../domains/ai/assistantPrivateNotesApi';
import type {
  AssistantPrivateNote,
  AssistantPrivateNoteCategory,
} from '../../../domains/ai/types';

interface AssistantPrivateNotesModalProps {
  notes: AssistantPrivateNote[];
  onSaveNote: (note: AssistantPrivateNote) => Promise<unknown>;
  onDeleteNote: (id: string) => Promise<unknown>;
  onClose: () => void;
}

const CATEGORY_OPTIONS: Array<{
  id: AssistantPrivateNoteCategory;
  label: string;
  accentColor: string;
}> = [
  { id: 'profile', label: 'เรื่องส่วนตัว', accentColor: '#E6B17E' },
  { id: 'preference', label: 'เป้าหมาย & กฎของฉัน', accentColor: '#8CB8A5' },
  { id: 'work', label: 'งาน & ไอเดีย', accentColor: '#93C5FD' },
  { id: 'general', label: 'บันทึกทั่วไป', accentColor: '#C4B5FD' },
];

const CATEGORY_MAP = Object.fromEntries(
  CATEGORY_OPTIONS.map((item) => [item.id, item])
) as Record<AssistantPrivateNoteCategory, (typeof CATEGORY_OPTIONS)[number]>;

const QUICK_TEMPLATES: Array<{
  title: string;
  category: AssistantPrivateNoteCategory;
  content: string;
}> = [
  {
    title: 'บันทึกประจำวัน / โฟกัสวันนี้',
    category: 'profile',
    content: 'สิ่งที่อยากทำให้สำเร็จวันนี้:\n- \n- \nบันทึกเพิ่มเติม:',
  },
  {
    title: 'เป้าหมายและหลักการทำงานของฉัน',
    category: 'preference',
    content: 'เป้าหมายหลักช่วงนี้คือ ... / กฎที่อยากยึดไว้คือ ...',
  },
  {
    title: 'ไอเดียและงานที่กำลังทำ',
    category: 'work',
    content: 'โปรเจกต์ที่กำลังโฟกัส: ... \nไอเดียที่ผุดขึ้นมาและอยากกลับมาต่อยอด:',
  },
];

function formatUpdatedLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function AssistantPrivateNotesModal({
  notes,
  onSaveNote,
  onDeleteNote,
  onClose,
}: AssistantPrivateNotesModalProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | AssistantPrivateNoteCategory>('all');
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [draftContent, setDraftContent] = useState('');
  const [draftCategory, setDraftCategory] = useState<AssistantPrivateNoteCategory>('general');
  const [draftPinned, setDraftPinned] = useState(false);
  const [draftIncludeInAi, setDraftIncludeInAi] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const activeAiCount = useMemo(
    () => notes.filter((n) => n.includeInAiContext).length,
    [notes]
  );

  const filteredNotes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return notes.filter((note) => {
      if (categoryFilter !== 'all' && note.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        note.title.toLowerCase().includes(q) ||
        note.content.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, notes, searchTerm]);

  const openNewEditor = (preset?: {
    title: string;
    category: AssistantPrivateNoteCategory;
    content: string;
  }) => {
    soundEngine.playInteract();
    setEditingId(null);
    setDraftTitle(preset?.title ?? '');
    setDraftContent(preset?.content ?? '');
    setDraftCategory(preset?.category ?? (categoryFilter === 'all' ? 'general' : categoryFilter));
    setDraftPinned(false);
    setDraftIncludeInAi(false);
    setFormError(null);
    setConfirmDeleteId(null);
    setIsEditorOpen(true);
  };

  const openEditEditor = (note: AssistantPrivateNote) => {
    soundEngine.playInteract();
    setEditingId(note.id);
    setDraftTitle(note.title);
    setDraftContent(note.content);
    setDraftCategory(note.category);
    setDraftPinned(note.pinned);
    setDraftIncludeInAi(note.includeInAiContext);
    setFormError(null);
    setConfirmDeleteId(null);
    setIsEditorOpen(true);
  };

  const closeEditor = () => {
    setIsEditorOpen(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedTitle = draftTitle.trim();
    const trimmedContent = draftContent.trim();
    if (!trimmedTitle && !trimmedContent) {
      setFormError('กรุณากรอกหัวข้อหรือเนื้อหาบันทึกก่อนบันทึกครับ');
      return;
    }

    setIsSaving(true);
    setFormError(null);
    try {
      const existing = editingId ? notes.find((n) => n.id === editingId) : undefined;
      const nowIso = new Date().toISOString();
      const note = normalizeAssistantPrivateNote({
        id: existing?.id,
        title: trimmedTitle || trimmedContent.slice(0, 48),
        content: trimmedContent,
        category: draftCategory,
        pinned: draftPinned,
        includeInAiContext: draftIncludeInAi,
        createdAt: existing?.createdAt ?? nowIso,
        updatedAt: nowIso,
      });
      await onSaveNote(note);
      soundEngine.playMessageReceived();
      closeEditor();
    } finally {
      setIsSaving(false);
    }
  };

  const handleTogglePin = async (note: AssistantPrivateNote) => {
    soundEngine.playInteract();
    await onSaveNote({
      ...note,
      pinned: !note.pinned,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleToggleAiContext = async (note: AssistantPrivateNote) => {
    soundEngine.playInteract();
    await onSaveNote({
      ...note,
      includeInAiContext: !note.includeInAiContext,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleConfirmDelete = async (id: string) => {
    soundEngine.playInteract();
    setConfirmDeleteId(null);
    if (editingId === id) {
      closeEditor();
    }
    await onDeleteNote(id);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 backdrop-blur-xs sm:p-5"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          soundEngine.playInteract();
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="สมุดบันทึกส่วนตัว"
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#463932] bg-[#1E1916] text-[#F5EFE6] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#342B26] bg-[#251F1B] px-5 py-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#524338] bg-[#2E251F] text-[#E6B17E]">
              <BookLock className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-semibold tracking-tight text-[#FAF6F0]">
                  สมุดบันทึกส่วนตัว
                </h2>
                <span className="inline-flex items-center rounded-md border border-[#524338] bg-[#2C231D] px-2 py-0.5 text-[11px] font-medium text-[#E6D5C3]">
                  ทั้งหมด {notes.length} บันทึก
                </span>
                {activeAiCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[#3E564B] bg-[#1F2D27] px-2 py-0.5 text-[11px] font-medium text-[#A7D3BE]">
                    <Sparkles className="h-3 w-3 text-[#8CB8A5]" />
                    แชร์ให้ AI อ้างอิง {activeAiCount}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-[#A89C90]">
                สมุดจดบันทึกส่วนตัวบนโต๊ะทำงานของคุณ เก็บไอเดีย บันทึกประจำวัน หรือเรื่องสำคัญไว้ดูคนเดียว (เลือกอนุญาตให้ผู้ช่วย AI อ้างอิงทีละบันทึกได้)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.playInteract();
              onClose();
            }}
            aria-label="ปิดสมุดบันทึกส่วนตัว"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#3E332C] bg-[#2B2420] text-[#B8ABA0] transition-colors hover:border-[#5D4C42] hover:text-[#FAF6F0]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category filter bar + Add button */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#342B26] bg-[#191512] px-4 py-2.5">
          <div className="cozy-sleep-scroll flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                soundEngine.playInteract();
                setCategoryFilter('all');
              }}
              className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                categoryFilter === 'all'
                  ? 'border-[#6A5546] bg-[#332922] text-[#FAF6F0]'
                  : 'border-transparent text-[#B5A89C] hover:bg-[#251F1B] hover:text-[#FAF6F0]'
              }`}
            >
              <span>ทั้งหมด</span>
              <span className="rounded bg-[#2C2420] px-1.5 py-0.2 text-[10px] text-[#C6B9AC]">
                {notes.length}
              </span>
            </button>
            {CATEGORY_OPTIONS.map((cat) => {
              const count = notes.filter((n) => n.category === cat.id).length;
              const isCurrent = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    soundEngine.playInteract();
                    setCategoryFilter(cat.id);
                  }}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    isCurrent
                      ? 'border-[#6A5546] bg-[#332922] text-[#FAF6F0]'
                      : 'border-transparent text-[#B5A89C] hover:bg-[#251F1B] hover:text-[#FAF6F0]'
                  }`}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/25"
                    style={{ backgroundColor: cat.accentColor }}
                  />
                  <span>{cat.label}</span>
                  {count > 0 && (
                    <span className="rounded bg-[#2C2420] px-1.5 py-0.2 text-[10px] text-[#C6B9AC]">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => openNewEditor()}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-[#5B7D6E] bg-[#293A33] px-3 py-1.5 text-xs font-semibold text-[#EAF6F0] transition-colors hover:border-[#78A390] hover:bg-[#31473E]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>เพิ่มบันทึกใหม่</span>
          </button>
        </div>

        {/* Body */}
        <div className="cozy-sleep-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Create / Edit form */}
          {isEditorOpen && (
            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="space-y-3 rounded-xl border border-[#5A493D] bg-[#26201C] p-4 shadow-lg"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#FAF6F0]">
                  {editingId ? 'แก้ไขบันทึกส่วนตัว' : 'สร้างบันทึกส่วนตัวใหม่'}
                </h3>
                <button
                  type="button"
                  onClick={closeEditor}
                  className="cursor-pointer rounded-md px-2 py-1 text-xs text-[#B8ABA0] hover:bg-[#342B26] hover:text-[#FAF6F0]"
                >
                  ยกเลิก
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                <input
                  type="text"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  maxLength={120}
                  placeholder="หัวข้อบันทึก เช่น แผนวันนี้ ไอเดียใหม่ หรือเรื่องสำคัญ..."
                  className="w-full rounded-lg border border-[#463932] bg-[#1A1512] px-3 py-2 text-sm text-[#FAF6F0] placeholder-[#827569] outline-none focus:border-[#8CB8A5]"
                />
                <select
                  value={draftCategory}
                  onChange={(e) =>
                    setDraftCategory(e.target.value as AssistantPrivateNoteCategory)
                  }
                  aria-label="หมวดหมู่บันทึก"
                  className="rounded-lg border border-[#463932] bg-[#1A1512] px-3 py-2 text-xs font-medium text-[#FAF6F0] outline-none focus:border-[#8CB8A5]"
                >
                  {CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              <textarea
                rows={4}
                value={draftContent}
                onChange={(e) => setDraftContent(e.target.value)}
                maxLength={4000}
                placeholder="เขียนบันทึกส่วนตัวของคุณที่นี่ (เก็บไว้ดูคนเดียวโดยค่าเริ่มต้น)..."
                className="w-full resize-y rounded-lg border border-[#463932] bg-[#1A1512] px-3 py-2 text-sm leading-relaxed text-[#FAF6F0] placeholder-[#827569] outline-none focus:border-[#8CB8A5]"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#DFD5CA]">
                    <input
                      type="checkbox"
                      checked={draftIncludeInAi}
                      onChange={(e) => setDraftIncludeInAi(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#6B9080]"
                    />
                    <span>อนุญาตให้ผู้ช่วย AI อ่านบันทึกนี้ตอนสนทนา (ไม่บังคับ)</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#DFD5CA]">
                    <input
                      type="checkbox"
                      checked={draftPinned}
                      onChange={(e) => setDraftPinned(e.target.checked)}
                      className="h-3.5 w-3.5 rounded accent-[#E6B17E]"
                    />
                    <span>ปักหมุดไว้ด้านบน</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isSaving}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#D97736] px-4 py-1.5 text-xs font-semibold text-[#FAF6F0] transition-colors hover:bg-[#C26528] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>{isSaving ? 'กำลังบันทึก...' : 'บันทึก'}</span>
                </button>
              </div>

              {formError && (
                <p className="rounded-lg border border-[#7F3636] bg-[#331B1B] px-3 py-2 text-xs text-[#FCA5A5]">
                  {formError}
                </p>
              )}
            </form>
          )}

          {/* Search bar when notes exist */}
          {notes.length > 0 && (
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8D7F73]" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="ค้นหาในบันทึกส่วนตัว..."
                className="w-full rounded-lg border border-[#3B302A] bg-[#181411] py-2 pr-3 pl-9 text-xs text-[#FAF6F0] placeholder-[#7C6F64] outline-none focus:border-[#6A5546]"
              />
            </div>
          )}

          {/* Notes list or empty state */}
          {filteredNotes.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#463932] bg-[#191512] p-6 text-center">
              <p className="text-sm font-medium text-[#EAE0D5]">
                {notes.length === 0
                  ? 'สมุดบันทึกส่วนตัวบนโต๊ะทำงานยังว่างอยู่'
                  : 'ไม่พบบันทึกที่ตรงกับคำค้นหาหรือหมวดหมู่นี้'}
              </p>
              <p className="mt-1 text-xs text-[#9C8F82]">
                {notes.length === 0
                  ? 'จดบันทึกความคิด ไอเดีย แผนงาน หรือเรื่องส่วนตัวของคุณเก็บไว้ที่นี่ และเลือกเปิดให้ผู้ช่วย AI ใช้อ้างอิงเฉพาะบันทึกที่ต้องการได้'
                  : 'ลองเปลี่ยนคำค้นหาหรือเลือกดูหมวดหมู่ "ทั้งหมด"'}
              </p>

              {notes.length === 0 && !isEditorOpen && (
                <div className="mt-4 grid grid-cols-1 gap-2 text-left sm:grid-cols-3">
                  {QUICK_TEMPLATES.map((tpl) => {
                    const cat = CATEGORY_MAP[tpl.category];
                    return (
                      <button
                        key={tpl.title}
                        type="button"
                        onClick={() => openNewEditor(tpl)}
                        className="group flex cursor-pointer flex-col gap-1 rounded-lg border border-[#3B302A] bg-[#241E1A] p-3 text-left transition-colors hover:border-[#6A5546] hover:bg-[#2B241F]"
                      >
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#C8BAB0]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: cat.accentColor }}
                          />
                          {cat.label}
                        </span>
                        <span className="text-xs font-semibold text-[#FAF6F0] group-hover:text-[#F6D5B0]">
                          + {tpl.title}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredNotes.map((note) => {
                const cat = CATEGORY_MAP[note.category] ?? CATEGORY_MAP.general;
                const isConfirmingDelete = confirmDeleteId === note.id;
                return (
                  <article
                    key={note.id}
                    className={`rounded-xl border p-3.5 transition-colors ${
                      note.pinned
                        ? 'border-[#6E563F] bg-[#28211B]'
                        : 'border-[#382E28] bg-[#231D19]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {note.pinned && (
                            <span className="inline-flex items-center gap-1 rounded bg-[#3B2E20] px-1.5 py-0.5 text-[10px] font-semibold text-[#F6C88A]">
                              <Pin className="h-2.5 w-2.5" />
                              ปักหมุด
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 rounded border border-[#3E332C] bg-[#1B1613] px-1.5 py-0.5 text-[10px] font-medium text-[#D3C7BB]">
                            <span
                              className="h-1.5 w-1.5 rounded-full"
                              style={{ backgroundColor: cat.accentColor }}
                            />
                            {cat.label}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              note.includeInAiContext
                                ? 'bg-[#1F2F28] text-[#9ED1B9]'
                                : 'bg-[#2C2521] text-[#9D9084]'
                            }`}
                          >
                            {note.includeInAiContext ? (
                              <>
                                <Eye className="h-2.5 w-2.5" />
                                AI อ้างอิงอยู่
                              </>
                            ) : (
                              <>
                                <EyeOff className="h-2.5 w-2.5" />
                                เก็บส่วนตัวเท่านั้น
                              </>
                            )}
                          </span>
                        </div>

                        <h3 className="mt-1.5 text-sm font-semibold text-[#FAF6F0]">
                          {note.title}
                        </h3>
                        {note.content && (
                          <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[#CFC3B7]">
                            {note.content}
                          </p>
                        )}
                        <p className="mt-2 text-[10px] text-[#8A7D71]">
                          อัปเดตล่าสุด {formatUpdatedLabel(note.updatedAt)}
                        </p>
                      </div>

                      {/* Actions */}
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleToggleAiContext(note)}
                          title={
                            note.includeInAiContext
                              ? 'ซ่อนจากการอ้างอิงของ AI (เก็บไว้ส่วนตัวเท่านั้น)'
                              : 'เปิดให้ AI ใช้อ้างอิงตอนสนทนา'
                          }
                          aria-label="สลับการให้ AI ใช้อ้างอิง"
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#3E332C] bg-[#1C1714] text-[#B8ABA0] transition-colors hover:border-[#6B9080] hover:text-[#A7D3BE]"
                        >
                          {note.includeInAiContext ? (
                            <Eye className="h-3.5 w-3.5 text-[#8CB8A5]" />
                          ) : (
                            <EyeOff className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleTogglePin(note)}
                          title={note.pinned ? 'ยกเลิกปักหมุด' : 'ปักหมุดไว้ด้านบน'}
                          aria-label={note.pinned ? 'ยกเลิกปักหมุด' : 'ปักหมุด'}
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#3E332C] bg-[#1C1714] text-[#B8ABA0] transition-colors hover:border-[#8F6D48] hover:text-[#F6C88A]"
                        >
                          {note.pinned ? (
                            <PinOff className="h-3.5 w-3.5 text-[#E6B17E]" />
                          ) : (
                            <Pin className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditEditor(note)}
                          title="แก้ไขบันทึก"
                          aria-label="แก้ไขบันทึก"
                          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#3E332C] bg-[#1C1714] text-[#B8ABA0] transition-colors hover:border-[#6A5546] hover:text-[#FAF6F0]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        {isConfirmingDelete ? (
                          <button
                            type="button"
                            onClick={() => void handleConfirmDelete(note.id)}
                            className="cursor-pointer rounded-md border border-[#9B3B3B] bg-[#522020] px-2 py-1 text-[11px] font-semibold text-[#FECACA] hover:bg-[#6B2727]"
                          >
                            ยืนยันลบ
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              soundEngine.playInteract();
                              setConfirmDeleteId(note.id);
                            }}
                            title="ลบบันทึก"
                            aria-label="ลบบันทึก"
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[#3E332C] bg-[#1C1714] text-[#B8ABA0] transition-colors hover:border-[#8C3B3B] hover:text-[#FCA5A5]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
