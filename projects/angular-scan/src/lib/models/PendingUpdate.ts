import type { Why } from '../utils/why-tracker/why-tracker';
import type { RenderKind } from './RenderKind';

export interface PendingUpdate {
  instance: object;
  hostElement: Element;
  kind: RenderKind;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: readonly string[];
  /** Time Angular spent on it in this run, without its child components */
  ms: number;
  why: readonly Why[];
}
