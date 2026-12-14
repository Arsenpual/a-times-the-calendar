/**
 * Cycle Year Engine:
 * - Week 1 of the calendar has 7 days: 0, 1, 2, 3, 4, 5, 6
 * - Day 0 is NEVER linked to the number 1; it is bound to codename "F" ("First") and locked.
 * - Days 1..6 (and 7..27 in C1) are linked to Year 1 / C1; C2..C13 have 28 days (1..28).
 * - CY1 has 364 days total (0 [F] + 1..27 in C1, then C2..C13 x 28 days).
 * - CY2+ each have 13 Cycles (C1..C13) x 28 days (D1..D28) = 364 days, Sunday–Saturday.
 */

export const DAYS_PER_WEEK = 7;
export const WEEKS_PER_CYCLE = 4;
export const DAYS_PER_CYCLE = 28;
export const CYCLES_PER_YEAR = 13;
export const DAYS_PER_CYCLE_YEAR = 364;
export const FIRST_DAY_CODE = "F";
export const FIRST_DAY_CODENAME = "First";

const EPOCH_OFFSET_FROM_0000_03_01 = 305; // 0000-12-31 (Day 0 / First) is 305 days after 0000-03-01

function daysFrom00000301(year, month, day) {
  let y = year;
  let m = month;
  if (m <= 2) {
    y -= 1;
    m += 12;
  }
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m - 3) + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe;
}

/**
 * Converts a proleptic Gregorian date (year, month 1..12, day 1..31)
 * to dayIndex where 0 = First (Sunday 0000-12-31, locked) and 1 = 0001-01-01.
 */
export function gregorianToDayIndex(year, month, day) {
  return daysFrom00000301(year, month, day) - EPOCH_OFFSET_FROM_0000_03_01;
}

/**
 * Converts dayIndex (0 = First / 0000-12-31) back to proleptic Gregorian { year, month, day }.
 */
export function dayIndexToGregorian(dayIndex) {
  const z = dayIndex + EPOCH_OFFSET_FROM_0000_03_01;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365
  );
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp < 10 ? mp + 3 : mp - 9;
  const year = y + (month <= 2 ? 1 : 0);
  return { year, month, day };
}

/**
 * Converts dayIndex (>= 0) to Cycle Year coordinates.
 * Day 0 is bound to codename "F" ("First") with cycleYear=0, cycle=0, dayOfCycle=0 (never 1).
 */
export function dayIndexToCycleYear(dayIndex) {
  const safeIdx = Math.max(0, dayIndex);
  if (safeIdx === 0) {
    return {
      dayIndex: 0,
      code: FIRST_DAY_CODE,
      codeName: FIRST_DAY_CODENAME,
      cycleYear: 0,
      cycle: 0,
      dayOfCycle: 0,
      dayOfYear: 0,
      weekOfCycle: 0,
      weekday: 0,
      locked: true
    };
  }
  const weekday = ((safeIdx % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK;
  const cycleYear = Math.floor(safeIdx / DAYS_PER_CYCLE_YEAR) + 1;
  const dayOfYearOffset = safeIdx % DAYS_PER_CYCLE_YEAR;
  const cycle = Math.floor(dayOfYearOffset / DAYS_PER_CYCLE) + 1;
  const dayOfCycle = cycleYear === 1 && cycle === 1
    ? safeIdx
    : (dayOfYearOffset % DAYS_PER_CYCLE) + 1;
  const weekOfCycle = Math.floor(dayOfYearOffset / DAYS_PER_WEEK) % WEEKS_PER_CYCLE;
  return {
    dayIndex: safeIdx,
    code: null,
    codeName: null,
    cycleYear,
    cycle,
    dayOfCycle,
    dayOfYear: dayOfYearOffset + 1,
    weekOfCycle,
    weekday,
    locked: false
  };
}

/**
 * Converts Cycle Year coordinates back to dayIndex (>= 0).
 */
export function cycleYearToDayIndex({ cycleYear = 1, cycle = 1, dayOfCycle = 1 }) {
  if (cycleYear <= 0 || cycle <= 0 || dayOfCycle <= 0) return 0;
  const safeYear = Math.max(1, cycleYear);
  const safeCycle = Math.min(CYCLES_PER_YEAR, Math.max(1, cycle));
  if (safeYear === 1 && safeCycle === 1) {
    return Math.min(DAYS_PER_CYCLE - 1, Math.max(1, dayOfCycle));
  }
  const safeDay = Math.min(DAYS_PER_CYCLE, Math.max(1, dayOfCycle));
  return (safeYear - 1) * DAYS_PER_CYCLE_YEAR + (safeCycle - 1) * DAYS_PER_CYCLE + (safeDay - 1);
}

/**
 * Converts a JS Date (local year/month/day) to Cycle Year coordinates + Gregorian parts.
 */
export function getCycleYearFromDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const dayIndex = gregorianToDayIndex(d.getFullYear(), d.getMonth() + 1, d.getDate());
  return {
    ...dayIndexToCycleYear(dayIndex),
    gregorian: {
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      day: d.getDate()
    }
  };
}

/**
 * Formats { year, month, day } as ISO-8601 proleptic date string.
 */
export function formatIsoGregorian({ year, month, day }) {
  const pad2 = (n) => String(n).padStart(2, "0");
  const yearStr = year < 0 ? `-${String(Math.abs(year)).padStart(4, "0")}` : String(year).padStart(4, "0");
  return `${yearStr}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Builds the 4-week x 7-day (28-day) grid for a given (cycleYear >= 1, cycle 1..13).
 * In CY1 · C1, Week 1 is: F (0), 1, 2, 3, 4, 5, 6 (Day 0 has codename "F"/"First" and is locked).
 */
export function buildBase0CycleGrid(cycleYear = 1, cycle = 1) {
  const safeYear = Math.max(1, cycleYear || 1);
  const safeCycle = Math.min(CYCLES_PER_YEAR, Math.max(1, cycle || 1));
  const startDayIndex = (safeYear - 1) * DAYS_PER_CYCLE_YEAR + (safeCycle - 1) * DAYS_PER_CYCLE;
  const weeks = [];
  for (let weekIndex = 0; weekIndex < WEEKS_PER_CYCLE; weekIndex += 1) {
    const days = [];
    for (let col = 0; col < DAYS_PER_WEEK; col += 1) {
      const offset = weekIndex * DAYS_PER_WEEK + col;
      const dayIndex = startDayIndex + offset;
      const isFirstCodename = dayIndex === 0;
      const gregorian = dayIndexToGregorian(dayIndex);
      const dayOfCycle = isFirstCodename
        ? 0
        : (safeYear === 1 && safeCycle === 1 ? offset : offset + 1);
      days.push({
        dayIndex,
        code: isFirstCodename ? FIRST_DAY_CODE : null,
        codeName: isFirstCodename ? FIRST_DAY_CODENAME : null,
        cycleYear: isFirstCodename ? 0 : safeYear,
        cycle: isFirstCodename ? 0 : safeCycle,
        dayOfCycle,
        displayDay: isFirstCodename ? FIRST_DAY_CODE : String(dayOfCycle),
        weekIndex,
        weekday: ((dayIndex % DAYS_PER_WEEK) + DAYS_PER_WEEK) % DAYS_PER_WEEK,
        locked: isFirstCodename,
        gregorian,
        isoDate: isFirstCodename ? FIRST_DAY_CODE : formatIsoGregorian(gregorian),
        displayLabel: isFirstCodename ? `${FIRST_DAY_CODENAME} (0)` : formatIsoGregorian(gregorian)
      });
    }
    weeks.push({ weekIndex, days });
  }
  return {
    cycleYear: safeYear,
    cycle: safeCycle,
    dayCount: DAYS_PER_CYCLE,
    startDayIndex,
    endDayIndex: startDayIndex + DAYS_PER_CYCLE - 1,
    weeks
  };
}

/**
 * Returns all 13 cycles (C1..C13, 364 days) for a given Cycle Year (CY1..N).
 */
export function buildBase0CycleYearSummary(cycleYear = 1) {
  const safeYear = Math.max(1, cycleYear || 1);
  const yearStartDayIndex = (safeYear - 1) * DAYS_PER_CYCLE_YEAR;
  const yearEndDayIndex = yearStartDayIndex + DAYS_PER_CYCLE_YEAR - 1;
  const startGregorian = dayIndexToGregorian(yearStartDayIndex);
  const endGregorian = dayIndexToGregorian(yearEndDayIndex);
  const startIso = yearStartDayIndex === 0 ? `${FIRST_DAY_CODE} (0)` : formatIsoGregorian(startGregorian);
  const cycles = [];
  for (let cycle = 1; cycle <= CYCLES_PER_YEAR; cycle += 1) {
    const startDayIndex = yearStartDayIndex + (cycle - 1) * DAYS_PER_CYCLE;
    const endDayIndex = startDayIndex + DAYS_PER_CYCLE - 1;
    const startG = dayIndexToGregorian(startDayIndex);
    const endG = dayIndexToGregorian(endDayIndex);
    cycles.push({
      cycleYear: safeYear,
      cycle,
      dayCount: DAYS_PER_CYCLE,
      startDayIndex,
      endDayIndex,
      startIso: startDayIndex === 0 ? `${FIRST_DAY_CODE} (0)` : formatIsoGregorian(startG),
      endIso: formatIsoGregorian(endG)
    });
  }
  return {
    cycleYear: safeYear,
    totalDays: DAYS_PER_CYCLE_YEAR,
    totalCycles: CYCLES_PER_YEAR,
    startDayIndex: yearStartDayIndex,
    endDayIndex: yearEndDayIndex,
    startIso,
    endIso: formatIsoGregorian(endGregorian),
    cycles
  };
}
