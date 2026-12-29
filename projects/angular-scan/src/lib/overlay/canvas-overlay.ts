import type { Badge } from '../models/Badge';
import type { BrowserWindow } from '../models/BrowserWindow';
import type { CanvasOverlay } from '../models/CanvasOverlay';
import type { FlashRect } from '../models/FlashRect';
import type { OverlayState } from '../models/OverlayState';
import type { RenderKind } from '../models/RenderKind';
import { drawBadges } from './badge';

// Same colors as the toolbar: yellow = needed, red = wasted
const RENDER_COLOR = '242, 166, 0';
const UNNECESSARY_COLOR = '220, 60, 61';

function createCanvas(doc: Document): HTMLCanvasElement {
  const canvas = doc.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.setAttribute('role', 'presentation');
  canvas.style.cssText = [
    'position:fixed',
    'top:0',
    'left:0',
    'pointer-events:none',
    'z-index:2147483646',
  ].join(';');
  return canvas;
}

function resizeCanvas(canvas: HTMLCanvasElement, win: BrowserWindow): void {
  // More pixels on sharp screens, or the badge text looks blurry
  const scale = win.devicePixelRatio || 1;
  canvas.width = win.innerWidth * scale;
  canvas.height = win.innerHeight * scale;
  canvas.style.width = `${win.innerWidth}px`;
  canvas.style.height = `${win.innerHeight}px`;
}

function drawRect(ctx: CanvasRenderingContext2D, r: FlashRect, now: number): void {
  const { left, top, width, height } = r.element.getBoundingClientRect();
  if (width === 0 || height === 0) return;

  const elapsed = now - r.startTime;
  const alpha = Math.max(0, 1 - elapsed / r.durationMs);
  const color = r.kind === 'render' ? RENDER_COLOR : UNNECESSARY_COLOR;

  ctx.beginPath();
  ctx.roundRect(left + 1, top + 1, Math.max(0, width - 2), Math.max(0, height - 2), 4);
  // The border shows the component. Keep the fill light, so the page stays readable
  ctx.fillStyle = `rgba(${color}, ${alpha * 0.08})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(${color}, ${alpha})`;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function renderFrame(
  ctx: CanvasRenderingContext2D,
  win: BrowserWindow,
  rects: readonly FlashRect[],
  now: number,
): FlashRect[] {
  const scale = win.devicePixelRatio || 1;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, win.innerWidth, win.innerHeight);
  const active = rects.filter((r) => now - r.startTime < r.durationMs);
  for (const r of active) {
    drawRect(ctx, r, now);
  }
  return active;
}

/**
 * Adds the canvas to the page and starts drawing. Call `detach` to remove it
 * `badges` is read on every frame, so they follow the page when it scrolls
 */
export function createCanvasOverlay(
  doc: Document,
  win: BrowserWindow,
  badges: () => Iterable<Badge> = () => [],
): CanvasOverlay {
  let state: OverlayState = { rects: [], rafId: 0 };

  const canvas = createCanvas(doc);
  doc.body.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;

  const onResize = (): void => resizeCanvas(canvas, win);
  const loop = (now: number): void => {
    state = {
      rects: renderFrame(ctx, win, state.rects, now),
      rafId: win.requestAnimationFrame(loop),
    };
    drawBadges(ctx, badges(), win);
  };

  resizeCanvas(canvas, win);
  win.addEventListener('resize', onResize);
  state = { ...state, rafId: win.requestAnimationFrame(loop) };

  return {
    flash(element, kind, durationMs) {
      // One flash per element. More would pile up and hide the page
      const others = state.rects.filter((r) => r.element !== element);
      const rect = { element, kind, durationMs, startTime: win.performance.now() };
      state = { ...state, rects: [...others, rect] };
    },

    detach() {
      win.cancelAnimationFrame(state.rafId);
      win.removeEventListener('resize', onResize);
      canvas.remove();
      state = { rects: [], rafId: 0 };
    },
  };
}
