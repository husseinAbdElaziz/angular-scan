import { isDevMode } from '@angular/core';
import type { AngularScanOptions } from './models/AngularScanOptions';
import type { Badge } from './models/Badge';
import { createCanvasOverlay } from './overlay/canvas-overlay';
import { createTickProfiler } from './utils/create-tick-profiler/create-tick-profiler';
import { getNgDebugApi } from './utils/ng-debug/ng-debug';

/**
 * Starts angular-scan when you can't change the app providers, for example in
 * micro-frontends or third-party apps. Call it before `bootstrapApplication()`
 *
 * ```ts
 * // main.ts
 * import { scan } from 'angular-scan';
 * scan();
 * bootstrapApplication(AppComponent, appConfig);
 * ```
 *
 * @returns A function that stops the scan and removes the overlay
 */
export function scan(options: AngularScanOptions = {}): () => void {
  if (!isDevMode()) {
    return () => {};
  }
  if (typeof window === 'undefined') {
    return () => {};
  }
  if (options.enabled === false) {
    return () => {};
  }

  const ng = getNgDebugApi();
  if (!ng) {
    console.warn(
      '[angular-scan] Angular debug APIs (window.ng) not available. ' +
        'Ensure you are running in development mode.',
    );
    return () => {};
  }

  const durationMs = options.flashDurationMs ?? 500;
  const showBadges = options.showBadges !== false;
  const badges = new Map<Element, Badge>();
  const overlay = createCanvasOverlay(document, window, () => (showBadges ? badges.values() : []));

  const teardown = createTickProfiler({
    ng,
    body: document.body,
    onUpdates: (updates) => {
      queueMicrotask(() => {
        for (const host of badges.keys()) {
          if (!host.isConnected) badges.delete(host);
        }
        for (const { hostElement: host, kind } of updates) {
          const { renders, wasted } = badges.get(host) ?? { renders: 0, wasted: 0 };
          badges.set(host, {
            host,
            renders: renders + 1,
            wasted: wasted + (kind === 'unnecessary' ? 1 : 0),
          });
          overlay.flash(host, kind, durationMs);
        }
      });
    },
  });

  return () => {
    teardown();
    overlay.detach();
  };
}
