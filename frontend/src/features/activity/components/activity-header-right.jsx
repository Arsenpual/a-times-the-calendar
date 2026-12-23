import React from "react";
import ActivityAppModeSwitch from "./activity-app-mode-switch.jsx";

export default function ActivityHeaderRight({
  onSelectAppMode,
  lockedAppModes = [],
  cozyUnreadCount = 0,
  headerUtilities = null
}) {
  return (
    <div className="unified-header-right">
      <ActivityAppModeSwitch
        mode="activity"
        onSelectMode={onSelectAppMode}
        lockedModes={lockedAppModes}
        unreadCount={cozyUnreadCount}
      />
      {headerUtilities}
    </div>
  );
}
