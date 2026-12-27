const {
  activityArchiveCol,
  lockedActivitiesCol,
  remindersCol,
  reminderGroupsCol,
  cozySleepLogsCol,
} = require("../../shared/db/firestore-db.js");
const defaultCalendarOAuth = require("../calendar/calendar-oauth.js");
const defaultCozyGoogleOAuth = require("../cozy-desk/cozy-google-oauth.js");
const {
  truncateSafeText,
  isValidIsoDate,
  addDaysIso,
  clampDateRange,
  sanitizeToolError,
  capSerializedPayload,
} = require("./mina-tool-security.js");
const {
  YOUTUBE_MUSIC_TOOL_DECLARATIONS,
  YOUTUBE_MUSIC_TOOL_STATUS_LABELS,
  createYouTubeMusicTools,
} = require("./mina-youtube-music-tools.js");

const GOOGLE_CALENDAR_API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const GOOGLE_TASKS_API = "https://tasks.googleapis.com/tasks/v1";
const TOOL_TIMEOUT_MS = 8_000;
const TOOL_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 200;
const BANGKOK_OFFSET_MS = 7 * 60 * 60 * 1000;

const TOOL_STATUS_LABELS = {
  get_calendar_events: "กำลังตรวจสอบปฏิทิน Google Calendar...",
  get_free_slots: "กำลังคำนวณช่วงเวลาว่างในตาราง...",
  get_reminders: "กำลังตรวจสอบรายการ Reminder...",
  get_google_tasks: "กำลังตรวจสอบรายการ Google Tasks...",
  get_sleep_logs: "กำลังตรวจสอบบันทึกการนอน...",
  ...YOUTUBE_MUSIC_TOOL_STATUS_LABELS,
};

const NON_CACHEABLE_TOOLS = new Set([
  "play_youtube_music",
  "create_youtube_music_playlist",
  "add_songs_to_youtube_music_playlist",
  "import_songs_from_drive_csv_to_playlist",
]);

const MINA_TOOL_DECLARATIONS = [
  {
    name: "get_calendar_events",
    description:
      "Read the signed-in user's Google Calendar events within a date range (YYYY-MM-DD, up to 31 days). Use whenever the user asks about their schedule, meetings, activities, or plans for today, tomorrow, or any date range.",
    parameters: {
      type: "OBJECT",
      properties: {
        startDate: {
          type: "STRING",
          description: "Start date in YYYY-MM-DD (local timezone). Defaults to today.",
        },
        endDate: {
          type: "STRING",
          description: "End date in YYYY-MM-DD (inclusive, max 31 days from startDate). Defaults to startDate.",
        },
      },
    },
  },
  {
    name: "get_free_slots",
    description:
      "Deterministically compute exact free time windows and overlapping conflicts on a specific date (YYYY-MM-DD) from the signed-in user's Google Calendar. Always call this instead of manually calculating free time.",
    parameters: {
      type: "OBJECT",
      properties: {
        date: {
          type: "STRING",
          description: "Target date in YYYY-MM-DD. Defaults to today.",
        },
        minDurationMinutes: {
          type: "INTEGER",
          description: "Minimum free slot duration in minutes (default 30, range 10-480).",
        },
      },
    },
  },
  {
    name: "get_reminders",
    description:
      "Read the signed-in user's reminders from Firestore (once-at, weekly, routine, interval, countdown, stopwatch) along with their group names and status.",
    parameters: {
      type: "OBJECT",
      properties: {
        date: {
          type: "STRING",
          description: "Optional date in YYYY-MM-DD to highlight reminders due on that day. Defaults to today.",
        },
        status: {
          type: "STRING",
          description: "Filter by status: 'active' (enabled, default), 'all', or 'paused'.",
        },
        type: {
          type: "STRING",
          description: "Optional reminder type filter: once-at, weekly, routine, interval, countdown, stopwatch, event-anchored.",
        },
      },
    },
  },
  {
    name: "get_google_tasks",
    description:
      "Read the signed-in user's Google Tasks lists and to-do items. Use when the user asks about pending tasks, deadlines, or to-do lists.",
    parameters: {
      type: "OBJECT",
      properties: {
        includeCompleted: {
          type: "BOOLEAN",
          description: "Whether to include completed tasks (default false).",
        },
      },
    },
  },
  {
    name: "get_sleep_logs",
    description:
      "Read the signed-in user's recent sleep logs and pre-computed averages from Firestore.",
    parameters: {
      type: "OBJECT",
      properties: {
        days: {
          type: "INTEGER",
          description: "Number of most recent days to read (default 7, range 1-30).",
        },
      },
    },
  },
  ...YOUTUBE_MUSIC_TOOL_DECLARATIONS,
];

// Bounded per-user short-lived cache to avoid hammering external APIs during follow-up turns
const toolResultCache = new Map();

function readCache(key, nowFn = Date.now) {
  const entry = toolResultCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= nowFn()) {
    toolResultCache.delete(key);
    return null;
  }
  return entry.value;
}

function writeCache(key, value, nowFn = Date.now) {
  const now = nowFn();
  if (toolResultCache.size >= MAX_CACHE_ENTRIES) {
    for (const [k, v] of toolResultCache) {
      if (v.expiresAt <= now) toolResultCache.delete(k);
    }
    if (toolResultCache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = toolResultCache.keys().next().value;
      if (oldestKey !== undefined) toolResultCache.delete(oldestKey);
    }
  }
  toolResultCache.set(key, { value, expiresAt: now + TOOL_CACHE_TTL_MS });
}

function clearMinaToolCache(userIdPrefix) {
  if (typeof userIdPrefix === "string" && userIdPrefix) {
    const prefix = `${userIdPrefix}:`;
    for (const key of toolResultCache.keys()) {
      if (key.startsWith(prefix)) toolResultCache.delete(key);
    }
    return;
  }
  toolResultCache.clear();
}

function bangkokDateToUtcMs(isoDate, hh = 0, mm = 0) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, 0, 0) - BANGKOK_OFFSET_MS;
}

function formatBangkokHm(ms) {
  const shifted = new Date(ms + BANGKOK_OFFSET_MS);
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mm = String(shifted.getUTCMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

function formatBangkokIsoDate(ms) {
  const shifted = new Date(ms + BANGKOK_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

function getBangkokDayOfWeek(isoDate) {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/**
 * Deterministic free-slot and conflict calculator for a single local day (Asia/Bangkok).
 * Pure function exported for unit testing.
 */
function computeFreeSlotsForDay(events, isoDate, minDurationMinutes = 30) {
  const dayStartMs = bangkokDateToUtcMs(isoDate, 0, 0);
  const dayEndMs = dayStartMs + 24 * 60 * 60 * 1000;
  const clampedMin = Math.max(10, Math.min(480, Math.floor(Number(minDurationMinutes) || 30)));

  const allDayEvents = [];
  const timedIntervals = [];

  for (const ev of Array.isArray(events) ? events : []) {
    if (!ev) continue;
    if (ev.allDay) {
      allDayEvents.push({ title: truncateSafeText(ev.title, 120) });
      continue;
    }
    const startMs = Date.parse(ev.start);
    const endMs = Date.parse(ev.end);
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) continue;
    const clippedStart = Math.max(dayStartMs, startMs);
    const clippedEnd = Math.min(dayEndMs, endMs);
    if (clippedEnd <= clippedStart) continue;
    timedIntervals.push({
      title: truncateSafeText(ev.title, 100),
      startMs: clippedStart,
      endMs: clippedEnd,
    });
  }

  timedIntervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);

  const conflicts = [];
  for (let i = 0; i < timedIntervals.length; i += 1) {
    for (let j = i + 1; j < timedIntervals.length; j += 1) {
      if (timedIntervals[j].startMs < timedIntervals[i].endMs) {
        conflicts.push({
          first: `${timedIntervals[i].title} (${formatBangkokHm(timedIntervals[i].startMs)}-${formatBangkokHm(timedIntervals[i].endMs)})`,
          second: `${timedIntervals[j].title} (${formatBangkokHm(timedIntervals[j].startMs)}-${formatBangkokHm(timedIntervals[j].endMs)})`,
        });
      } else {
        break;
      }
    }
  }

  // Merge overlapping busy intervals
  const merged = [];
  for (const item of timedIntervals) {
    const last = merged[merged.length - 1];
    if (last && item.startMs <= last.endMs) {
      last.endMs = Math.max(last.endMs, item.endMs);
    } else {
      merged.push({ startMs: item.startMs, endMs: item.endMs });
    }
  }

  const freeSlots = [];
  let cursor = dayStartMs;
  for (const busy of merged) {
    if (busy.startMs > cursor) {
      const durMin = Math.round((busy.startMs - cursor) / 60_000);
      if (durMin >= clampedMin) {
        freeSlots.push({
          start: formatBangkokHm(cursor),
          end: formatBangkokHm(busy.startMs),
          durationMinutes: durMin,
        });
      }
    }
    cursor = Math.max(cursor, busy.endMs);
  }
  if (dayEndMs > cursor) {
    const durMin = Math.round((dayEndMs - cursor) / 60_000);
    if (durMin >= clampedMin) {
      freeSlots.push({
        start: formatBangkokHm(cursor),
        end: "24:00",
        durationMinutes: durMin,
      });
    }
  }

  const totalBusyMinutes = merged.reduce(
    (sum, interval) => sum + Math.round((interval.endMs - interval.startMs) / 60_000),
    0
  );

  return {
    date: isoDate,
    minDurationMinutes: clampedMin,
    summaryCounts: {
      timedEvents: timedIntervals.length,
      allDayEvents: allDayEvents.length,
      conflicts: conflicts.length,
      freeSlots: freeSlots.length,
      totalBusyMinutes,
    },
    freeSlots,
    conflicts: conflicts.slice(0, 15),
    allDayEvents: allDayEvents.slice(0, 10),
  };
}

function serializeCalendarEvent(raw, lockedIds) {
  const allDay = Boolean(raw?.start?.date && !raw?.start?.dateTime);
  const start = allDay ? `${raw.start.date}T00:00:00+07:00` : String(raw?.start?.dateTime || "");
  const end = allDay ? `${raw?.end?.date || raw.start.date}T00:00:00+07:00` : String(raw?.end?.dateTime || "");
  return {
    title: truncateSafeText(raw?.summary || "(ไม่มีชื่อกิจกรรม)", 140),
    start,
    end,
    allDay,
    ...(raw?.location ? { location: truncateSafeText(raw.location, 120) } : {}),
    ...(raw?.description ? { notesSnippet: truncateSafeText(raw.description, 200) } : {}),
    locked: Boolean(raw?.id && lockedIds.has(String(raw.id))),
  };
}

function serializeReminderDoc(docId, data, groupMap, targetDateIso, targetDow) {
  const type = truncateSafeText(data?.type || "once-at", 32);
  const enabled = data?.enabled !== false;
  const completed = Boolean(data?.completedAt);
  const groupName = data?.groupId && groupMap.has(String(data.groupId))
    ? truncateSafeText(groupMap.get(String(data.groupId)), 60)
    : null;

  let isDueOnDate = false;
  const scheduledTimes = [];
  if (typeof data?.time === "string" && data.time) scheduledTimes.push(data.time);
  if (Array.isArray(data?.times)) {
    for (const t of data.times) {
      if (typeof t === "string" && t && !scheduledTimes.includes(t)) scheduledTimes.push(t);
    }
  }

  if (enabled && !completed) {
    if (type === "weekly") {
      const days = Array.isArray(data?.days) ? data.days : [];
      if (days.length === 0 || days.includes(targetDow)) isDueOnDate = true;
    } else if (type === "once-at" && Number.isFinite(data?.atMs)) {
      isDueOnDate = formatBangkokIsoDate(data.atMs) === targetDateIso;
    } else if (type === "routine" || type === "interval") {
      isDueOnDate = true;
    } else if (Number.isFinite(data?.nextDueAt)) {
      isDueOnDate = formatBangkokIsoDate(data.nextDueAt) === targetDateIso;
    }
  }

  return {
    title: truncateSafeText(data?.title || "(ไม่มีชื่อ Reminder)", 140),
    type,
    status: completed ? "completed" : enabled ? "active" : "paused",
    ...(scheduledTimes.length ? { scheduledTimes: scheduledTimes.slice(0, 8) } : {}),
    ...(type === "once-at" && Number.isFinite(data?.atMs)
      ? { scheduledAt: `${formatBangkokIsoDate(data.atMs)} ${formatBangkokHm(data.atMs)}` }
      : {}),
    ...(type === "interval" && data?.amount && data?.unit
      ? { interval: `ทุก ${data.amount} ${truncateSafeText(String(data.unit), 16)} (${data.windowStart || "00:00"}-${data.windowEnd || "24:00"})` }
      : {}),
    ...(Array.isArray(data?.steps) && data.steps.length
      ? { stepsCount: data.steps.length }
      : {}),
    ...(groupName ? { groupName } : {}),
    ...(data?.cozyRoom ? { room: truncateSafeText(String(data.cozyRoom), 32) } : {}),
    isDueOnTargetDate: isDueOnDate,
  };
}

function serializeSleepLog(data) {
  return {
    date: isValidIsoDate(data?.date) ? data.date : null,
    sleepTime: truncateSafeText(String(data?.sleepTime || ""), 16) || null,
    wakeTime: truncateSafeText(String(data?.wakeTime || ""), 16) || null,
    durationHours: Number.isFinite(Number(data?.durationHours)) ? Number(data.durationHours) : null,
    sleepScore: Number.isFinite(Number(data?.sleepScore)) ? Number(data.sleepScore) : null,
    deepSleepHours: Number.isFinite(Number(data?.deepSleepHours)) ? Number(data.deepSleepHours) : null,
    remSleepHours: Number.isFinite(Number(data?.remSleepHours)) ? Number(data.remSleepHours) : null,
    awakeCount: Number.isFinite(Number(data?.awakeCount)) ? Number(data.awakeCount) : null,
  };
}

function createMinaToolExecutor({
  userId,
  localDate,
  fetchImpl = fetch,
  calendarOAuth = defaultCalendarOAuth,
  cozyGoogleOAuth = defaultCozyGoogleOAuth,
  fallbackGoogleAccessToken = null,
  getArchiveCol = activityArchiveCol,
  getLockedCol = lockedActivitiesCol,
  getRemindersCol = remindersCol,
  getReminderGroupsCol = reminderGroupsCol,
  getSleepLogsCol = cozySleepLogsCol,
  nowFn = Date.now,
  useCache = true,
} = {}) {
  // Layer 1 Security: bind authenticated userId in closure; tool args can NEVER override it.
  const boundUserId = String(userId || "").trim();
  const safeFallbackGoogleToken =
    typeof fallbackGoogleAccessToken === "string" &&
    fallbackGoogleAccessToken.trim().length >= 16 &&
    fallbackGoogleAccessToken.trim().length <= 4096
      ? fallbackGoogleAccessToken.trim()
      : null;
  if (!boundUserId) {
    throw new Error("Authenticated userId is required for Mina tool executor");
  }
  const safeLocalDate = isValidIsoDate(localDate)
    ? localDate.trim()
    : formatBangkokIsoDate(nowFn());

  async function fetchRawCalendarEvents(startDate, endDate) {
    let accessToken;
    try {
      accessToken = await calendarOAuth.getFreshAccessToken(boundUserId);
    } catch (err) {
      const reauthErr = new Error("CALENDAR_REAUTH_REQUIRED");
      reauthErr.code = "CALENDAR_REAUTH_REQUIRED";
      reauthErr.status = 428;
      throw reauthErr;
    }
    if (!accessToken) {
      const reauthErr = new Error("CALENDAR_REAUTH_REQUIRED");
      reauthErr.code = "CALENDAR_REAUTH_REQUIRED";
      reauthErr.status = 428;
      throw reauthErr;
    }

    const timeMin = new Date(bangkokDateToUtcMs(startDate, 0, 0)).toISOString();
    const timeMax = new Date(bangkokDateToUtcMs(addDaysIso(endDate, 1), 0, 0)).toISOString();
    const params = new URLSearchParams({
      timeMin,
      timeMax,
      singleEvents: "true",
      orderBy: "startTime",
      maxResults: "100",
    });

    const [calRes, archiveSnap, lockedSnap] = await Promise.all([
      fetchImpl(`${GOOGLE_CALENDAR_API}?${params.toString()}`, {
        headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
        signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
      }),
      getArchiveCol(boundUserId).get().catch(() => ({ docs: [] })),
      getLockedCol(boundUserId).get().catch(() => ({ docs: [] })),
    ]);

    if (!calRes.ok) {
      const err = new Error(`Calendar API ${calRes.status}`);
      err.status = calRes.status;
      throw err;
    }

    const data = await calRes.json();
    const archivedIds = new Set((archiveSnap?.docs || []).map((d) => String(d.id)));
    const lockedIds = new Set((lockedSnap?.docs || []).map((d) => String(d.id)));

    const items = Array.isArray(data?.items) ? data.items : [];
    return items
      .filter((ev) => ev && ev.status !== "cancelled" && !archivedIds.has(String(ev.id || "")))
      .slice(0, 80)
      .map((ev) => serializeCalendarEvent(ev, lockedIds));
  }

  async function runGetCalendarEvents(args = {}) {
    const { startDate, endDate } = clampDateRange(args.startDate, args.endDate, safeLocalDate, 31);
    const events = await fetchRawCalendarEvents(startDate, endDate);
    return capSerializedPayload({
      status: "ok",
      startDate,
      endDate,
      totalEvents: events.length,
      events,
    });
  }

  async function runGetFreeSlots(args = {}) {
    const date = isValidIsoDate(args.date) ? args.date.trim() : safeLocalDate;
    const minDurationMinutes = Number.isFinite(Number(args.minDurationMinutes))
      ? Math.max(10, Math.min(480, Math.floor(Number(args.minDurationMinutes))))
      : 30;
    const events = await fetchRawCalendarEvents(date, date);
    return capSerializedPayload({
      status: "ok",
      ...computeFreeSlotsForDay(events, date, minDurationMinutes),
    });
  }

  async function runGetReminders(args = {}) {
    const targetDate = isValidIsoDate(args.date) ? args.date.trim() : safeLocalDate;
    const targetDow = getBangkokDayOfWeek(targetDate);
    const statusFilter = ["active", "all", "paused"].includes(String(args.status || "").toLowerCase())
      ? String(args.status).toLowerCase()
      : "active";
    const typeFilter = typeof args.type === "string" && args.type.trim()
      ? args.type.trim().toLowerCase()
      : "";

    const [remSnap, grpSnap] = await Promise.all([
      getRemindersCol(boundUserId).get(),
      getReminderGroupsCol(boundUserId).get().catch(() => ({ docs: [] })),
    ]);

    const groupMap = new Map();
    for (const doc of grpSnap?.docs || []) {
      const g = doc.data?.() || {};
      if (g.name) groupMap.set(String(doc.id), String(g.name));
    }

    const allReminders = (remSnap?.docs || []).map((doc) =>
      serializeReminderDoc(doc.id, doc.data?.() || {}, groupMap, targetDate, targetDow)
    );

    const filtered = allReminders
      .filter((r) => {
        if (statusFilter === "active" && r.status !== "active") return false;
        if (statusFilter === "paused" && r.status !== "paused") return false;
        if (typeFilter && r.type.toLowerCase() !== typeFilter) return false;
        return true;
      })
      .slice(0, 80);

    const dueOnTargetDateCount = filtered.filter((r) => r.isDueOnTargetDate).length;

    return capSerializedPayload({
      status: "ok",
      targetDate,
      filter: { status: statusFilter, ...(typeFilter ? { type: typeFilter } : {}) },
      summaryCounts: {
        totalReturned: filtered.length,
        dueOnTargetDate: dueOnTargetDateCount,
      },
      reminders: filtered,
    });
  }

  async function runGetGoogleTasks(args = {}) {
    const includeCompleted = args.includeCompleted === true;
    const tokenResult = await cozyGoogleOAuth.getFreshAccessTokenResult(boundUserId);
    const accessToken = tokenResult?.connected ? tokenResult.accessToken : null;
    if (!accessToken) {
      return {
        status: "not_connected",
        message: "ยังไม่ได้เชื่อมต่อบัญชี Google Tasks กรุณาเชื่อมต่อ Google ใน Cozy Desk ก่อน",
        tasks: [],
      };
    }

    const listsRes = await fetchImpl(`${GOOGLE_TASKS_API}/users/@me/lists?maxResults=20`, {
      headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
      signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
    });
    if (!listsRes.ok) {
      const err = new Error(`Tasks API ${listsRes.status}`);
      err.status = listsRes.status;
      throw err;
    }
    const listsData = await listsRes.json();
    const lists = Array.isArray(listsData?.items) ? listsData.items.slice(0, 10) : [];

    const tasks = [];
    for (const list of lists) {
      if (!list?.id) continue;
      const query = new URLSearchParams({
        showCompleted: includeCompleted ? "true" : "false",
        showHidden: "false",
        maxResults: "50",
      });
      const tRes = await fetchImpl(
        `${GOOGLE_TASKS_API}/lists/${encodeURIComponent(list.id)}/tasks?${query.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
          signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
        }
      );
      if (!tRes.ok) continue;
      const tData = await tRes.json();
      for (const item of Array.isArray(tData?.items) ? tData.items : []) {
        if (!item || item.deleted) continue;
        if (!includeCompleted && item.status === "completed") continue;
        tasks.push({
          listTitle: truncateSafeText(list.title || "รายการงาน", 60),
          title: truncateSafeText(item.title || "(ไม่มีชื่องาน)", 140),
          status: item.status === "completed" ? "completed" : "pending",
          ...(item.due ? { due: String(item.due).slice(0, 10) } : {}),
          ...(item.notes ? { notesSnippet: truncateSafeText(item.notes, 180) } : {}),
        });
        if (tasks.length >= 80) break;
      }
      if (tasks.length >= 80) break;
    }

    return capSerializedPayload({
      status: "ok",
      includeCompleted,
      totalTasks: tasks.length,
      tasks,
    });
  }

  async function runGetSleepLogs(args = {}) {
    const days = Math.max(1, Math.min(30, Math.floor(Number(args.days) || 7)));
    const snap = await getSleepLogsCol(boundUserId).get();
    const logs = (snap?.docs || [])
      .map((doc) => serializeSleepLog(doc.data?.() || {}))
      .filter((item) => item.date)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))
      .slice(0, days);

    const durations = logs.map((l) => l.durationHours).filter((n) => Number.isFinite(n));
    const scores = logs.map((l) => l.sleepScore).filter((n) => Number.isFinite(n));
    const avgDurationHours = durations.length
      ? Number((durations.reduce((a, b) => a + b, 0) / durations.length).toFixed(2))
      : null;
    const avgSleepScore = scores.length
      ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length)
      : null;

    return capSerializedPayload({
      status: "ok",
      daysRequested: days,
      count: logs.length,
      averages: { avgDurationHours, avgSleepScore },
      sleepLogs: logs,
    });
  }

  async function resolveGoogleAccessToken({ requiresWrite = false } = {}) {
    try {
      const tokenResult = await cozyGoogleOAuth.getFreshAccessTokenResult(boundUserId);
      if (tokenResult?.connected && tokenResult.accessToken) {
        if (requiresWrite && typeof tokenResult.scope === "string" && tokenResult.scope.trim()) {
          const scopes = tokenResult.scope.split(/\s+/);
          const hasWriteScope =
            scopes.includes("https://www.googleapis.com/auth/youtube") ||
            scopes.includes("https://www.googleapis.com/auth/youtube.force-ssl");
          if (!hasWriteScope && safeFallbackGoogleToken) {
            return safeFallbackGoogleToken;
          }
        }
        return tokenResult.accessToken;
      }
    } catch {
      // Fall back to client-session Google token below
    }
    return safeFallbackGoogleToken;
  }

  const youtubeMusicHandlers = createYouTubeMusicTools({
    resolveGoogleAccessToken,
    fetchImpl,
    onMutateCache: () => clearMinaToolCache(boundUserId),
    nowFn,
  });

  const HANDLERS = {
    get_calendar_events: runGetCalendarEvents,
    get_free_slots: runGetFreeSlots,
    get_reminders: runGetReminders,
    get_google_tasks: runGetGoogleTasks,
    get_sleep_logs: runGetSleepLogs,
    ...youtubeMusicHandlers,
  };

  async function executeTool(name, rawArgs) {
    const handler = Object.hasOwn(HANDLERS, name) ? HANDLERS[name] : null;
    if (!handler) {
      return {
        status: "unsupported_tool",
        message: "ไม่รองรับเครื่องมือนี้",
      };
    }
    const safeArgs = rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs) ? rawArgs : {};
    // Strip any user-identity keys explicitly (defense-in-depth, though handlers ignore them anyway)
    const cacheArgs = {};
    for (const [k, v] of Object.entries(safeArgs)) {
      if (["userId", "uid", "email", "ownerId", "accountId"].includes(k)) continue;
      cacheArgs[k] = v;
    }

    const canCache = useCache && !NON_CACHEABLE_TOOLS.has(name);
    const cacheKey = `${boundUserId}:${name}:${JSON.stringify(cacheArgs)}`;
    if (canCache) {
      const cached = readCache(cacheKey, nowFn);
      if (cached) return cached;
    }

    try {
      const result = await handler(cacheArgs);
      if (canCache && result?.status === "ok") {
        writeCache(cacheKey, result, nowFn);
      }
      return result;
    } catch (err) {
      return sanitizeToolError(err);
    }
  }

  return {
    executeTool,
    getStatusLabel: (name) =>
      Object.hasOwn(TOOL_STATUS_LABELS, name) ? TOOL_STATUS_LABELS[name] : "กำลังตรวจสอบข้อมูล...",
  };
}

module.exports = {
  MINA_TOOL_DECLARATIONS,
  TOOL_STATUS_LABELS,
  computeFreeSlotsForDay,
  createMinaToolExecutor,
  clearMinaToolCache,
};
