import { displayName } from '../../../angular-scan/src/lib/utils/display-name/display-name';
import { addReasons } from '../../../angular-scan/src/lib/utils/why-tracker/why-tracker';
import type { ComponentReport, SourceLocation, WhyCount } from './messages';

/** All copies of one component on the page, shown as one row */
export interface ComponentGroup {
  key: string;
  name: string;
  ids: string[];
  renders: number;
  wasted: number;
  perSecond: number;
  newCopies: string[];
  why: WhyCount[];
  source: SourceLocation | null;
}

export function groupComponents(rows: ComponentReport[]): ComponentGroup[] {
  const groups = new Map<string, ComponentGroup>();
  for (const row of rows) {
    const key = `${row.name}|${row.sourceLocation?.file ?? ''}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        name: displayName(row.name),
        ids: [],
        renders: 0,
        wasted: 0,
        perSecond: 0,
        newCopies: [],
        why: [],
        source: row.sourceLocation,
      };
      groups.set(key, group);
    }
    group.ids.push(row.id);
    group.renders += row.renders;
    group.wasted += row.wasted;
    group.perSecond += row.rps5s;
    group.newCopies = [...new Set([...group.newCopies, ...row.newCopies])];
    group.why = addReasons(group.why, row.why);
  }
  return [...groups.values()];
}
