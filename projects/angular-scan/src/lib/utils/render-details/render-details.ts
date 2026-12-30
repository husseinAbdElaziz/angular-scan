import type { ComponentStats } from '../../models/ComponentStats';
import type { PendingUpdate } from '../../models/PendingUpdate';
import { addReasons } from '../why-tracker/why-tracker';

/** What a component collects over its renders, next to the two counts */
export type RenderDetails = Pick<ComponentStats, 'newCopies' | 'ms' | 'wastedMs' | 'why'>;

const NO_RENDERS: RenderDetails = { newCopies: [], ms: 0, wastedMs: 0, why: [] };

/** Adds one render to what the component has so far */
export function addRenderDetails(
  prev: RenderDetails = NO_RENDERS,
  { kind, newCopies, ms, why }: Pick<PendingUpdate, 'kind' | 'newCopies' | 'ms' | 'why'>,
): RenderDetails {
  return {
    // Most renders have no new copy, so keep the list as it is for them
    newCopies:
      newCopies.length > 0 ? [...new Set([...prev.newCopies, ...newCopies])] : prev.newCopies,
    ms: prev.ms + ms,
    wastedMs: prev.wastedMs + (kind === 'unnecessary' ? ms : 0),
    why: addReasons(
      prev.why,
      why.map((reason) => ({ ...reason, count: 1 })),
    ),
  };
}
