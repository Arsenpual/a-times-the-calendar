import React, { Suspense, useEffect, useMemo, useState } from "react";
import "./styles/cozy-desk.css";
import "./styles/cozy-gym-music.css";

const COZY_CHUNK_RELOAD_KEY = "times.cozy-desk-chunk-reloaded-at";
const COZY_CHUNK_RELOAD_COOLDOWN_MS = 30_000;

function isDynamicImportError(error) {
  const message = String(error?.message || error || "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk/i.test(message);
}

async function importCozyDeskWithRecovery() {
  try {
    return await import("./CozyDeskApp");
  } catch (firstError) {
    if (!isDynamicImportError(firstError)) throw firstError;
    // Retry once after a brief pause in case a rebuild or transient network hiccup just finished.
    await new Promise((resolve) => window.setTimeout(resolve, 350));
    try {
      return await import("./CozyDeskApp");
    } catch (secondError) {
      if (typeof window !== "undefined" && isDynamicImportError(secondError)) {
        try {
          const lastReloadAt = Number(window.sessionStorage.getItem(COZY_CHUNK_RELOAD_KEY) || 0);
          if (Date.now() - lastReloadAt >= COZY_CHUNK_RELOAD_COOLDOWN_MS) {
            window.sessionStorage.setItem(COZY_CHUNK_RELOAD_KEY, String(Date.now()));
            window.location.reload();
            return new Promise(() => {});
          }
        } catch {
          // Fall through to the ErrorBoundary UI when sessionStorage is unavailable.
        }
      }
      throw secondError;
    }
  }
}

function createLazyCozyDeskApp(loadAiModule) {
  return React.lazy(async () => {
    const [cozyMod, aiMod] = await Promise.all([
      importCozyDeskWithRecovery(),
      typeof loadAiModule === "function" ? loadAiModule() : Promise.resolve(null),
    ]);
    if (!aiMod) return cozyMod;
    const CozyDeskApp = cozyMod.default;
    return {
      default: function BoundCozyDeskApp(props) {
        return (
          <CozyDeskApp
            {...props}
            WorkspacePanelComponent={aiMod.WorkspacePanel}
            AssistantPrivateNotesModalComponent={aiMod.AssistantPrivateNotesModal}
            useAssistantStreamingHook={aiMod.useAssistantStreaming}
          />
        );
      },
    };
  });
}

class CozyDeskErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div className="cozy-desk-mode flex h-full w-full flex-col items-center justify-center gap-4 bg-[#1C1917] px-6 text-center text-[#FAF6F0]">
          <p className="text-base font-semibold">ไม่สามารถโหลดหน้า Cozy Desk ได้ในขณะนี้</p>
          <p className="max-w-md text-xs text-[#D6D3D1]">
            อาจเกิดจากการอัปเดตเวอร์ชันใหม่ระหว่างเปิดหน้าเว็บ หรือการเชื่อมต่อสะดุดชั่วคราว
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              className="rounded-lg border border-[#57534E] bg-[#292524] px-3.5 py-2 text-xs font-medium text-[#FAF6F0] hover:bg-[#44403C]"
              onClick={() => {
                this.setState({ error: null });
                this.props.onRetry?.();
              }}
            >
              ลองโหลดใหม่
            </button>
            <button
              type="button"
              className="rounded-lg bg-[#D97706] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#B45309]"
              onClick={() => window.location.reload()}
            >
              รีเฟรชหน้า
            </button>
            {this.props.onSwitchToActivityMode && (
              <button
                type="button"
                className="rounded-lg border border-[#57534E] px-3.5 py-2 text-xs font-medium text-[#E7E5E4] hover:bg-[#292524]"
                onClick={this.props.onSwitchToActivityMode}
              >
                กลับไป Activity Mode
              </button>
            )}
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function CozyDeskMode({
  loadAiModule = null,
  isVisible,
  firebaseUser,
  activities = [],
  archivedActivityIds,
  categories = [],
  activityCategoryMap = {},
  calendarAccessToken = null,
  telegramConnected = false,
  telegramMessages = [],
  telegramUnreadCount = 0,
  telegramError = "",
  openTelegramTabNonce = 0,
  onSendTelegramMessage,
  onClearTelegramMessages,
  onMarkTelegramRead,
  cozyActivityAssistantBridge = null,
  cozyReminderBridge = null,
  onSwitchToActivityMode,
  onSwitchToReminderMode,
  navigationExpanded = false,
  onToggleNavigation,
  floatingChatOpen = false,
  onCloseFloatingChat = null,
  screenContext = null,
  activityRoomVoice = null,
  activityRoomSmartHome = null,
}) {
  // Mount lazily on first visit to Cozy Desk mode, then stay mounted while hidden
  // (like Reminder Mode) so scheduled Mina tasks, character positions, and TV state persist.
  const [hasActivated, setHasActivated] = useState(Boolean(isVisible || floatingChatOpen));
  const [retryAttempt, setRetryAttempt] = useState(0);
  const LazyCozyDeskApp = useMemo(() => createLazyCozyDeskApp(loadAiModule), [loadAiModule, retryAttempt]);

  useEffect(() => {
    if ((isVisible || floatingChatOpen) && !hasActivated) {
      setHasActivated(true);
    }
  }, [isVisible, floatingChatOpen, hasActivated]);

  if (!hasActivated) return null;

  return (
    <div
      className="cozy-desk-runtime"
      hidden={!isVisible}
      aria-hidden={!isVisible}
      style={{ flex: 1, minHeight: 0, display: isVisible ? "flex" : "none", flexDirection: "column", overflow: "hidden" }}
    >
      <CozyDeskErrorBoundary
        onRetry={() => setRetryAttempt((current) => current + 1)}
        onSwitchToActivityMode={onSwitchToActivityMode}
      >
        <Suspense
          fallback={
            <div className="cozy-desk-mode flex h-full w-full items-center justify-center bg-[#1C1917] text-sm text-[#FAF6F0]">
              กำลังเปิดบ้าน Cozy Desk...
            </div>
          }
        >
          <LazyCozyDeskApp
            isVisible={isVisible}
            firebaseUser={firebaseUser}
            activities={activities}
            archivedActivityIds={archivedActivityIds}
            categories={categories}
            activityCategoryMap={activityCategoryMap}
            calendarAccessToken={calendarAccessToken}
            telegramConnected={telegramConnected}
            telegramMessages={telegramMessages}
            telegramUnreadCount={telegramUnreadCount}
            telegramError={telegramError}
            openTelegramTabNonce={openTelegramTabNonce}
            onSendTelegramMessage={onSendTelegramMessage}
            onClearTelegramMessages={onClearTelegramMessages}
            onMarkTelegramRead={onMarkTelegramRead}
            cozyActivityAssistantBridge={cozyActivityAssistantBridge}
            cozyReminderBridge={cozyReminderBridge}
            onSwitchToActivityMode={onSwitchToActivityMode}
            onSwitchToReminderMode={onSwitchToReminderMode}
            navigationExpanded={navigationExpanded}
            onToggleNavigation={onToggleNavigation}
            floatingChatOpen={floatingChatOpen}
            onCloseFloatingChat={onCloseFloatingChat}
            screenContext={screenContext}
            activityRoomVoice={activityRoomVoice}
            activityRoomSmartHome={activityRoomSmartHome}
          />
        </Suspense>
      </CozyDeskErrorBoundary>
    </div>
  );
}
