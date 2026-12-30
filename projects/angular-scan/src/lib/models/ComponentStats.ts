import type { WhyCount } from '../utils/why-tracker/why-tracker';
import type { RenderKind } from './RenderKind';

/** The render counts of one component */
export interface ComponentStats {
  componentName: string;
  hostElement: Element;
  totalRenders: number;
  unnecessaryRenders: number;
  lastRenderKind: RenderKind;
  lastRenderTimestamp: number;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: readonly string[];
  /** Time Angular spent on it, without the time of its child components */
  ms: number;
  /** The part of `ms` that the wasted renders took */
  wastedMs: number;
  /** Why it rendered, with a count per reason */
  why: readonly WhyCount[];
}
