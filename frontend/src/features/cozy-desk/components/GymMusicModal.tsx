import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  GymMusicQueueEntry,
  GymMusicTrack,
  YouTubePlaylist,
} from '../types/game';
import {
  fetchLikedMusic,
  fetchMyPlaylists,
  fetchPlaylistMusic,
  searchYouTubeMusic,
  YouTubeApiError,
} from '../api/youtubeApi';
import { cozyApiFetch } from '../../../domains/ai/cozyApi';
import { soundEngine } from '../lib/sound';
import {
  AUTO_SYNC_MIN_INTERVAL_MS,
  loadPinnedPlaylist,
  parseGoogleMusicInput,
  savePinnedPlaylist,
  shuffleArray,
  tvItemToQueueEntry,
  tvItemToTrack,
  type MusicTabId,
} from '../lib/gymMusicHelpers';
import { GymMusicHeader, GymMusicPlayerStage } from './GymMusicPlayerStage';
import { GymMusicLibraryTabs } from './GymMusicLibraryTabs';

export interface GymMusicModalProps {
  isOpen: boolean;
  tracks: GymMusicTrack[];
  activeTrack: GymMusicTrack | null;
  playlistSyncNonce?: number;
  googleUser: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onTokenExpired: () => void;
  onSelectTrack: (track: GymMusicTrack) => void;
  onStopPlayback: () => void;
  onAddCustomTrack: (track: {
    title: string;
    artist: string;
    videoId?: string;
    playlistId?: string;
  }) => void;
  onDeleteCustomTrack: (id: string) => void;
  onMinimize: () => void;
  onClose: () => void;
}


export function GymMusicModal({
  isOpen,
  tracks,
  activeTrack,
  playlistSyncNonce = 0,
  googleUser,
  accessToken,
  isSigningIn,
  authError,
  onGoogleSignIn,
  onGoogleSignOut,
  onTokenExpired,
  onSelectTrack,
  onStopPlayback,
  onAddCustomTrack,
  onDeleteCustomTrack,
  onMinimize,
  onClose,
}: GymMusicModalProps) {
  const isConnected = Boolean(googleUser && accessToken);
  const [activeTab, setActiveTab] = useState<MusicTabId>(isConnected ? 'playlists' : 'gym_mix');
  const [selectedCategory, setSelectedCategory] = useState<string>('ทั้งหมด');

  // Paste music.youtube.com / youtube.com URL form
  const [urlInput, setUrlInput] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [isAddingUrl, setIsAddingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  // Connected Google / YouTube Music library & sync state
  const [playlists, setPlaylists] = useState<YouTubePlaylist[] | null>(null);
  const [selectedPlaylist, setSelectedPlaylist] = useState<YouTubePlaylist | null>(null);
  const [playlistTracks, setPlaylistTracks] = useState<GymMusicTrack[]>([]);
  const [likedTracks, setLikedTracks] = useState<GymMusicTrack[] | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<GymMusicTrack[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [isLoadingLibrary, setIsLoadingLibrary] = useState(false);
  const [syncingPlaylistId, setSyncingPlaylistId] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [pinnedPlaylist, setPinnedPlaylist] = useState<YouTubePlaylist | null>(() =>
    loadPinnedPlaylist()
  );

  const lastSyncAtRef = useRef<number>(0);
  const wasConnectedRef = useRef<boolean>(isConnected);

  const categories = useMemo(() => {
    const set = new Set<string>(['ทั้งหมด']);
    for (const t of tracks) {
      set.add(t.category);
    }
    return Array.from(set);
  }, [tracks]);

  const filteredLocalTracks = useMemo(() => {
    if (selectedCategory === 'ทั้งหมด') return tracks;
    return tracks.filter((t) => t.category === selectedCategory);
  }, [selectedCategory, tracks]);

  const activeQueue = activeTrack?.queueTracks ?? null;
  const activeQueueIndex = activeQueue
    ? Math.max(0, Math.min(activeTrack?.queueIndex ?? 0, activeQueue.length - 1))
    : 0;
  const activeQueueEntry = activeQueue?.[activeQueueIndex] ?? null;
  const activeVideoId = activeQueueEntry?.videoId ?? activeTrack?.videoId ?? '';

  // Auto-switch to synced playlists tab right after signing in; reset cache on sign-out
  useEffect(() => {
    if (!wasConnectedRef.current && isConnected) {
      setActiveTab('playlists');
    }
    if (!isConnected) {
      setPlaylists(null);
      setSelectedPlaylist(null);
      setPlaylistTracks([]);
      setLikedTracks(null);
      setSearchResults([]);
      setHasSearched(false);
      setLastSyncedAt(null);
      lastSyncAtRef.current = 0;
      setLibraryError(null);
    }
    wasConnectedRef.current = isConnected;
  }, [isConnected]);

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof YouTubeApiError && err.status === 401) {
        onTokenExpired();
      }
      setLibraryError(
        err instanceof Error ? err.message : 'ไม่สามารถโหลดข้อมูล YouTube Music ได้ในขณะนี้'
      );
    },
    [onTokenExpired]
  );

  const loadPlaylists = useCallback(
    async (force = false) => {
      if (!accessToken) return;
      const now = Date.now();
      if (!force && playlists !== null && now - lastSyncAtRef.current < AUTO_SYNC_MIN_INTERVAL_MS) {
        return;
      }
      setIsLoadingLibrary(true);
      setLibraryError(null);
      try {
        const items = await fetchMyPlaylists(accessToken);
        setPlaylists(items);
        const syncedNow = Date.now();
        lastSyncAtRef.current = syncedNow;
        setLastSyncedAt(syncedNow);

        // Keep pinned playlist metadata (title, track count, thumbnail) synced too
        setPinnedPlaylist((prev) => {
          if (!prev) return prev;
          const fresh = items.find((item) => item.id === prev.id);
          if (!fresh) return prev;
          savePinnedPlaylist(fresh);
          return fresh;
        });

        // Keep selectedPlaylist metadata updated if open
        setSelectedPlaylist((prev) => {
          if (!prev) return prev;
          return items.find((item) => item.id === prev.id) ?? prev;
        });
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingLibrary(false);
      }
    },
    [accessToken, handleApiError, playlists]
  );

  const loadLiked = useCallback(
    async (force = false) => {
      if (!accessToken) return;
      if (!force && likedTracks !== null) return;
      setIsLoadingLibrary(true);
      setLibraryError(null);
      try {
        const items = await fetchLikedMusic(accessToken);
        setLikedTracks(items.map(tvItemToTrack));
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingLibrary(false);
      }
    },
    [accessToken, handleApiError, likedTracks]
  );

  const playSyncedPlaylist = useCallback(
    async (
      pl: YouTubePlaylist,
      options?: {
        startIndex?: number;
        shuffle?: boolean;
        existingTracks?: GymMusicTrack[];
      }
    ) => {
      if (!accessToken) {
        onGoogleSignIn();
        return;
      }

      soundEngine.playInteract();
      setSyncingPlaylistId(pl.id);
      setLibraryError(null);

      try {
        let queueEntries: GymMusicQueueEntry[] = [];

        if (options?.existingTracks && options.existingTracks.length > 0) {
          queueEntries = options.existingTracks
            .filter((t) => Boolean(t.videoId && /^[a-zA-Z0-9_-]{11}$/.test(t.videoId)))
            .map((t) => ({
              videoId: t.videoId!,
              title: t.title,
              artist: t.artist || 'YouTube Music',
              thumbnailUrl: t.thumbnailUrl,
            }));
        } else {
          const items = await fetchPlaylistMusic(accessToken, pl.id, pl.title);
          queueEntries = items
            .map(tvItemToQueueEntry)
            .filter((entry): entry is GymMusicQueueEntry => entry !== null);
          if (selectedPlaylist?.id === pl.id) {
            setPlaylistTracks(items.map(tvItemToTrack));
          }
          const syncedNow = Date.now();
          lastSyncAtRef.current = syncedNow;
          setLastSyncedAt(syncedNow);
        }

        if (queueEntries.length === 0) {
          setLibraryError(
            `เพลย์ลิสต์ "${pl.title}" ยังไม่มีเพลงที่เล่นได้ (ลองเพิ่มเพลงในแอป YouTube Music แล้วกดซิงก์อีกครั้ง)`
          );
          return;
        }

        const finalQueue = options?.shuffle ? shuffleArray(queueEntries) : queueEntries;
        const safeIndex = options?.shuffle
          ? 0
          : Math.max(0, Math.min(options?.startIndex ?? 0, finalQueue.length - 1));
        const currentEntry = finalQueue[safeIndex];

        onSelectTrack({
          id: `ym-sync-${pl.id}`,
          title: pl.title,
          artist: `ซิงก์จาก YouTube Music (${finalQueue.length} เพลง)`,
          category: 'YouTube Music Sync',
          playlistId: pl.id,
          videoId: currentEntry.videoId,
          thumbnailUrl: currentEntry.thumbnailUrl || pl.thumbnailUrl,
          queueTracks: finalQueue,
          queueIndex: safeIndex,
          syncedAt: Date.now(),
        });
      } catch (err) {
        handleApiError(err);
      } finally {
        setSyncingPlaylistId(null);
      }
    },
    [accessToken, handleApiError, onGoogleSignIn, onSelectTrack, selectedPlaylist?.id]
  );

  const handleResyncActiveQueue = useCallback(async () => {
    if (!accessToken || !activeTrack?.playlistId) return;
    soundEngine.playInteract();
    setSyncingPlaylistId(activeTrack.playlistId);
    setLibraryError(null);
    try {
      const items = await fetchPlaylistMusic(accessToken, activeTrack.playlistId, activeTrack.title);
      const freshQueue = items
        .map(tvItemToQueueEntry)
        .filter((entry): entry is GymMusicQueueEntry => entry !== null);

      if (freshQueue.length === 0) {
        setLibraryError('ยังไม่พบเพลงในเพลย์ลิสต์นี้บน YouTube Music');
        return;
      }

      const currentVid = activeQueueEntry?.videoId ?? activeTrack.videoId;
      const preservedIdx = currentVid
        ? freshQueue.findIndex((entry) => entry.videoId === currentVid)
        : -1;
      const nextIdx = preservedIdx >= 0 ? preservedIdx : 0;
      const nextEntry = freshQueue[nextIdx];

      if (selectedPlaylist?.id === activeTrack.playlistId) {
        setPlaylistTracks(items.map(tvItemToTrack));
      }

      const syncedNow = Date.now();
      lastSyncAtRef.current = syncedNow;
      setLastSyncedAt(syncedNow);

      onSelectTrack({
        ...activeTrack,
        artist: `ซิงก์จาก YouTube Music (${freshQueue.length} เพลง)`,
        videoId: nextEntry.videoId,
        thumbnailUrl: nextEntry.thumbnailUrl || activeTrack.thumbnailUrl,
        queueTracks: freshQueue,
        queueIndex: nextIdx,
        syncedAt: syncedNow,
      });
    } catch (err) {
      handleApiError(err);
    } finally {
      setSyncingPlaylistId(null);
    }
  }, [accessToken, activeQueueEntry?.videoId, activeTrack, handleApiError, onSelectTrack, selectedPlaylist?.id]);

  const handleStepQueue = useCallback(
    (delta: number) => {
      if (!activeTrack || !activeQueue || activeQueue.length === 0) return;
      soundEngine.playInteract();
      const nextIndex = (activeQueueIndex + delta + activeQueue.length) % activeQueue.length;
      const nextEntry = activeQueue[nextIndex];
      onSelectTrack({
        ...activeTrack,
        videoId: nextEntry.videoId,
        thumbnailUrl: nextEntry.thumbnailUrl || activeTrack.thumbnailUrl,
        queueIndex: nextIndex,
      });
    },
    [activeQueue, activeQueueIndex, activeTrack, onSelectTrack]
  );

  const handleShuffleActiveQueue = useCallback(() => {
    if (!activeTrack || !activeQueue || activeQueue.length <= 1) return;
    soundEngine.playInteract();
    const shuffled = shuffleArray(activeQueue);
    const first = shuffled[0];
    onSelectTrack({
      ...activeTrack,
      videoId: first.videoId,
      thumbnailUrl: first.thumbnailUrl || activeTrack.thumbnailUrl,
      queueTracks: shuffled,
      queueIndex: 0,
      syncedAt: Date.now(),
    });
  }, [activeQueue, activeTrack, onSelectTrack]);

  const handleTogglePin = useCallback((pl: YouTubePlaylist) => {
    soundEngine.playInteract();
    setPinnedPlaylist((prev) => {
      const next = prev?.id === pl.id ? null : pl;
      savePinnedPlaylist(next);
      return next;
    });
  }, []);

  // Auto-sync playlists on modal open + tab switch
  useEffect(() => {
    if (!isOpen || !isConnected) return;
    if (activeTab === 'playlists' || activeTab === 'gym_mix') {
      void loadPlaylists(false);
    } else if (activeTab === 'liked') {
      void loadLiked(false);
    }
  }, [activeTab, isConnected, isOpen, loadLiked, loadPlaylists]);

  // Auto-sync when returning from another device / YouTube Music tab
  useEffect(() => {
    if (!isOpen || !isConnected) return;
    const handleReturnSync = () => {
      if (document.visibilityState === 'hidden') return;
      if (Date.now() - lastSyncAtRef.current < AUTO_SYNC_MIN_INTERVAL_MS) return;
      void loadPlaylists(true);
      if (selectedPlaylist && accessToken) {
        void fetchPlaylistMusic(accessToken, selectedPlaylist.id, selectedPlaylist.title)
          .then((items) => setPlaylistTracks(items.map(tvItemToTrack)))
          .catch(() => {
            // Silent background refresh failure
          });
      }
    };
    window.addEventListener('focus', handleReturnSync);
    document.addEventListener('visibilitychange', handleReturnSync);
    return () => {
      window.removeEventListener('focus', handleReturnSync);
      document.removeEventListener('visibilitychange', handleReturnSync);
    };
  }, [accessToken, isConnected, isOpen, loadPlaylists, selectedPlaylist]);

  // Immediately refresh playlists when the AI assistant creates or updates a YouTube Music playlist
  useEffect(() => {
    if (!isConnected || playlistSyncNonce <= 0) return;
    void loadPlaylists(true);
    if (selectedPlaylist && accessToken) {
      void fetchPlaylistMusic(accessToken, selectedPlaylist.id, selectedPlaylist.title)
        .then((items) => setPlaylistTracks(items.map(tvItemToTrack)))
        .catch(() => {
          // Silent background refresh failure
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlistSyncNonce]);

  const handleOpenPlaylist = async (pl: YouTubePlaylist) => {
    if (!accessToken) return;
    soundEngine.playInteract();
    setSelectedPlaylist(pl);
    setPlaylistTracks([]);
    setIsLoadingLibrary(true);
    setLibraryError(null);
    try {
      const items = await fetchPlaylistMusic(accessToken, pl.id, pl.title);
      setPlaylistTracks(items.map(tvItemToTrack));
      const syncedNow = Date.now();
      lastSyncAtRef.current = syncedNow;
      setLastSyncedAt(syncedNow);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsLoadingLibrary(false);
    }
  };

  const handleSyncEverything = async () => {
    soundEngine.playInteract();
    await loadPlaylists(true);
    if (selectedPlaylist && accessToken) {
      await handleOpenPlaylist(selectedPlaylist);
    }
    if (activeTrack?.playlistId && accessToken) {
      await handleResyncActiveQueue();
    }
  };

  const handleSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchQuery).trim();
    if (!q || !accessToken) return;
    if (queryOverride !== undefined) {
      setSearchQuery(queryOverride);
    }
    soundEngine.playInteract();
    setIsLoadingLibrary(true);
    setLibraryError(null);
    setHasSearched(true);
    try {
      const items = await searchYouTubeMusic(accessToken, q);
      setSearchResults(items.map(tvItemToTrack));
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsLoadingLibrary(false);
    }
  };

  const handleAddUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    const parsed = parseGoogleMusicInput(urlInput);
    if (parsed?.isShortRejected) {
      setUrlError('ตู้ลำโพงยิมรองรับเฉพาะเพลง ไม่รองรับลิงก์ YouTube Shorts ครับ');
      return;
    }
    if (!parsed) {
      setUrlError(
        'วางลิงก์จาก music.youtube.com หรือ youtube.com (เพลงหรือเพลย์ลิสต์) เช่น https://music.youtube.com/playlist?list=...'
      );
      return;
    }

    setIsAddingUrl(true);
    let resolvedTitle = customTitle.trim();
    let resolvedArtist = 'YouTube Music';

    if (parsed.videoId && !resolvedTitle) {
      try {
        const res = await cozyApiFetch(
          `/api/youtube/oembed?videoId=${encodeURIComponent(parsed.videoId)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { title?: string; author?: string };
          if (data.title) resolvedTitle = data.title;
          if (data.author) resolvedArtist = data.author;
        }
      } catch {
        // Fallback to sensible default below
      }
    }

    // If user pasted a playlist link while connected to Google, resolve its live songs
    // immediately so even Private YouTube Music playlists play cleanly as a synced queue.
    let resolvedQueue: GymMusicQueueEntry[] | undefined;
    if (parsed.playlistId && accessToken) {
      try {
        const matched = playlists?.find((pl) => pl.id === parsed.playlistId);
        if (matched && !resolvedTitle) {
          resolvedTitle = matched.title;
        }
        const items = await fetchPlaylistMusic(
          accessToken,
          parsed.playlistId,
          resolvedTitle || 'YouTube Music Playlist'
        );
        const queueEntries = items
          .map(tvItemToQueueEntry)
          .filter((entry): entry is GymMusicQueueEntry => entry !== null);
        if (queueEntries.length > 0) {
          resolvedQueue = queueEntries;
          resolvedArtist = `ซิงก์จาก YouTube Music (${queueEntries.length} เพลง)`;
        }
      } catch {
        // Fall back to direct embed if playlist lookup fails
      }
    }

    if (!resolvedTitle) {
      resolvedTitle = parsed.playlistId
        ? `YouTube Music Playlist (${parsed.playlistId.slice(0, 10)})`
        : `YouTube Music Track (${parsed.videoId})`;
    }

    onAddCustomTrack({
      title: resolvedTitle,
      artist: resolvedArtist,
      videoId: parsed.videoId ?? resolvedQueue?.[0]?.videoId,
      playlistId: parsed.playlistId,
    });

    if (resolvedQueue && resolvedQueue.length > 0 && parsed.playlistId) {
      const startIdx = parsed.videoId
        ? Math.max(
            0,
            resolvedQueue.findIndex((entry) => entry.videoId === parsed.videoId)
          )
        : 0;
      const first = resolvedQueue[startIdx] ?? resolvedQueue[0];
      onSelectTrack({
        id: `ym-sync-${parsed.playlistId}`,
        title: resolvedTitle,
        artist: resolvedArtist,
        category: 'YouTube Music Sync',
        playlistId: parsed.playlistId,
        videoId: first.videoId,
        thumbnailUrl: first.thumbnailUrl,
        queueTracks: resolvedQueue,
        queueIndex: startIdx,
        syncedAt: Date.now(),
      });
    }

    setUrlInput('');
    setCustomTitle('');
    setIsAddingUrl(false);
  };

  // Unmount completely when closed AND no background track is playing
  if (!isOpen && !activeTrack) {
    return null;
  }

  return (
    <div
      role={isOpen ? 'dialog' : undefined}
      aria-modal={isOpen ? true : undefined}
      aria-label="ตู้ลำโพง Google Music / YouTube Music ห้องออกกำลังกาย"
      aria-hidden={!isOpen}
      className={isOpen ? 'cozy-music-backdrop' : 'cozy-music-backdrop--minimized'}
      onClick={(e) => {
        if (isOpen && e.target === e.currentTarget) {
          if (activeTrack) {
            onMinimize();
          } else {
            onClose();
          }
        }
      }}
    >
      <div className="cozy-music-shell">
        <GymMusicHeader
          isConnected={isConnected}
          googleUser={googleUser}
          isSigningIn={isSigningIn}
          activeTrack={activeTrack}
          onGoogleSignIn={onGoogleSignIn}
          onGoogleSignOut={onGoogleSignOut}
          onMinimize={onMinimize}
          onClose={onClose}
        />

        {authError && <div className="cozy-music-auth-alert">{authError}</div>}

        <div className="cozy-music-body">
          <GymMusicPlayerStage
            isConnected={isConnected}
            activeTrack={activeTrack}
            activeQueue={activeQueue}
            activeQueueIndex={activeQueueIndex}
            activeQueueEntry={activeQueueEntry}
            activeVideoId={activeVideoId}
            syncingPlaylistId={syncingPlaylistId}
            urlInput={urlInput}
            customTitle={customTitle}
            isAddingUrl={isAddingUrl}
            urlError={urlError}
            onUrlInputChange={setUrlInput}
            onCustomTitleChange={setCustomTitle}
            onAddUrlSubmit={(e) => void handleAddUrlSubmit(e)}
            onStopPlayback={onStopPlayback}
            onStepQueue={handleStepQueue}
            onShuffleActiveQueue={handleShuffleActiveQueue}
            onResyncActiveQueue={() => void handleResyncActiveQueue()}
          />

          <GymMusicLibraryTabs
            isConnected={isConnected}
            isSigningIn={isSigningIn}
            activeTab={activeTab}
            categories={categories}
            selectedCategory={selectedCategory}
            filteredLocalTracks={filteredLocalTracks}
            activeTrack={activeTrack}
            activeVideoId={activeVideoId}
            pinnedPlaylist={pinnedPlaylist}
            playlists={playlists}
            selectedPlaylist={selectedPlaylist}
            playlistTracks={playlistTracks}
            likedTracks={likedTracks}
            searchQuery={searchQuery}
            searchResults={searchResults}
            hasSearched={hasSearched}
            isLoadingLibrary={isLoadingLibrary}
            syncingPlaylistId={syncingPlaylistId}
            lastSyncedAt={lastSyncedAt}
            libraryError={libraryError}
            onChangeTab={setActiveTab}
            onSelectCategory={setSelectedCategory}
            onGoogleSignIn={onGoogleSignIn}
            onSelectTrack={onSelectTrack}
            onDeleteCustomTrack={onDeleteCustomTrack}
            onPlaySyncedPlaylist={(pl, opts) => void playSyncedPlaylist(pl, opts)}
            onTogglePin={handleTogglePin}
            onOpenPlaylist={(pl) => void handleOpenPlaylist(pl)}
            onBackToAllPlaylists={() => setSelectedPlaylist(null)}
            onSyncEverything={() => void handleSyncEverything()}
            onReloadLiked={() => void loadLiked(true)}
            onSearchQueryChange={setSearchQuery}
            onSearch={(q) => void handleSearch(q)}
          />
        </div>
      </div>
    </div>
  );
}
