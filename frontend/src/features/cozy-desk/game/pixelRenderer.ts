import type {
  AssistantMood,
  CameraTransform,
  CharacterId,
  CharacterStatusMap,
  CharacterStatusSnapshot,
  GreenCarState,
  InspectHoverRenderState,
  InteractableObject,
  MinaNpcState,
  PlayerState,
  RoomNotebookRoomId,
  RoomNotebookStatusSummary,
  RovingAssistantNpcState,
  TaskAssistantId,
  TimeOfDay,
} from '../types/game';
import {
  AGY_APPROACH_RADIUS,
  AGY_POS,
  AISTUDIO_APPROACH_RADIUS,
  AISTUDIO_DESK_RECT,
  AISTUDIO_POS,
  CAMERA_BASE_SCALE,
  CENTER_TABLE_RECT,
  CORE_OFFSET_X,
  DIVIDER_COL,
  DOOR_ROW_END,
  DOOR_ROW_START,
  getRoomZone,
  isRoomNotebookInteractableId,
  KITCHEN_DINING_RECT,
  LOT_H,
  LOT_MIN_X,
  LOT_MIN_Y,
  LOT_W,
  MAILBOX_RECT,
  MID_WALL_ROW,
  MINA_APPROACH_RADIUS,
  MINA_POS,
  OFFICE_EAST_WALL_COL,
  ROOM_NOTEBOOK_INTERACTABLE_TO_ROOM,
  TILE,
  VIEW_H,
  VIEW_W,
  WORK_SEAT_POS,
  WORLD_H,
  WORLD_W,
} from './houseMap';
import {
  drawBathroomFurniture,
  drawGlassShowerEnclosure,
  drawKitchenDiningNorthChairs,
  drawKitchenDiningSouthChairBackrests,
  drawKitchenDiningSouthChairSeatPads,
  drawKitchenDiningTable,
  drawKitchenFurniture,
  drawLowerRoomFloors,
  drawLowerRoomWalls,
} from './lowerRoomsRenderer';
import {
  drawBedroomSleepDarkness,
  drawBedroomSleepQuestBadge,
  drawGreenCar,
  drawPorchPlantQuestBadge,
  drawRoadsideMailbox,
  drawRoadsideMailboxNotification,
  drawSouthRoomsFloors,
  drawSouthRoomsForeground,
  drawSouthRoomsFurniture,
  drawSouthRoomsWalls,
  drawSurroundingLawnBase,
  drawWestBedroomFloor,
  drawWestBedroomFurniture,
  drawWestBedroomWalls,
} from './southRoomsRenderer';
import { drawRoomNotebookReminderBadges } from './southBadgesAndMailboxRenderer';

import {
  drawAiStudioProximityZone,
  drawAntigravityProximityZone,
  drawFireplace,
  drawMinaProximityZone,
  drawPendulumClockAnnouncement,
  drawPinboard,
  drawRugs,
  drawWalls,
  drawWoodFloor,
  pxRect,
} from './upperRoomsArchitectureRenderer';
import {
  drawBookshelf,
  drawCenterDriveTable,
  drawChristmasTree,
  drawLivingFurniture,
  drawOfficeFurniture,
  drawPottedPlant,
} from './upperRoomsFurnitureRenderer';
import {
  drawActiveCharacterOverlay,
  drawAiStudioNpc,
  drawAntigravityNpc,
  drawMinaNpc,
  drawPlayer,
  drawShoweringPlayerSilhouette,
} from './characterRenderer';
import { drawAtmosphereLighting } from './atmosphereLightingRenderer';

export interface RenderContextState {
  player: PlayerState;
  mina: MinaNpcState;
  antigravityNpc?: RovingAssistantNpcState;
  aiStudioNpc?: RovingAssistantNpcState;
  deliveryBubble?: { assistantId: TaskAssistantId; text: string } | null;
  greenCar?: GreenCarState;
  extraPinCount: number;
  pinboardGlowTick: number;
  timeOfDay: TimeOfDay;
  assistantMood: AssistantMood;
  minaBubbleText: string | null;
  nearestInteractable: InteractableObject | null;
  showInteractPrompt?: boolean;
  clickTarget: { x: number; y: number; ttl: number } | null;
  tick: number;
  isWorking: boolean;
  isTvOn: boolean;
  isDriveOpen: boolean;
  isAntigravityOpen?: boolean;
  isAiStudioOpen?: boolean;
  isMailboxOpen?: boolean;
  mailboxUnreadCount?: number;
  mailboxFreshArrival?: boolean;
  isSleepLogOpen?: boolean;
  hasLoggedTodaySleep?: boolean;
  todaySleepLabel?: string | null;
  hasWateredPlantsToday?: boolean;
  todayPlantWaterLabel?: string | null;
  plantWateringProgress?: number;
  characterStatuses?: CharacterStatusMap;
  clockAnnouncement?: { title: string; startTimeLabel: string; triggeredAt: number } | null;
  clockCountdown?: { title: string; startTimeLabel: string; hmsLabel: string } | null;
  roomNotebookStatuses?: Partial<Record<RoomNotebookRoomId, RoomNotebookStatusSummary>>;
  camera: CameraTransform;
  inspectHover?: InspectHoverRenderState | null;
  viewW?: number;
  viewH?: number;
  baseScale?: number;
}

function drawInteractableHighlight(
  ctx: CanvasRenderingContext2D,
  item: InteractableObject,
  tick: number,
  suppressFloatingLabel = false
) {
  const pulse = 0.55 + Math.sin(tick * 0.12) * 0.25;
  const isNotebook = isRoomNotebookInteractableId(item.id);
  const pad = isNotebook ? 0 : 2;
  ctx.save();
  ctx.strokeStyle = `rgba(245, 184, 65, ${pulse.toFixed(2)})`;
  ctx.lineWidth = isNotebook ? 1.5 : 2;
  ctx.strokeRect(
    Math.round(item.x) - pad,
    Math.round(item.y) - pad,
    Math.round(item.w) + pad * 2,
    Math.round(item.h) + pad * 2
  );

  if (suppressFloatingLabel) {
    ctx.restore();
    return;
  }

  // Floating [E] prompt tag above non-character furniture objects
  const cx = item.x + item.w / 2;
  const cy = item.id === 'clock' ? item.y - 6 : Math.max(26, item.y - 8);
  const label = `[E] ${item.actionLabel}`;
  ctx.font = '600 11px "Noto Sans Thai", sans-serif';
  const w = Math.ceil(ctx.measureText(label).width) + 14;
  const h = 20;
  let bx = Math.round(cx - w / 2);
  bx = Math.max(10, Math.min(WORLD_W - w - 10, bx));
  const by = Math.round(cy - h);

  pxRect(ctx, bx - 1, by - 1, w + 2, h + 2, '#D97736');
  pxRect(ctx, bx, by, w, h, '#231D19');
  ctx.fillStyle = '#FAF6F0';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, bx + w / 2, by + h / 2 + 0.5);
  ctx.restore();
}

function drawInspectHighlight(
  ctx: CanvasRenderingContext2D,
  inspect: InspectHoverRenderState,
  tick: number
) {
  const { object, progress, revealed } = inspect;
  if (!revealed && progress <= 0) return;

  const rx = Math.round(object.x) - 1;
  const ry = Math.round(object.y) - 1;
  const rw = Math.round(object.w) + 2;
  const rh = Math.round(object.h) + 2;

  ctx.save();
  if (revealed) {
    const pulse = 0.78 + Math.sin(tick * 0.14) * 0.16;
    ctx.fillStyle = 'rgba(153, 226, 208, 0.13)';
    ctx.fillRect(rx, ry, rw, rh);
    ctx.strokeStyle = `rgba(153, 226, 208, ${pulse.toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
  } else {
    const alpha = 0.25 + progress * 0.45;
    ctx.fillStyle = `rgba(153, 226, 208, ${(0.04 + progress * 0.06).toFixed(3)})`;
    ctx.fillRect(rx, ry, rw, rh);
    ctx.setLineDash([3, 2]);
    ctx.strokeStyle = `rgba(153, 226, 208, ${alpha.toFixed(2)})`;
    ctx.lineWidth = 1.25;
    ctx.strokeRect(rx + 0.5, ry + 0.5, rw - 1, rh - 1);
  }
  ctx.restore();
}

function drawInspectDwellRing(
  ctx: CanvasRenderingContext2D,
  inspect: InspectHoverRenderState,
  viewW: number,
  viewH: number
) {
  if (inspect.revealed || inspect.progress <= 0) return;

  const cx = Math.max(16, Math.min(viewW - 16, inspect.pointerVx + 15));
  const cy = Math.max(16, Math.min(viewH - 16, inspect.pointerVy + 15));
  const r = 7;
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + Math.PI * 2 * Math.min(1, inspect.progress);

  ctx.save();
  // Subtle dark disc backdrop for contrast against light ceramic tiles
  ctx.beginPath();
  ctx.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(28, 24, 21, 0.76)';
  ctx.fill();

  // Track ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(250, 246, 240, 0.22)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Active fill arc
  ctx.beginPath();
  ctx.arc(cx, cy, r, startAngle, endAngle);
  ctx.strokeStyle = '#99E2D0';
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}


export function renderHouseScene(
  ctx: CanvasRenderingContext2D,
  state: RenderContextState
) {
  const viewW = state.viewW ?? VIEW_W;
  const viewH = state.viewH ?? VIEW_H;
  const baseScale = state.baseScale ?? CAMERA_BASE_SCALE;

  ctx.imageSmoothingEnabled = false;
  // Cozy warm dark architectural backdrop outside neighborhood lot boundaries
  ctx.fillStyle = '#1B1612';
  ctx.fillRect(0, 0, viewW, viewH);

  const scale = state.camera.zoom * baseScale;
  ctx.save();
  ctx.translate(viewW / 2, viewH / 2);
  ctx.scale(scale, scale);
  ctx.translate(-state.camera.x, -state.camera.y);

  // Clean outer frame drop shadow around the full landscaped house lot & street
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(LOT_MIN_X + 6, LOT_MIN_Y + 6, LOT_W, LOT_H);

  // TV turns on visually either when the YouTube modal is open or when the player clicks the remote on the sofa
  const sofaWatchingTv =
    state.player.isSitting &&
    state.player.seat === 'sofa' &&
    state.player.sofaActivity === 'tv_remote' &&
    state.player.sofaActivityElapsed >= 0.85;
  const tvScreenActive = state.isTvOn || sofaWatchingTv;

  // 1. Surrounding Grassy Lawn Base, Interior Floors, Rugs & Assistant Proximity Zones
  drawSurroundingLawnBase(ctx, state.timeOfDay, state.tick);
  drawWestBedroomFloor(ctx);
  ctx.save();
  ctx.translate(CORE_OFFSET_X, 0);
  drawWoodFloor(ctx);
  ctx.restore();
  drawLowerRoomFloors(ctx);
  drawSouthRoomsFloors(ctx, state.timeOfDay, state.tick);
  ctx.save();
  ctx.translate(CORE_OFFSET_X, 0);
  drawRugs(ctx);
  ctx.restore();
  drawMinaProximityZone(ctx, state.player, state.isWorking, state.tick);
  drawAntigravityProximityZone(
    ctx,
    state.player,
    Boolean(state.isAntigravityOpen),
    state.tick
  );
  drawAiStudioProximityZone(
    ctx,
    state.player,
    Boolean(state.isAiStudioOpen),
    state.tick
  );

  // 2. Architectural Walls across all 6 rooms, side yards & front porch
  const isSleepingInBed =
    state.player.isSitting && state.player.seat === 'bedroom_bed';
  const windowSkyTime: TimeOfDay = isSleepingInBed ? 'evening' : state.timeOfDay;
  const isPinboardActive =
    state.mina.phase === 'pinning' || state.pinboardGlowTick > 0;
  const isShowerRunning =
    state.player.isShowering || state.player.showerPrivacyProgress > 0.05;
  ctx.save();
  ctx.translate(CORE_OFFSET_X, 0);
  drawWalls(
    ctx,
    windowSkyTime,
    state.tick,
    state.extraPinCount,
    isPinboardActive,
    Boolean(state.clockAnnouncement)
  );
  ctx.restore();
  drawWestBedroomWalls(ctx, windowSkyTime, state.tick, isSleepingInBed);
  drawLowerRoomWalls(ctx, state.timeOfDay, state.tick, isShowerRunning);
  drawSouthRoomsWalls(ctx, state.timeOfDay, state.tick);

  // 3. Click-to-move waypoint ring
  if (state.clickTarget && state.clickTarget.ttl > 0) {
    const alpha = Math.min(0.85, state.clickTarget.ttl / 25);
    ctx.save();
    ctx.strokeStyle = `rgba(245, 184, 65, ${alpha.toFixed(2)})`;
    ctx.lineWidth = 2;
    const radius = 5 + Math.sin(state.tick * 0.25) * 2;
    ctx.beginPath();
    ctx.arc(state.clickTarget.x, state.clickTarget.y, radius, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 4. Furniture & depth-sorted characters
  drawWestBedroomFurniture(
    ctx,
    state.tick,
    Boolean(state.hasLoggedTodaySleep),
    Boolean(state.isSleepLogOpen),
    isSleepingInBed
  );
  ctx.save();
  ctx.translate(CORE_OFFSET_X, 0);
  drawLivingFurniture(ctx, state.tick, tvScreenActive);
  ctx.restore();
  drawKitchenFurniture(ctx, state.tick);
  drawBathroomFurniture(ctx, state.tick, state.player);
  const isLiftingBarbell = state.player.isSitting && state.player.seat === 'gym_barbell';
  drawSouthRoomsFurniture(
    ctx,
    state.tick,
    Boolean(state.hasWateredPlantsToday),
    state.plantWateringProgress ?? 0,
    isLiftingBarbell
  );

  const minaBehindDesk = state.mina.x > DIVIDER_COL * TILE && state.mina.y < 3.4 * TILE;
  if (minaBehindDesk) {
    drawMinaNpc(ctx, state.mina, state.assistantMood, state.tick);
  }

  ctx.save();
  ctx.translate(CORE_OFFSET_X, 0);
  drawOfficeFurniture(
    ctx,
    state.assistantMood,
    state.mina.phase,
    state.tick,
    state.player.isSitting && state.player.seat === 'workdesk'
  );
  ctx.restore();

  const centerTableSortY = CENTER_TABLE_RECT.y + CENTER_TABLE_RECT.h * 0.55;
  const kitchenDiningNorthChairsSortY = KITCHEN_DINING_RECT.y - 4;
  const kitchenDiningTableSortY = KITCHEN_DINING_RECT.y + KITCHEN_DINING_RECT.h * 0.55;
  const kitchenDiningSouthSeatSortY = KITCHEN_DINING_RECT.y + KITCHEN_DINING_RECT.h - 2;
  const kitchenDiningSouthBackrestSortY = KITCHEN_DINING_RECT.y + KITCHEN_DINING_RECT.h + 14;
  const showerGlassSortY = 18.02 * TILE;
  const porchRailingSortY = 30.88 * TILE;

  const drawList: Array<{ y: number; draw: () => void }> = [
    { y: state.player.y, draw: () => drawPlayer(ctx, state.player, state.tick) },
    {
      y: centerTableSortY,
      draw: () => drawCenterDriveTable(ctx, state.tick, state.isDriveOpen),
    },
    {
      y: kitchenDiningNorthChairsSortY,
      draw: () => drawKitchenDiningNorthChairs(ctx),
    },
    {
      y: kitchenDiningTableSortY,
      draw: () => drawKitchenDiningTable(ctx, state.tick),
    },
    {
      y: kitchenDiningSouthSeatSortY,
      draw: () => drawKitchenDiningSouthChairSeatPads(ctx),
    },
    {
      y: kitchenDiningSouthBackrestSortY,
      draw: () => drawKitchenDiningSouthChairBackrests(ctx),
    },
    {
      y: showerGlassSortY,
      draw: () => drawGlassShowerEnclosure(ctx, state.tick, state.player),
    },
    {
      y: porchRailingSortY,
      draw: () => drawSouthRoomsForeground(ctx, state.tick),
    },
    {
      y: MAILBOX_RECT.y + MAILBOX_RECT.h - 2,
      draw: () =>
        drawRoadsideMailbox(
          ctx,
          state.tick,
          state.mailboxUnreadCount ?? 0,
          Boolean(state.isMailboxOpen),
          Boolean(state.mailboxFreshArrival)
        ),
    },
    {
      y: state.antigravityNpc?.y ?? AGY_POS.y,
      draw: () =>
        drawAntigravityNpc(
          ctx,
          state.player,
          state.tick,
          Boolean(state.isAntigravityOpen),
          state.antigravityNpc
        ),
    },
    {
      y: state.aiStudioNpc?.y ?? AISTUDIO_POS.y,
      draw: () =>
        drawAiStudioNpc(
          ctx,
          state.player,
          state.tick,
          Boolean(state.isAiStudioOpen),
          state.characterStatuses?.ai_studio,
          state.aiStudioNpc
        ),
    },
  ];
  if (!minaBehindDesk) {
    drawList.push({
      y: state.mina.y,
      draw: () => drawMinaNpc(ctx, state.mina, state.assistantMood, state.tick),
    });
  }
  if (state.greenCar) {
    const carSnap = state.greenCar;
    drawList.push({
      y: carSnap.y + 18,
      draw: () => drawGreenCar(ctx, carSnap, state.timeOfDay, state.tick),
    });
  }
  drawList.sort((a, b) => a.y - b.y);
  for (const item of drawList) {
    item.draw();
  }

  // 6. Cozy dynamic lighting
  drawAtmosphereLighting(
    ctx,
    state.timeOfDay,
    state.tick,
    tvScreenActive,
    state.mailboxUnreadCount ?? 0,
    isSleepingInBed
  );

  // 6b. Bedroom-only lights-off dimming + window moonlight + Zzz when sleeping in bed
  if (isSleepingInBed) {
    drawBedroomSleepDarkness(ctx, state.tick);
  }

  // 7. Interactable highlight (suppresses duplicate floating [E] tag for AI characters whose plate includes [E])
  const showInteractPrompt = state.showInteractPrompt !== false;
  const mailboxUnread = state.mailboxUnreadCount ?? 0;
  const isNearMailbox =
    showInteractPrompt &&
    Boolean(state.nearestInteractable) &&
    state.nearestInteractable?.id === 'mailbox' &&
    !state.isWorking &&
    !state.isTvOn;
  const isNearSleepLog =
    showInteractPrompt &&
    Boolean(state.nearestInteractable) &&
    state.nearestInteractable?.id === 'sleep_log' &&
    !state.isWorking &&
    !state.isTvOn;
  const isNearPorchPlants =
    showInteractPrompt &&
    Boolean(state.nearestInteractable) &&
    state.nearestInteractable?.id === 'porch_plants' &&
    !state.isWorking &&
    !state.isTvOn;
  const isNearClock =
    showInteractPrompt &&
    Boolean(state.nearestInteractable) &&
    state.nearestInteractable?.id === 'clock' &&
    !state.isWorking &&
    !state.isTvOn;
  const hasClockPlate = Boolean(state.clockAnnouncement || state.clockCountdown);

  if (state.nearestInteractable && !state.isWorking && !state.isTvOn) {
    const isCharacterStation =
      state.nearestInteractable.id === 'mina_desk' ||
      state.nearestInteractable.id === 'antigravity_desk' ||
      state.nearestInteractable.id === 'ai_studio_desk';
    const suppressLabel = !showInteractPrompt || isCharacterStation || (isNearClock && hasClockPlate);
    const displayItem =
      state.nearestInteractable.id === 'mailbox' && mailboxUnread > 0
        ? {
            ...state.nearestInteractable,
            actionLabel: `เปิดอ่าน Gmail (${mailboxUnread > 99 ? '99+' : mailboxUnread} ใหม่)`,
          }
        : state.nearestInteractable.id === 'sleep_log'
          ? {
              ...state.nearestInteractable,
              actionLabel: state.hasLoggedTodaySleep
                ? state.todaySleepLabel
                  ? `${state.todaySleepLabel} · ดูผล/อัปโหลดเพิ่ม`
                  : 'บันทึกการนอนแล้ว · ดูผล (.json)'
                : 'ยังไม่ได้บันทึกการนอนวันนี้ (อัปโหลด .json)',
            }
          : state.nearestInteractable.id === 'porch_plants'
            ? {
                ...state.nearestInteractable,
                actionLabel: state.hasWateredPlantsToday
                  ? 'รดน้ำแล้ววันนี้ · รดน้ำเพิ่มอีกครั้ง'
                  : 'รดน้ำต้นไม้ทั้ง 5 ต้น (ภารกิจประจำวัน)',
              }
            : isRoomNotebookInteractableId(state.nearestInteractable.id)
              ? (() => {
                  const roomId = ROOM_NOTEBOOK_INTERACTABLE_TO_ROOM[state.nearestInteractable.id];
                  const nbStatus = state.roomNotebookStatuses?.[roomId];
                  const actionLabel =
                    nbStatus && nbStatus.dueCount > 0
                      ? `แจ้งเตือนถึงเวลา ${nbStatus.dueCount} รายการ · เปิดสมุด`
                      : nbStatus && nbStatus.activeCount > 0
                        ? `เปิดสมุดแจ้งเตือน (${nbStatus.activeCount} รายการ)`
                        : state.nearestInteractable.actionLabel;
                  return {
                    ...state.nearestInteractable,
                    actionLabel,
                  };
                })()
              : state.nearestInteractable;
    drawInteractableHighlight(ctx, displayItem, state.tick, suppressLabel);
  }

  // 7b. Roadside Mailbox incoming Gmail notification badge (merges cleanly when player is adjacent)
  drawRoadsideMailboxNotification(
    ctx,
    state.tick,
    mailboxUnread,
    Boolean(state.mailboxFreshArrival),
    isNearMailbox
  );

  // 7c. Master Bedroom Daily Sleep Quest badge (merges cleanly when player is adjacent)
  drawBedroomSleepQuestBadge(
    ctx,
    state.tick,
    Boolean(state.hasLoggedTodaySleep),
    state.todaySleepLabel ?? null,
    isNearSleepLog
  );

  // 7d. Front Porch 5 Potted Plants Daily Watering Quest badge (merges cleanly when player is adjacent)
  drawPorchPlantQuestBadge(
    ctx,
    state.tick,
    Boolean(state.hasWateredPlantsToday),
    state.todayPlantWaterLabel ?? null,
    isNearPorchPlants || (state.plantWateringProgress ?? 0) > 0
  );

  // 7e. Living Room antique grandfather pendulum clock Activity Mode chime / next-activity countdown nameplate
  if (state.clockAnnouncement) {
    drawPendulumClockAnnouncement(
      ctx,
      CORE_OFFSET_X + 6.12 * TILE,
      14,
      state.clockAnnouncement.title,
      state.clockAnnouncement.startTimeLabel,
      state.tick,
      Math.max(0, Date.now() - state.clockAnnouncement.triggeredAt),
      false,
      isNearClock
    );
  } else if (state.clockCountdown) {
    drawPendulumClockAnnouncement(
      ctx,
      CORE_OFFSET_X + 6.12 * TILE,
      14,
      state.clockCountdown.title,
      `อีก ${state.clockCountdown.hmsLabel}`,
      state.tick,
      state.tick * 16.67,
      true,
      isNearClock
    );
  }

  // 7f. Room Reminder Notebook floating badges across the 7 non-bedroom rooms
  drawRoomNotebookReminderBadges(
    ctx,
    state.tick,
    state.roomNotebookStatuses,
    state.nearestInteractable?.id ?? null,
    showInteractPrompt && !state.isWorking && !state.isTvOn
  );

  // 8. Proximity-only, single-character, bottom-to-top non-overlapping overhead status plate & bubble
  drawActiveCharacterOverlay(ctx, state);

  // 9. World-space hover inspect highlight outline
  if (state.inspectHover) {
    drawInspectHighlight(ctx, state.inspectHover, state.tick);
  }

  ctx.restore();

  // 10. Screen-space subtle dwell progress ring near cursor during 2-second hover
  if (state.inspectHover && !state.inspectHover.revealed && state.inspectHover.progress > 0) {
    drawInspectDwellRing(ctx, state.inspectHover, viewW, viewH);
  }
}
