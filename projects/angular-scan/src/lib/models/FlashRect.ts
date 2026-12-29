import type { RenderKind } from './RenderKind';

export interface FlashRect {
  element: Element;
  kind: RenderKind;
  startTime: number;
  durationMs: number;
}
