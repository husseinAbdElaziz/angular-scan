import type { NgDebugApi } from '../../models/NgDebugApi';
import { displayName } from '../display-name/display-name';

/** What the code says about a component, and where it is used on the page */
export interface ComponentFacts {
  /** How to use it in a template, like `app-item` or `button[appSave]` */
  selector?: string;
  onPush?: boolean;
  /** The components that have it in their template. Empty for the root */
  parents: string[];
}

interface ComponentDef {
  onPush?: boolean;
  selectors?: unknown;
}

/** Reads the facts of one component. `hosts` are the elements of all its copies */
export function readComponentFacts(
  ng: Pick<NgDebugApi, 'getComponent' | 'getOwningComponent'>,
  hosts: readonly Element[],
): ComponentFacts {
  const parents = new Set<string>();
  let def: ComponentDef | undefined;
  for (const host of hosts) {
    // A host that left the page makes Angular throw
    try {
      def ??= (ng.getComponent(host)?.constructor as { ɵcmp?: ComponentDef } | undefined)?.ɵcmp;
      const parent = ng.getOwningComponent(host);
      if (parent) parents.add(displayName(parent.constructor.name));
    } catch {
      continue;
    }
  }
  if (!def) return { parents: [...parents] };
  return { selector: readSelector(def.selectors), onPush: !!def.onPush, parents: [...parents] };
}

/** Angular saves `button[appSave]` as `[['button', 'appSave', '']]` */
function readSelector(selectors: unknown): string | undefined {
  const first: unknown = Array.isArray(selectors) ? selectors[0] : null;
  if (!Array.isArray(first)) return undefined;
  let selector = String(first[0] ?? '');
  // After the tag come pairs of attribute and value. A number starts the classes and `:not()`
  for (let i = 1; i + 1 < first.length && typeof first[i] === 'string'; i += 2) {
    selector += first[i + 1] ? `[${first[i]}="${first[i + 1]}"]` : `[${first[i]}]`;
  }
  return selector || undefined;
}
