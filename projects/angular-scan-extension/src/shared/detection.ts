import type { DetectionState } from './settings';

export interface NgDebugApi {
  getComponent: (el: Element) => object | null;
  getHostElement: (component: object) => Element | null;
  getOwningComponent: (el: Element) => object | null;
  getRootComponents?: (el?: Element) => object[];
  ɵsetProfiler: (
    callback: ((event: number, instance: object | null, context?: unknown) => void) | null,
  ) => () => void;
  getDirectiveMetadata?: (instance: object) => unknown;
}

declare global {
  interface Window {
    ng?: Partial<NgDebugApi>;
  }
}

export function getNgDebugApi(): NgDebugApi | null {
  if (typeof window === 'undefined') return null;
  const ng = window.ng;
  if (!ng || typeof ng !== 'object') return null;
  if (typeof ng.ɵsetProfiler !== 'function') return null;
  if (typeof ng.getHostElement !== 'function') return null;
  if (typeof ng.getComponent !== 'function') return null;
  return ng as NgDebugApi;
}

export function probeAngular(): DetectionState {
  if (typeof window === 'undefined') return { mode: 'no' };
  // Angular writes its version on the root element, in dev and in production
  const angularVersion =
    document.querySelector('[ng-version]')?.getAttribute('ng-version') ?? undefined;
  if (typeof window.ng?.ɵsetProfiler === 'function') return { mode: 'yes', angularVersion };
  // With SSR the version is already in the HTML before the app starts
  // So wait for the page to load before we call it a production build
  if (angularVersion && document.readyState === 'complete') return { mode: 'prod', angularVersion };
  return { mode: 'no' };
}
