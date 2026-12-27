const { truncateSafeText, capSerializedPayload } = require("./mina-tool-security.js");

function createPlaylistMutationHandlers({
  requireAccessToken,
  ytRequest,
  resolveUserPlaylist,
  fetchPlaylistTracksInternal,
  resolveSongEntries,
  insertSongsIntoPlaylist,
  buildQueueTrackPayload,
  formatYouTubeToolError,
  onMutateCache,
}) {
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

  return {
    runCreatePlaylist,
    runAddSongsToPlaylist,
  };
}

module.exports = { createPlaylistMutationHandlers };
