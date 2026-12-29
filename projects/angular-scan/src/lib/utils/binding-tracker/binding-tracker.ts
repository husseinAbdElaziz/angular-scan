import type { NgDebugApi } from '../../models/NgDebugApi';
import { createCopyFinder } from '../copy-finder/copy-finder';

/**
 * Finds out if a check gave a component real work to do.
 *
 * DOM changes alone are not enough. A new input for a child, or a new `[value]`
 * on an `<input>`, is real work, but a MutationObserver can't see it
 */
export interface BindingTracker {
  /** Call when a component template is created */
  created(instance: object): void;
  /** Call right before a component template is updated */
  beforeUpdate(instance: object): void;
  /** Tells what the render did. Ask for parents before their children */
  check(instance: object, host: Element, mutatedHosts: ReadonlySet<Element>): RenderCheck;
  /** Call when a new tick starts */
  clear(): void;
}

export interface RenderCheck {
  /** False if the render was wasted: nothing changed, or there were only new copies of the same data */
  didWork: boolean;
  /** Inputs that got a new copy of the same data from this component, like `ItemList.items` */
  newCopies: string[];
}

const UNKNOWN_INPUT = 'a directive or element';

interface Change {
  oldValue: unknown;
  value: unknown;
}

// Angular keeps each view as an array (LView) and saves the binding values in it
// These two positions are the same in Angular 20, 21 and 22
// If they move one day, `isView` returns false and only DOM changes count
const TVIEW = 1;
const PARENT = 3;

type View = unknown[];
type Bindings = Map<View, unknown[]>;

interface TemplateInfo {
  bindingStartIndex: number;
  expandoStartIndex: number;
}

interface NgContext {
  lView?: View | null;
  nodeIndex?: number;
}

export function createBindingTracker(ng: Pick<NgDebugApi, 'getHostElement'>): BindingTracker {
  const waitingForFirstUpdate = new WeakSet<object>();
  const isNew = new Set<object>();
  const before = new Map<object, Bindings>();
  const copies = createCopyFinder();
  const reported = new Set<unknown>();
  const changesOf = new Map<object, Change[] | null>();

  /** The elements that changed in this tick, and all their parents */
  let touched: Set<Node> | null = null;

  /** The changed bindings, or null if `@if` or `@for` added or removed views */
  function getChanges(instance: object): Change[] | null {
    let changes = changesOf.get(instance);
    if (changes === undefined) {
      const old = before.get(instance);
      const current = old && readComponentBindings(instance, ng);
      changes = current ? findChanges(old, current) : [];
      changesOf.set(instance, changes);
    }
    return changes;
  }

  /** Hosts that got a new text, number or boolean. The DOM doesn't show a new `[value]` */
  function hostsWithNewValues(): Element[] {
    return [...before.keys()]
      .filter((instance) => getChanges(instance)?.some(({ value }) => Object(value) !== value))
      .map((instance) => ng.getHostElement(instance))
      .filter((host) => host !== null);
  }

  function changedInside(element: Element, mutatedHosts: ReadonlySet<Element>): boolean {
    if (!touched) {
      touched = new Set();
      for (const host of [...mutatedHosts, ...hostsWithNewValues()]) {
        for (let node: Node | null = host; node && !touched.has(node); node = node.parentNode) {
          touched.add(node);
        }
      }
    }
    return touched.has(element);
  }

  /** Returns who got the copy, or null if the value is really new */
  function findCopy(
    { oldValue, value }: Change,
    sender: object,
    host: Element,
    mutatedHosts: ReadonlySet<Element>,
  ): { receiver?: string } | null {
    try {
      if (!copies.isCopy(oldValue, value)) return null;
      const receiver = copies.receiver(value, sender, () => [...before.keys(), ...isNew]);
      // With `items.push(x); items = [...items]` the old array has the new item too
      // It looks like a copy, but the page changed where it went
      const target = receiver ? ng.getHostElement(receiver.instance) : host;
      if (target && changedInside(target, mutatedHosts)) return null;
      return { receiver: receiver?.name };
    } catch {
      return null;
    }
  }

  return {
    created(instance) {
      // With `@if (name(); as n)` Angular can send a plain string here
      if (typeof instance === 'object') waitingForFirstUpdate.add(instance);
    },

    beforeUpdate(instance) {
      // One tick can update the same component more than once. Keep the first values
      if (isNew.has(instance) || before.has(instance)) return;
      if (waitingForFirstUpdate.delete(instance)) {
        isNew.add(instance);
        return;
      }
      const bindings = readComponentBindings(instance, ng);
      if (bindings) before.set(instance, bindings);
    },

    check(instance, host, mutatedHosts) {
      const changes = getChanges(instance);
      if (!changes) return { didWork: true, newCopies: [] };

      let didWork = mutatedHosts.has(host) || isNew.has(instance);
      let madeCopy = false;
      const newCopies: string[] = [];
      for (const change of changes) {
        const copy = findCopy(change, instance, host, mutatedHosts);
        if (!copy) {
          didWork = true;
          continue;
        }
        // Only the first component made the copy. The others just pass it down
        if (reported.has(change.value)) continue;
        reported.add(change.value);
        madeCopy = true;
        if (copy.receiver) newCopies.push(copy.receiver);
      }
      // A directive or a DOM property can get the copy too. Then we don't know the name
      if (madeCopy && newCopies.length === 0) newCopies.push(UNKNOWN_INPUT);
      return { didWork, newCopies };
    },

    clear() {
      isNew.clear();
      before.clear();
      copies.clear();
      reported.clear();
      changesOf.clear();
      touched = null;
    },
  };
}

function readComponentBindings(
  instance: object,
  ng: Pick<NgDebugApi, 'getHostElement'>,
): Bindings | null {
  // This runs inside Angular's change detection, so it must never throw
  try {
    // Rows of `@for` have no context. Skip them, asking Angular for their host throws
    if (!('__ngContext__' in instance)) return null;
    // After this call the host element knows where the component view is
    // The component itself doesn't always know it, so read it from the host
    const host = ng.getHostElement(instance) as { __ngContext__?: NgContext } | null;
    const context = host?.__ngContext__;
    const slot = context?.lView?.[context.nodeIndex ?? -1];
    // If the component injects ViewContainerRef, its view is the first item of a container
    const view = isContainer(slot) ? slot[0] : slot;
    return isView(view) ? readBindings(view, new Map()) : null;
  } catch {
    return null;
  }
}

/** Reads the values of a view and of the `@if`, `@for` and `<ng-template>` views inside it */
function readBindings(view: View, result: Bindings): Bindings {
  const { bindingStartIndex, expandoStartIndex } = view[TVIEW] as TemplateInfo;
  result.set(view, view.slice(bindingStartIndex, expandoStartIndex));

  for (let i = 0; i < bindingStartIndex; i++) {
    const container = view[i];
    if (!isContainer(container) || container[PARENT] !== view) continue;
    for (const child of container) {
      if (isView(child) && child[PARENT] === container && !result.has(child)) {
        readBindings(child, result);
      }
    }
  }
  return result;
}

/** Returns the values that are not the same object as before, or null if the views changed */
function findChanges(old: Bindings, current: Bindings): Change[] | null {
  if (old.size !== current.size) return null;
  const changes: Change[] = [];
  for (const [view, values] of current) {
    const oldValues = old.get(view);
    if (!oldValues) return null;
    values.forEach((value, i) => {
      if (!Object.is(value, oldValues[i])) changes.push({ oldValue: oldValues[i], value });
    });
  }
  return changes;
}

function isView(value: unknown): value is View {
  if (!Array.isArray(value)) return false;
  const info = value[TVIEW] as Partial<TemplateInfo> | null | undefined;
  return typeof info?.bindingStartIndex === 'number' && typeof info.expandoStartIndex === 'number';
}

function isContainer(value: unknown): value is unknown[] {
  return Array.isArray(value) && value[1] === true;
}
