import { Maximize2, MessageSquare, Square } from 'lucide-react';
import type { GymMusicTrack, MinaActionMenuAnchor } from '../types/game';
import { soundEngine } from '../lib/sound';

interface CozyStageOverlaysProps {
  minaActionMenu: MinaActionMenuAnchor | null;
  canShowMinaMenu: boolean;
  onSelectMinaSummonMode: (mode: 'chat_then_walk') => void;
  activeGymTrack: GymMusicTrack | null;
  isGymSpeakerOpen: boolean;
  onOpenGymSpeaker: () => void;
  onStopGymMusic: () => void;
}

export function CozyStageOverlays({
  minaActionMenu,
  canShowMinaMenu,
  onSelectMinaSummonMode,
  activeGymTrack,
  isGymSpeakerOpen,
  onOpenGymSpeaker,
  onStopGymMusic,
}: CozyStageOverlaysProps) {
  return (
    <>
      {/* Floating action menu when clicking Mina at her computer desk */}
      {minaActionMenu && canShowMinaMenu && (
        <div
          role="menu"
          aria-label="เลือกวิธีเริ่มสนทนากับMR. Zettascale refacter"
          style={{
            left: `${Math.round(Math.max(12, Math.min(76, minaActionMenu.normX * 100 - 12)))}%`,
            top: `${Math.round(minaActionMenu.normY * 100)}%`,
          }}
          className="absolute z-20 flex -translate-y-1/2 flex-col gap-1.5 rounded-lg border border-[#54453A] bg-[#241E1A]/95 p-1.5 shadow-xl backdrop-blur-xs"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => onSelectMinaSummonMode('chat_then_walk')}
            className="flex cursor-pointer items-center gap-2 whitespace-nowrap rounded-md border border-[#473B32] bg-[#2E2620] px-3 py-1.5 text-xs font-medium text-[#FAF6F0] transition-colors hover:border-[#6B9080] hover:bg-[#2B332F]"
          >
            <MessageSquare className="h-3.5 w-3.5 shrink-0 text-[#8CB8A5]" />
            <span>เริ่มคุยทันที</span>
          </button>
        </div>
      )}

      {/* Compact floating Now Playing dock when Gym Speaker plays in background */}
      {activeGymTrack && !isGymSpeakerOpen && (
        <div
          role="region"
          aria-label="เพลงที่กำลังเล่นจากตู้ลำโพงห้องออกกำลังกาย"
          className="cozy-music-dock"
        >
          <div className="cozy-music-eq" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="cozy-music-dock-info">
            <div className="cozy-music-dock-label">ลำโพงยิม · YouTube Music</div>
            <div className="cozy-music-dock-title">
              {activeGymTrack.queueTracks?.[activeGymTrack.queueIndex ?? 0]?.title ||
                activeGymTrack.title}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.playInteract();
              onOpenGymSpeaker();
            }}
            className="cozy-music-btn cozy-music-btn--icon"
            title="เปิดหน้าต่างควบคุมตู้ลำโพง"
            aria-label="เปิดหน้าต่างควบคุมตู้ลำโพง"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              soundEngine.playInteract();
              onStopGymMusic();
            }}
            className="cozy-music-btn cozy-music-btn--icon"
            title="หยุดเล่นเพลง"
            aria-label="หยุดเล่นเพลง"
          >
            <Square className="h-3 w-3 fill-current" />
          </button>
        </div>
      )}
    </>
  );
}
