import { Injectable, signal } from '@angular/core';
import type { ComponentStats } from '../../models/ComponentStats';
import type { RenderKind } from '../../models/RenderKind';
import { addReasons, type Why } from '../../utils/why-tracker/why-tracker';

@Injectable({ providedIn: 'root' })
export class ComponentTracker {
  private readonly byInstance = new WeakMap<object, ComponentStats>();
  private readonly byElement = new Map<Element, object>();
  /** We can't loop over a WeakMap, so reset() uses this to know what to delete */
  private readonly trackedInstances = new Set<object>();

  readonly totalRenders = signal(0);
  readonly totalUnnecessary = signal(0);
  readonly trackedComponents = signal<readonly ComponentStats[]>([]);

  recordRender(
    instance: object,
    hostElement: Element,
    kind: RenderKind,
    newCopies: readonly string[] = [],
    ms = 0,
    why: readonly Why[] = [],
  ): ComponentStats {
    const DEFAULT = {
      componentName: instance.constructor.name,
      hostElement,
      totalRenders: 0,
      unnecessaryRenders: 0,
      lastRenderKind: kind,
      lastRenderTimestamp: 0,
      newCopies: [],
      ms: 0,
      wastedMs: 0,
      why: [],
    };
    const prev = this.byInstance.get(instance) ?? DEFAULT;

    const isUnnecessary = kind === 'unnecessary';
    const next: ComponentStats = {
      ...prev,
      totalRenders: prev.totalRenders + 1,
      unnecessaryRenders: prev.unnecessaryRenders + (isUnnecessary ? 1 : 0),
      lastRenderKind: kind,
      lastRenderTimestamp: Date.now(),
      newCopies: [...new Set([...prev.newCopies, ...newCopies])],
      ms: prev.ms + ms,
      wastedMs: prev.wastedMs + (isUnnecessary ? ms : 0),
      why: addReasons(prev.why, why.map((reason) => ({ ...reason, count: 1 }))),
    };

    this.byInstance.set(instance, next);
    this.byElement.set(hostElement, instance);
    this.trackedInstances.add(instance);

    this.totalRenders.update((n) => n + 1);
    if (isUnnecessary) {
      this.totalUnnecessary.update((n) => n + 1);
    }

    return next;
  }

  snapshotTrackedComponents(): void {
    this.pruneDisconnectedHosts();
    const list: ComponentStats[] = [];
    for (const [, instance] of this.byElement) {
      const stats = this.byInstance.get(instance);
      if (stats) {
        list.push(stats);
      }
    }
    this.trackedComponents.set(list);
  }

  reset(): void {
    for (const instance of this.trackedInstances) {
      this.byInstance.delete(instance);
    }
    this.trackedInstances.clear();
    this.byElement.clear();
    this.totalRenders.set(0);
    this.totalUnnecessary.set(0);
    this.trackedComponents.set([]);
  }

  private pruneDisconnectedHosts(): void {
    for (const [el, instance] of this.byElement) {
      if (!el.isConnected) {
        this.byElement.delete(el);
        this.byInstance.delete(instance);
        this.trackedInstances.delete(instance);
      }
    }
  }
}
