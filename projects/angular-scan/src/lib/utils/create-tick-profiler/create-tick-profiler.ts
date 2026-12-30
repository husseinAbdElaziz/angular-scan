import type { TickProfilerOptions } from '../../models/TickProfilerOptions';
import { PROFILER_EVENTS as PE } from '../../models/ProfilerEvents';
import { createBindingTracker } from '../binding-tracker/binding-tracker';
import { buildMutatedHosts } from '../build-mutated-hosts/build-mutated-hosts';
import { collectTickUpdates } from '../collect-tick-updates/collect-tick-updates';
import { createRenderTimer } from '../render-timer/render-timer';
import { createWhyTracker } from '../why-tracker/why-tracker';

/** Tells `onUpdates` what Angular checked in each tick. Returns a function that stops it */
export function createTickProfiler({
  ng,
  body,
  shouldTrack = () => true,
  onUpdates,
  runs,
}: TickProfilerOptions): () => void {
  let inTick = false;
  let inSyncPhase = false;
  const mutatedNodes = new Set<Node>();
  const tickInstances = new Set<object>();
  const bindings = createBindingTracker(ng);
  const why = createWhyTracker();
  const timer = createRenderTimer();

  // Components that are on the page before the scan starts are not new
  for (const element of body.querySelectorAll('*')) {
    try {
      const instance = ng.getComponent(element);
      if (instance) why.remember(instance);
    } catch { /* Not an Angular element */ }
  }

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      mutatedNodes.add(r.target);
      r.addedNodes.forEach((n) => mutatedNodes.add(n));
      r.removedNodes.forEach((n) => mutatedNodes.add(n));
    }
  });

  const removeProfiler = ng.ɵsetProfiler((event, instance, context) => {
    switch (event) {
      case PE.ChangeDetectionStart:
        if (inTick) {
          break;
        }
        inTick = true;
        mutatedNodes.clear();
        tickInstances.clear();
        bindings.clear();
        why.clear();
        observer.observe(body, {
          subtree: true, childList: true, attributes: true, characterData: true,
        });
        timer.runStart();
        break;

      case PE.OutputStart:
        // A listener inside a run did not start that run
        if (!inTick) runs?.listener(context);
        break;

      // Angular checks everything a second time in dev mode. Only the first time counts
      case PE.ComponentStart:
        if (inSyncPhase) timer.start();
        break;

      case PE.ComponentEnd:
        if (inSyncPhase) timer.end(instance);
        break;

      case PE.ChangeDetectionSyncStart:
        inSyncPhase = true;
        break;

      case PE.ChangeDetectionSyncEnd:
        inSyncPhase = false;
        break;

      case PE.TemplateCreateStart:
        if (instance && shouldTrack(instance)) {
          bindings.created(instance);
        }
        break;

      case PE.TemplateUpdateStart:
        if (inSyncPhase && instance && shouldTrack(instance)) {
          tickInstances.add(instance);
          timer.skip(() => bindings.beforeUpdate(instance));
        }
        break;

      case PE.ChangeDetectionEnd: {
        if (!inTick) {
          break;
        }
        // Stop the clock first, so our own work below is not counted
        const ms = timer.runEnd();
        inTick = false;
        inSyncPhase = false;

        const pending = observer.takeRecords();
        for (const r of pending) {
          mutatedNodes.add(r.target);
          r.addedNodes.forEach((n) => mutatedNodes.add(n));
          r.removedNodes.forEach((n) => mutatedNodes.add(n));
        }
        observer.disconnect();

        const mutatedHosts = buildMutatedHosts(mutatedNodes, body, ng);
        const updates = collectTickUpdates(
          tickInstances,
          mutatedHosts,
          ng,
          bindings.check,
          (instance, didWork) => ({
            ms: timer.msOf(instance),
            why: why.explain(instance, didWork),
          }),
        );
        let wasted = 0;
        let wastedMs = 0;
        for (const update of updates) {
          if (update.kind !== 'unnecessary') continue;
          wasted++;
          wastedMs += update.ms;
        }
        runs?.add({ ms, renders: updates.length, wasted, wastedMs });
        onUpdates(updates);
        break;
      }
    }
  });

  return () => {
    removeProfiler();
    observer.disconnect();
  };
}
