import { useState } from 'react';
import {
  BookOpen,
  CalendarClock,
  Compass,
  Home,
  Link2,
  Sparkles,
} from 'lucide-react';
import { COZY_GENERAL_QUESTION_GROUPS } from '../../../domains/ai/productKnowledgeApi';

interface MinaShortcutsCardProps {
  disabled: boolean;
  compact?: boolean;
  onSelectQuestion: (question: string) => void;
}

const GROUP_ICONS: Record<string, typeof BookOpen> = {
  overview: Compass,
  planning: CalendarClock,
  'cozy-desk': Home,
  assistant: Sparkles,
  integrations: Link2,
};

export function MinaShortcutsCard({
  disabled,
  compact = false,
  onSelectQuestion,
}: MinaShortcutsCardProps) {
  const [activeGroupId, setActiveGroupId] = useState<string>('all');

  const visibleGroups =
    activeGroupId === 'all'
      ? COZY_GENERAL_QUESTION_GROUPS
      : COZY_GENERAL_QUESTION_GROUPS.filter((group) => group.id === activeGroupId);

  return (
    <div className={compact ? 'space-y-2' : 'space-y-2.5'}>
      <section
        aria-label="คำถามทั่วไป"
        className={`cozy-kb-card${compact ? ' cozy-kb-card--compact' : ''}`}
      >
        <div className="cozy-kb-head">
          <div className="cozy-kb-title">
            <BookOpen className="h-3.5 w-3.5 shrink-0" />
            <span>คำถามทั่วไป</span>
          </div>
          <span className="cozy-kb-meta">
            ไม่ใช้ข้อมูลส่วนตัว · ไม่ใช้ AI quota
          </span>
        </div>

        {/* Category filter bar for fast browsing across the 5 knowledge groups */}
        <div
          role="tablist"
          aria-label="เลือกหมวดคำถามทั่วไป"
          className="cozy-kb-tabs"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeGroupId === 'all'}
            onClick={() => setActiveGroupId('all')}
            className={`cozy-kb-tab${activeGroupId === 'all' ? ' cozy-kb-tab--active' : ''}`}
          >
            <span>ทั้งหมด</span>
          </button>
          {COZY_GENERAL_QUESTION_GROUPS.map((group) => {
            const active = activeGroupId === group.id;
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveGroupId(group.id)}
                className={`cozy-kb-tab${active ? ' cozy-kb-tab--active' : ''}`}
              >
                <span>{group.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Grouped root question sections */}
        <div className="cozy-kb-groups">
          {visibleGroups.map((group) => {
            const Icon = GROUP_ICONS[group.id] || BookOpen;
            return (
              <div key={group.id} className="cozy-kb-group">
                <div className="cozy-kb-group-head">
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{group.label}</span>
                  <span aria-hidden="true" className="cozy-kb-group-count">
                    · {group.questions.length}
                  </span>
                </div>
                <div className="cozy-kb-qlist">
                  {group.questions.map((question) => (
                    <button
                      key={question}
                      type="button"
                      disabled={disabled}
                      onClick={() => onSelectQuestion(question)}
                      className="cozy-kb-qbtn"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
