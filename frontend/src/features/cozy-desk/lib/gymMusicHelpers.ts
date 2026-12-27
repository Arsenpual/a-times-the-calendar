import type {
  GymMusicQueueEntry,
  GymMusicTrack,
  TvFeedItem,
  YouTubePlaylist,
} from '../types/game';
import { cozyStorageKey } from '../../../domains/ai/cozyApi';

export type MusicTabId = 'gym_mix' | 'playlists' | 'liked' | 'search';

export const PINNED_PLAYLIST_STORAGE_KEY = 'cozy_desk_gym_pinned_playlist_v1';
export const AUTO_SYNC_MIN_INTERVAL_MS = 10_000;
export const MAX_EMBED_QUEUE_IDS = 50;

export const QUICK_SEARCH_CHIPS = [
  'Workout Motivation Music Mix',
  'Gym Phonk & Trap Beats',
  'Cardio Running Pop Hits',
  'Thai Workout Songs',
  'Yoga Stretching Chill Instrumental',
];

export function loadPinnedPlaylist(): YouTubePlaylist | null {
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

export function savePinnedPlaylist(pl: YouTubePlaylist | null): void {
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

export function formatSyncTime(ts: number | null): string {
  if (!ts) return '';
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} น.`;
}

export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function parseGoogleMusicInput(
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

export function buildEmbedUrl(track: GymMusicTrack): string {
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

export function trackThumb(track: GymMusicTrack): string {
  if (track.thumbnailUrl) return track.thumbnailUrl;
  if (track.videoId) return `https://i.ytimg.com/vi/${track.videoId}/hqdefault.jpg`;
  return '';
}

export function tvItemToTrack(item: TvFeedItem): GymMusicTrack {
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

export function tvItemToQueueEntry(item: TvFeedItem): GymMusicQueueEntry | null {
  if (!item.videoId || !/^[a-zA-Z0-9_-]{11}$/.test(item.videoId)) return null;
  return {
    videoId: item.videoId,
    title: item.title,
    artist: item.channel || 'YouTube Music',
    thumbnailUrl: item.thumbnailUrl,
  };
}
