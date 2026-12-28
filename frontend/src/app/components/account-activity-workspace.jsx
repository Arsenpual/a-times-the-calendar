import React from "react";
import ActivityModeWeekSpine from "../../features/activity/components/activity-mode-week-spine.jsx";
import TagSearchResults from "../../features/activity/components/tag-search-results.jsx";
import ActivityAuthState from "./activity-auth-state.jsx";
import { PopupLayerItem } from "../../shared/ui/popup-layer.jsx";
import { normalizeActivityId } from "../../shared/lib/id-utils.js";
import { SharedActivityBanner } from "../../features/activity/components/shared-activity-overlay.jsx";

export default function AccountActivityWorkspace({
  isGuestShareMode,
  authReady,
  firebaseUser,
  PRIVACY_POLICY_URL,
  handleLogin,
  enterGuestMode,
  calendarConnectionState,
  activities,
  refreshCalendarConnection,
  loading,
  isSearchingTags,
  tagSearchLoading,
  guestTagFilteredActivities,
  visibleActivities,
  tagSearchTerms,
  activityDashboardRef,
  weekSpineViewMode,
  handleActivityDashboardScroll,
  effectiveTimelineActivities,
  effectiveTimelineCategories,
  effectiveTimelineCategoryMap,
  effectiveTimelineTagMap,
  effectiveTimelineSheetMap,
  tagSearchError,
  isUnsavedSharedTarget,
  notifySaveSharedRequired,
  sharedActivityId = null,
  sharedPreviewFocus = null,
  openEditActivity,
  headerRightUtilities,
  isActivityTagSearchVisible,
  handleToggleActivityTagSearch,
  activityTagSearchBar,
  reminderTimelineBridge,
  weekNamesState,
  cursorDate,
  sharedActivityStatus,
  handleSetActivitySheets,
  guestLocal,
  handleSaveActivity,
  activityCategoryMap,
  activityTagMap,
  handleSetActivityTags,
  openAddActivity,
  openDay,
  handleSaveTimes,
  effectiveLockedActivities,
  handleAssignCategory,
  handleToggleLock,
  handleDeleteActivity,
  handleDeleteSeries,
  handleDuplicateActivity,
  handleMoveActivityToDay,
  handleEditSeries,
  handleGuestEditSeries,
  handleQuickUpdateSeries,
  handleFetchSeriesCount,
  navigateWeek,
  navigateDay,
  shiftDay,
  selectDayDate,
  goToday,
  activityHeaderTitle,
  focusDate,
  openEditActivityById,
  setWeekSpineView,
  weekRangeOverride,
  cycleAnchorDate,
  monthAnchorDate,
  selectCycleWeek,
  navigateCycle,
  navigateMonth,
  selectCycleDate,
  selectMonthDate,
  openCycleWeekEditor,
  openCycleWeekView,
  focusCycleSummary,
  focusWeeklySummary,
  setMode,
  handleSelectAppMode,
  telegramChat,
  cycleData,
  stagedReplacementDrafts,
  clearStagedReplacementDraft,
  darkMode,
  toggleDarkMode
}) {
  return (
<React.Fragment>
            {!isGuestShareMode && (
              <ActivityAuthState
                authReady={authReady}
                firebaseUser={firebaseUser}
                privacyPolicyUrl={PRIVACY_POLICY_URL}
                handleLogin={handleLogin}
                onEnterGuestMode={enterGuestMode}
              />
            )}

            {/* Signed in to Firebase, but the Google Calendar consent hasn't
                happened yet (first sign-in denied Calendar scope), OR its
                token specifically expired mid-session. Show this only while
                there is no previously synced activity data to read. */}
            {firebaseUser && calendarConnectionState === "needs-reauth" && activities.length === 0 && (
              <div className="empty-state">
                <p>ต้องยืนยันตัวตนกับ Google Calendar อีกครั้งเพื่อดึงปฏิทินของคุณมาแสดง</p>
              </div>
            )}

            {firebaseUser && calendarConnectionState === "unavailable" && (
              <PopupLayerItem id="calendar-backend-unavailable" region="top-right" priority={80}><div className="error-banner" role="status">
                <span>ยังติดต่อ Calendar backend ไม่ได้ชั่วคราว — อาจกำลังเริ่มทำงาน</span>
                <button type="button" className="btn btn-outline" onClick={refreshCalendarConnection}>ลองเชื่อมต่อใหม่</button>
              </div></PopupLayerItem>
            )}

            {firebaseUser && loading && (
              <PopupLayerItem id="activity-loading" region="bottom-right" priority={10}><div className="loading-banner" role="status" aria-live="polite">
                กำลังโหลด...
              </div></PopupLayerItem>
            )}
            {(firebaseUser || isGuestShareMode) && isSearchingTags && (!firebaseUser || !tagSearchLoading) && (
              <div className="tag-search-status">
                พบ {(isGuestShareMode ? guestTagFilteredActivities : visibleActivities).length} กิจกรรมที่มี tag ตรงกับ{" "}
                {tagSearchTerms.map((t) => `#${t}`).join(" หรือ ")}
                {firebaseUser ? " (ค้นหาช่วง ±3 เดือนจากวันนี้)" : " (ค้นหาจากกิจกรรมบนเครื่องนี้)"}
              </div>
            )}

            {(firebaseUser || isGuestShareMode) && (
              <div ref={activityDashboardRef} data-view={weekSpineViewMode} className={`dashboard activity-dashboard${(weekSpineViewMode === "day" || weekSpineViewMode === "week" || weekSpineViewMode === "four-weeks" || weekSpineViewMode === "month" || weekSpineViewMode === "cycle-zero") && !isSearchingTags ? " has-summary-hero" : ""}`} onScroll={handleActivityDashboardScroll}>
                {isSearchingTags ? (
                  <TagSearchResults
                    activities={isGuestShareMode ? guestTagFilteredActivities : effectiveTimelineActivities}
                    categories={effectiveTimelineCategories}
                    activityCategoryMap={effectiveTimelineCategoryMap}
                    activityTagMap={effectiveTimelineTagMap}
                    searchTerms={tagSearchTerms}
                    loading={firebaseUser ? tagSearchLoading : false}
                    error={firebaseUser ? tagSearchError : null}
                    onEditActivity={(activity) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                      }
                      openEditActivity(activity);
                    }}
                  />
                ) : (
                  <ActivityModeWeekSpine
                    summaryHeader={null}
                    headerUtilities={headerRightUtilities}
                    tagSearchOpen={isActivityTagSearchVisible}
                    onToggleTagSearch={handleToggleActivityTagSearch}
                    tagSearchBar={activityTagSearchBar}
                    reminderTimelineBridge={firebaseUser ? reminderTimelineBridge : null}
                    weekNamesState={weekNamesState}
                    anchorDate={cursorDate}
                    activities={effectiveTimelineActivities}
                    categories={effectiveTimelineCategories}
                    activityCategoryMap={effectiveTimelineCategoryMap}
                    activitiesLoading={isGuestShareMode ? sharedActivityStatus === "loading" : loading}
                    activityTagMap={effectiveTimelineTagMap}
                    activitySheetMap={effectiveTimelineSheetMap}
                    onSetActivitySheets={async (activityId, sheets) => {
                      if (isUnsavedSharedTarget(activityId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleSetActivitySheets : guestLocal.setSheets)(activityId, sheets);
                    }}
                    onSetActivityLocation={async (activity, nextLocation) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      if (!firebaseUser) return guestLocal.setLocation(activity, nextLocation);
                      if (!activity?.id) return false;
                      const normalizedId = normalizeActivityId(activity.id);
                      const trimmed = String(nextLocation || "").trim();
                      const body = {
                        summary: activity.summary || "",
                        start: activity.start,
                        end: activity.end,
                        location: trimmed
                      };
                      if (activity.description) body.description = activity.description;
                      await handleSaveActivity({
                        activityBody: body,
                        categoryId: activityCategoryMap[normalizedId] || null,
                        tags: activityTagMap[normalizedId] || [],
                        existingId: activity.id
                      });
                      return true;
                    }}
                    onSetActivityTags={async (normalizedId, tags) => {
                      if (isUnsavedSharedTarget(normalizedId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleSetActivityTags : guestLocal.setTags)(normalizedId, tags);
                    }}
                    onQuickRenameActivity={async (activity, nextTitle) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      if (!firebaseUser) return guestLocal.quickRename(activity, nextTitle);
                      const trimmed = String(nextTitle || "").trim();
                      if (!activity?.id || !trimmed || trimmed === (activity.summary || "").trim()) return true;
                      const normalizedId = normalizeActivityId(activity.id);
                      const body = {
                        summary: trimmed,
                        start: activity.start,
                        end: activity.end
                      };
                      if (activity.description) body.description = activity.description;
                      if (activity.location) body.location = activity.location;
                      await handleSaveActivity({
                        activityBody: body,
                        categoryId: activityCategoryMap[normalizedId] || null,
                        tags: activityTagMap[normalizedId] || [],
                        existingId: activity.id
                      });
                      return true;
                    }}
                    onAddActivity={openAddActivity}
                    onSelectDay={openDay}
                    onEditActivity={(activity) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                      }
                      openEditActivity(activity);
                    }}
                    onSaveTimes={async (...args) => {
                      if (isUnsavedSharedTarget(args[0])) {
                        notifySaveSharedRequired("ลากหรือปรับเวลา");
                        return false;
                      }
                      return (firebaseUser ? handleSaveTimes : guestLocal.saveTimes)(...args);
                    }}
                    onRestoreArchivedActivity={firebaseUser ? async ({ calendarId, title, start, end, categoryId, tags, skipReload = false }) => handleSaveActivity({
                      activityBody: {
                        summary: title,
                        start: { dateTime: start.toISOString() },
                        end: { dateTime: end.toISOString() }
                      },
                      categoryId,
                      tags,
                      existingId: calendarId || undefined,
                      skipReload
                    }) : async ({ calendarId, title, start, end, categoryId, tags }) => guestLocal.saveActivity({
                      activityBody: {
                        summary: title,
                        start: { dateTime: start.toISOString() },
                        end: { dateTime: end.toISOString() }
                      },
                      categoryId,
                      tags,
                      existingId: calendarId || null
                    })}
                    lockedActivities={effectiveLockedActivities}
                    onAssignCategory={async (normalizedId, categoryId) => {
                      if (isUnsavedSharedTarget(normalizedId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleAssignCategory : guestLocal.assignCategory)(normalizedId, categoryId);
                    }}
                    onToggleLock={async (normalizedId, nextLocked) => {
                      if (isUnsavedSharedTarget(normalizedId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return;
                      }
                      return (firebaseUser ? handleToggleLock : guestLocal.toggleLock)(normalizedId, nextLocked);
                    }}
                    onDeleteActivity={async (activityId) => {
                      if (isUnsavedSharedTarget(activityId)) {
                        notifySaveSharedRequired("ลบ");
                        return;
                      }
                      return (firebaseUser ? handleDeleteActivity : guestLocal.deleteActivity)(activityId);
                    }}
                    onDeleteSeries={async (recurringEventId) => {
                      if (isUnsavedSharedTarget(recurringEventId)) {
                        notifySaveSharedRequired("ลบ");
                        return;
                      }
                      return (firebaseUser ? handleDeleteSeries : guestLocal.deleteSeries)(recurringEventId);
                    }}
                    onDuplicateActivity={firebaseUser ? handleDuplicateActivity : guestLocal.duplicateActivity}
                    onMoveActivityToDay={async (...args) => {
                      if (isUnsavedSharedTarget(args[0])) {
                        notifySaveSharedRequired("ย้ายวัน");
                        return false;
                      }
                      return (firebaseUser ? handleMoveActivityToDay : guestLocal.moveActivityToDay)(...args);
                    }}
                    onEditSeries={async (activity) => {
                      if (isUnsavedSharedTarget(activity)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      return (firebaseUser ? handleEditSeries : handleGuestEditSeries)(activity);
                    }}
                    onQuickUpdateSeries={async (recurringEventId, patch) => {
                      if (isUnsavedSharedTarget(recurringEventId)) {
                        notifySaveSharedRequired("แก้ไข");
                        return false;
                      }
                      return (firebaseUser ? handleQuickUpdateSeries : guestLocal.quickUpdateSeries)(recurringEventId, patch);
                    }}
                    onFetchSeriesCount={firebaseUser ? handleFetchSeriesCount : guestLocal.fetchSeriesCount}
                    onRequireSaveSharedActivity={notifySaveSharedRequired}
                    sharedPreviewId={sharedActivityId}
                    sharedPreviewFocus={sharedPreviewFocus}
                    onNavigateWeek={navigateWeek}
                    onNavigateDay={navigateDay}
                    onShiftDay={shiftDay}
                    onSelectDayDate={selectDayDate}
                    onGoToday={goToday}
                    activityHeaderTitle={activityHeaderTitle}
                    onFocusArchiveTimeline={focusDate}
                    onOpenArchiveDraft={(item, warning = "") => openAddActivity(item.start ? new Date(item.start) : new Date(cursorDate), { preserveTime: Boolean(item.start), end: item.end || null, title: item.title, warning, missingFields: [!item.start && "start", !item.end && "end"].filter(Boolean) })}
                    onEditArchivedActivity={firebaseUser ? openEditActivityById : (id) => {
                      const found = guestLocal.activities.find((a) => a.id === id);
                      if (found) openEditActivity(found);
                    }}
                    userId={firebaseUser?.uid || null}
                    viewMode={weekSpineViewMode}
                    onSelectViewMode={setWeekSpineView}
                    weekRangeOverride={weekRangeOverride}
                    cycleStartDate={cycleAnchorDate}
                    monthAnchorDate={monthAnchorDate}
                    onSelectOverviewWeek={selectCycleWeek}
                    onSelectOverviewDay={focusDate}
                    onNavigateCycle={navigateCycle}
                    onNavigateMonth={navigateMonth}
                    onSelectLonthDate={selectCycleDate}
                    onSelectMonthDate={selectMonthDate}
                    onOpenOverviewWeekEditor={openCycleWeekEditor}
                    onOpenOverviewWeekView={openCycleWeekView}
                    onFocusOverviewSummary={focusCycleSummary}
                    onFocusWeekSummary={focusWeeklySummary}
                    onSwitchToReminderMode={firebaseUser ? () => setMode("reminder") : null}
                    onSelectAppMode={handleSelectAppMode}
                    lockedAppModes={isGuestShareMode ? ["reminder", "cozy"] : []}
                    cozyUnreadCount={firebaseUser ? telegramChat.unreadCount : 0}
                    cycleData={cycleData}
                    stagedReplacementDrafts={firebaseUser ? stagedReplacementDrafts : []}
                    onClearStagedReplacementDraft={firebaseUser ? clearStagedReplacementDraft : null}
                    onSaveReplacementDraft={firebaseUser ? handleSaveActivity : null}
                    darkMode={darkMode}
                    onToggleDarkMode={toggleDarkMode}
                  />
                )}
              </div>
            )}
          </React.Fragment>
  );
}

export function SharedActivityTopBanners({
  sharedSession,
  handleLogin
}) {
  const {
    sharedActivityId,
    isGuestShareMode,
    guestBannerDismissed,
    setGuestBannerDismissed,
    sharedActivityStatus,
    sharedActivity,
    sharedActivityError,
    sharedPreviewActive,
    sharedImportedLocally,
    sharedImporting,
    sharedImportError,
    handlePreviewSharedInApp,
    handleImportSharedToLocal,
    loadSharedActivity,
    setSharedDetailOpen,
    dismissSharedActivity,
    guestFeatureToast,
    sharedSaveToast
  } = sharedSession;

  return (
    <>
      {(sharedActivityId || isGuestShareMode) && !guestBannerDismissed && (
        <SharedActivityBanner
          isGuest={isGuestShareMode}
          hasShareLink={Boolean(sharedActivityId)}
          status={sharedActivityStatus}
          share={sharedActivity}
          errorMessage={sharedActivityError}
          sharedPreviewActive={sharedPreviewActive}
          sharedImportedLocally={sharedImportedLocally}
          sharedImporting={sharedImporting}
          onPreviewInApp={handlePreviewSharedInApp}
          onImportToLocal={handleImportSharedToLocal}
          onRetry={() => void loadSharedActivity(sharedActivityId)}
          onOpenDetail={() => setSharedDetailOpen(true)}
          onLogin={handleLogin}
          onDismiss={dismissSharedActivity}
          onCloseBanner={() => setGuestBannerDismissed(true)}
        />
      )}
      {guestFeatureToast && (
        <div className="ashare-guest-toast" role="status" aria-live="polite">
          <span>🔒 {guestFeatureToast}</span>
          <button
            type="button"
            className="ashare-guest-toast-link"
            style={{ background: "transparent", border: 0, cursor: "pointer", padding: 0, fontFamily: "inherit" }}
            onClick={handleLogin}
          >
            เข้าสู่ระบบ
          </button>
        </div>
      )}
      {sharedSaveToast && (
        <div className="ashare-guest-toast" role="alert" aria-live="assertive">
          <span>{sharedImportError ? "⚠️" : "💾"} {sharedSaveToast}</span>
          {!sharedImportError && sharedActivity && !sharedImportedLocally && (
            <button
              type="button"
              className="ashare-guest-toast-link"
              style={{ background: "transparent", border: 0, cursor: "pointer", padding: 0, fontFamily: "inherit" }}
              onClick={handleImportSharedToLocal}
            >
              {isGuestShareMode ? "บันทึกลงอุปกรณ์นี้" : "บันทึกลงไทม์ไลน์"}
            </button>
          )}
        </div>
      )}
    </>
  );
}
