import {
  ArrowLeft,
  EyeOff,
  Globe,
  ListMusic,
  Loader2,
  Lock,
  Pin,
  Play,
  RefreshCw,
  Shuffle,
} from 'lucide-react';
import type { GymMusicTrack, YouTubePlaylist } from '../types/game';
import { formatSyncTime, trackThumb } from '../lib/gymMusicHelpers';

export function renderPrivacyBadge(privacyStatus?: string) {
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

interface PinnedPlaylistCardProps {
  pinnedPlaylist: YouTubePlaylist | null;
  isConnected: boolean;
  activeTrack: GymMusicTrack | null;
  syncingPlaylistId: string | null;
  onPlaySyncedPlaylist: (
    pl: YouTubePlaylist,
    options?: { startIndex?: number; shuffle?: boolean; existingTracks?: GymMusicTrack[] }
  ) => void;
  onTogglePin: (pl: YouTubePlaylist) => void;
}

export function PinnedPlaylistCard({
  pinnedPlaylist,
  isConnected,
  activeTrack,
  syncingPlaylistId,
  onPlaySyncedPlaylist,
  onTogglePin,
}: PinnedPlaylistCardProps) {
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
            onClick={() => onPlaySyncedPlaylist(pinnedPlaylist)}
            className="cozy-music-btn cozy-music-btn--primary cozy-music-btn--sm"
            title="ดึงเพลงล่าสุดจาก YouTube Music แล้วเปิดเล่นทันที"
          >
            {isSyncingPinned ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            <span>
              {isConnected ? (isPlayingPinned ? 'ซิงก์ใหม่' : 'ซิงก์ & เล่น') : 'เชื่อมต่อเพื่อเล่น'}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onTogglePin(pinnedPlaylist)}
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
}

interface GymMusicPlaylistTabProps {
  isConnected: boolean;
  activeTrack: GymMusicTrack | null;
  activeVideoId: string;
  pinnedPlaylist: YouTubePlaylist | null;
  playlists: YouTubePlaylist[] | null;
  selectedPlaylist: YouTubePlaylist | null;
  playlistTracks: GymMusicTrack[];
  isLoadingLibrary: boolean;
  syncingPlaylistId: string | null;
  lastSyncedAt: number | null;
  libraryError: string | null;
  onPlaySyncedPlaylist: (
    pl: YouTubePlaylist,
    options?: { startIndex?: number; shuffle?: boolean; existingTracks?: GymMusicTrack[] }
  ) => void;
  onTogglePin: (pl: YouTubePlaylist) => void;
  onOpenPlaylist: (pl: YouTubePlaylist) => void;
  onBackToAllPlaylists: () => void;
  onSyncEverything: () => void;
}

export function GymMusicPlaylistTab({
  isConnected,
  activeTrack,
  activeVideoId,
  pinnedPlaylist,
  playlists,
  selectedPlaylist,
  playlistTracks,
  isLoadingLibrary,
  syncingPlaylistId,
  lastSyncedAt,
  libraryError,
  onPlaySyncedPlaylist,
  onTogglePin,
  onOpenPlaylist,
  onBackToAllPlaylists,
  onSyncEverything,
}: GymMusicPlaylistTabProps) {
  return (
    <>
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
            onClick={onSyncEverything}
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
              onClick={onBackToAllPlaylists}
              className="cozy-music-btn cozy-music-btn--sm"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>เพลย์ลิสต์ทั้งหมด</span>
            </button>
            <div className="cozy-music-track-actions">
              <button
                type="button"
                onClick={() => onTogglePin(selectedPlaylist)}
                className={`cozy-music-btn cozy-music-btn--icon-sm ${
                  pinnedPlaylist?.id === selectedPlaylist.id ? 'cozy-music-btn--pinned' : ''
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
                disabled={syncingPlaylistId === selectedPlaylist.id || playlistTracks.length === 0}
                onClick={() =>
                  onPlaySyncedPlaylist(selectedPlaylist, {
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
                  onPlaySyncedPlaylist(selectedPlaylist, {
                    startIndex: 0,
                    existingTracks: playlistTracks.length > 0 ? playlistTracks : undefined,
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
              <span>กำลังซิงก์เพลงใน &quot;{selectedPlaylist.title}&quot;...</span>
            </div>
          ) : playlistTracks.length === 0 ? (
            <div className="cozy-music-empty-box">
              <span>
                ไม่พบเพลงเต็มในเพลย์ลิสต์นี้ (ระบบกรอง YouTube Shorts และคลิปที่ไม่ใช่เพลงออกให้แล้ว)
              </span>
            </div>
          ) : (
            playlistTracks.map((track, idx) => {
              const isPlaying = Boolean(track.videoId) && activeVideoId === track.videoId;
              return (
                <button
                  key={track.id}
                  type="button"
                  onClick={() =>
                    onPlaySyncedPlaylist(selectedPlaylist, {
                      startIndex: idx,
                      existingTracks: playlistTracks,
                    })
                  }
                  className={`cozy-music-track ${isPlaying ? 'cozy-music-track--active' : ''}`}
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
          <PinnedPlaylistCard
            pinnedPlaylist={pinnedPlaylist}
            isConnected={isConnected}
            activeTrack={activeTrack}
            syncingPlaylistId={syncingPlaylistId}
            onPlaySyncedPlaylist={onPlaySyncedPlaylist}
            onTogglePin={onTogglePin}
          />

          {isLoadingLibrary && playlists === null ? (
            <div className="cozy-music-empty-box">
              <Loader2 className="h-5 w-5 animate-spin cozy-music-icon-coral" />
              <span>กำลังซิงก์เพลย์ลิสต์จาก YouTube Music...</span>
            </div>
          ) : (playlists ?? []).length === 0 ? (
            <div className="cozy-music-empty-box">
              <span>
                ยังไม่พบเพลย์ลิสต์ในบัญชีนี้ ลองสร้างเพลย์ลิสต์ในแอป YouTube Music
                แล้วกด &quot;ซิงก์ล่าสุด&quot; ได้เลย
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
                  onClick={() => onOpenPlaylist(pl)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onOpenPlaylist(pl);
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
                        onTogglePin(pl);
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
                        onPlaySyncedPlaylist(pl);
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
  );
}
