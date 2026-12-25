import type { User } from 'firebase/auth';
import {
  Disc3,
  Loader2,
  LogIn,
  LogOut,
  Minimize2,
  Music2,
  Plus,
  RefreshCw,
  Shuffle,
  SkipBack,
  SkipForward,
  Speaker,
  Square,
  X,
} from 'lucide-react';
import type { GymMusicQueueEntry, GymMusicTrack } from '../types/game';
import { soundEngine } from '../lib/sound';
import { buildEmbedUrl, formatSyncTime } from '../lib/gymMusicHelpers';

interface GymMusicHeaderProps {
  isConnected: boolean;
  googleUser: User | null;
  isSigningIn: boolean;
  activeTrack: GymMusicTrack | null;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onMinimize: () => void;
  onClose: () => void;
}

export function GymMusicHeader({
  isConnected,
  googleUser,
  isSigningIn,
  activeTrack,
  onGoogleSignIn,
  onGoogleSignOut,
  onMinimize,
  onClose,
}: GymMusicHeaderProps) {
  return (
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
  );
}

interface GymMusicPlayerStageProps {
  isConnected: boolean;
  activeTrack: GymMusicTrack | null;
  activeQueue: GymMusicQueueEntry[] | null;
  activeQueueIndex: number;
  activeQueueEntry: GymMusicQueueEntry | null;
  activeVideoId: string;
  syncingPlaylistId: string | null;
  urlInput: string;
  customTitle: string;
  isAddingUrl: boolean;
  urlError: string | null;
  onUrlInputChange: (val: string) => void;
  onCustomTitleChange: (val: string) => void;
  onAddUrlSubmit: (e: React.FormEvent) => void;
  onStopPlayback: () => void;
  onStepQueue: (delta: number) => void;
  onShuffleActiveQueue: () => void;
  onResyncActiveQueue: () => void;
}

export function GymMusicPlayerStage({
  isConnected,
  activeTrack,
  activeQueue,
  activeQueueIndex,
  activeQueueEntry,
  activeVideoId,
  syncingPlaylistId,
  urlInput,
  customTitle,
  isAddingUrl,
  urlError,
  onUrlInputChange,
  onCustomTitleChange,
  onAddUrlSubmit,
  onStopPlayback,
  onStepQueue,
  onShuffleActiveQueue,
  onResyncActiveQueue,
}: GymMusicPlayerStageProps) {
  return (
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
              onClick={() => onStepQueue(-1)}
              disabled={activeQueue.length <= 1}
              className="cozy-music-btn cozy-music-btn--icon-sm"
              aria-label="เพลงก่อนหน้า"
              title="เพลงก่อนหน้า"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onStepQueue(1)}
              disabled={activeQueue.length <= 1}
              className="cozy-music-btn cozy-music-btn--icon-sm"
              aria-label="เพลงถัดไป"
              title="เพลงถัดไป"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onShuffleActiveQueue}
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
                onClick={onResyncActiveQueue}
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
      <form onSubmit={onAddUrlSubmit} className="cozy-music-url-box">
        <label htmlFor="gym-music-url-input" className="cozy-music-url-label">
          วางลิงก์เพลงหรือเพลย์ลิสต์จาก YouTube Music (music.youtube.com)
        </label>
        <div className="cozy-music-url-row">
          <input
            id="gym-music-url-input"
            type="text"
            value={urlInput}
            onChange={(e) => onUrlInputChange(e.target.value)}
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
          onChange={(e) => onCustomTitleChange(e.target.value)}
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
  );
}
