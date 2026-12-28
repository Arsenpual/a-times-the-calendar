import React, { useRef, useState } from "react";
import "../styles/header-right-utilities.css";

const MINA_AVATAR_URL = `${import.meta.env.BASE_URL}cozy-desk/images/mr-zettascale-avatar.svg`;

export function TagSearchBar({
  tagSearchTerms = [],
  setTagSearchTerms,
  tagSearchDraft = "",
  setTagSearchDraft,
  alwaysExpanded = false,
  autoFocus = false,
  onClose = null,
}) {
  const [searchExpanded, setSearchExpanded] = useState(false);
  const inputRef = useRef(null);
  const isSearchExpanded = alwaysExpanded || searchExpanded || tagSearchTerms.length > 0 || Boolean(tagSearchDraft);

  if (!setTagSearchTerms || !setTagSearchDraft) return null;

  const openSearch = () => {
    setSearchExpanded(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  return (
    <div
      className={`tag-search-wrap${isSearchExpanded ? " is-expanded" : " is-collapsed"}${alwaysExpanded ? " is-centered" : ""}`}
      onBlur={(event) => {
        if (alwaysExpanded) return;
        if (!event.currentTarget.contains(event.relatedTarget) && tagSearchTerms.length === 0 && !tagSearchDraft) {
          setSearchExpanded(false);
        }
      }}
    >
      {!isSearchExpanded ? (
        <button
          type="button"
          className="tag-search-trigger"
          onClick={openSearch}
          aria-label="ค้นหากิจกรรมด้วย tag"
          title="ค้นหาด้วย tag"
        >
          <svg className="tag-search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
        </button>
      ) : (
        <>
          <svg className="tag-search-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 4.5 4.5" />
          </svg>
          {tagSearchTerms.map((term) => (
            <span key={term} className="tag-search-chip">
              #{term}
              <button
                type="button"
                className="tag-search-chip-remove"
                onClick={() => setTagSearchTerms((prev) => prev.filter((t) => t !== term))}
                aria-label={`ลบคำค้นหา ${term}`}
              >
                ✕
              </button>
            </span>
          ))}
          <input
            ref={inputRef}
            type="text"
            className="tag-search-input"
            autoFocus={alwaysExpanded ? autoFocus : true}
            placeholder={tagSearchTerms.length === 0 ? "ค้นหากิจกรรมด้วย tag..." : "เพิ่ม tag..."}
            value={tagSearchDraft}
            onChange={(e) => setTagSearchDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                const trimmed = tagSearchDraft.trim();
                setTagSearchDraft("");
                if (!trimmed) return;
                setTagSearchTerms((prev) =>
                  prev.some((t) => t.toLowerCase() === trimmed.toLowerCase()) ? prev : [...prev, trimmed]
                );
              } else if (e.key === "Backspace" && tagSearchDraft === "" && tagSearchTerms.length > 0) {
                setTagSearchTerms((prev) => prev.slice(0, -1));
              } else if (e.key === "Escape" && tagSearchTerms.length === 0 && !tagSearchDraft) {
                if (alwaysExpanded) onClose?.();
                else setSearchExpanded(false);
              }
            }}
            aria-label="ค้นหากิจกรรมด้วย tag — พิมพ์แล้วกด Enter เพื่อค้นหาได้หลาย tag พร้อมกัน"
          />
          {(alwaysExpanded || tagSearchTerms.length > 0 || tagSearchDraft) && (
            <button
              type="button"
              className="tag-search-clear"
              onClick={() => {
                setTagSearchTerms([]);
                setTagSearchDraft("");
                setSearchExpanded(false);
                onClose?.();
              }}
              aria-label={alwaysExpanded ? "ปิดการค้นหาและล้างคำค้นหา" : "ล้างคำค้นหาทั้งหมด"}
              title={alwaysExpanded ? "ปิดการค้นหา" : "ล้างคำค้นหา"}
            >
              ✕
            </button>
          )}
        </>
      )}
    </div>
  );
}

export default function HeaderRightUtilities({
  firebaseUser,
  isGuest = false,
  onLogin = null,
  onEnterGuestMode = null,
  onExitGuestMode = null,
  onExportGuestIcs = null,
  onExportGuestBackup = null,
  onImportGuestBackup = null,
  tagSearchTerms = [],
  setTagSearchTerms,
  tagSearchDraft = "",
  setTagSearchDraft,
  hideTagSearch = false,
  accountMenuRef,
  accountMenuOpen,
  setAccountMenuOpen,
  setSettingsOpen,
  handleLogout,
  onToggleMinaChat = null,
  minaChatOpen = false,
  activityRoom = null,
}) {
  const backupFileInputRef = useRef(null);
  if (!firebaseUser && !isGuest) return null;

  const userInitial = firebaseUser
    ? (firebaseUser.displayName || firebaseUser.email || "U").trim().charAt(0).toUpperCase()
    : "G";
  const isMinaInRoom = Boolean((activityRoom?.isMinaInvited ?? minaChatOpen) && !isGuest);
  const isMinaChatOpen = Boolean(activityRoom?.isChatDrawerOpen ?? minaChatOpen);
  const showMinaCopilot = isMinaInRoom;
  const roomParticipantCount = activityRoom?.participantCount ?? (showMinaCopilot ? 2 : 1);

  return (
    <div className="header-right-utilities">
      {!hideTagSearch && (
        <TagSearchBar
          tagSearchTerms={tagSearchTerms}
          setTagSearchTerms={setTagSearchTerms}
          tagSearchDraft={tagSearchDraft}
          setTagSearchDraft={setTagSearchDraft}
        />
      )}

      <div className="account-menu-wrap" ref={accountMenuRef}>
        <button
          type="button"
          className={`account-menu-trigger${showMinaCopilot ? " is-mina-active" : ""}`}
          onClick={() => setAccountMenuOpen((open) => !open)}
          aria-label={showMinaCopilot ? `เปิดเมนูบัญชีผู้ใช้ (ห้องทำงานร่วมกัน ${roomParticipantCount} คน: คุณ + MR. Zettascale)` : "เปิดเมนูบัญชีผู้ใช้"}
          aria-expanded={accountMenuOpen}
          aria-haspopup="menu"
          title={showMinaCopilot ? `ห้องทำงานร่วมกัน (${roomParticipantCount} คน: คุณ + MR. Zettascale)` : undefined}
        >
          {showMinaCopilot ? (
            <span className="account-menu-copilot-stack" aria-hidden="true">
              <span className="account-menu-copilot-avatar is-user">
                {firebaseUser?.photoURL
                  ? <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
                  : <span className="account-menu-avatar-fallback">{userInitial}</span>}
              </span>
              <span className="account-menu-copilot-avatar is-mina">
                <img src={MINA_AVATAR_URL} alt="" referrerPolicy="no-referrer" />
              </span>
            </span>
          ) : firebaseUser?.photoURL ? (
            <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
          ) : (
            <span className="account-menu-avatar-fallback" aria-hidden="true">{userInitial}</span>
          )}
        </button>
        {accountMenuOpen && (
          <div className="account-menu" role="menu">
            <div className="account-menu-identity">
              {firebaseUser?.photoURL
                ? <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
                : <span className="account-menu-avatar-fallback" aria-hidden="true">{firebaseUser ? (firebaseUser.displayName || firebaseUser.email || "U").trim().charAt(0).toUpperCase() : "G"}</span>}
              <div>
                {firebaseUser ? (
                  <>
                    {firebaseUser.displayName && <strong>{firebaseUser.displayName}</strong>}
                    <span>{firebaseUser.email || "ไม่พบอีเมลบัญชี"}</span>
                  </>
                ) : (
                  <>
                    <strong>โหมดผู้เยี่ยมชม</strong>
                    <span>เก็บข้อมูลบนเบราว์เซอร์เครื่องนี้</span>
                  </>
                )}
              </div>
            </div>
            <div className="account-menu-actions">
              {isMinaInRoom && !isMinaChatOpen && activityRoom?.openChatDrawer && (
                <button
                  type="button"
                  role="menuitem"
                  className="account-mina-button"
                  aria-label="เปิดหน้าต่างแชทMR. Zettascale"
                  title="เปิดหน้าต่างแชทMR. Zettascaleขึ้นมาอีกครั้ง (MR. Zettascaleยังอยู่ในห้อง)"
                  onClick={() => {
                    setAccountMenuOpen(false);
                    activityRoom.openChatDrawer();
                  }}
                >
                  <svg className="account-mina-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                  </svg>
                  <span>เปิดหน้าต่างแชทMR. Zettascale</span>
                </button>
              )}
              {onToggleMinaChat && (
                <button
                  type="button"
                  role="menuitem"
                  className={`account-mina-button${isMinaInRoom ? " is-active" : ""}${isGuest ? " is-muted" : ""}`}
                  disabled={isGuest}
                  aria-disabled={isGuest || undefined}
                  aria-label={isGuest ? "เชิญMR. Zettascaleเข้าห้องทำงาน (ต้องเข้าสู่ระบบ)" : isMinaInRoom ? "ให้MR. Zettascaleออกจากห้องทำงาน" : "เชิญMR. Zettascaleเข้าห้องทำงาน"}
                  title={
                    isGuest
                      ? "เชิญMR. Zettascaleเข้าห้องทำงานได้เฉพาะเมื่อเข้าสู่ระบบ"
                      : isMinaInRoom
                        ? `อยู่ในห้องร่วมกัน (${roomParticipantCount} คน: คุณ + MR. Zettascale) — คลิกเพื่อให้MR. Zettascaleออกจากห้องและหยุดทำงานร่วมทันที`
                        : "เชิญMR. Zettascaleเข้ามาทำงานร่วมกันใน Activity Mode"
                  }
                  onClick={isGuest ? undefined : () => {
                    setAccountMenuOpen(false);
                    onToggleMinaChat();
                  }}
                >
                  {showMinaCopilot ? (
                    <span className="account-mina-duo-avatars" aria-hidden="true">
                      <span className="account-mina-duo-item is-user">
                        {firebaseUser?.photoURL
                          ? <img src={firebaseUser.photoURL} alt="" referrerPolicy="no-referrer" />
                          : <span className="account-menu-avatar-fallback">{userInitial}</span>}
                      </span>
                      <span className="account-mina-duo-item is-mina">
                        <img src={MINA_AVATAR_URL} alt="" referrerPolicy="no-referrer" />
                      </span>
                    </span>
                  ) : (
                    <svg className="account-mina-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 3l1.9 4.8L19 9.5l-4.2 3.1 1.4 5.1L12 14.8l-4.2 2.9 1.4-5.1L5 9.5l5.1-1.7L12 3z" />
                    </svg>
                  )}
                  <span>{isMinaInRoom ? "ให้MR. Zettascaleออกจากห้อง" : "เชิญMR. Zettascaleเข้าห้องทำงาน"}</span>
                </button>
              )}
              <button type="button" role="menuitem" className="account-settings-button" onClick={() => { setSettingsOpen(true); setAccountMenuOpen(false); }}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 13.5a8 8 0 0 0 0-3l1.5-1.2-1.5-2.6-1.8.6a8 8 0 0 0-2.6-1.5L14.7 4h-3l-.3 1.8a8 8 0 0 0-2.6 1.5L7 6.7 5.5 9.3 7 10.5a8 8 0 0 0 0 3l-1.5 1.2L7 17.3l1.8-.6a8 8 0 0 0 2.6 1.5l.3 1.8h3l.3-1.8a8 8 0 0 0 2.6-1.5l1.8.6 1.5-2.6z"/></svg>
                <span>การตั้งค่า</span>
              </button>
              {firebaseUser ? (
                <>
                  {onEnterGuestMode && (
                    <button type="button" role="menuitem" className="account-guest-mode-button" onClick={() => { setAccountMenuOpen(false); onEnterGuestMode(); }}>
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20a8 8 0 0 1 16 0"/></svg>
                      <span>เปิด Guest Mode</span>
                    </button>
                  )}
                  <button type="button" role="menuitem" className="is-danger" onClick={() => { setAccountMenuOpen(false); handleLogout(); }}>
                    ออกจากระบบ
                  </button>
                </>
              ) : (
                <>
                  {onExportGuestIcs && (
                    <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); onExportGuestIcs(); }}>
                      ส่งออกปฏิทิน (.ics)
                    </button>
                  )}
                  {onExportGuestBackup && (
                    <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); onExportGuestBackup(); }}>
                      สำรองข้อมูล (.json)
                    </button>
                  )}
                  {onImportGuestBackup && (
                    <button type="button" role="menuitem" onClick={() => { backupFileInputRef.current?.click(); }}>
                      นำเข้าไฟล์สำรอง (.json)
                    </button>
                  )}
                  {onLogin && (
                    <button type="button" role="menuitem" onClick={() => { setAccountMenuOpen(false); onLogin(); }}>
                      เข้าสู่ระบบด้วย Google
                    </button>
                  )}
                  {onExitGuestMode && (
                    <button type="button" role="menuitem" className="is-danger" onClick={() => { setAccountMenuOpen(false); onExitGuestMode(); }}>
                      กลับไปหน้าเข้าสู่ระบบ
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
      {!firebaseUser && onImportGuestBackup && (
        <input
          ref={backupFileInputRef}
          type="file"
          accept=".json,application/json"
          style={{ display: "none" }}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            setAccountMenuOpen(false);
            onImportGuestBackup(file);
          }}
        />
      )}
    </div>
  );
}
