import { BookOpen, CalendarDays, CalendarPlus, Clock, Sparkles } from 'lucide-react';
import {
  CALENDAR_AI_SHORTCUTS,
  CALENDAR_FACT_SHORTCUTS,
  PLANNING_SHORTCUTS,
} from '../../../shared/config/assistant-shortcuts.js';
import { COZY_GENERAL_ROOT_QUESTIONS } from '../api/productKnowledgeApi';

interface MinaShortcutsCardProps {
  disabled: boolean;
  compact?: boolean;
  canUseAiShortcuts: boolean;
  onCreateActivity?: () => void;
  onDailySummary?: () => void;
  onSelectActivityShortcut: (text: string) => void;
  onSelectQuestion: (question: string) => void;
}

export function MinaShortcutsCard({
  disabled,
  compact = false,
  canUseAiShortcuts,
  onCreateActivity,
  onDailySummary,
  onSelectActivityShortcut,
  onSelectQuestion,
}: MinaShortcutsCardProps) {
  const pad = compact ? 'px-3 py-2' : 'p-3';
  const btnBase =
    'cursor-pointer rounded-lg border bg-white px-2.5 py-1.5 text-left text-xs font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      {onCreateActivity && (
        <section
          aria-label="คำสั่งสร้างกิจกรรม"
          className={`rounded-xl border border-[#E5C9A8] bg-[#FDF6EE] ${pad}`}
        >
          <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7A4315]">
            <CalendarPlus className="h-3.5 w-3.5 shrink-0 text-[#C96B28]" />
            <span>สร้างกิจกรรม</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <button
              type="button"
              disabled={disabled}
              onClick={onCreateActivity}
              className={`${btnBase} border-[#DFB88C] text-[#6B3910] hover:border-[#C96B28] hover:bg-[#FCECD9]`}
            >
              สร้างกิจกรรม
            </button>
          </div>
        </section>
      )}

      <section
        aria-label="คำสั่งวางแผน"
        className={`rounded-xl border border-[#E7C7D6] bg-[#FDF4F8] ${pad}`}
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#7E2D55]">
          <Clock className="h-3.5 w-3.5 shrink-0 text-[#BE4B81]" />
          <span>วางแผนกิจกรรม</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {PLANNING_SHORTCUTS.map((command) => (
            <button
              key={command.label}
              type="button"
              disabled={disabled}
              onClick={() => onSelectActivityShortcut(command.text)}
              className={`${btnBase} border-[#E2B5CA] text-[#6B2347] hover:border-[#BE4B81] hover:bg-[#FBE6F0]`}
            >
              {command.label}
            </button>
          ))}
        </div>
      </section>

      <section
        aria-label="คำสั่งดูตาราง"
        className={`rounded-xl border border-[#C6D8EC] bg-[#F3F7FC] ${pad}`}
      >
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[#234A78]">
          <CalendarDays className="h-3.5 w-3.5 shrink-0 text-[#3B71B8]" />
          <span>ดูตาราง</span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {onDailySummary && (
            <button
              type="button"
              disabled={disabled}
              onClick={onDailySummary}
              className={`${btnBase} border-[#B4CDE8] text-[#1D3F68] hover:border-[#3B71B8] hover:bg-[#E4EFFB]`}
            >
              สรุปวันนี้
            </button>
          )}
          {CALENDAR_FACT_SHORTCUTS.map((command) => (
            <button
              key={command.label}
              type="button"
              disabled={disabled}
              onClick={() => onSelectActivityShortcut(command.text)}
              className={`${btnBase} border-[#B4CDE8] text-[#1D3F68] hover:border-[#3B71B8] hover:bg-[#E4EFFB]`}
            >
              {command.label}
            </button>
          ))}
        </div>
      </section>

      <section
        aria-label="คำสั่ง AI"
        className={`rounded-xl border border-[#D4C7EC] bg-[#F6F2FC] ${pad}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#50348C]">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#7C56C9]" />
            <span>ทดลอง AI สำหรับนักพัฒนา</span>
          </div>
          <span className="text-[11px] font-medium text-[#6B50A3]">
            {canUseAiShortcuts ? 'ใช้ AI quota 1 ครั้ง' : 'ต้องมีสิทธิ์ AI'}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {CALENDAR_AI_SHORTCUTS.map((command) => (
            <button
              key={command.label}
              type="button"
              disabled={disabled || !canUseAiShortcuts}
              onClick={() => onSelectActivityShortcut(command.text)}
              className={`${btnBase} border-[#C7B4E8] text-[#452B7A] hover:border-[#7C56C9] hover:bg-[#EBE2FA]`}
            >
              {command.label}
            </button>
          ))}
        </div>
      </section>

      <section
        aria-label="คำถามทั่วไป"
        className={`rounded-xl border border-[#C9DDD4] bg-[#F1F7F4] ${pad}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#23473C]">
            <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#3B7A67]" />
            <span>คำถามทั่วไป</span>
          </div>
          <span className="text-[11px] font-medium text-[#3C6457]">
            ไม่ใช้ข้อมูลส่วนตัว · ไม่ใช้ AI quota
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {COZY_GENERAL_ROOT_QUESTIONS.map((question) => (
            <button
              key={question}
              type="button"
              disabled={disabled}
              onClick={() => onSelectQuestion(question)}
              className={`${btnBase} border-[#BBD4C9] text-[#1F3F37] hover:border-[#3B7A67] hover:bg-[#E7F3EE]`}
            >
              {question}
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
