const {
  truncateSafeText,
  capSerializedPayload,
} = require("./mina-tool-security.js");

const YOUTUBE_API_BASE = "https://www.googleapis.com/youtube/v3";
const GOOGLE_DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";
const TOOL_TIMEOUT_MS = 10_000;
const MAX_DRIVE_CSV_BYTES = 2 * 1024 * 1024;
const MIN_MUSIC_DURATION_SECONDS = 66;

const YOUTUBE_SHORT_SIGNAL_RE =
  /(?:^|[\s([{\-])#(?:shorts?|youtubeshorts?|ytshorts?)\b|youtube\.com\/shorts\//i;
const MUSIC_CHANNEL_RE = /-\s*Topic$|\bVEVO\b/i;
const MUSIC_EXTENDED_CHANNEL_RE =
  /-\s*Topic$|\b(?:VEVO|Music|Records|Official|Audio|Sound|Beats|Lofi|Lo-Fi)\b/i;
const MUSIC_TITLE_HINT_RE =
  /\b(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|mv|m\/v|ost|remix|cover|mashup|mix|playlist|phonk|lofi|lo-fi|beats|instrumental|acoustic|karaoke|unplugged|live\s*session|ft\.|feat\.)\b|เพลง|มิวสิควิดีโอ|คัฟเวอร์|รีมิกซ์|รวมเพลง|เนื้อเพลง/i;

const YOUTUBE_MUSIC_TOOL_STATUS_LABELS = {
  get_youtube_music_library: "กำลังเปิดดูคลังเพลง YouTube Music...",
  get_youtube_music_playlist_tracks: "กำลังดูรายชื่อเพลงในเพลย์ลิสต์ YouTube Music...",
  search_youtube_music: "กำลังค้นหาเพลงบน YouTube Music...",
  play_youtube_music: "กำลังสั่งเปิดเพลงบนตู้ลำโพง YouTube Music...",
  create_youtube_music_playlist: "กำลังสร้างเพลย์ลิสต์ใหม่บน YouTube Music...",
  add_songs_to_youtube_music_playlist: "กำลังเพิ่มเพลงลงเพลย์ลิสต์ YouTube Music...",
  list_drive_csv_files: "กำลังค้นหาไฟล์ .csv ใน Google Drive...",
  import_songs_from_drive_csv_to_playlist: "กำลังอ่านไฟล์ .csv จาก Google Drive และเพิ่มเพลงลงเพลย์ลิสต์...",
};

const YOUTUBE_MUSIC_TOOL_DECLARATIONS = [
  {
    name: "get_youtube_music_library",
    description:
      "Read the signed-in user's YouTube Music playlists (private, unlisted, and public) and optionally their liked full-length songs (excluding YouTube Shorts). Use when the user asks what playlists or liked songs they have on YouTube Music.",
    parameters: {
      type: "OBJECT",
      properties: {
        includeLiked: {
          type: "BOOLEAN",
          description: "Set true to also fetch the user's liked full-length songs (default false).",
        },
      },
    },
  },
  {
    name: "get_youtube_music_playlist_tracks",
    description:
      "List the full-length songs inside one of the user's YouTube Music playlists (excluding YouTube Shorts). Identify the playlist by playlistId or playlistTitle.",
    parameters: {
      type: "OBJECT",
      properties: {
        playlistId: {
          type: "STRING",
          description: "Exact YouTube playlist ID if already known.",
        },
        playlistTitle: {
          type: "STRING",
          description: "Playlist name (partial or exact match) when playlistId is not yet known.",
        },
      },
    },
  },
  {
    name: "search_youtube_music",
    description:
      "Search full-length songs, artists, or workout music mixes on YouTube Music (category Music, strictly excluding YouTube Shorts). Returns videoId, title, artist, and duration.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description: "Song title, artist name, genre, or mood to search on YouTube Music.",
        },
        limit: {
          type: "INTEGER",
          description: "Maximum number of tracks to return (default 8, range 1-15).",
        },
      },
      required: ["query"],
    },
  },
  {
    name: "play_youtube_music",
    description:
      "Control the Home Gym Hi-Fi Speaker in Cozy Desk to immediately play a YouTube Music song, playlist (including private playlists), search query, or liked music — or stop playback.",
    parameters: {
      type: "OBJECT",
      properties: {
        stop: {
          type: "BOOLEAN",
          description: "Set true to stop music playback on the speaker.",
        },
        source: {
          type: "STRING",
          description: "Use 'liked' to play the user's liked YouTube Music songs.",
        },
        playlistId: {
          type: "STRING",
          description: "Exact YouTube playlist ID to play.",
        },
        playlistTitle: {
          type: "STRING",
          description: "Name of one of the user's YouTube Music playlists to play.",
        },
        videoId: {
          type: "STRING",
          description: "Exact 11-character YouTube videoId of a song to play.",
        },
        query: {
          type: "STRING",
          description: "Song title, artist, or mood to search and play immediately.",
        },
        shuffle: {
          type: "BOOLEAN",
          description: "Set true to shuffle the playlist or queue order before playing.",
        },
      },
    },
  },
  {
    name: "create_youtube_music_playlist",
    description:
      "Create a real playlist on the user's YouTube Music account and optionally search and insert songs into it right away (strictly excluding YouTube Shorts). Can also immediately start playing the new playlist on the Cozy Desk speaker.",
    parameters: {
      type: "OBJECT",
      properties: {
        title: {
          type: "STRING",
          description: "Name of the new YouTube Music playlist.",
        },
        description: {
          type: "STRING",
          description: "Optional short description of the playlist.",
        },
        privacyStatus: {
          type: "STRING",
          description: "Privacy setting: 'private' (default), 'unlisted', or 'public'.",
        },
        songs: {
          type: "ARRAY",
          description:
            "Optional list of up to 12 songs to add immediately. Each item can specify a videoId or a search query like 'Artist - Song Title'.",
          items: {
            type: "OBJECT",
            properties: {
              videoId: {
                type: "STRING",
                description: "Known 11-character YouTube videoId (optional if query is given).",
              },
              query: {
                type: "STRING",
                description: "Song title and artist to search on YouTube Music.",
              },
            },
          },
        },
        playAfterCreate: {
          type: "BOOLEAN",
          description: "Set true if the user also wants to start playing the newly created playlist immediately.",
        },
      },
      required: ["title"],
    },
  },
  {
    name: "add_songs_to_youtube_music_playlist",
    description:
      "Add one or more songs (strictly excluding YouTube Shorts and skipping duplicates already in the playlist) into an existing YouTube Music playlist identified by playlistId or playlistTitle.",
    parameters: {
      type: "OBJECT",
      properties: {
        playlistId: {
          type: "STRING",
          description: "Exact YouTube playlist ID if already known.",
        },
        playlistTitle: {
          type: "STRING",
          description: "Name of the target YouTube Music playlist (partial or exact match).",
        },
        songs: {
          type: "ARRAY",
          description:
            "List of 1 to 12 songs to add. Each item can provide a known videoId or a search query such as 'Artist - Song Title'.",
          items: {
            type: "OBJECT",
            properties: {
              videoId: {
                type: "STRING",
                description: "Known 11-character YouTube videoId (optional if query is given).",
              },
              query: {
                type: "STRING",
                description: "Song title and artist to search on YouTube Music.",
              },
            },
          },
        },
        playAfterAdd: {
          type: "BOOLEAN",
          description: "Set true to immediately play the updated playlist on the Cozy Desk speaker.",
        },
      },
      required: ["songs"],
    },
  },
  {
    name: "list_drive_csv_files",
    description:
      "List .csv files (and Google Sheets spreadsheets) in the signed-in user's Google Drive so you can find a song list file before reading or importing it into a YouTube Music playlist.",
    parameters: {
      type: "OBJECT",
      properties: {
        query: {
          type: "STRING",
          description: "Optional filename keyword to filter CSV files (e.g. 'songs', 'workout', 'playlist').",
        },
      },
    },
  },
  {
    name: "import_songs_from_drive_csv_to_playlist",
    description:
      "Read a .csv song list (or Google Sheet) from the signed-in user's Google Drive, parse song titles/artists/YouTube links, and either preview them or directly create/add them to a YouTube Music playlist (strictly excluding YouTube Shorts and skipping duplicates). Supports batching large CSV files via startIndex and maxSongs.",
    parameters: {
      type: "OBJECT",
      properties: {
        fileId: {
          type: "STRING",
          description: "Exact Google Drive file ID if already known.",
        },
        fileName: {
          type: "STRING",
          description: "Name (or partial name) of the .csv file in Google Drive when fileId is not yet known.",
        },
        mode: {
          type: "STRING",
          description:
            "Action mode: 'preview' (just read and show parsed songs), 'add_to_existing' (add songs into an existing YouTube Music playlist), or 'create_new' (create a new YouTube Music playlist and insert the songs).",
        },
        playlistId: {
          type: "STRING",
          description: "Target existing YouTube Music playlist ID (for add_to_existing).",
        },
        playlistTitle: {
          type: "STRING",
          description: "Target existing playlist name OR new playlist name (for create_new).",
        },
        privacyStatus: {
          type: "STRING",
          description: "Privacy setting when creating a new playlist: 'private' (default), 'unlisted', or 'public'.",
        },
        startIndex: {
          type: "INTEGER",
          description: "1-based row index in the parsed song list to start from (default 1, useful for continuing large CSV imports).",
        },
        maxSongs: {
          type: "INTEGER",
          description: "Maximum songs to process in this batch (default 15, range 1-25).",
        },
        playAfterImport: {
          type: "BOOLEAN",
          description: "Set true to immediately start playing the playlist on the Cozy Desk speaker after importing.",
        },
      },
    },
  },
];

function decodeHtmlEntities(input) {
  return String(input || "")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function parseIsoDurationSeconds(iso) {
  if (typeof iso !== "string") return undefined;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return undefined;
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Number(match[3] ?? 0);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : undefined;
}

function formatDuration(iso) {
  const total = parseIsoDurationSeconds(iso);
  if (!total) return undefined;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

function pickThumb(thumbs, videoId) {
  return (
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.default?.url ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "")
  );
}

function isYouTubeShortVideo(item) {
  const isLive = item?.snippet?.liveBroadcastContent === "live";
  const durationSec = parseIsoDurationSeconds(item?.contentDetails?.duration);
  if (!isLive && durationSec !== undefined && durationSec < MIN_MUSIC_DURATION_SECONDS) {
    return true;
  }
  const title = item?.snippet?.title || "";
  const description = item?.snippet?.description || "";
  const tags = Array.isArray(item?.snippet?.tags) ? item.snippet.tags : [];
  if (YOUTUBE_SHORT_SIGNAL_RE.test(title) || YOUTUBE_SHORT_SIGNAL_RE.test(description)) {
    return true;
  }
  if (tags.some((t) => /^(?:shorts?|youtubeshorts?|ytshorts?)$/i.test(String(t || "").trim()))) {
    return true;
  }
  return false;
}

function isMusicTrackItem(item, strict) {
  if (isYouTubeShortVideo(item)) return false;
  const categoryId = item?.snippet?.categoryId;
  const channel = item?.snippet?.channelTitle || "";
  const title = item?.snippet?.title || "";
  if (categoryId === "10" || MUSIC_CHANNEL_RE.test(channel)) return true;
  if (strict) return false;
  return MUSIC_EXTENDED_CHANNEL_RE.test(channel) || MUSIC_TITLE_HINT_RE.test(title);
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function normalizeQueryText(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function escapeDriveQueryString(input) {
  return String(input || "")
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .trim()
    .slice(0, 120);
}

function extractYouTubeVideoIdFromText(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (/^[a-zA-Z0-9_-]{11}$/.test(value)) return value;
  if (!/youtu\.be|youtube\.com/i.test(value)) return "";
  try {
    const withProtocol = /^https?:\/\//i.test(value) ? value : `https://${value}`;
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase();
    if (host.includes("youtube.com") && /^\/shorts(?:\/|$)/i.test(url.pathname)) {
      return "";
    }
    if (host.includes("youtu.be")) {
      const seg = url.pathname.replace(/^\/+/, "").split("/")[0];
      return seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : "";
    }
    if (host.includes("youtube.com")) {
      const v = url.searchParams.get("v");
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const m = url.pathname.match(/^\/(?:embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (m?.[1]) return m[1];
    }
  } catch {
    return "";
  }
  return "";
}

function parseCsvRows(csvText) {
  const cleaned = String(csvText || "").replace(/^\uFEFF/, "");
  const firstLine = cleaned.split(/\r?\n/, 1)[0] || "";
  const delimiter = !firstLine.includes(",") && firstLine.includes(";") ? ";" : ",";

  const rows = [];
  let row = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\r") {
      if (cleaned[i + 1] === "\n") i += 1;
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

const CSV_TITLE_HEADER_RE =
  /^(?:track\s*name|song\s*name|song\s*title|track\s*title|song|track|title|name|ชื่อเพลง|เพลง)$/i;
const CSV_ARTIST_HEADER_RE =
  /^(?:artist\s*name(?:\(s\))?|artists?|singer|author|channel|performer|ศิลปิน|นักร้อง)$/i;
const CSV_URL_HEADER_RE =
  /^(?:youtube\s*(?:url|link|id)|video\s*id|videoid|url|link|ลิงก์|ลิ้งก์)$/i;
const CSV_GENERIC_HEADER_RE =
  /^(?:no\.?|#|index|id|album|duration|genre|playlist|notes?|ลำดับ|อัลบั้ม|แนวเพลง|หมายเหตุ)$/i;

function parseSongsFromCsvText(csvText) {
  const rows = parseCsvRows(csvText);
  if (rows.length === 0) return [];

  const firstRow = rows[0];
  let titleIdx = -1;
  let artistIdx = -1;
  let urlIdx = -1;
  let headerHits = 0;

  firstRow.forEach((rawCell, idx) => {
    const h = rawCell.replace(/\s+/g, " ").trim();
    if (titleIdx === -1 && CSV_TITLE_HEADER_RE.test(h)) {
      titleIdx = idx;
      headerHits += 1;
    } else if (artistIdx === -1 && CSV_ARTIST_HEADER_RE.test(h)) {
      artistIdx = idx;
      headerHits += 1;
    } else if (urlIdx === -1 && CSV_URL_HEADER_RE.test(h)) {
      urlIdx = idx;
      headerHits += 1;
    } else if (CSV_GENERIC_HEADER_RE.test(h)) {
      headerHits += 1;
    }
  });

  const hasHeader = titleIdx !== -1 || artistIdx !== -1 || urlIdx !== -1 || headerHits >= 2;
  const dataRows = hasHeader ? rows.slice(1) : rows;
  const parsed = [];
  const seenKey = new Set();

  for (const r of dataRows) {
    if (!Array.isArray(r) || r.length === 0) continue;

    // Detect YouTube videoId from explicit URL column or any cell that looks like a YouTube URL
    let videoId = urlIdx >= 0 ? extractYouTubeVideoIdFromText(r[urlIdx]) : "";
    if (!videoId) {
      for (const cell of r) {
        if (/youtu\.be|youtube\.com/i.test(cell)) {
          videoId = extractYouTubeVideoIdFromText(cell);
          if (videoId) break;
        }
      }
    }

    let title = "";
    let artist = "";
    if (titleIdx >= 0) {
      title = truncateSafeText(r[titleIdx] || "", 120);
      artist = artistIdx >= 0 ? truncateSafeText(r[artistIdx] || "", 80) : "";
    } else {
      // Headerless CSV: skip leading numeric index column (e.g., "1", "2")
      const nonEmpty = r
        .map((c) => c.trim())
        .filter((c) => c && !/youtu\.be|youtube\.com/i.test(c));
      const startCol = nonEmpty.length >= 2 && /^\d{1,4}\.?$/.test(nonEmpty[0]) ? 1 : 0;
      title = truncateSafeText(nonEmpty[startCol] || "", 120);
      artist = truncateSafeText(nonEmpty[startCol + 1] || "", 80);
    }

    const query = [title, artist].filter(Boolean).join(" - ").trim();
    if (!videoId && !query) continue;

    const dedupeKey = videoId ? `vid:${videoId}` : `q:${normalizeQueryText(query)}`;
    if (seenKey.has(dedupeKey)) continue;
    seenKey.add(dedupeKey);

    parsed.push({
      ...(videoId ? { videoId } : {}),
      ...(title ? { title } : {}),
      ...(artist ? { artist } : {}),
      ...(query ? { query } : {}),
    });

    if (parsed.length >= 300) break;
  }

  return parsed;
}

function createYouTubeMusicTools({
  resolveGoogleAccessToken,
  fetchImpl = fetch,
  onMutateCache,
  nowFn = Date.now,
} = {}) {
  async function ytRequest(path, accessToken, { method = "GET", body } = {}) {
    const headers = {
      Authorization: `Bearer ${accessToken}`,
      Accept: "application/json",
    };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetchImpl(`${YOUTUBE_API_BASE}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
    });

    if (!res.ok) {
      let reason = "";
      let message = "";
      try {
        const errJson = await res.json();
        reason = errJson?.error?.errors?.[0]?.reason || "";
        message = errJson?.error?.message || "";
      } catch {
        // Ignore non-JSON body
      }
      const err = new Error(`YouTube API ${res.status}`);
      err.status = res.status;
      err.reason = reason;
      err.apiMessage = message;
      if (
        res.status === 403 &&
        /insufficientPermissions|insufficient authentication scopes|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(
          `${reason} ${message}`
        )
      ) {
        err.code = "YOUTUBE_WRITE_SCOPE_MISSING";
      } else if (res.status === 403 && /quota/i.test(`${reason} ${message}`)) {
        err.code = "YOUTUBE_QUOTA_EXCEEDED";
      } else if (res.status === 401) {
        err.code = "YOUTUBE_AUTH_EXPIRED";
      }
      throw err;
    }

    return res.json();
  }

  function formatYouTubeToolError(err, requiresWrite = false) {
    if (err?.code === "YOUTUBE_WRITE_SCOPE_MISSING") {
      return {
        status: "scope_missing",
        message:
          "สิทธิ์ Google ที่เชื่อมต่อไว้ยังเป็นแบบอ่านอย่างเดียว จึงยังไม่สามารถสร้างหรือเพิ่มเพลงลงเพลย์ลิสต์ได้ กรุณากดออกจากระบบ Google ใน Cozy Desk แล้วกดเชื่อมต่อ Google ใหม่อีกครั้งเพื่ออนุญาตสิทธิ์จัดการเพลย์ลิสต์ YouTube Music ครับ",
      };
    }
    if (err?.code === "YOUTUBE_QUOTA_EXCEEDED") {
      return {
        status: "quota_exceeded",
        message: "โควต้า YouTube Data API วันนี้เต็มชั่วคราว กรุณาลองใหม่อีกครั้งภายหลังครับ",
      };
    }
    if (err?.code === "YOUTUBE_AUTH_EXPIRED" || err?.status === 401) {
      return {
        status: "not_connected",
        message:
          "สิทธิ์เชื่อมต่อ Google / YouTube Music หมดอายุ กรุณากดเชื่อมต่อบัญชี Google ใหม่อีกครั้งครับ",
      };
    }
    if (requiresWrite && err?.status === 403) {
      return {
        status: "scope_missing",
        message:
          "ยังไม่ได้รับสิทธิ์แก้ไขเพลย์ลิสต์ YouTube Music กรุณากดออกจากระบบ Google แล้วเชื่อมต่อใหม่อีกครั้งครับ",
      };
    }
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      return {
        status: "timeout",
        message: "การเชื่อมต่อ YouTube Music ใช้เวลานานเกินกำหนด กรุณาลองใหม่อีกครั้งครับ",
      };
    }
    return {
      status: "unavailable",
      message: "ไม่สามารถเชื่อมต่อข้อมูล YouTube Music ได้ชั่วคราว กรุณาลองใหม่อีกครั้งครับ",
    };
  }

  async function requireAccessToken(requiresWrite = false) {
    const token = await resolveGoogleAccessToken({ requiresWrite });
    if (!token) {
      return {
        ok: false,
        error: {
          status: "not_connected",
          message:
            "ยังไม่ได้เชื่อมต่อบัญชี Google / YouTube Music กรุณากดปุ่ม 'เชื่อมต่อ Google / YouTube Music' ที่ตู้ลำโพงหรือแถบ Google ใน Cozy Desk ก่อนครับ",
        },
      };
    }
    return { ok: true, token };
  }

  async function fetchVideoDetailsMap(accessToken, videoIds) {
    const unique = Array.from(new Set(videoIds)).filter((id) =>
      /^[a-zA-Z0-9_-]{11}$/.test(String(id || ""))
    );
    const map = new Map();
    if (unique.length === 0) return map;
    for (let i = 0; i < unique.length; i += 50) {
      const chunk = unique.slice(i, i + 50);
      const data = await ytRequest(
        `/videos?part=snippet,contentDetails&id=${encodeURIComponent(chunk.join(","))}`,
        accessToken
      );
      for (const item of Array.isArray(data?.items) ? data.items : []) {
        if (item?.id) map.set(item.id, item);
      }
    }
    return map;
  }

  async function fetchPlaylistsInternal(accessToken) {
    const data = await ytRequest(
      "/playlists?part=snippet,contentDetails,status&mine=true&maxResults=50",
      accessToken
    );
    return (Array.isArray(data?.items) ? data.items : [])
      .filter((item) => Boolean(item?.id))
      .map((item) => ({
        id: String(item.id),
        title: truncateSafeText(item.snippet?.title || "เพลย์ลิสต์", 120),
        itemCount: Number(item.contentDetails?.itemCount ?? 0),
        privacyStatus: truncateSafeText(item.status?.privacyStatus || "private", 24),
        thumbnailUrl: pickThumb(item.snippet?.thumbnails),
      }));
  }

  async function resolveUserPlaylist(accessToken, { playlistId, playlistTitle } = {}) {
    const playlists = await fetchPlaylistsInternal(accessToken);
    const safeId = typeof playlistId === "string" ? playlistId.trim() : "";
    if (safeId) {
      const byId = playlists.find((p) => p.id === safeId);
      if (byId) return { playlist: byId, playlists };
      // Allow direct ID even if >50 playlists
      return {
        playlist: {
          id: safeId,
          title: truncateSafeText(playlistTitle || "เพลย์ลิสต์ YouTube Music", 120),
          itemCount: 0,
          privacyStatus: "private",
          thumbnailUrl: "",
        },
        playlists,
      };
    }

    const queryTitle = normalizeQueryText(playlistTitle);
    if (!queryTitle) {
      return { playlist: null, playlists };
    }

    const exact = playlists.find((p) => normalizeQueryText(p.title) === queryTitle);
    if (exact) return { playlist: exact, playlists };

    const partial = playlists.find(
      (p) =>
        normalizeQueryText(p.title).includes(queryTitle) ||
        queryTitle.includes(normalizeQueryText(p.title))
    );
    return { playlist: partial || null, playlists };
  }

  async function fetchPlaylistTracksInternal(accessToken, playlistId) {
    const data = await ytRequest(
      `/playlistItems?part=snippet&playlistId=${encodeURIComponent(playlistId)}&maxResults=50`,
      accessToken
    );
    const rawItems = (Array.isArray(data?.items) ? data.items : [])
      .map((item) => {
        const videoId = item?.snippet?.resourceId?.videoId;
        const title = item?.snippet?.title;
        if (!videoId || !title || title === "Private video" || title === "Deleted video") {
          return null;
        }
        return {
          videoId: String(videoId),
          title: truncateSafeText(title, 140),
          artist: truncateSafeText(
            item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || "YouTube Music",
            80
          ),
          thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
        };
      })
      .filter(Boolean);

    if (rawItems.length === 0) return [];

    const detailsMap = await fetchVideoDetailsMap(
      accessToken,
      rawItems.map((i) => i.videoId)
    );

    const tracks = [];
    for (const item of rawItems) {
      const detail = detailsMap.get(item.videoId);
      if (detail) {
        if (!isMusicTrackItem(detail, false)) continue;
        const isLive = detail.snippet?.liveBroadcastContent === "live";
        tracks.push({
          videoId: item.videoId,
          title: item.title,
          artist: truncateSafeText(detail.snippet?.channelTitle || item.artist, 80),
          ...(isLive ? { isLive: true } : { duration: formatDuration(detail.contentDetails?.duration) }),
          thumbnailUrl: item.thumbnailUrl,
        });
      } else if (!YOUTUBE_SHORT_SIGNAL_RE.test(item.title)) {
        tracks.push(item);
      }
    }
    return tracks;
  }

  async function fetchLikedMusicInternal(accessToken, targetCount = 25) {
    const tracks = [];
    const seen = new Set();
    let pageToken;
    for (let page = 0; page < 4 && tracks.length < targetCount; page += 1) {
      const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : "";
      const data = await ytRequest(
        `/videos?part=snippet,contentDetails&myRating=like&maxResults=50${pageParam}`,
        accessToken
      );
      for (const item of Array.isArray(data?.items) ? data.items : []) {
        if (!item?.id || seen.has(item.id)) continue;
        if (!isMusicTrackItem(item, true)) continue;
        seen.add(item.id);
        const isLive = item.snippet?.liveBroadcastContent === "live";
        tracks.push({
          videoId: String(item.id),
          title: truncateSafeText(item.snippet?.title || "เพลงที่ถูกใจ", 140),
          artist: truncateSafeText(item.snippet?.channelTitle || "YouTube Music", 80),
          ...(isLive ? { isLive: true } : { duration: formatDuration(item.contentDetails?.duration) }),
          thumbnailUrl: pickThumb(item.snippet?.thumbnails, item.id),
        });
        if (tracks.length >= targetCount) break;
      }
      pageToken = data?.nextPageToken;
      if (!pageToken) break;
    }
    return tracks;
  }

  async function searchMusicInternal(accessToken, query, limit = 8) {
    const q = truncateSafeText(String(query || ""), 120);
    if (!q) return [];
    const clampedLimit = Math.max(1, Math.min(15, Math.floor(Number(limit) || 8)));
    const data = await ytRequest(
      `/search?part=snippet&type=video&videoCategoryId=10&maxResults=20&q=${encodeURIComponent(q)}`,
      accessToken
    );
    const raw = (Array.isArray(data?.items) ? data.items : [])
      .map((item) => {
        const videoId = item?.id?.videoId;
        if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null;
        return {
          videoId: String(videoId),
          title: truncateSafeText(decodeHtmlEntities(item.snippet?.title || "YouTube Music"), 140),
          artist: truncateSafeText(decodeHtmlEntities(item.snippet?.channelTitle || "YouTube Music"), 80),
          thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
        };
      })
      .filter(Boolean);

    if (raw.length === 0) return [];
    const detailsMap = await fetchVideoDetailsMap(
      accessToken,
      raw.map((r) => r.videoId)
    );

    const results = [];
    for (const item of raw) {
      const detail = detailsMap.get(item.videoId);
      if (detail) {
        if (isYouTubeShortVideo(detail)) continue;
        const isLive = detail.snippet?.liveBroadcastContent === "live";
        results.push({
          ...item,
          ...(isLive ? { isLive: true } : { duration: formatDuration(detail.contentDetails?.duration) }),
        });
      } else if (!YOUTUBE_SHORT_SIGNAL_RE.test(item.title)) {
        results.push(item);
      }
      if (results.length >= clampedLimit) break;
    }
    return results;
  }

  async function resolveSongEntries(accessToken, rawSongs, maxLimit = 12) {
    const clampedMax = Math.max(1, Math.min(25, Math.floor(Number(maxLimit) || 12)));
    const list = Array.isArray(rawSongs) ? rawSongs.slice(0, clampedMax) : [];
    const resolved = [];
    const failed = [];
    const seenIds = new Set();

    for (const entry of list) {
      if (!entry || typeof entry !== "object") continue;
      const directId =
        typeof entry.videoId === "string" && /^[a-zA-Z0-9_-]{11}$/.test(entry.videoId.trim())
          ? entry.videoId.trim()
          : "";
      const query = typeof entry.query === "string" ? entry.query.trim() : "";

      if (directId) {
        if (seenIds.has(directId)) continue;
        const detailsMap = await fetchVideoDetailsMap(accessToken, [directId]);
        const detail = detailsMap.get(directId);
        if (detail && isYouTubeShortVideo(detail)) {
          failed.push({ query: query || directId, reason: "ข้ามเนื่องจากเป็น YouTube Shorts" });
          continue;
        }
        seenIds.add(directId);
        resolved.push({
          videoId: directId,
          title: truncateSafeText(detail?.snippet?.title || query || directId, 140),
          artist: truncateSafeText(detail?.snippet?.channelTitle || "YouTube Music", 80),
          thumbnailUrl: pickThumb(detail?.snippet?.thumbnails, directId),
        });
        continue;
      }

      if (query) {
        const matches = await searchMusicInternal(accessToken, query, 3);
        const pick = matches.find((m) => !seenIds.has(m.videoId)) || matches[0];
        if (!pick) {
          failed.push({ query, reason: "ไม่พบเพลงเต็มบน YouTube Music" });
          continue;
        }
        if (seenIds.has(pick.videoId)) continue;
        seenIds.add(pick.videoId);
        resolved.push({
          videoId: pick.videoId,
          title: pick.title,
          artist: pick.artist,
          thumbnailUrl: pick.thumbnailUrl,
        });
      }
    }

    return { resolved, failed };
  }

  async function insertSongsIntoPlaylist(accessToken, playlistId, songsToInsert, existingIds = new Set()) {
    const added = [];
    const skippedDuplicates = [];
    const insertErrors = [];

    for (const song of songsToInsert) {
      if (existingIds.has(song.videoId)) {
        skippedDuplicates.push({ videoId: song.videoId, title: song.title, artist: song.artist });
        continue;
      }
      try {
        await ytRequest("/playlistItems?part=snippet", accessToken, {
          method: "POST",
          body: {
            snippet: {
              playlistId,
              resourceId: {
                kind: "youtube#video",
                videoId: song.videoId,
              },
            },
          },
        });
        existingIds.add(song.videoId);
        added.push(song);
      } catch (err) {
        // Propagate scope/auth/quota errors immediately instead of silently skipping
        if (
          err?.code === "YOUTUBE_WRITE_SCOPE_MISSING" ||
          err?.code === "YOUTUBE_AUTH_EXPIRED" ||
          err?.code === "YOUTUBE_QUOTA_EXCEEDED" ||
          err?.status === 401 ||
          err?.status === 403
        ) {
          throw err;
        }
        insertErrors.push({ title: song.title, reason: "เพิ่มเพลงนี้ไม่สำเร็จ" });
      }
    }

    return { added, skippedDuplicates, insertErrors };
  }

  function buildQueueTrackPayload({ id, title, artist, category, playlistId, queue, thumbnailUrl }) {
    const first = queue[0];
    return {
      id,
      title,
      artist,
      category,
      ...(playlistId ? { playlistId } : {}),
      videoId: first.videoId,
      thumbnailUrl: first.thumbnailUrl || thumbnailUrl || "",
      queueTracks: queue.map((q) => ({
        videoId: q.videoId,
        title: q.title,
        artist: q.artist,
        ...(q.thumbnailUrl ? { thumbnailUrl: q.thumbnailUrl } : {}),
      })),
      queueIndex: 0,
      syncedAt: nowFn(),
    };
  }

  // ---- Tool Handlers ----

  async function runGetLibrary(args = {}) {
    const auth = await requireAccessToken(false);
    if (!auth.ok) return auth.error;
    try {
      const includeLiked = args.includeLiked === true;
      const [playlists, likedSongs] = await Promise.all([
        fetchPlaylistsInternal(auth.token),
        includeLiked ? fetchLikedMusicInternal(auth.token, 20) : Promise.resolve(null),
      ]);
      return capSerializedPayload({
        status: "ok",
        totalPlaylists: playlists.length,
        playlists: playlists.map(({ id, title, itemCount, privacyStatus }) => ({
          id,
          title,
          itemCount,
          privacyStatus,
        })),
        ...(likedSongs
          ? {
              likedSongsCount: likedSongs.length,
              likedSongs: likedSongs.map(({ videoId, title, artist, duration }) => ({
                videoId,
                title,
                artist,
                ...(duration ? { duration } : {}),
              })),
            }
          : {}),
      });
    } catch (err) {
      return formatYouTubeToolError(err, false);
    }
  }

  async function runGetPlaylistTracks(args = {}) {
    const auth = await requireAccessToken(false);
    if (!auth.ok) return auth.error;
    try {
      const { playlist, playlists } = await resolveUserPlaylist(auth.token, args);
      if (!playlist) {
        return capSerializedPayload({
          status: "not_found",
          message: "ไม่พบเพลย์ลิสต์ที่ระบุในบัญชี YouTube Music ของคุณ",
          availablePlaylists: playlists.slice(0, 20).map((p) => ({ id: p.id, title: p.title, itemCount: p.itemCount })),
        });
      }
      const tracks = await fetchPlaylistTracksInternal(auth.token, playlist.id);
      return capSerializedPayload({
        status: "ok",
        playlist: {
          id: playlist.id,
          title: playlist.title,
          privacyStatus: playlist.privacyStatus,
        },
        totalSongs: tracks.length,
        tracks: tracks.map(({ videoId, title, artist, duration }) => ({
          videoId,
          title,
          artist,
          ...(duration ? { duration } : {}),
        })),
      });
    } catch (err) {
      return formatYouTubeToolError(err, false);
    }
  }

  async function runSearchMusic(args = {}) {
    const auth = await requireAccessToken(false);
    if (!auth.ok) return auth.error;
    const query = typeof args.query === "string" ? args.query.trim() : "";
    if (!query) {
      return { status: "invalid_args", message: "กรุณาระบุชื่อเพลง ศิลปิน หรือแนวเพลงที่ต้องการค้นหา" };
    }
    try {
      const results = await searchMusicInternal(auth.token, query, args.limit ?? 8);
      return capSerializedPayload({
        status: "ok",
        query,
        totalResults: results.length,
        tracks: results.map(({ videoId, title, artist, duration }) => ({
          videoId,
          title,
          artist,
          ...(duration ? { duration } : {}),
        })),
      });
    } catch (err) {
      return formatYouTubeToolError(err, false);
    }
  }

  async function runPlayMusic(args = {}) {
    if (args.stop === true) {
      return {
        status: "ok",
        action: "stopped",
        message: "หยุดเล่นเพลงบนตู้ลำโพงยิมเรียบร้อยแล้ว",
        _speakerAction: { type: "stop" },
      };
    }

    const auth = await requireAccessToken(false);
    if (!auth.ok) return auth.error;

    try {
      const shouldShuffle = args.shuffle === true;

      // Mode 1: Play user's liked songs
      if (String(args.source || "").toLowerCase() === "liked") {
        const liked = await fetchLikedMusicInternal(auth.token, 25);
        if (liked.length === 0) {
          return {
            status: "empty",
            message: "ยังไม่พบเพลงเต็มที่กดถูกใจบน YouTube Music ของคุณ",
          };
        }
        const queue = shouldShuffle ? shuffleArray(liked) : liked;
        const track = buildQueueTrackPayload({
          id: "ym-liked-ai",
          title: "เพลงที่ถูกใจ (YouTube Music)",
          artist: `ซิงก์จาก YouTube Music (${queue.length} เพลง)`,
          category: "เพลงที่ถูกใจ",
          queue,
        });
        return {
          status: "ok",
          action: "playing",
          playingTitle: queue[0].title,
          playingArtist: queue[0].artist,
          playlistTitle: track.title,
          queueLength: queue.length,
          shuffled: shouldShuffle,
          _speakerAction: { type: "play", track },
        };
      }

      // Mode 2: Play a playlist by ID or title
      if (args.playlistId || args.playlistTitle) {
        const { playlist, playlists } = await resolveUserPlaylist(auth.token, args);
        if (!playlist) {
          return capSerializedPayload({
            status: "not_found",
            message: "ไม่พบเพลย์ลิสต์ที่ระบุในบัญชี YouTube Music ของคุณ",
            availablePlaylists: playlists.slice(0, 15).map((p) => ({ id: p.id, title: p.title })),
          });
        }
        const tracks = await fetchPlaylistTracksInternal(auth.token, playlist.id);
        if (tracks.length === 0) {
          return {
            status: "empty",
            message: `เพลย์ลิสต์ "${playlist.title}" ยังไม่มีเพลงเต็มที่เล่นได้`,
          };
        }
        const queue = shouldShuffle ? shuffleArray(tracks) : tracks;
        const track = buildQueueTrackPayload({
          id: `ym-sync-${playlist.id}`,
          title: playlist.title,
          artist: `ซิงก์จาก YouTube Music (${queue.length} เพลง)`,
          category: "YouTube Music Sync",
          playlistId: playlist.id,
          queue,
          thumbnailUrl: playlist.thumbnailUrl,
        });
        return {
          status: "ok",
          action: "playing",
          playlistId: playlist.id,
          playlistTitle: playlist.title,
          playingTitle: queue[0].title,
          playingArtist: queue[0].artist,
          queueLength: queue.length,
          shuffled: shouldShuffle,
          _speakerAction: { type: "play", track },
        };
      }

      // Mode 3: Play a specific videoId
      const safeVideoId =
        typeof args.videoId === "string" && /^[a-zA-Z0-9_-]{11}$/.test(args.videoId.trim())
          ? args.videoId.trim()
          : "";
      if (safeVideoId) {
        const detailsMap = await fetchVideoDetailsMap(auth.token, [safeVideoId]);
        const detail = detailsMap.get(safeVideoId);
        if (detail && isYouTubeShortVideo(detail)) {
          return {
            status: "rejected_short",
            message: "รายการนี้เป็น YouTube Shorts ซึ่งตู้ลำโพงกรองออกเพื่อเล่นเฉพาะเพลงเต็มครับ",
          };
        }
        const entry = {
          videoId: safeVideoId,
          title: truncateSafeText(detail?.snippet?.title || "YouTube Music", 140),
          artist: truncateSafeText(detail?.snippet?.channelTitle || "YouTube Music", 80),
          thumbnailUrl: pickThumb(detail?.snippet?.thumbnails, safeVideoId),
        };
        const track = buildQueueTrackPayload({
          id: `ym-ai-${safeVideoId}`,
          title: entry.title,
          artist: entry.artist,
          category: "YouTube Music AI",
          queue: [entry],
          thumbnailUrl: entry.thumbnailUrl,
        });
        return {
          status: "ok",
          action: "playing",
          playingTitle: entry.title,
          playingArtist: entry.artist,
          queueLength: 1,
          _speakerAction: { type: "play", track },
        };
      }

      // Mode 4: Search query and play immediately
      const query = typeof args.query === "string" ? args.query.trim() : "";
      if (!query) {
        return {
          status: "invalid_args",
          message: "กรุณาระบุชื่อเพลง ชื่อเพลย์ลิสต์ หรือแนวเพลงที่ต้องการเปิดครับ",
        };
      }
      const matches = await searchMusicInternal(auth.token, query, 8);
      if (matches.length === 0) {
        return {
          status: "not_found",
          message: `ไม่พบเพลงเต็มสำหรับ "${query}" บน YouTube Music`,
        };
      }
      const queue = shouldShuffle ? shuffleArray(matches) : matches;
      const track = buildQueueTrackPayload({
        id: `ym-ai-search-${queue[0].videoId}`,
        title: queue[0].title,
        artist: queue[0].artist,
        category: "YouTube Music AI",
        queue,
        thumbnailUrl: queue[0].thumbnailUrl,
      });
      return {
        status: "ok",
        action: "playing",
        query,
        playingTitle: queue[0].title,
        playingArtist: queue[0].artist,
        queueLength: queue.length,
        upcomingTitles: queue.slice(1, 5).map((q) => `${q.title} — ${q.artist}`),
        _speakerAction: { type: "play", track },
      };
    } catch (err) {
      return formatYouTubeToolError(err, false);
    }
  }

  async function runCreatePlaylist(args = {}) {
    const auth = await requireAccessToken(true);
    if (!auth.ok) return auth.error;

    const title = truncateSafeText(String(args.title || ""), 120);
    if (!title) {
      return { status: "invalid_args", message: "กรุณาระบุชื่อเพลย์ลิสต์ที่ต้องการสร้างครับ" };
    }
    const description = truncateSafeText(String(args.description || ""), 400);
    const rawPrivacy = String(args.privacyStatus || "private").toLowerCase();
    const privacyStatus = ["private", "unlisted", "public"].includes(rawPrivacy)
      ? rawPrivacy
      : "private";

    try {
      const created = await ytRequest("/playlists?part=snippet,status", auth.token, {
        method: "POST",
        body: {
          snippet: {
            title,
            ...(description ? { description } : {}),
          },
          status: {
            privacyStatus,
          },
        },
      });

      const playlistId = String(created?.id || "");
      if (!playlistId) {
        return { status: "unavailable", message: "สร้างเพลย์ลิสต์ไม่สำเร็จ (ไม่ได้รับรหัสเพลย์ลิสต์)" };
      }

      let addedSongs = [];
      let failedSongs = [];
      if (Array.isArray(args.songs) && args.songs.length > 0) {
        const { resolved, failed } = await resolveSongEntries(auth.token, args.songs);
        const inserted = await insertSongsIntoPlaylist(auth.token, playlistId, resolved, new Set());
        addedSongs = inserted.added;
        failedSongs = [...failed, ...inserted.insertErrors];
      }

      onMutateCache?.();

      let speakerAction = { type: "playlist_updated", playlistId, playlistTitle: title };
      if (args.playAfterCreate === true && addedSongs.length > 0) {
        const track = buildQueueTrackPayload({
          id: `ym-sync-${playlistId}`,
          title,
          artist: `ซิงก์จาก YouTube Music (${addedSongs.length} เพลง)`,
          category: "YouTube Music Sync",
          playlistId,
          queue: addedSongs,
          thumbnailUrl: addedSongs[0]?.thumbnailUrl || "",
        });
        speakerAction = { type: "play", track, playlistUpdated: true };
      }

      return capSerializedPayload({
        status: "ok",
        playlist: {
          id: playlistId,
          title,
          privacyStatus,
          url: `https://music.youtube.com/playlist?list=${playlistId}`,
        },
        addedCount: addedSongs.length,
        addedSongs: addedSongs.map(({ videoId, title: t, artist }) => ({ videoId, title: t, artist })),
        ...(failedSongs.length > 0 ? { failedSongs } : {}),
        startedPlayback: args.playAfterCreate === true && addedSongs.length > 0,
        _speakerAction: speakerAction,
      });
    } catch (err) {
      return formatYouTubeToolError(err, true);
    }
  }

  async function runAddSongsToPlaylist(args = {}) {
    const auth = await requireAccessToken(true);
    if (!auth.ok) return auth.error;

    if (!Array.isArray(args.songs) || args.songs.length === 0) {
      return { status: "invalid_args", message: "กรุณาระบุเพลงอย่างน้อย 1 เพลงที่จะเพิ่มลงเพลย์ลิสต์ครับ" };
    }

    try {
      const { playlist, playlists } = await resolveUserPlaylist(auth.token, args);
      if (!playlist) {
        return capSerializedPayload({
          status: "not_found",
          message: "ไม่พบเพลย์ลิสต์ปลายทางในบัญชี YouTube Music ของคุณ",
          availablePlaylists: playlists.slice(0, 15).map((p) => ({ id: p.id, title: p.title })),
        });
      }

      const [existingTracks, { resolved, failed }] = await Promise.all([
        fetchPlaylistTracksInternal(auth.token, playlist.id),
        resolveSongEntries(auth.token, args.songs),
      ]);

      const existingIds = new Set(existingTracks.map((t) => t.videoId));
      const { added, skippedDuplicates, insertErrors } = await insertSongsIntoPlaylist(
        auth.token,
        playlist.id,
        resolved,
        existingIds
      );

      onMutateCache?.();

      let speakerAction = {
        type: "playlist_updated",
        playlistId: playlist.id,
        playlistTitle: playlist.title,
      };

      if (args.playAfterAdd === true) {
        const combinedQueue = [...existingTracks, ...added];
        if (combinedQueue.length > 0) {
          const track = buildQueueTrackPayload({
            id: `ym-sync-${playlist.id}`,
            title: playlist.title,
            artist: `ซิงก์จาก YouTube Music (${combinedQueue.length} เพลง)`,
            category: "YouTube Music Sync",
            playlistId: playlist.id,
            queue: combinedQueue,
            thumbnailUrl: playlist.thumbnailUrl || combinedQueue[0]?.thumbnailUrl || "",
          });
          speakerAction = { type: "play", track, playlistUpdated: true };
        }
      }

      return capSerializedPayload({
        status: "ok",
        playlist: {
          id: playlist.id,
          title: playlist.title,
          url: `https://music.youtube.com/playlist?list=${playlist.id}`,
        },
        addedCount: added.length,
        addedSongs: added.map(({ videoId, title, artist }) => ({ videoId, title, artist })),
        ...(skippedDuplicates.length > 0
          ? { skippedDuplicates: skippedDuplicates.map((s) => s.title) }
          : {}),
        ...(failed.length + insertErrors.length > 0
          ? { failedSongs: [...failed, ...insertErrors] }
          : {}),
        startedPlayback: args.playAfterAdd === true && existingTracks.length + added.length > 0,
        _speakerAction: speakerAction,
      });
    } catch (err) {
      return formatYouTubeToolError(err, true);
    }
  }

  async function driveRequestJson(path, accessToken) {
    const res = await fetchImpl(`${GOOGLE_DRIVE_API_BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
    });
    if (!res.ok) {
      const err = new Error(`Google Drive API ${res.status}`);
      err.status = res.status;
      if (res.status === 401) err.code = "YOUTUBE_AUTH_EXPIRED";
      if (res.status === 403) err.code = "DRIVE_SCOPE_MISSING";
      throw err;
    }
    return res.json();
  }

  async function driveRequestText(path, accessToken) {
    const res = await fetchImpl(`${GOOGLE_DRIVE_API_BASE}${path}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal: AbortSignal.timeout(TOOL_TIMEOUT_MS),
    });
    if (!res.ok) {
      const err = new Error(`Google Drive Download ${res.status}`);
      err.status = res.status;
      if (res.status === 401) err.code = "YOUTUBE_AUTH_EXPIRED";
      if (res.status === 403) err.code = "DRIVE_SCOPE_MISSING";
      throw err;
    }
    const text = await res.text();
    if (Buffer.byteLength(text, "utf8") > MAX_DRIVE_CSV_BYTES) {
      const err = new Error("CSV_TOO_LARGE");
      err.code = "CSV_TOO_LARGE";
      throw err;
    }
    return text;
  }

  async function listDriveCsvFilesInternal(accessToken, queryText = "") {
    const escaped = escapeDriveQueryString(queryText);
    const clauses = [
      "trashed = false",
      "(mimeType = 'text/csv' or mimeType = 'application/vnd.ms-excel' or mimeType = 'application/vnd.google-apps.spreadsheet' or name contains '.csv')",
    ];
    if (escaped) {
      clauses.push(`name contains '${escaped}'`);
    }
    const params = new URLSearchParams({
      q: clauses.join(" and "),
      fields: "files(id,name,mimeType,size,modifiedTime)",
      orderBy: "modifiedTime desc",
      pageSize: "20",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    const data = await driveRequestJson(`/files?${params.toString()}`, accessToken);
    return (Array.isArray(data?.files) ? data.files : [])
      .filter((f) => Boolean(f?.id && f?.name))
      .map((f) => ({
        fileId: String(f.id),
        name: truncateSafeText(String(f.name), 140),
        mimeType: truncateSafeText(String(f.mimeType || ""), 80),
        sizeBytes: Number.isFinite(Number(f.size)) ? Number(f.size) : null,
        modifiedTime: typeof f.modifiedTime === "string" ? f.modifiedTime : null,
      }));
  }

  async function runListDriveCsvFiles(args = {}) {
    const auth = await requireAccessToken(false);
    if (!auth.ok) return auth.error;
    try {
      const files = await listDriveCsvFilesInternal(
        auth.token,
        typeof args.query === "string" ? args.query : ""
      );
      return capSerializedPayload({
        status: "ok",
        totalFiles: files.length,
        files,
      });
    } catch (err) {
      if (err?.code === "DRIVE_SCOPE_MISSING") {
        return {
          status: "scope_missing",
          message:
            "บัญชี Google ที่เชื่อมต่อยังไม่มีสิทธิ์อ่านไฟล์ใน Google Drive กรุณากดออกจากระบบ Google แล้วเชื่อมต่อใหม่อีกครั้งครับ",
        };
      }
      return formatYouTubeToolError(err, false);
    }
  }

  async function runImportDriveCsvToPlaylist(args = {}) {
    const rawMode = String(args.mode || "").toLowerCase().trim();
    const effectiveMode =
      rawMode === "preview" || rawMode === "add_to_existing" || rawMode === "create_new"
        ? rawMode
        : args.playlistId || args.playlistTitle
          ? "add_to_existing"
          : "preview";

    const requiresWrite = effectiveMode === "add_to_existing" || effectiveMode === "create_new";
    const auth = await requireAccessToken(requiresWrite);
    if (!auth.ok) return auth.error;

    try {
      let targetFile = null;
      const safeFileId =
        typeof args.fileId === "string" && /^[a-zA-Z0-9_-]{8,128}$/.test(args.fileId.trim())
          ? args.fileId.trim()
          : "";

      if (safeFileId) {
        const meta = await driveRequestJson(
          `/files/${encodeURIComponent(safeFileId)}?fields=id,name,mimeType,size&supportsAllDrives=true`,
          auth.token
        );
        targetFile = {
          fileId: String(meta.id || safeFileId),
          name: truncateSafeText(String(meta.name || "songs.csv"), 140),
          mimeType: String(meta.mimeType || "text/csv"),
          sizeBytes: Number.isFinite(Number(meta.size)) ? Number(meta.size) : null,
        };
      } else {
        const nameHint = typeof args.fileName === "string" ? args.fileName.trim() : "";
        let candidates = await listDriveCsvFilesInternal(auth.token, nameHint);
        if (candidates.length === 0 && nameHint) {
          // Retry listing all CSV files to do fuzzy matching locally
          const allCsvs = await listDriveCsvFilesInternal(auth.token, "");
          const norm = normalizeQueryText(nameHint.replace(/\.csv$/i, ""));
          const matched = allCsvs.find((f) => normalizeQueryText(f.name).includes(norm));
          if (matched) {
            candidates = [matched];
          } else {
            return capSerializedPayload({
              status: "not_found",
              message: `ไม่พบไฟล์ชื่อ "${nameHint}" ใน Google Drive ของคุณ`,
              availableFiles: allCsvs.slice(0, 15).map((f) => ({ fileId: f.fileId, name: f.name })),
            });
          }
        }
        if (candidates.length === 0) {
          return {
            status: "not_found",
            message: "ไม่พบไฟล์ .csv หรือ Google Sheets ใน Google Drive ของคุณ",
          };
        }
        // Prefer exact match if fileName provided, otherwise most recently modified CSV
        if (nameHint) {
          const norm = normalizeQueryText(nameHint);
          targetFile =
            candidates.find((f) => normalizeQueryText(f.name) === norm) ||
            candidates.find((f) => normalizeQueryText(f.name).includes(norm.replace(/\.csv$/i, ""))) ||
            candidates[0];
        } else {
          targetFile = candidates[0];
        }
      }

      if (targetFile.sizeBytes !== null && targetFile.sizeBytes > MAX_DRIVE_CSV_BYTES) {
        return {
          status: "file_too_large",
          message: `ไฟล์ "${targetFile.name}" มีขนาดใหญ่เกิน 2 MB กรุณาแบ่งไฟล์ให้เล็กลงก่อนครับ`,
        };
      }

      const isGoogleSheet = targetFile.mimeType === "application/vnd.google-apps.spreadsheet";
      const csvText = isGoogleSheet
        ? await driveRequestText(
            `/files/${encodeURIComponent(targetFile.fileId)}/export?mimeType=text%2Fcsv`,
            auth.token
          )
        : await driveRequestText(
            `/files/${encodeURIComponent(targetFile.fileId)}?alt=media&supportsAllDrives=true`,
            auth.token
          );

      const parsedSongs = parseSongsFromCsvText(csvText);
      if (parsedSongs.length === 0) {
        return {
          status: "empty",
          file: { fileId: targetFile.fileId, name: targetFile.name },
          message: `ไม่พบรายชื่อเพลงในไฟล์ "${targetFile.name}" กรุณาตรวจสอบว่ามีคอลัมน์ชื่อเพลง/ศิลปินหรือลิงก์ YouTube อยู่ในไฟล์`,
        };
      }

      const startIndex = Math.max(1, Math.floor(Number(args.startIndex) || 1));
      const maxSongs = Math.max(1, Math.min(25, Math.floor(Number(args.maxSongs) || 15)));
      const batch = parsedSongs.slice(startIndex - 1, startIndex - 1 + maxSongs);
      const hasMore = startIndex - 1 + batch.length < parsedSongs.length;
      const nextStartIndex = hasMore ? startIndex + batch.length : null;

      if (effectiveMode === "preview") {
        return capSerializedPayload({
          status: "ok",
          mode: "preview",
          file: { fileId: targetFile.fileId, name: targetFile.name },
          totalSongsInCsv: parsedSongs.length,
          startIndex,
          returnedCount: batch.length,
          hasMore,
          ...(nextStartIndex ? { nextStartIndex } : {}),
          songs: batch.map((s, idx) => ({
            index: startIndex + idx,
            ...(s.title ? { title: s.title } : {}),
            ...(s.artist ? { artist: s.artist } : {}),
            ...(s.videoId ? { videoId: s.videoId } : {}),
            ...(s.query ? { query: s.query } : {}),
          })),
        });
      }

      let targetPlaylist = null;
      let existingTracks = [];

      if (effectiveMode === "create_new") {
        const newTitle = truncateSafeText(
          String(args.playlistTitle || targetFile.name.replace(/\.csv$/i, "") || "CSV Music Playlist"),
          120
        );
        const rawPrivacy = String(args.privacyStatus || "private").toLowerCase();
        const privacyStatus = ["private", "unlisted", "public"].includes(rawPrivacy)
          ? rawPrivacy
          : "private";

        const created = await ytRequest("/playlists?part=snippet,status", auth.token, {
          method: "POST",
          body: {
            snippet: {
              title: newTitle,
              description: `Imported from Google Drive CSV: ${targetFile.name}`,
            },
            status: { privacyStatus },
          },
        });
        const newId = String(created?.id || "");
        if (!newId) {
          return { status: "unavailable", message: "สร้างเพลย์ลิสต์ใหม่ไม่สำเร็จ" };
        }
        targetPlaylist = {
          id: newId,
          title: newTitle,
          privacyStatus,
          thumbnailUrl: "",
        };
      } else {
        const { playlist, playlists } = await resolveUserPlaylist(auth.token, {
          playlistId: args.playlistId,
          playlistTitle: args.playlistTitle,
        });
        if (!playlist) {
          return capSerializedPayload({
            status: "not_found",
            message:
              "ไม่พบเพลย์ลิสต์ปลายทางในบัญชี YouTube Music ของคุณ (สามารถสั่งให้สร้างเพลย์ลิสต์ใหม่จากไฟล์นี้ได้เลย)",
            file: { fileId: targetFile.fileId, name: targetFile.name },
            totalSongsInCsv: parsedSongs.length,
            availablePlaylists: playlists.slice(0, 15).map((p) => ({ id: p.id, title: p.title })),
          });
        }
        targetPlaylist = playlist;
        existingTracks = await fetchPlaylistTracksInternal(auth.token, playlist.id);
      }

      const { resolved, failed } = await resolveSongEntries(auth.token, batch, maxSongs);
      const existingIds = new Set(existingTracks.map((t) => t.videoId));
      const { added, skippedDuplicates, insertErrors } = await insertSongsIntoPlaylist(
        auth.token,
        targetPlaylist.id,
        resolved,
        existingIds
      );

      onMutateCache?.();

      let speakerAction = {
        type: "playlist_updated",
        playlistId: targetPlaylist.id,
        playlistTitle: targetPlaylist.title,
      };
      const combinedQueue = [...existingTracks, ...added];
      if (args.playAfterImport === true && combinedQueue.length > 0) {
        const track = buildQueueTrackPayload({
          id: `ym-sync-${targetPlaylist.id}`,
          title: targetPlaylist.title,
          artist: `ซิงก์จาก YouTube Music (${combinedQueue.length} เพลง)`,
          category: "YouTube Music Sync",
          playlistId: targetPlaylist.id,
          queue: combinedQueue,
          thumbnailUrl: targetPlaylist.thumbnailUrl || combinedQueue[0]?.thumbnailUrl || "",
        });
        speakerAction = { type: "play", track, playlistUpdated: true };
      }

      return capSerializedPayload({
        status: "ok",
        mode: effectiveMode,
        file: { fileId: targetFile.fileId, name: targetFile.name },
        playlist: {
          id: targetPlaylist.id,
          title: targetPlaylist.title,
          url: `https://music.youtube.com/playlist?list=${targetPlaylist.id}`,
        },
        totalSongsInCsv: parsedSongs.length,
        batchRange: `${startIndex}-${startIndex + batch.length - 1}`,
        hasMore,
        ...(nextStartIndex ? { nextStartIndex } : {}),
        addedCount: added.length,
        addedSongs: added.map(({ videoId, title, artist }) => ({ videoId, title, artist })),
        ...(skippedDuplicates.length > 0
          ? { skippedDuplicates: skippedDuplicates.map((s) => s.title) }
          : {}),
        ...(failed.length + insertErrors.length > 0
          ? { failedSongs: [...failed, ...insertErrors] }
          : {}),
        startedPlayback: args.playAfterImport === true && combinedQueue.length > 0,
        _speakerAction: speakerAction,
      });
    } catch (err) {
      if (err?.code === "DRIVE_SCOPE_MISSING") {
        return {
          status: "scope_missing",
          message:
            "บัญชี Google ที่เชื่อมต่อยังไม่มีสิทธิ์อ่านไฟล์ใน Google Drive กรุณากดออกจากระบบ Google แล้วเชื่อมต่อใหม่อีกครั้งครับ",
        };
      }
      if (err?.code === "CSV_TOO_LARGE") {
        return {
          status: "file_too_large",
          message: "ไฟล์ .csv มีขนาดใหญ่เกิน 2 MB กรุณาแบ่งไฟล์ให้เล็กลงก่อนครับ",
        };
      }
      return formatYouTubeToolError(err, requiresWrite);
    }
  }

  return {
    get_youtube_music_library: runGetLibrary,
    get_youtube_music_playlist_tracks: runGetPlaylistTracks,
    search_youtube_music: runSearchMusic,
    play_youtube_music: runPlayMusic,
    create_youtube_music_playlist: runCreatePlaylist,
    add_songs_to_youtube_music_playlist: runAddSongsToPlaylist,
    list_drive_csv_files: runListDriveCsvFiles,
    import_songs_from_drive_csv_to_playlist: runImportDriveCsvToPlaylist,
  };
}

module.exports = {
  YOUTUBE_MUSIC_TOOL_DECLARATIONS,
  YOUTUBE_MUSIC_TOOL_STATUS_LABELS,
  parseCsvRows,
  parseSongsFromCsvText,
  createYouTubeMusicTools,
};
