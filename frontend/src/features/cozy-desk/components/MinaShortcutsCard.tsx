import { BookOpen } from 'lucide-react';
import { COZY_GENERAL_ROOT_QUESTIONS } from '../api/productKnowledgeApi';

interface MinaShortcutsCardProps {
  disabled: boolean;
  compact?: boolean;
  onSelectQuestion: (question: string) => void;
}

export function MinaShortcutsCard({
  disabled,
  compact = false,
  onSelectQuestion,
}: MinaShortcutsCardProps) {
  const pad = compact ? 'px-3 py-2' : 'p-3';
  const btnBase =
    'cursor-pointer rounded-lg border bg-white px-2.5 py-1.5 text-left text-xs font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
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
