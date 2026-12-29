import { useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ExternalLink,
  HardDrive,
  Loader2,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type { GoogleDriveFile } from '../types/game';
import { isSafeHttpsUrl } from '../../../shared/lib/safe-url.js';
import { DRIVE_FOLDER_MIME } from '../api/driveApi';
import {
  DriveFileGlyph,
  formatDriveBytes,
  formatDriveDate,
  getDriveFileTypeLabel,
  GoogleDriveMark,
  GoogleSignInButton,
} from './DriveTableSubsections';

interface DriveTableHeaderProps {
  isAuthenticated: boolean;
  googleUser: User | null;
  searchInput: string;
  activeSearch: string;
  isLoading: boolean;
  onToggleSidebar: () => void;
  onSearchInputChange: (value: string) => void;
  onClearSearch: () => void;
  onSearchSubmit: (e: React.FormEvent) => void;
  onRefresh: () => void;
  onGoogleSignOut: () => void;
  onClose: () => void;
}

export function DriveTableHeader({
  isAuthenticated,
  googleUser,
  searchInput,
  activeSearch,
  isLoading,
  onToggleSidebar,
  onSearchInputChange,
  onClearSearch,
  onSearchSubmit,
  onRefresh,
  onGoogleSignOut,
  onClose,
}: DriveTableHeaderProps) {
  return (
    <header className="gdrive-header">
      <div className="gdrive-header-brand">
        {isAuthenticated && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="สลับเมนูด้านซ้าย"
            className="gdrive-icon-btn"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}
        <GoogleDriveMark className="h-8 w-8 shrink-0" />
        <h2 className="gdrive-wordmark">Drive</h2>
      </div>

      {isAuthenticated ? (
        <form onSubmit={onSearchSubmit} className="gdrive-search-form">
          <div className="gdrive-search-box">
            <Search className="h-5 w-5 gdrive-search-icon" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder="ค้นหาในไดรฟ์"
              aria-label="ค้นหาในไดรฟ์"
              className="gdrive-search-input"
            />
            {(searchInput || activeSearch) && (
              <button
                type="button"
                onClick={onClearSearch}
                aria-label="ล้างคำค้นหา"
                className="gdrive-icon-btn gdrive-icon-btn--sm"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>
      ) : (
        <div className="flex-1" />
      )}

      <div className="gdrive-header-actions">
        {isAuthenticated && googleUser && (
          <>
            <button
              type="button"
              onClick={onRefresh}
              disabled={isLoading}
              title="รีเฟรชรายการ"
              aria-label="รีเฟรชรายการ"
              className="gdrive-icon-btn"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            <a
              href="https://drive.google.com"
              target="_blank"
              rel="noopener noreferrer"
              title="เปิด Google Drive ในแท็บใหม่"
              aria-label="เปิด Google Drive ในแท็บใหม่"
              className="gdrive-icon-btn"
            >
              <ExternalLink className="h-4 w-4" />
            </a>

            {googleUser.email && (
              <span className="gdrive-user-email" title={googleUser.email}>
                {googleUser.email}
              </span>
            )}

            <button
              type="button"
              onClick={onGoogleSignOut}
              title="ออกจากระบบเพื่อเปลี่ยนบัญชี Google"
              className="gdrive-btn"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">ออกจากระบบ</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onClose}
          className="gdrive-btn"
        >
          <X className="h-4 w-4" />
          <span>ปิด</span>
        </button>
      </div>
    </header>
  );
}

export function DriveWelcomeScreen({
  isSigningIn,
  onGoogleSignIn,
}: {
  isSigningIn: boolean;
  onGoogleSignIn: () => void;
}) {
  return (
    <div className="gdrive-welcome">
      <div className="gdrive-welcome-card">
        <div className="mx-auto flex h-14 w-14 items-center justify-center">
          <GoogleDriveMark className="h-14 w-14" />
        </div>
        <h3 className="gdrive-welcome-title">เชื่อมต่อ Google Drive (เฉพาะไฟล์ของแอป)</h3>
        <p className="gdrive-welcome-desc">
          อนุญาตสิทธิ์แบบจำกัดเฉพาะไฟล์ของแอป (drive.file) เพื่อสร้างโฟลเดอร์ อัปโหลดไฟล์ และเปิดอ่านเอกสารที่สร้างหรืออัปโหลดผ่าน T.i.M.E.S. โดยแอปไม่ขอสิทธิ์เข้าถึงไฟล์ส่วนตัวอื่นใน Google Drive ของคุณ
        </p>
        <GoogleSignInButton onClick={onGoogleSignIn} disabled={isSigningIn} />
      </div>
    </div>
  );
}

interface DriveDetailsDrawerProps {
  file: GoogleDriveFile | null;
  previewText: string | null;
  isLoadingPreview: boolean;
  previewError: string | null;
  onClose: () => void;
}

export function DriveDetailsDrawer({
  file,
  previewText,
  isLoadingPreview,
  previewError,
  onClose,
}: DriveDetailsDrawerProps) {
  const [thumbFailed, setThumbFailed] = useState(false);

  useEffect(() => {
    setThumbFailed(false);
  }, [file?.id]);

  return (
    <aside className="gdrive-drawer" aria-label="รายละเอียดไฟล์">
      <div className="gdrive-drawer-head">
        <div className="gdrive-drawer-title-group">
          {file ? (
            <DriveFileGlyph mimeType={file.mimeType} size={22} />
          ) : (
            <HardDrive className="h-5 w-5 shrink-0 gdrive-icon-subtle" />
          )}
          <h3 className="gdrive-drawer-title">
            {file ? file.name : 'รายละเอียดไดรฟ์'}
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดแผงรายละเอียด"
          className="gdrive-icon-btn gdrive-icon-btn--sm"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {!file ? (
        <div className="gdrive-center-state">
          <HardDrive className="h-10 w-10 gdrive-icon-empty" />
          <p className="gdrive-center-desc">
            เลือกไฟล์หรือโฟลเดอร์เพื่อดูรายละเอียดและตัวอย่างเนื้อหาที่นี่
          </p>
        </div>
      ) : (
        <>
          <div className="cozy-scroll gdrive-drawer-body">
            {isLoadingPreview ? (
              <div className="gdrive-drawer-preview-box">
                <Loader2 className="h-5 w-5 animate-spin gdrive-blue" />
              </div>
            ) : previewText !== null ? (
              <pre className="cozy-scroll gdrive-drawer-text-preview">
                {previewText.trim() || '(ไฟล์นี้ยังไม่มีข้อความ)'}
              </pre>
            ) : previewError ? (
              <div className="gdrive-drawer-text-preview">{previewError}</div>
            ) : (
              <div className="gdrive-drawer-preview-box">
                {file.thumbnailLink && !thumbFailed ? (
                  <img
                    src={file.thumbnailLink}
                    alt={file.name}
                    referrerPolicy="no-referrer"
                    onError={() => setThumbFailed(true)}
                    className="gdrive-drawer-thumb"
                  />
                ) : (
                  <DriveFileGlyph mimeType={file.mimeType} size={52} />
                )}
              </div>
            )}

            <dl className="gdrive-meta-list">
              <div className="gdrive-meta-item">
                <dt className="gdrive-meta-label">ประเภท</dt>
                <dd className="gdrive-meta-value">{getDriveFileTypeLabel(file.mimeType)}</dd>
              </div>
              {file.mimeType !== DRIVE_FOLDER_MIME && (
                <div className="gdrive-meta-item">
                  <dt className="gdrive-meta-label">ขนาด</dt>
                  <dd className="gdrive-meta-value">{formatDriveBytes(file.size)}</dd>
                </div>
              )}
              <div className="gdrive-meta-item">
                <dt className="gdrive-meta-label">เจ้าของ</dt>
                <dd className="gdrive-meta-value">
                  {file.ownedByMe ? 'ฉัน' : file.ownerName || '—'}
                </dd>
              </div>
              <div className="gdrive-meta-item">
                <dt className="gdrive-meta-label">แก้ไขล่าสุด</dt>
                <dd className="gdrive-meta-value">{formatDriveDate(file.modifiedTime)}</dd>
              </div>
            </dl>
          </div>

          {isSafeHttpsUrl(file.webViewLink) && !file.trashed && (
            <div className="gdrive-drawer-foot">
              <a
                href={file.webViewLink}
                target="_blank"
                rel="noopener noreferrer"
                className="gdrive-btn gdrive-btn--primary gdrive-btn--full"
              >
                <ExternalLink className="h-4 w-4" />
                <span>เปิดใน Google Drive</span>
              </a>
            </div>
          )}
        </>
      )}
    </aside>
  );
}

export function DriveNameDialog({
  title,
  initialValue,
  confirmLabel,
  isSaving,
  onSubmit,
  onClose,
}: {
  title: string;
  initialValue: string;
  confirmLabel: string;
  isSaving: boolean;
  onSubmit: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState(initialValue);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="gdrive-dialog-backdrop"
    >
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          if (value.trim()) onSubmit(value.trim());
        }}
        className="gdrive-dialog"
      >
        <div className="gdrive-dialog-head">
          <h3 className="gdrive-dialog-title">{title}</h3>
        </div>
        <div className="gdrive-dialog-body">
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="gdrive-dialog-input"
          />
        </div>
        <div className="gdrive-dialog-foot">
          <button
            type="button"
            onClick={onClose}
            className="gdrive-btn gdrive-btn--ghost"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={!value.trim() || isSaving}
            className="gdrive-btn gdrive-btn--primary"
          >
            {isSaving ? 'กำลังบันทึก...' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}

export function DriveConfirmDialog({
  title,
  description,
  confirmLabel,
  isSaving,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  isSaving: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={onClose}
      className="gdrive-dialog-backdrop"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="gdrive-dialog"
      >
        <div className="gdrive-dialog-head">
          <h3 className="gdrive-dialog-title">{title}</h3>
        </div>
        <div className="gdrive-dialog-body">
          <p className="gdrive-dialog-desc">{description}</p>
        </div>
        <div className="gdrive-dialog-foot">
          <button
            type="button"
            onClick={onClose}
            className="gdrive-btn gdrive-btn--ghost"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={onConfirm}
            className="gdrive-btn gdrive-btn--danger"
          >
            {isSaving ? 'กำลังดำเนินการ...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
