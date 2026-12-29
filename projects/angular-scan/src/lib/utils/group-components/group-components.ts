import type { ComponentStats } from '../../models/ComponentStats';
import { displayName } from '../display-name/display-name';

/** All copies of one component on the page, shown as one row */
export interface ComponentGroup {
  name: string;
  copies: number;
  renders: number;
  wasted: number;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: string[];
}

/** Groups the components by name, most wasted first */
export function groupComponents(components: readonly ComponentStats[]): ComponentGroup[] {
  const groups = new Map<string, ComponentGroup>();
  for (const { componentName, totalRenders, unnecessaryRenders, newCopies } of components) {
    const name = displayName(componentName);
    const group = groups.get(name) ?? { name, copies: 0, renders: 0, wasted: 0, newCopies: [] };
    groups.set(name, {
      name,
      copies: group.copies + 1,
      renders: group.renders + totalRenders,
      wasted: group.wasted + unnecessaryRenders,
      newCopies: [...new Set([...group.newCopies, ...newCopies])],
    });
  }
  return [...groups.values()].sort((a, b) => b.wasted - a.wasted || b.renders - a.renders);
}
