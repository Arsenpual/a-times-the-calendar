import { useCallback, useEffect, useState } from 'react';
import {
  getFullscreenElement,
  getSafeFullscreenPortalTarget,
  isFullscreenShortcut,
  toggleDocumentFullscreen,
} from '../../../shared/lib/fullscreen-utils';
import { formatLocalClockHHmm, resolveRealTimeOfDay } from '../../../domains/ai/realTimeClock';
import { soundEngine } from '../lib/sound';
import type { TimeOfDay, TimeOfDayMode } from '../types/game';

interface UseCozyViewportRuntimeOptions {
  isVisible: boolean;
  muted: boolean;
  timeOfDayMode: TimeOfDayMode;
  onFullscreenError: () => void;
}

export function useCozyViewportRuntime({
  isVisible,
  muted,
  timeOfDayMode,
  onFullscreenError,
}: UseCozyViewportRuntimeOptions) {
  const [liveNow, setLiveNow] = useState<Date>(() => new Date());
  const [floatingPortalTarget, setFloatingPortalTarget] = useState<Element | null>(() =>
    getSafeFullscreenPortalTarget()
  );
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(getFullscreenElement()));

  const timeOfDay: TimeOfDay =
    timeOfDayMode === 'auto' ? resolveRealTimeOfDay(liveNow) : timeOfDayMode;
  const liveClockLabel = formatLocalClockHHmm(liveNow);

  useEffect(() => {
    const syncNow = () => setLiveNow(new Date());
    const intervalId = window.setInterval(syncNow, 15_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') syncNow();
    };
    window.addEventListener('focus', syncNow);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncNow);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const syncFullscreenAndPortal = () => {
      setFloatingPortalTarget(getSafeFullscreenPortalTarget());
      setIsFullscreen(Boolean(getFullscreenElement()));
    };
    syncFullscreenAndPortal();
    document.addEventListener('fullscreenchange', syncFullscreenAndPortal);
    document.addEventListener('webkitfullscreenchange', syncFullscreenAndPortal);
    return () => {
      document.removeEventListener('fullscreenchange', syncFullscreenAndPortal);
      document.removeEventListener('webkitfullscreenchange', syncFullscreenAndPortal);
    };
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    try {
      await toggleDocumentFullscreen();
    } catch {
      onFullscreenError();
    }
  }, [onFullscreenError]);

  useEffect(() => {
    if (!isVisible) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isFullscreenShortcut(event)) return;
      event.preventDefault();
      void handleToggleFullscreen();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isVisible, handleToggleFullscreen]);

  // Sync soundEngine mute state when Cozy Desk mode visibility changes
  useEffect(() => {
    if (!isVisible) {
      soundEngine.setMuted(true);
    } else {
      soundEngine.setMuted(muted);
    }
  }, [isVisible, muted]);

  return {
    liveNow,
    setLiveNow,
    timeOfDay,
    liveClockLabel,
    floatingPortalTarget,
    isFullscreen,
    handleToggleFullscreen,
  };
}
