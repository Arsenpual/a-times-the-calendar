import type {
  AssistantMood,
  CharacterId,
  MinaNpcState,
  PlayerState,
} from '../types/game';
import {
  getRoomZone,
  MINA_APPROACH_RADIUS,
  MINA_POS,
  WORLD_W,
} from './houseMap';
import type { RenderContextState } from './pixelRenderer';

export function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function drawSpeechBubble(
  ctx: CanvasRenderingContext2D,
  anchorX: number,
  anchorY: number,
  text: string,
  bgColor: string,
  borderColor: string
) {
  ctx.save();
  ctx.font = '600 11px "Noto Sans Thai", sans-serif';
  const truncated = text.length > 26 ? `${text.slice(0, 25)}…` : text;
  const metrics = ctx.measureText(truncated);
  const padX = 8;
  const bw = Math.min(200, Math.max(58, Math.ceil(metrics.width) + padX * 2));
  const bh = 22;

  let bx = Math.round(anchorX - bw / 2);
  if (bx < 12) bx = 12;
  if (bx + bw > WORLD_W - 12) bx = WORLD_W - 12 - bw;
  const by = Math.max(8, Math.round(anchorY - bh));

  // Crisp pixel border box
  pxRect(ctx, bx - 1, by - 1, bw + 2, bh + 2, borderColor);
  pxRect(ctx, bx, by, bw, bh, bgColor);
  // Pointer notch
  pxRect(ctx, anchorX - 3, by + bh, 6, 3, borderColor);
  pxRect(ctx, anchorX - 2, by + bh - 1, 4, 3, bgColor);

  ctx.fillStyle = '#29221D';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncated, bx + bw / 2, by + bh / 2 + 0.5);
  ctx.restore();
}

export function drawMinaNpc(
  ctx: CanvasRenderingContext2D,
  mina: MinaNpcState,
  mood: AssistantMood,
  tick: number
) {
  const x = Math.round(mina.x);
  const y = Math.round(mina.y);
  const isSeatedWorking = mina.phase === 'working_at_desk' && !mina.isMoving;
  const stepPhase = mina.isMoving ? Math.floor(mina.walkFrame) % 4 : 0;
  const walkBob = mina.isMoving && (stepPhase === 1 || stepPhase === 3) ? -2 : 0;
  const legOffset = stepPhase === 1 ? 2 : stepPhase === 3 ? -2 : 0;
  const breathe = isSeatedWorking && Math.sin(tick * 0.08) > 0.35 ? 1 : 0;
  const bodyYOffset = mina.isMoving ? walkBob : breathe;
  const blink = tick % 190 > 183;

  // Floor shadow & walking/standing legs whenever she is up out of her swivel chair
  if (!isSeatedWorking) {
    pxRect(ctx, x - 9, y + 7, 18, 5, 'rgba(28,20,15,0.26)');
    pxRect(ctx, x - 6, y + 2 + (legOffset > 0 ? 1 : 0), 5, 7, '#4B3E36');
    pxRect(ctx, x + 1, y + 2 + (legOffset < 0 ? 1 : 0), 5, 7, '#4B3E36');
  }

  // Torso: cream knit cardigan + sage blouse underneath
  pxRect(ctx, x - 8, y - 8 + bodyYOffset, 16, 13, '#EFE5D5');
  if (mina.facing !== 'up') {
    const blouseShift = mina.facing === 'right' ? 2 : mina.facing === 'left' ? -2 : 0;
    pxRect(ctx, x - 3 + blouseShift, y - 7 + bodyYOffset, 6, 11, '#6B9080');
  } else {
    pxRect(ctx, x - 6, y - 7 + bodyYOffset, 12, 11, '#E5D8C5');
  }

  // Arms: seated typing at computer, pinning, carrying sticky note, waving greeting, thinking, or walking
  if (isSeatedWorking) {
    // Actively typing toward her computer keyboard on the right
    const typeShift = Math.floor(tick / 6) % 2;
    pxRect(ctx, x - 9, y - 5 + bodyYOffset, 3, 8, '#E5D8C5');
    pxRect(ctx, x + 6, y - 6 + typeShift, 11, 4, '#EFE5D5');
    pxRect(ctx, x + 16, y - 5 + typeShift, 4, 3, '#F4C6A3');
    pxRect(ctx, x + 6, y - 1 + (1 - typeShift), 11, 4, '#EFE5D5');
    pxRect(ctx, x + 16, y + (1 - typeShift), 4, 3, '#F4C6A3');
  } else if (mina.phase === 'pinning') {
    const reachUp = Math.floor(tick / 8) % 2 === 0 ? -15 : -12;
    pxRect(ctx, x - 11, y - 6, 3, 9, '#EFE5D5');
    pxRect(ctx, x + 8, y + reachUp, 4, 10, '#EFE5D5');
    pxRect(ctx, x + 8, y + reachUp - 2, 4, 3, '#F4C6A3');
    if (mina.pinProgress < 0.55) {
      pxRect(ctx, x + 6, y + reachUp - 6, 7, 5, '#FEF08A');
    }
  } else if (mina.isMoving) {
    pxRect(ctx, x - 11, y - 7 + bodyYOffset + (legOffset > 0 ? -1 : 0), 3, 9, '#EFE5D5');
    pxRect(ctx, x + 8, y - 7 + bodyYOffset + (legOffset < 0 ? -1 : 0), 3, 9, '#EFE5D5');
    if (mina.phase === 'walking_to_board') {
      pxRect(ctx, x + 9, y - 2 + bodyYOffset, 6, 5, '#FEF08A');
      pxRect(ctx, x + 11, y - 2 + bodyYOffset, 2, 1, '#DC2626');
    }
  } else if (mood === 'greeting') {
    const waveY = Math.floor(tick / 8) % 2 === 0 ? -12 : -9;
    pxRect(ctx, x - 11, y - 7 + bodyYOffset, 3, 9, '#EFE5D5');
    pxRect(ctx, x + 8, y + waveY, 4, 8, '#EFE5D5');
    pxRect(ctx, x + 8, y + waveY - 2, 4, 3, '#F4C6A3');
  } else if (mood === 'thinking') {
    const typeShift = Math.floor(tick / 6) % 2;
    pxRect(ctx, x - 10, y - 9 + typeShift, 4, 7, '#EFE5D5');
    pxRect(ctx, x + 6, y - 9 + (1 - typeShift), 4, 7, '#EFE5D5');
  } else if (mood === 'speaking') {
    // Expressive standing conversation gesture
    const talkShift = Math.floor(tick / 10) % 2 === 0 ? -2 : 0;
    pxRect(ctx, x - 11, y - 6 + bodyYOffset, 3, 9, '#EFE5D5');
    pxRect(ctx, x + 8, y - 8 + talkShift, 4, 8, '#EFE5D5');
    pxRect(ctx, x + 9, y - 9 + talkShift, 3, 3, '#F4C6A3');
  } else {
    pxRect(ctx, x - 11, y - 6 + bodyYOffset, 3, 9, '#EFE5D5');
    pxRect(ctx, x + 8, y - 6 + bodyYOffset, 3, 9, '#EFE5D5');
  }

  // Head & warm chestnut hair bun
  pxRect(ctx, x - 8, y - 22 + bodyYOffset, 16, 14, '#5B3420');
  if (mina.facing === 'up') {
    pxRect(ctx, x - 7, y - 21 + bodyYOffset, 14, 12, '#6E4027');
    pxRect(ctx, x - 3, y - 19 + bodyYOffset, 6, 6, '#4A2817');
    pxRect(ctx, x - 2, y - 18 + bodyYOffset, 4, 4, '#5B3420');
  } else {
    const eyeShift = mina.facing === 'left' ? -2 : mina.facing === 'right' ? 2 : 0;
    // Put hair bun behind her head when facing right/left
    const bunX = mina.facing === 'right' ? x - 10 : x + 5;
    pxRect(ctx, bunX, y - 17 + bodyYOffset, 5, 6, '#5B3420');
    pxRect(ctx, x - 6, y - 19 + bodyYOffset, 12, 11, '#F6CCB0'); // Face
    pxRect(ctx, x - 7, y - 22 + bodyYOffset, 14, 5, '#6E4027'); // Fringe

    // Round glasses & eyes
    if (!blink) {
      pxRect(ctx, x - 5 + eyeShift, y - 15 + bodyYOffset, 4, 4, '#3B281E');
      pxRect(ctx, x + 1 + eyeShift, y - 15 + bodyYOffset, 4, 4, '#3B281E');
      pxRect(ctx, x - 4 + eyeShift, y - 14 + bodyYOffset, 2, 2, '#FAF6F0');
      pxRect(ctx, x + 2 + eyeShift, y - 14 + bodyYOffset, 2, 2, '#FAF6F0');
      pxRect(ctx, x - 1 + eyeShift, y - 14 + bodyYOffset, 2, 1, '#3B281E');
    } else {
      pxRect(ctx, x - 4 + eyeShift, y - 13 + bodyYOffset, 3, 1, '#3B281E');
      pxRect(ctx, x + 1 + eyeShift, y - 13 + bodyYOffset, 3, 1, '#3B281E');
    }
    // Rosy cheeks
    pxRect(ctx, x - 5 + eyeShift, y - 11 + bodyYOffset, 2, 1, '#E89B8B');
    pxRect(ctx, x + 3 + eyeShift, y - 11 + bodyYOffset, 2, 1, '#E89B8B');
  }
}

function formatCompactTokensShort(n: number): string {
  const safe = Math.max(0, Math.round(n));
  if (safe >= 1_000_000) {
    const m = safe / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (safe >= 1_000) {
    const k = safe / 1_000;
    return `${k >= 100 || k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return String(safe);
}

function formatResetClockShort(resetAtMs: number): string {
  const d = new Date(resetAtMs);
  if (Number.isNaN(d.getTime())) return '00:00 น.';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} น.`;
}

function truncateText(raw: string, maxChars: number): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxChars) return cleaned;
  return `${cleaned.slice(0, maxChars - 1)}…`;
}

interface ActiveOverlayCandidate {
  id: CharacterId;
  x: number;
  y: number;
  dist: number;
  priority: number;
  interactableId: 'mina_desk';
  fallbackName: string;
  accentColor: string;
}

/**
 * Renders AT MOST ONE character's overhead status card (only when player is inside that
 * character's proximity radius or actively interacting with them), stacking any speech
 * bubble strictly bottom-to-top with zero overlapping layers.
 */
export function drawActiveCharacterOverlay(
  ctx: CanvasRenderingContext2D,
  state: RenderContextState
) {
  const inOffice = getRoomZone(state.player.x, state.player.y) === 'office';
  const candidates: ActiveOverlayCandidate[] = [];

  const minaDistToPlayer = Math.hypot(state.player.x - state.mina.x, state.player.y - state.mina.y);
  const minaDistToDesk = Math.hypot(state.player.x - MINA_POS.x, state.player.y - MINA_POS.y);
  const minaEngaged =
    state.isWorking ||
    (inOffice && (minaDistToDesk <= MINA_APPROACH_RADIUS || minaDistToPlayer <= MINA_APPROACH_RADIUS));
  if (minaEngaged) {
    candidates.push({
      id: 'mina',
      x: Math.round(state.mina.x),
      y: Math.round(state.mina.y),
      dist: Math.min(minaDistToPlayer, minaDistToDesk),
      priority: state.isWorking ? 3 : 1,
      interactableId: 'mina_desk',
      fallbackName: 'MR. Zettascale refacter',
      accentColor: '#6B9080',
    });
  }

  // If player is outside Mina's radius, show active delivery / mission bubble when walking
  if (candidates.length === 0) {
    if (state.deliveryBubble?.text) {
      drawSpeechBubble(
        ctx,
        Math.round(state.mina.x),
        Math.round(state.mina.y) - 30,
        state.deliveryBubble.text,
        '#FAF6F0',
        '#D97736'
      );
      return;
    }
    if (
      (state.mina.phase === 'walking_to_board' || state.mina.phase === 'pinning' || state.mina.phase === 'summoned_to_player') &&
      state.minaBubbleText
    ) {
      drawSpeechBubble(
        ctx,
        Math.round(state.mina.x),
        Math.round(state.mina.y) - 30,
        state.minaBubbleText,
        '#FAF6F0',
        '#D97736'
      );
    }
    return;
  }

  // Strictly pick ONE active character (highest priority, then closest to player)
  candidates.sort((a, b) => b.priority - a.priority || a.dist - b.dist);
  const active = candidates[0];
  const snapshot = state.characterStatuses?.[active.id];

  // Bottom-to-top stacking cursor anchored cleanly above character head
  let stackBottomY = active.y - 29;

  // Build compact 2-line status plate content
  const charName = snapshot?.name || active.fallbackName;
  const statusKind = snapshot?.status ?? 'ready';
  const showInlineInteractCue =
    state.showInteractPrompt !== false &&
    !state.isWorking &&
    !state.isTvOn &&
    state.nearestInteractable?.id === active.interactableId;

  let dotColor = '#34D399';
  let borderColor = active.accentColor;
  let detailText = '';
  let detailColor = '#CBD5E1';

  if (statusKind === 'unavailable') {
    dotColor = '#F87171';
    borderColor = '#EF4444';
    const reason = truncateText(snapshot?.unavailableReason || 'ระบบไม่พร้อมใช้งาน', 30);
    detailText = `ใช้งานไม่ได้: ${reason}`;
    detailColor = '#FCA5A5';
  } else if (statusKind === 'busy') {
    dotColor = Math.floor(state.tick / 12) % 2 === 0 ? '#FBBF24' : '#F59E0B';
    borderColor = '#F59E0B';
    const task = truncateText(snapshot?.currentTask || 'กำลังประมวลผลคำสั่ง', 28);
    detailText = `กำลังทำ: ${task}`;
    detailColor = '#FDE68A';
  } else if (snapshot) {
    dotColor = '#34D399';
    borderColor = active.accentColor;
    detailText = `Token เหลือ ${formatCompactTokensShort(snapshot.tokensRemaining)} · รีเซ็ต ${formatResetClockShort(snapshot.resetAt)}`;
    detailColor = '#BAE6FD';
  } else {
    detailText = 'พร้อมใช้งาน';
    detailColor = '#BAE6FD';
  }

  ctx.save();
  ctx.font = '700 9.5px "Noto Sans Thai", sans-serif';
  const nameW = Math.ceil(ctx.measureText(charName).width);
  const cueText = showInlineInteractCue ? '[E]' : '';
  ctx.font = '700 8.5px "Noto Sans Thai", sans-serif';
  const cueW = cueText ? Math.ceil(ctx.measureText(cueText).width) + 8 : 0;

  ctx.font = '500 9px "Noto Sans Thai", sans-serif';
  const detailW = Math.ceil(ctx.measureText(detailText).width);

  const headerRowW = 8 + nameW + (cueW > 0 ? 10 + cueW : 0);
  const plateW = Math.min(224, Math.max(118, Math.max(headerRowW, detailW) + 16));
  const plateH = 31;

  let plateX = Math.round(active.x - plateW / 2);
  plateX = Math.max(8, Math.min(WORLD_W - plateW - 8, plateX));
  const plateTopY = Math.max(8, Math.round(stackBottomY - plateH));

  // Crisp pixel card backdrop & border
  pxRect(ctx, plateX - 1, plateTopY - 1, plateW + 2, plateH + 2, borderColor);
  pxRect(ctx, plateX, plateTopY, plateW, plateH, 'rgba(18, 22, 32, 0.94)');
  // Pointer notch centered over character
  const notchX = Math.max(plateX + 6, Math.min(plateX + plateW - 10, active.x - 2));
  pxRect(ctx, notchX - 1, plateTopY + plateH, 6, 3, borderColor);
  pxRect(ctx, notchX, plateTopY + plateH - 1, 4, 3, '#121620');

  // Row 1: status dot + character name + optional inline [E] badge
  pxRect(ctx, plateX + 7, plateTopY + 7, 4, 4, dotColor);
  ctx.font = '700 9.5px "Noto Sans Thai", sans-serif';
  ctx.fillStyle = '#F8FAFC';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(charName, plateX + 14, plateTopY + 9.5);

  if (cueText) {
    const badgeW = cueW;
    const badgeX = plateX + plateW - badgeW - 5;
    pxRect(ctx, badgeX, plateTopY + 3.5, badgeW, 11, '#D97736');
    ctx.font = '700 8px "Noto Sans Thai", sans-serif';
    ctx.fillStyle = '#FAF6F0';
    ctx.textAlign = 'center';
    ctx.fillText(cueText, badgeX + badgeW / 2, plateTopY + 9.2);
  }

  // Row 2: single concise status line (token+reset / busy task / unavailable reason)
  ctx.font = '500 9px "Noto Sans Thai", sans-serif';
  ctx.fillStyle = detailColor;
  ctx.textAlign = 'left';
  ctx.fillText(detailText, plateX + 7, plateTopY + 22.5, plateW - 14);
  ctx.restore();

  // Advance bottom-to-top cursor strictly above the status plate (5px gap — zero layer overlap)
  stackBottomY = plateTopY - 6;

  // Layer 2 (only if active character is Mina & she has an active bubble/thinking text)
  if (active.id === 'mina' && stackBottomY >= 26) {
    if (state.assistantMood === 'thinking') {
      const dots = '.'.repeat((Math.floor(state.tick / 14) % 3) + 1);
      drawSpeechBubble(ctx, active.x, stackBottomY, `กำลังคิด${dots}`, '#FAF6F0', '#D97736');
    } else if (state.minaBubbleText) {
      const bubbleBorder =
        state.mina.phase === 'walking_to_board' || state.mina.phase === 'pinning'
          ? '#D97736'
          : '#4D7C6F';
      drawSpeechBubble(ctx, active.x, stackBottomY, state.minaBubbleText, '#FAF6F0', bubbleBorder);
    }
  }
}

export { drawPlayer, drawShoweringPlayerSilhouette } from './playerRenderer';


