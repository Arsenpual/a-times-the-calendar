import { CENTER_TABLE_RECT } from './houseMap';
import { pxRect } from './upperRoomsArchitectureRenderer';

export function drawCenterDriveTable(
  ctx: CanvasRenderingContext2D,
  tick: number,
  isDriveOpen: boolean
) {
  const tx = Math.round(CENTER_TABLE_RECT.x);
  const ty = Math.round(CENTER_TABLE_RECT.y);
  const tw = Math.round(CENTER_TABLE_RECT.w); // ~94
  const th = Math.round(CENTER_TABLE_RECT.h); // ~65

  // Soft floor drop shadow & sturdy oak table legs
  pxRect(ctx, tx + 3, ty + th - 2, tw - 4, 7, 'rgba(28,20,15,0.28)');
  pxRect(ctx, tx + 5, ty + th - 6, 6, 9, '#4B2E1B');
  pxRect(ctx, tx + tw - 11, ty + th - 6, 6, 9, '#4B2E1B');

  // Main warm oak drafting / reference tabletop with subtle organic wood grain planks
  pxRect(ctx, tx, ty, tw, th - 4, '#5B3922'); // Outer timber rim
  pxRect(ctx, tx + 3, ty + 3, tw - 6, th - 12, '#8F603B'); // Tabletop surface
  pxRect(ctx, tx + 3, ty + 3, tw - 6, 3, '#AA774E'); // Top rim highlight
  pxRect(ctx, tx + 3, ty + th - 9, tw - 6, 5, '#6C4529'); // Front wooden apron
  // Subtle wood plank join lines
  pxRect(ctx, tx + 4, ty + 18, tw - 8, 1, 'rgba(72,44,24,0.22)');
  pxRect(ctx, tx + 4, ty + 35, tw - 8, 1, 'rgba(72,44,24,0.22)');
  pxRect(ctx, tx + 4, ty + 48, tw - 8, 1, 'rgba(72,44,24,0.18)');

  // Gentle warm glow around central documents when Google Drive modal is open
  if (isDriveOpen) {
    const glowA = 0.14 + Math.sin(tick * 0.12) * 0.04;
    pxRect(ctx, tx + 5, ty + 5, tw - 10, th - 16, `rgba(245, 196, 81, ${glowA.toFixed(2)})`);
  }

  // 1. Neatly stacked hardcover books (upper-left corner — orderly anchor)
  pxRect(ctx, tx + 7, ty + 7, 19, 13, '#3F6A57'); // Bottom forest-green hardcover
  pxRect(ctx, tx + 24, ty + 8, 2, 11, '#EFE5D5'); // Cream pages edge
  pxRect(ctx, tx + 8, ty + 9, 15, 10, '#A84A38'); // Middle terracotta book (slightly offset)
  pxRect(ctx, tx + 22, ty + 10, 2, 8, '#FAF6F0');
  pxRect(ctx, tx + 10, ty + 11, 13, 8, '#D49A42'); // Top ochre notebook
  pxRect(ctx, tx + 12, ty + 13, 7, 2, '#FAF6F0'); // Spine label

  // 2. Manila project dossier folder with subtle tri-color index tabs (upper-center, slightly angled)
  ctx.save();
  ctx.translate(tx + 46, ty + 15);
  ctx.rotate(0.06);
  pxRect(ctx, -14, -9, 28, 19, '#C99B58'); // Folder back
  pxRect(ctx, -12, -11, 8, 3, '#4D7C6F'); // Green index tab
  pxRect(ctx, -3, -11, 7, 3, '#E2A84B'); // Gold index tab
  pxRect(ctx, 5, -11, 7, 3, '#4E82B4'); // Sky-blue index tab
  pxRect(ctx, -13, -8, 26, 17, '#E6C68E'); // Folder front cover
  pxRect(ctx, -10, -5, 18, 12, '#FAF6F0'); // Peeking white sheet
  pxRect(ctx, -8, -2, 13, 1, '#94A3B8');
  pxRect(ctx, -8, 1, 10, 1, '#94A3B8');
  pxRect(ctx, -8, 4, 12, 1, '#D97736');
  // Tiny silver paperclip
  pxRect(ctx, 9, -7, 2, 5, '#CBD5E1');
  ctx.restore();

  // 3. Thick hardcover reference book lying casually askew (upper-right)
  ctx.save();
  ctx.translate(tx + 76, ty + 16);
  ctx.rotate(-0.11);
  pxRect(ctx, -11, -9, 21, 15, '#334E68'); // Deep navy hardcover
  pxRect(ctx, -9, -7, 17, 11, '#486581');
  pxRect(ctx, 8, -7, 2, 11, '#F5EFE6'); // Page thickness
  pxRect(ctx, -6, -4, 11, 2, '#E2C69E'); // Gold embossed title
  pxRect(ctx, -4, 6, 3, 5, '#DC6B54'); // Trailing bookmark ribbon
  ctx.restore();

  // 4. Open spiral notebook with handwritten notes & diagonal pencil (lower-left, lived-in angle)
  ctx.save();
  ctx.translate(tx + 21, ty + 39);
  ctx.rotate(-0.13);
  pxRect(ctx, -14, -10, 28, 19, '#57463A'); // Dark leather cover edges
  pxRect(ctx, -13, -9, 12, 17, '#FAF6F0'); // Left page
  pxRect(ctx, 1, -9, 12, 17, '#F5EFE6'); // Right page
  // Spiral wire spine dots
  pxRect(ctx, -1, -7, 2, 2, '#94A3B8');
  pxRect(ctx, -1, -2, 2, 2, '#94A3B8');
  pxRect(ctx, -1, 3, 2, 2, '#94A3B8');
  // Handwritten ink lines & highlighter streak
  pxRect(ctx, -11, -6, 8, 1, '#64748B');
  pxRect(ctx, -11, -3, 9, 1, '#64748B');
  pxRect(ctx, -11, 0, 7, 2, '#FDE68A'); // Yellow highlight
  pxRect(ctx, -11, 4, 8, 1, '#64748B');
  pxRect(ctx, 3, -6, 8, 1, '#64748B');
  pxRect(ctx, 3, -3, 6, 1, '#D97736');
  pxRect(ctx, 3, 0, 8, 1, '#64748B');
  pxRect(ctx, 3, 3, 7, 1, '#64748B');
  // Diagonal wooden pencil resting across right page
  pxRect(ctx, 4, -7, 3, 15, '#E29E3B');
  pxRect(ctx, 4, -9, 3, 2, '#E89B8B'); // Pink eraser
  pxRect(ctx, 5, 8, 1, 2, '#3B281E'); // Graphite tip
  ctx.restore();

  // 5. Overlapping loose A4 documents & crooked yellow sticky note (center-bottom — slightly messy!)
  ctx.save();
  ctx.translate(tx + 51, ty + 40);
  ctx.rotate(0.15);
  pxRect(ctx, -11, -8, 20, 15, '#EFE7DB'); // Bottom loose page
  pxRect(ctx, -9, -5, 14, 1, '#94A3B8');
  pxRect(ctx, -9, -2, 11, 1, '#94A3B8');
  ctx.restore();

  ctx.save();
  ctx.translate(tx + 56, ty + 37);
  ctx.rotate(-0.08);
  pxRect(ctx, -10, -8, 20, 16, '#FAF6F0'); // Top crisp sheet
  pxRect(ctx, -8, -5, 11, 2, '#4D7C6F'); // Header accent
  pxRect(ctx, -8, -1, 15, 1, '#94A3B8');
  pxRect(ctx, -8, 2, 13, 1, '#94A3B8');
  pxRect(ctx, -8, 5, 9, 1, '#94A3B8');
  // Crooked sticky note stuck onto top-right corner
  pxRect(ctx, 5, -9, 7, 7, '#FEF08A');
  pxRect(ctx, 6, -7, 4, 1, '#B45309');
  ctx.restore();

  // 6. Small paperback notebook + ceramic coffee cup + pen accent (lower-right)
  pxRect(ctx, tx + 72, ty + 33, 14, 10, '#C86D51'); // Small coral pocket notebook
  pxRect(ctx, tx + 74, ty + 35, 10, 2, '#FAF6F0');
  pxRect(ctx, tx + 81, ty + 34, 2, 8, '#3B281E'); // Elastic band

  // Cozy ceramic coffee mug with gentle steam
  pxRect(ctx, tx + 76, ty + 46, 9, 8, '#FAF6F0');
  pxRect(ctx, tx + 84, ty + 48, 2, 4, '#E8DFD3'); // Mug handle
  pxRect(ctx, tx + 78, ty + 48, 5, 4, '#6F4226'); // Coffee inside
  const steamRise = Math.floor(tick / 18) % 3;
  pxRect(ctx, tx + 79, ty + 43 - steamRise, 2, 2, 'rgba(255,250,240,0.48)');

  // Tiny stray pen near bottom-left edge
  pxRect(ctx, tx + 35, ty + 50, 9, 2, '#2563EB');
  pxRect(ctx, tx + 43, ty + 50, 2, 2, '#CBD5E1');
}
