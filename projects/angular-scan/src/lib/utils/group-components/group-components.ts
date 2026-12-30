import type { ComponentStats } from '../../models/ComponentStats';
import { displayName } from '../display-name/display-name';
import { addReasons, type WhyCount } from '../why-tracker/why-tracker';

/** All copies of one component on the page, shown as one row */
export interface ComponentGroup {
  name: string;
  copies: number;
  renders: number;
  wasted: number;
  /** Time Angular spent on it, without the time of its child components */
  ms: number;
  /** The part of `ms` that the wasted renders took */
  wastedMs: number;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: string[];
  why: WhyCount[];
  /** The element of each copy */
  hosts: Element[];
}

/** What `groupComponents` needs to know about one copy */
export type GroupInput = Pick<
  ComponentStats,
  | 'componentName'
  | 'hostElement'
  | 'totalRenders'
  | 'unnecessaryRenders'
  | 'ms'
  | 'wastedMs'
  | 'newCopies'
  | 'why'
>;

/** Groups the components by name, most wasted first */
export function groupComponents(components: readonly GroupInput[]): ComponentGroup[] {
  const groups = new Map<string, ComponentGroup>();
  for (const component of components) {
    const name = displayName(component.componentName);
    let group = groups.get(name);
    if (!group) {
      group = { name, copies: 0, renders: 0, wasted: 0, ms: 0, wastedMs: 0, newCopies: [], why: [], hosts: [] };
      groups.set(name, group);
    }
    group.copies++;
    group.renders += component.totalRenders;
    group.wasted += component.unnecessaryRenders;
    group.ms += component.ms;
    group.wastedMs += component.wastedMs;
    group.hosts.push(component.hostElement);
    if (component.newCopies.length > 0) {
      group.newCopies = [...new Set([...group.newCopies, ...component.newCopies])];
    }
    if (component.why.length > 0) group.why = addReasons(group.why, component.why);
  }
  return [...groups.values()].sort((a, b) => b.wasted - a.wasted || b.renders - a.renders);
}
