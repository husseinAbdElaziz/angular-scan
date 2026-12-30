import { readSignal } from '../read-signal/read-signal';

export type WhyKind =
  /** It is new on the page */
  | 'first'
  /** An input has a new value */
  | 'input'
  /** One of its own fields, or a field of its service, has a new value */
  | 'field'
  /** Something changed, but we can't see what */
  | 'unknown'
  /** Wasted: an input has a new value, but the page is the same */
  | 'input-no-effect'
  /** Wasted: it is not OnPush, so Angular checks it every time */
  | 'not-on-push'
  /** Wasted: it is OnPush, but an event or `markForCheck()` asked for the check */
  | 'asked';

export interface Why {
  kind: WhyKind;
  /** The input or field, like `items` or `store.user` */
  name?: string;
}

/** How many times a component rendered for the same reason */
export interface WhyCount extends Why {
  count: number;
}

/** The agent report and the extension popup show this many reasons */
export const MAX_REASONS = 5;

/** The reasons that happened most often, most often first */
export function topReasons(why: readonly WhyCount[]): WhyCount[] {
  return [...why].sort((a, b) => b.count - a.count).slice(0, MAX_REASONS);
}

/** Adds two lists of reasons. The same reason in both is counted together */
export function addReasons(a: readonly WhyCount[], b: readonly WhyCount[]): WhyCount[] {
  const total = new Map<string, WhyCount>();
  for (const reason of [...a, ...b]) {
    const key = `${reason.kind} ${reason.name ?? ''}`;
    total.set(key, { ...reason, count: reason.count + (total.get(key)?.count ?? 0) });
  }
  return [...total.values()];
}

export interface WhyTracker {
  /** Call for components that were on the page before the scan started */
  remember(instance: object): void;
  /** Says why a component rendered. Call it once per render, at the end of the tick */
  explain(instance: object, didWork: boolean): Why[];
  /** Call when a new tick starts */
  clear(): void;
}

type Fields = Map<string, unknown>;

interface Snapshot {
  own: Fields;
  /** Fields of the services and forms that the component holds */
  services: Map<string, Fields>;
}

/** Bigger objects are not services, and reading them costs too much */
const MAX_SERVICE_FIELDS = 60;

export function createWhyTracker(): WhyTracker {
  const last = new WeakMap<object, Snapshot>();
  // Many components share the same service, so read it once per tick
  const services = new Map<object, Fields>();

  function takeSnapshot(instance: object): Snapshot {
    const snapshot: Snapshot = { own: readFields(instance, '__'), services: new Map() };
    for (const [name, value] of snapshot.own) {
      if (!isService(value)) continue;
      let fields = services.get(value);
      if (!fields) {
        fields = readFields(value, '_');
        services.set(value, fields);
      }
      snapshot.services.set(name, fields);
    }
    return snapshot;
  }

  return {
    remember(instance) {
      last.set(instance, takeSnapshot(instance));
    },

    explain(instance, didWork) {
      const old = last.get(instance);
      const current = takeSnapshot(instance);
      last.set(instance, current);
      if (!old) return [{ kind: 'first' }];

      const { inputs, onPush } = readDefinition(instance);
      const changed = changedNames(old.own, current.own);
      if (!didWork) {
        const newInputs = changed.filter((name) => inputs.has(name));
        if (newInputs.length === 0) return [{ kind: onPush ? 'asked' : 'not-on-push' }];
        return newInputs.map((name) => ({ kind: 'input-no-effect', name }));
      }
      if (changed.length > 0) {
        return changed.map((name) => ({ kind: inputs.has(name) ? 'input' : 'field', name }));
      }
      const inServices = [...current.services].flatMap(([service, fields]) =>
        changedNames(old.services.get(service), fields).map((name) => `${service}.${name}`),
      );
      if (inServices.length === 0) return [{ kind: 'unknown' }];
      return inServices.map((name) => ({ kind: 'field', name }));
    },

    clear() {
      services.clear();
    },
  };
}

function changedNames(old: Fields | undefined, current: Fields): string[] {
  // The same service in the same tick, so there is nothing to compare
  if (!old || old === current) return [];
  return [...current.keys()].filter((name) => !Object.is(old.get(name), current.get(name)));
}

/** Reads the fields and the values of the signals. Names with `skipPrefix` are internal */
function readFields(owner: object, skipPrefix: string): Fields {
  const fields: Fields = new Map();
  for (const name of Object.keys(owner)) {
    if (name.startsWith(skipPrefix)) continue;
    try {
      fields.set(name, readSignal((owner as Record<string, unknown>)[name]));
    } catch {
      // A getter can throw
    }
  }
  return fields;
}

/** Services, stores and forms are class instances. Plain data is compared as one value */
function isService(value: unknown): value is object {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  if (value instanceof Node) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  if (proto === Object.prototype || proto === null) return false;
  return Object.keys(value).length <= MAX_SERVICE_FIELDS;
}

interface Definition {
  inputs: ReadonlySet<string>;
  onPush: boolean;
}

interface AngularDef {
  onPush?: boolean;
  inputs?: Record<string, unknown> | null;
}

const NO_DEFINITION: Definition = { inputs: new Set(), onPush: false };
// All copies of a component have the same definition, so read it once
const definitions = new WeakMap<AngularDef, Definition>();

function readDefinition(instance: object): Definition {
  const { ɵcmp: def } = instance.constructor as { ɵcmp?: AngularDef };
  if (!def) return NO_DEFINITION;
  let definition = definitions.get(def);
  if (!definition) {
    // Angular saves an input as `alias: [fieldName, ...]`
    const inputs = Object.values(def.inputs ?? {}).map((input) =>
      String(Array.isArray(input) ? input[0] : input),
    );
    definition = { inputs: new Set(inputs), onPush: !!def.onPush };
    definitions.set(def, definition);
  }
  return definition;
}
