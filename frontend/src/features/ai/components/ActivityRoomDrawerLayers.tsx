import type {
  ActivityRoomSmartHomeBridge,
  ActivityRoomVoiceBridge,
} from '../../../domains/ai/types';

interface ActivityRoomDrawerLayersProps {
  layer: 'voice' | 'smarthome';
  activityRoomVoice: ActivityRoomVoiceBridge | null;
  activityRoomSmartHome: ActivityRoomSmartHomeBridge | null;
  formatTime: (createdAt?: number) => string;
}

export function ActivityRoomDrawerLayers({
  layer,
  activityRoomVoice,
  activityRoomSmartHome,
  formatTime,
}: ActivityRoomDrawerLayersProps) {
  if (layer === 'voice' && activityRoomVoice) {
    return (
      <div className="space-y-3 text-xs text-[#2E251F]">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DFD4C4] bg-[#FBF7F0] px-3 py-2.5">
          <div>
            <div className="font-semibold text-[#2B211A]">
              เสียงพูดอัตโนมัติ ({activityRoomVoice.enabled ? 'เปิดอยู่' : 'ปิดอยู่'})
            </div>
            <div className="mt-0.5 text-[11px] text-[#7A6A5B]">
              เลือกเสียงสำหรับอ่านแจ้งเตือนและปุ่มฟังเสียงในแชท
            </div>
          </div>
          <button
            type="button"
            className="czd__btn czd__btn--primary"
            onClick={() => {
              if (activityRoomVoice.isSpeaking) {
                activityRoomVoice.onStop();
              } else {
                activityRoomVoice.onSpeak(
                  'activity/ทดสอบเสียง/สวัสดีครับ ผมพร้อมช่วยงานคุณใน Activity Mode แล้วครับ',
                  { id: 'voice-preview', source: 'voice-preview', force: true }
                );
              }
            }}
          >
            {activityRoomVoice.isSpeaking ? 'หยุดทดสอบ' : 'ทดสอบเสียง'}
          </button>
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-semibold text-[#6B5B4D]">
            เสียงที่พร้อมใช้งาน
          </div>
          <div className="space-y-1.5">
            {(activityRoomVoice.voiceOptions || [])
              .filter((opt) => opt.available)
              .map((opt) => {
                const isSelected = activityRoomVoice.selectedVoiceId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => activityRoomVoice.onSelectVoice?.(opt.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-[#2F6F6A] bg-[#EAF4F2] text-[#1D4C48]'
                        : 'border-[#DFD4C4] bg-white/80 text-[#2E251F] hover:bg-[#F5EFE6]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-semibold">{opt.label}</div>
                      <div className="mt-0.5 text-[10px] text-[#7A6A5B]">{opt.description}</div>
                    </div>
                    <span className="shrink-0 text-[10px] font-medium">
                      {isSelected ? '✓ ใช้งานอยู่' : opt.statusNote}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-semibold text-[#8A7B6D]">
            เสียงที่ยังไม่พร้อมใช้งาน (ปิดไว้ชั่วคราว)
          </div>
          <div className="space-y-1.5">
            {(activityRoomVoice.voiceOptions || [])
              .filter((opt) => !opt.available)
              .map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  disabled
                  aria-disabled="true"
                  className="flex w-full cursor-not-allowed items-center justify-between gap-2 rounded-xl border border-dashed border-[#DFD4C4] bg-[#F5EFE6]/60 px-3 py-2 text-left text-[#8A7B6D] opacity-55"
                >
                  <div className="min-w-0">
                    <div className="font-medium">{opt.label}</div>
                    <div className="mt-0.5 text-[10px]">{opt.description}</div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#E8DFD1] px-2 py-0.5 text-[10px]">
                    {opt.statusNote}
                  </span>
                </button>
              ))}
          </div>
        </div>
      </div>
    );
  }

  if (layer === 'smarthome' && activityRoomSmartHome) {
    return (
      <div className="space-y-3 text-xs text-[#2E251F]">
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#DFD4C4] bg-[#FBF7F0] px-3 py-2.5">
          <div>
            <div className="font-semibold text-[#2B211A]">
              Smart Home ในห้องทำงาน ({activityRoomSmartHome.enabled ? 'เปิดอยู่' : 'ปิดอยู่'})
            </div>
            <div className="mt-0.5 text-[11px] text-[#7A6A5B]">
              โหมด {activityRoomSmartHome.adapter === 'webhook' ? 'Webhook' : 'Virtual Simulator'} · AI ยังไม่สั่งเองอัตโนมัติ
            </div>
          </div>
          <button
            type="button"
            className={`czd__btn${activityRoomSmartHome.enabled ? ' czd__btn--primary' : ''}`}
            onClick={activityRoomSmartHome.onToggle}
          >
            {activityRoomSmartHome.enabled ? 'ปิด' : 'เปิดใช้งาน'}
          </button>
        </div>

        <div className="rounded-xl border border-[#DFD4C4] bg-white/80 px-3 py-2.5">
          <div className="mb-1.5 text-[11px] font-semibold text-[#6B5B4D]">สถานะห้องจำลองตอนนี้</div>
          <div className="grid grid-cols-3 gap-1.5 text-[11px]">
            <div className="rounded-lg bg-[#F5EFE6] px-2 py-1.5">
              <div className="text-[10px] text-[#857566]">ไฟโต๊ะ</div>
              <div className="font-medium text-[#2B211A]">{activityRoomSmartHome.devices.deskLamp}</div>
            </div>
            <div className="rounded-lg bg-[#F5EFE6] px-2 py-1.5">
              <div className="text-[10px] text-[#857566]">แสงรอบห้อง</div>
              <div className="font-medium text-[#2B211A]">{activityRoomSmartHome.devices.ambientLight}</div>
            </div>
            <div className="rounded-lg bg-[#F5EFE6] px-2 py-1.5">
              <div className="text-[10px] text-[#857566]">ห้ามรบกวน</div>
              <div className="font-medium text-[#2B211A]">
                {activityRoomSmartHome.devices.doNotDisturb ? 'เปิด' : 'ปิด'}
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="mb-1.5 text-[11px] font-semibold text-[#6B5B4D]">
            Safe Scenes (กดทดสอบด้วยมือ)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {activityRoomSmartHome.scenes.map((scene) => {
              const isActive = activityRoomSmartHome.activeSceneId === scene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  disabled={!activityRoomSmartHome.enabled}
                  onClick={() => void activityRoomSmartHome.onTriggerScene(scene.id, { source: 'manual', actor: 'user' })}
                  className={`rounded-xl border px-2.5 py-2 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                    isActive
                      ? 'border-[#2F6F6A] bg-[#EAF4F2] text-[#1D4C48]'
                      : 'border-[#DFD4C4] bg-white/80 text-[#2E251F] hover:bg-[#F5EFE6]'
                  }`}
                >
                  <div className="font-semibold">{scene.label}</div>
                  <div className="mt-0.5 text-[10px] text-[#7A6A5B]">{scene.description}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-[#6B5B4D]">
              Audit Log ({activityRoomSmartHome.auditLog.length})
            </span>
            {activityRoomSmartHome.auditLog.length > 0 && (
              <button
                type="button"
                className="czd__btn"
                onClick={activityRoomSmartHome.onClearLog}
              >
                ล้าง Log
              </button>
            )}
          </div>
          {activityRoomSmartHome.auditLog.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#DFD4C4] px-3 py-2 text-center text-[11px] text-[#857566]">
              ยังไม่มีประวัติการสั่งงาน — เปิดใช้งานแล้วลองกดทดสอบ Safe Scene ได้เลย
            </div>
          ) : (
            <div className="space-y-1">
              {activityRoomSmartHome.auditLog.slice(0, 8).map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E8DFD1] bg-white/75 px-2.5 py-1.5 text-[11px]"
                >
                  <div className="min-w-0 truncate">
                    <span className="font-medium text-[#2B211A]">{entry.sceneLabel}</span>
                    <span className="ml-1.5 text-[10px] text-[#7A6A5B]">
                      · {entry.actor === 'user' ? 'คุณ' : 'ระบบห้อง'} ({entry.source})
                    </span>
                  </div>
                  <span className="shrink-0 text-[10px] text-[#857566]">
                    {formatTime(entry.timestamp)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return null;
}
