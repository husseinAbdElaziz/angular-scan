import type { Badge } from '../models/Badge';
import type { BrowserWindow } from '../models/BrowserWindow';

const HEIGHT = 16;
const GAP = 2;
/** Below this width there is no room for the word "wasted", so the badge shows only the number */
const WIDE_HOST = 140;

interface Box {
  x: number;
  y: number;
  width: number;
}

/**
 * Draws the render counts on a canvas. Don't add elements inside the components instead,
 * the scanner would see them as DOM changes and miss wasted renders
 */
export function drawBadges(
  ctx: CanvasRenderingContext2D,
  badges: Iterable<Badge>,
  win: BrowserWindow,
): void {
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  const { innerWidth, innerHeight } = win;
  const drawn: Box[] = [];

  for (const { host, renders, wasted } of badges) {
    if (renders === 0 || !host.isConnected) continue;
    const rect = host.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    if (rect.bottom < 0 || rect.top > innerHeight) continue;
    if (rect.right < 0 || rect.left > innerWidth) continue;

    // Dark part = all renders, red part = wasted renders
    const total = String(renders);
    const red = wasted === 0 ? '' : rect.width < WIDE_HOST ? String(wasted) : `${wasted} wasted`;
    const totalWidth = Math.ceil(ctx.measureText(total).width) + 10;
    const redWidth = red ? Math.ceil(ctx.measureText(red).width) + 10 : 0;
    const width = totalWidth + redWidth;

    // Sit on top of the component, not over its content. Go inside only at the top of the screen
    const above = rect.top - HEIGHT;
    const box = {
      x: Math.max(0, Math.min(rect.right, innerWidth) - width),
      y: above >= 0 ? above : Math.max(0, rect.top),
      width,
    };
    if (!findFreeSpot(box, drawn, rect.left)) continue;
    drawn.push(box);

    ctx.beginPath();
    ctx.roundRect(box.x, box.y, width, HEIGHT, 4);
    ctx.fillStyle = '#191919';
    ctx.fill();
    if (red) {
      ctx.beginPath();
      ctx.roundRect(box.x + totalWidth, box.y, redWidth, HEIGHT, [0, 4, 4, 0]);
      ctx.fillStyle = '#c62828';
      ctx.fill();
    }
    // A thin light line, so the dark part is also visible on dark pages
    ctx.beginPath();
    ctx.roundRect(box.x + 0.5, box.y + 0.5, width - 1, HEIGHT - 1, 4);
    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(total, box.x + 5, box.y + HEIGHT / 2 + 0.5);
    if (red) ctx.fillText(red, box.x + totalWidth + 5, box.y + HEIGHT / 2 + 0.5);
  }
}

/**
 * A parent and its child often share the same corner. Put their badges side by side.
 * Returns false when there is no room left in the component, so the badge is hidden
 */
function findFreeSpot(box: Box, others: readonly Box[], hostLeft: number): boolean {
  for (;;) {
    const hit = others.find(
      (other) =>
        box.x < other.x + other.width &&
        other.x < box.x + box.width &&
        Math.abs(box.y - other.y) < HEIGHT,
    );
    if (!hit) return true;
    box.x = hit.x - box.width - GAP;
    if (box.x < 0 || box.x + box.width <= hostLeft) return false;
  }
}
