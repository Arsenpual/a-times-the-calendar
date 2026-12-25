import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Disc3,
  EyeOff,
  Globe,
  Heart,
  ListMusic,
  Loader2,
  Lock,
  LogIn,
  LogOut,
  Minimize2,
  Music2,
  Pin,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type {
  GymMusicQueueEntry,
  GymMusicTrack,
  TvFeedItem,
  YouTubePlaylist,
} from '../types/game';
import {
  fetchLikedMusic,
  fetchMyPlaylists,
  fetchPlaylistMusic,
  searchYouTubeMusic,
  YouTubeApiError,
} from '../api/youtubeApi';
import { cozyApiFetch, cozyStorageKey } from '../api/cozyApi';
import { soundEngine } from '../lib/sound';

type MusicTabId = 'gym_mix' | 'playlists' | 'liked' | 'search';

const PINNED_PLAYLIST_STORAGE_KEY = 'cozy_desk_gym_pinned_playlist_v1';
const AUTO_SYNC_MIN_INTERVAL_MS = 10_000;
const MAX_EMBED_QUEUE_IDS = 50;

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

const QUICK_SEARCH_CHIPS = [
  'Workout Motivation Music Mix',
  'Gym Phonk & Trap Beats',
  'Cardio Running Pop Hits',
  'Thai Workout Songs',
  'Yoga Stretching Chill Instrumental',
];

function loadPinnedPlaylist(): YouTubePlaylist | null {
  try {
    const raw = window.localStorage.getItem(cozyStorageKey(PINNED_PLAYLIST_STORAGE_KEY));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<YouTubePlaylist>;
    if (!parsed?.id || !parsed?.title) return null;
    return {
      id: String(parsed.id),
      title: String(parsed.title),
      thumbnailUrl: typeof parsed.thumbnailUrl === 'string' ? parsed.thumbnailUrl : '',
      itemCount: typeof parsed.itemCount === 'number' ? parsed.itemCount : 0,
      privacyStatus: typeof parsed.privacyStatus === 'string' ? parsed.privacyStatus : undefined,
    };
  } catch {
    return null;
  }
}

function savePinnedPlaylist(pl: YouTubePlaylist | null): void {
  try {
    const key = cozyStorageKey(PINNED_PLAYLIST_STORAGE_KEY);
    if (!pl) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(pl));
    }
  } catch {
    // Ignore storage quota errors
  }
}

function formatSyncTime(ts: number | null): string {
  if (!ts) return '';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} น.`;
}

function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function parseGoogleMusicInput(
  raw: string
): { videoId?: string; playlistId?: string; isShortRejected?: boolean } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Bare 11-character YouTube / YouTube Music video ID
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return { videoId: trimmed };
  }

  // Bare YouTube Music playlist ID (PL..., RDCLAK..., OLAK...)
  if (/^(PL|RDCLAK|OLAK|UU|LL)[a-zA-Z0-9_-]{8,}$/.test(trimmed)) {
    return { playlistId: trimmed };
  }

  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProtocol);
    const host = url.hostname.toLowerCase();
    const listParam = url.searchParams.get('list') || undefined;
    const vParam = url.searchParams.get('v') || undefined;

    if (host.includes('youtube.com') && /^\/shorts(?:\/|$)/i.test(url.pathname)) {
      return { isShortRejected: true };
    }

    if (host.includes('youtu.be')) {
      const seg = url.pathname.replace(/^\/+/, '').split('/')[0];
      const videoId = seg && /^[a-zA-Z0-9_-]{11}$/.test(seg) ? seg : undefined;
      if (videoId || listParam) {
        return { videoId, playlistId: listParam };
      }
    }

    if (host.includes('youtube.com')) {
      if (vParam && /^[a-zA-Z0-9_-]{11}$/.test(vParam)) {
        return { videoId: vParam, playlistId: listParam };
      }
      const embedMatch = url.pathname.match(/^\/(?:embed|live)\/([a-zA-Z0-9_-]{11})/);
      if (embedMatch?.[1]) {
        return { videoId: embedMatch[1], playlistId: listParam };
      }
      if (listParam) {
        return { playlistId: listParam };
      }
    }
  } catch {
    return null;
  }
  return null;
}

function buildEmbedUrl(track: GymMusicTrack): string {
  // Synced queue playback: passing explicit video IDs lets Private, Unlisted,
  // and Public YouTube Music playlists play seamlessly inside youtube-nocookie.com.
  if (track.queueTracks && track.queueTracks.length > 0) {
    const validIds = track.queueTracks
      .map((entry) => entry.videoId)
      .filter((id) => /^[a-zA-Z0-9_-]{11}$/.test(id));
    if (validIds.length > 0) {
      const idx = Math.max(0, Math.min(track.queueIndex ?? 0, validIds.length - 1));
      const rotated = [...validIds.slice(idx), ...validIds.slice(0, idx)].slice(
        0,
        MAX_EMBED_QUEUE_IDS
      );
      const [firstId, ...restIds] = rotated;
      if (restIds.length > 0) {
        return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(firstId)}?playlist=${restIds
          .map((id) => encodeURIComponent(id))
          .join(',')}&autoplay=1&rel=0`;
      }
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(firstId)}?autoplay=1&rel=0`;
    }
  }

  const safeVideoId =
    track.videoId && /^[a-zA-Z0-9_-]{11}$/.test(track.videoId) ? track.videoId : '';
  const safePlaylistId =
    track.playlistId && /^[a-zA-Z0-9_-]{6,128}$/.test(track.playlistId) ? track.playlistId : '';

  if (safeVideoId && safePlaylistId) {
    return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(safeVideoId)}?list=${encodeURIComponent(safePlaylistId)}&autoplay=1&rel=0`;
  }
  if (safePlaylistId) {
    return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(safePlaylistId)}&autoplay=1&rel=0`;
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(safeVideoId)}?autoplay=1&rel=0`;
}

function trackThumb(track: GymMusicTrack): string {
  if (track.thumbnailUrl) return track.thumbnailUrl;
  if (track.videoId) return `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
  return '';
}

function tvItemToTrack(item: TvFeedItem): GymMusicTrack {
  return {
    id: item.id,
    title: item.title,
    artist: item.channel,
    category: item.category,
    videoId: item.videoId,
    duration: item.duration,
    isLive: item.isLive,
    thumbnailUrl: item.thumbnailUrl,
  };
}

function tvItemToQueueEntry(item: TvFeedItem): GymMusicQueueEntry | null {
  if (!item.videoId || !/^[a-zA-Z0-9_-]{11}$/.test(item.videoId)) return null;
  return {
    videoId: item.videoId,
    title: item.title,
    artist: item.channel || 'YouTube Music',
    thumbnailUrl: item.thumbnailUrl,
  };
}

function renderPrivacyBadge(privacyStatus?: string) {
  if (!privacyStatus) return null;
  if (privacyStatus === 'private') {
    return (
      <span className="cozy-music-privacy cozy-music-privacy--private">
        <Lock className="h-3 w-3" />
        <span>ส่วนตัว · เล่นได้</span>
      </span>
    );
  }
  if (privacyStatus === 'unlisted') {
    return (
      <span className="cozy-music-privacy cozy-music-privacy--unlisted">
        <EyeOff className="h-3 w-3" />
        <span>ไม่เป็นสาธารณะ</span>
      </span>
    );
  }
  return (
    <span className="cozy-music-privacy cozy-music-privacy--public">
      <Globe className="h-3 w-3" />
      <span>สาธารณะ</span>
    </span>
  );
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

  const renderPinnedCard = () => {
    if (!pinnedPlaylist) return null;
    const isSyncingPinned = syncingPlaylistId === pinnedPlaylist.id;
    const isPlayingPinned = activeTrack?.playlistId === pinnedPlaylist.id;
    return (
      <div className="cozy-music-pinned-card">
        <div className="cozy-music-pinned-label">
          <Pin className="h-3 w-3" />
          <span>เพลย์ลิสต์ซิงก์ประจำยิม (YouTube Music)</span>
        </div>
        <div className="cozy-music-pinned-row">
          <div className="cozy-music-thumb">
            {pinnedPlaylist.thumbnailUrl ? (
              <img
                src={pinnedPlaylist.thumbnailUrl}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="cozy-music-thumb-fallback">
                <ListMusic className="h-5 w-5" />
              </div>
            )}
          </div>
          <div className="cozy-music-track-info">
            <div className="cozy-music-track-title">{pinnedPlaylist.title}</div>
            <div className="cozy-music-track-meta-row">
              <span className="cozy-music-track-sub">
                {pinnedPlaylist.itemCount > 0
                  ? `${pinnedPlaylist.itemCount} เพลง`
                  : 'ซิงก์จาก YouTube Music'}
              </span>
              {renderPrivacyBadge(pinnedPlaylist.privacyStatus)}
            </div>
          </div>
          <div className="cozy-music-pinned-actions">
            <button
              type="button"
              disabled={isSyncingPinned}
              onClick={() => void playSyncedPlaylist(pinnedPlaylist)}
              className="cozy-music-btn cozy-music-btn--primary cozy-music-btn--sm"
              title="ดึงเพลงล่าสุดจาก YouTube Music แล้วเปิดเล่นทันที"
            >
              {isSyncingPinned ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span>{isConnected ? (isPlayingPinned ? 'ซิงก์ใหม่' : 'ซิงก์ & เล่น') : 'เชื่อมต่อเพื่อเล่น'}</span>
            </button>
            <button
              type="button"
              onClick={() => handleTogglePin(pinnedPlaylist)}
              aria-label="เลิกปักหมุดเพลย์ลิสต์"
              title="เลิกปักหมุดเพลย์ลิสต์ประจำยิม"
              className="cozy-music-btn cozy-music-btn--icon-sm cozy-music-btn--pinned"
            >
              <Pin className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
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
        {/* Top Studio Audio Header */}
        <header className="cozy-music-header">
          <div className="cozy-music-brand">
            <div className="cozy-music-logo" aria-hidden="true">
              <Disc3 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="cozy-music-title">
                ตู้ลำโพงห้องออกกำลังกาย · YouTube Music Sync
              </h2>
              <p className="cozy-music-subtitle">
                สร้างเพลย์ลิสต์ใน YouTube Music บนมือถือหรืออุปกรณ์อื่น แล้วเปิดซิงก์เล่นที่ลำโพงนี้ได้ทันที
              </p>
            </div>
          </div>

          <div className="cozy-music-header-actions">
            {isConnected && googleUser ? (
              <>
                <div className="cozy-music-user">
                  {googleUser.photoURL ? (
                    <img
                      src={googleUser.photoURL}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="cozy-music-avatar"
                    />
                  ) : (
                    <Music2 className="h-3.5 w-3.5 cozy-music-icon-rose" />
                  )}
                  <span className="cozy-music-user-name">
                    {googleUser.displayName || googleUser.email || 'Google Account'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onGoogleSignOut}
                  className="cozy-music-btn"
                  title="ออกจากระบบ Google"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>ออก</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={onGoogleSignIn}
                disabled={isSigningIn}
                className="cozy-music-btn cozy-music-btn--primary"
              >
                {isSigningIn ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LogIn className="h-3.5 w-3.5" />
                )}
                <span>เชื่อมต่อ Google / YouTube Music</span>
              </button>
            )}

            {activeTrack && (
              <button
                type="button"
                onClick={onMinimize}
                className="cozy-music-btn cozy-music-btn--accent"
                title="ย่อหน้าต่างและให้ตู้ลำโพงเล่นเพลงต่อในห้องออกกำลังกาย"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                <span>เล่นต่อในยิม</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดตู้ลำโพง"
              title={activeTrack ? 'ปิดหน้าต่างและหยุดเพลง' : 'ปิดหน้าต่าง'}
              className="cozy-music-btn cozy-music-btn--icon"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {authError && <div className="cozy-music-auth-alert">{authError}</div>}

        {/* Main 2-Column Hi-Fi Deck */}
        <div className="cozy-music-body">
          {/* Left Column: Active Player Stage + Queue Controls + Paste Link */}
          <div className="cozy-music-stage-col">
            <div className="cozy-music-player-frame">
              {activeTrack ? (
                <iframe
                  key={`${activeTrack.id}:${activeVideoId}:${activeTrack.playlistId ?? ''}:${activeQueueIndex}:${activeTrack.syncedAt ?? 0}`}
                  src={buildEmbedUrl(activeTrack)}
                  title={activeQueueEntry?.title || activeTrack.title}
                  className="cozy-music-iframe"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              ) : (
                <div className="cozy-music-empty-stage">
                  <Speaker className="h-10 w-10 cozy-music-icon-coral" />
                  <div className="cozy-music-empty-title">
                    ตู้ลำโพง Hi-Fi พร้อมซิงก์ YouTube Music แล้ว
                  </div>
                  <p className="cozy-music-empty-desc">
                    เชื่อมต่อบัญชี Google เดียวกับแอป{' '}
                    <span className="cozy-music-empty-highlight">YouTube Music</span>{' '}
                    เพื่อเปิดเพลย์ลิสต์ที่คุณสร้างจากมือถือหรืออุปกรณ์อื่น (รวมถึงเพลย์ลิสต์ส่วนตัว)
                  </p>
                </div>
              )}
            </div>

            {activeTrack && (
              <div className="cozy-music-now-bar">
                <div className="cozy-music-eq" aria-hidden="true">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="cozy-music-now-meta">
                  <div className="cozy-music-now-title">
                    {activeQueueEntry?.title || activeTrack.title}
                  </div>
                  <div className="cozy-music-now-artist">
                    {activeQueueEntry
                      ? `${activeQueueEntry.artist} · ${activeTrack.title}`
                      : `${activeTrack.artist} · ${activeTrack.category}`}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundEngine.playInteract();
                    onStopPlayback();
                  }}
                  className="cozy-music-btn"
                  title="หยุดเล่นเพลง"
                >
                  <Square className="h-3 w-3 fill-current" />
                  <span>หยุดเพลง</span>
                </button>
              </div>
            )}

            {/* Queue & Sync Controls for Synced Playlists */}
            {activeTrack && activeQueue && activeQueue.length > 0 && (
              <div className="cozy-music-queue-bar">
                <div className="cozy-music-queue-meta">
                  เพลงที่ {activeQueueIndex + 1} / {activeQueue.length}
                  {activeTrack.syncedAt ? ` · ซิงก์ ${formatSyncTime(activeTrack.syncedAt)}` : ''}
                </div>
                <div className="cozy-music-queue-actions">
                  <button
                    type="button"
                    onClick={() => handleStepQueue(-1)}
                    disabled={activeQueue.length <= 1}
                    className="cozy-music-btn cozy-music-btn--icon-sm"
                    aria-label="เพลงก่อนหน้า"
                    title="เพลงก่อนหน้า"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleStepQueue(1)}
                    disabled={activeQueue.length <= 1}
                    className="cozy-music-btn cozy-music-btn--icon-sm"
                    aria-label="เพลงถัดไป"
                    title="เพลงถัดไป"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleShuffleActiveQueue}
                    disabled={activeQueue.length <= 1}
                    className="cozy-music-btn cozy-music-btn--sm"
                    title="สุ่มลำดับเพลงในคิว"
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                    <span>สุ่ม</span>
                  </button>
                  {isConnected && activeTrack.playlistId && (
                    <button
                      type="button"
                      onClick={() => void handleResyncActiveQueue()}
                      disabled={syncingPlaylistId === activeTrack.playlistId}
                      className="cozy-music-btn cozy-music-btn--accent cozy-music-btn--sm"
                      title="ดึงเพลงที่เพิ่งเพิ่ม/แก้ไขจาก YouTube Music บนอุปกรณ์อื่น"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${
                          syncingPlaylistId === activeTrack.playlistId ? 'animate-spin' : ''
                        }`}
                      />
                      <span>ซิงก์คิวใหม่</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Paste YouTube Music / Google Music URL form */}
            <form onSubmit={(e) => void handleAddUrlSubmit(e)} className="cozy-music-url-box">
              <label htmlFor="gym-music-url-input" className="cozy-music-url-label">
                วางลิงก์เพลงหรือเพลย์ลิสต์จาก YouTube Music (music.youtube.com)
              </label>
              <div className="cozy-music-url-row">
                <input
                  id="gym-music-url-input"
                  type="text"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://music.youtube.com/playlist?list=... หรือ watch?v=..."
                  className="cozy-music-input"
                />
                <button
                  type="submit"
                  disabled={isAddingUrl || !urlInput.trim()}
                  className="cozy-music-btn cozy-music-btn--primary"
                >
                  {isAddingUrl ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" />
                  )}
                  <span>เปิด & บันทึก</span>
                </button>
              </div>
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="ตั้งชื่อเพลง/เพลย์ลิสต์ (ไม่บังคับ — ระบบดึงชื่อให้อัตโนมัติ)"
                className="cozy-music-input"
              />
              {!isConnected && (
                <div className="cozy-music-url-hint">
                  ทิป: หากเป็นเพลย์ลิสต์ส่วนตัว (Private) ให้กดเชื่อมต่อ Google ด้านบน ระบบจะซิงก์และเล่นได้ทุกเพลงอัตโนมัติ
                </div>
              )}
              {urlError && <div className="cozy-music-error">{urlError}</div>}
            </form>
          </div>

          {/* Right Column: Curated Gym Mixes + Synced YouTube Music Tabs */}
          <div className="cozy-music-library-col">
            <div role="tablist" aria-label="หมวดหมู่เพลง Google Music" className="cozy-music-tabs">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'playlists'}
                onClick={() => {
                  soundEngine.playInteract();
                  setActiveTab('playlists');
                  setSelectedPlaylist(null);
                }}
                className={`cozy-music-tab ${activeTab === 'playlists' ? 'cozy-music-tab--active' : ''}`}
              >
                <ListMusic className="h-3.5 w-3.5" />
                <span>เพลย์ลิสต์ซิงก์</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'gym_mix'}
                onClick={() => {
                  soundEngine.playInteract();
                  setActiveTab('gym_mix');
                }}
                className={`cozy-music-tab ${activeTab === 'gym_mix' ? 'cozy-music-tab--active' : ''}`}
              >
                <Speaker className="h-3.5 w-3.5" />
                <span>เพลงยิม & ที่บันทึก</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'liked'}
                onClick={() => {
                  soundEngine.playInteract();
                  setActiveTab('liked');
                }}
                className={`cozy-music-tab ${activeTab === 'liked' ? 'cozy-music-tab--active' : ''}`}
              >
                <Heart className="h-3.5 w-3.5" />
                <span>เพลงที่ถูกใจ</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'search'}
                onClick={() => {
                  soundEngine.playInteract();
                  setActiveTab('search');
                }}
                className={`cozy-music-tab ${activeTab === 'search' ? 'cozy-music-tab--active' : ''}`}
              >
                <Search className="h-3.5 w-3.5" />
                <span>ค้นหาเพลง</span>
              </button>
            </div>

            {activeTab === 'search' && isConnected && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleSearch();
                }}
                className="cozy-music-search-bar"
              >
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ค้นหาชื่อเพลง ศิลปิน หรือเพลงออกกำลังกายบน YouTube Music..."
                  className="cozy-music-input"
                />
                <button
                  type="submit"
                  disabled={isLoadingLibrary || !searchQuery.trim()}
                  className="cozy-music-btn cozy-music-btn--primary"
                >
                  {isLoadingLibrary ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  <span>ค้นหา</span>
                </button>
              </form>
            )}

            <div className="cozy-music-list">
              {/* Tab 1: Curated Gym Mixes & Saved Custom Tracks */}
              {activeTab === 'gym_mix' && (
                <>
                  {renderPinnedCard()}

                  <div className="cozy-music-cat-row">
                    {categories.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`cozy-music-cat-btn ${
                          selectedCategory === cat ? 'cozy-music-cat-btn--active' : ''
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  {filteredLocalTracks.map((track) => {
                    const isPlaying = activeTrack?.id === track.id;
                    const thumb = trackThumb(track);
                    return (
                      <div
                        key={track.id}
                        className={`cozy-music-track ${isPlaying ? 'cozy-music-track--active' : ''}`}
                        onClick={() => {
                          if (track.playlistId && isConnected) {
                            void playSyncedPlaylist({
                              id: track.playlistId,
                              title: track.title,
                              thumbnailUrl: track.thumbnailUrl ?? '',
                              itemCount: 0,
                            });
                            return;
                          }
                          soundEngine.playInteract();
                          onSelectTrack(track);
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (track.playlistId && isConnected) {
                              void playSyncedPlaylist({
                                id: track.playlistId,
                                title: track.title,
                                thumbnailUrl: track.thumbnailUrl ?? '',
                                itemCount: 0,
                              });
                              return;
                            }
                            soundEngine.playInteract();
                            onSelectTrack(track);
                          }
                        }}
                      >
                        <div className="cozy-music-thumb">
                          {thumb ? (
                            <img src={thumb} alt="" loading="lazy" referrerPolicy="no-referrer" />
                          ) : (
                            <div className="cozy-music-thumb-fallback">
                              <ListMusic className="h-5 w-5" />
                            </div>
                          )}
                        </div>
                        <div className="cozy-music-track-info">
                          <div className="cozy-music-track-title">{track.title}</div>
                          <div className="cozy-music-track-sub">
                            {track.artist}
                            {track.duration ? ` · ${track.duration}` : ''}
                          </div>
                        </div>
                        {track.isLive && <span className="cozy-music-badge">LIVE</span>}
                        {!track.isLive && track.playlistId && (
                          <span className="cozy-music-badge cozy-music-badge--playlist">
                            PLAYLIST
                          </span>
                        )}
                        {isPlaying ? (
                          <div className="cozy-music-eq" aria-hidden="true">
                            <span />
                            <span />
                            <span />
                          </div>
                        ) : (
                          <Play className="h-4 w-4 shrink-0 cozy-music-icon-amber" />
                        )}
                        {track.isCustom && (
                          <button
                            type="button"
                            aria-label={`ลบ ${track.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              soundEngine.playInteract();
                              onDeleteCustomTrack(track.id);
                            }}
                            className="cozy-music-del-btn"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </>
              )}

              {/* Sign-in Gate for Personal Google / YouTube Music Tabs */}
              {activeTab !== 'gym_mix' && !isConnected && (
                <div className="cozy-music-empty-box">
                  <Disc3 className="h-8 w-8 cozy-music-icon-coral" />
                  <div className="cozy-music-empty-title">
                    ซิงก์เพลย์ลิสต์ YouTube Music ข้ามอุปกรณ์
                  </div>
                  <p className="cozy-music-empty-desc">
                    เข้าสู่ระบบด้วยบัญชี Google เดียวกับแอป YouTube Music บนมือถือหรือคอม
                    เพื่อดึงเพลย์ลิสต์ที่คุณสร้าง (รวมถึงเพลย์ลิสต์ส่วนตัว) มาเปิดผ่านตู้ลำโพงยิมอัตโนมัติ
                  </p>
                  <button
                    type="button"
                    onClick={onGoogleSignIn}
                    disabled={isSigningIn}
                    className="cozy-music-btn cozy-music-btn--primary"
                  >
                    {isSigningIn ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <LogIn className="h-3.5 w-3.5" />
                    )}
                    <span>เข้าสู่ระบบด้วย Google</span>
                  </button>
                </div>
              )}

              {/* Tab 2: Synced User YouTube Music Playlists */}
              {activeTab === 'playlists' && isConnected && (
                <>
                  {/* Cross-Device Auto-Sync Status Banner */}
                  <div className="cozy-music-sync-banner">
                    <div className="cozy-music-sync-top">
                      <div className="cozy-music-sync-status">
                        <span className="cozy-music-sync-dot" aria-hidden="true" />
                        <span>
                          ซิงก์ YouTube Music อัตโนมัติ
                          {lastSyncedAt ? ` · อัปเดต ${formatSyncTime(lastSyncedAt)}` : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSyncEverything()}
                        disabled={isLoadingLibrary || Boolean(syncingPlaylistId)}
                        className="cozy-music-btn cozy-music-btn--sm"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${
                            isLoadingLibrary || Boolean(syncingPlaylistId) ? 'animate-spin' : ''
                          }`}
                        />
                        <span>ซิงก์ล่าสุด</span>
                      </button>
                    </div>
                    <div className="cozy-music-sync-hint">
                      สร้างหรือเพิ่มเพลงในแอป YouTube Music ด้วยบัญชี Google เดียวกัน แล้วกลับมาหน้านี้หรือกดซิงก์ล่าสุด
                      ระบบกรองเฉพาะเพลงเต็มให้อัตโนมัติ (ไม่ซิงก์ YouTube Shorts และเล่นเพลย์ลิสต์ส่วนตัวได้)
                    </div>
                  </div>

                  {libraryError && <div className="cozy-music-error">{libraryError}</div>}

                  {selectedPlaylist ? (
                    <>
                      <div className="cozy-music-list-head">
                        <button
                          type="button"
                          onClick={() => setSelectedPlaylist(null)}
                          className="cozy-music-btn cozy-music-btn--sm"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                          <span>เพลย์ลิสต์ทั้งหมด</span>
                        </button>
                        <div className="cozy-music-track-actions">
                          <button
                            type="button"
                            onClick={() => handleTogglePin(selectedPlaylist)}
                            className={`cozy-music-btn cozy-music-btn--icon-sm ${
                              pinnedPlaylist?.id === selectedPlaylist.id
                                ? 'cozy-music-btn--pinned'
                                : ''
                            }`}
                            aria-label="ปักหมุดเพลย์ลิสต์ประจำยิม"
                            title={
                              pinnedPlaylist?.id === selectedPlaylist.id
                                ? 'เลิกปักหมุดเพลย์ลิสต์ประจำยิม'
                                : 'ปักหมุดเป็นเพลย์ลิสต์ประจำยิม'
                            }
                          >
                            <Pin className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={
                              syncingPlaylistId === selectedPlaylist.id ||
                              playlistTracks.length === 0
                            }
                            onClick={() =>
                              void playSyncedPlaylist(selectedPlaylist, {
                                shuffle: true,
                                existingTracks: playlistTracks,
                              })
                            }
                            className="cozy-music-btn cozy-music-btn--sm"
                            title="สุ่มเล่นเพลงทั้งหมดในเพลย์ลิสต์นี้"
                          >
                            <Shuffle className="h-3.5 w-3.5" />
                            <span>สุ่ม</span>
                          </button>
                          <button
                            type="button"
                            disabled={syncingPlaylistId === selectedPlaylist.id}
                            onClick={() =>
                              void playSyncedPlaylist(selectedPlaylist, {
                                startIndex: 0,
                                existingTracks:
                                  playlistTracks.length > 0 ? playlistTracks : undefined,
                              })
                            }
                            className="cozy-music-btn cozy-music-btn--primary cozy-music-btn--sm"
                          >
                            {syncingPlaylistId === selectedPlaylist.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Play className="h-3.5 w-3.5" />
                            )}
                            <span>เล่นทั้งเพลย์ลิสต์</span>
                          </button>
                        </div>
                      </div>

                      {isLoadingLibrary ? (
                        <div className="cozy-music-empty-box">
                          <Loader2 className="h-5 w-5 animate-spin cozy-music-icon-coral" />
                          <span>กำลังซิงก์เพลงใน "{selectedPlaylist.title}"...</span>
                        </div>
                      ) : playlistTracks.length === 0 ? (
                        <div className="cozy-music-empty-box">
                          <span>
                            ไม่พบเพลงเต็มในเพลย์ลิสต์นี้ (ระบบกรอง YouTube Shorts และคลิปที่ไม่ใช่เพลงออกให้แล้ว)
                          </span>
                        </div>
                      ) : (
                        playlistTracks.map((track, idx) => {
                          const isPlaying =
                            Boolean(track.videoId) && activeVideoId === track.videoId;
                          return (
                            <button
                              key={track.id}
                              type="button"
                              onClick={() =>
                                void playSyncedPlaylist(selectedPlaylist, {
                                  startIndex: idx,
                                  existingTracks: playlistTracks,
                                })
                              }
                              className={`cozy-music-track ${
                                isPlaying ? 'cozy-music-track--active' : ''
                              }`}
                            >
                              <div className="cozy-music-thumb">
                                {trackThumb(track) && (
                                  <img
                                    src={trackThumb(track)}
                                    alt=""
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                  />
                                )}
                              </div>
                              <div className="cozy-music-track-info">
                                <div className="cozy-music-track-title">
                                  {idx + 1}. {track.title}
                                </div>
                                <div className="cozy-music-track-sub">
                                  {track.artist}
                                  {track.duration ? ` · ${track.duration}` : ''}
                                </div>
                              </div>
                              {isPlaying ? (
                                <div className="cozy-music-eq" aria-hidden="true">
                                  <span />
                                  <span />
                                  <span />
                                </div>
                              ) : (
                                <Play className="h-4 w-4 shrink-0 cozy-music-icon-amber" />
                              )}
                            </button>
                          );
                        })
                      )}
                    </>
                  ) : (
                    <>
                      {renderPinnedCard()}

                      {isLoadingLibrary && playlists === null ? (
                        <div className="cozy-music-empty-box">
                          <Loader2 className="h-5 w-5 animate-spin cozy-music-icon-coral" />
                          <span>กำลังซิงก์เพลย์ลิสต์จาก YouTube Music...</span>
                        </div>
                      ) : (playlists ?? []).length === 0 ? (
                        <div className="cozy-music-empty-box">
                          <span>
                            ยังไม่พบเพลย์ลิสต์ในบัญชีนี้ ลองสร้างเพลย์ลิสต์ในแอป YouTube Music
                            แล้วกด "ซิงก์ล่าสุด" ได้เลย
                          </span>
                        </div>
                      ) : (
                        (playlists ?? []).map((pl) => {
                          const isPinned = pinnedPlaylist?.id === pl.id;
                          const isSyncingThis = syncingPlaylistId === pl.id;
                          const isPlayingThis = activeTrack?.playlistId === pl.id;
                          return (
                            <div
                              key={pl.id}
                              className={`cozy-music-track ${
                                isPlayingThis ? 'cozy-music-track--active' : ''
                              }`}
                              onClick={() => void handleOpenPlaylist(pl)}
                              role="button"
                              tabIndex={0}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  void handleOpenPlaylist(pl);
                                }
                              }}
                            >
                              <div className="cozy-music-thumb">
                                {pl.thumbnailUrl ? (
                                  <img
                                    src={pl.thumbnailUrl}
                                    alt=""
                                    loading="lazy"
                                    referrerPolicy="no-referrer"
                                  />
                                ) : (
                                  <div className="cozy-music-thumb-fallback">
                                    <ListMusic className="h-5 w-5" />
                                  </div>
                                )}
                              </div>
                              <div className="cozy-music-track-info">
                                <div className="cozy-music-track-title">{pl.title}</div>
                                <div className="cozy-music-track-meta-row">
                                  <span className="cozy-music-track-sub">{pl.itemCount} เพลง</span>
                                  {renderPrivacyBadge(pl.privacyStatus)}
                                </div>
                              </div>
                              <div className="cozy-music-track-actions">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleTogglePin(pl);
                                  }}
                                  aria-label={`ปักหมุด ${pl.title}`}
                                  title={
                                    isPinned
                                      ? 'เลิกปักหมุดเพลย์ลิสต์ประจำยิม'
                                      : 'ปักหมุดเป็นเพลย์ลิสต์ประจำยิม'
                                  }
                                  className={`cozy-music-btn cozy-music-btn--icon-sm ${
                                    isPinned ? 'cozy-music-btn--pinned' : ''
                                  }`}
                                >
                                  <Pin className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={isSyncingThis}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void playSyncedPlaylist(pl);
                                  }}
                                  className="cozy-music-btn cozy-music-btn--accent cozy-music-btn--sm"
                                  title="ซิงก์เพลงล่าสุดและเปิดเล่นทั้งเพลย์ลิสต์ทันที"
                                >
                                  {isSyncingThis ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Play className="h-3.5 w-3.5" />
                                  )}
                                  <span>{isPlayingThis ? 'ซิงก์ใหม่' : 'เล่นเลย'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </>
                  )}
                </>
              )}

              {/* Tab 3: Liked Music/Videos */}
              {activeTab === 'liked' && isConnected && (
                <>
                  <div className="cozy-music-list-head">
                    <span className="cozy-music-list-meta">
                      เฉพาะเพลงที่กดถูกใจบน YouTube Music (ตัด YouTube Shorts ออกแล้ว)
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadLiked(true)}
                      disabled={isLoadingLibrary}
                      className="cozy-music-btn cozy-music-btn--sm"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isLoadingLibrary ? 'animate-spin' : ''}`}
                      />
                      <span>ซิงก์ล่าสุด</span>
                    </button>
                  </div>
                  {libraryError && <div className="cozy-music-error">{libraryError}</div>}

                  {isLoadingLibrary && likedTracks === null ? (
                    <div className="cozy-music-empty-box">
                      <Loader2 className="h-5 w-5 animate-spin cozy-music-icon-coral" />
                      <span>กำลังซิงก์เฉพาะเพลงที่ถูกใจ (กรอง Shorts ออก)...</span>
                    </div>
                  ) : (likedTracks ?? []).length === 0 ? (
                    <div className="cozy-music-empty-box">
                      <span>ยังไม่พบเพลงที่กดถูกใจในบัญชีนี้ (ระบบตัด YouTube Shorts และวิดีโอทั่วไปออกแล้ว)</span>
                    </div>
                  ) : (
                    (likedTracks ?? []).map((track, idx) => {
                      const isPlaying = Boolean(track.videoId) && activeVideoId === track.videoId;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playInteract();
                            const queueEntries = (likedTracks ?? [])
                              .filter((t) => Boolean(t.videoId && /^[a-zA-Z0-9_-]{11}$/.test(t.videoId)))
                              .map((t) => ({
                                videoId: t.videoId!,
                                title: t.title,
                                artist: t.artist || 'YouTube Music',
                                thumbnailUrl: t.thumbnailUrl,
                              }));
                            const clickedIdx = queueEntries.findIndex(
                              (entry) => entry.videoId === track.videoId
                            );
                            onSelectTrack({
                              ...track,
                              title: 'เพลงที่ถูกใจ (YouTube Music)',
                              category: 'เพลงที่ถูกใจ',
                              queueTracks: queueEntries.length > 0 ? queueEntries : undefined,
                              queueIndex: clickedIdx >= 0 ? clickedIdx : idx,
                              syncedAt: Date.now(),
                            });
                          }}
                          className={`cozy-music-track ${
                            isPlaying ? 'cozy-music-track--active' : ''
                          }`}
                        >
                          <div className="cozy-music-thumb">
                            {trackThumb(track) && (
                              <img
                                src={trackThumb(track)}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            )}
                          </div>
                          <div className="cozy-music-track-info">
                            <div className="cozy-music-track-title">{track.title}</div>
                            <div className="cozy-music-track-sub">
                              {track.artist}
                              {track.duration ? ` · ${track.duration}` : ''}
                            </div>
                          </div>
                          {isPlaying ? (
                            <div className="cozy-music-eq" aria-hidden="true">
                              <span />
                              <span />
                              <span />
                            </div>
                          ) : (
                            <Play className="h-4 w-4 shrink-0 cozy-music-icon-amber" />
                          )}
                        </button>
                      );
                    })
                  )}
                </>
              )}

              {/* Tab 4: Live YouTube Music Search */}
              {activeTab === 'search' && isConnected && (
                <>
                  {libraryError && <div className="cozy-music-error">{libraryError}</div>}

                  {!hasSearched && (
                    <div className="cozy-music-empty-box">
                      <Music2 className="h-7 w-7 cozy-music-icon-peach" />
                      <div className="cozy-music-search-heading">
                        ลองค้นหาแนวเพลงออกกำลังกายยอดนิยม
                      </div>
                      <div className="cozy-music-chips">
                        {QUICK_SEARCH_CHIPS.map((chip) => (
                          <button
                            key={chip}
                            type="button"
                            onClick={() => void handleSearch(chip)}
                            className="cozy-music-cat-btn"
                          >
                            {chip}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {isLoadingLibrary && (
                    <div className="cozy-music-empty-box">
                      <Loader2 className="h-5 w-5 animate-spin cozy-music-icon-coral" />
                      <span>กำลังค้นหาบน YouTube Music...</span>
                    </div>
                  )}

                  {!isLoadingLibrary && hasSearched && searchResults.length === 0 && (
                    <div className="cozy-music-empty-box">
                      <span>ไม่พบเพลงที่ตรงกับคำค้นหา ลองเปลี่ยนคำค้นหาดูนะครับ</span>
                    </div>
                  )}

                  {!isLoadingLibrary &&
                    searchResults.map((track) => {
                      const isPlaying = Boolean(track.videoId) && activeVideoId === track.videoId;
                      return (
                        <button
                          key={track.id}
                          type="button"
                          onClick={() => {
                            soundEngine.playInteract();
                            onSelectTrack(track);
                          }}
                          className={`cozy-music-track ${
                            isPlaying ? 'cozy-music-track--active' : ''
                          }`}
                        >
                          <div className="cozy-music-thumb">
                            {trackThumb(track) && (
                              <img
                                src={trackThumb(track)}
                                alt=""
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            )}
                          </div>
                          <div className="cozy-music-track-info">
                            <div className="cozy-music-track-title">{track.title}</div>
                            <div className="cozy-music-track-sub">
                              {track.artist}
                              {track.duration ? ` · ${track.duration}` : ''}
                            </div>
                          </div>
                          {isPlaying ? (
                            <div className="cozy-music-eq" aria-hidden="true">
                              <span />
                              <span />
                              <span />
                            </div>
                          ) : (
                            <Play className="h-4 w-4 shrink-0 cozy-music-icon-amber" />
                          )}
                        </button>
                      );
                    })}
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
