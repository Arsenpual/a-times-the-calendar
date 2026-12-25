import {
  Disc3,
  Heart,
  ListMusic,
  Loader2,
  LogIn,
  Music2,
  Play,
  RefreshCw,
  Search,
  Speaker,
  Trash2,
} from 'lucide-react';
import type { GymMusicTrack, YouTubePlaylist } from '../types/game';
import { soundEngine } from '../lib/sound';
import {
  type MusicTabId,
  QUICK_SEARCH_CHIPS,
  trackThumb,
} from '../lib/gymMusicHelpers';
import { GymMusicPlaylistTab, PinnedPlaylistCard } from './GymMusicPlaylistTab';

interface GymMusicLibraryTabsProps {
  isConnected: boolean;
  isSigningIn: boolean;
  activeTab: MusicTabId;
  categories: string[];
  selectedCategory: string;
  filteredLocalTracks: GymMusicTrack[];
  activeTrack: GymMusicTrack | null;
  activeVideoId: string;
  pinnedPlaylist: YouTubePlaylist | null;
  playlists: YouTubePlaylist[] | null;
  selectedPlaylist: YouTubePlaylist | null;
  playlistTracks: GymMusicTrack[];
  likedTracks: GymMusicTrack[] | null;
  searchQuery: string;
  searchResults: GymMusicTrack[];
  hasSearched: boolean;
  isLoadingLibrary: boolean;
  syncingPlaylistId: string | null;
  lastSyncedAt: number | null;
  libraryError: string | null;
  onChangeTab: (tab: MusicTabId) => void;
  onSelectCategory: (cat: string) => void;
  onGoogleSignIn: () => void;
  onSelectTrack: (track: GymMusicTrack) => void;
  onDeleteCustomTrack: (id: string) => void;
  onPlaySyncedPlaylist: (
    pl: YouTubePlaylist,
    options?: { startIndex?: number; shuffle?: boolean; existingTracks?: GymMusicTrack[] }
  ) => void;
  onTogglePin: (pl: YouTubePlaylist) => void;
  onOpenPlaylist: (pl: YouTubePlaylist) => void;
  onBackToAllPlaylists: () => void;
  onSyncEverything: () => void;
  onReloadLiked: () => void;
  onSearchQueryChange: (q: string) => void;
  onSearch: (queryOverride?: string) => void;
}

export function GymMusicLibraryTabs({
  isConnected,
  isSigningIn,
  activeTab,
  categories,
  selectedCategory,
  filteredLocalTracks,
  activeTrack,
  activeVideoId,
  pinnedPlaylist,
  playlists,
  selectedPlaylist,
  playlistTracks,
  likedTracks,
  searchQuery,
  searchResults,
  hasSearched,
  isLoadingLibrary,
  syncingPlaylistId,
  lastSyncedAt,
  libraryError,
  onChangeTab,
  onSelectCategory,
  onGoogleSignIn,
  onSelectTrack,
  onDeleteCustomTrack,
  onPlaySyncedPlaylist,
  onTogglePin,
  onOpenPlaylist,
  onBackToAllPlaylists,
  onSyncEverything,
  onReloadLiked,
  onSearchQueryChange,
  onSearch,
}: GymMusicLibraryTabsProps) {
  return (
    <div className="cozy-music-library-col">
      <div role="tablist" aria-label="หมวดหมู่เพลง Google Music" className="cozy-music-tabs">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'playlists'}
          onClick={() => {
            soundEngine.playInteract();
            onChangeTab('playlists');
            onBackToAllPlaylists();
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
            onChangeTab('gym_mix');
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
            onChangeTab('liked');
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
            onChangeTab('search');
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
            onSearch();
          }}
          className="cozy-music-search-bar"
        >
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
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
            <PinnedPlaylistCard
              pinnedPlaylist={pinnedPlaylist}
              isConnected={isConnected}
              activeTrack={activeTrack}
              syncingPlaylistId={syncingPlaylistId}
              onPlaySyncedPlaylist={onPlaySyncedPlaylist}
              onTogglePin={onTogglePin}
            />

            <div className="cozy-music-cat-row">
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => onSelectCategory(cat)}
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
              const handleActivateTrack = () => {
                if (track.playlistId && isConnected) {
                  onPlaySyncedPlaylist({
                    id: track.playlistId,
                    title: track.title,
                    thumbnailUrl: track.thumbnailUrl ?? '',
                    itemCount: 0,
                  });
                  return;
                }
                soundEngine.playInteract();
                onSelectTrack(track);
              };
              return (
                <div
                  key={track.id}
                  className={`cozy-music-track ${isPlaying ? 'cozy-music-track--active' : ''}`}
                  onClick={handleActivateTrack}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleActivateTrack();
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
                    <span className="cozy-music-badge cozy-music-badge--playlist">PLAYLIST</span>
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
          <GymMusicPlaylistTab
            isConnected={isConnected}
            activeTrack={activeTrack}
            activeVideoId={activeVideoId}
            pinnedPlaylist={pinnedPlaylist}
            playlists={playlists}
            selectedPlaylist={selectedPlaylist}
            playlistTracks={playlistTracks}
            isLoadingLibrary={isLoadingLibrary}
            syncingPlaylistId={syncingPlaylistId}
            lastSyncedAt={lastSyncedAt}
            libraryError={libraryError}
            onPlaySyncedPlaylist={onPlaySyncedPlaylist}
            onTogglePin={onTogglePin}
            onOpenPlaylist={onOpenPlaylist}
            onBackToAllPlaylists={onBackToAllPlaylists}
            onSyncEverything={onSyncEverything}
          />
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
                onClick={onReloadLiked}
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
                <span>
                  ยังไม่พบเพลงที่กดถูกใจในบัญชีนี้ (ระบบตัด YouTube Shorts และวิดีโอทั่วไปออกแล้ว)
                </span>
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
                      onClick={() => onSearch(chip)}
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
  );
}
