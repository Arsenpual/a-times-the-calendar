import type { TimeOfDay } from '../types/game';

export type TimeOfDayMode = 'auto' | TimeOfDay;

const THAI_WEEKDAYS = [
  'วันอาทิตย์',
  'วันจันทร์',
  'วันอังคาร',
  'วันพุธ',
  'วันพฤหัสบดี',
  'วันศุกร์',
  'วันเสาร์',
] as const;

/**
 * Map a local Date to Cozy Desk's 3 atmospheric lighting periods:
 * - 05:00–11:59 -> morning
 * - 12:00–17:59 -> afternoon
 * - 18:00–04:59 -> evening
 */
export function resolveRealTimeOfDay(date: Date = new Date()): TimeOfDay {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'afternoon';
  return 'evening';
}

export function getThaiDayPeriodLabel(date: Date = new Date()): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 9) return 'ช่วงเช้า';
  if (hour >= 9 && hour < 12) return 'ช่วงสาย';
  if (hour >= 12 && hour < 16) return 'ช่วงบ่าย';
  if (hour >= 16 && hour < 18) return 'ช่วงเย็น';
  if (hour >= 18 && hour < 22) return 'ช่วงค่ำ';
  return 'ช่วงดึก';
}

export function formatLocalClockHHmm(date: Date = new Date()): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export interface ClientClockSnapshot {
  localDate: string;
  localTime: string;
  localTimeSeconds: string;
  timeZone: string;
  utcOffsetMinutes: number;
  weekdayTh: string;
  dayPeriodTh: string;
  realTimeOfDay: TimeOfDay;
  clientNowIso: string;
}

export function buildClientClockSnapshot(date: Date = new Date()): ClientClockSnapshot {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const seconds = String(date.getSeconds()).padStart(2, '0');

  let timeZone = 'Asia/Bangkok';
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && typeof resolved === 'string') {
      timeZone = resolved;
    }
  } catch {
    // Fallback to Asia/Bangkok if Intl timezone is unavailable.
  }

  return {
    localDate: `${year}-${month}-${day}`,
    localTime: `${hours}:${minutes}`,
    localTimeSeconds: `${hours}:${minutes}:${seconds}`,
    timeZone,
    utcOffsetMinutes: -date.getTimezoneOffset(),
    weekdayTh: THAI_WEEKDAYS[date.getDay()] ?? '',
    dayPeriodTh: getThaiDayPeriodLabel(date),
    realTimeOfDay: resolveRealTimeOfDay(date),
    clientNowIso: date.toISOString(),
  };
}
