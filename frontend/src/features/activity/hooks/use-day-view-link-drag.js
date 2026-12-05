import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeActivityId } from "../../../shared/lib/id-utils.js";
import {
  MAX_ACTIVITY_SHEETS,
  defaultAttachmentLinkTitle,
  normalizeAttachmentUrl
} from "../lib/google-sheet-links.js";

export const VAULT_LINK_MIME = "application/x-times-vault-link";
export const EVENT_LINK_MIME = "application/x-times-event-link";

const AUTO_SCROLL_EDGE_PX = 96;

export const TRANSPARENT_LINK_DRAG_IMAGE = (() => {
  if (typeof Image === "undefined") return null;
  const img = new Image();
  img.src = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  return img;
})();

function isPointInsideElement(clientX, clientY, element) {
  const rect = element?.getBoundingClientRect?.();
  if (!rect || rect.width <= 0 || rect.height <= 0) return false;
  return clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
}

/**
 * Bidirectional drag-and-drop between the Link Vault and Day View timeline
 * event blocks, plus direct chip removal on event blocks.
 */
export function useDayViewLinkDrag({
  linkVault = null,
  dayTimedEntriesRef = null,
  gridScrollRef = null,
  archivePanelRef = null,
  onSetActivitySheets = null,
  onShowWarning = null,
  onOpenArchivePanel = null
}) {
  const vaultDragRef = useRef(null);
  const eventLinkDragRef = useRef(null);
  const autoScrollRafRef = useRef(null);
  const lastDragYRef = useRef(null);

  const [draggingVaultLink, setDraggingVaultLink] = useState(null);
  const [draggingEventLink, setDraggingEventLink] = useState(null);
  const [hoveredEventId, setHoveredEventId] = useState(null);

  const stopAutoScroll = useCallback(() => {
    if (autoScrollRafRef.current !== null) {
      window.cancelAnimationFrame(autoScrollRafRef.current);
      autoScrollRafRef.current = null;
    }
    lastDragYRef.current = null;
  }, []);

  const resetAllDragState = useCallback(() => {
    stopAutoScroll();
    vaultDragRef.current = null;
    eventLinkDragRef.current = null;
    setDraggingVaultLink(null);
    setDraggingEventLink(null);
    setHoveredEventId(null);
  }, [stopAutoScroll]);

  const startAutoScrollIfNeeded = useCallback(() => {
    if (autoScrollRafRef.current !== null) return;
    const step = () => {
      autoScrollRafRef.current = null;
      if (!vaultDragRef.current) return;
      const scroller = gridScrollRef?.current;
      const clientY = lastDragYRef.current;
      if (!scroller || !Number.isFinite(clientY)) return;
      const rect = scroller.getBoundingClientRect();
      const visibleTop = Math.max(rect.top, 0);
      const visibleBottom = Math.min(rect.bottom, window.innerHeight);
      let delta = 0;
      if (clientY < visibleTop + AUTO_SCROLL_EDGE_PX) {
        const ratio = Math.min(1, (visibleTop + AUTO_SCROLL_EDGE_PX - clientY) / AUTO_SCROLL_EDGE_PX);
        delta = -Math.round(4 + ratio * 18);
      } else if (clientY > visibleBottom - AUTO_SCROLL_EDGE_PX) {
        const ratio = Math.min(1, (clientY - (visibleBottom - AUTO_SCROLL_EDGE_PX)) / AUTO_SCROLL_EDGE_PX);
        delta = Math.round(4 + ratio * 18);
      }
      if (delta !== 0) {
        scroller.scrollTop += delta;
        autoScrollRafRef.current = window.requestAnimationFrame(step);
      }
    };
    const scroller = gridScrollRef?.current;
    const clientY = lastDragYRef.current;
    if (scroller && Number.isFinite(clientY)) {
      const rect = scroller.getBoundingClientRect();
      const visibleTop = Math.max(rect.top, 0);
      const visibleBottom = Math.min(rect.bottom, window.innerHeight);
      if (clientY < visibleTop + AUTO_SCROLL_EDGE_PX || clientY > visibleBottom - AUTO_SCROLL_EDGE_PX) {
        autoScrollRafRef.current = window.requestAnimationFrame(step);
      }
    }
  }, [gridScrollRef]);

  useEffect(() => {
    if (!draggingVaultLink && !draggingEventLink) return undefined;

    const handleWindowDragOver = (event) => {
      if (event.clientX === 0 && event.clientY === 0) return;

      if (vaultDragRef.current) {
        const item = vaultDragRef.current;
        setDraggingVaultLink((current) => (
          current && current.x === event.clientX && current.y === event.clientY
            ? current
            : { item, x: event.clientX, y: event.clientY }
        ));
        if (isPointInsideElement(event.clientX, event.clientY, gridScrollRef?.current)) {
          lastDragYRef.current = event.clientY;
          startAutoScrollIfNeeded();
        } else {
          stopAutoScroll();
        }
        return;
      }

      if (eventLinkDragRef.current) {
        const payload = eventLinkDragRef.current;
        const isOverVault = isPointInsideElement(event.clientX, event.clientY, archivePanelRef?.current);
        setDraggingEventLink((current) => (
          current &&
          current.x === event.clientX &&
          current.y === event.clientY &&
          current.isOverVault === isOverVault
            ? current
            : { ...payload, x: event.clientX, y: event.clientY, isOverVault }
        ));
      }
    };

    const handleWindowDragEnd = () => {
      resetAllDragState();
    };

    window.addEventListener("dragover", handleWindowDragOver);
    window.addEventListener("dragend", handleWindowDragEnd);
    return () => {
      window.removeEventListener("dragover", handleWindowDragOver);
      window.removeEventListener("dragend", handleWindowDragEnd);
    };
  }, [
    draggingVaultLink,
    draggingEventLink,
    gridScrollRef,
    archivePanelRef,
    startAutoScrollIfNeeded,
    stopAutoScroll,
    resetAllDragState
  ]);

  const resolveLatestEntry = useCallback((fallbackEntry, calendarId = null) => {
    const id = calendarId || fallbackEntry?.calendarId;
    const list = dayTimedEntriesRef?.current;
    if (id && Array.isArray(list)) {
      const found = list.find((entry) => entry.calendarId === id);
      if (found) return found;
    }
    return fallbackEntry || null;
  }, [dayTimedEntriesRef]);

  const getEventLinkDropStatus = useCallback((entry) => {
    const linkItem = vaultDragRef.current || draggingVaultLink?.item;
    if (!linkItem || !entry) return null;
    if (entry.isLocked) return "locked";
    if (entry.isStagedArchive || entry.isStagedDuplicate || entry.source?.isOnboardingSample) return "unsaved";
    const cleanUrl = normalizeAttachmentUrl(linkItem.url);
    if (!cleanUrl) return "invalid";
    const allSheets = Array.isArray(entry.sheets) ? entry.sheets : [];
    if (allSheets.some((sheet) => sheet.url === cleanUrl)) return "duplicate";
    const editableSheets = allSheets.filter((sheet) => !sheet.readOnly);
    if (editableSheets.length >= MAX_ACTIVITY_SHEETS) return "full";
    return "ready";
  }, [draggingVaultLink]);

  const handleVaultLinkDragStart = useCallback((event, item) => {
    if (!item?.url) return;
    vaultDragRef.current = item;
    eventLinkDragRef.current = null;
    setDraggingEventLink(null);
    setHoveredEventId(null);
    setDraggingVaultLink({ item, x: event.clientX, y: event.clientY });
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(VAULT_LINK_MIME, JSON.stringify({
        linkId: item.linkId,
        url: item.url,
        title: item.title || ""
      }));
      event.dataTransfer.setData("text/uri-list", item.url);
      event.dataTransfer.setData("text/plain", item.url);
      if (typeof event.dataTransfer.setDragImage === "function" && TRANSPARENT_LINK_DRAG_IMAGE) {
        event.dataTransfer.setDragImage(TRANSPARENT_LINK_DRAG_IMAGE, 0, 0);
      }
    }
  }, []);

  const handleVaultLinkDragEnd = useCallback(() => {
    resetAllDragState();
  }, [resetAllDragState]);

  const handleEventLinkDragOver = useCallback((event, entry) => {
    const hasVaultLink = Boolean(
      vaultDragRef.current ||
      event.dataTransfer?.types?.includes?.(VAULT_LINK_MIME)
    );
    if (!hasVaultLink || !entry) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.dataTransfer) {
      const status = getEventLinkDropStatus(entry);
      event.dataTransfer.dropEffect = status === "ready" ? "move" : "none";
    }
    setHoveredEventId((current) => (current === entry.calendarId ? current : entry.calendarId));
  }, [getEventLinkDropStatus]);

  const handleEventLinkDragLeave = useCallback((event, entry) => {
    if (!vaultDragRef.current && !event.dataTransfer?.types?.includes?.(VAULT_LINK_MIME)) return;
    if (event.currentTarget?.contains?.(event.relatedTarget)) return;
    setHoveredEventId((current) => (current === entry?.calendarId ? null : current));
  }, []);

  const handleEventLinkDrop = useCallback(async (event, rawEntry) => {
    let linkItem = vaultDragRef.current;
    if (!linkItem && event.dataTransfer) {
      const raw = event.dataTransfer.getData(VAULT_LINK_MIME);
      if (raw) {
        try {
          linkItem = JSON.parse(raw);
        } catch {
          linkItem = null;
        }
      }
    }
    if (!linkItem) return;

    event.preventDefault();
    event.stopPropagation();
    resetAllDragState();

    const entry = resolveLatestEntry(rawEntry);
    if (!entry || !onSetActivitySheets) return;

    if (entry.isLocked) {
      onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนแนบลิ้งค์");
      return;
    }
    if (entry.isStagedArchive || entry.isStagedDuplicate || entry.source?.isOnboardingSample) {
      onShowWarning?.("กรุณาบันทึกกิจกรรมก่อนแนบลิ้งค์");
      return;
    }

    const cleanUrl = normalizeAttachmentUrl(linkItem.url);
    if (!cleanUrl) return;

    const allSheets = Array.isArray(entry.sheets) ? entry.sheets : [];
    if (allSheets.some((sheet) => sheet.url === cleanUrl)) {
      onShowWarning?.("กิจกรรมนี้แนบลิ้งค์นี้ไว้แล้ว");
      return;
    }

    const editableSheets = allSheets.filter((sheet) => !sheet.readOnly);
    if (editableSheets.length >= MAX_ACTIVITY_SHEETS) {
      onShowWarning?.(`แนบได้สูงสุด ${MAX_ACTIVITY_SHEETS} ลิ้งค์ต่อกิจกรรม`);
      return;
    }

    const title = String(linkItem.title || "").trim() || defaultAttachmentLinkTitle(cleanUrl);
    const nextSheets = [
      ...editableSheets.map(({ url, title: sheetTitle }) => ({ url, title: sheetTitle })),
      { url: cleanUrl, title }
    ];

    if (linkItem.linkId) {
      linkVault?.onDeleteLink?.(linkItem.linkId);
    }
    const ok = await onSetActivitySheets(normalizeActivityId(entry.calendarId), nextSheets);
    if (ok === false && linkItem.linkId) {
      linkVault?.onAddLink?.({ url: cleanUrl, title });
    }
  }, [resetAllDragState, resolveLatestEntry, onSetActivitySheets, onShowWarning, linkVault]);

  const handleEventSheetDragStart = useCallback((event, entry, sheet) => {
    if (!entry || !sheet?.url) return;
    if (entry.isLocked && !sheet.readOnly) {
      event.preventDefault();
      onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนย้ายลิ้งค์คืนคลัง");
      return;
    }
    event.stopPropagation();
    const payload = {
      calendarId: entry.calendarId,
      entryTitle: entry.title || "",
      sheet: {
        url: sheet.url,
        title: sheet.title || defaultAttachmentLinkTitle(sheet.url),
        readOnly: Boolean(sheet.readOnly)
      }
    };
    eventLinkDragRef.current = payload;
    vaultDragRef.current = null;
    setDraggingVaultLink(null);
    setHoveredEventId(null);
    setDraggingEventLink({
      ...payload,
      x: event.clientX,
      y: event.clientY,
      isOverVault: false
    });
    onOpenArchivePanel?.();

    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(EVENT_LINK_MIME, JSON.stringify(payload));
      event.dataTransfer.setData("text/uri-list", sheet.url);
      event.dataTransfer.setData("text/plain", sheet.url);
      if (typeof event.dataTransfer.setDragImage === "function" && TRANSPARENT_LINK_DRAG_IMAGE) {
        event.dataTransfer.setDragImage(TRANSPARENT_LINK_DRAG_IMAGE, 0, 0);
      }
    }
  }, [onShowWarning, onOpenArchivePanel]);

  const handleEventSheetDragEnd = useCallback(() => {
    resetAllDragState();
  }, [resetAllDragState]);

  const handleVaultReceiveEventLinkDrop = useCallback(async (event) => {
    let payload = eventLinkDragRef.current;
    if (!payload && event?.dataTransfer) {
      const raw = event.dataTransfer.getData(EVENT_LINK_MIME);
      if (raw) {
        try {
          payload = JSON.parse(raw);
        } catch {
          payload = null;
        }
      }
    }
    if (!payload?.sheet?.url) return;

    event?.preventDefault?.();
    resetAllDragState();

    const cleanUrl = normalizeAttachmentUrl(payload.sheet.url);
    if (!cleanUrl) return;

    const alreadyInVault = (linkVault?.items || []).some((item) => item.url === cleanUrl);
    if (!alreadyInVault) {
      linkVault?.onAddLink?.({
        url: cleanUrl,
        title: payload.sheet.title || defaultAttachmentLinkTitle(cleanUrl)
      });
    }

    if (payload.sheet.readOnly) {
      onShowWarning?.("คัดลอกลิ้งค์จาก Google Calendar เก็บเข้าคลังแล้ว");
      return;
    }

    const entry = resolveLatestEntry(null, payload.calendarId);
    if (!entry || !onSetActivitySheets || entry.isLocked) return;

    const editableSheets = (Array.isArray(entry.sheets) ? entry.sheets : []).filter((sheet) => !sheet.readOnly);
    const nextSheets = editableSheets
      .filter((sheet) => sheet.url !== cleanUrl)
      .map(({ url, title }) => ({ url, title }));

    await onSetActivitySheets(normalizeActivityId(entry.calendarId), nextSheets);
  }, [resetAllDragState, linkVault, onShowWarning, resolveLatestEntry, onSetActivitySheets]);

  const handleRemoveSheetFromEntry = useCallback(async (rawEntry, sheetToRemove) => {
    const entry = resolveLatestEntry(rawEntry);
    if (!entry || !sheetToRemove?.url || !onSetActivitySheets) return;
    if (entry.isLocked) {
      onShowWarning?.("กิจกรรมนี้ถูกล็อกไว้ — ปลดล็อกก่อนลบลิ้งค์แนบ");
      return;
    }
    if (sheetToRemove.readOnly) return;

    const editableSheets = (Array.isArray(entry.sheets) ? entry.sheets : []).filter((sheet) => !sheet.readOnly);
    const nextSheets = editableSheets
      .filter((sheet) => sheet.url !== sheetToRemove.url)
      .map(({ url, title }) => ({ url, title }));
    await onSetActivitySheets(normalizeActivityId(entry.calendarId), nextSheets);
  }, [resolveLatestEntry, onSetActivitySheets, onShowWarning]);

  return {
    draggingVaultLink,
    draggingEventLink,
    hoveredEventId,
    getEventLinkDropStatus,
    handleVaultLinkDragStart,
    handleVaultLinkDragEnd,
    handleEventLinkDragOver,
    handleEventLinkDragLeave,
    handleEventLinkDrop,
    handleEventSheetDragStart,
    handleEventSheetDragEnd,
    handleVaultReceiveEventLinkDrop,
    handleRemoveSheetFromEntry
  };
}
