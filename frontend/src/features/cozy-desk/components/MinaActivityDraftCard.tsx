import { useState } from 'react';
import { CalendarPlus, Check, Clock, Loader2 } from 'lucide-react';
import type { CozyActivityDraft, CozyActivityScheduleOption } from '../types/game';

interface MinaActivityDraftCardProps {
  draft?: CozyActivityDraft;
  scheduleOptions?: CozyActivityScheduleOption[];
  planDrafts?: CozyActivityDraft[];
  onOpenActivityDraftForm?: (draft: CozyActivityDraft) => void;
  onConfirmActivityPlan?: (drafts: CozyActivityDraft[]) => Promise<unknown>;
}

function formatLocalRange(startLocal: string, endLocal: string): string {
  const start = new Date(startLocal);
  const end = new Date(endLocal);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
    return `${startLocal} – ${endLocal}`;
  }
  const dateStr = start.toLocaleDateString('th-TH', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  const startTime = start.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  const endTime = end.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' });
  return `${dateStr} · ${startTime}–${endTime}`;
}

export function MinaActivityDraftCard({
  draft,
  scheduleOptions = [],
  planDrafts = [],
  onOpenActivityDraftForm,
  onConfirmActivityPlan,
}: MinaActivityDraftCardProps) {
  const [savingPlan, setSavingPlan] = useState(false);
  const [planSaved, setPlanSaved] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  if (!draft && scheduleOptions.length === 0 && planDrafts.length === 0) {
    return null;
  }

  const handleSavePlan = async () => {
    if (!onConfirmActivityPlan || planDrafts.length === 0 || savingPlan || planSaved) return;
    setSavingPlan(true);
    setPlanError(null);
    try {
      await onConfirmActivityPlan(planDrafts);
      setPlanSaved(true);
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'บันทึกแผนกิจกรรมไม่สำเร็จ');
    } finally {
      setSavingPlan(false);
    }
  };

  return (
    <div className="mt-2 w-full max-w-[92%] space-y-2">
      {draft && (
        <div className="rounded-xl border border-[#C6D9F1] bg-[#F4F8FE] p-3 text-xs text-[#1E3A5F]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold text-[#1E3A5F]">{draft.title}</p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-[#46638A]">
                <Clock className="h-3 w-3 shrink-0" />
                <span>{formatLocalRange(draft.startLocal, draft.endLocal)}</span>
              </p>
            </div>
            {onOpenActivityDraftForm && (
              <button
                type="button"
                onClick={() => onOpenActivityDraftForm(draft)}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>เปิดฟอร์มบันทึก</span>
              </button>
            )}
          </div>
        </div>
      )}

      {scheduleOptions.length > 0 && onOpenActivityDraftForm && (
        <div className="flex flex-wrap gap-1.5">
          {scheduleOptions.map((option) => (
            <button
              key={`${option.startLocal}-${option.endLocal}`}
              type="button"
              disabled={!option.draft}
              onClick={() => option.draft && onOpenActivityDraftForm(option.draft)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[#C6D9F1] bg-white px-2.5 py-1.5 text-xs font-medium text-[#1E3A5F] transition-colors hover:border-[#2563EB] hover:bg-[#EFF6FF] disabled:opacity-50"
            >
              <Clock className="h-3 w-3 text-[#2563EB]" />
              <span>เลือก {formatLocalRange(option.startLocal, option.endLocal)}</span>
            </button>
          ))}
        </div>
      )}

      {planDrafts.length > 0 && (
        <div className="rounded-xl border border-[#E6C5D8] bg-[#FFF6FA] p-3 text-xs text-[#4A2037]">
          <p className="font-semibold">แผนกิจกรรมที่จัดให้ ({planDrafts.length} รายการ)</p>
          <ul className="mt-2 space-y-1.5">
            {planDrafts.map((item, idx) => (
              <li
                key={`${item.title}-${item.startLocal}-${idx}`}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#F0D9E6] bg-white px-2.5 py-1.5"
              >
                <span className="font-medium text-[#29221D]">{item.title}</span>
                <span className="text-[11px] text-[#6E5664]">
                  {formatLocalRange(item.startLocal, item.endLocal)}
                </span>
              </li>
            ))}
          </ul>
          {planError && <p className="mt-2 text-[11px] text-[#B5472A]">{planError}</p>}
          {onConfirmActivityPlan && (
            <div className="mt-2.5 flex justify-end">
              <button
                type="button"
                disabled={savingPlan || planSaved}
                onClick={() => void handleSavePlan()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#BF4D83] px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#A33D6E] disabled:opacity-60"
              >
                {savingPlan ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>กำลังบันทึก...</span>
                  </>
                ) : planSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    <span>บันทึกลงปฏิทินแล้ว</span>
                  </>
                ) : (
                  <>
                    <CalendarPlus className="h-3.5 w-3.5" />
                    <span>บันทึกแผนทั้งหมดลงปฏิทิน</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
