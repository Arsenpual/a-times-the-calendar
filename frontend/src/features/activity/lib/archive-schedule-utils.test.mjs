import assert from "node:assert/strict";
import {
  MAX_ARCHIVE_DURATION_MINUTES,
  clampArchiveDurationMinutes,
  computeScheduleFromDateChange,
  computeScheduleFromDurationChange,
  computeScheduleFromStartTimeChange,
  formatArchiveEndPreview,
  getArchiveDurationParts,
  toDateInputValue,
  toTimeInputValue
} from "./archive-schedule-utils.js";

const run = () => {
  // 1. Clamping duration to [1, 1440] minutes (max 1 day)
  assert.equal(clampArchiveDurationMinutes(0), 1);
  assert.equal(clampArchiveDurationMinutes(-30), 1);
  assert.equal(clampArchiveDurationMinutes(90), 90);
  assert.equal(clampArchiveDurationMinutes(1440), MAX_ARCHIVE_DURATION_MINUTES);
  assert.equal(clampArchiveDurationMinutes(2000), MAX_ARCHIVE_DURATION_MINUTES);

  // 2. Date change on empty draft detects current time + 1h default duration
  const mockNow = new Date(2026, 11, 2, 15, 32, 0, 0);
  const fromEmptyDate = computeScheduleFromDateChange({ start: null, end: null }, "2026-12-05", mockNow);
  assert.equal(toDateInputValue(fromEmptyDate.start), "2026-12-05");
  assert.equal(toTimeInputValue(fromEmptyDate.start), "15:32");
  assert.equal(toTimeInputValue(fromEmptyDate.end), "16:32");
  assert.deepEqual(getArchiveDurationParts(fromEmptyDate.start, fromEmptyDate.end), {
    totalMinutes: 60,
    hours: 1,
    minutes: 0
  });

  // 3. Date change preserves existing start time and duration
  const existing = {
    start: new Date(2026, 11, 2, 13, 30, 0, 0).toISOString(),
    end: new Date(2026, 11, 2, 15, 15, 0, 0).toISOString()
  };
  const movedDate = computeScheduleFromDateChange(existing, "2026-12-10", mockNow);
  assert.equal(toDateInputValue(movedDate.start), "2026-12-10");
  assert.equal(toTimeInputValue(movedDate.start), "13:30");
  assert.deepEqual(getArchiveDurationParts(movedDate.start, movedDate.end), {
    totalMinutes: 105,
    hours: 1,
    minutes: 45
  });

  // 4. Clearing date clears both start and end
  assert.deepEqual(computeScheduleFromDateChange(existing, ""), { start: null, end: null });

  // 5. Start time change on empty draft uses today's date + 1h default duration
  const fromTime = computeScheduleFromStartTimeChange({ start: null, end: null }, "14:20", mockNow);
  assert.equal(toDateInputValue(fromTime.start), "2026-12-02");
  assert.equal(toTimeInputValue(fromTime.start), "14:20");
  assert.equal(toTimeInputValue(fromTime.end), "15:20");

  // 6. Duration change enforces max 1 day (24h 0m)
  const capped = computeScheduleFromDurationChange(existing, 30, 45);
  assert.deepEqual(getArchiveDurationParts(capped.start, capped.end), {
    totalMinutes: 1440,
    hours: 24,
    minutes: 0
  });
  assert.equal(formatArchiveEndPreview(capped.start, capped.end), "13:30 (+1วัน)");

  // 7. Duration change with 24h zeroes out minutes
  const exactDay = computeScheduleFromDurationChange(existing, 24, 30);
  assert.deepEqual(getArchiveDurationParts(exactDay.start, exactDay.end), {
    totalMinutes: 1440,
    hours: 24,
    minutes: 0
  });

  // 8. Duration change on empty draft uses today's date and current time
  const fromDuration = computeScheduleFromDurationChange({ start: null, end: null }, 2, 30, mockNow);
  assert.equal(toDateInputValue(fromDuration.start), "2026-12-02");
  assert.equal(toTimeInputValue(fromDuration.start), "15:32");
  assert.equal(toTimeInputValue(fromDuration.end), "18:02");
  assert.equal(formatArchiveEndPreview(fromDuration.start, fromDuration.end), "18:02");
};

run();
console.log("archive-schedule-utils tests passed");
