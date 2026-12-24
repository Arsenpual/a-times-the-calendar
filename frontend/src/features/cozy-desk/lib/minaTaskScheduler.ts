import type {
  AssistantTaskDelivery,
  GoogleTask,
  TaskAssistantId,
} from '../types/game';
import { getLocalIsoDate } from '../api/sleepLogsApi';

export type MinaTaskScheduleStatus =
  | 'pending'
  | 'in_progress'
  | 'ready_for_review'
  | 'failed';

export const ASSISTANT_DISPLAY_NAMES: Record<TaskAssistantId, string> = {
  mina: 'MR. Zettascale refacter',
};

export interface ParsedMinaTaskMeta {
  assignedToMina: boolean;
  assistantId: 'mina';
  assistantName: string;
  assignedViaTitle: boolean;
  matchedAlias: string | null;
  cleanTaskTitle: string;
  scheduledTime: string | null; // "HH:mm" in 24h local time
  status: MinaTaskScheduleStatus;
  errorMessage: string | null;
  completedAtLabel: string | null;
  userPromptNotes: string;
  minaSummary: string | null;
  minaSummaryHeader: string | null;
  scheduledDateIso: string | null; // "YYYY-MM-DD"
  scheduledAtMs: number | null;
  isImmediateRun: boolean;
  isDueNow: boolean;
}

const AI_HEADER_REGEX = /^\[AI:Mina(?:\s*\|\s*([^\]]+))?\]\s*/i;

const AI_SUMMARY_REGEX =
  /\n*--- สรุปผลงานจากMR. Zettascale refacter(?:\s*\(([^)]+)\))?\s*---\n([\s\S]*?)\n--- จบสรุปMR. Zettascale refacter ---\s*$/;

// Strict shortcut: ONLY "/mina" delegates a task to Mina; everything else is ordinary text.
const MINA_COMMAND_REGEX = /(?:^|\s)\/mina(?=$|\s|[:：\-–—])(?:\s*[:：\-–—]\s*)?/i;

// Optional inline time in title, e.g. "09:30", "14:00 น.", "09.30 น."
const INLINE_TIME_REGEX = /(?:เวลา\s*)?(\d{1,2})[:.](\d{2})(?:\s*น\.?)?(?=$|\s|[)\]}])/i;

export function ensureMinaCommandPrefix(title: string): string {
  const trimmed = title.trim();
  if (!trimmed) return '';
  if (MINA_COMMAND_REGEX.test(trimmed)) return trimmed;
  return `/mina ${trimmed}`;
}

export function stripMinaCommandPrefix(title: string): string {
  return title.replace(MINA_COMMAND_REGEX, ' ').replace(/\s+/g, ' ').trim();
}

export function detectMinaMentionInTitle(title: string): {
  matched: boolean;
  assistantId: 'mina';
  alias: string | null;
  cleanTitle: string;
  inlineTime: string | null;
} {
  const raw = title.trim();
  if (!raw || !MINA_COMMAND_REGEX.test(raw)) {
    return {
      matched: false,
      assistantId: 'mina',
      alias: null,
      cleanTitle: raw,
      inlineTime: null,
    };
  }

  let cleaned = raw.replace(MINA_COMMAND_REGEX, ' ').replace(/\s+/g, ' ').trim();
  let inlineTime: string | null = null;
  const timeMatch = cleaned.match(INLINE_TIME_REGEX);
  if (timeMatch) {
    const hh = Number(timeMatch[1]);
    const mm = Number(timeMatch[2]);
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      inlineTime = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      cleaned = cleaned.replace(INLINE_TIME_REGEX, ' ').replace(/\s+/g, ' ').trim();
    }
  }

  return {
    matched: true,
    assistantId: 'mina',
    alias: '/mina',
    cleanTitle: cleaned || raw,
    inlineTime,
  };
}

export function formatThaiShortDateTime(date = new Date()): string {
  const dateLabel = date.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
  });
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${dateLabel} ${hh}:${mm} น.`;
}

export function getDefaultScheduleTime(offsetMinutes = 5): string {
  const target = new Date(Date.now() + offsetMinutes * 60_000);
  const hh = String(target.getHours()).padStart(2, '0');
  const mm = String(target.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function parseLocalDateTimeMs(dateIso: string | null, timeHm: string | null): number | null {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
    return null;
  }
  const [yearStr, monthStr, dayStr] = dateIso.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  let hours = 0;
  let minutes = 0;
  if (timeHm && /^\d{2}:\d{2}$/.test(timeHm)) {
    const [hStr, mStr] = timeHm.split(':');
    hours = Math.min(23, Math.max(0, Number(hStr)));
    minutes = Math.min(59, Math.max(0, Number(mStr)));
  }

  const dt = new Date(year, month - 1, day, hours, minutes, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function parseMinaTaskMeta(task: GoogleTask, nowMs = Date.now()): ParsedMinaTaskMeta {
  const rawNotes = task.notes ?? '';
  const headerMatch = rawNotes.match(AI_HEADER_REGEX);
  const titleDetection = detectMinaMentionInTitle(task.title ?? '');

  // Strict rule: ONLY tasks containing "/mina" in the title are delegated to Mina.
  if (!titleDetection.matched) {
    return {
      assignedToMina: false,
      assistantId: 'mina',
      assistantName: ASSISTANT_DISPLAY_NAMES.mina,
      assignedViaTitle: false,
      matchedAlias: null,
      cleanTaskTitle: task.title,
      scheduledTime: null,
      status: 'pending',
      errorMessage: null,
      completedAtLabel: null,
      userPromptNotes: rawNotes.trim(),
      minaSummary: null,
      minaSummaryHeader: null,
      scheduledDateIso: task.due ? task.due.slice(0, 10) : null,
      scheduledAtMs: null,
      isImmediateRun: false,
      isDueNow: false,
    };
  }

  const segments = (headerMatch?.[1] ?? '')
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);

  let headerTime: string | null = null;
  let rawStatus = '';

  for (const seg of segments) {
    const timeM = seg.match(/^เวลา\s*(\d{2}:\d{2})$/i);
    if (timeM) {
      headerTime = timeM[1];
      continue;
    }
    const stM = seg.match(/^สถานะ:\s*(.+)$/i);
    if (stM) {
      rawStatus = stM[1].trim();
    }
  }

  const scheduledTime = headerTime || titleDetection.inlineTime || null;

  let status: MinaTaskScheduleStatus = 'pending';
  let errorMessage: string | null = null;
  let completedAtLabel: string | null = null;

  if (rawStatus.includes('ส่งงานในแชทแล้ว') || rawStatus.includes('รอตรวจงาน')) {
    status = 'ready_for_review';
    const parts = rawStatus.split('·');
    if (parts.length > 1) {
      completedAtLabel = parts.slice(1).join('·').trim() || null;
    }
  } else if (rawStatus.includes('กำลังทำ')) {
    status = 'in_progress';
  } else if (rawStatus.includes('ผิดพลาด')) {
    status = 'failed';
    const parts = rawStatus.split('·');
    if (parts.length > 1) {
      errorMessage = parts.slice(1).join('·').trim() || null;
    }
  }

  const bodyAfterHeader = headerMatch ? rawNotes.slice(headerMatch[0].length) : rawNotes;
  const summaryMatch = bodyAfterHeader.match(AI_SUMMARY_REGEX);

  let userPromptNotes = bodyAfterHeader.trim();
  let minaSummary: string | null = null;
  let minaSummaryHeader: string | null = null;

  if (summaryMatch) {
    minaSummaryHeader = summaryMatch[1]?.trim() || completedAtLabel || null;
    minaSummary = summaryMatch[2]?.trim() || null;
    userPromptNotes = bodyAfterHeader.slice(0, summaryMatch.index).trim();
    if (status === 'pending' && minaSummary) {
      status = 'ready_for_review';
    }
  }

  const explicitDueIso = task.due ? task.due.slice(0, 10) : null;
  const scheduledDateIso =
    explicitDueIso ?? (scheduledTime ? getLocalIsoDate(new Date(nowMs)) : null);

  const scheduledAtMs = parseLocalDateTimeMs(scheduledDateIso, scheduledTime);
  const isImmediateRun = !explicitDueIso && !scheduledTime;

  const isDueNow =
    task.status !== 'completed' &&
    status === 'pending' &&
    (isImmediateRun || (scheduledAtMs !== null && nowMs >= scheduledAtMs));

  return {
    assignedToMina: true,
    assistantId: 'mina',
    assistantName: ASSISTANT_DISPLAY_NAMES.mina,
    assignedViaTitle: true,
    matchedAlias: titleDetection.alias,
    cleanTaskTitle: titleDetection.cleanTitle,
    scheduledTime,
    status,
    errorMessage,
    completedAtLabel: completedAtLabel || minaSummaryHeader,
    userPromptNotes,
    minaSummary,
    minaSummaryHeader,
    scheduledDateIso,
    scheduledAtMs,
    isImmediateRun,
    isDueNow,
  };
}

export function buildMinaTaskNotes(options: {
  assignedToMina: boolean;
  scheduledTime?: string | null;
  status?: MinaTaskScheduleStatus;
  errorMessage?: string | null;
  completedAtLabel?: string | null;
  userPromptNotes?: string;
  minaSummary?: string | null;
  minaSummaryHeader?: string | null;
}): string {
  const cleanPrompt = (options.userPromptNotes ?? '').trim();

  if (!options.assignedToMina) {
    return cleanPrompt;
  }

  const timePart =
    options.scheduledTime && /^\d{2}:\d{2}$/.test(options.scheduledTime.trim())
      ? ` | เวลา ${options.scheduledTime.trim()}`
      : '';

  const effectiveStatus: MinaTaskScheduleStatus = options.status ?? 'pending';
  let statusPart = ' | สถานะ: รอเวลา';
  if (effectiveStatus === 'ready_for_review') {
    statusPart = ` | สถานะ: ส่งงานในแชทแล้ว${options.completedAtLabel ? ` · ${options.completedAtLabel}` : ''}`;
  } else if (effectiveStatus === 'in_progress') {
    statusPart = ' | สถานะ: กำลังทำ';
  } else if (effectiveStatus === 'failed') {
    const cleanErr = (options.errorMessage ?? '')
      .replace(/[\[\]|]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 90);
    statusPart = ` | สถานะ: ผิดพลาด${cleanErr ? ` · ${cleanErr}` : ''}`;
  }

  const header = `[AI:Mina${timePart}${statusPart}]`;
  const sections: string[] = [header];

  if (cleanPrompt) {
    sections.push(cleanPrompt);
  }

  const cleanSummary = (options.minaSummary ?? '').trim();
  if (cleanSummary) {
    const label = options.minaSummaryHeader || options.completedAtLabel || formatThaiShortDateTime();
    sections.push(
      `\n--- สรุปผลงานจากMR. Zettascale refacter (${label}) ---\n${cleanSummary}\n--- จบสรุปMR. Zettascale refacter ---`
    );
  }

  return sections.join('\n').trim();
}

export function markMinaTaskStatusInNotes(
  task: GoogleTask,
  status: MinaTaskScheduleStatus,
  errorMessage?: string | null
): string {
  const parsed = parseMinaTaskMeta(task);
  return buildMinaTaskNotes({
    assignedToMina: true,
    scheduledTime: parsed.scheduledTime,
    status,
    errorMessage: status === 'failed' ? errorMessage : null,
    completedAtLabel: parsed.completedAtLabel,
    userPromptNotes: parsed.userPromptNotes,
    minaSummary: parsed.minaSummary,
    minaSummaryHeader: parsed.minaSummaryHeader,
  });
}

export function markTaskDeliveredInChat(
  task: GoogleTask,
  completedDate = new Date()
): string {
  const parsed = parseMinaTaskMeta(task, completedDate.getTime());
  const stamp = formatThaiShortDateTime(completedDate);
  return buildMinaTaskNotes({
    assignedToMina: true,
    scheduledTime: parsed.scheduledTime,
    status: 'ready_for_review',
    completedAtLabel: stamp,
    userPromptNotes: parsed.userPromptNotes,
  });
}

export function formatTaskDeliveryChatMessage(
  delivery: AssistantTaskDelivery
): string {
  const isSleepAnalysis = delivery.taskListId === 'sleep-analysis';
  const scheduleMeta = delivery.scheduledTime
    ? `⏰ รอบเวลา ${delivery.scheduledTime} น. · `
    : '';

  if (!delivery.success) {
    return [
      isSleepAnalysis
        ? `⚠️ **แจ้งข้อผิดพลาดระหว่างรวบรวมข้อมูลการนอน: ${delivery.cleanTitle}**`
        : `⚠️ **แจ้งข้อผิดพลาดระหว่างทำงาน Google Tasks: ${delivery.cleanTitle}**`,
      `${scheduleMeta}🕒 เวลาที่ตรวจพบ: ${delivery.completedAtLabel}`,
      '',
      `**สาเหตุ:** ${delivery.errorMessage || 'ไม่สามารถดำเนินงานได้ในขณะนี้'}`,
      '',
      isSleepAnalysis
        ? 'สามารถกดรวบรวมข้อมูลการนอนใหม่อีกครั้งจากสมุดบันทึกการนอนได้เลยครับ'
        : 'สามารถพิมพ์สอบถามหรือแก้ปัญหาต่อในแชทนี้ หรือกด **ลองใหม่** ในกระดาน Google Tasks ได้เลยครับ',
    ].join('\n');
  }

  return [
    isSleepAnalysis
      ? `🌙 **รวบรวมข้อมูลการนอน: ${delivery.cleanTitle}**`
      : `📋 **ส่งงานจาก Google Tasks: ${delivery.cleanTitle}**`,
    `${scheduleMeta}✅ เสร็จเมื่อ ${delivery.completedAtLabel}`,
    '',
    (delivery.summary ?? '').trim(),
    '',
    '---',
    isSleepAnalysis
      ? 'สามารถคัดลอก เก็บเป็นดราฟต์ หรือส่งออกลง Google Docs / Sheets ได้เลยครับ'
      : 'หากต้องการให้ปรับแก้หรือลงรายละเอียดเพิ่ม พิมพ์บอกต่อในแชทนี้ได้เลยครับ (และเมื่อพอใจแล้วสามารถกดติ๊กเสร็จในกระดาน Google Tasks ได้เลย)',
  ].join('\n');
}

export function appendMinaSummaryToTaskNotes(
  task: GoogleTask,
  summaryText: string,
  completedDate = new Date()
): string {
  const parsed = parseMinaTaskMeta(task, completedDate.getTime());
  const stamp = formatThaiShortDateTime(completedDate);
  return buildMinaTaskNotes({
    assignedToMina: true,
    scheduledTime: parsed.scheduledTime,
    status: 'ready_for_review',
    completedAtLabel: stamp,
    userPromptNotes: parsed.userPromptNotes,
    minaSummary: summaryText.trim(),
    minaSummaryHeader: stamp,
  });
}
