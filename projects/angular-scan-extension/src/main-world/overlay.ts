import { drawBadges } from '../../../angular-scan/src/lib/overlay/badge';
import type { ComponentEntry } from './tracker';

interface ActiveFlash {
  kind: 'render' | 'wasted' | 'highlight';
  startedAt: number;
  /** Only for highlights. Normal flashes use the length from the options */
  durationMs?: number;
}

// Same colors as the popup: yellow = needed, red = wasted
// Blue is only for "Show on the page", so nobody mixes it up with a render
const FLASH_RGB = { render: '242, 166, 0', wasted: '220, 60, 61', highlight: '37, 125, 224' };

export class Overlay {
  private canvas: HTMLCanvasElement | null = null;
  private ctx: CanvasRenderingContext2D | null = null;
  private rafId = 0;
  // One flash per component. More would pile up and hide the page
  private readonly flashes = new Map<ComponentEntry, ActiveFlash>();
  private flashDurationMs = 500;
  private dpr = 1;

  private flashEnabled = false;
  private badgesEnabled = false;
  private heatmapEnabled = false;
  private components: () => ComponentEntry[] = () => [];
  private lastPromoteAt = 0;

  setComponents(components: () => ComponentEntry[]): void {
    this.components = components;
  }

  setFlashEnabled(value: boolean): void {
    this.flashEnabled = value;
    if (!value) this.flashes.clear();
    this.reconcile();
  }

  setBadgesEnabled(value: boolean): void {
    this.badgesEnabled = value;
    this.reconcile();
  }

  setHeatmapEnabled(value: boolean): void {
    this.heatmapEnabled = value;
    this.reconcile();
  }

  disable(): void {
    this.flashEnabled = false;
    this.badgesEnabled = false;
    this.heatmapEnabled = false;
    this.flashes.clear();
    this.teardown();
  }

  setDuration(ms: number): void {
    this.flashDurationMs = Math.max(50, ms);
  }

  flash(entry: ComponentEntry, kind: 'render' | 'wasted'): void {
    if (!this.flashEnabled || !this.canvas) return;
    // The user asked to see this component, so let the blue flash finish
    if (this.flashes.get(entry)?.kind === 'highlight') return;
    this.flashes.set(entry, { kind, startedAt: performance.now() });
  }

  // Works even when flashes are off
  pulse(entry: ComponentEntry, durationMs: number): void {
    const wasEnabled = this.flashEnabled;
    this.flashEnabled = true;
    this.reconcile();
    this.flashes.set(entry, { kind: 'highlight', startedAt: performance.now(), durationMs });
    if (!wasEnabled) {
      setTimeout(() => {
        this.flashEnabled = false;
        this.flashes.clear();
        this.reconcile();
      }, durationMs + 50);
    }
  }

  private reconcile(): void {
    if (this.flashEnabled || this.badgesEnabled || this.heatmapEnabled) this.ensure();
    else this.teardown();
  }

  private ensure(): void {
    if (this.canvas) return;
    this.canvas = document.createElement('canvas');
    this.canvas.dataset.angularScan = 'overlay';
    // margin, border, background and max-* undo the browser's own popover styles
    this.canvas.style.cssText =
      'position:fixed;inset:0;width:100vw;height:100vh;margin:0;border:0;padding:0;' +
      'background:transparent;max-width:none;max-height:none;pointer-events:none;z-index:2147483647;';
    document.documentElement.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.resize();
    this.promoteToTopLayer();
    window.addEventListener('resize', this.resize);
    this.loop();
  }

  // Dialogs opened with showModal() are in the top layer, above every z-index
  // The canvas must be a popover to get there too
  private promoteToTopLayer(): void {
    const el = this.canvas as (HTMLCanvasElement & { showPopover?: () => void }) | null;
    if (!el || typeof el.showPopover !== 'function') return;
    try {
      el.setAttribute('popover', 'manual');
      el.showPopover();
    } catch {
      // No popover support, but the z-index still covers normal dialogs
    }
  }

  // The last one shown is on top, so a dialog opened after us would cover the canvas
  // Show it again from time to time to go back on top
  private reassertTopLayer(now: number): void {
    if (now - this.lastPromoteAt < 500) return;
    this.lastPromoteAt = now;
    const el = this.canvas as
      | (HTMLCanvasElement & { showPopover?: () => void; hidePopover?: () => void })
      | null;
    if (!el || typeof el.showPopover !== 'function' || !el.hasAttribute('popover')) return;
    try {
      if (el.matches(':popover-open')) el.hidePopover?.();
      el.showPopover();
    } catch {
      // We try again in 500 ms
    }
  }

  private teardown(): void {
    if (!this.canvas) return;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.resize);
    this.canvas.remove();
    this.canvas = null;
    this.ctx = null;
  }

  private resize = (): void => {
    if (!this.canvas) return;
    this.dpr = window.devicePixelRatio || 1;
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * this.dpr);
    this.canvas.height = Math.floor(h * this.dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    this.ctx?.scale(this.dpr, this.dpr);
  };

  private loop = (): void => {
    if (!this.canvas || !this.ctx) return;
    this.rafId = requestAnimationFrame(this.loop);
    const ctx = this.ctx;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    const now = performance.now();
    this.reassertTopLayer(now);
    if (this.heatmapEnabled) this.drawHeatmap(ctx);
    this.drawFlashes(ctx, now);
    if (this.badgesEnabled) drawBadges(ctx, this.components(), window);
  };

  /** More wasted renders = darker red */
  private drawHeatmap(ctx: CanvasRenderingContext2D): void {
    const components = this.components();
    const max = components.reduce((most, { wasted }) => Math.max(most, wasted), 0);
    if (max === 0) return;
    for (const { host, wasted } of components) {
      const { left, top, width, height } = host.getBoundingClientRect();
      // Parents come first. Remove their color here, or it would add up with ours
      ctx.clearRect(left, top, width, height);
      if (wasted === 0) continue;
      ctx.fillStyle = `rgba(${FLASH_RGB.wasted}, ${0.1 + 0.4 * (wasted / max)})`;
      ctx.fillRect(left, top, width, height);
    }
  }

  private drawFlashes(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.lineWidth = 2;
    for (const [entry, flash] of this.flashes) {
      const t = (now - flash.startedAt) / (flash.durationMs ?? this.flashDurationMs);
      if (t >= 1 || !entry.host.isConnected) {
        this.flashes.delete(entry);
        continue;
      }
      const rect = entry.host.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const alpha = 1 - t;
      const rgb = FLASH_RGB[flash.kind];
      // The border shows the component. Keep the fill light, so the page stays readable
      const fill = flash.kind === 'highlight' ? 0.2 : 0.08;
      ctx.beginPath();
      ctx.roundRect(rect.left + 1, rect.top + 1, Math.max(0, rect.width - 2), Math.max(0, rect.height - 2), 4);
      ctx.fillStyle = `rgba(${rgb}, ${alpha * fill})`;
      ctx.fill();
      ctx.strokeStyle = `rgba(${rgb}, ${alpha})`;
      ctx.stroke();
    }
  }
}
