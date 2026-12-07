import type { DailySleepRecord, SleepStageMetric } from '../types/game';
import { calculateSleepWindowMinutes, formatThaiFullDuration } from './sleepSchema';

function deriveRecordDurationMinutes(record: DailySleepRecord): number | null {
  const fromWindow = calculateSleepWindowMinutes(record.bedtime, record.wakeTime);
  if (fromWindow != null && fromWindow > 0) return fromWindow;
  const stageSum =
    (record.stages?.deep?.minutes ?? 0) +
    (record.stages?.light?.minutes ?? 0) +
    (record.stages?.rem?.minutes ?? 0);
  return stageSum > 0 ? stageSum : null;
}

function formatStage(stage: SleepStageMetric | undefined): string {
  if (!stage) return '—';
  const duration =
    stage.durationText ||
    (typeof stage.minutes === 'number' && stage.minutes >= 0
      ? formatThaiFullDuration(stage.minutes)
      : '');
  const percent = typeof stage.percent === 'number' ? `${stage.percent}%` : '';
  const status = stage.status ? ` [${stage.status}]` : '';
  if (!duration && !percent) return '—';
  if (duration && percent) return `${duration} (${percent})${status}`;
  return `${duration || percent}${status}`;
}

function formatMetric(value: number | null | undefined, unit: string, status?: string | null): string {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—';
  return `${value} ${unit}${status ? ` (${status})` : ''}`;
}

export function compileSleepLogsCollection(logs: DailySleepRecord[]): string {
  const sorted = [...logs].sort((a, b) => b.date.localeCompare(a.date));
  if (sorted.length === 0) return '';

  const newest = sorted[0];
  const oldest = sorted[sorted.length - 1];
  const dateRange =
    sorted.length === 1 || oldest.date === newest.date
      ? newest.date
      : `${oldest.date} ถึง ${newest.date}`;

  const lines: string[] = [
    `### 📋 รวบรวมข้อมูลการนอนทั้งหมด (${sorted.length} วัน)`,
    `* **ช่วงวันที่:** ${dateRange}`,
    '',
    '---',
    '',
  ];

  sorted.forEach((record, index) => {
    const headerLabel =
      record.dateLabel && record.dateLabel !== record.date
        ? `${record.dateLabel} (${record.date})`
        : record.date;
    const durationMins = deriveRecordDurationMinutes(record);
    const durationStr = durationMins != null ? formatThaiFullDuration(durationMins) : '—';
    const scoreStr =
      typeof record.sleepScore === 'number' ? `${record.sleepScore} คะแนน` : '—';
    const windowStr =
      record.bedtime && record.wakeTime
        ? `${record.bedtime} น. – ${record.wakeTime} น.`
        : '—';
    const noteLabel = record.userLabel ? ` · หมายเหตุ: ${record.userLabel}` : '';

    lines.push(`**${index + 1}. ${headerLabel}**${noteLabel}`);
    lines.push(`* **คะแนนการนอน:** ${scoreStr} | **ระยะเวลานอน:** ${durationStr}`);
    lines.push(`* **ช่วงเวลาเข้านอน – ตื่นนอน:** ${windowStr}`);
    lines.push(
      `* **โครงสร้างการนอน:** หลับลึก ${formatStage(record.stages?.deep)} | หลับตื้น ${formatStage(record.stages?.light)} | REM ${formatStage(record.stages?.rem)}`
    );
    lines.push(
      `* **ตัวชี้วัดเสริม:** ต่อเนื่องหลับลึก ${formatMetric(record.deepSleepContinuityScore, 'คะแนน', record.deepSleepContinuityStatus)} | คุณภาพการหายใจ ${formatMetric(record.breathingQualityScore, 'คะแนน', record.breathingQualityStatus)} | ตื่น ${formatMetric(record.awakeCount, 'ครั้ง', record.awakeStatus)}`
    );
    lines.push('');
  });

  return lines.join('\n').trim();
}
