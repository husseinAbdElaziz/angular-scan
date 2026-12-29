import { computed, DOCUMENT, Injectable, inject, isDevMode } from '@angular/core';
import type { Badge } from '../models/Badge';
import type { CanvasOverlay } from '../models/CanvasOverlay';
import type { ComponentStats } from '../models/ComponentStats';
import { ComponentTracker } from '../services/component-tracker/component-tracker';
import { ScanConfigService } from '../services/scan-config/scan-config.service';
import { WINDOW } from '../tokens';
import { createCanvasOverlay } from './canvas-overlay';

@Injectable({ providedIn: 'root' })
export class OverlayService {
  private readonly document = inject(DOCUMENT);
  private readonly win = inject(WINDOW);
  private readonly config = inject(ScanConfigService);
  private readonly tracker = inject(ComponentTracker);

  private canvas: CanvasOverlay | null = null;
  private readonly badges = computed<readonly Badge[]>(() =>
    this.config.showBadges()
      ? this.tracker.trackedComponents().map((stats) => ({
          host: stats.hostElement,
          renders: stats.totalRenders,
          wasted: stats.unnecessaryRenders,
        }))
      : [],
  );

  initialize(): void {
    if (!isDevMode() || !this.win) {
      return;
    }
    this.canvas = createCanvasOverlay(this.document, this.win, this.badges);
  }

  destroy(): void {
    this.canvas?.detach();
    this.canvas = null;
  }

  onComponentChecked(stats: ComponentStats): void {
    if (this.config.showOverlay()) {
      this.canvas?.flash(stats.hostElement, stats.lastRenderKind, this.config.flashDurationMs());
    }
  }
}
