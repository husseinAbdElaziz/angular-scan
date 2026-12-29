import type { NgDebugApi } from '../../models/NgDebugApi';
import type { PendingUpdate } from '../../models/PendingUpdate';
import type { BindingTracker } from '../binding-tracker/binding-tracker';

/** Says for each checked component if its render was needed or wasted */
export function collectTickUpdates(
  instances: Set<object>,
  mutatedHosts: Set<Element>,
  ng: NgDebugApi,
  check: BindingTracker['check'] = (_, host, mutated) => ({
    didWork: mutated.has(host),
    newCopies: [],
  }),
): PendingUpdate[] {
  const updates: PendingUpdate[] = [];

  for (const instance of instances) {
    try {
      const hostElement = ng.getHostElement(instance);
      // With `@if (expr; as x)` Angular can send a directive on an <ng-template> here
      // Its host is a comment node, not an Element
      if (!(hostElement instanceof Element)) continue;
      const { didWork, newCopies } = check(instance, hostElement, mutatedHosts);
      updates.push({ instance, hostElement, kind: didWork ? 'render' : 'unnecessary', newCopies });
    } catch { /* The component is gone */ }
  }

  return updates;
}
