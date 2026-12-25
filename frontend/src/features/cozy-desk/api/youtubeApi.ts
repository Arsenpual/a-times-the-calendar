import type { TvFeedItem, YouTubePlaylist } from '../types/game';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

export class YouTubeApiError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

interface YouTubeThumbnailSet {
  high?: { url?: string };
  medium?: { url?: string };
  default?: { url?: string };
}

function pickThumb(thumbs?: YouTubeThumbnailSet, videoId?: string): string {
  return (
    thumbs?.high?.url ||
    thumbs?.medium?.url ||
    thumbs?.default?.url ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '')
  );
}

function parseIsoDurationSeconds(iso?: string): number | undefined {
  if (!iso) return undefined;
  const match = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return undefined;
  const h = Number(match[1] ?? 0);
  const m = Number(match[2] ?? 0);
  const s = Number(match[3] ?? 0);
  const total = h * 3600 + m * 60 + s;
  return total > 0 ? total : undefined;
}

function parseIsoDuration(iso?: string): string | undefined {
  const total = parseIsoDurationSeconds(iso);
  if (!total) return undefined;
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

const YOUTUBE_SHORT_SIGNAL_RE =
  /(?:^|[\s([{\-])#(?:shorts?|youtubeshorts?|ytshorts?)\b|youtube\.com\/shorts\//i;
const MUSIC_CHANNEL_RE = /-\s*Topic$|\bVEVO\b/i;
const MUSIC_EXTENDED_CHANNEL_RE =
  /-\s*Topic$|\b(?:VEVO|Music|Records|Official|Audio|Sound|Beats|Lofi|Lo-Fi)\b/i;
const MUSIC_TITLE_HINT_RE =
  /\b(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|mv|m\/v|ost|remix|cover|mashup|mix|playlist|phonk|lofi|lo-fi|beats|instrumental|acoustic|karaoke|unplugged|live\s*session|ft\.|feat\.)\b|เพลง|มิวสิควิดีโอ|คัฟเวอร์|รีมิกซ์|รวมเพลง|เนื้อเพลง/i;
const MIN_MUSIC_DURATION_SECONDS = 66;

interface YouTubeVideoDetailItem {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
    channelTitle?: string;
    categoryId?: string;
    tags?: string[];
    publishedAt?: string;
    liveBroadcastContent?: string;
    thumbnails?: YouTubeThumbnailSet;
  };
  contentDetails?: {
    duration?: string;
  };
}

function isYouTubeShortVideo(item: YouTubeVideoDetailItem): boolean {
  const isLive = item.snippet?.liveBroadcastContent === 'live';
  const durationSec = parseIsoDurationSeconds(item.contentDetails?.duration);

  if (!isLive && durationSec !== undefined && durationSec < MIN_MUSIC_DURATION_SECONDS) {
    return true;
  }

  const title = item.snippet?.title ?? '';
  const description = item.snippet?.description ?? '';
  const tags = item.snippet?.tags ?? [];

  if (YOUTUBE_SHORT_SIGNAL_RE.test(title) || YOUTUBE_SHORT_SIGNAL_RE.test(description)) {
    return true;
  }
  if (tags.some((tag) => /^(?:shorts?|youtubeshorts?|ytshorts?)$/i.test(tag.trim()))) {
    return true;
  }

  return false;
}

function isMusicTrackItem(item: YouTubeVideoDetailItem, strict: boolean): boolean {
  if (isYouTubeShortVideo(item)) return false;

  const categoryId = item.snippet?.categoryId;
  const channel = item.snippet?.channelTitle ?? '';
  const title = item.snippet?.title ?? '';

  if (categoryId === '10' || MUSIC_CHANNEL_RE.test(channel)) {
    return true;
  }
  if (strict) {
    return false;
  }

  return MUSIC_EXTENDED_CHANNEL_RE.test(channel) || MUSIC_TITLE_HINT_RE.test(title);
}

async function fetchVideoDetailsByIds(
  accessToken: string,
  videoIds: string[]
): Promise<Map<string, YouTubeVideoDetailItem>> {
  const uniqueIds = Array.from(new Set(videoIds)).filter((id) =>
    /^[a-zA-Z0-9_-]{11}$/.test(id)
  );
  const map = new Map<string, YouTubeVideoDetailItem>();
  if (uniqueIds.length === 0) return map;

  interface VideosDetailResponse {
    items?: YouTubeVideoDetailItem[];
  }

  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50);
    const data = await ytFetch<VideosDetailResponse>(
      `/videos?part=snippet,contentDetails&id=${encodeURIComponent(chunk.join(','))}`,
      accessToken
    );
    for (const item of data.items ?? []) {
      if (item.id) {
        map.set(item.id, item);
      }
    }
  }
  return map;
}

async function ytFetch<T>(path: string, accessToken: string): Promise<T> {
  const res = await fetch(`${YT_API_BASE}${path}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    let reason = '';
    try {
      const errJson = (await res.json()) as {
        error?: { message?: string; errors?: Array<{ reason?: string }> };
      };
      reason = errJson.error?.errors?.[0]?.reason || errJson.error?.message || '';
    } catch {
      // Ignore non-JSON error body
    }

    if (res.status === 401) {
      throw new YouTubeApiError(
        401,
        'เซสชันการเข้าสู่ระบบหมดอายุ กรุณากด Sign in with Google ใหม่อีกครั้ง'
      );
    }
    if (res.status === 403) {
      if (reason.includes('quota')) {
        throw new YouTubeApiError(
          403,
          'โควต้า YouTube API วันนี้เต็มชั่วคราว กรุณาลองใหม่ภายหลัง'
        );
      }
      throw new YouTubeApiError(
        403,
        'ยังไม่มีสิทธิ์ดึงข้อมูล YouTube กรุณาตรวจสอบว่าได้เปิดใช้งาน YouTube Data API v3 และอนุญาตสิทธิ์แล้ว'
      );
    }
    throw new YouTubeApiError(
      res.status,
      `ไม่สามารถโหลดฟีดจาก YouTube ได้ (${res.status})`
    );
  }

  return (await res.json()) as T;
}

/**
 * Fetches recent videos from the signed-in user's YouTube subscriptions.
 * Uses uploads playlist IDs (UC... -> UU...) for fast, low-quota personalized feed loading.
 */
export async function fetchSubscriptionFeed(
  accessToken: string
): Promise<TvFeedItem[]> {
  interface SubResponse {
    items?: Array<{
      snippet?: {
        title?: string;
        resourceId?: { channelId?: string };
      };
    }>;
  }

  const subs = await ytFetch<SubResponse>(
    '/subscriptions?part=snippet&mine=true&maxResults=12&order=relevance',
    accessToken
  );

  const channelIds = (subs.items ?? [])
    .map((item) => item.snippet?.resourceId?.channelId)
    .filter((id): id is string => Boolean(id && id.startsWith('UC')))
    .slice(0, 8);

  if (channelIds.length === 0) {
    return [];
  }

  interface PlaylistItemsResponse {
    items?: Array<{
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        thumbnails?: YouTubeThumbnailSet;
        resourceId?: { videoId?: string };
      };
    }>;
  }

  const results = await Promise.allSettled(
    channelIds.map((channelId) => {
      const uploadsPlaylistId = `UU${channelId.slice(2)}`;
      return ytFetch<PlaylistItemsResponse>(
        `/playlistItems?part=snippet&playlistId=${encodeURIComponent(uploadsPlaylistId)}&maxResults=3`,
        accessToken
      );
    })
  );

  const seen = new Set<string>();
  const videos: TvFeedItem[] = [];

  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const item of r.value.items ?? []) {
      const videoId = item.snippet?.resourceId?.videoId;
      const title = item.snippet?.title;
      if (
        !videoId ||
        !title ||
        title === 'Private video' ||
        title === 'Deleted video' ||
        seen.has(videoId)
      ) {
        continue;
      }
      seen.add(videoId);
      videos.push({
        id: `sub-${videoId}`,
        videoId,
        title,
        channel: item.snippet?.channelTitle || 'YouTube',
        category: 'ฟีดติดตาม',
        publishedAt: item.snippet?.publishedAt,
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
      });
    }
  }

  videos.sort((a, b) => {
    const ta = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const tb = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return tb - ta;
  });

  return videos.slice(0, 24);
}

/**
 * Fetches the signed-in user's liked videos (general TV feed).
 */
export async function fetchLikedVideos(
  accessToken: string
): Promise<TvFeedItem[]> {
  interface VideosResponse {
    items?: YouTubeVideoDetailItem[];
  }

  const data = await ytFetch<VideosResponse>(
    '/videos?part=snippet,contentDetails&myRating=like&maxResults=18',
    accessToken
  );

  return (data.items ?? [])
    .filter((item): item is YouTubeVideoDetailItem & { id: string } => Boolean(item.id))
    .map((item) => {
      const isLive = item.snippet?.liveBroadcastContent === 'live';
      return {
        id: `liked-${item.id}`,
        videoId: item.id,
        title: item.snippet?.title || 'วิดีโอที่ถูกใจ',
        channel: item.snippet?.channelTitle || 'YouTube',
        category: 'วิดีโอที่ถูกใจ',
        publishedAt: item.snippet?.publishedAt,
        duration: isLive ? undefined : parseIsoDuration(item.contentDetails?.duration),
        isLive,
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, item.id),
      };
    });
}

/**
 * Fetches ONLY liked music tracks (YouTube Music / category 10), strictly excluding
 * YouTube Shorts and non-music videos. Paginates up to 4 pages so recent Shorts don't hide songs.
 */
export async function fetchLikedMusic(
  accessToken: string
): Promise<TvFeedItem[]> {
  interface LikedVideosPageResponse {
    items?: YouTubeVideoDetailItem[];
    nextPageToken?: string;
  }

  const musicItems: TvFeedItem[] = [];
  const seen = new Set<string>();
  let pageToken: string | undefined;
  const MAX_PAGES = 4;
  const TARGET_COUNT = 30;

  for (let page = 0; page < MAX_PAGES && musicItems.length < TARGET_COUNT; page += 1) {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const data = await ytFetch<LikedVideosPageResponse>(
      `/videos?part=snippet,contentDetails&myRating=like&maxResults=50${pageParam}`,
      accessToken
    );

    for (const item of data.items ?? []) {
      if (!item.id || seen.has(item.id)) continue;
      if (!isMusicTrackItem(item, true)) continue;
      seen.add(item.id);

      const isLive = item.snippet?.liveBroadcastContent === 'live';
      musicItems.push({
        id: `liked-music-${item.id}`,
        videoId: item.id,
        title: item.snippet?.title || 'เพลงที่ถูกใจ',
        channel: item.snippet?.channelTitle || 'YouTube Music',
        category: 'เพลงที่ถูกใจ',
        publishedAt: item.snippet?.publishedAt,
        duration: isLive ? undefined : parseIsoDuration(item.contentDetails?.duration),
        isLive,
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, item.id),
      });

      if (musicItems.length >= TARGET_COUNT) break;
    }

    pageToken = data.nextPageToken;
    if (!pageToken) break;
  }

  return musicItems;
}

/**
 * Fetches the signed-in user's personal YouTube & YouTube Music playlists
 * (including Private, Unlisted, and Public playlists created on other devices).
 */
export async function fetchMyPlaylists(
  accessToken: string
): Promise<YouTubePlaylist[]> {
  interface PlaylistsResponse {
    items?: Array<{
      id?: string;
      snippet?: {
        title?: string;
        thumbnails?: YouTubeThumbnailSet;
      };
      contentDetails?: {
        itemCount?: number;
      };
      status?: {
        privacyStatus?: string;
      };
    }>;
  }

  const data = await ytFetch<PlaylistsResponse>(
    '/playlists?part=snippet,contentDetails,status&mine=true&maxResults=50',
    accessToken
  );

  return (data.items ?? [])
    .filter((item): item is typeof item & { id: string } => Boolean(item.id))
    .map((item) => ({
      id: item.id,
      title: item.snippet?.title || 'เพลย์ลิสต์',
      itemCount: item.contentDetails?.itemCount ?? 0,
      thumbnailUrl: pickThumb(item.snippet?.thumbnails),
      privacyStatus: item.status?.privacyStatus,
    }));
}

/**
 * Fetches videos inside a selected YouTube playlist (general TV feed, up to 50 items).
 */
export async function fetchPlaylistVideos(
  accessToken: string,
  playlistId: string,
  playlistTitle: string
): Promise<TvFeedItem[]> {
  interface PlaylistItemsResponse {
    items?: Array<{
      snippet?: {
        title?: string;
        channelTitle?: string;
        videoOwnerChannelTitle?: string;
        publishedAt?: string;
        thumbnails?: YouTubeThumbnailSet;
        resourceId?: { videoId?: string };
      };
    }>;
  }

  const data = await ytFetch<PlaylistItemsResponse>(
    `/playlistItems?part=snippet&playlistId=${encodeURIComponent(playlistId)}&maxResults=50`,
    accessToken
  );

  return (data.items ?? [])
    .map((item) => {
      const videoId = item.snippet?.resourceId?.videoId;
      const title = item.snippet?.title;
      if (!videoId || !title || title === 'Private video' || title === 'Deleted video') {
        return null;
      }
      return {
        id: `pl-${playlistId}-${videoId}`,
        videoId,
        title,
        channel:
          item.snippet?.videoOwnerChannelTitle ||
          item.snippet?.channelTitle ||
          'YouTube Music',
        category: playlistTitle,
        publishedAt: item.snippet?.publishedAt,
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
      } as TvFeedItem;
    })
    .filter((v): v is TvFeedItem => Boolean(v));
}

/**
 * Fetches ONLY music tracks inside a YouTube / YouTube Music playlist,
 * hydrating video metadata in one batch call to strictly exclude YouTube Shorts and non-music clips.
 */
export async function fetchPlaylistMusic(
  accessToken: string,
  playlistId: string,
  playlistTitle: string
): Promise<TvFeedItem[]> {
  const rawItems = await fetchPlaylistVideos(accessToken, playlistId, playlistTitle);
  if (rawItems.length === 0) return [];

  const detailsMap = await fetchVideoDetailsByIds(
    accessToken,
    rawItems.map((item) => item.videoId)
  );

  const filtered: TvFeedItem[] = [];
  for (const item of rawItems) {
    const detail = detailsMap.get(item.videoId);
    if (!detail) {
      // If details unavailable, at least exclude obvious #shorts titles
      if (!YOUTUBE_SHORT_SIGNAL_RE.test(item.title)) {
        filtered.push(item);
      }
      continue;
    }

    if (!isMusicTrackItem(detail, false)) {
      continue;
    }

    const isLive = detail.snippet?.liveBroadcastContent === 'live';
    filtered.push({
      ...item,
      channel: detail.snippet?.channelTitle || item.channel,
      duration: isLive ? undefined : parseIsoDuration(detail.contentDetails?.duration),
      isLive,
    });
  }

  return filtered;
}

/**
 * Searches real YouTube videos across the entire platform using the user's OAuth token.
 */
export async function searchYouTubeVideos(
  accessToken: string,
  query: string
): Promise<TvFeedItem[]> {
  interface SearchResponse {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        liveBroadcastContent?: string;
        thumbnails?: YouTubeThumbnailSet;
      };
    }>;
  }

  const data = await ytFetch<SearchResponse>(
    `/search?part=snippet&type=video&maxResults=15&q=${encodeURIComponent(query.trim())}`,
    accessToken
  );

  return (data.items ?? [])
    .map((item) => {
      const videoId = item.id?.videoId;
      if (!videoId) return null;
      return {
        id: `search-${videoId}`,
        videoId,
        title: decodeHtmlEntities(item.snippet?.title || 'YouTube Video'),
        channel: decodeHtmlEntities(item.snippet?.channelTitle || 'YouTube'),
        category: 'ผลค้นหา YouTube',
        publishedAt: item.snippet?.publishedAt,
        isLive: item.snippet?.liveBroadcastContent === 'live',
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
      } as TvFeedItem;
    })
    .filter((v): v is TvFeedItem => Boolean(v));
}

/**
 * Searches music tracks & workout mixes on YouTube / YouTube Music (category 10 = Music),
 * strictly excluding YouTube Shorts and hydrating real track durations.
 */
export async function searchYouTubeMusic(
  accessToken: string,
  query: string
): Promise<TvFeedItem[]> {
  interface SearchResponse {
    items?: Array<{
      id?: { videoId?: string };
      snippet?: {
        title?: string;
        channelTitle?: string;
        publishedAt?: string;
        liveBroadcastContent?: string;
        thumbnails?: YouTubeThumbnailSet;
      };
    }>;
  }

  const data = await ytFetch<SearchResponse>(
    `/search?part=snippet&type=video&videoCategoryId=10&maxResults=25&q=${encodeURIComponent(query.trim())}`,
    accessToken
  );

  const rawItems = (data.items ?? [])
    .map((item) => {
      const videoId = item.id?.videoId;
      if (!videoId) return null;
      return {
        id: `ym-search-${videoId}`,
        videoId,
        title: decodeHtmlEntities(item.snippet?.title || 'YouTube Music'),
        channel: decodeHtmlEntities(item.snippet?.channelTitle || 'YouTube Music'),
        category: 'ผลค้นหา Google / YouTube Music',
        publishedAt: item.snippet?.publishedAt,
        isLive: item.snippet?.liveBroadcastContent === 'live',
        thumbnailUrl: pickThumb(item.snippet?.thumbnails, videoId),
      } as TvFeedItem;
    })
    .filter((v): v is TvFeedItem => Boolean(v));

  if (rawItems.length === 0) return [];

  const detailsMap = await fetchVideoDetailsByIds(
    accessToken,
    rawItems.map((item) => item.videoId)
  );

  const filtered: TvFeedItem[] = [];
  for (const item of rawItems) {
    const detail = detailsMap.get(item.videoId);
    if (detail) {
      if (isYouTubeShortVideo(detail)) continue;
      const isLive = detail.snippet?.liveBroadcastContent === 'live';
      filtered.push({
        ...item,
        duration: isLive ? undefined : parseIsoDuration(detail.contentDetails?.duration),
        isLive,
      });
    } else if (!YOUTUBE_SHORT_SIGNAL_RE.test(item.title)) {
      filtered.push(item);
    }
  }

  return filtered;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}
