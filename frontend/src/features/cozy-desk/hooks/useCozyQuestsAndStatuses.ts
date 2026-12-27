import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import type {
  AssistantMood,
  AssistantPrivateNote,
  CharacterId,
  CharacterStatusMap,
  CharacterStatusSnapshot,
  CharacterTaskActivityUpdate,
  ChatMessage,
  DailyPlantWateringRecord,
  DailySleepRecord,
  GameState,
  GymMusicTrack,
  MinaPinMission,
  SavedDraft,
  TvFeedItem,
  WorldToast,
} from '../types/game';
import {
  fetchAssistantPrivateNotes,
  loadLocalAssistantPrivateNotes,
  persistAssistantPrivateNote,
  removeAssistantPrivateNote,
} from '../../../domains/ai/assistantPrivateNotesApi';
import {
  findTodayPlantWatering,
  loadPlantWateringHistory,
  recordPlantWateringToday,
} from '../lib/plantQuestStorage';
import {
  fetchSleepLogs,
  findTodaySleepRecord,
  formatSleepTimeSummary,
  getLocalIsoDate,
  getMsUntilLocalMidnight,
  persistSleepLog,
  persistSleepLogsBatch,
  removeSleepLog,
} from '../api/sleepLogsApi';
import { soundEngine } from '../lib/sound';
import { initYouTubeAuth } from '../api/youtubeAuth';
import { cozyApiFetch, cozyStorageKey } from '../../../domains/ai/cozyApi';
import {
  createFallbackCharacterStatuses,
  STORAGE_DRAFTS_KEY,
  STORAGE_GYM_MUSIC_KEY,
  STORAGE_MESSAGES_KEY,
  STORAGE_TV_FEED_KEY,
} from '../lib/cozyDeskDefaults';

export interface UseCozyQuestsAndStatusesOptions {
  messages: ChatMessage[];
  drafts: SavedDraft[];
  customTvFeed: TvFeedItem[];
  customGymMusic: GymMusicTrack[];
  firebaseUser: User | null;
  setGoogleUser: React.Dispatch<React.SetStateAction<User | null>>;
  setYoutubeToken: React.Dispatch<React.SetStateAction<string | null>>;
  serverCharacterStatuses: CharacterStatusMap | null;
  setServerCharacterStatuses: React.Dispatch<React.SetStateAction<CharacterStatusMap | null>>;
  clientCharacterActivities: Record<CharacterId, CharacterTaskActivityUpdate>;
  setClientCharacterActivities: React.Dispatch<
    React.SetStateAction<Record<CharacterId, CharacterTaskActivityUpdate>>
  >;
  assistantMood: AssistantMood;
  minaMission: MinaPinMission | null;
  toastTimerRef: React.MutableRefObject<number | null>;
  setToast: React.Dispatch<React.SetStateAction<WorldToast | null>>;
  bubbleTimerRef: React.MutableRefObject<number | null>;
  setMinaBubbleText: React.Dispatch<React.SetStateAction<string | null>>;
  sleepLogs: DailySleepRecord[];
  setSleepLogs: React.Dispatch<React.SetStateAction<DailySleepRecord[]>>;
  setAssistantPrivateNotes: React.Dispatch<React.SetStateAction<AssistantPrivateNote[]>>;
  gameState: GameState;
}

export function useCozyQuestsAndStatuses({
  messages,
  drafts,
  customTvFeed,
  customGymMusic,
  firebaseUser,
  setGoogleUser,
  setYoutubeToken,
  serverCharacterStatuses,
  setServerCharacterStatuses,
  clientCharacterActivities,
  setClientCharacterActivities,
  assistantMood,
  minaMission,
  toastTimerRef,
  setToast,
  bubbleTimerRef,
  setMinaBubbleText,
  sleepLogs,
  setSleepLogs,
  setAssistantPrivateNotes,
  gameState,
}: UseCozyQuestsAndStatusesOptions) {
  // Persist messages & drafts
  useEffect(() => {
    try {
      localStorage.setItem(
        cozyStorageKey(STORAGE_MESSAGES_KEY),
        JSON.stringify(messages.slice(-40))
      );
    } catch {
      // Ignore quota errors
    }
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem(cozyStorageKey(STORAGE_DRAFTS_KEY), JSON.stringify(drafts));
    } catch {
      // Ignore quota errors
    }
  }, [drafts]);

  useEffect(() => {
    try {
      localStorage.setItem(cozyStorageKey(STORAGE_TV_FEED_KEY), JSON.stringify(customTvFeed));
    } catch {
      // Ignore quota errors
    }
  }, [customTvFeed]);

  useEffect(() => {
    try {
      localStorage.setItem(cozyStorageKey(STORAGE_GYM_MUSIC_KEY), JSON.stringify(customGymMusic));
    } catch {
      // Ignore quota errors
    }
  }, [customGymMusic]);

  // Listen to Cozy Desk Google Auth state and clear state on sign-out or expiry
  useEffect(() => {
    const unsubscribe = initYouTubeAuth(
      (user, token) => {
        setGoogleUser(user);
        setYoutubeToken(token);
      },
      () => {
        setGoogleUser(null);
        setYoutubeToken(null);
      }
    );
    return unsubscribe;
  }, [firebaseUser?.uid, setGoogleUser, setYoutubeToken]);

  const lastStatusFetchAtRef = useRef(0);

  const fetchCharacterStatuses = useCallback(
    async (options?: { force?: boolean }) => {
      const now = Date.now();
      if (!options?.force && now - lastStatusFetchAtRef.current < 3_000) {
        return;
      }
      lastStatusFetchAtRef.current = now;
      try {
        const res = await cozyApiFetch('/api/characters/status', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          characters?: CharacterStatusMap;
        };
        if (data.ok && data.characters?.mina) {
          setServerCharacterStatuses(data.characters);
        }
      } catch {
        // Keep last known snapshot silently
      }
    },
    [setServerCharacterStatuses]
  );

  useEffect(() => {
    void fetchCharacterStatuses({ force: true });
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void fetchCharacterStatuses();
    }, 30_000);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void fetchCharacterStatuses();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [fetchCharacterStatuses]);

  const handleUpdateCharacterActivity = useCallback(
    (characterId: CharacterId, activity: CharacterTaskActivityUpdate) => {
      setClientCharacterActivities((prev) => ({
        ...prev,
        [characterId]: activity,
      }));
    },
    [setClientCharacterActivities]
  );

  const characterStatuses = useMemo<CharacterStatusMap>(() => {
    const fallbackStatuses = createFallbackCharacterStatuses();
    const base = serverCharacterStatuses ?? fallbackStatuses;

    const mergeOne = (id: CharacterId): CharacterStatusSnapshot => {
      const serverSnap = base?.[id] ?? fallbackStatuses[id];
      const clientAct = clientCharacterActivities?.[id] ?? { busy: false, taskLabel: null };

      if (id === 'mina' && assistantMood === 'pinning' && minaMission) {
        const shortTitle =
          minaMission.taskTitle.length > 26
            ? `${minaMission.taskTitle.slice(0, 25)}…`
            : minaMission.taskTitle;
        return {
          ...serverSnap,
          status: 'busy',
          currentTask: `ปักหมุดงาน: ${shortTitle}`,
        };
      }

      if (clientAct.busy && clientAct.taskLabel) {
        return {
          ...serverSnap,
          status: 'busy',
          currentTask: clientAct.taskLabel,
        };
      }

      if (serverSnap?.status === 'unavailable') {
        return serverSnap;
      }

      if (clientAct.errorReason) {
        return {
          ...serverSnap,
          status: 'unavailable',
          currentTask: null,
          unavailableReason: clientAct.errorReason,
          unavailableCode: clientAct.errorCode ?? serverSnap.unavailableCode ?? null,
        };
      }

      return serverSnap;
    };

    return {
      mina: mergeOne('mina'),
    };
  }, [assistantMood, clientCharacterActivities, minaMission, serverCharacterStatuses]);

  const showToast = useCallback(
    (text: string, speaker: WorldToast['speaker'] = 'house') => {
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
      }
      setToast({ id: Date.now(), text, speaker });
      toastTimerRef.current = window.setTimeout(() => {
        setToast(null);
      }, 4200);
    },
    [setToast, toastTimerRef]
  );

  const showMinaBubble = useCallback(
    (text: string, durationMs = 4500) => {
      if (bubbleTimerRef.current) {
        window.clearTimeout(bubbleTimerRef.current);
      }
      setMinaBubbleText(text);
      bubbleTimerRef.current = window.setTimeout(() => {
        setMinaBubbleText(null);
      }, durationMs);
    },
    [bubbleTimerRef, setMinaBubbleText]
  );

  // Hydrate daily sleep .json archive from server (merged with local backup)
  useEffect(() => {
    let active = true;
    void fetchSleepLogs().then((records) => {
      if (active) {
        setSleepLogs(records);
      }
    });
    return () => {
      active = false;
    };
  }, [setSleepLogs]);

  // Hydrate user's personal workdesk private notes from server (merged with local backup)
  useEffect(() => {
    let active = true;
    setAssistantPrivateNotes(loadLocalAssistantPrivateNotes());
    void fetchAssistantPrivateNotes().then((notes) => {
      if (active) {
        setAssistantPrivateNotes(notes);
      }
    });
    return () => {
      active = false;
    };
  }, [firebaseUser?.uid, setAssistantPrivateNotes]);

  const [todayIsoDate, setTodayIsoDate] = useState<string>(() => getLocalIsoDate());
  const [plantWateringLogs, setPlantWateringLogs] = useState<DailyPlantWateringRecord[]>(() =>
    loadPlantWateringHistory()
  );
  const [plantWateringTriggerId, setPlantWateringTriggerId] = useState(0);

  // Automatically reset daily quests (sleep upload + 5 entryway potted plants watering) right at local midnight (00:00)
  useEffect(() => {
    const checkDayRollover = () => {
      const current = getLocalIsoDate();
      setTodayIsoDate((prev) => {
        if (prev !== current) {
          if (gameState !== 'TITLE_MENU') {
            showToast(
              'ขึ้นวันใหม่แล้ว (00:00 น.) — ภารกิจบันทึกการนอนและภารกิจรดน้ำต้นไม้ 5 ต้นประจำวันรีเซ็ตแล้วครับ',
              'house'
            );
          }
          return current;
        }
        return prev;
      });
    };

    const msUntilMidnight = getMsUntilLocalMidnight();
    const midnightTimer = window.setTimeout(checkDayRollover, msUntilMidnight);
    const fallbackInterval = window.setInterval(checkDayRollover, 30_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkDayRollover();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearTimeout(midnightTimer);
      window.clearInterval(fallbackInterval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [gameState, showToast, todayIsoDate]);

  const todaySleepRecord = useMemo(
    () => findTodaySleepRecord(sleepLogs, todayIsoDate),
    [sleepLogs, todayIsoDate]
  );
  const hasLoggedTodaySleep = Boolean(todaySleepRecord);
  const todaySleepSummary = useMemo(
    () => formatSleepTimeSummary(todaySleepRecord),
    [todaySleepRecord]
  );

  const todayPlantWateringRecord = useMemo(
    () => findTodayPlantWatering(plantWateringLogs, todayIsoDate),
    [plantWateringLogs, todayIsoDate]
  );
  const hasWateredPlantsToday = Boolean(todayPlantWateringRecord);
  const todayPlantWaterLabel = todayPlantWateringRecord?.lastWateredTimeLabel ?? null;

  const handleWaterPorchPlants = useCallback(() => {
    soundEngine.playWaterPlants();
    setPlantWateringTriggerId((n) => n + 1);
    setPlantWateringLogs((prev) => {
      const { records, todayRecord, wasFirstToday } = recordPlantWateringToday(
        prev,
        todayIsoDate
      );
      if (wasFirstToday) {
        showToast(
          `ภารกิจรดน้ำต้นไม้ทั้ง 5 ต้นวันนี้สำเร็จแล้ว! (${todayRecord.lastWateredTimeLabel}) · รีเซ็ตอัตโนมัติตอน 00:00 น.`,
          'player'
        );
      } else {
        showToast(
          `รดน้ำต้นไม้ทั้ง 5 ต้นเพิ่มความสดชื่นอีกครั้งแล้ว (${todayRecord.lastWateredTimeLabel} · วันนี้รดแล้ว ${todayRecord.wateredCount} ครั้ง)`,
          'player'
        );
      }
      return records;
    });
  }, [showToast, todayIsoDate]);

  const handleSaveSleepLog = useCallback(
    async (record: DailySleepRecord) => {
      const wasDoneToday = hasLoggedTodaySleep;
      const result = await persistSleepLog(record);
      setSleepLogs(result.logs);
      const summary = formatSleepTimeSummary(record);
      if (!result.synced) {
        showToast(
          `บันทึกการนอนไว้ในเครื่องแล้ว แต่ยังซิงก์ขึ้นคลาวด์ไม่สำเร็จ (${result.syncError || 'ตรวจสอบการเชื่อมต่อ'})`,
          'house'
        );
      } else if (!wasDoneToday || record.createdAt === record.updatedAt) {
        showToast(
          `ภารกิจการนอนวันนี้สำเร็จ! ${summary?.hudLabel ?? `วันที่ ${record.date}`} — บันทึก .json เรียบร้อยแล้ว`,
          'player'
        );
      }
      return result;
    },
    [hasLoggedTodaySleep, setSleepLogs, showToast]
  );

  const handleSaveSleepLogsBatch = useCallback(
    async (records: DailySleepRecord[]) => {
      const result = await persistSleepLogsBatch(records);
      setSleepLogs(result.logs);
      if (!result.synced) {
        showToast(
          `นำเข้าข้อมูลไว้ในเครื่องแล้ว แต่ซิงก์ขึ้นคลาวด์ไม่สำเร็จ (${result.syncError || 'ตรวจสอบการเชื่อมต่อ'})`,
          'house'
        );
      }
      return result;
    },
    [setSleepLogs, showToast]
  );

  const handleDeleteSleepLog = useCallback(
    async (id: string) => {
      const result = await removeSleepLog(id);
      setSleepLogs(result.logs);
      if (!result.synced) {
        showToast(
          result.syncError || 'ลบในเครื่องแล้ว และจะซิงก์การลบบนคลาวด์อีกครั้งเมื่อเชื่อมต่อได้',
          'house'
        );
      } else {
        showToast('ลบบันทึกการนอนออกจากคลัง .json แล้ว', 'house');
      }
      return result;
    },
    [setSleepLogs, showToast]
  );

  const handleSaveAssistantPrivateNote = useCallback(
    async (note: AssistantPrivateNote) => {
      const result = await persistAssistantPrivateNote(note);
      setAssistantPrivateNotes(result.notes);
      if (!result.synced) {
        showToast(
          `บันทึกส่วนตัวไว้ในเครื่องแล้ว แต่ยังซิงก์ขึ้นคลาวด์ไม่สำเร็จ (${result.syncError || 'ตรวจสอบการเชื่อมต่อ'})`,
          'house'
        );
      } else {
        showToast(`บันทึกลงสมุดบันทึกส่วนตัว "${note.title}" เรียบร้อยแล้ว`, 'player');
      }
      return result;
    },
    [setAssistantPrivateNotes, showToast]
  );

  const handleDeleteAssistantPrivateNote = useCallback(
    async (id: string) => {
      const result = await removeAssistantPrivateNote(id);
      setAssistantPrivateNotes(result.notes);
      if (!result.synced) {
        showToast(
          result.syncError || 'ลบในเครื่องแล้ว และจะซิงก์การลบบนคลาวด์เมื่อเชื่อมต่อได้',
          'house'
        );
      } else {
        showToast('ลบบันทึกออกจากสมุดบันทึกส่วนตัวแล้ว', 'player');
      }
      return result;
    },
    [setAssistantPrivateNotes, showToast]
  );

  return {
    fetchCharacterStatuses,
    handleUpdateCharacterActivity,
    characterStatuses,
    showToast,
    showMinaBubble,
    todayIsoDate,
    plantWateringTriggerId,
    hasLoggedTodaySleep,
    todaySleepSummary,
    hasWateredPlantsToday,
    todayPlantWaterLabel,
    handleWaterPorchPlants,
    handleSaveSleepLog,
    handleSaveSleepLogsBatch,
    handleDeleteSleepLog,
    handleSaveAssistantPrivateNote,
    handleDeleteAssistantPrivateNote,
  };
}
