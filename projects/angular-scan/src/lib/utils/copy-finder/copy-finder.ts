import { displayName } from '../display-name/display-name';
import { readSignal } from '../read-signal/read-signal';

/** Compare at most this many values in one tick, so big data can't slow the app down */
const MAX_COMPARES = 10_000;
/** An object can point to itself, so stop at some depth */
const MAX_DEPTH = 10;

/** A component that holds the copy, and the input it came in */
export interface CopyReceiver {
  instance: object;
  /** Like `ItemList.items` */
  name: string;
}

export interface CopyFinder {
  /** True if `value` is a new object with the same content as `old` */
  isCopy(old: unknown, value: unknown): boolean;
  /** The first component after `sender` that got the value. `checked` lists them in the order of the tick */
  receiver(
    value: unknown,
    sender: object,
    checked: () => Iterable<object>,
  ): CopyReceiver | undefined;
  /** Call when a new tick starts */
  clear(): void;
}

export function createCopyFinder(): CopyFinder {
  let comparesLeft = MAX_COMPARES;
  // The same pair comes back for each component that passes the value down
  const known = new Map<unknown, { old: unknown; isCopy: boolean }>();
  let holders: Map<unknown, CopyReceiver[]> | null = null;
  let order = new Map<object, number>();

  function sameContent(a: unknown, b: unknown, depth = 0): boolean {
    if (Object.is(a, b)) return true;
    if (--comparesLeft < 0 || depth > MAX_DEPTH) return false;
    if (Array.isArray(a) && Array.isArray(b)) {
      return a.length === b.length && a.every((item, i) => sameContent(item, b[i], depth + 1));
    }
    if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
    if (!isPlainObject(a) || !isPlainObject(b)) return false;
    const keys = Object.keys(a);
    return (
      keys.length === Object.keys(b).length &&
      keys.every((key) => Object.hasOwn(b, key) && sameContent(a[key], b[key], depth + 1))
    );
  }

  return {
    isCopy(old, value) {
      if (typeof value !== 'object' || value === null) return false;
      const answer = known.get(value);
      if (answer && answer.old === old) return answer.isCopy;
      const isCopy = sameContent(old, value);
      known.set(value, { old, isCopy });
      return isCopy;
    },

    receiver(value, sender, checked) {
      if (!holders) {
        holders = new Map();
        order = new Map();
        for (const instance of checked()) {
          order.set(instance, order.size);
          addHeldObjects(instance, holders);
        }
      }
      const senderPosition = order.get(sender) ?? -1;
      return holders.get(value)?.find((h) => order.get(h.instance)! > senderPosition);
    },

    clear() {
      comparesLeft = MAX_COMPARES;
      known.clear();
      holders = null;
      order.clear();
    },
  };
}

function addHeldObjects(instance: object, holders: Map<unknown, CopyReceiver[]>): void {
  for (const [key, field] of Object.entries(instance)) {
    const value = readSignal(field);
    if (typeof value !== 'object' || value === null) continue;
    const name = `${displayName(instance.constructor.name)}.${key}`;
    const list = holders.get(value);
    if (list) list.push({ instance, name });
    else holders.set(value, [{ instance, name }]);
  }
}

/** Class instances can hide state that we can't compare */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
