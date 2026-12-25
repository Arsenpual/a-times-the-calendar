import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Folder,
  MoreVertical,
  Pencil,
  RotateCcw,
  Star,
  Trash2,
} from 'lucide-react';
import type { GoogleDriveFile } from '../types/game';
import { isSafeHttpsUrl } from '../../../shared/lib/safe-url.js';
import {
  DRIVE_FOLDER_MIME,
  type DriveSortDirection,
  type DriveSortField,
} from '../api/driveApi';
import {
  DriveFileGlyph,
  formatDriveBytes,
  formatDriveDate,
} from './DriveTableSubsections';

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
