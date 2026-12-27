const { truncateSafeText, capSerializedPayload } = require("./mina-tool-security.js");
const {
  GOOGLE_DRIVE_API_BASE,
  TOOL_TIMEOUT_MS,
  MAX_DRIVE_CSV_BYTES,
  normalizeQueryText,
  escapeDriveQueryString,
  parseSongsFromCsvText,
} = require("./mina-youtube-music-helpers.js");

function createDriveCsvMusicHandlers({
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
}) {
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
    runListDriveCsvFiles,
    runImportDriveCsvToPlaylist,
  };
}

module.exports = { createDriveCsvMusicHandlers };
