import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  ChevronRight,
  ExternalLink,
  FolderOpen,
  Info,
  LayoutGrid,
  List,
  Loader2,
  LogOut,
  Menu,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import '../styles/google-drive.css';
import type { GoogleDriveFile } from '../types/game';
import {
  createDriveFolder,
  deleteDriveFilePermanently,
  DRIVE_FOLDER_MIME,
  type DriveSidebarSection,
  type DriveSortDirection,
  type DriveSortField,
  type DriveStorageQuota,
  fetchDriveSectionFiles,
  fetchDriveStorageQuota,
  GoogleDriveApiError,
  isPreviewableDriveFile,
  previewDriveFileText,
  updateDriveFileMetadata,
  uploadRawFileToDrive,
} from '../api/driveApi';
import {
  DriveConfirmDialog,
  DriveDetailsDrawer,
  DriveFileGridView,
  DriveFileListTable,
  DriveNameDialog,
  GoogleDriveMark,
  GoogleDriveSidebar,
  GoogleSignInButton,
} from './DriveTableSubsections';

interface DriveTableModalProps {
  googleUser: User | null;
  accessToken: string | null;
  isSigningIn: boolean;
  authError: string | null;
  onGoogleSignIn: () => void;
  onGoogleSignOut: () => void;
  onTokenExpired: () => void;
  onClose: () => void;
}

interface BreadcrumbItem {
  id: string | null;
  name: string;
}

interface SnackbarState {
  message: string;
  undoLabel?: string;
  onUndo?: () => Promise<void>;
}

const SECTION_LABELS: Record<DriveSidebarSection, string> = {
  home: 'หน้าแรก',
  my_drive: 'ไดรฟ์ของฉัน',
  shared: 'แชร์กับฉัน',
  recent: 'ล่าสุด',
  starred: 'ติดดาว',
  trash: 'ถังขยะ',
};

export function DriveTableModal({
  googleUser,
  accessToken,
  isSigningIn,
  authError,
  onGoogleSignIn,
  onGoogleSignOut,
  onTokenExpired,
  onClose,
}: DriveTableModalProps) {
  const isAuthenticated = Boolean(googleUser && accessToken);

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeSection, setActiveSection] = useState<DriveSidebarSection>('my_drive');
  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbItem[]>([
    { id: null, name: 'ไดรฟ์ของฉัน' },
  ]);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [sortField, setSortField] = useState<DriveSortField>('modifiedTime');
  const [sortDirection, setSortDirection] = useState<DriveSortDirection>('desc');
  const [detailsOpen, setDetailsOpen] = useState(false);

  const [searchInput, setSearchInput] = useState('');
  const [activeSearch, setActiveSearch] = useState('');

  const [files, setFiles] = useState<GoogleDriveFile[]>([]);
  const [quota, setQuota] = useState<DriveStorageQuota | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  // Selected file & live text preview
  const [selectedFile, setSelectedFile] = useState<GoogleDriveFile | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Dialog states
  const [newFolderDialogOpen, setNewFolderDialogOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<GoogleDriveFile | null>(null);
  const [deleteForeverTarget, setDeleteForeverTarget] = useState<GoogleDriveFile | null>(null);

  // File upload input ref
  const uploadInputRef = useRef<HTMLInputElement>(null);

  // Snackbar
  const [snackbar, setSnackbar] = useState<SnackbarState | null>(null);
  const snackbarTimerRef = useRef<number | null>(null);

  const showSnackbar = useCallback((next: SnackbarState) => {
    if (snackbarTimerRef.current) {
      window.clearTimeout(snackbarTimerRef.current);
    }
    setSnackbar(next);
    snackbarTimerRef.current = window.setTimeout(() => {
      setSnackbar(null);
      snackbarTimerRef.current = null;
    }, 4200);
  }, []);

  useEffect(() => {
    return () => {
      if (snackbarTimerRef.current) {
        window.clearTimeout(snackbarTimerRef.current);
      }
    };
  }, []);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1];

  const handleApiError = useCallback(
    (err: unknown) => {
      if (err instanceof GoogleDriveApiError) {
        if (err.status === 401 || err.status === 403) {
          onTokenExpired();
        }
        setApiError(err.message);
      } else {
        setApiError('ไม่สามารถเชื่อมต่อกับ Google Drive ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง');
      }
    },
    [onTokenExpired]
  );

  const loadFiles = useCallback(async () => {
    if (!accessToken) return;
    setIsLoading(true);
    setApiError(null);
    try {
      const list = await fetchDriveSectionFiles(accessToken, {
        section: activeSection,
        folderId: activeSection === 'my_drive' && !activeSearch ? currentFolder.id : null,
        searchQuery: activeSearch,
        sortField,
        sortDirection,
      });
      setFiles(list);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsLoading(false);
    }
  }, [
    accessToken,
    activeSearch,
    activeSection,
    currentFolder.id,
    handleApiError,
    sortDirection,
    sortField,
  ]);

  const loadQuota = useCallback(async () => {
    if (!accessToken) return;
    const nextQuota = await fetchDriveStorageQuota(accessToken);
    setQuota(nextQuota);
  }, [accessToken]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadFiles();
    } else {
      setActiveSection('my_drive');
      setBreadcrumbs([{ id: null, name: 'ไดรฟ์ของฉัน' }]);
      setSearchInput('');
      setActiveSearch('');
      setFiles([]);
      setQuota(null);
      setSelectedFile(null);
      setPreviewText(null);
      setPreviewError(null);
      setDetailsOpen(false);
      setApiError(null);
    }
  }, [isAuthenticated, loadFiles]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadQuota();
    }
  }, [isAuthenticated, loadQuota]);

  // Escape closes dialogs first, then details drawer
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteForeverTarget) {
        setDeleteForeverTarget(null);
      } else if (renameTarget) {
        setRenameTarget(null);
      } else if (newFolderDialogOpen) {
        setNewFolderDialogOpen(false);
      } else if (detailsOpen) {
        setDetailsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [deleteForeverTarget, detailsOpen, newFolderDialogOpen, renameTarget]);

  const loadPreviewForFile = useCallback(
    async (file: GoogleDriveFile) => {
      setPreviewText(null);
      setPreviewError(null);
      if (!accessToken || file.trashed || !isPreviewableDriveFile(file.mimeType)) {
        return;
      }
      setIsLoadingPreview(true);
      try {
        const text = await previewDriveFileText(accessToken, file);
        setPreviewText(text);
      } catch (err) {
        if (err instanceof GoogleDriveApiError && err.status === 401) {
          onTokenExpired();
        }
        setPreviewError(
          err instanceof Error ? err.message : 'ไม่สามารถโหลดตัวอย่างเนื้อหาไฟล์นี้ได้'
        );
      } finally {
        setIsLoadingPreview(false);
      }
    },
    [accessToken, onTokenExpired]
  );

  const handleSelectFile = (file: GoogleDriveFile) => {
    setSelectedFile(file);
    if (detailsOpen) {
      void loadPreviewForFile(file);
    }
  };

  const handleOpenFileOrFolder = (file: GoogleDriveFile) => {
    if (file.trashed) {
      setSelectedFile(file);
      setDetailsOpen(true);
      return;
    }

    if (file.mimeType === DRIVE_FOLDER_MIME) {
      setActiveSearch('');
      setSearchInput('');
      setSelectedFile(null);
      setPreviewText(null);
      setPreviewError(null);

      if (activeSection !== 'my_drive') {
        setActiveSection('my_drive');
        setBreadcrumbs([
          { id: null, name: 'ไดรฟ์ของฉัน' },
          { id: file.id, name: file.name },
        ]);
      } else {
        setBreadcrumbs((prev) => [...prev, { id: file.id, name: file.name }]);
      }
      return;
    }

    setSelectedFile(file);
    setDetailsOpen(true);
    void loadPreviewForFile(file);
  };

  const handleSelectSection = (section: DriveSidebarSection) => {
    setActiveSection(section);
    setActiveSearch('');
    setSearchInput('');
    setSelectedFile(null);
    setPreviewText(null);
    setPreviewError(null);
    if (section === 'my_drive') {
      setBreadcrumbs([{ id: null, name: 'ไดรฟ์ของฉัน' }]);
    }
  };

  const handleBreadcrumbClick = (index: number) => {
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
    setActiveSearch('');
    setSearchInput('');
    setSelectedFile(null);
    setPreviewText(null);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveSearch(searchInput.trim());
    setSelectedFile(null);
    setPreviewText(null);
  };

  const handleToggleSort = (field: DriveSortField) => {
    if (sortField === field) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection(field === 'name' ? 'asc' : 'desc');
    }
  };

  const handleToggleDetails = () => {
    setDetailsOpen((prev) => {
      const next = !prev;
      if (next && selectedFile) {
        void loadPreviewForFile(selectedFile);
      }
      return next;
    });
  };

  // Real Google Drive mutations
  const handleCreateFolder = async (name: string) => {
    if (!accessToken) return;
    setIsMutating(true);
    setApiError(null);
    try {
      const targetParent = activeSection === 'my_drive' ? currentFolder.id : null;
      const created = await createDriveFolder(accessToken, name, targetParent);
      setNewFolderDialogOpen(false);
      showSnackbar({ message: `สร้างโฟลเดอร์ "${created.name}" แล้ว` });
      if (activeSection !== 'my_drive') {
        setActiveSection('my_drive');
        setBreadcrumbs([{ id: null, name: 'ไดรฟ์ของฉัน' }]);
      } else {
        await loadFiles();
      }
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleFileUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0 || !accessToken) return;
    const pickedFiles = Array.from(fileList);
    e.target.value = '';

    setIsUploading(true);
    setApiError(null);
    try {
      const targetParent = activeSection === 'my_drive' ? currentFolder.id : null;
      for (const file of pickedFiles) {
        await uploadRawFileToDrive(accessToken, file, targetParent);
      }
      showSnackbar({
        message:
          pickedFiles.length === 1
            ? `อัปโหลด "${pickedFiles[0].name}" แล้ว`
            : `อัปโหลด ${pickedFiles.length} ไฟล์แล้ว`,
      });
      await Promise.all([loadFiles(), loadQuota()]);
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsUploading(false);
    }
  };

  const handleToggleStar = async (file: GoogleDriveFile) => {
    if (!accessToken) return;
    const nextStarred = !file.starred;
    setFiles((prev) => {
      if (activeSection === 'starred' && !nextStarred) {
        return prev.filter((item) => item.id !== file.id);
      }
      return prev.map((item) =>
        item.id === file.id ? { ...item, starred: nextStarred } : item
      );
    });
    if (selectedFile?.id === file.id) {
      setSelectedFile({ ...file, starred: nextStarred });
    }

    try {
      await updateDriveFileMetadata(accessToken, file.id, { starred: nextStarred });
      showSnackbar({
        message: nextStarred ? 'เพิ่มลงในรายการที่ติดดาวแล้ว' : 'นำออกจากรายการที่ติดดาวแล้ว',
      });
    } catch (err) {
      handleApiError(err);
      void loadFiles();
    }
  };

  const handleRenameSubmit = async (nextName: string) => {
    if (!accessToken || !renameTarget) return;
    setIsMutating(true);
    setApiError(null);
    try {
      const updated = await updateDriveFileMetadata(accessToken, renameTarget.id, {
        name: nextName,
      });
      setFiles((prev) =>
        prev.map((item) => (item.id === updated.id ? { ...item, name: updated.name } : item))
      );
      if (selectedFile?.id === updated.id) {
        setSelectedFile((prev) => (prev ? { ...prev, name: updated.name } : prev));
      }
      setRenameTarget(null);
      showSnackbar({ message: `เปลี่ยนชื่อเป็น "${updated.name}" แล้ว` });
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const handleMoveToTrash = async (file: GoogleDriveFile) => {
    if (!accessToken) return;
    setFiles((prev) => prev.filter((item) => item.id !== file.id));
    if (selectedFile?.id === file.id) {
      setSelectedFile(null);
      setPreviewText(null);
    }
    try {
      await updateDriveFileMetadata(accessToken, file.id, { trashed: true });
      showSnackbar({
        message: `ย้าย "${file.name}" ไปที่ถังขยะแล้ว`,
        undoLabel: 'เลิกทำ',
        onUndo: async () => {
          await updateDriveFileMetadata(accessToken, file.id, { trashed: false });
          await loadFiles();
        },
      });
      void loadQuota();
    } catch (err) {
      handleApiError(err);
      void loadFiles();
    }
  };

  const handleRestoreFromTrash = async (file: GoogleDriveFile) => {
    if (!accessToken) return;
    setFiles((prev) => prev.filter((item) => item.id !== file.id));
    if (selectedFile?.id === file.id) {
      setSelectedFile(null);
    }
    try {
      await updateDriveFileMetadata(accessToken, file.id, { trashed: false });
      showSnackbar({ message: `กู้คืน "${file.name}" แล้ว` });
      void loadQuota();
    } catch (err) {
      handleApiError(err);
      void loadFiles();
    }
  };

  const handleConfirmDeleteForever = async () => {
    if (!accessToken || !deleteForeverTarget) return;
    const target = deleteForeverTarget;
    setIsMutating(true);
    setApiError(null);
    try {
      await deleteDriveFilePermanently(accessToken, target.id);
      setFiles((prev) => prev.filter((item) => item.id !== target.id));
      if (selectedFile?.id === target.id) {
        setSelectedFile(null);
      }
      setDeleteForeverTarget(null);
      showSnackbar({ message: `ลบ "${target.name}" อย่างถาวรแล้ว` });
      void loadQuota();
    } catch (err) {
      handleApiError(err);
    } finally {
      setIsMutating(false);
    }
  };

  const isTrashView = activeSection === 'trash';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Google Drive"
      onClick={onClose}
      className="gdrive-overlay"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="gdrive-shell"
      >
        <input
          ref={uploadInputRef}
          type="file"
          multiple
          className="gdrive-hidden-input"
          onChange={(e) => void handleFileUploadChange(e)}
        />

        {/* Authentic Google Drive Top Bar */}
        <header className="gdrive-header">
          <div className="gdrive-header-brand">
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => setSidebarOpen((prev) => !prev)}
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
            <form onSubmit={handleSearchSubmit} className="gdrive-search-form">
              <div className="gdrive-search-box">
                <Search className="h-5 w-5 gdrive-search-icon" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="ค้นหาในไดรฟ์"
                  aria-label="ค้นหาในไดรฟ์"
                  className="gdrive-search-input"
                />
                {(searchInput || activeSearch) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setActiveSearch('');
                    }}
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
                  onClick={() => {
                    void loadFiles();
                    void loadQuota();
                  }}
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

        {/* Auth or API Error Banner */}
        {(authError || apiError) && (
          <div role="alert" className="gdrive-error-bar">
            <span>{authError || apiError}</span>
            <button
              type="button"
              onClick={isAuthenticated ? () => void loadFiles() : onGoogleSignIn}
              className="gdrive-btn gdrive-btn--danger gdrive-btn--sm"
            >
              {isAuthenticated ? 'ลองใหม่' : 'Sign in with Google'}
            </button>
          </div>
        )}

        {/* Unauthenticated Welcome Screen */}
        {!isAuthenticated ? (
          <div className="gdrive-welcome">
            <div className="gdrive-welcome-card">
              <div className="mx-auto flex h-14 w-14 items-center justify-center">
                <GoogleDriveMark className="h-14 w-14" />
              </div>
              <h3 className="gdrive-welcome-title">เชื่อมต่อ Google Drive</h3>
              <p className="gdrive-welcome-desc">
                ลงชื่อเข้าใช้ด้วยบัญชี Google เพื่อเข้าถึงไดรฟ์ของฉัน โฟลเดอร์ ไฟล์ที่แชร์ รายการติดดาว อัปโหลดไฟล์ และเปิดอ่านเอกสารได้โดยตรง
              </p>
              <GoogleSignInButton onClick={onGoogleSignIn} disabled={isSigningIn} />
            </div>
          </div>
        ) : (
          <div className="gdrive-body">
            {/* Left Google Drive Sidebar */}
            <GoogleDriveSidebar
              isOpen={sidebarOpen}
              activeSection={activeSection}
              quota={quota}
              isUploading={isUploading}
              onSelectSection={handleSelectSection}
              onOpenNewFolder={() => setNewFolderDialogOpen(true)}
              onTriggerUpload={() => uploadInputRef.current?.click()}
            />

            {/* Main White Drive Sheet */}
            <main className="gdrive-sheet">
              {/* Top Breadcrumb / Section Title + List/Grid & Details Controls (NO file-type filter strip) */}
              <div className="gdrive-sheet-header">
                <nav aria-label="ตำแหน่งปัจจุบัน" className="gdrive-breadcrumbs">
                  {activeSearch ? (
                    <div className="flex items-center gap-2">
                      <span className="gdrive-crumb-btn gdrive-crumb-btn--current">
                        ผลการค้นหา “{activeSearch}”
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchInput('');
                          setActiveSearch('');
                        }}
                        className="gdrive-btn gdrive-btn--ghost gdrive-btn--sm"
                      >
                        ล้างการค้นหา
                      </button>
                    </div>
                  ) : activeSection === 'my_drive' ? (
                    breadcrumbs.map((crumb, idx) => {
                      const isLast = idx === breadcrumbs.length - 1;
                      return (
                        <span
                          key={`${crumb.id ?? 'root'}-${idx}`}
                          className="inline-flex items-center gap-0.5"
                        >
                          {idx > 0 && <ChevronRight className="h-5 w-5 gdrive-crumb-sep" />}
                          <button
                            type="button"
                            onClick={() => handleBreadcrumbClick(idx)}
                            className={`gdrive-crumb-btn ${isLast ? 'gdrive-crumb-btn--current' : ''}`}
                          >
                            {crumb.name}
                          </button>
                        </span>
                      );
                    })
                  ) : (
                    <span className="gdrive-crumb-btn gdrive-crumb-btn--current">
                      {SECTION_LABELS[activeSection]}
                    </span>
                  )}
                </nav>

                <div className="gdrive-sheet-tools">
                  {/* Google Drive Material 3 List / Grid Segmented Toggle */}
                  <div className="gdrive-view-toggle" role="group" aria-label="รูปแบบการแสดงผล">
                    <button
                      type="button"
                      onClick={() => setViewMode('list')}
                      title="เลย์เอาต์แบบรายการ"
                      aria-label="เลย์เอาต์แบบรายการ"
                      aria-pressed={viewMode === 'list'}
                      className={`gdrive-view-btn ${viewMode === 'list' ? 'gdrive-view-btn--active' : ''}`}
                    >
                      {viewMode === 'list' && <Check className="h-3.5 w-3.5" />}
                      <List className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('grid')}
                      title="เลย์เอาต์แบบตาราง"
                      aria-label="เลย์เอาต์แบบตาราง"
                      aria-pressed={viewMode === 'grid'}
                      className={`gdrive-view-btn ${viewMode === 'grid' ? 'gdrive-view-btn--active' : ''}`}
                    >
                      {viewMode === 'grid' && <Check className="h-3.5 w-3.5" />}
                      <LayoutGrid className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Details / Inspector Drawer Toggle */}
                  <button
                    type="button"
                    onClick={handleToggleDetails}
                    title="ดูรายละเอียด"
                    aria-label="ดูรายละเอียด"
                    aria-pressed={detailsOpen}
                    className={`gdrive-icon-btn ${detailsOpen ? 'gdrive-icon-btn--active' : ''}`}
                  >
                    <Info className="h-5 w-5" />
                  </button>
                </div>
              </div>

              {isTrashView && (
                <div className="gdrive-trash-banner">
                  <span>รายการในถังขยะจะถูกลบอย่างถาวรหลังจาก 30 วัน คุณสามารถกู้คืนหรือลบถาวรได้จากเมนู ⋮</span>
                </div>
              )}

              {/* File Viewport */}
              <div className="cozy-scroll gdrive-viewport">
                {isLoading ? (
                  <div className="gdrive-center-state">
                    <Loader2 className="h-7 w-7 animate-spin gdrive-blue" />
                    <p className="gdrive-center-desc">กำลังโหลดไฟล์จาก Google Drive...</p>
                  </div>
                ) : files.length === 0 ? (
                  <div className="gdrive-center-state">
                    <FolderOpen className="h-12 w-12 gdrive-icon-empty" />
                    <p className="gdrive-center-title">
                      {activeSearch
                        ? 'ไม่พบไฟล์ที่ตรงกับคำค้นหา'
                        : isTrashView
                          ? 'ไม่มีรายการในถังขยะ'
                          : 'ไม่มีไฟล์ในหน้านี้'}
                    </p>
                    <p className="gdrive-center-desc">
                      {activeSearch
                        ? 'ลองตรวจสอบตัวสะกดหรือค้นหาด้วยคำอื่น'
                        : 'ใช้ปุ่ม "+ ใหม่" ทางด้านซ้ายเพื่อสร้างโฟลเดอร์หรืออัปโหลดไฟล์ลง Google Drive'}
                    </p>
                  </div>
                ) : viewMode === 'list' ? (
                  <DriveFileListTable
                    files={files}
                    selectedFileId={selectedFile?.id ?? null}
                    isTrashView={isTrashView}
                    sortField={sortField}
                    sortDirection={sortDirection}
                    onToggleSort={handleToggleSort}
                    onSelectFile={handleSelectFile}
                    onOpenFileOrFolder={handleOpenFileOrFolder}
                    onToggleStar={(file) => void handleToggleStar(file)}
                    onRename={(file) => setRenameTarget(file)}
                    onMoveToTrash={(file) => void handleMoveToTrash(file)}
                    onRestore={(file) => void handleRestoreFromTrash(file)}
                    onDeleteForever={(file) => setDeleteForeverTarget(file)}
                  />
                ) : (
                  <DriveFileGridView
                    files={files}
                    selectedFileId={selectedFile?.id ?? null}
                    isTrashView={isTrashView}
                    onSelectFile={handleSelectFile}
                    onOpenFileOrFolder={handleOpenFileOrFolder}
                    onToggleStar={(file) => void handleToggleStar(file)}
                    onRename={(file) => setRenameTarget(file)}
                    onMoveToTrash={(file) => void handleMoveToTrash(file)}
                    onRestore={(file) => void handleRestoreFromTrash(file)}
                    onDeleteForever={(file) => setDeleteForeverTarget(file)}
                  />
                )}
              </div>
            </main>

            {/* Right Details & Live Preview Panel */}
            {detailsOpen && (
              <DriveDetailsDrawer
                file={selectedFile}
                previewText={previewText}
                isLoadingPreview={isLoadingPreview}
                previewError={previewError}
                onClose={() => setDetailsOpen(false)}
              />
            )}
          </div>
        )}

        {/* New Folder Dialog */}
        {newFolderDialogOpen && (
          <DriveNameDialog
            title="โฟลเดอร์ใหม่"
            initialValue="โฟลเดอร์ไม่มีชื่อ"
            confirmLabel="สร้าง"
            isSaving={isMutating}
            onSubmit={(name) => void handleCreateFolder(name)}
            onClose={() => setNewFolderDialogOpen(false)}
          />
        )}

        {/* Rename File/Folder Dialog */}
        {renameTarget && (
          <DriveNameDialog
            title="เปลี่ยนชื่อ"
            initialValue={renameTarget.name}
            confirmLabel="ตกลง"
            isSaving={isMutating}
            onSubmit={(name) => void handleRenameSubmit(name)}
            onClose={() => setRenameTarget(null)}
          />
        )}

        {/* Permanent Delete Confirmation Dialog */}
        {deleteForeverTarget && (
          <DriveConfirmDialog
            title="ลบอย่างถาวรหรือไม่"
            description={`"${deleteForeverTarget.name}" จะถูกลบออกจาก Google Drive อย่างถาวรและไม่สามารถกู้คืนได้`}
            confirmLabel="ลบถาวร"
            isSaving={isMutating}
            onConfirm={() => void handleConfirmDeleteForever()}
            onClose={() => setDeleteForeverTarget(null)}
          />
        )}

        {/* Google Drive Bottom Snackbar */}
        {snackbar && (
          <div role="status" className="gdrive-snackbar">
            <span>{snackbar.message}</span>
            {snackbar.undoLabel && snackbar.onUndo && (
              <button
                type="button"
                onClick={() => {
                  const fn = snackbar.onUndo;
                  setSnackbar(null);
                  if (fn) void fn();
                }}
                className="gdrive-snackbar-undo"
              >
                {snackbar.undoLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
