// Clock minutes keep every day on the same 00:00–24:00 visual scale.
export const minuteLabel = value => `${String(Math.floor(value / 60)).padStart(2, "0")}:${String(value % 60).padStart(2, "0")}`;

export function getNowIndicatorMetrics(now, day) {
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) return null;
  if (!(day instanceof Date) || Number.isNaN(day.getTime())) return null;
  if (
    now.getFullYear() !== day.getFullYear() ||
    now.getMonth() !== day.getMonth() ||
    now.getDate() !== day.getDate()
  ) {
    return null;
  }
  const minutes = now.getHours() * 60 + now.getMinutes();
  const percent = (minutes / 1440) * 100;
  const edge = minutes < 45 ? "start" : minutes > 1395 ? "end" : "center";
  return {
    minutes,
    percent,
    label: minuteLabel(minutes),
    edge,
    nowMs: now.getTime()
  };
}

export const durationLabel = minutes => {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const mins = total % 60;
  if (!hours) return `${mins} นาที`;
  return mins ? `${hours} ชม. ${mins} นาที` : `${hours} ชม.`;
};

export function canFitCenteredDuration({ innerWidth, titleWidth, durationWidth, gap = 6, minLeftWidth = 20, minTruncatedTitleWidth = 44 }) {
  if (!(innerWidth > 0) || !(durationWidth > 0)) return false;
  const leftColumnWidth = (innerWidth - durationWidth - gap * 2) / 2;
  if (leftColumnWidth < minLeftWidth) return false;
  return leftColumnWidth >= titleWidth || leftColumnWidth >= minTruncatedTitleWidth;
}

export function buildDailyPlannerLayout(segments, day) {
  const nextDay = new Date(day);
  nextDay.setHours(0, 0, 0, 0);
  nextDay.setDate(nextDay.getDate() + 1);
  const items = segments.map(segment => ({
    ...segment,
    startMinute: segment.start.getHours() * 60 + segment.start.getMinutes(),
    endMinute: segment.end >= nextDay ? 1440 : segment.end.getHours() * 60 + segment.end.getMinutes(),
  })).filter(item => item.endMinute > item.startMinute).sort((a, b) => a.startMinute - b.startMinute || a.endMinute - b.endMinute);
  const lanes = [];
  for (const item of items) {
    let lane = lanes.find(row => row[row.length - 1].endMinute <= item.startMinute);
    if (!lane) { lane = []; lanes.push(lane); }
    lane.push(item);
  }
  const busy = [];
  for (const item of items) {
    const last = busy[busy.length - 1];
    if (last && item.startMinute <= last.end) last.end = Math.max(last.end, item.endMinute);
    else busy.push({ start: item.startMinute, end: item.endMinute });
  }
  const free = [];
  let cursor = 0;
  for (const interval of busy) {
    if (interval.start > cursor) free.push({ start: cursor, end: interval.start });
    cursor = interval.end;
  }
  if (cursor < 1440) free.push({ start: cursor, end: 1440 });
  return { items, lanes, free, busyMinutes: busy.reduce((sum, item) => sum + item.end - item.start, 0) };
}
