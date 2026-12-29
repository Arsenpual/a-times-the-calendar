import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  combineDateAndTime,
  toDateInputValue,
  toTimeInputValue
} from "../../../shared/lib/date-utils.js";
import { isSafeHttpsUrl } from "../../../shared/lib/safe-url.js";
import {
  ActivityPopupDangerZone,
  ActivityPopupHeader,
  ActivityPopupManagementTier,
  ActivityPopupPrimaryTier,
  ActivityPopupRecurringScope
} from "./activity-popup-sections.jsx";
import {
  createOrUpdateActivityShare,
  createOrUpdateGuestActivityShare,
  revokeActivityShare,
  revokeGuestActivityShare
} from "../api/shares.js";
import {
  buildGoogleCalendarAddUrl,
  buildSharePageUrl,
  extractSharePayloadFromActivity
} from "../lib/activity-share-utils.js";
import { getActivity } from "../../../shared/api/google-calendar.js";
import { API_BASE } from "../../../shared/api/client.js";
import { auth } from "../../../shared/config/firebase-auth.js";
import { mergeActivitySheets } from "../lib/google-sheet-links.js";

function getShareLinkOrigin() {
  const explicit = (import.meta.env.VITE_SHARE_BASE_URL || "").trim();
  if (explicit && /^https?:\/\//i.test(explicit)) return explicit;
  if (API_BASE && /^https:\/\//i.test(API_BASE)) return API_BASE;
  return "";
}

const GUEST_SHARES_STORAGE_KEY = "times-guest-activity-shares:v1";

function readGuestShareMap() {
  if (typeof window === "undefined") return {};
  try {
    const raw = JSON.parse(window.localStorage.getItem(GUEST_SHARES_STORAGE_KEY) || "{}");
    return raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  } catch {
    return {};
  }
}

function writeGuestShareRecord(activityKey, record) {
  if (typeof window === "undefined" || !activityKey) return;
  try {
    const map = readGuestShareMap();
    if (record) map[activityKey] = record;
    else delete map[activityKey];
    window.localStorage.setItem(GUEST_SHARES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function computeCategoryMenuPos(triggerEl) {
  if (!triggerEl || typeof window === "undefined") return null;
  const rect = triggerEl.getBoundingClientRect();
  const viewportW = window.innerWidth || 1280;
  const viewportH = window.innerHeight || 720;
  const margin = 10;
  const minWidth = Math.min(Math.max(196, Math.round(rect.width)), viewportW - margin * 2);
  const left = Math.max(margin, Math.min(Math.round(rect.left), viewportW - minWidth - margin));
  const spaceBelow = viewportH - (rect.bottom + 6) - margin;
  const spaceAbove = rect.top - 6 - margin;
  const openAbove = spaceBelow < 180 && spaceAbove > spaceBelow;
  if (openAbove) {
    return {
      left,
      bottom: Math.max(margin, Math.round(viewportH - rect.top + 6)),
      minWidth,
      maxHeight: Math.min(300, Math.max(140, Math.floor(spaceAbove)))
    };
  }
  return {
    left,
    top: Math.max(margin, Math.round(rect.bottom + 6)),
    minWidth,
    maxHeight: Math.min(300, Math.max(140, Math.floor(spaceBelow)))
  };
}

/**
 * Activity context popup — styled after the Activity Popup card design:
 * inline category/title/time/tags header, recurring scope switch, 4-icon
 * frequent actions with inline 7-day week picker, management tier, and
 * hold-to-delete danger zone. Connected directly to real Google Calendar
 * and Firestore mutations.
 */
export default function ActivityPopup({
  activity,
  start,
  end,
  position,
  locked,
  categories = [],
  categoryId,
  tags = [],
  sheets = [],
  displayColor,
  onClose,
  onAssignCategory,
  onToggleLock,
  onEditActivity,
  onEditSeries,
  onDelete,
  onDeleteSeries,
  onSelectSeriesDrag,
  onDuplicate,
  onMoveToDay,
  onFetchSeriesCount,
  onArchive,
  onQuickRename = null,
  onQuickChangeTimes = null,
  onQuickUpdateTags = null,
  restrictedToLock = false
}) {
  const popupRef = useRef(null);
  const catBtnRef = useRef(null);
  const catMenuRef = useRef(null);
  const previouslyFocusedElement = useRef(typeof document === "undefined" ? null : document.activeElement);
  const busyActionRef = useRef(null);
  const lockFeedbackTimerRef = useRef(null);

  const [resolvedPosition, setResolvedPosition] = useState(position);
  const [editField, setEditField] = useState(null); // null | "cat" | "title" | "time"
  const [catMenuPos, setCatMenuPos] = useState(null);
  const [scope, setScope] = useState("this"); // "this" | "all"
  const [weekOpen, setWeekOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareLoading, setShareLoading] = useState(false);
  const [shareRevoking, setShareRevoking] = useState(false);
  const [shareId, setShareId] = useState(null);
  const [shareUrl, setShareUrl] = useState("");
  const [sharePreviewData, setSharePreviewData] = useState(null);
  const [sharePreviewVersion, setSharePreviewVersion] = useState(0);
  const [shareCopied, setShareCopied] = useState(false);
  const [shareNotice, setShareNotice] = useState(null);
  const [shareError, setShareError] = useState(null);
  const [moveDate, setMoveDate] = useState(() => toDateInputValue(start));
  const [busyAction, setBusyAction] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [seriesCount, setSeriesCount] = useState(null);
  const [seriesCountLoading, setSeriesCountLoading] = useState(false);
  const [lockFeedback, setLockFeedback] = useState(null);

  const [optimisticTitle, setOptimisticTitle] = useState(null);
  const [optimisticTime, setOptimisticTime] = useState(null);
  const [draftTitle, setDraftTitle] = useState(activity.summary || "");
  const [draftStartTime, setDraftStartTime] = useState(() => toTimeInputValue(start));
  const [draftEndTime, setDraftEndTime] = useState(() => toTimeInputValue(end));
  const [tagText, setTagText] = useState("");

  const isRecurring = Boolean(activity.recurringEventId);
  const isAllDay = Boolean(activity.start?.date && !activity.start?.dateTime);
  const isReadOnly = Boolean(locked || restrictedToLock);
  const applyToAll = isRecurring && !restrictedToLock && scope === "all";
  const selectedCategory = categories.find((category) => category.id === categoryId) || null;
  const effectiveColor = selectedCategory?.color || displayColor || "#2f5bd8";
  const effectiveTitle = optimisticTitle ?? (activity.summary || "(ไม่มีชื่อ)");
  const effectiveStart = optimisticTime?.start ?? start;
  const effectiveEnd = optimisticTime?.end ?? end;
  const hasSafeGoogleLink = isSafeHttpsUrl(activity.htmlLink);
  const guestGoogleAddUrl = !hasSafeGoogleLink && !auth.currentUser
    ? buildGoogleCalendarAddUrl(
        extractSharePayloadFromActivity(
          { ...activity, summary: effectiveTitle },
          effectiveStart,
          effectiveEnd,
          { links: mergeActivitySheets(sheets, activity?.attachments) }
        )
      )
    : "";
  const effectiveGoogleLink = hasSafeGoogleLink ? activity.htmlLink : guestGoogleAddUrl;
  const effectiveHasGoogleLink = Boolean(effectiveGoogleLink);

  useEffect(() => () => {
    window.clearTimeout(lockFeedbackTimerRef.current);
  }, []);

  const shareInputFingerprint = `${activity.location || ""}|${categoryId || ""}|${(Array.isArray(sheets) ? sheets : []).map((s) => s?.url || "").join(",")}|${activity.description || ""}`;

  useEffect(() => {
    setOptimisticTitle(null);
    setDraftTitle(activity.summary || "");
    setShareOpen(false);
    setShareId(null);
    setShareUrl("");
    setSharePreviewData(null);
    setShareCopied(false);
    setShareNotice(null);
    setShareError(null);
  }, [activity.id, activity.summary, shareInputFingerprint]);

  useEffect(() => {
    setOptimisticTime(null);
    setMoveDate(toDateInputValue(start));
    setDraftStartTime(toTimeInputValue(start));
    setDraftEndTime(toTimeInputValue(end));
  }, [start, end]);

  // Fetch recurring series count lazily so the badge, delete button label,
  // and high-count safety warning stay accurate for real Google Calendar series.
  useEffect(() => {
    if (!isRecurring || restrictedToLock || !onFetchSeriesCount) return undefined;
    let active = true;
    setSeriesCountLoading(true);
    Promise.resolve(onFetchSeriesCount())
      .then((count) => {
        if (active && typeof count === "number") setSeriesCount(count);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setSeriesCountLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isRecurring, restrictedToLock, activity.recurringEventId, onFetchSeriesCount]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => popupRef.current?.focus({ preventScroll: true }));
    return () => {
      window.cancelAnimationFrame(frame);
      const previous = previouslyFocusedElement.current;
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);

  useLayoutEffect(() => {
    const resolvePosition = () => {
      const rect = popupRef.current?.getBoundingClientRect();
      if (!rect) return;
      const margin = 10;
      const gap = 10;
      const anchorX = position?.x ?? margin;
      const anchorY = position?.y ?? margin;
      const maxX = Math.max(margin, window.innerWidth - rect.width - margin);
      const maxY = Math.max(margin, window.innerHeight - rect.height - margin);
      const preferredX = anchorX + gap;
      const preferredY = anchorY + gap;
      const x = Math.max(
        margin,
        Math.min(preferredX + rect.width <= window.innerWidth - margin ? preferredX : anchorX - rect.width - gap, maxX)
      );
      const y = Math.max(
        margin,
        Math.min(preferredY + rect.height <= window.innerHeight - margin ? preferredY : anchorY - rect.height - gap, maxY)
      );
      setResolvedPosition((current) => current?.x === x && current?.y === y ? current : { x, y });
    };

    resolvePosition();
    let rafId = null;
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
      if (rafId !== null) return;
      rafId = requestAnimationFrame(() => {
        rafId = null;
        resolvePosition();
      });
    });
    if (popupRef.current && observer) observer.observe(popupRef.current);
    window.addEventListener("resize", resolvePosition);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      observer?.disconnect();
      window.removeEventListener("resize", resolvePosition);
    };
  }, [position?.x, position?.y, weekOpen, shareOpen, shareUrl, shareError, editField, scope, restrictedToLock, actionError]);

  useEffect(() => {
    if (editField !== "cat") return undefined;
    const syncPos = () => setCatMenuPos(computeCategoryMenuPos(catBtnRef.current));
    const handleOutside = (event) => {
      const target = event.target;
      if (catBtnRef.current?.contains(target)) return;
      if (catMenuRef.current?.contains(target)) return;
      setEditField(null);
    };
    syncPos();
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("resize", syncPos);
    window.addEventListener("scroll", syncPos, true);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("resize", syncPos);
      window.removeEventListener("scroll", syncPos, true);
    };
  }, [editField]);

  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        if (editField) setEditField(null);
        else if (shareOpen) setShareOpen(false);
        else if (weekOpen) setWeekOpen(false);
        else onClose?.();
        return;
      }

      if (!popupRef.current?.contains(event.target)) return;
      if (event.target instanceof Element && event.target.matches("input, select, textarea")) return;
      const controls = [...popupRef.current.querySelectorAll("[data-nav]:not(:disabled)")];
      if (controls.length === 0) return;
      const currentIndex = controls.indexOf(document.activeElement);

      if (["ArrowDown", "ArrowRight", "ArrowUp", "ArrowLeft", "Home", "End"].includes(event.key)) {
        event.preventDefault();
        let nextIndex = 0;
        if (event.key === "End") nextIndex = controls.length - 1;
        else if (["ArrowUp", "ArrowLeft"].includes(event.key)) {
          nextIndex = currentIndex <= 0 ? controls.length - 1 : currentIndex - 1;
        } else if (event.key !== "Home") {
          nextIndex = currentIndex < 0 || currentIndex === controls.length - 1 ? 0 : currentIndex + 1;
        }
        controls[nextIndex]?.focus();
        return;
      }

      if (event.key === "Tab") {
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [editField, weekOpen, onClose]);

  const runQuickAction = async (key, action) => {
    if (busyActionRef.current) return false;
    busyActionRef.current = key;
    setBusyAction(key);
    setActionError(null);
    try {
      await action();
      return true;
    } catch (error) {
      setActionError(error?.message || "ดำเนินการไม่สำเร็จ กรุณาลองใหม่");
      return false;
    } finally {
      busyActionRef.current = null;
      setBusyAction(null);
    }
  };

  const handleAssignCategory = (nextCategoryId) => {
    setEditField(null);
    setActionError(null);
    Promise.resolve(onAssignCategory?.(nextCategoryId)).catch((error) => {
      setActionError(error?.message || "เปลี่ยนหมวดหมู่ไม่สำเร็จ กรุณาลองใหม่");
    });
  };

  const handleCommitTitle = () => {
    const trimmed = draftTitle.trim();
    setEditField(null);
    if (!onQuickRename || !trimmed || trimmed === (activity.summary || "").trim()) {
      setDraftTitle(activity.summary || "");
      return;
    }
    setActionError(null);
    setOptimisticTitle(trimmed);
    Promise.resolve(onQuickRename(trimmed, { applyToAll })).catch((error) => {
      setOptimisticTitle(null);
      setDraftTitle(activity.summary || "");
      setActionError(error?.message || "เปลี่ยนชื่อกิจกรรมไม่สำเร็จ กรุณาลองใหม่");
    });
  };

  const handleCommitTime = () => {
    setEditField(null);
    if (!onQuickChangeTimes || !draftStartTime || !draftEndTime) return;
    if (draftStartTime === toTimeInputValue(effectiveStart) && draftEndTime === toTimeInputValue(effectiveEnd)) return;
    const baseDateStr = toDateInputValue(effectiveStart);
    const nextStart = combineDateAndTime(baseDateStr, draftStartTime);
    let nextEnd = combineDateAndTime(baseDateStr, draftEndTime);
    if (nextEnd <= nextStart) {
      nextEnd = new Date(nextEnd.getTime() + 24 * 60 * 60000);
    }
    setActionError(null);
    setOptimisticTime({ start: nextStart, end: nextEnd });
    Promise.resolve(onQuickChangeTimes(nextStart, nextEnd, { applyToAll }))
      .then((saved) => {
        if (saved === false) {
          setOptimisticTime(null);
          setDraftStartTime(toTimeInputValue(start));
          setDraftEndTime(toTimeInputValue(end));
          setActionError("ปรับเวลาไม่สำเร็จ กรุณาตรวจสอบช่วงเวลาที่ซ้อนกัน");
        }
      })
      .catch((error) => {
        setOptimisticTime(null);
        setDraftStartTime(toTimeInputValue(start));
        setDraftEndTime(toTimeInputValue(end));
        setActionError(error?.message || "ปรับเวลาไม่สำเร็จ กรุณาลองใหม่");
      });
  };

  const handleAddTag = () => {
    const clean = tagText.trim().replace(/^#+/, "");
    setTagText("");
    if (!clean || !onQuickUpdateTags || isReadOnly) return;
    if (tags.includes(clean) || tags.length >= 20) return;
    setActionError(null);
    Promise.resolve(onQuickUpdateTags([...tags, clean])).catch((error) => {
      setActionError(error?.message || "เพิ่มแท็กไม่สำเร็จ กรุณาลองใหม่");
    });
  };

  const handleRemoveTag = (tagToRemove) => {
    if (!onQuickUpdateTags || isReadOnly) return;
    setActionError(null);
    Promise.resolve(onQuickUpdateTags(tags.filter((t) => t !== tagToRemove))).catch((error) => {
      setActionError(error?.message || "ลบแท็กไม่สำเร็จ กรุณาลองใหม่");
    });
  };

  const handleEdit = () => {
    if (applyToAll && onEditSeries) {
      runQuickAction("edit-series", async () => {
        const opened = await onEditSeries();
        if (opened !== false) onClose?.();
      });
      return;
    }
    onClose?.();
    onEditActivity?.();
  };

  const handleDuplicate = () => runQuickAction("duplicate", async () => {
    await onDuplicate?.();
    onClose?.();
  });

  const handleArchive = () => runQuickAction("archive", async () => {
    await onArchive?.();
    onClose?.();
  });

  const handleToggleLock = () => {
    const nextLocked = !locked;
    setActionError(null);
    setLockFeedback(nextLocked ? "🔓" : "🔒");
    window.clearTimeout(lockFeedbackTimerRef.current);
    lockFeedbackTimerRef.current = window.setTimeout(() => setLockFeedback(null), 500);
    Promise.resolve(onToggleLock?.(nextLocked)).catch((error) => {
      setActionError(error?.message || "ดำเนินการไม่สำเร็จ กรุณาลองใหม่");
    });
  };

  const handleMoveToDate = (targetDateStr) => runQuickAction("move", async () => {
    if (!targetDateStr) throw new Error("กรุณาเลือกวันที่ต้องการย้าย");
    const moved = await onMoveToDay?.(targetDateStr, { applyToAll });
    if (moved === false) throw new Error("ย้ายกิจกรรมไม่สำเร็จ กรุณาลองใหม่");
    onClose?.();
  });

  const handleMoveToNextDay = () => runQuickAction("move-next-day", async () => {
    const nextDay = new Date(start);
    nextDay.setDate(nextDay.getDate() + 1);
    const moved = await onMoveToDay?.(toDateInputValue(nextDay), { applyToAll });
    if (moved === false) throw new Error("ย้ายกิจกรรมไปวันถัดไปไม่สำเร็จ กรุณาลองใหม่");
    onClose?.();
  });

  const handleDeleteExecute = () => runQuickAction(applyToAll ? "delete-series" : "delete", async () => {
    if (applyToAll && onDeleteSeries) await onDeleteSeries();
    else await onDelete?.();
    onClose?.();
  });

  const buildCurrentSharePayload = async () => {
    const mergedLinks = mergeActivitySheets(sheets, activity?.attachments);
    const shareCategory = selectedCategory
      ? { name: selectedCategory.name, color: selectedCategory.color }
      : null;
    if (isRecurring && activity?.recurringEventId) {
      try {
        const master = await getActivity(null, activity.recurringEventId);
        if (master && Array.isArray(master.recurrence) && master.recurrence.length > 0) {
          const masterStart = master.start?.dateTime ? new Date(master.start.dateTime) : effectiveStart;
          const masterEnd = master.end?.dateTime ? new Date(master.end.dateTime) : effectiveEnd;
          const masterMergedLinks = mergeActivitySheets(mergedLinks, master.attachments);
          return extractSharePayloadFromActivity(
            {
              ...master,
              summary: effectiveTitle || master.summary,
              description: activity.description ?? master.description,
              location: activity.location ?? master.location
            },
            masterStart,
            masterEnd,
            {
              activityId: activity.recurringEventId,
              recurrence: master.recurrence,
              links: masterMergedLinks,
              category: shareCategory
            }
          );
        }
      } catch {
        // Fall back to current occurrence if master fetch fails
      }
    }
    return extractSharePayloadFromActivity(
      { ...activity, summary: effectiveTitle },
      effectiveStart,
      effectiveEnd,
      { links: mergedLinks, category: shareCategory }
    );
  };

  const createShareLinkForCurrentActivity = async () => {
    const payload = await buildCurrentSharePayload();
    if (!auth.currentUser) {
      const localKey = activity?.recurringEventId || activity?.id || "";
      const existing = localKey ? readGuestShareMap()[localKey] : null;
      const res = await createOrUpdateGuestActivityShare(payload, {
        shareId: existing?.shareId || null,
        revokeToken: existing?.revokeToken || null
      });
      const createdId = res?.shareId;
      if (!createdId) {
        throw new Error("ไม่สามารถสร้างลิงก์แชร์ได้ กรุณาลองใหม่");
      }
      if (localKey && res?.revokeToken) {
        writeGuestShareRecord(localKey, { shareId: createdId, revokeToken: res.revokeToken });
      }
      setShareId(createdId);
      setShareUrl(buildSharePageUrl(createdId, undefined, { shareOrigin: getShareLinkOrigin() }));
      setSharePreviewData(res?.share || payload);
      setSharePreviewVersion(Date.now());
      return;
    }
    const res = await createOrUpdateActivityShare(payload);
    const createdId = res?.shareId;
    if (!createdId) {
      throw new Error("ไม่สามารถสร้างลิงก์แชร์ได้ กรุณาลองใหม่");
    }
    setShareId(createdId);
    setShareUrl(buildSharePageUrl(createdId, undefined, { shareOrigin: getShareLinkOrigin() }));
    setSharePreviewData(res?.share || payload);
    setSharePreviewVersion(Date.now());
  };

  const handleToggleShare = async () => {
    if (shareOpen) {
      setShareOpen(false);
      return;
    }
    setWeekOpen(false);
    setShareOpen(true);
    setShareNotice(null);
    setShareError(null);
    setShareCopied(false);
    if (shareUrl && shareId) return;

    setShareLoading(true);
    try {
      await createShareLinkForCurrentActivity();
    } catch (err) {
      setShareError(err?.message || "ไม่สามารถสร้างลิงก์แชร์ได้ กรุณาลองใหม่");
    } finally {
      setShareLoading(false);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setShareError("ไม่สามารถคัดลอกอัตโนมัติได้ กรุณาคัดลอกจากช่องลิงก์ด้านบน");
    }
  };

  const handleRevokeShare = async () => {
    if (!shareId || shareRevoking) return;
    setShareRevoking(true);
    setShareError(null);
    try {
      if (!auth.currentUser) {
        const localKey = activity?.recurringEventId || activity?.id || "";
        const existing = localKey ? readGuestShareMap()[localKey] : null;
        await revokeGuestActivityShare(shareId, existing?.revokeToken || "");
        if (localKey) writeGuestShareRecord(localKey, null);
      } else {
        await revokeActivityShare(shareId);
      }
      setShareId(null);
      setShareUrl("");
      setSharePreviewData(null);
      setShareCopied(false);
      setShareNotice("ยกเลิกการแชร์ลิงก์นี้แล้ว เพื่อนจะไม่สามารถเปิดดูได้อีก");
    } catch (err) {
      setShareError(err?.message || "ไม่สามารถยกเลิกลิงก์แชร์ได้");
    } finally {
      setShareRevoking(false);
    }
  };

  const handleRetryShare = async () => {
    setShareError(null);
    setShareNotice(null);
    setShareLoading(true);
    try {
      await createShareLinkForCurrentActivity();
    } catch (err) {
      setShareError(err?.message || "ไม่สามารถสร้างลิงก์แชร์ได้ กรุณาลองใหม่");
    } finally {
      setShareLoading(false);
    }
  };

  return (
    <div
      ref={popupRef}
      className={`activity-popup${restrictedToLock ? " activity-popup--lock-only" : ""}`}
      style={{ top: resolvedPosition?.y ?? position?.y ?? 8, left: resolvedPosition?.x ?? position?.x ?? 8 }}
      role="dialog"
      aria-modal="false"
      aria-label={`เมนูกิจกรรม ${effectiveTitle}`}
      aria-busy={busyAction !== null}
      tabIndex={-1}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => event.stopPropagation()}
    >
      <ActivityPopupHeader
        effectiveTitle={effectiveTitle}
        start={effectiveStart}
        end={effectiveEnd}
        isAllDay={isAllDay}
        effectiveColor={effectiveColor}
        locked={locked}
        isReadOnly={isReadOnly}
        isRecurring={isRecurring}
        seriesCount={seriesCount}
        tags={tags}
        busy={busyAction !== null}
        editField={editField}
        setEditField={setEditField}
        catBtnRef={catBtnRef}
        catMenuRef={catMenuRef}
        catMenuPos={catMenuPos}
        setCatMenuPos={setCatMenuPos}
        computeCategoryMenuPos={computeCategoryMenuPos}
        categories={categories}
        categoryId={categoryId}
        canEditCategory={!isReadOnly && Boolean(onAssignCategory)}
        canEditTitle={!isReadOnly && Boolean(onQuickRename)}
        canEditTime={!isReadOnly && !isAllDay && Boolean(onQuickChangeTimes)}
        canEditTags={!isReadOnly && Boolean(onQuickUpdateTags)}
        draftTitle={draftTitle}
        setDraftTitle={setDraftTitle}
        draftStartTime={draftStartTime}
        setDraftStartTime={setDraftStartTime}
        draftEndTime={draftEndTime}
        setDraftEndTime={setDraftEndTime}
        tagText={tagText}
        setTagText={setTagText}
        onAssignCategory={handleAssignCategory}
        onCommitTitle={handleCommitTitle}
        onCommitTime={handleCommitTime}
        onAddTag={handleAddTag}
        onRemoveTag={handleRemoveTag}
        onClose={onClose}
      />

      {isRecurring && !restrictedToLock && (
        <ActivityPopupRecurringScope
          scope={scope}
          setScope={setScope}
          seriesCount={seriesCount}
          seriesCountLoading={seriesCountLoading}
        />
      )}

      {locked && (
        <div className="aap-note">
          🔒 แก้ไข ย้าย และลบถูกปิดไว้จนกว่าจะปลดล็อก
        </div>
      )}

      {busyAction && (
        <div className="aap-status" role="status">
          กำลังดำเนินการ กรุณารอสักครู่…
        </div>
      )}

      {actionError && (
        <div className="aap-error" role="alert">
          {actionError}
        </div>
      )}

      {!restrictedToLock && (
        <ActivityPopupPrimaryTier
          start={effectiveStart}
          locked={locked}
          busy={busyAction !== null}
          applyToAll={applyToAll}
          weekOpen={weekOpen}
          setWeekOpen={setWeekOpen}
          moveDate={moveDate}
          setMoveDate={setMoveDate}
          onEdit={handleEdit}
          onDuplicate={handleDuplicate}
          onMoveToNextDay={handleMoveToNextDay}
          onMoveToDate={handleMoveToDate}
        />
      )}

      <ActivityPopupManagementTier
        locked={locked}
        restrictedToLock={restrictedToLock}
        busy={busyAction !== null}
        lockFeedback={lockFeedback}
        isRecurring={isRecurring}
        hasSafeGoogleLink={effectiveHasGoogleLink}
        googleLink={effectiveGoogleLink}
        googleLinkLabel={!hasSafeGoogleLink && Boolean(guestGoogleAddUrl) ? "เพิ่มใน GCal" : "เปิดใน GCal"}
        shareOpen={shareOpen}
        shareLoading={shareLoading}
        shareRevoking={shareRevoking}
        shareUrl={shareUrl}
        sharePreviewData={sharePreviewData}
        sharePreviewVersion={sharePreviewVersion}
        shareCopied={shareCopied}
        shareNotice={shareNotice}
        shareError={shareError}
        onToggleShare={handleToggleShare}
        onCopyShareUrl={handleCopyShareUrl}
        onRevokeShare={shareId ? handleRevokeShare : null}
        onRetryShare={handleRetryShare}
        onToggleLock={handleToggleLock}
        onArchive={onArchive ? handleArchive : null}
        onSelectSeriesDrag={onSelectSeriesDrag ? () => { onSelectSeriesDrag(); onClose?.(); } : null}
      />

      {!restrictedToLock && (
        <ActivityPopupDangerZone
          locked={locked}
          busy={busyAction !== null}
          applyToAll={applyToAll}
          seriesCount={seriesCount}
          onDelete={handleDeleteExecute}
        />
      )}
    </div>
  );
}
