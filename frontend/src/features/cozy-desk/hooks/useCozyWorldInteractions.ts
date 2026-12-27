import { useCallback, useEffect, useRef, useState } from 'react';
import {
  isDiningChairSeatId,
  isRoomNotebookInteractableId,
  ROOM_NOTEBOOK_INTERACTABLE_TO_ROOM,
} from '../game/houseMap';
import type {
  AssistantTaskDelivery,
  GymMusicTrack,
  InteractableId,
  MinaActionMenuAnchor,
  MinaSummonMode,
  RoomZone,
  TimeOfDayMode,
  TvFeedItem,
} from '../types/game';
import { soundEngine } from '../lib/sound';
import { BOOKSHELF_TIPS } from '../lib/cozyDeskDefaults';
import { isMinaLocalhostAllowed, MINA_LOCALHOST_ONLY_MESSAGE } from '../../../domains/ai/minaAvailability';
import { useCozyGoogleAuthActions } from './useCozyGoogleAuthActions';


export function useCozyWorldInteractions(ctx: any) {
  const {
    showHelp,
    setShowHelp,
    isVisible,
    isClockScheduleOpen,
    setIsClockScheduleOpen,
    activeNotebookRoom,
    setActiveNotebookRoom,
    isSleepLogOpen,
    setIsSleepLogOpen,
    isMailboxOpen,
    setIsMailboxOpen,
    isDriveOpen,
    setIsDriveOpen,
    isPinboardOpen,
    setIsPinboardOpen,
    isTvOpen,
    setIsTvOpen,
    isGymSpeakerOpen,
    setIsGymSpeakerOpen,
    isPrivateNotesOpen,
    setIsPrivateNotesOpen,
    setCustomGymMusic,
    setActiveGymTrack,
    minaActionMenu,
    setMinaActionMenu,
    gameState,
    setGameState,
    playerSeat,
    setPlayerSeat,
    showMinaBubble,
    showToast,
    setZone,
    setAssistantMood,
    setMinaSummonCommand,
    setTimeOfDayMode,
    setLiveNow,
    tipIndex,
    setTipIndex,
    setGmailFreshArrival,
    handleWaterPorchPlants,
    handleInteractClock,
    setCustomTvFeed,
    setActiveTvItem,
    setIsSigningInGoogle,
    setGoogleAuthError,
    setGoogleUser,
    setYoutubeToken,
    setGmailScopeMissing,
    setTasksScopeMissing,
    firebaseUser,
    setSyncedTaskLists,
    setTasksSyncError,
    setGmailUnreadTotal,
    setLocallyReadMailIds,
    setLocallyReadUnreadIds,
    setSuppressedUnreadBaseline,
    knownGmailUnreadIdsRef,
    hasPolledGmailOnceRef,
  } = ctx;

  // Global Esc shortcut to close Sleep Quest, Mailbox, Drive, Pinboard, TV, help, or stand up from desk
  useEffect(() => {
    if (!isVisible) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeNotebookRoom) {
        setActiveNotebookRoom?.(null);
        soundEngine.playInteract();
        return;
      }
      if (isClockScheduleOpen) {
        setIsClockScheduleOpen?.(false);
        soundEngine.playInteract();
        return;
      }
      if (isSleepLogOpen) {
        setIsSleepLogOpen(false);
        soundEngine.playInteract();
        return;
      }
      if (isMailboxOpen) {
        setIsMailboxOpen(false);
        soundEngine.playInteract();
        return;
      }
      if (isDriveOpen) {
        setIsDriveOpen(false);
        soundEngine.playInteract();
        return;
      }
      if (isPinboardOpen) {
        setIsPinboardOpen(false);
        soundEngine.playInteract();
        return;
      }
      if (isTvOpen) {
        setIsTvOpen(false);
        soundEngine.playInteract();
        return;
      }
      if (isGymSpeakerOpen) {
        setIsGymSpeakerOpen(false);
        soundEngine.playInteract();
        return;
      }
      if (isPrivateNotesOpen) {
        setIsPrivateNotesOpen?.(false);
        soundEngine.playInteract();
        return;
      }
      if (minaActionMenu) {
        setMinaActionMenu(null);
        soundEngine.playInteract();
        return;
      }
      if (showHelp) {
        setShowHelp(false);
        return;
      }
      if (gameState === 'WORKING') {
        setGameState('PLAYING');
        soundEngine.playInteract();
        showMinaBubble('พักเดินยืดเส้นยืดสายก่อนได้เลยครับ');
        return;
      }
      if (playerSeat) {
        if (playerSeat === 'gym_barbell') {
          soundEngine.playBarbellRack();
        } else {
          soundEngine.playInteract();
        }
        setPlayerSeat(null);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [
    activeNotebookRoom,
    gameState,
    isClockScheduleOpen,
    isDriveOpen,
    isMailboxOpen,
    isPinboardOpen,
    isSleepLogOpen,
    isTvOpen,
    isGymSpeakerOpen,
    isPrivateNotesOpen,
    isVisible,
    minaActionMenu,
    playerSeat,
    setActiveNotebookRoom,
    setIsPrivateNotesOpen,
    showHelp,
    showMinaBubble,
  ]);

  const handleStartGame = () => {
    soundEngine.playInteract();
    setGameState('PLAYING');
    showToast(
      'เดินสำรวจห้องพักผ่อน หรือข้ามประตูฝั่งขวาเข้าห้องทำงานไปหาMR. Zettascaleได้เลยครับ',
      'house'
    );
  };

  const handleZoneChange = useCallback(
    (nextZone: RoomZone) => {
      setZone(nextZone);
      if (nextZone === 'office') {
        soundEngine.playEnterOffice();
        showMinaBubble('สวัสดีครับ เข้ามาแล้วเหรอ!', 3200);
      } else {
        setAssistantMood('idle');
      }
    },
    [showMinaBubble]
  );

  const handleMinaProximityEvent = useCallback(
    (event: 'approached' | 'returning') => {
      if (event === 'approached') {
        soundEngine.playEnterOffice();
        setAssistantMood('greeting');
        showMinaBubble('สวัสดีครับ! มีอะไรให้ช่วยไหม?', 4000);
        window.setTimeout(() => {
          setAssistantMood((curr) => (curr === 'greeting' ? 'idle' : curr));
        }, 2600);
      } else {
        setAssistantMood('idle');
        showMinaBubble('งั้นกลับไปทำงานที่โต๊ะต่อนะครับ', 3200);
      }
    },
    [showMinaBubble]
  );

  const handleRequestMinaMenu = useCallback(
    (anchor: MinaActionMenuAnchor) => {
      if (!isMinaLocalhostAllowed()) {
        soundEngine.playInteract();
        showMinaBubble(MINA_LOCALHOST_ONLY_MESSAGE, 4200);
        showToast(MINA_LOCALHOST_ONLY_MESSAGE, 'mina');
        return;
      }
      setMinaActionMenu(anchor);
    },
    [showMinaBubble, showToast]
  );

  const handleDismissMinaMenu = useCallback(() => {
    setMinaActionMenu(null);
  }, []);

  const handleSelectMinaSummonMode = useCallback(
    (mode: MinaSummonMode) => {
      if (!isMinaLocalhostAllowed()) {
        setMinaActionMenu(null);
        showMinaBubble(MINA_LOCALHOST_ONLY_MESSAGE, 4200);
        showToast(MINA_LOCALHOST_ONLY_MESSAGE, 'mina');
        return;
      }
      setMinaActionMenu(null);
      setPlayerSeat(null);
      soundEngine.playEnterOffice();
      setMinaSummonCommand({ id: Date.now(), mode });

      if (mode === 'walk_then_chat') {
        showMinaBubble('กำลังเดินไปหาครับ รอสักครู่นะ!', 4000);
      } else {
        setGameState('WORKING');
        setAssistantMood('greeting');
        showMinaBubble('เริ่มคุยได้เลยครับ กำลังเดินไปหา!', 3800);
        window.setTimeout(() => {
          setAssistantMood((curr) => (curr === 'greeting' ? 'idle' : curr));
        }, 1800);
      }
    },
    [showMinaBubble]
  );

  const handleMinaSummonArrived = useCallback(
    (mode: MinaSummonMode) => {
      if (mode === 'walk_then_chat') {
        soundEngine.playEnterOffice();
        setPlayerSeat(null);
        setGameState('WORKING');
        setAssistantMood('greeting');
        showMinaBubble('มาถึงแล้วครับ! อยากคุยเรื่องไหนดี?', 3600);
        window.setTimeout(() => {
          setAssistantMood((curr) => (curr === 'greeting' ? 'idle' : curr));
        }, 1800);
      } else {
        setAssistantMood((curr) => {
          if (curr === 'idle') {
            showMinaBubble('เดินมาถึงแล้วครับ พร้อมช่วยงานเต็มที่!', 3200);
          }
          return curr;
        });
      }
    },
    [showMinaBubble]
  );

  const handleInteract = useCallback(
    (id: InteractableId) => {
      setMinaActionMenu(null);

      if (id === 'mina_desk') {
        if (!isMinaLocalhostAllowed()) {
          soundEngine.playInteract();
          showMinaBubble(MINA_LOCALHOST_ONLY_MESSAGE, 4200);
          showToast(MINA_LOCALHOST_ONLY_MESSAGE, 'mina');
          return;
        }
        soundEngine.playEnterOffice();
        setPlayerSeat(null);
        setGameState('WORKING');
        setAssistantMood('greeting');
        showMinaBubble('พร้อมคุยงานครับ อยากเริ่มเรื่องไหนดี?', 3600);
        window.setTimeout(() => {
          setAssistantMood((curr) => (curr === 'greeting' ? 'idle' : curr));
        }, 1600);
        return;
      }

      if (id === 'workdesk') {
        soundEngine.playInteract();
        setPlayerSeat((curr) => {
          const next = curr === 'workdesk' ? null : 'workdesk';
          if (next === 'workdesk') {
            showToast(
              'นั่งหน้าคอมพิวเตอร์ที่โต๊ะทำงานส่วนตัวแล้วครับ (คลิกสมุดบันทึกส่วนตัวฝั่งขวาของโต๊ะ หรือกด WASD / E / Esc เพื่อลุก)',
              'player'
            );
          }
          return next;
        });
        return;
      }

      if (id === 'private_notes') {
        soundEngine.playInteract();
        setIsPrivateNotesOpen?.(true);
        return;
      }

      if (id === 'coffee') {
        soundEngine.playCoffeeSip();
        showToast('จิบกาแฟอุ่นๆ หอมกรุ่น เติมความสดชื่นก่อนเริ่มทำงานแล้วครับ', 'player');
        return;
      }

      if (id === 'sofa') {
        soundEngine.playInteract();
        setPlayerSeat((curr) => {
          const next = curr === 'sofa' ? null : 'sofa';
          if (next === 'sofa') {
            showToast('เอนหลังนั่งพักผ่อนบนโซฟาห้องนั่งเล่นแล้วครับ (คลิกทีวีดู YouTube หรือกด WASD เพื่อลุก)', 'player');
          }
          return next;
        });
        return;
      }

      if (id === 'window') {
        soundEngine.playInteract();
        setTimeOfDayMode((prev: TimeOfDayMode) => {
          const next: TimeOfDayMode =
            prev === 'auto'
              ? 'morning'
              : prev === 'morning'
                ? 'afternoon'
                : prev === 'afternoon'
                  ? 'evening'
                  : 'auto';
          if (next === 'auto') {
            setLiveNow?.(new Date());
          }
          const label =
            next === 'auto'
              ? 'กลับไปปรับบรรยากาศตามเวลาจริงอัตโนมัติแล้วครับ'
              : next === 'morning'
                ? 'เปลี่ยนเป็นแสงยามเช้าสดใสแล้วครับ'
                : next === 'afternoon'
                  ? 'เปลี่ยนเป็นแสงบ่ายอุ่นๆ แล้วครับ'
                  : 'เปลี่ยนเป็นบรรยากาศยามค่ำพร้อมแสงโคมไฟแล้วครับ';
          showToast(label, 'house');
          return next;
        });
        return;
      }

      if (id === 'bookshelf') {
        soundEngine.playInteract();
        const tip = BOOKSHELF_TIPS[tipIndex % BOOKSHELF_TIPS.length];
        setTipIndex((i) => i + 1);
        showToast(tip, 'house');
        return;
      }

      if (id === 'clock') {
        if (typeof handleInteractClock === 'function') {
          handleInteractClock();
        } else {
          soundEngine.playGrandfatherClockChime();
          const now = new Date();
          const hh = String(now.getHours()).padStart(2, '0');
          const mm = String(now.getMinutes()).padStart(2, '0');
          showToast(`นาฬิกาลูกตุ้มโบราณบอกเวลา ${hh}:${mm} น. — เสียงลูกตุ้มแกว่งนุ่มนวลสบายหู`, 'house');
        }
        return;
      }

      if (id === 'tv') {
        soundEngine.playInteract();
        setIsTvOpen(true);
        return;
      }

      if (id === 'pinboard') {
        soundEngine.playInteract();
        setIsPinboardOpen(true);
        return;
      }

      if (id === 'drive_table') {
        soundEngine.playInteract();
        setIsDriveOpen(true);
        return;
      }

      if (isDiningChairSeatId(id)) {
        soundEngine.playInteract();
        const seatPositionLabel: Record<typeof id, string> = {
          dining_chair_nw: 'ฝั่งบนซ้าย',
          dining_chair_ne: 'ฝั่งบนขวา',
          dining_chair_sw: 'ฝั่งล่างซ้าย',
          dining_chair_se: 'ฝั่งล่างขวา',
        };
        setPlayerSeat((curr) => {
          const next = curr === id ? null : id;
          if (next === id) {
            showToast(
              `นั่งเก้าอี้โต๊ะอาหาร (${seatPositionLabel[id]}) พร้อมหน้าฉลองมื้อไก่งวงคริสต์มาสวันครอบครัวอบอุ่นแล้วครับ (กด WASD / E / Esc เพื่อลุก)`,
              'player'
            );
          }
          return next;
        });
        return;
      }

      if (id === 'mailbox') {
        soundEngine.playInteract();
        setGmailFreshArrival(false);
        setIsMailboxOpen(true);
        return;
      }

      if (id === 'sleep_log') {
        soundEngine.playInteract();
        setIsSleepLogOpen(true);
        return;
      }

      if (isRoomNotebookInteractableId(id)) {
        soundEngine.playInteract();
        setActiveNotebookRoom?.(ROOM_NOTEBOOK_INTERACTABLE_TO_ROOM[id]);
        return;
      }

      if (id === 'bedroom_bed') {
        soundEngine.playInteract();
        setPlayerSeat((curr) => {
          const next = curr === 'bedroom_bed' ? null : 'bedroom_bed';
          if (next === 'bedroom_bed') {
            showToast(
              'ปิดไฟห้องนอนและเอนตัวลงนอนแล้วครับ — วิวนอกหน้าต่างเปลี่ยนเป็นตอนกลางคืนอัตโนมัติ (กด WASD / E / Esc เพื่อตื่น)',
              'player'
            );
          }
          return next;
        });
        return;
      }

      if (id === 'green_car') {
        setPlayerSeat((curr) => {
          const next = curr === 'green_car' ? null : 'green_car';
          if (next === 'green_car') {
            soundEngine.playCarIgnition();
            showToast(
              'สตาร์ทรถคันสีเขียวแล้วครับ — W/S เดินหน้า–ถอยหลัง · A/D เลี้ยว · Space เบรก · H บีบแตร · E ลงจากรถ',
              'player'
            );
          } else {
            soundEngine.playInteract();
          }
          return next;
        });
        return;
      }

      if (id === 'porch_plants') {
        handleWaterPorchPlants();
        return;
      }

      if (id === 'gym_barbell') {
        soundEngine.playBarbellRack();
        setPlayerSeat((curr) => {
          const next = curr === 'gym_barbell' ? null : 'gym_barbell';
          if (next === 'gym_barbell') {
            showToast(
              'ยกบาร์เบลออกจากแร็คเริ่มเวทเทรนนิงแล้วครับ! (กด WASD / E / Esc เพื่อวางบาร์เบลลง)',
              'player'
            );
          }
          return next;
        });
        return;
      }

      if (id === 'gym_speaker') {
        soundEngine.playInteract();
        setIsGymSpeakerOpen(true);
        return;
      }

      if (id === 'dining_table') {
        soundEngine.playCoffeeSip();
        showToast(
          'ไก่งวงอบคริสต์มาสตัวใหญ่สีทองหอมกรุ่นกลางโต๊ะ สัญลักษณ์แห่งวันครอบครัวแสนอบอุ่น! (คลิกที่เก้าอี้ทั้ง 4 ตัวเพื่อนั่งทานได้เลย)',
          'player'
        );
      }
    },
    [
      handleInteractClock,
      handleWaterPorchPlants,
      setActiveNotebookRoom,
      setIsPrivateNotesOpen,
      setLiveNow,
      setTimeOfDayMode,
      showMinaBubble,
      showToast,
      tipIndex,
    ]
  );

  const handleCarWrapHome = useCallback(
    (_direction: 'left' | 'right') => {
      soundEngine.playEnterOffice();
      showToast('ขับวนรอบหมู่บ้านกลับมาถึงหน้าบ้านแล้วครับ!', 'player');
    },
    [showToast]
  );

  const handleAddCustomTvItem = ({
    title,
    channel,
    videoId,
  }: {
    title: string;
    channel: string;
    videoId: string;
  }) => {
    const newItem: TvFeedItem = {
      id: `custom-${Date.now()}`,
      title,
      channel,
      category: 'รายการของฉัน',
      videoId,
      isCustom: true,
    };
    setCustomTvFeed((prev) => [newItem, ...prev]);
    setActiveTvItem(newItem);
    soundEngine.playInteract();
  };

  const handleDeleteCustomTvItem = (id: string) => {
    setCustomTvFeed((prev) => prev.filter((item) => item.id !== id));
    setActiveTvItem((curr) => (curr?.id === id ? null : curr));
  };

  const handleAddCustomGymTrack = ({
    title,
    artist,
    videoId,
    playlistId,
  }: {
    title: string;
    artist: string;
    videoId?: string;
    playlistId?: string;
  }) => {
    const newTrack: GymMusicTrack = {
      id: `gym-custom-${Date.now()}`,
      title,
      artist,
      category: 'เพลงของฉัน',
      videoId,
      playlistId,
      isCustom: true,
    };
    setCustomGymMusic((prev: GymMusicTrack[]) => [newTrack, ...prev]);
    setActiveGymTrack(newTrack);
    soundEngine.playInteract();
  };

  const handleDeleteCustomGymTrack = (id: string) => {
    setCustomGymMusic((prev: GymMusicTrack[]) => prev.filter((item) => item.id !== id));
    setActiveGymTrack((curr: GymMusicTrack | null) => (curr?.id === id ? null : curr));
  };

  const [minaReadyReviewCount, setMinaReadyReviewCount] = useState(0);

  const {
    handleGoogleSignIn,
    handleGoogleSignOut,
    handleRequestDriveWriteAccess,
    handleYouTubeTokenExpired,
  } = useCozyGoogleAuthActions({
    showToast,
    setGmailFreshArrival,
    setIsSigningInGoogle,
    setGoogleAuthError,
    setGoogleUser,
    setYoutubeToken,
    setGmailScopeMissing,
    setTasksScopeMissing,
    setSyncedTaskLists,
    setTasksSyncError,
    setGmailUnreadTotal,
    setLocallyReadMailIds,
    setLocallyReadUnreadIds,
    setSuppressedUnreadBaseline,
    setMinaReadyReviewCount,
    knownGmailUnreadIdsRef,
    hasPolledGmailOnceRef,
  });

  // Scheduled Google Tasks executor for Mina (walks to player & delivers in chat)
  const [runningMinaTaskIds, setRunningMinaTaskIds] = useState<string[]>([]);
  const [tasksBoardRefreshNonce, setTasksBoardRefreshNonce] = useState(0);
  const runningMinaTaskIdsRef = useRef<Set<string>>(new Set());
  const isScanningMinaTasksRef = useRef(false);
  const pendingDeliveriesRef = useRef<AssistantTaskDelivery[]>([]);
  const inFlightDeliveryRef = useRef<AssistantTaskDelivery | null>(null);
  const uiBlockersRef = useRef({
    gameState,
    isTvOpen,
    isGymSpeakerOpen,
    isPrivateNotesOpen,
    isDriveOpen,
    isMailboxOpen,
    isSleepLogOpen,
    isNotebookOpen: Boolean(activeNotebookRoom),
    isPinboardOpen,
  });
  uiBlockersRef.current = {
    gameState,
    isTvOpen,
    isGymSpeakerOpen,
    isPrivateNotesOpen,
    isDriveOpen,
    isMailboxOpen,
    isSleepLogOpen,
    isNotebookOpen: Boolean(activeNotebookRoom),
    isPinboardOpen,
  };

  return {
    handleStartGame,
    handleZoneChange,
    handleMinaProximityEvent,
    handleRequestMinaMenu,
    handleDismissMinaMenu,
    handleSelectMinaSummonMode,
    handleMinaSummonArrived,
    handleInteract,
    handleCarWrapHome,
    handleAddCustomTvItem,
    handleDeleteCustomTvItem,
    handleAddCustomGymTrack,
    handleDeleteCustomGymTrack,
    handleGoogleSignIn,
    handleGoogleSignOut,
    handleRequestDriveWriteAccess,
    handleYouTubeTokenExpired,
    runningMinaTaskIds,
    setRunningMinaTaskIds,
    tasksBoardRefreshNonce,
    setTasksBoardRefreshNonce,
    minaReadyReviewCount,
    setMinaReadyReviewCount,
    runningMinaTaskIdsRef,
    isScanningMinaTasksRef,
    pendingDeliveriesRef,
    inFlightDeliveryRef,
    uiBlockersRef,
  };
}
