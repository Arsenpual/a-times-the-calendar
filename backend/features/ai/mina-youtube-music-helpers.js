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

module.exports = {
  YOUTUBE_API_BASE,
  GOOGLE_DRIVE_API_BASE,
  TOOL_TIMEOUT_MS,
  MAX_DRIVE_CSV_BYTES,
  YOUTUBE_SHORT_SIGNAL_RE,
  YOUTUBE_MUSIC_TOOL_STATUS_LABELS,
  YOUTUBE_MUSIC_TOOL_DECLARATIONS,
  decodeHtmlEntities,
  parseIsoDurationSeconds,
  formatDuration,
  pickThumb,
  isYouTubeShortVideo,
  isMusicTrackItem,
  shuffleArray,
  normalizeQueryText,
  escapeDriveQueryString,
  extractYouTubeVideoIdFromText,
  parseCsvRows,
  parseSongsFromCsvText,
};
