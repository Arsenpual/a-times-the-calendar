import { useEffect, useRef, useState } from 'react';
import {
  Clock,
  Cloud,
  File,
  FileAudio,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderPlus,
  HardDrive,
  Home,
  Image as ImageIcon,
  Loader2,
  Plus,
  Presentation,
  Star,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  DRIVE_DOC_MIME,
  DRIVE_FOLDER_MIME,
  DRIVE_SHEET_MIME,
  DRIVE_SLIDE_MIME,
  type DriveSidebarSection,
  type DriveStorageQuota,
} from '../api/driveApi';

export function formatDriveDate(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDriveBytes(sizeStr?: string | number | null): string {
  if (sizeStr === undefined || sizeStr === null || sizeStr === '') return '—';
  const bytes = typeof sizeStr === 'number' ? sizeStr : Number(sizeStr);
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getDriveFileTypeLabel(mimeType: string): string {
  if (mimeType === DRIVE_FOLDER_MIME) return 'โฟลเดอร์ Google Drive';
  if (mimeType === DRIVE_DOC_MIME) return 'Google เอกสาร';
  if (mimeType === DRIVE_SHEET_MIME) return 'Google ชีต';
  if (mimeType === DRIVE_SLIDE_MIME) return 'Google สไลด์';
  if (mimeType === 'application/pdf') return 'เอกสาร PDF';
  if (mimeType === 'text/csv') return 'ไฟล์ CSV';
  if (mimeType.startsWith('image/')) return 'รูปภาพ';
  if (mimeType.startsWith('video/')) return 'วิดีโอ';
  if (mimeType.startsWith('audio/')) return 'ไฟล์เสียง';
  if (mimeType.startsWith('text/') || mimeType === 'application/json') return 'ไฟล์ข้อความ';
  return 'ไฟล์';
}

export function GoogleDriveMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 87.3 78"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M6.6 66.85l3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8H0c0 1.55.4 3.1 1.2 4.5l5.4 9.35z"
        fill="#0066DA"
      />
      <path
        d="M43.65 25L29.9 1.2c-1.35.8-2.5 1.9-3.3 3.3L1.2 48.5C.4 49.9 0 51.45 0 53h27.5l16.15-28z"
        fill="#00AC47"
      />
      <path
        d="M73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5H59.8l5.85 11.5 7.9 12.3z"
        fill="#EA4335"
      />
      <path
        d="M43.65 25L57.4 1.2C56.05.4 54.5 0 52.9 0H34.4c-1.6 0-3.15.45-4.5 1.2L43.65 25z"
        fill="#00832D"
      />
      <path
        d="M59.8 53H27.5L13.75 76.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2L59.8 53z"
        fill="#2684FC"
      />
      <path
        d="M73.4 26.5l-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3L43.65 25 59.8 53h27.45c0-1.55-.4-3.1-1.2-4.5l-12.65-22z"
        fill="#FFBA00"
      />
    </svg>
  );
}

export function GoogleSignInButton({
  onClick,
  disabled,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="gdrive-google-signin"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 48 48"
        className="h-4 w-4 shrink-0"
        aria-hidden="true"
      >
        <path
          fill="#EA4335"
          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
        />
        <path
          fill="#4285F4"
          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
        />
        <path
          fill="#FBBC05"
          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
        />
        <path
          fill="#34A853"
          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
        />
      </svg>
      <span>{disabled ? 'กำลังเข้าสู่ระบบ...' : 'ลงชื่อเข้าใช้ด้วย Google'}</span>
    </button>
  );
}

export function DriveFileGlyph({
  mimeType,
  size = 20,
}: {
  mimeType: string;
  size?: number;
}) {
  const style = { width: size, height: size, flexShrink: 0 };

  if (mimeType === DRIVE_FOLDER_MIME) {
    return <Folder style={{ ...style, color: '#5f6368', fill: '#5f6368' }} />;
  }
  if (mimeType === DRIVE_DOC_MIME) {
    return <FileText style={{ ...style, color: '#4285f4' }} />;
  }
  if (mimeType === DRIVE_SHEET_MIME || mimeType === 'text/csv') {
    return <FileSpreadsheet style={{ ...style, color: '#0f9d58' }} />;
  }
  if (mimeType === DRIVE_SLIDE_MIME) {
    return <Presentation style={{ ...style, color: '#f4b400' }} />;
  }
  if (mimeType === 'application/pdf') {
    return <FileText style={{ ...style, color: '#ea4335' }} />;
  }
  if (mimeType.startsWith('image/')) {
    return <ImageIcon style={{ ...style, color: '#d93025' }} />;
  }
  if (mimeType.startsWith('video/')) {
    return <FileVideo style={{ ...style, color: '#d93025' }} />;
  }
  if (mimeType.startsWith('audio/')) {
    return <FileAudio style={{ ...style, color: '#e37400' }} />;
  }
  if (mimeType.startsWith('text/') || mimeType === 'application/json') {
    return <FileCode2 style={{ ...style, color: '#1a73e8' }} />;
  }
  return <File style={{ ...style, color: '#5f6368' }} />;
}

interface GoogleDriveSidebarProps {
  isOpen: boolean;
  activeSection: DriveSidebarSection;
  quota: DriveStorageQuota | null;
  isUploading: boolean;
  onSelectSection: (section: DriveSidebarSection) => void;
  onOpenNewFolder: () => void;
  onTriggerUpload: () => void;
}

export function GoogleDriveSidebar({
  isOpen,
  activeSection,
  quota,
  isUploading,
  onSelectSection,
  onOpenNewFolder,
  onTriggerUpload,
}: GoogleDriveSidebarProps) {
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!newMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuWrapRef.current && !menuWrapRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [newMenuOpen]);

  if (!isOpen) return null;

  const usagePercent =
    quota && quota.limit && quota.limit > 0
      ? Math.min(100, Math.max(1, Math.round((quota.usage / quota.limit) * 100)))
      : 0;

  const barClass =
    usagePercent >= 95
      ? 'gdrive-storage-fill gdrive-storage-fill--danger'
      : usagePercent >= 80
        ? 'gdrive-storage-fill gdrive-storage-fill--warn'
        : 'gdrive-storage-fill';

  return (
    <aside className="cozy-scroll gdrive-sidebar" aria-label="เมนูหลัก Google Drive">
      <div className="gdrive-new-wrap" ref={menuWrapRef}>
        <button
          type="button"
          onClick={() => setNewMenuOpen((prev) => !prev)}
          disabled={isUploading}
          className="gdrive-new-btn"
        >
          {isUploading ? (
            <Loader2 className="h-5 w-5 animate-spin gdrive-blue" />
          ) : (
            <Plus className="h-5 w-5" />
          )}
          <span>{isUploading ? 'กำลังอัปโหลด...' : 'ใหม่'}</span>
        </button>

        {newMenuOpen && (
          <div className="gdrive-new-menu" role="menu">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setNewMenuOpen(false);
                onOpenNewFolder();
              }}
              className="gdrive-menu-item"
            >
              <FolderPlus className="h-4 w-4 gdrive-icon-muted" />
              <span>โฟลเดอร์ใหม่</span>
            </button>
            <div className="gdrive-menu-divider" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setNewMenuOpen(false);
                onTriggerUpload();
              }}
              className="gdrive-menu-item"
            >
              <Upload className="h-4 w-4 gdrive-icon-muted" />
              <span>อัปโหลดไฟล์</span>
            </button>
          </div>
        )}
      </div>

      <nav className="gdrive-nav">
        <button
          type="button"
          onClick={() => onSelectSection('home')}
          className={`gdrive-nav-item ${activeSection === 'home' ? 'gdrive-nav-item--active' : ''}`}
        >
          <Home className="h-4 w-4 shrink-0" />
          <span>หน้าแรก</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('my_drive')}
          className={`gdrive-nav-item ${activeSection === 'my_drive' ? 'gdrive-nav-item--active' : ''}`}
        >
          <HardDrive className="h-4 w-4 shrink-0" />
          <span>ไดรฟ์ของฉัน</span>
        </button>

        <div className="gdrive-nav-divider" />

        <button
          type="button"
          onClick={() => onSelectSection('shared')}
          className={`gdrive-nav-item ${activeSection === 'shared' ? 'gdrive-nav-item--active' : ''}`}
        >
          <Users className="h-4 w-4 shrink-0" />
          <span>แชร์กับฉัน</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('recent')}
          className={`gdrive-nav-item ${activeSection === 'recent' ? 'gdrive-nav-item--active' : ''}`}
        >
          <Clock className="h-4 w-4 shrink-0" />
          <span>ล่าสุด</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('starred')}
          className={`gdrive-nav-item ${activeSection === 'starred' ? 'gdrive-nav-item--active' : ''}`}
        >
          <Star className="h-4 w-4 shrink-0" />
          <span>ติดดาว</span>
        </button>

        <div className="gdrive-nav-divider" />

        <button
          type="button"
          onClick={() => onSelectSection('trash')}
          className={`gdrive-nav-item ${activeSection === 'trash' ? 'gdrive-nav-item--active' : ''}`}
        >
          <Trash2 className="h-4 w-4 shrink-0" />
          <span>ถังขยะ</span>
        </button>
      </nav>

      {quota && (
        <div className="gdrive-storage">
          <div className="gdrive-storage-header">
            <Cloud className="h-4 w-4 shrink-0 gdrive-icon-muted" />
            <span>พื้นที่เก็บข้อมูล</span>
          </div>
          {quota.limit && (
            <div className="gdrive-storage-track" aria-hidden="true">
              <div className={barClass} style={{ width: `${usagePercent}%` }} />
            </div>
          )}
          <p className="gdrive-storage-text">
            {quota.limit
              ? `ใช้ไป ${formatDriveBytes(quota.usage)} จาก ${formatDriveBytes(quota.limit)}`
              : `ใช้ไป ${formatDriveBytes(quota.usage)}`}
          </p>
        </div>
      )}
    </aside>
  );
}
