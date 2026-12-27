const { truncateSafeText, capSerializedPayload } = require("./mina-tool-security.js");
const {
  YOUTUBE_API_BASE,
  TOOL_TIMEOUT_MS,
  YOUTUBE_SHORT_SIGNAL_RE,
  YOUTUBE_MUSIC_TOOL_STATUS_LABELS,
  YOUTUBE_MUSIC_TOOL_DECLARATIONS,
  decodeHtmlEntities,
  formatDuration,
  pickThumb,
  isYouTubeShortVideo,
  isMusicTrackItem,
  shuffleArray,
  normalizeQueryText,
  parseCsvRows,
  parseSongsFromCsvText,
} = require("./mina-youtube-music-helpers.js");
const { createDriveCsvMusicHandlers } = require("./mina-youtube-music-drive.js");
const { createPlaylistMutationHandlers } = require("./mina-youtube-music-playlists.js");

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

  const { runCreatePlaylist, runAddSongsToPlaylist } = createPlaylistMutationHandlers({
    requireAccessToken,
    ytRequest,
    resolveUserPlaylist,
    fetchPlaylistTracksInternal,
    resolveSongEntries,
    insertSongsIntoPlaylist,
    buildQueueTrackPayload,
    formatYouTubeToolError,
    onMutateCache,
  });

  const { runListDriveCsvFiles, runImportDriveCsvToPlaylist } = createDriveCsvMusicHandlers({
    fetchImpl,
    requireAccessToken,
    formatYouTubeToolError,
    ytRequest,
    resolveUserPlaylist,
    fetchPlaylistTracksInternal,
    resolveSongEntries,
    insertSongsIntoPlaylist,
    buildQueueTrackPayload,
    onMutateCache,
  });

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
