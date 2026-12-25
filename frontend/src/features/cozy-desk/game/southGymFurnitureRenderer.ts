import { GYM_SPEAKER_RECT, TILE } from './houseMap';
import { pxRect } from './westBedroomRenderer';
import { drawRoomNotebook } from './upperRoomsFurnitureRenderer';

/**
 * Renders the Home Gym / Fitness Studio equipment (cols 20..31, rows 14..19):
 * power squat rack, weight bench, dumbbell/kettlebell rack, treadmill, spin bike,
 * rowing machine, hydration station, swiss ball, and Hi-Fi YouTube Music speaker.
 */
export function drawHomeGymFurniture(
  ctx: CanvasRenderingContext2D,
  tick: number,
  isLiftingBarbell = false,
  isGymSpeakerPlaying = false
) {
  // 7a. Heavy-Duty Power Squat Rack & Loaded Olympic Barbell (NW corner: cols 20.25..22.25, rows 14.05..15.5)
  const srX = Math.round(20.25 * TILE);
  const srY = Math.round(14.05 * TILE);
  const srW = Math.round(2.0 * TILE);
  const srH = Math.round(1.45 * TILE);
  pxRect(ctx, srX + 2, srY + srH - 2, srW - 4, 5, 'rgba(14, 18, 22, 0.3)');
  // Base steel rails & 4 corner matte-charcoal upright posts
  pxRect(ctx, srX + 4, srY + 4, 5, srH - 6, '#1E232A');
  pxRect(ctx, srX + srW - 9, srY + 4, 5, srH - 6, '#1E232A');
  pxRect(ctx, srX + 4, srY + 2, srW - 8, 5, '#2A313C'); // Top pull-up crossbeam
  pxRect(ctx, srX + 6, srY + 3, srW - 12, 2, '#475569');
  // Safety spotter arms extending forward
  pxRect(ctx, srX + 5, srY + 14, 4, srH - 18, '#3B4452');
  pxRect(ctx, srX + srW - 9, srY + 14, 4, srH - 18, '#3B4452');
  // Steel J-hook brackets on uprights
  pxRect(ctx, srX + 3, srY + 21, 7, 5, '#64748B');
  pxRect(ctx, srX + srW - 10, srY + 21, 7, 5, '#64748B');
  // Chrome Olympic Barbell & bumper plates (hidden while player unracks and lifts them)
  if (!isLiftingBarbell) {
    pxRect(ctx, srX - 3, srY + 22, srW + 6, 3, '#CBD5E1');
    pxRect(ctx, srX + 12, srY + 22, srW - 24, 3, '#94A3B8'); // Knurled center shaft
    // Loaded colorful Olympic bumper weight plates (left & right sleeves)
    pxRect(ctx, srX - 2, srY + 15, 4, 17, '#B91C1C'); // 25kg red bumper
    pxRect(ctx, srX + 3, srY + 17, 3, 13, '#2563EB'); // 20kg blue bumper
    pxRect(ctx, srX + srW - 2, srY + 15, 4, 17, '#B91C1C');
    pxRect(ctx, srX + srW - 6, srY + 17, 3, 13, '#2563EB');
  }

  // 7b. Adjustable Leather Weight Bench + Floor Hex Dumbbells (cols 23.25..24.8, rows 14.55..15.45)
  const wbGymX = Math.round(23.25 * TILE);
  const wbGymY = Math.round(14.55 * TILE);
  const wbGymW = Math.round(1.55 * TILE);
  const wbGymH = Math.round(0.9 * TILE);
  pxRect(ctx, wbGymX + 2, wbGymY + wbGymH - 1, wbGymW - 4, 5, 'rgba(14, 18, 22, 0.28)');
  // Steel bench legs & support bar
  pxRect(ctx, wbGymX + 4, wbGymY + 10, wbGymW - 8, 6, '#334155');
  // Main backrest cushion + seat pad (rich dark charcoal leather with subtle warm seam)
  pxRect(ctx, wbGymX + 1, wbGymY + 5, 31, 16, '#1E2229');
  pxRect(ctx, wbGymX + 3, wbGymY + 7, 27, 12, '#2F3640');
  pxRect(ctx, wbGymX + 4, wbGymY + 8, 25, 2, '#47515E');
  pxRect(ctx, wbGymX + 34, wbGymY + 6, 14, 14, '#1E2229');
  pxRect(ctx, wbGymX + 36, wbGymY + 8, 10, 10, '#2F3640');
  // Pair of compact hex dumbbells resting on floor next to bench
  pxRect(ctx, wbGymX + 12, wbGymY + 23, 12, 4, '#94A3B8');
  pxRect(ctx, wbGymX + 10, wbGymY + 22, 4, 6, '#181C22');
  pxRect(ctx, wbGymX + 22, wbGymY + 22, 4, 6, '#181C22');

  // 7c. Two-Tier Dumbbell & Kettlebell Rack (cols 25.5..27.4, rows 14.0..14.85)
  const drX = Math.round(25.5 * TILE);
  const drY = Math.round(14.0 * TILE);
  const drW = Math.round(1.9 * TILE);
  const drH = Math.round(0.85 * TILE);
  pxRect(ctx, drX + 2, drY + drH - 1, drW - 4, 5, 'rgba(14, 18, 22, 0.28)');
  pxRect(ctx, drX, drY, drW, drH, '#1F242C');
  pxRect(ctx, drX + 2, drY + 2, drW - 4, 10, '#2F3642'); // Upper dumbbell tier
  pxRect(ctx, drX + 2, drY + 14, drW - 4, 11, '#282E38'); // Lower kettlebell tier
  // Graduated pairs of chrome-handled dumbbells on upper tier
  for (let i = 0; i < 4; i++) {
    const dbx = drX + 5 + i * 13;
    pxRect(ctx, dbx, drY + 4, 3, 7, '#11151B');
    pxRect(ctx, dbx + 3, drY + 6, 4, 3, '#CBD5E1');
    pxRect(ctx, dbx + 7, drY + 4, 3, 7, '#11151B');
  }
  // Colorful cast-iron kettlebells on lower tier
  const kbColors = ['#5E8A78', '#D97736', '#3B82F6', '#EAB308'];
  kbColors.forEach((col, i) => {
    const kbx = drX + 7 + i * 13;
    pxRect(ctx, kbx + 1, drY + 15, 6, 3, '#181C22'); // Kettlebell handle
    pxRect(ctx, kbx, drY + 17, 8, 7, col);
    pxRect(ctx, kbx + 2, drY + 18, 3, 2, 'rgba(255,255,255,0.3)');
  });

  // 7d. Commercial Motorized Running Treadmill (SW corner: cols 20.25..22.65, rows 17.75..19.35)
  const tmGymX = Math.round(20.25 * TILE);
  const tmGymY = Math.round(17.75 * TILE);
  const tmGymW = Math.round(2.4 * TILE);
  const tmGymH = Math.round(1.6 * TILE);
  pxRect(ctx, tmGymX + 2, tmGymY + tmGymH - 2, tmGymW - 4, 6, 'rgba(14, 18, 22, 0.3)');
  // Base deck frame & side foot rails
  pxRect(ctx, tmGymX, tmGymY + 4, tmGymW, tmGymH - 6, '#262B33');
  pxRect(ctx, tmGymX + 3, tmGymY + 6, tmGymW - 6, 5, '#4B5563'); // Top rail
  pxRect(ctx, tmGymX + 3, tmGymY + tmGymH - 11, tmGymW - 6, 5, '#4B5563'); // Bottom rail
  // Wide dark running belt with subtle tread chevrons
  pxRect(ctx, tmGymX + 4, tmGymY + 11, tmGymW - 22, tmGymH - 22, '#1A1E24');
  for (let bx = tmGymX + 10; bx < tmGymX + tmGymW - 24; bx += 12) {
    pxRect(ctx, bx, tmGymY + 13, 2, tmGymH - 26, '#272D36');
  }
  // Front motor hood & upright console deck (right end, facing left/west onto belt)
  pxRect(ctx, tmGymX + tmGymW - 19, tmGymY + 3, 18, tmGymH - 4, '#323945');
  pxRect(ctx, tmGymX + tmGymW - 16, tmGymY + 7, 12, tmGymH - 12, '#1E242E');
  // Glowing blue-mint LCD console display + safety red stop button
  const ledPulse = Math.floor(tick / 20) % 2 === 0;
  pxRect(ctx, tmGymX + tmGymW - 14, tmGymY + 12, 8, 16, '#132A3E');
  pxRect(ctx, tmGymX + tmGymW - 12, tmGymY + 15, 4, 2, '#38BDF8');
  pxRect(ctx, tmGymX + tmGymW - 12, tmGymY + 20, 4, 2, ledPulse ? '#34D399' : '#10B981');
  pxRect(ctx, tmGymX + tmGymW - 12, tmGymY + 32, 4, 4, '#EF4444'); // Emergency stop key
  // Side ergonomic handle grips
  pxRect(ctx, tmGymX + tmGymW - 27, tmGymY + 6, 12, 4, '#94A3B8');
  pxRect(ctx, tmGymX + tmGymW - 27, tmGymY + tmGymH - 10, 12, 4, '#94A3B8');

  // 7e. Upright Exercise Spin Bike (South-center: cols 23.5..24.85, rows 17.8..19.3)
  const sbGymX = Math.round(23.5 * TILE);
  const sbGymY = Math.round(17.8 * TILE);
  const sbGymW = Math.round(1.35 * TILE);
  const sbGymH = Math.round(1.5 * TILE);
  pxRect(ctx, sbGymX + 4, sbGymY + sbGymH - 2, sbGymW - 8, 5, 'rgba(14, 18, 22, 0.28)');
  // Stabilizer floor feet (front & rear)
  pxRect(ctx, sbGymX + 7, sbGymY + 4, sbGymW - 14, 4, '#262B33');
  pxRect(ctx, sbGymX + 7, sbGymY + sbGymH - 8, sbGymW - 14, 4, '#262B33');
  // Main frame spine & weighted front flywheel (pointing north)
  pxRect(ctx, sbGymX + 16, sbGymY + 7, 10, 14, '#181C22'); // Flywheel
  pxRect(ctx, sbGymX + 18, sbGymY + 9, 6, 10, '#D97736'); // Terracotta flywheel accent
  pxRect(ctx, sbGymX + 19, sbGymY + 12, 4, 24, '#334155'); // Central frame beam
  // Left & right pedals
  pxRect(ctx, sbGymX + 9, sbGymY + 24, 10, 4, '#64748B');
  pxRect(ctx, sbGymX + 23, sbGymY + 26, 10, 4, '#64748B');
  // Bullhorn handlebars & compact LCD display (north)
  pxRect(ctx, sbGymX + 10, sbGymY + 14, 22, 4, '#1F242C');
  pxRect(ctx, sbGymX + 17, sbGymY + 11, 8, 5, '#1E3A4C');
  pxRect(ctx, sbGymX + 19, sbGymY + 13, 4, 1, '#38BDF8');
  // Ergonomic sport saddle (south)
  pxRect(ctx, sbGymX + 15, sbGymY + 32, 12, 10, '#1C2026');
  pxRect(ctx, sbGymX + 17, sbGymY + 34, 8, 6, '#3B424E');

  // 7f. Ash-Wood Water Rowing Machine (cols 25.55..27.65, rows 18.25..19.35)
  const rwX = Math.round(25.55 * TILE);
  const rwY = Math.round(18.25 * TILE);
  const rwW = Math.round(2.1 * TILE);
  const rwH = Math.round(1.1 * TILE);
  pxRect(ctx, rwX + 2, rwY + rwH - 2, rwW - 4, 5, 'rgba(14, 18, 22, 0.25)');
  // Dual warm ash-wood monorail beams
  pxRect(ctx, rwX + 2, rwY + 9, rwW - 4, 5, '#8F633E');
  pxRect(ctx, rwX + 2, rwY + 21, rwW - 4, 5, '#8F633E');
  pxRect(ctx, rwX + 4, rwY + 10, rwW - 8, 2, '#B6875D');
  pxRect(ctx, rwX + 4, rwY + 22, rwW - 8, 2, '#B6875D');
  // Circular transparent aqua water-resistance flywheel tank (west end)
  pxRect(ctx, rwX + 4, rwY + 5, 22, 24, '#334155');
  pxRect(ctx, rwX + 6, rwY + 7, 18, 20, '#38BDF8');
  pxRect(ctx, rwX + 8, rwY + 9, 14, 16, '#0EA5E9');
  pxRect(ctx, rwX + 13, rwY + 11, 4, 12, '#E0F2FE'); // Spinning paddle blade
  pxRect(ctx, rwX + 9, rwY + 15, 12, 4, '#BAE6FD');
  // Ergonomic sliding black rowing seat & foot stretcher
  pxRect(ctx, rwX + 38, rwY + 8, 15, 18, '#1E232A');
  pxRect(ctx, rwX + 40, rwY + 10, 11, 14, '#343C47');
  pxRect(ctx, rwX + 28, rwY + 10, 4, 14, '#CBD5E1'); // Rowing handle bar

  // 7g. Hydration Chilled Water Dispenser & Towel Basket Station (NE corner: cols 30.35..31.75, rows 14.05..15.75)
  const hyX = Math.round(30.35 * TILE);
  const hyY = Math.round(14.05 * TILE);
  // Chilled water cooler with blue 5-gallon jug
  pxRect(ctx, hyX + 2, hyY + 24, 20, 5, 'rgba(18, 22, 26, 0.24)');
  pxRect(ctx, hyX + 2, hyY + 2, 20, 24, '#CBD5E1');
  pxRect(ctx, hyX + 4, hyY + 4, 16, 20, '#F1F5F9');
  pxRect(ctx, hyX + 5, hyY + 1, 14, 12, '#60A5FA'); // Water jug
  pxRect(ctx, hyX + 7, hyY + 3, 10, 8, '#93C5FD');
  pxRect(ctx, hyX + 7, hyY + 16, 4, 3, '#3B82F6'); // Cold tap
  pxRect(ctx, hyX + 13, hyY + 16, 4, 3, '#EF4444'); // Hot tap
  // Compact oak towel & gear cabinet beside cooler
  pxRect(ctx, hyX + 24, hyY + 2, 19, 25, '#593A24');
  pxRect(ctx, hyX + 26, hyY + 4, 15, 21, '#8C5F3C');
  pxRect(ctx, hyX + 28, hyY + 6, 11, 6, '#FAF6F0'); // Rolled white towels
  pxRect(ctx, hyX + 28, hyY + 14, 11, 6, '#6F9486'); // Rolled sage towels
  // Home Gym notebook resting atop the oak towel cabinet
  drawRoomNotebook(ctx, hyX + 25, hyY - 6, {
    coverDark: '#9A3412',
    coverMain: '#EA580C',
    coverLight: '#F97316',
    ribbon: '#FDE047',
  });
  // Woven storage basket with yoga blocks & jump rope below cooler
  pxRect(ctx, hyX + 10, hyY + 31, 28, 20, '#8A633C');
  pxRect(ctx, hyX + 12, hyY + 33, 24, 16, '#B88D5E');
  pxRect(ctx, hyX + 14, hyY + 35, 8, 10, '#5E8A78'); // Yoga block 1
  pxRect(ctx, hyX + 24, hyY + 35, 8, 10, '#C86D51'); // Yoga block 2

  // 7h. Anti-Burst Stability Swiss Ball & Tall Potted Snake Plant (SE corner: cols 30.85..31.8, rows 18.45..19.65)
  const swX = Math.round(30.85 * TILE);
  const swY = Math.round(18.45 * TILE);
  // Sage-mint Swiss stability ball
  pxRect(ctx, swX + 2, swY + 22, 24, 5, 'rgba(18, 22, 26, 0.24)');
  pxRect(ctx, swX + 4, swY + 2, 20, 22, '#4A7C6F');
  pxRect(ctx, swX + 2, swY + 5, 24, 16, '#5D9889');
  pxRect(ctx, swX + 6, swY + 5, 14, 12, '#75B5A4');
  pxRect(ctx, swX + 8, swY + 7, 6, 4, '#A7DFD0'); // Soft rubber highlight
  // Tall terracotta potted snake plant tucked right beside it
  const spY = swY + 24;
  pxRect(ctx, swX + 7, spY + 4, 16, 12, '#A85639');
  pxRect(ctx, swX + 9, spY + 5, 12, 9, '#C46C4B');
  pxRect(ctx, swX + 10, spY - 6, 3, 12, '#2D6A4F');
  pxRect(ctx, swX + 14, spY - 9, 3, 15, '#40916C');
  pxRect(ctx, swX + 18, spY - 5, 3, 11, '#2D6A4F');

  // 7i. Floor-Standing Hi-Fi Speaker Cabinet (East Wall: Google Music / YouTube Music)
  const spkX = GYM_SPEAKER_RECT.x;
  const spkY = GYM_SPEAKER_RECT.y;
  const spkW = GYM_SPEAKER_RECT.w; // 33px
  const spkH = GYM_SPEAKER_RECT.h; // 48px
  const bassPulse = isGymSpeakerPlaying && Math.floor(tick / 10) % 2 === 0;

  // Ambient red-amber acoustic floor glow when music is playing
  if (isGymSpeakerPlaying) {
    const glowAlpha = 0.14 + Math.sin(tick * 0.14) * 0.05;
    ctx.save();
    const grad = ctx.createRadialGradient(
      spkX + 6,
      spkY + spkH * 0.55,
      4,
      spkX + 4,
      spkY + spkH * 0.55,
      34
    );
    grad.addColorStop(0, `rgba(255, 86, 68, ${(glowAlpha * 1.1).toFixed(3)})`);
    grad.addColorStop(0.55, `rgba(245, 158, 11, ${(glowAlpha * 0.65).toFixed(3)})`);
    grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(spkX - 28, spkY - 6, spkW + 34, spkH + 14);
    ctx.restore();
  }

  // Ground shadow & brushed steel isolation feet
  pxRect(ctx, spkX - 2, spkY + spkH - 2, spkW + 2, 6, 'rgba(12, 14, 18, 0.34)');
  pxRect(ctx, spkX + 3, spkY + spkH - 2, 6, 3, '#94A3B8');
  pxRect(ctx, spkX + spkW - 9, spkY + spkH - 2, 6, 3, '#94A3B8');

  // Walnut wood cabinet body + right/top wood veneer bevel
  pxRect(ctx, spkX, spkY, spkW, spkH - 2, '#3D2415');
  pxRect(ctx, spkX + 2, spkY + 1, spkW - 4, 8, '#7A4E2F'); // Top walnut deck
  pxRect(ctx, spkX + 3, spkY + 2, spkW - 6, 2, '#9A6844'); // Top sheen
  pxRect(ctx, spkX + spkW - 6, spkY + 9, 4, spkH - 13, '#6B4226'); // Right walnut cheek

  // Matte obsidian-charcoal front acoustic baffle
  pxRect(ctx, spkX + 2, spkY + 9, spkW - 8, spkH - 13, '#171A21');
  pxRect(ctx, spkX + 3, spkY + 10, spkW - 10, spkH - 15, '#20252F');

  // Top amp deck: Google/YouTube Music power LED + mini 4-bar equalizer + volume dial
  const ledColor = isGymSpeakerPlaying
    ? bassPulse
      ? '#FF4E45'
      : '#FB7185'
    : '#991B1B';
  pxRect(ctx, spkX + 4, spkY + 4, 4, 4, ledColor);
  if (isGymSpeakerPlaying) {
    pxRect(ctx, spkX + 5, spkY + 5, 2, 2, '#FFE4E6');
  }
  // Mini LED equalizer strip on top deck
  for (let b = 0; b < 4; b++) {
    const bx = spkX + 10 + b * 3;
    if (isGymSpeakerPlaying) {
      const level = 1 + ((Math.floor(tick / 6) + b * 2) % 3);
      pxRect(
        ctx,
        bx,
        spkY + 7 - level,
        2,
        level,
        b === 0 ? '#F97316' : b < 3 ? '#FACC15' : '#4ADE80'
      );
    } else {
      pxRect(ctx, bx, spkY + 6, 2, 1, '#3B4252');
    }
  }
  // Chrome rotary volume dial (top right)
  pxRect(ctx, spkX + spkW - 9, spkY + 3, 5, 5, '#475569');
  pxRect(ctx, spkX + spkW - 8, spkY + 4, 3, 3, '#CBD5E1');

  // Upper silk-dome tweeter (bronze ring)
  pxRect(ctx, spkX + 10, spkY + 12, 8, 6, '#3B4250');
  pxRect(ctx, spkX + 11, spkY + 13, 6, 4, '#B97848');
  pxRect(ctx, spkX + 12, spkY + 14, 4, 2, '#11151B');
  pxRect(ctx, spkX + 13, spkY + 14, 2, 1, '#94A3B8');

  // Mid-range woofer (copper-bronze cone ring, thumps subtly on bass beat)
  const midPad = bassPulse ? 1 : 0;
  pxRect(ctx, spkX + 7 - midPad, spkY + 20, 14 + midPad * 2, 10, '#11141A');
  pxRect(ctx, spkX + 8 - midPad, spkY + 21, 12 + midPad * 2, 8, '#C87A45');
  pxRect(ctx, spkX + 10, spkY + 22, 8, 6, '#1E232C');
  pxRect(ctx, spkX + 12, spkY + 24, 4, 2, bassPulse ? '#E2E8F0' : '#64748B');

  // Lower main subwoofer (larger copper-bronze surround)
  const subPad = isGymSpeakerPlaying && !bassPulse ? 1 : 0;
  pxRect(ctx, spkX + 6 - subPad, spkY + 32, 16 + subPad * 2, 11, '#11141A');
  pxRect(ctx, spkX + 7 - subPad, spkY + 33, 14 + subPad * 2, 9, '#C87A45');
  pxRect(ctx, spkX + 9, spkY + 34, 10, 7, '#1B2028');
  pxRect(ctx, spkX + 12, spkY + 36, 4, 3, subPad ? '#FDE68A' : '#475569');

  // Animated pixel sound-wave arcs & floating music notes when playing!
  if (isGymSpeakerPlaying) {
    const wavePhase = (tick * 0.05) % 1;
    const waveR1 = 8 + wavePhase * 12;
    const waveAlpha1 = (1 - wavePhase) * 0.72;
    ctx.save();
    ctx.strokeStyle = `rgba(253, 224, 71, ${waveAlpha1.toFixed(2)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(spkX + 1, spkY + 28, waveR1, Math.PI * 0.68, Math.PI * 1.32);
    ctx.stroke();

    const wavePhase2 = (tick * 0.05 + 0.5) % 1;
    const waveR2 = 8 + wavePhase2 * 12;
    const waveAlpha2 = (1 - wavePhase2) * 0.65;
    ctx.strokeStyle = `rgba(251, 113, 133, ${waveAlpha2.toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(spkX + 1, spkY + 28, waveR2, Math.PI * 0.68, Math.PI * 1.32);
    ctx.stroke();

    // Two gentle floating music notes rising above the speaker cabinet
    ctx.font = '700 10px "Noto Sans Thai", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let n = 0; n < 2; n++) {
      const notePhase = (tick * 0.022 + n * 0.5) % 1;
      const nx = Math.round(spkX + 9 + n * 12 + Math.sin(tick * 0.09 + n * 2.4) * 3.5);
      const ny = Math.round(spkY - 3 - notePhase * 20);
      const noteAlpha = Math.sin(notePhase * Math.PI);
      ctx.fillStyle =
        n === 0
          ? `rgba(253, 224, 71, ${(noteAlpha * 0.95).toFixed(2)})`
          : `rgba(251, 113, 133, ${(noteAlpha * 0.95).toFixed(2)})`;
      ctx.fillText(n === 0 ? '♪' : '♫', nx, ny);
    }
    ctx.restore();
  }
}
