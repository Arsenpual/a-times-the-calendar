import type { GreenCarState, TimeOfDay } from '../types/game';
import {
  BEDROOM_DOOR_ROW_END,
  BEDROOM_DOOR_ROW_START,
  BEDROOM_FLOOR_COL_END,
  BEDROOM_FLOOR_COL_START,
  BEDROOM_FLOOR_ROW_END,
  BEDROOM_FLOOR_ROW_START,
  CORE_OFFSET_X,
  DIVIDER_COL,
  DRIVEWAY_COL_END,
  DRIVEWAY_COL_START,
  FOYER_FLOOR_ROW_END,
  FOYER_FLOOR_ROW_START,
  FOYER_KITCHEN_DOOR_COL_END,
  FOYER_KITCHEN_DOOR_COL_START,
  FOYER_SOUTH_WALL_ROW,
  FRONT_DOOR_COL_END,
  FRONT_DOOR_COL_START,
  GARAGE_BAY_OPENING_ROW,
  GARAGE_DOOR_ROW_END,
  GARAGE_DOOR_ROW_START,
  GARAGE_FLOOR_COL_END,
  GARAGE_FLOOR_COL_START,
  GARAGE_FLOOR_ROW_END,
  GARAGE_FLOOR_ROW_START,
  GARAGE_NORTH_WALL_ROW,
  GREEN_CAR_L,
  GREEN_CAR_W,
  GYM_DOOR_COL_END,
  GYM_DOOR_COL_START,
  GYM_FLOOR_COL_END,
  GYM_FLOOR_COL_START,
  GYM_FLOOR_ROW_END,
  GYM_FLOOR_ROW_START,
  LOT_H,
  LOT_MIN_X,
  LOT_MIN_Y,
  LOT_W,
  LOWER_EAST_WALL_COL,
  PORCH_PLANTER_RECT,
  SIDEWALK_OUTER_MAX_X,
  SIDEWALK_OUTER_MIN_X,
  SIDEWALK_OUTER_MIN_Y,
  SIDEWALK_ROW_START,
  TILE,
  WEST_DIVIDER_COL,
} from './houseMap';

import { drawGardenShrub, drawGardenTree, pxRect } from './westBedroomRenderer';
import { drawRoomNotebook } from './upperRoomsFurnitureRenderer';
import { drawHomeGymFurniture } from './southGymFurnitureRenderer';

function drawGreenCarSprite(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  car: GreenCarState,
  timeOfDay: TimeOfDay,
  tick: number
) {
  const w = GREEN_CAR_W; // 56
  const h = GREEN_CAR_L; // 104
  const hw = w / 2; // 28
  const hl = h / 2; // 52

  const bodyDark = '#2E5955';
  const bodyMain = '#447E78';
  const bodySheen = '#63A39C';
  const roofMain = '#589690';
  const roofInner = '#6FB0A9';

  ctx.save();
  ctx.translate(Math.round(cx), Math.round(cy));
  // Local +Y is rear (down), -Y is front nose (up), matching angle = -Math.PI/2 facing north
  ctx.rotate(car.angle + Math.PI / 2);

  // 1. Warm headlight beams projecting ahead when driving or in evening
  if (car.isDriving || timeOfDay === 'evening') {
    const beamAlpha = timeOfDay === 'evening' ? 0.3 : 0.16;
    const beamLen = timeOfDay === 'evening' ? 92 : 68;
    const grad = ctx.createLinearGradient(0, -hl, 0, -hl - beamLen);
    grad.addColorStop(0, `rgba(254, 243, 199, ${beamAlpha})`);
    grad.addColorStop(1, 'rgba(254, 243, 199, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-hw + 9, -hl + 2);
    ctx.lineTo(hw - 9, -hl + 2);
    ctx.lineTo(hw + 22, -hl - beamLen);
    ctx.lineTo(-hw - 22, -hl - beamLen);
    ctx.closePath();
    ctx.fill();
  }

  // 2. Subtle exhaust puffs behind rear tailpipe while moving
  if (car.isDriving && Math.abs(car.speed) > 18) {
    const puffPhase = (tick * 0.18) % 1;
    const puffY = hl + 4 + puffPhase * 12;
    const puffAlpha = (1 - puffPhase) * 0.34;
    ctx.fillStyle = `rgba(226, 232, 240, ${puffAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-12 + Math.sin(tick * 0.25) * 2, puffY, 3 + puffPhase * 3.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Soft undercarriage shadow
  pxRect(ctx, -hw + 2, -hl + 4, w - 2, h - 2, 'rgba(18, 22, 28, 0.34)');

  // 4. Four rubber tires (front two turn visibly with steerAngle!)
  const drawWheel = (wx: number, wy: number, steer: number) => {
    ctx.save();
    ctx.translate(wx, wy);
    if (steer !== 0) {
      ctx.rotate(steer);
    }
    pxRect(ctx, -3, -9, 6, 18, '#171A21');
    pxRect(ctx, -2, -7, 4, 14, '#272C36');
    ctx.restore();
  };
  drawWheel(-hw + 2, -hl + 22, car.steerAngle); // Front-left
  drawWheel(hw - 2, -hl + 22, car.steerAngle); // Front-right
  drawWheel(-hw + 2, hl - 22, 0); // Rear-left
  drawWheel(hw - 2, hl - 22, 0); // Rear-right

  // 5. Side wing mirrors
  pxRect(ctx, -hw - 2, -hl + 30, 5, 6, bodyDark);
  pxRect(ctx, hw - 3, -hl + 30, 5, 6, bodyDark);

  // 6. Main painted sage-teal compact hatchback body
  pxRect(ctx, -hw + 3, -hl + 2, w - 6, h - 4, bodyDark);
  pxRect(ctx, -hw + 6, -hl + 5, w - 12, h - 10, bodyMain);

  // Sleek sculpted hood & highlight creases
  pxRect(ctx, -hw + 9, -hl + 7, w - 18, 20, bodySheen);
  pxRect(ctx, -hw + 13, -hl + 9, 2, 15, bodyMain);
  pxRect(ctx, hw - 15, -hl + 9, 2, 15, bodyMain);

  // Front & rear bumpers
  pxRect(ctx, -hw + 8, -hl, w - 16, 4, '#242A32');
  pxRect(ctx, -hw + 8, hl - 4, w - 16, 4, '#242A32');

  // Front headlights
  const headColor = car.isDriving || timeOfDay === 'evening' ? '#FFFBEB' : '#FEF08A';
  pxRect(ctx, -hw + 7, -hl + 2, 10, 5, headColor);
  pxRect(ctx, hw - 17, -hl + 2, 10, 5, headColor);

  // Rear taillights + active brake light glow + white reverse lamps
  const tailColor = car.braking ? '#FF3B3B' : '#EF4444';
  pxRect(ctx, -hw + 7, hl - 7, 10, 5, tailColor);
  pxRect(ctx, hw - 17, hl - 7, 10, 5, tailColor);
  if (car.braking) {
    pxRect(ctx, -hw + 5, hl - 3, 14, 5, 'rgba(248, 113, 113, 0.45)');
    pxRect(ctx, hw - 19, hl - 3, 14, 5, 'rgba(248, 113, 113, 0.45)');
  }
  if (car.reversing) {
    pxRect(ctx, -hw + 16, hl - 6, 5, 3, '#F8FAFC');
    pxRect(ctx, hw - 21, hl - 6, 5, 3, '#F8FAFC');
    pxRect(ctx, -hw + 14, hl - 2, 9, 5, 'rgba(248, 250, 252, 0.38)');
    pxRect(ctx, hw - 23, hl - 2, 9, 5, 'rgba(248, 250, 252, 0.38)');
  }

  // Rear license plate
  pxRect(ctx, -6, hl - 5, 12, 3, '#F1F5F9');

  // 7. Front windshield (with cozy driver silhouette visible when driving!)
  pxRect(ctx, -hw + 8, -hl + 26, w - 16, 16, '#223445');
  pxRect(ctx, -hw + 10, -hl + 28, w - 20, 4, 'rgba(186, 230, 253, 0.42)');
  if (car.isDriving) {
    // Cozy driver visible through windshield (right-hand drive / driver seat silhouette)
    pxRect(ctx, 2, -hl + 31, 9, 8, '#6A7B53'); // Olive sweater shoulders
    pxRect(ctx, 3, -hl + 29, 7, 7, '#5A3724'); // Driver head/hair
    pxRect(ctx, 4, -hl + 29, 5, 3, '#6A422B'); // Hair highlight
  }

  // 8. Cabin roof panel
  const roofH = h - 72; // 32px
  pxRect(ctx, -hw + 9, -hl + 42, w - 18, roofH, roofMain);
  pxRect(ctx, -hw + 13, -hl + 46, w - 26, roofH - 8, roofInner);

  // 9. Rear hatchback glass
  const rearWinY = -hl + 42 + roofH;
  pxRect(ctx, -hw + 10, rearWinY, w - 20, 12, '#223445');
  pxRect(ctx, -hw + 13, rearWinY + 2, w - 26, 3, 'rgba(186, 230, 253, 0.32)');

  // 10. Friendly visual horn ripple arcs in front of hood when honking (H)
  if (car.hornTick > 0) {
    const progress = 1 - car.hornTick / 18;
    const r = 10 + progress * 16;
    const alpha = (1 - progress) * 0.85;
    ctx.strokeStyle = `rgba(253, 224, 71, ${alpha.toFixed(2)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -hl - 4, r, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Renders the drivable left sage-teal family hatchback clipped cleanly to the
 * neighborhood ring-road lot boundaries.
 */
export function drawGreenCar(
  ctx: CanvasRenderingContext2D,
  car: GreenCarState,
  timeOfDay: TimeOfDay,
  tick: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(LOT_MIN_X, LOT_MIN_Y, LOT_W, LOT_H);
  ctx.clip();

  drawGreenCarSprite(ctx, car.x, car.y, car, timeOfDay, tick);

  ctx.restore();
}

export function drawSouthRoomsFurniture(
  ctx: CanvasRenderingContext2D,
  tick: number,
  hasWateredPlantsToday = false,
  plantWateringProgress = 0,
  isLiftingBarbell = false,
  isGymSpeakerPlaying = false
) {
  // =========================================================================
  // ENTRYWAY / FOYER FURNITURE (cols 10..18, rows 24..27)
  // =========================================================================

  // 1. North-East Walnut Entryway Console Table (cols 14.55..16.8, rows 23.95..24.9)
  const ctxX = Math.round(5.55 * TILE + CORE_OFFSET_X);
  const ctxY = Math.round(23.95 * TILE);
  const ctxW = Math.round(2.25 * TILE);
  const ctxH = Math.round(0.95 * TILE);
  pxRect(ctx, ctxX + 2, ctxY + ctxH - 1, ctxW - 4, 5, 'rgba(28, 20, 15, 0.24)');
  pxRect(ctx, ctxX, ctxY, ctxW, ctxH, '#513320');
  pxRect(ctx, ctxX + 2, ctxY + 2, ctxW - 4, ctxH - 9, '#8E5F3D');
  pxRect(ctx, ctxX + 3, ctxY + 3, ctxW - 6, 2, '#AA7752');
  pxRect(ctx, ctxX + 4, ctxY + ctxH - 7, 30, 5, '#734B2E');
  pxRect(ctx, ctxX + 38, ctxY + ctxH - 7, 30, 5, '#734B2E');
  pxRect(ctx, ctxX + 17, ctxY + ctxH - 5, 4, 2, '#E8C57B');
  pxRect(ctx, ctxX + 51, ctxY + ctxH - 5, 4, 2, '#E8C57B');
  pxRect(ctx, ctxX + 7, ctxY + 8, 9, 10, '#C98A63');
  pxRect(ctx, ctxX + 5, ctxY + 1, 13, 8, '#FAF2DF');
  pxRect(ctx, ctxX + 7, ctxY + 2, 9, 5, '#FFF5C4');
  pxRect(ctx, ctxX + 20, ctxY + 8, 11, 9, '#D8CFC2');
  pxRect(ctx, ctxX + 22, ctxY + 10, 7, 5, '#EDE6DA');
  pxRect(ctx, ctxX + 24, ctxY + 11, 4, 2, '#E8C57B');
  // Entryway notebook resting on walnut console table
  drawRoomNotebook(ctx, ctxX + 35, ctxY + 7, {
    coverDark: '#881337',
    coverMain: '#BE123C',
    coverLight: '#E11D48',
    ribbon: '#FDE68A',
  });
  pxRect(ctx, ctxX + 57, ctxY + 6, 10, 11, '#5F8476');
  pxRect(ctx, ctxX + 59, ctxY - 2, 2, 9, '#E4CFA9');
  pxRect(ctx, ctxX + 63, ctxY - 1, 2, 8, '#D7BA8B');

  // 2. West Cushioned Wooden Shoe Bench & Shoe Rack (cols 10.1..11.25, rows 25.35..27.65)
  const sbX = Math.round(1.1 * TILE + CORE_OFFSET_X);
  const sbY = Math.round(25.35 * TILE);
  const sbW = Math.round(1.15 * TILE);
  const sbH = Math.round(2.3 * TILE);
  pxRect(ctx, sbX + 2, sbY + sbH - 1, sbW - 2, 5, 'rgba(28, 20, 15, 0.24)');
  pxRect(ctx, sbX, sbY, sbW, sbH, '#5A3A24');
  pxRect(ctx, sbX + 2, sbY + 2, sbW - 4, sbH - 4, '#8A5E3E');
  pxRect(ctx, sbX + 4, sbY + 5, sbW - 10, sbH - 10, '#E3D7C4');
  pxRect(ctx, sbX + 6, sbY + 7, sbW - 14, sbH - 14, '#EFE6D8');
  for (let ty = sbY + 16; ty < sbY + sbH - 12; ty += 16) {
    pxRect(ctx, sbX + 14, ty, 3, 3, '#C7B79F');
  }
  pxRect(ctx, sbX + sbW - 7, sbY + 10, 6, 9, '#C96F53');
  pxRect(ctx, sbX + sbW - 7, sbY + 24, 6, 9, '#5E8A78');
  pxRect(ctx, sbX + sbW - 7, sbY + 42, 6, 9, '#4B6584');
  pxRect(ctx, sbX + sbW - 7, sbY + 56, 6, 9, '#D4A359');

  // 3. South-East Standing Wooden Coat Rack & Ceramic Umbrella Stand (cols 16.45..18.3, rows 26.85..27.75)
  const crX = Math.round(7.45 * TILE + CORE_OFFSET_X);
  const crY = Math.round(26.85 * TILE);
  pxRect(ctx, crX + 2, crY + 22, 20, 5, 'rgba(28, 20, 15, 0.22)');
  pxRect(ctx, crX + 2, crY + 4, 20, 20, '#3C5B6E');
  pxRect(ctx, crX + 4, crY + 6, 16, 16, '#50778F');
  pxRect(ctx, crX + 5, crY + 8, 14, 3, '#D8CFC2');
  pxRect(ctx, crX + 6, crY - 6, 3, 13, '#C85A3F');
  pxRect(ctx, crX + 6, crY - 8, 5, 2, '#6E4528');
  pxRect(ctx, crX + 12, crY - 4, 3, 11, '#E9C46A');
  pxRect(ctx, crX + 16, crY - 5, 3, 12, '#5E9C74');

  const csX = crX + 34;
  pxRect(ctx, csX + 2, crY + 21, 18, 5, 'rgba(28, 20, 15, 0.24)');
  pxRect(ctx, csX + 4, crY + 17, 14, 5, '#593A24');
  pxRect(ctx, csX + 9, crY - 12, 4, 32, '#7C5133');
  pxRect(ctx, csX + 4, crY - 9, 14, 3, '#593A24');
  pxRect(ctx, csX + 3, crY - 6, 8, 14, '#D9B68C');
  pxRect(ctx, csX + 12, crY - 7, 7, 11, '#68829E');

  // =========================================================================
  // FRONT PORCH FURNITURE (cols 10..18, rows 29..30 — non-interactable)
  // =========================================================================

  // 4. West Porch Woven Wicker Armchair & Side Table
  const pcX = Math.round(1.25 * TILE + CORE_OFFSET_X);
  const pcY = Math.round(29.18 * TILE);
  pxRect(ctx, pcX + 2, pcY + 34, 42, 6, 'rgba(24, 16, 10, 0.24)');
  pxRect(ctx, pcX, pcY + 2, 28, 34, '#6E4B2E');
  pxRect(ctx, pcX + 2, pcY + 4, 24, 30, '#A6794F');
  pxRect(ctx, pcX + 4, pcY + 4, 20, 7, '#8A603B');
  pxRect(ctx, pcX + 5, pcY + 12, 18, 18, '#FAF2E4');
  pxRect(ctx, pcX + 7, pcY + 14, 14, 14, '#E8DAC4');
  pxRect(ctx, pcX + 7, pcY + 11, 10, 7, '#C86D51');
  pxRect(ctx, pcX + 9, pcY + 13, 6, 3, '#E9C46A');
  pxRect(ctx, pcX + 32, pcY + 14, 16, 16, '#5D3C24');
  pxRect(ctx, pcX + 34, pcY + 16, 12, 12, '#9A6C48');
  pxRect(ctx, pcX + 38, pcY + 18, 5, 6, '#D97736');
  pxRect(ctx, pcX + 39, pcY + 16, 2, 3, '#FAF6F0');

  // 5. East Porch 5 Blooming Terracotta Potted Plants (interactive daily watering quest)
  const plX = PORCH_PLANTER_RECT.x;
  const plY = PORCH_PLANTER_RECT.y;
  const flowerSway = hasWateredPlantsToday ? Math.floor(tick / 18) % 2 : Math.floor(tick / 42) % 2;
  pxRect(ctx, plX + 2, plY + 23, 64, 5, 'rgba(24, 16, 10, 0.24)');
  // Terracotta planter box
  pxRect(ctx, plX, plY + 6, 66, 20, '#8A462B');
  pxRect(ctx, plX + 2, plY + 8, 62, 16, '#C26A46');
  // Soil color reflects hydration: rich dark moist earth when watered, dry dusty tan when thirsty
  pxRect(
    ctx,
    plX + 4,
    plY + 10,
    58,
    10,
    hasWateredPlantsToday || plantWateringProgress > 0 ? '#3A2315' : '#735139'
  );
  if (hasWateredPlantsToday) {
    // Subtle dark moisture sheen on hydrated potting soil
    pxRect(ctx, plX + 7, plY + 12, 18, 2, '#2B190E');
    pxRect(ctx, plX + 36, plY + 14, 20, 2, '#2B190E');
  }

  for (let i = 0; i < 5; i++) {
    const fx = plX + 6 + i * 11;
    const isFreshlyHit =
      plantWateringProgress > 0 && plantWateringProgress >= i * 0.16;
    const isHydrated = hasWateredPlantsToday || isFreshlyHit;
    const droopY = isHydrated ? 0 : 1;

    const leafDark = isHydrated
      ? i % 2 === 0
        ? '#2E7D4E'
        : '#3E945F'
      : i % 2 === 0
        ? '#5F7A52'
        : '#6F8B60';
    const leafLight = isHydrated ? '#6CC989' : '#8BA67B';

    pxRect(ctx, fx, plY + 3 + droopY, 10, 12 - droopY, leafDark);
    pxRect(ctx, fx + 2, plY + 1 + droopY, 6, 6, leafLight);

    const blossomColor = isHydrated
      ? i === 0 || i === 3
        ? '#F472B6'
        : i === 1 || i === 4
          ? '#FDE047'
          : '#FB923C'
      : i === 0 || i === 3
        ? '#D989AE'
        : i === 1 || i === 4
          ? '#DFCA74'
          : '#DC9A6B';
    pxRect(
      ctx,
      fx + 3 + (i % 2 === 0 ? flowerSway : 0),
      plY + 2 + droopY,
      4,
      4,
      blossomColor
    );

    // Occasional shimmering dewdrop glint on freshly watered leaves
    if (isHydrated && (Math.floor(tick / 16) + i * 3) % 7 === 0) {
      pxRect(ctx, fx + 1, plY + 5, 2, 2, '#BAE6FD');
      pxRect(ctx, fx + 2, plY + 5, 1, 1, '#FFFFFF');
    }
  }

  // Active watering can + sparkling water droplets sweeping across all 5 plants
  if (plantWateringProgress > 0 && plantWateringProgress < 1) {
    const sweepX = plX + 6 + plantWateringProgress * 46;
    const canBob = Math.round(Math.sin(tick * 0.45) * 1.5);
    const canX = Math.round(sweepX + 8);
    const canY = Math.round(plY - 19 + canBob);

    // Cute tilted pixel watering can (sage-sky enamel + brass rose spout)
    pxRect(ctx, canX + 4, canY + 4, 11, 8, '#0E7490');
    pxRect(ctx, canX + 5, canY + 5, 9, 6, '#22D3EE');
    pxRect(ctx, canX + 6, canY + 5, 7, 2, '#A5F3FC');
    // Curved rear handle
    pxRect(ctx, canX + 14, canY + 3, 3, 2, '#0E7490');
    pxRect(ctx, canX + 16, canY + 5, 2, 5, '#0E7490');
    pxRect(ctx, canX + 14, canY + 9, 3, 2, '#0E7490');
    // Angled pouring spout pointing down-left toward the blossoms
    pxRect(ctx, canX + 1, canY + 7, 4, 2, '#0E7490');
    pxRect(ctx, canX - 2, canY + 9, 4, 2, '#155E75');
    pxRect(ctx, canX - 4, canY + 10, 3, 3, '#EAB308'); // Brass sprinkler rose

    // Animated falling water droplets & blossom splash sparkles
    for (let d = 0; d < 6; d++) {
      const dropPhase = ((tick * 0.28 + d * 0.31) % 1);
      const dx = Math.round(canX - 4 - d * 1.4 + Math.sin(tick * 0.4 + d) * 1.2);
      const dy = Math.round(canY + 12 + dropPhase * 16);
      pxRect(ctx, dx, dy, 2, 3, d % 2 === 0 ? '#7DD3FC' : '#BAE6FD');
      if (dropPhase > 0.78) {
        pxRect(ctx, dx - 2, dy + 1, 1, 1, '#FFFFFF');
        pxRect(ctx, dx + 3, dy + 1, 1, 1, '#E0F2FE');
      }
    }
  }

  // =========================================================================
  // 6. ATTACHED 2-CAR GARAGE WORKSHOP & TWO PARKED FAMILY CARS (cols 20..31, rows 22..29)
  // =========================================================================

  // 6a. Garage Heavy Timber Workbench (cols 22.3..25.4, rows 22.0..22.85)
  const wbX = Math.round(22.3 * TILE);
  const wbY = Math.round(22.0 * TILE);
  const wbW = Math.round(3.1 * TILE);
  const wbH = Math.round(0.85 * TILE);
  pxRect(ctx, wbX + 2, wbY + wbH - 1, wbW - 4, 5, 'rgba(24, 28, 34, 0.24)');
  pxRect(ctx, wbX, wbY, wbW, wbH, '#4E311D');
  pxRect(ctx, wbX + 3, wbY + 2, wbW - 6, wbH - 8, '#A6784E'); // Butcher-block wood benchtop
  pxRect(ctx, wbX + 4, wbY + 3, wbW - 8, 2, '#C2956A');
  pxRect(ctx, wbX + 4, wbY + wbH - 6, wbW - 8, 4, '#3B424C'); // Steel frame shelf
  // Bench vise, red toolbox, Garage notebook & cordless drill on benchtop
  pxRect(ctx, wbX + 8, wbY + 7, 10, 9, '#334155');
  pxRect(ctx, wbX + 10, wbY + 9, 6, 4, '#94A3B8');
  pxRect(ctx, wbX + 22, wbY + 6, 22, 12, '#B91C1C');
  pxRect(ctx, wbX + 24, wbY + 8, 18, 8, '#DC2626');
  pxRect(ctx, wbX + 29, wbY + 5, 8, 3, '#E2E8F0'); // Toolbox handle
  drawRoomNotebook(ctx, wbX + 49, wbY + 6, {
    coverDark: '#1E293B',
    coverMain: '#475569',
    coverLight: '#64748B',
    ribbon: '#F59E0B',
  });
  pxRect(ctx, wbX + 72, wbY + 8, 12, 8, '#EAB308'); // Cordless drill
  pxRect(ctx, wbX + 84, wbY + 10, 6, 3, '#475569');

  // 6b. Rolling Red Mechanic Tool Chest (cols 25.8..27.2, rows 22.0..22.85)
  const tcX = Math.round(25.8 * TILE);
  const tcY = Math.round(22.0 * TILE);
  const tcW = Math.round(1.4 * TILE);
  const tcH = Math.round(0.85 * TILE);
  pxRect(ctx, tcX + 2, tcY + tcH - 1, tcW - 4, 5, 'rgba(24, 28, 34, 0.26)');
  pxRect(ctx, tcX, tcY, tcW, tcH, '#7F1D1D');
  pxRect(ctx, tcX + 2, tcY + 2, tcW - 4, tcH - 6, '#DC2626');
  pxRect(ctx, tcX + 4, tcY + 4, tcW - 8, 8, '#262930'); // Rubber top mat
  pxRect(ctx, tcX + 4, tcY + 15, tcW - 8, 3, '#991B1B');
  pxRect(ctx, tcX + 12, tcY + 16, tcW - 24, 1, '#E2E8F0'); // Chrome drawer pull
  pxRect(ctx, tcX + 4, tcY + 20, tcW - 8, 3, '#991B1B');
  pxRect(ctx, tcX + 12, tcY + 21, tcW - 24, 1, '#E2E8F0');

  // 6c. Relocated Heavy-Duty Metal Storage Shelving Rack along Garage East Wall (cols 30.85..31.8, rows 24.85..27.4)
  //     (Moved clear of the new Home Gym <-> 2-Car Garage connecting archway at cols 28..29!)
  const shX = Math.round(30.85 * TILE);
  const shY = Math.round(24.85 * TILE);
  const shW = Math.round(0.95 * TILE);
  const shH = Math.round(2.55 * TILE);
  pxRect(ctx, shX - 2, shY + 2, shW + 2, shH, 'rgba(24, 28, 34, 0.22)');
  pxRect(ctx, shX, shY, shW, shH, '#334155');
  pxRect(ctx, shX + 2, shY + 2, shW - 4, shH - 4, '#475569');
  // Vertically arranged plastic storage totes & paint cans along the east rack
  pxRect(ctx, shX + 5, shY + 5, 19, 20, '#1D4ED8');
  pxRect(ctx, shX + 7, shY + 7, 15, 16, '#3B82F6');
  pxRect(ctx, shX + 5, shY + 29, 19, 20, '#B45309');
  pxRect(ctx, shX + 7, shY + 31, 15, 16, '#F59E0B');
  pxRect(ctx, shX + 6, shY + 53, 17, 11, '#CBD5E1');
  pxRect(ctx, shX + 6, shY + 67, 17, 10, '#5E9C74');

  // 6d. North-East Upright Family Bicycle & Spare Tire Rack (cols 30.7..31.85, rows 22.1..24.3)
  const bkX = Math.round(30.75 * TILE);
  const bkY = Math.round(22.15 * TILE);
  // Stacked rubber spare tires
  pxRect(ctx, bkX + 4, bkY + 2, 24, 24, '#1E2228');
  pxRect(ctx, bkX + 7, bkY + 5, 18, 18, '#333A45');
  pxRect(ctx, bkX + 11, bkY + 9, 10, 10, '#94A3B8');
  // Parked teal commuter bicycle along east wall
  pxRect(ctx, bkX + 10, bkY + 32, 6, 16, '#1E2228'); // Front wheel
  pxRect(ctx, bkX + 10, bkY + 52, 6, 16, '#1E2228'); // Rear wheel
  pxRect(ctx, bkX + 12, bkY + 38, 3, 22, '#0EA5E9'); // Frame bar
  pxRect(ctx, bkX + 6, bkY + 36, 15, 3, '#475569'); // Handlebars
  pxRect(ctx, bkX + 10, bkY + 51, 6, 4, '#5C3A22'); // Leather saddle

  // 6e. Garage bays:
  // - Bay 1 (Left Bay): Drivable Sage-Teal Compact Hatchback (rendered dynamically via drawGreenCar)
  // - Bay 2 (Right Bay): Intentionally empty with yellow stall lines (the red car is currently out!)

  // =========================================================================
  // 7. HOME GYM / FITNESS STUDIO EQUIPMENT (cols 20..31, rows 14..19)
  // =========================================================================
  drawHomeGymFurniture(ctx, tick, isLiftingBarbell, isGymSpeakerPlaying);
}

/**
 * Draws the Front Porch south wooden railings, family mailbox, 2-Car Garage overhead
 * rolled-up sectional bay lintel, and cast-iron streetlamps for crisp depth layering.
 */
export function drawSouthRoomsForeground(ctx: CanvasRenderingContext2D, tick = 0) {
  const railY = Math.round(30.78 * TILE);

  const drawRailingSpan = (startCol: number, endCol: number) => {
    const rx = startCol * TILE;
    const rw = (endCol - startCol + 1) * TILE;
    pxRect(ctx, rx, railY + 11, rw, 4, 'rgba(20, 14, 8, 0.25)');
    for (let bx = rx + 6; bx < rx + rw - 4; bx += 9) {
      pxRect(ctx, bx, railY + 3, 4, 10, '#D9CBB7');
      pxRect(ctx, bx + 1, railY + 3, 1, 10, '#F5EFE6');
    }
    pxRect(ctx, rx, railY + 10, rw, 3, '#6B462B');
    pxRect(ctx, rx, railY, rw, 5, '#593821');
    pxRect(ctx, rx + 1, railY + 1, rw - 2, 2, '#8F603D');
    pxRect(ctx, rx - 1, railY - 4, 8, 18, '#4E311D');
    pxRect(ctx, rx, railY - 3, 6, 15, '#7A5032');
    pxRect(ctx, rx - 2, railY - 5, 10, 3, '#9E6B46');

    pxRect(ctx, rx + rw - 7, railY - 4, 8, 18, '#4E311D');
    pxRect(ctx, rx + rw - 6, railY - 3, 6, 15, '#7A5032');
    pxRect(ctx, rx + rw - 8, railY - 5, 10, 3, '#9E6B46');
  };

  // Left porch railing (cols 10..12) and right porch railing (cols 16..18), leaving cols 13..15 stone steps open
  drawRailingSpan(WEST_DIVIDER_COL + 1, FRONT_DOOR_COL_START - 1);
  drawRailingSpan(FRONT_DOOR_COL_END + 1, LOWER_EAST_WALL_COL - 1);

  // 2-Car Garage Wide Overhead Open Sectional Door Lintel Header (cols 20.85..31.15, row 30.0)
  const bayX = Math.round(20.85 * TILE);
  const bayW = Math.round(10.3 * TILE);
  const bayY = GARAGE_BAY_OPENING_ROW * TILE;
  pxRect(ctx, bayX, bayY, bayW, 11, '#3B281E');
  pxRect(ctx, bayX + 2, bayY + 2, bayW - 4, 7, '#EAE4DA'); // Rolled-up white sectional door bottom slat
  pxRect(ctx, bayX + 2, bayY + 6, bayW - 4, 1, '#C5BEB2');
  pxRect(ctx, bayX + Math.floor(bayW / 2) - 2, bayY + 1, 4, 9, '#948B7F'); // Double-bay center track seam

  // Classic Warm Cast-Iron Neighborhood Streetlamps lining all 4 perimeter sidewalks
  const lampPulse = Math.floor(tick / 18) % 2 === 0 ? '#FFF3BE' : '#FDE68A';
  const drawStreetLamp = (lx: number, baseY: number) => {
    pxRect(ctx, lx - 5, baseY - 2, 10, 6, '#262930');
    pxRect(ctx, lx - 2, baseY - 42, 4, 41, '#313640');
    pxRect(ctx, lx - 1, baseY - 42, 1, 41, '#525A68');
    pxRect(ctx, lx - 6, baseY - 52, 12, 11, '#262930');
    pxRect(ctx, lx - 4, baseY - 50, 8, 7, lampPulse);
    pxRect(ctx, lx - 2, baseY - 49, 4, 5, '#FFFBEB');
    pxRect(ctx, lx - 7, baseY - 54, 14, 3, '#1F2228');
    pxRect(ctx, lx - 2, baseY - 56, 4, 2, '#3B414D');
  };
  const southLampY = Math.round((SIDEWALK_ROW_START - 0.15) * TILE);
  for (const lampCol of [-3.1, 4.8, 11.4, 17.6, 31.95, 35.85]) {
    drawStreetLamp(Math.round(lampCol * TILE), southLampY);
  }
  const northLampY = SIDEWALK_OUTER_MIN_Y + 26;
  for (const lampCol of [-2.5, 7.5, 16.5, 25.5, 34.5]) {
    drawStreetLamp(Math.round(lampCol * TILE), northLampY);
  }
  for (const lampRow of [2.5, 14.5, 26.5]) {
    const ly = Math.round(lampRow * TILE);
    drawStreetLamp(SIDEWALK_OUTER_MIN_X + 26, ly);
    drawStreetLamp(SIDEWALK_OUTER_MAX_X - 26, ly);
  }
}

export {
  drawBedroomSleepDarkness,
  drawBedroomSleepQuestBadge,
  drawPorchPlantQuestBadge,
  drawRoadsideMailbox,
  drawRoadsideMailboxNotification,
} from './southBadgesAndMailboxRenderer';
