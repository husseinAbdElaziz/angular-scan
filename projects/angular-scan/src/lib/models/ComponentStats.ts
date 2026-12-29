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
}
