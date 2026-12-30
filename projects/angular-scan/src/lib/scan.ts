import { isDevMode } from '@angular/core';
import type { AngularScanOptions } from './models/AngularScanOptions';
import type { Badge } from './models/Badge';
import type { ComponentStats } from './models/ComponentStats';
import { createCanvasOverlay } from './overlay/canvas-overlay';
import { connectAgentBridge } from './utils/agent-bridge/agent-bridge';
import { registerAgentTools, toLibReport } from './utils/agent-tools/agent-tools';
import { createTickProfiler } from './utils/create-tick-profiler/create-tick-profiler';
import { getNgDebugApi } from './utils/ng-debug/ng-debug';
import { createRunLog } from './utils/run-log/run-log';
import { addReasons } from './utils/why-tracker/why-tracker';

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
  // The badge shows only the counts, the rest is for the agent report
  type Details = Pick<ComponentStats, 'componentName' | 'newCopies' | 'ms' | 'wastedMs' | 'why'>;
  const badges = new Map<Element, Badge & Details>();
  const runs = createRunLog();
  const overlay = createCanvasOverlay(document, window, () => (showBadges ? badges.values() : []));

  const teardown = createTickProfiler({
    ng,
    body: document.body,
    runs,
    onUpdates: (updates) => {
      queueMicrotask(() => {
        for (const host of badges.keys()) {
          if (!host.isConnected) badges.delete(host);
        }
        for (const { instance, hostElement: host, kind, newCopies, ms, why } of updates) {
          const prev = badges.get(host);
          const isWasted = kind === 'unnecessary';
          badges.set(host, {
            host,
            componentName: instance.constructor.name,
            renders: (prev?.renders ?? 0) + 1,
            wasted: (prev?.wasted ?? 0) + (isWasted ? 1 : 0),
            newCopies: [...new Set([...(prev?.newCopies ?? []), ...newCopies])],
            ms: (prev?.ms ?? 0) + ms,
            wastedMs: (prev?.wastedMs ?? 0) + (isWasted ? ms : 0),
            why: addReasons(
              prev?.why ?? [],
              why.map((reason) => ({ ...reason, count: 1 })),
            ),
          });
          overlay.flash(host, kind, durationMs);
        }
      });
    },
  });

  const agentApi = {
    getReport: () =>
      toLibReport(
        ng,
        [...badges.values()].map((badge) => ({
          ...badge,
          hostElement: badge.host,
          totalRenders: badge.renders,
          unnecessaryRenders: badge.wasted,
        })),
        runs.read(),
      ),
    reset: () => {
      badges.clear();
      runs.reset();
    },
  };
  const removeAgentTools = registerAgentTools(window, agentApi);
  const closeAgentBridge = connectAgentBridge(window, agentApi, options.mcp);

  return () => {
    teardown();
    removeAgentTools();
    closeAgentBridge();
    overlay.detach();
  };
}
