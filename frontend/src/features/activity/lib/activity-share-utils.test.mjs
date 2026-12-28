import assert from "node:assert/strict";
import test from "node:test";
import {
  buildGoogleCalendarAddUrl,
  buildIcsFileContent,
  buildSharePageUrl,
  computeSharedTimelineSegment,
  expandSharedActivityEvents,
  extractSharePayloadFromActivity,
  formatSharedActivitySchedule,
  getSharedActivityAnchorDate,
  parseShareIdFromLocation,
  shareToGuestCalendarEvent,
  validateSharedActivityForTimeline
} from "./activity-share-utils.js";

test("parseShareIdFromLocation supports both ?share= query and /share/ path", () => {
  assert.equal(
    parseShareIdFromLocation({ search: "?share=AbCdEf123456", pathname: "/" }),
    "AbCdEf123456"
  );
  assert.equal(
    parseShareIdFromLocation({ search: "", pathname: "/a-times-the-calendar/share/AbCdEf123456" }),
    "AbCdEf123456"
  );
  assert.equal(
    parseShareIdFromLocation({ search: "?share=bad", pathname: "/" }),
    null
  );
});

test("buildSharePageUrl preserves origin and base path for GitHub Pages compatibility", () => {
  const url = buildSharePageUrl("AbCdEf123456", {
    origin: "https://timesapp.online",
    pathname: "/"
  });
  assert.equal(url, "https://timesapp.online/?share=AbCdEf123456");

  const subpathUrl = buildSharePageUrl("AbCdEf123456", {
    origin: "https://example.github.io",
    pathname: "/a-times-the-calendar/"
  });
  assert.equal(subpathUrl, "https://example.github.io/a-times-the-calendar/?share=AbCdEf123456");

  const ogPreviewUrl = buildSharePageUrl(
    "AbCdEf123456",
    { origin: "https://timesapp.online", pathname: "/" },
    { shareOrigin: "https://times-the-calendar-backend.onrender.com/" }
  );
  assert.equal(ogPreviewUrl, "https://times-the-calendar-backend.onrender.com/share/AbCdEf123456");
});

test("extractSharePayloadFromActivity includes sanitized public links and location while excluding private tags", () => {
  const payload = extractSharePayloadFromActivity(
    {
      id: "evt123_20261225T100000Z",
      summary: "ประชุมวางแผนทริป",
      description: "เตรียมแผนที่และงบประมาณ",
      location: "ร้านกาแฟอารีย์",
      sheets: [
        { url: "https://docs.google.com/spreadsheets/d/trip-budget", title: "งบประมาณทริป" },
        { url: "javascript:alert(1)", title: "evil" },
        { url: "http://localhost:3000/internal", title: "local" }
      ],
      tags: ["private-tag"],
      start: { dateTime: "2026-12-25T10:00:00+07:00", timeZone: "Asia/Bangkok" },
      end: { dateTime: "2026-12-25T11:30:00+07:00", timeZone: "Asia/Bangkok" }
    },
    new Date("2026-12-25T03:00:00.000Z"),
    new Date("2026-12-25T04:30:00.000Z"),
    { category: { name: "ท่องเที่ยว", color: "#d84315" } }
  );

  assert.equal(payload.summary, "ประชุมวางแผนทริป");
  assert.equal(payload.location, "ร้านกาแฟอารีย์");
  assert.equal(payload.description, "เตรียมแผนที่และงบประมาณ");
  assert.equal(payload.isAllDay, false);
  assert.deepEqual(payload.category, { name: "ท่องเที่ยว", color: "#d84315" });
  assert.deepEqual(payload.links, [
    { url: "https://docs.google.com/spreadsheets/d/trip-budget", title: "งบประมาณทริป" }
  ]);
  assert.equal("sheets" in payload, false);
  assert.equal("tags" in payload, false);

  const gcalWithLinks = new URL(buildGoogleCalendarAddUrl(payload));
  assert.match(gcalWithLinks.searchParams.get("details") || "", /งบประมาณทริป: https:\/\/docs\.google\.com\/spreadsheets\/d\/trip-budget/);
  assert.equal(gcalWithLinks.searchParams.get("location"), "ร้านกาแฟอารีย์");
});

test("buildGoogleCalendarAddUrl and buildIcsFileContent format timed and all-day events accurately", () => {
  const timedShare = {
    shareId: "AbCdEf123456",
    summary: "นัดทานข้าว",
    description: "เจอกันหน้าร้าน",
    location: "สยามพารากอน",
    isAllDay: false,
    startDateTime: "2026-12-25T11:00:00.000Z",
    endDateTime: "2026-12-25T12:30:00.000Z",
    timeZone: "Asia/Bangkok"
  };

  const gcalUrl = new URL(buildGoogleCalendarAddUrl(timedShare));
  assert.equal(gcalUrl.origin, "https://calendar.google.com");
  assert.equal(gcalUrl.searchParams.get("action"), "TEMPLATE");
  assert.equal(gcalUrl.searchParams.get("text"), "นัดทานข้าว");
  assert.equal(gcalUrl.searchParams.get("dates"), "20261225T110000Z/20261225T123000Z");
  assert.equal(gcalUrl.searchParams.get("location"), "สยามพารากอน");
  assert.equal(gcalUrl.searchParams.get("details"), "เจอกันหน้าร้าน");

  const ics = buildIcsFileContent(timedShare);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20261225T110000Z/);
  assert.match(ics, /DTEND:20261225T123000Z/);
  assert.match(ics, /SUMMARY:นัดทานข้าว/);

  const allDayShare = {
    shareId: "ZzYyXx987654",
    summary: "วันหยุดพักผ่อน",
    isAllDay: true,
    startDate: "2026-12-31",
    endDate: "2027-01-01"
  };
  const allDayUrl = new URL(buildGoogleCalendarAddUrl(allDayShare));
  assert.equal(allDayUrl.searchParams.get("dates"), "20261231/20270101");

  const schedule = formatSharedActivitySchedule(allDayShare);
  assert.equal(schedule.timeText, "ตลอดวัน");
  assert.match(schedule.dateText, /31 ธันวาคม 2569/);
});

test("computeSharedTimelineSegment positions timed, overnight, and all-day events on 24h timeline", () => {
  const start = new Date(2026, 11, 25, 14, 30, 0);
  const end = new Date(2026, 11, 25, 16, 0, 0);
  const seg = computeSharedTimelineSegment({
    isAllDay: false,
    startDateTime: start.toISOString(),
    endDateTime: end.toISOString()
  });
  assert.equal(seg.isAllDay, false);
  assert.equal(seg.startMinutes, 14 * 60 + 30);
  assert.equal(seg.endMinutes, 16 * 60);
  assert.equal(seg.isOvernight, false);
  assert.equal(seg.scrollToHour, 12);
  assert.equal(seg.timeLabel, "14:30 – 16:00");
  assert.equal(seg.durationLabel, "1 ชม. 30 นาที");

  const overnightSeg = computeSharedTimelineSegment({
    isAllDay: false,
    startDateTime: new Date(2026, 11, 25, 22, 0, 0).toISOString(),
    endDateTime: new Date(2026, 11, 26, 1, 0, 0).toISOString()
  });
  assert.equal(overnightSeg.isOvernight, true);
  assert.equal(overnightSeg.endMinutes, 24 * 60);

  const allDaySeg = computeSharedTimelineSegment({
    isAllDay: true,
    startDate: "2026-12-25",
    endDate: "2026-12-26"
  });
  assert.equal(allDaySeg.isAllDay, true);
  assert.equal(allDaySeg.timeLabel, "ตลอดวัน");
});

test("shareToGuestCalendarEvent and getSharedActivityAnchorDate produce valid ActivityModeWeekSpine inputs", () => {
  const share = {
    shareId: "AbCdEf123456",
    summary: "นัดประชุมทีม",
    description: "คุยแผน Q1",
    location: "Bangkok",
    isAllDay: false,
    startDateTime: "2026-12-25T07:00:00.000Z",
    endDateTime: "2026-12-25T08:30:00.000Z",
    timeZone: "Asia/Bangkok"
  };

  const event = shareToGuestCalendarEvent(share);
  assert.equal(event.id, "shared_AbCdEf123456");
  assert.equal(event.summary, "นัดประชุมทีม");
  assert.equal(event.start.dateTime, "2026-12-25T07:00:00.000Z");
  assert.equal(event.end.dateTime, "2026-12-25T08:30:00.000Z");
  assert.match(event.htmlLink, /^https:\/\/calendar\.google\.com\/calendar\/render\?action=TEMPLATE/);

  const anchor = getSharedActivityAnchorDate({
    isAllDay: true,
    startDate: "2026-12-28",
    endDate: "2026-12-29"
  });
  assert.equal(anchor.getFullYear(), 2026);
  assert.equal(anchor.getMonth(), 11);
  assert.equal(anchor.getDate(), 28);
});

test("Recurring shared activities expand across all days and emit recur param in GCal URL and RRULE in ICS", () => {
  const recurringShare = {
    shareId: "Rec123456789",
    summary: "วิ่งตอนเย็น",
    isAllDay: false,
    startDateTime: "2026-12-21T10:00:00.000Z", // Mon
    endDateTime: "2026-12-21T11:00:00.000Z",
    timeZone: "Asia/Bangkok",
    recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6"]
  };

  const expanded = expandSharedActivityEvents(recurringShare);
  assert.equal(expanded.length, 6);
  assert.equal(expanded[0].recurringEventId, "shared_Rec123456789");
  assert.notEqual(expanded[0].start.dateTime, expanded[1].start.dateTime);

  const gcalUrl = new URL(buildGoogleCalendarAddUrl(recurringShare));
  assert.equal(gcalUrl.searchParams.get("recur"), "RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6");

  const ics = buildIcsFileContent(recurringShare);
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR;COUNT=6/);
});

test("validateSharedActivityForTimeline blocks overlap > 2 layers and same-start collisions while ignoring preview copies", () => {
  const share = {
    shareId: "Val123456789",
    summary: "ประชุมใหม่",
    isAllDay: false,
    startDateTime: "2026-12-25T02:00:00.000Z", // 09:00+07
    endDateTime: "2026-12-25T03:00:00.000Z",
    timeZone: "Asia/Bangkok"
  };

  // Same-start collision
  const sameStartExisting = [
    {
      id: "existing_1",
      summary: "ประชุมเดิม",
      start: { dateTime: "2026-12-25T02:00:00.000Z" },
      end: { dateTime: "2026-12-25T02:45:00.000Z" }
    }
  ];
  const sameStartRes = validateSharedActivityForTimeline(share, sameStartExisting);
  assert.equal(sameStartRes.ok, false);
  assert.equal(sameStartRes.violation?.rule, "same-start-time");
  assert.match(sameStartRes.errorMessage, /เคลียร์กิจกรรมในวันที่เกี่ยวข้องออกก่อน/);

  // Overlap > 2 layers (different start times, all active at 02:30Z)
  const twoLayerExisting = [
    {
      id: "existing_a",
      summary: "งาน A",
      start: { dateTime: "2026-12-25T01:30:00.000Z" },
      end: { dateTime: "2026-12-25T03:00:00.000Z" }
    },
    {
      id: "existing_b",
      summary: "งาน B",
      start: { dateTime: "2026-12-25T01:45:00.000Z" },
      end: { dateTime: "2026-12-25T03:15:00.000Z" }
    }
  ];
  const overlapRes = validateSharedActivityForTimeline(share, twoLayerExisting);
  assert.equal(overlapRes.ok, false);
  assert.equal(overlapRes.violation?.rule, "overlap-limit");
  assert.match(overlapRes.errorMessage, /เคลียร์กิจกรรมในวันที่เกี่ยวข้องออกก่อน/);

  // Only 1 overlapping event with different start time + an isSharedPreview copy -> allowed
  const validExisting = [
    {
      id: "existing_ok",
      summary: "งานเดี่ยว",
      start: { dateTime: "2026-12-25T01:30:00.000Z" },
      end: { dateTime: "2026-12-25T03:00:00.000Z" }
    },
    {
      id: "shared_Val123456789",
      isSharedPreview: true,
      summary: "ประชุมใหม่",
      start: { dateTime: "2026-12-25T02:00:00.000Z" },
      end: { dateTime: "2026-12-25T03:00:00.000Z" }
    }
  ];
  const validRes = validateSharedActivityForTimeline(share, validExisting);
  assert.equal(validRes.ok, true);
  assert.equal(validRes.violation, null);
});
