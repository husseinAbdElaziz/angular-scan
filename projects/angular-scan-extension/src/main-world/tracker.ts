import type { Why } from '../../../angular-scan/src/lib/utils/why-tracker/why-tracker';
import type { SourceLocation, WhyCount } from '@shared/messages';

const TIMESTAMP_CAP = 200;
/** Enough to understand a component, and the report stays small */
const MAX_REASONS = 20;

export interface ComponentEntry {
  id: string;
  name: string;
  host: Element;
  renders: number;
  wasted: number;
  /** Time Angular spent on it, without the time of its child components */
  ms: number;
  /** The part of `ms` that the wasted renders took */
  wastedMs: number;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: Set<string>;
  why: Map<string, WhyCount>;
  timestamps: number[];
  sourceLocation: SourceLocation | null;
}

export class Tracker {
  private readonly byInstance = new WeakMap<object, ComponentEntry>();
  private readonly entries = new Set<ComponentEntry>();
  private readonly byId = new Map<string, ComponentEntry>();
  private nextId = 1;

  ensure(
    instance: object,
    host: Element,
    name: string,
    sourceLocation: SourceLocation | null,
  ): ComponentEntry {
    let entry = this.byInstance.get(instance);
    if (entry) return entry;
    const id = `c${this.nextId++}`;
    entry = {
      id,
      name,
      host,
      renders: 0,
      wasted: 0,
      ms: 0,
      wastedMs: 0,
      newCopies: new Set(),
      why: new Map(),
      timestamps: [],
      sourceLocation,
    };
    this.byInstance.set(instance, entry);
    this.entries.add(entry);
    this.byId.set(id, entry);
    return entry;
  }

  recordRender(entry: ComponentEntry, at: number): void {
    entry.timestamps.push(at);
    if (entry.timestamps.length > TIMESTAMP_CAP) {
      entry.timestamps.splice(0, entry.timestamps.length - TIMESTAMP_CAP);
    }
  }

  recordWhy(entry: ComponentEntry, { kind, name }: Why): void {
    const key = `${kind} ${name ?? ''}`;
    const reason = entry.why.get(key);
    if (reason) reason.count++;
    else if (entry.why.size < MAX_REASONS) entry.why.set(key, { kind, name, count: 1 });
  }

  byIdLookup(id: string): ComponentEntry | undefined {
    return this.byId.get(id);
  }

  prune(): void {
    for (const entry of this.entries) {
      if (!entry.host.isConnected) {
        this.entries.delete(entry);
        this.byId.delete(entry.id);
      }
    }
  }

  list(): ComponentEntry[] {
    this.prune();
    return [...this.entries];
  }

  reset(): void {
    for (const entry of this.entries) {
      entry.renders = 0;
      entry.wasted = 0;
      entry.ms = 0;
      entry.wastedMs = 0;
      entry.newCopies.clear();
      entry.why.clear();
      entry.timestamps = [];
    }
  }
}
