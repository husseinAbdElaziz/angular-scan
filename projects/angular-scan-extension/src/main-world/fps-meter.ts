import type { Fps } from '@shared/messages';

const WINDOW_MS = 1000;

/** Counts how many frames the page draws in one second */
export class FpsMeter {
  private rafId = 0;
  private frames = 0;
  private windowStart = 0;
  private now: number | null = null;
  private lowest: number | null = null;
  private isFirstWindow = true;

  start(): void {
    if (this.rafId) return;
    document.addEventListener('visibilitychange', this.restartWindow);
    // Starting the scan is work too, don't count it as a slow page
    this.isFirstWindow = true;
    this.restartWindow();
    this.rafId = requestAnimationFrame(this.onFrame);
  }

  stop(): void {
    cancelAnimationFrame(this.rafId);
    document.removeEventListener('visibilitychange', this.restartWindow);
    this.rafId = 0;
    this.now = null;
  }

  reset(): void {
    this.lowest = null;
    this.restartWindow();
  }

  read(): Fps {
    return { now: this.now, lowest: this.lowest };
  }

  private onFrame = (time: number): void => {
    this.rafId = requestAnimationFrame(this.onFrame);
    this.frames++;
    const elapsed = time - this.windowStart;
    if (elapsed < WINDOW_MS) return;
    this.now = Math.round((this.frames * 1000) / elapsed);
    if (!this.isFirstWindow) this.lowest = Math.min(this.lowest ?? this.now, this.now);
    this.isFirstWindow = false;
    this.windowStart = time;
    this.frames = 0;
  };

  /** A hidden tab draws no frames, and that is not a slow page */
  private restartWindow = (): void => {
    this.windowStart = performance.now();
    this.frames = 0;
    this.now = null;
  };
}
