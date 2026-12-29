export const MAX_ARCHIVE_DURATION_MINUTES = 24 * 60;
export const MIN_ARCHIVE_DURATION_MINUTES = 1;
export const DEFAULT_ARCHIVE_DURATION_MINUTES = 60;

function pad2(value) {
  return String(value).padStart(2, "0");
}

function parseValidDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? new Date(value.getTime()) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function resolveNow(now) {
  const parsed = parseValidDate(now);
  return parsed || new Date();
}

export function clampArchiveDurationMinutes(minutes) {
  const numeric = Math.round(Number(minutes));
  if (!Number.isFinite(numeric) || numeric < MIN_ARCHIVE_DURATION_MINUTES) {
    return MIN_ARCHIVE_DURATION_MINUTES;
  }
  return Math.min(MAX_ARCHIVE_DURATION_MINUTES, numeric);
}

export function toDateInputValue(value) {
  const date = parseValidDate(value);
  if (!date) return "";
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function toTimeInputValue(value) {
  const date = parseValidDate(value);
  if (!date) return "";
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function getArchiveDurationParts(startValue, endValue) {
  const start = parseValidDate(startValue);
  const end = parseValidDate(endValue);
  if (!start || !end) return null;
  const rawMinutes = Math.round((end.getTime() - start.getTime()) / 60000);
  if (rawMinutes <= 0) return null;
  const totalMinutes = clampArchiveDurationMinutes(rawMinutes);
  return {
    totalMinutes,
    hours: Math.floor(totalMinutes / 60),
    minutes: totalMinutes % 60
  };
}

function getCurrentDurationMinutes(item) {
  const parts = getArchiveDurationParts(item?.start, item?.end);
  return parts ? parts.totalMinutes : DEFAULT_ARCHIVE_DURATION_MINUTES;
}

export function computeScheduleFromDateChange(item, dateStr, now = null) {
  if (!dateStr) {
    return { start: null, end: null };
  }
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr).trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  const existingStart = parseValidDate(item?.start);
  const currentNow = resolveNow(now);
  const hours = existingStart ? existingStart.getHours() : currentNow.getHours();
  const minutes = existingStart ? existingStart.getMinutes() : currentNow.getMinutes();
  const durationMinutes = getCurrentDurationMinutes(item);

  const nextStart = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (Number.isNaN(nextStart.getTime())) return null;
  const nextEnd = new Date(nextStart.getTime() + durationMinutes * 60000);
  return {
    start: nextStart.toISOString(),
    end: nextEnd.toISOString()
  };
}

export function computeScheduleFromStartTimeChange(item, timeStr, now = null) {
  if (!timeStr) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(String(timeStr).trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;

  const baseDate = parseValidDate(item?.start) || resolveNow(now);
  const durationMinutes = getCurrentDurationMinutes(item);

  const nextStart = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    hours,
    minutes,
    0,
    0
  );
  if (Number.isNaN(nextStart.getTime())) return null;
  const nextEnd = new Date(nextStart.getTime() + durationMinutes * 60000);
  return {
    start: nextStart.toISOString(),
    end: nextEnd.toISOString()
  };
}

export function computeScheduleFromDurationChange(item, rawHours, rawMinutes, now = null) {
  const safeHours = Math.max(0, Math.min(24, Math.floor(Number(rawHours) || 0)));
  const safeMinutes = safeHours >= 24
    ? 0
    : Math.max(0, Math.min(59, Math.floor(Number(rawMinutes) || 0)));
  const totalMinutes = clampArchiveDurationMinutes(safeHours * 60 + safeMinutes);

  let nextStart = parseValidDate(item?.start);
  if (!nextStart) {
    const currentNow = resolveNow(now);
    nextStart = new Date(
      currentNow.getFullYear(),
      currentNow.getMonth(),
      currentNow.getDate(),
      currentNow.getHours(),
      currentNow.getMinutes(),
      0,
      0
    );
  }
  const nextEnd = new Date(nextStart.getTime() + totalMinutes * 60000);
  return {
    start: nextStart.toISOString(),
    end: nextEnd.toISOString()
  };
}

export function isPointOverArchivePanel(clientX, clientY, panelId = "week-spine-archive-panel") {
  if (typeof document === "undefined" || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
  const rect = document.getElementById(panelId)?.getBoundingClientRect?.();
  return Boolean(rect && rect.width > 0 && clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom);
}

export function formatArchiveEndPreview(startValue, endValue) {
  const start = parseValidDate(startValue);
  const end = parseValidDate(endValue);
  if (!start || !end || end <= start) return "";
  const timeText = `${pad2(end.getHours())}:${pad2(end.getMinutes())}`;
  const isNextDay =
    end.getFullYear() !== start.getFullYear() ||
    end.getMonth() !== start.getMonth() ||
    end.getDate() !== start.getDate();
  return isNextDay ? `${timeText} (+1วัน)` : timeText;
}
