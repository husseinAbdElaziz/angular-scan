import type { RenderKind } from './RenderKind';

export interface PendingUpdate {
  instance: object;
  hostElement: Element;
  kind: RenderKind;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: readonly string[];
}
