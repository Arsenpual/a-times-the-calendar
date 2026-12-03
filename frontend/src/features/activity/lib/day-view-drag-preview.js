/**
 * Pure geometry and time-snapping helpers shared by Day View drag interactions:
 * - dragging an activity already on the timeline
 * - dragging an archive card onto the timeline
 * - dragging an activity into or reordering within the archive panel
 *
 * Visibility rule: a floating pointer card hides if and only if the pointer
 * itself (clientX, clientY) is inside an active preview area, and reappears
 * as soon as the pointer exits that preview area.
 */

export function clampMinute(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function isPointInRect(clientX, clientY, rect) {
  if (!rect || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;
  if (!(rect.width > 0) || !(rect.height > 0)) return false;
  return (
    clientX >= rect.left &&
    clientX <= rect.right &&
    clientY >= rect.top &&
    clientY <= rect.bottom
  );
}

export function intersectRects(rectA, rectB) {
  if (!rectA || !rectB) return null;
  const left = Math.max(rectA.left, rectB.left);
  const right = Math.min(rectA.right, rectB.right);
  const top = Math.max(rectA.top, rectB.top);
  const bottom = Math.min(rectA.bottom, rectB.bottom);
  if (right <= left || bottom <= top) return null;
  return {
    left,
    right,
    top,
    bottom,
    width: right - left,
    height: bottom - top
  };
}

export function getVisibleCanvasRect(canvasRect, scrollRect) {
  return intersectRects(canvasRect, scrollRect);
}

export function isPointInTimelinePreview(clientX, clientY, canvasRect, scrollRect) {
  return isPointInRect(clientX, clientY, getVisibleCanvasRect(canvasRect, scrollRect));
}

export function getTimelinePreviewBoxRect({
  canvasRect,
  scrollRect = null,
  topPx,
  heightPx,
  leftPct = 0,
  colWidth = 100,
  horizontalInset = 4
}) {
  if (!canvasRect || !(canvasRect.width > 0) || !(canvasRect.height > 0)) return null;
  if (!Number.isFinite(topPx) || !Number.isFinite(heightPx) || !(heightPx > 0)) return null;
  const inset = Number.isFinite(horizontalInset) ? Math.max(0, horizontalInset) : 0;
  const rawLeft = canvasRect.left + (leftPct / 100) * canvasRect.width + inset;
  const rawWidth = (colWidth / 100) * canvasRect.width - inset * 2;
  if (!(rawWidth > 0)) return null;
  const rawRect = {
    left: rawLeft,
    right: rawLeft + rawWidth,
    top: canvasRect.top + topPx,
    bottom: canvasRect.top + topPx + heightPx,
    width: rawWidth,
    height: heightPx
  };
  return scrollRect ? intersectRects(rawRect, scrollRect) : rawRect;
}

export function isPointInTimelinePreviewBox(clientX, clientY, previewBoxParams) {
  return isPointInRect(clientX, clientY, getTimelinePreviewBoxRect(previewBoxParams));
}

export function computeArchiveCanvasMinutes({
  clientY,
  canvasTop,
  hourHeight,
  durationMin,
  snapMinutes = 15
}) {
  const safeHourHeight = Math.max(1, Number(hourHeight) || 56);
  const safeDuration = Math.max(5, Math.min(1440, Number(durationMin) || 60));
  const step = Math.max(5, Math.min(60, Number(snapMinutes) || 15));
  const pointerMin = ((clientY - canvasTop) / safeHourHeight) * 60;
  const rawStartMin = pointerMin - safeDuration / 2;
  const maxStart = Math.max(0, 1440 - safeDuration);
  const startMinute = clampMinute(Math.round(rawStartMin / step) * step, 0, maxStart);
  const endMinute = Math.min(1440, startMinute + safeDuration);
  return { startMinute, endMinute };
}

export function computeTimelineMoveMinutes({
  clientY,
  canvasTop,
  hourHeight,
  durationMin,
  grabOffsetMin,
  snapMinutes = 15
}) {
  const safeHourHeight = Math.max(1, Number(hourHeight) || 56);
  const safeDuration = Math.max(1, Math.min(1440, Number(durationMin) || 15));
  const step = Math.max(1, Number(snapMinutes) || 15);
  const offset = Number.isFinite(grabOffsetMin) ? clampMinute(grabOffsetMin, 0, safeDuration) : safeDuration / 2;
  const pointerMin = ((clientY - canvasTop) / safeHourHeight) * 60;
  const rawStartMin = pointerMin - offset;
  const maxStart = Math.max(0, 1440 - safeDuration);
  const startMin = clampMinute(Math.round(rawStartMin / step) * step, 0, maxStart);
  return {
    startMin,
    endMin: startMin + safeDuration
  };
}
