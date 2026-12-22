import React from "react";
import BentoLoginScreen from "../../features/auth/components/bento-login-screen.jsx";

export default function ActivityAuthState({
  authReady,
  firebaseUser,
  privacyPolicyUrl,
  handleLogin,
  onEnterGuestMode = null,
}) {
  return (
    <>
      {!authReady && (
        <div className="empty-state">
          <p>กำลังตรวจสอบสถานะการเข้าสู่ระบบ...</p>
        </div>
      )}

      {authReady && !firebaseUser && (
        <BentoLoginScreen
          privacyPolicyUrl={privacyPolicyUrl}
          handleLogin={handleLogin}
          onEnterGuestMode={onEnterGuestMode}
        />
      )}
    </>
  );
}
