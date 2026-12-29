import type { TickProfilerOptions } from '../../models/TickProfilerOptions';
import { PROFILER_EVENTS as PE } from '../../models/ProfilerEvents';
import { createBindingTracker } from '../binding-tracker/binding-tracker';
import { buildMutatedHosts } from '../build-mutated-hosts/build-mutated-hosts';
import { collectTickUpdates } from '../collect-tick-updates/collect-tick-updates';

/** Tells `onUpdates` what Angular checked in each tick. Returns a function that stops it */
export function createTickProfiler({
  ng,
  body,
  shouldTrack = () => true,
  onUpdates,
}: TickProfilerOptions): () => void {
  let inTick = false;
  let inSyncPhase = false;
  const mutatedNodes = new Set<Node>();
  const tickInstances = new Set<object>();
  const bindings = createBindingTracker(ng);

  const observer = new MutationObserver((records) => {
    for (const r of records) {
      mutatedNodes.add(r.target);
      r.addedNodes.forEach((n) => mutatedNodes.add(n));
      r.removedNodes.forEach((n) => mutatedNodes.add(n));
    }
  });

  const removeProfiler = ng.ɵsetProfiler((event, instance) => {
    switch (event) {
      case PE.ChangeDetectionStart:
        if (inTick) {
          break;
        }
        inTick = true;
        mutatedNodes.clear();
        tickInstances.clear();
        bindings.clear();
        observer.observe(body, {
          subtree: true, childList: true, attributes: true, characterData: true,
        });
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
          bindings.beforeUpdate(instance);
        }
        break;

      case PE.ChangeDetectionEnd: {
        if (!inTick) {
          break;
        }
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
        onUpdates(collectTickUpdates(tickInstances, mutatedHosts, ng, bindings.check));
        break;
      }
    }
  });

  return () => {
    removeProfiler();
    observer.disconnect();
  };
}
