import { useCallback, useRef } from 'react';
import { soundEngine } from '../lib/sound';
import {
  clearYouTubeAccessToken,
  refreshYouTubeAccessToken,
  requestGoogleDriveWriteAccess,
  signInWithGoogleForYouTube,
  signOutGoogle,
} from '../api/youtubeAuth';

export function useCozyGoogleAuthActions(ctx: any) {
  const {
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
  } = ctx;

  const resetCozyGoogleAccountCaches = useCallback(() => {
    setSyncedTaskLists(null);
    setTasksSyncError(null);
    setGmailUnreadTotal(0);
    setGmailScopeMissing(false);
    setTasksScopeMissing?.(false);
    setGmailFreshArrival(false);
    setLocallyReadMailIds(new Set());
    setLocallyReadUnreadIds(new Set());
    setSuppressedUnreadBaseline?.(null);
    setMinaReadyReviewCount(0);
    knownGmailUnreadIdsRef.current = new Set();
    hasPolledGmailOnceRef.current = false;
  }, [
    hasPolledGmailOnceRef,
    knownGmailUnreadIdsRef,
    setGmailFreshArrival,
    setGmailScopeMissing,
    setGmailUnreadTotal,
    setLocallyReadMailIds,
    setLocallyReadUnreadIds,
    setMinaReadyReviewCount,
    setSuppressedUnreadBaseline,
    setSyncedTaskLists,
    setTasksScopeMissing,
    setTasksSyncError,
  ]);

  const isRefreshingTokenRef = useRef(false);
  const lastTokenRefreshAtRef = useRef(0);

  const handleGoogleSignIn = async () => {
    setIsSigningInGoogle(true);
    setGoogleAuthError(null);
    try {
      const { user, accessToken } = await signInWithGoogleForYouTube();
      resetCozyGoogleAccountCaches();
      setGoogleUser(user);
      setYoutubeToken(accessToken);
      soundEngine.playInteract();
      showToast(
        `เชื่อมต่อบัญชี Google (${user.displayName || user.email || 'Google'}) สำหรับ Gmail, Drive, Tasks และ YouTube เรียบร้อยแล้วครับ`,
        'house'
      );
    } catch (err) {
      const errCode = (err as { code?: string })?.code ?? '';
      if (errCode === 'auth/popup-closed-by-user' || errCode === 'auth/cancelled-popup-request') {
        setGoogleAuthError('ยกเลิกหน้าต่างเข้าสู่ระบบ Google แล้ว สามารถกดเชื่อมต่อใหม่ได้ทุกเมื่อ');
      } else if (errCode === 'auth/popup-blocked') {
        setGoogleAuthError('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วลองกด Sign in with Google อีกครั้ง');
      } else {
        setGoogleAuthError(
          err instanceof Error
            ? err.message
            : 'ไม่สามารถเข้าสู่ระบบ Google ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง'
        );
      }
    } finally {
      setIsSigningInGoogle(false);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await signOutGoogle();
    } finally {
      setGoogleUser(null);
      setYoutubeToken(null);
      setGoogleAuthError(null);
      resetCozyGoogleAccountCaches();
      soundEngine.playInteract();
      showToast(
        'ออกจากระบบบัญชี Google แล้ว สามารถกดเข้าสู่ระบบใหม่เพื่อสลับไปยังบัญชีอื่นได้ครับ',
        'house'
      );
    }
  };

  const handleRequestDriveWriteAccess = async (): Promise<boolean> => {
    setIsSigningInGoogle(true);
    setGoogleAuthError(null);
    try {
      const { user } = await requestGoogleDriveWriteAccess();
      setGoogleUser(user);
      soundEngine.playInteract();
      showToast('ได้รับสิทธิ์บันทึกไฟล์ลง Google Drive แล้วครับ', 'house');
      return true;
    } catch (err) {
      const errCode = (err as { code?: string })?.code ?? '';
      if (errCode === 'auth/popup-closed-by-user' || errCode === 'auth/cancelled-popup-request') {
        setGoogleAuthError('ยกเลิกหน้าต่างขอสิทธิ์ Google Drive แล้ว สามารถกดขอสิทธิ์ใหม่ได้ทุกเมื่อ');
      } else if (errCode === 'auth/popup-blocked') {
        setGoogleAuthError('เบราว์เซอร์บล็อกหน้าต่างป๊อปอัป กรุณาอนุญาตป๊อปอัปแล้วกดขอสิทธิ์เขียน Google Drive อีกครั้ง');
      } else {
        setGoogleAuthError(
          err instanceof Error
            ? err.message
            : 'ไม่สามารถขอสิทธิ์เขียน Google Drive ได้ (อาจถูกจำกัดโดย OAuth Client ของโปรเจกต์)'
        );
      }
      return false;
    } finally {
      setIsSigningInGoogle(false);
    }
  };

  const handleYouTubeTokenExpired = useCallback(() => {
    if (isRefreshingTokenRef.current) return;
    const now = Date.now();
    // Prevent tight refresh loops if a freshly refreshed token still fails immediately
    if (now - lastTokenRefreshAtRef.current < 15_000) {
      clearYouTubeAccessToken();
      setGoogleUser(null);
      setYoutubeToken(null);
      resetCozyGoogleAccountCaches();
      return;
    }
    isRefreshingTokenRef.current = true;
    lastTokenRefreshAtRef.current = now;
    void refreshYouTubeAccessToken(true)
      .then((refreshed) => {
        if (refreshed) {
          setGoogleUser(refreshed.user);
          setYoutubeToken(refreshed.accessToken);
          return;
        }
        clearYouTubeAccessToken();
        setGoogleUser(null);
        setYoutubeToken(null);
        resetCozyGoogleAccountCaches();
      })
      .finally(() => {
        isRefreshingTokenRef.current = false;
      });
  }, [resetCozyGoogleAccountCaches, setGoogleUser, setYoutubeToken]);

  return {
    handleGoogleSignIn,
    handleGoogleSignOut,
    handleRequestDriveWriteAccess,
    handleYouTubeTokenExpired,
  };
}
