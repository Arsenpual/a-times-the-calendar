import {
  AlertCircle,
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  Droplets,
  HelpCircle,
  Home,
  LampDesk,
  Maximize2,
  Menu,
  Minimize2,
  Moon,
  Sparkles,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GameState, RoomZone, TimeOfDay, TimeOfDayMode } from '../types/game';

interface TopHudProps {
  zone: RoomZone;
  gameState: GameState;
  timeOfDay: TimeOfDay;
  timeOfDayMode?: TimeOfDayMode;
  liveClockLabel?: string;
  muted: boolean;
  showHelp: boolean;
  navigationExpanded?: boolean;
  onToggleNavigation?: () => void;
  onSwitchToActivityMode?: () => void;
  onSwitchToReminderMode?: () => void;
  telegramUnreadCount?: number;
  hasLoggedTodaySleep?: boolean;
  todaySleepLabel?: string | null;
  onOpenSleepQuest?: () => void;
  hasWateredPlantsToday?: boolean;
  todayPlantWaterLabel?: string | null;
  onFocusPlantQuest?: () => void;
  minaReadyReviewCount?: number;
  onOpenMinaReviewTasks?: () => void;
  onChangeTimeOfDay: (time: TimeOfDayMode) => void;
  onToggleMute: () => void;
  onToggleHelp: () => void;
  onToggleWorkspace: () => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

const TIME_OPTIONS: Array<{ id: TimeOfDay; label: string; icon: typeof Sun }> = [
  { id: 'morning', label: 'เช้า', icon: Sun },
  { id: 'afternoon', label: 'บ่าย', icon: Sunset },
  { id: 'evening', label: 'ค่ำ', icon: Moon },
];

export function TopHud({
  zone,
  gameState,
  timeOfDay,
  timeOfDayMode = 'auto',
  liveClockLabel = '',
  muted,
  showHelp,
  navigationExpanded = false,
  onToggleNavigation,
  onSwitchToActivityMode,
  onSwitchToReminderMode,
  telegramUnreadCount = 0,
  hasLoggedTodaySleep = false,
  todaySleepLabel = null,
  onOpenSleepQuest,
  hasWateredPlantsToday = false,
  todayPlantWaterLabel = null,
  onFocusPlantQuest,
  minaReadyReviewCount = 0,
  onOpenMinaReviewTasks,
  onChangeTimeOfDay,
  onToggleMute,
  onToggleHelp,
  onToggleWorkspace,
  isFullscreen = false,
  onToggleFullscreen,
}: TopHudProps) {
  const isWorking = gameState === 'WORKING';
  const showModeSwitcher = Boolean(onSwitchToActivityMode || onSwitchToReminderMode);
  const hasDailyQuests = Boolean(onFocusPlantQuest || onOpenSleepQuest);

  const zoneLabel =
    zone === 'office'
      ? 'ห้องทำงาน'
      : zone === 'gym'
        ? 'ห้องออกกำลังกาย'
        : zone === 'kitchen'
          ? 'ห้องครัว'
          : zone === 'bathroom'
            ? 'ห้องน้ำ'
            : zone === 'entryway'
              ? 'โถงทางเข้า'
              : zone === 'garage'
                ? 'โรงจอดรถ'
                : zone === 'bedroom'
                  ? 'ห้องนอนใหญ่'
                  : 'ห้องพักผ่อน';

  return (
    <header
      className={`cozy-hud-bar cozy-hud-bar--${timeOfDay} z-20`}
    >
      {/* Left: App navigation toggle, warm cozy emblem, title & calm room breadcrumb */}
      <div className="relative z-10 flex min-w-0 items-center gap-2.5">
        {onToggleNavigation && (
          <button
            type="button"
            onClick={onToggleNavigation}
            aria-expanded={navigationExpanded}
            aria-label={navigationExpanded ? 'ซ่อนแถบนำทางหลัก' : 'เปิดแถบนำทางหลัก'}
            title={navigationExpanded ? 'ซ่อนแถบนำทางหลัก' : 'เปิดแถบนำทางหลัก'}
            className="cozy-hud-menu-btn"
          >
            <Menu className="h-4 w-4" />
          </button>
        )}

        <div className="flex min-w-0 items-center gap-2">
          <span aria-hidden="true" className="cozy-hud-emblem">
            <LampDesk className="h-3.5 w-3.5" />
          </span>
          <span className="font-display cozy-hud-title">
            Cozy Desk
          </span>
          <span aria-hidden="true" className="cozy-hud-sep">
            /
          </span>
          <span className="cozy-hud-zone">
            {zoneLabel}
          </span>
        </div>
      </div>

      {/* Center: Main app mode switcher */}
      {showModeSwitcher && (
        <nav
          aria-label="สลับโหมดหลัก"
          className="cozy-hud-tray cozy-hud-tray--pill cozy-hud-nav relative z-10"
        >
          {onSwitchToActivityMode && (
            <button
              type="button"
              onClick={onSwitchToActivityMode}
              className="cozy-hud-mode-btn"
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>Activity</span>
            </button>
          )}
          {onSwitchToReminderMode && (
            <button
              type="button"
              onClick={onSwitchToReminderMode}
              className="cozy-hud-mode-btn"
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span>Reminder</span>
            </button>
          )}
          <button
            type="button"
            aria-current="page"
            aria-label={`Cozy Desk${telegramUnreadCount > 0 ? ` มี ${telegramUnreadCount} ข้อความที่ยังไม่อ่าน` : ''}`}
            className="cozy-hud-mode-btn cozy-hud-mode-btn--active"
          >
            <Home className="h-3.5 w-3.5 shrink-0" />
            <span>Cozy Desk</span>
            {telegramUnreadCount > 0 && (
              <span aria-hidden="true" className="cozy-hud-badge">
                {telegramUnreadCount > 99 ? '99+' : telegramUnreadCount}
              </span>
            )}
          </button>
        </nav>
      )}

      {/* Right: Neatly grouped cozy trays (Daily Routine · Atmosphere Clock · Utilities) */}
      <div className="relative z-10 flex shrink-0 flex-wrap items-center justify-end gap-2">
        {/* Group 1: Daily Routine Tray */}
        {hasDailyQuests && (
          <div role="group" aria-label="ภารกิจประจำวัน" className="cozy-hud-tray">

            {onFocusPlantQuest && (
              <button
                type="button"
                onClick={onFocusPlantQuest}
                title={
                  hasWateredPlantsToday
                    ? `รดน้ำต้นไม้ทั้ง 5 ต้นแล้ววันนี้ (${todayPlantWaterLabel ?? 'เรียบร้อย'}) · รีเซ็ตอัตโนมัติตอนเที่ยงคืน 00:00 น.`
                    : 'ภารกิจประจำวัน: ยังไม่ได้รดน้ำกระถางต้นไม้ 5 ต้นตรงโถงทางเข้า (อย่างน้อยวันละ 1 ครั้ง · รีเซ็ต 00:00 น.)'
                }
                className={`cozy-hud-quest-btn ${
                  hasWateredPlantsToday
                    ? 'cozy-hud-quest-btn--done'
                    : 'cozy-hud-quest-btn--water'
                }`}
              >
                {hasWateredPlantsToday ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 cozy-hud-icon--sage" />
                ) : (
                  <Droplets className="h-3.5 w-3.5 shrink-0 cozy-hud-icon--mist" />
                )}
                <span>
                  {hasWateredPlantsToday
                    ? todayPlantWaterLabel
                      ? `ต้นไม้ · ${todayPlantWaterLabel}`
                      : 'รดน้ำแล้ว'
                    : 'รดน้ำต้นไม้'}
                </span>
              </button>
            )}

            {onFocusPlantQuest && onOpenSleepQuest && (
              <span aria-hidden="true" className="cozy-hud-divider" />
            )}

            {onOpenSleepQuest && (
              <button
                type="button"
                onClick={onOpenSleepQuest}
                title={
                  hasLoggedTodaySleep
                    ? `${todaySleepLabel ?? 'บันทึกการนอนวันนี้แล้ว'} · รีเซ็ตภารกิจอัตโนมัติตอนเที่ยงคืน 00:00 น.`
                    : 'ยังไม่ได้อัปโหลดภาพการนอนวันนี้ (อย่างน้อยวันละ 1 ครั้ง · รีเซ็ต 00:00 น.)'
                }
                className={`cozy-hud-quest-btn ${
                  hasLoggedTodaySleep
                    ? 'cozy-hud-quest-btn--done'
                    : 'cozy-hud-quest-btn--sleep'
                }`}
              >
                {hasLoggedTodaySleep ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 cozy-hud-icon--sage" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 cozy-hud-icon--honey" />
                )}
                <span>
                  {hasLoggedTodaySleep
                    ? todaySleepLabel || 'บันทึกนอนแล้ว'
                    : 'บันทึกการนอน'}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Group 2: Live Atmosphere & Time-of-Day Tray */}
        <div
          role="group"
          aria-label="เลือกช่วงเวลาแสงในบ้าน"
          className="cozy-hud-tray cozy-hud-tray--desktop"
        >
          <button
            type="button"
            onClick={() => onChangeTimeOfDay('auto')}
            aria-pressed={timeOfDayMode === 'auto'}
            title={`ปรับแสงและบรรยากาศในบ้านอัตโนมัติตามเวลาจริง${liveClockLabel ? ` (${liveClockLabel} น.)` : ''}`}
            className={`cozy-hud-seg-btn ${
              timeOfDayMode === 'auto' ? 'cozy-hud-seg-btn--active' : ''
            }`}
          >
            <Clock
              className={`h-3.5 w-3.5 shrink-0 ${
                timeOfDayMode === 'auto' ? 'cozy-hud-icon--amber' : ''
              }`}
            />
            <span>{liveClockLabel ? `ตามจริง ${liveClockLabel}` : 'ตามจริง'}</span>
          </button>

          <span aria-hidden="true" className="cozy-hud-divider" />

          {TIME_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = timeOfDayMode === opt.id;
            const isAutoMatched = timeOfDayMode === 'auto' && timeOfDay === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeTimeOfDay(opt.id)}
                aria-pressed={active}
                title={`เปลี่ยนบรรยากาศเป็นช่วง${opt.label}`}
                className={`cozy-hud-seg-btn ${
                  active
                    ? 'cozy-hud-seg-btn--active'
                    : isAutoMatched
                      ? 'cozy-hud-seg-btn--matched'
                      : ''
                }`}
              >
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    active || isAutoMatched ? 'cozy-hud-icon--amber' : ''
                  }`}
                />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Contextual action: End active AI conversation */}
        {isWorking && (
          <button
            type="button"
            onClick={onToggleWorkspace}
            className="cozy-hud-end-chat-btn"
          >
            <LampDesk className="h-3.5 w-3.5 shrink-0 cozy-hud-icon--amber" />
            <span>จบการสนทนา</span>
          </button>
        )}

        {/* Group 3: Unified Utility Icons Tray (Mute · Fullscreen · Help) */}
        <div role="group" aria-label="เครื่องมือเสริม" className="cozy-hud-tray">
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'เปิดเสียงเอฟเฟกต์' : 'ปิดเสียงเอฟเฟกต์'}
            title={muted ? 'เปิดเสียงเอฟเฟกต์' : 'ปิดเสียงเอฟเฟกต์'}
            className={`cozy-hud-util-btn ${muted ? 'cozy-hud-util-btn--active' : ''}`}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              aria-pressed={isFullscreen}
              aria-label={
                isFullscreen
                  ? 'ออกจากโหมดเต็มจอ (Ctrl+Shift+F)'
                  : 'เปิด Cozy Desk เต็มจอ (Ctrl+Shift+F)'
              }
              title={
                isFullscreen
                  ? 'ออกจากเต็มจอ (Ctrl+Shift+F)'
                  : 'แสดงเต็มจอ (Ctrl+Shift+F)'
              }
              className={`cozy-hud-util-btn ${
                isFullscreen ? 'cozy-hud-util-btn--active' : ''
              }`}
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleHelp}
            aria-pressed={showHelp}
            aria-label="ดูวิธีควบคุมเกม"
            title="วิธีควบคุมเกม"
            className={`cozy-hud-util-btn ${showHelp ? 'cozy-hud-util-btn--active' : ''}`}
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
