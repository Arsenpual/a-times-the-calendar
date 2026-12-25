import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Clock,
  Cloud,
  ExternalLink,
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
  MoreVertical,
  Pencil,
  Plus,
  Presentation,
  RotateCcw,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type { GoogleDriveFile } from '../types/game';
import { isSafeHttpsUrl } from '../../../shared/lib/safe-url.js';
import {
  DRIVE_DOC_MIME,
  DRIVE_FOLDER_MIME,
  DRIVE_SHEET_MIME,
  DRIVE_SLIDE_MIME,
  type DriveSidebarSection,
  type DriveSortDirection,
  type DriveSortField,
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

interface FileActionMenuProps {
  file: GoogleDriveFile;
  isTrashView: boolean;
  onClose: () => void;
  onOpen: (file: GoogleDriveFile) => void;
  onToggleStar: (file: GoogleDriveFile) => void;
  onRename: (file: GoogleDriveFile) => void;
  onMoveToTrash: (file: GoogleDriveFile) => void;
  onRestore: (file: GoogleDriveFile) => void;
  onDeleteForever: (file: GoogleDriveFile) => void;
}

function FileActionMenu({
  file,
  isTrashView,
  onClose,
  onOpen,
  onToggleStar,
  onRename,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
}: FileActionMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handleOutside);
    return () => window.removeEventListener('mousedown', handleOutside);
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      role="menu"
      onClick={(e) => e.stopPropagation()}
      className="gdrive-menu"
    >
      {isTrashView ? (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onRestore(file);
            }}
            className="gdrive-menu-item"
          >
            <RotateCcw className="h-4 w-4 gdrive-icon-muted" />
            <span>กู้คืน</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onDeleteForever(file);
            }}
            className="gdrive-menu-item gdrive-menu-item--danger"
          >
            <Trash2 className="h-4 w-4" />
            <span>ลบถาวร</span>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onOpen(file);
            }}
            className="gdrive-menu-item"
          >
            <Folder className="h-4 w-4 gdrive-icon-muted" />
            <span>{file.mimeType === DRIVE_FOLDER_MIME ? 'เปิดโฟลเดอร์' : 'ดูตัวอย่างและรายละเอียด'}</span>
          </button>

          {isSafeHttpsUrl(file.webViewLink) && (
            <a
              href={file.webViewLink}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={onClose}
              className="gdrive-menu-item"
            >
              <ExternalLink className="h-4 w-4 gdrive-icon-muted" />
              <span>เปิดใน Google Drive</span>
            </a>
          )}

          <div className="gdrive-menu-divider" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onToggleStar(file);
            }}
            className="gdrive-menu-item"
          >
            <Star className={`h-4 w-4 ${file.starred ? 'gdrive-star-filled' : 'gdrive-icon-muted'}`} />
            <span>{file.starred ? 'นำออกจากรายการที่ติดดาว' : 'เพิ่มลงในรายการที่ติดดาว'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onRename(file);
            }}
            className="gdrive-menu-item"
          >
            <Pencil className="h-4 w-4 gdrive-icon-muted" />
            <span>เปลี่ยนชื่อ</span>
          </button>

          <div className="gdrive-menu-divider" />

          <button
            type="button"
            role="menuitem"
            onClick={() => {
              onClose();
              onMoveToTrash(file);
            }}
            className="gdrive-menu-item gdrive-menu-item--danger"
          >
            <Trash2 className="h-4 w-4" />
            <span>ย้ายไปที่ถังขยะ</span>
          </button>
        </>
      )}
    </div>
  );
}

interface DriveFilesViewProps {
  files: GoogleDriveFile[];
  selectedFileId: string | null;
  isTrashView: boolean;
  sortField: DriveSortField;
  sortDirection: DriveSortDirection;
  onToggleSort: (field: DriveSortField) => void;
  onSelectFile: (file: GoogleDriveFile) => void;
  onOpenFileOrFolder: (file: GoogleDriveFile) => void;
  onToggleStar: (file: GoogleDriveFile) => void;
  onRename: (file: GoogleDriveFile) => void;
  onMoveToTrash: (file: GoogleDriveFile) => void;
  onRestore: (file: GoogleDriveFile) => void;
  onDeleteForever: (file: GoogleDriveFile) => void;
}

export function DriveFileListTable({
  files,
  selectedFileId,
  isTrashView,
  sortField,
  sortDirection,
  onToggleSort,
  onSelectFile,
  onOpenFileOrFolder,
  onToggleStar,
  onRename,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
}: DriveFilesViewProps) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const renderSortIcon = (field: DriveSortField) => {
    if (sortField !== field) return null;
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5" />
    );
  };

  return (
    <table className="gdrive-table">
      <thead>
        <tr>
          <th className="gdrive-col-name">
            <button
              type="button"
              onClick={() => onToggleSort('name')}
              className="gdrive-sort-btn"
            >
              <span>ชื่อ</span>
              {renderSortIcon('name')}
            </button>
          </th>
          <th className="gdrive-col-owner">เจ้าของ</th>
          <th className="gdrive-col-modified">
            <button
              type="button"
              onClick={() => onToggleSort('modifiedTime')}
              className="gdrive-sort-btn"
            >
              <span>แก้ไขล่าสุด</span>
              {renderSortIcon('modifiedTime')}
            </button>
          </th>
          <th className="gdrive-col-size">ขนาดไฟล์</th>
          <th className="gdrive-col-actions" aria-label="การดำเนินการ" />
        </tr>
      </thead>
      <tbody>
        {files.map((file) => {
          const isSelected = selectedFileId === file.id;
          const ownerLabel = file.ownedByMe ? 'ฉัน' : file.ownerName || '—';
          const ownerInitial = ownerLabel === 'ฉัน' ? 'ฉ' : ownerLabel.slice(0, 1).toUpperCase();

          return (
            <tr
              key={file.id}
              onClick={() => onSelectFile(file)}
              onDoubleClick={() => onOpenFileOrFolder(file)}
              className={`gdrive-row ${isSelected ? 'gdrive-row--selected' : ''}`}
            >
              <td className="gdrive-cell">
                <div className="gdrive-cell-name-inner">
                  <DriveFileGlyph mimeType={file.mimeType} size={20} />
                  <span className="gdrive-file-title" title={file.name}>
                    {file.name}
                  </span>
                  {file.starred && !isTrashView && (
                    <Star className="h-3.5 w-3.5 shrink-0 gdrive-star-filled" />
                  )}
                </div>
              </td>

              <td className="gdrive-cell gdrive-col-owner">
                <div className="gdrive-owner-wrap">
                  <span className="gdrive-owner-avatar" aria-hidden="true">
                    {ownerInitial}
                  </span>
                  <span className="truncate">{ownerLabel}</span>
                </div>
              </td>

              <td className="gdrive-cell gdrive-cell--tabular">
                {formatDriveDate(file.modifiedTime)}
              </td>

              <td className="gdrive-cell gdrive-cell--tabular gdrive-col-size">
                {file.mimeType === DRIVE_FOLDER_MIME ? '—' : formatDriveBytes(file.size)}
              </td>

              <td className="gdrive-row-actions-cell">
                <div className="gdrive-row-actions">
                  {!isTrashView && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleStar(file);
                      }}
                      title={file.starred ? 'นำดาวออก' : 'ติดดาว'}
                      aria-label={file.starred ? 'นำดาวออก' : 'ติดดาว'}
                      className="gdrive-row-hover-btn"
                    >
                      <Star
                        className={`h-4 w-4 ${file.starred ? 'gdrive-star-filled' : ''}`}
                      />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId((prev) => (prev === file.id ? null : file.id));
                    }}
                    title="ตัวเลือกเพิ่มเติม"
                    aria-label={`ตัวเลือกเพิ่มเติมสำหรับ ${file.name}`}
                    className={`gdrive-row-hover-btn ${openMenuId === file.id ? 'gdrive-row-hover-btn--always' : ''}`}
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>

                {openMenuId === file.id && (
                  <FileActionMenu
                    file={file}
                    isTrashView={isTrashView}
                    onClose={() => setOpenMenuId(null)}
                    onOpen={onOpenFileOrFolder}
                    onToggleStar={onToggleStar}
                    onRename={onRename}
                    onMoveToTrash={onMoveToTrash}
                    onRestore={onRestore}
                    onDeleteForever={onDeleteForever}
                  />
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function DriveGridThumb({ file }: { file: GoogleDriveFile }) {
  const [thumbFailed, setThumbFailed] = useState(false);

  if (file.thumbnailLink && !thumbFailed) {
    return (
      <img
        src={file.thumbnailLink}
        alt={file.name}
        referrerPolicy="no-referrer"
        onError={() => setThumbFailed(true)}
        className="gdrive-file-card-thumb"
      />
    );
  }
  return <DriveFileGlyph mimeType={file.mimeType} size={40} />;
}

export function DriveFileGridView({
  files,
  selectedFileId,
  isTrashView,
  onSelectFile,
  onOpenFileOrFolder,
  onToggleStar,
  onRename,
  onMoveToTrash,
  onRestore,
  onDeleteForever,
}: Omit<DriveFilesViewProps, 'sortField' | 'sortDirection' | 'onToggleSort'>) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const folders = files.filter((f) => f.mimeType === DRIVE_FOLDER_MIME);
  const regularFiles = files.filter((f) => f.mimeType !== DRIVE_FOLDER_MIME);

  return (
    <div>
      {folders.length > 0 && (
        <section className="gdrive-grid-section">
          <h3 className="gdrive-grid-heading">โฟลเดอร์</h3>
          <div className="gdrive-folder-grid">
            {folders.map((folder) => {
              const isSelected = selectedFileId === folder.id;
              return (
                <div
                  key={folder.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectFile(folder)}
                  onDoubleClick={() => onOpenFileOrFolder(folder)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onOpenFileOrFolder(folder);
                  }}
                  className={`gdrive-folder-tile ${isSelected ? 'gdrive-folder-tile--selected' : ''}`}
                >
                  <div className="gdrive-folder-tile-left">
                    <DriveFileGlyph mimeType={folder.mimeType} size={20} />
                    <span className="gdrive-file-title" title={folder.name}>
                      {folder.name}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId((prev) => (prev === folder.id ? null : folder.id));
                    }}
                    aria-label={`ตัวเลือกเพิ่มเติมสำหรับ ${folder.name}`}
                    className="gdrive-icon-btn gdrive-icon-btn--sm"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>

                  {openMenuId === folder.id && (
                    <FileActionMenu
                      file={folder}
                      isTrashView={isTrashView}
                      onClose={() => setOpenMenuId(null)}
                      onOpen={onOpenFileOrFolder}
                      onToggleStar={onToggleStar}
                      onRename={onRename}
                      onMoveToTrash={onMoveToTrash}
                      onRestore={onRestore}
                      onDeleteForever={onDeleteForever}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {regularFiles.length > 0 && (
        <section className="gdrive-grid-section">
          <h3 className="gdrive-grid-heading">ไฟล์</h3>
          <div className="gdrive-file-grid">
            {regularFiles.map((file) => {
              const isSelected = selectedFileId === file.id;
              return (
                <div
                  key={file.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectFile(file)}
                  onDoubleClick={() => onOpenFileOrFolder(file)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onOpenFileOrFolder(file);
                  }}
                  className={`gdrive-file-card ${isSelected ? 'gdrive-file-card--selected' : ''}`}
                >
                  <div className="gdrive-file-card-top">
                    <div className="gdrive-file-card-title-wrap">
                      <DriveFileGlyph mimeType={file.mimeType} size={18} />
                      <span className="gdrive-file-title" title={file.name}>
                        {file.name}
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenMenuId((prev) => (prev === file.id ? null : file.id));
                      }}
                      aria-label={`ตัวเลือกเพิ่มเติมสำหรับ ${file.name}`}
                      className="gdrive-icon-btn gdrive-icon-btn--sm"
                    >
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="gdrive-file-card-preview">
                    <DriveGridThumb file={file} />
                  </div>

                  <div className="gdrive-file-card-foot">
                    <span>แก้ไข {formatDriveDate(file.modifiedTime)}</span>
                    {file.starred && !isTrashView && (
                      <Star className="h-3.5 w-3.5 shrink-0 gdrive-star-filled" />
                    )}
                  </div>

                  {openMenuId === file.id && (
                    <FileActionMenu
                      file={file}
                      isTrashView={isTrashView}
                      onClose={() => setOpenMenuId(null)}
                      onOpen={onOpenFileOrFolder}
                      onToggleStar={onToggleStar}
                      onRename={onRename}
                      onMoveToTrash={onMoveToTrash}
                      onRestore={onRestore}
                      onDeleteForever={onDeleteForever}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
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
