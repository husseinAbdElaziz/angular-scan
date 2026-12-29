import type { Recording } from '@shared/messages';
import {
  DEFAULT_OPTIONS,
  type DetectionState,
  type ScanOptions,
  type TickSummary,
} from '@shared/settings';

export interface TabState {
  tabId: number;
  host: string | null;
  detected: DetectionState;
  /** Ids of the frames (page or iframes) that run Angular in dev mode */
  frames: number[];
  options: ScanOptions;
  recording?: Recording;
  lastSummary?: TickSummary;
}

// Chrome stops the service worker after ~30s without work, and this Map is lost
// So we keep a copy in chrome.storage.session and load it when the worker starts again
const tabs = new Map<number, TabState>();
const keyFor = (tabId: number): string => `tab:${tabId}`;

let hydration: Promise<void> | null = null;

export function hydrate(): Promise<void> {
  if (!hydration) hydration = doHydrate();
  return hydration;
}

async function doHydrate(): Promise<void> {
  try {
    const all = await chrome.storage.session.get(null);
    for (const [key, value] of Object.entries(all)) {
      if (!key.startsWith('tab:') || !value || typeof value !== 'object') continue;
      const state = value as TabState;
      if (typeof state.tabId === 'number' && !tabs.has(state.tabId)) tabs.set(state.tabId, state);
    }
  } catch {
    // No storage.session, so the state is only in memory
  }
}

export function listTabs(): TabState[] {
  return [...tabs.values()];
}

export function getTab(tabId: number): TabState {
  let state = tabs.get(tabId);
  if (!state) {
    state = {
      tabId,
      host: null,
      detected: { mode: 'unknown' },
      frames: [],
      options: { ...DEFAULT_OPTIONS },
    };
    tabs.set(tabId, state);
  }
  return state;
}

export function updateTab(tabId: number, patch: Partial<TabState>): TabState {
  const state = getTab(tabId);
  Object.assign(state, patch);
  persist(state);
  return state;
}

function persist(state: TabState): void {
  try {
    void chrome.storage.session.set({ [keyFor(state.tabId)]: state });
  } catch {
    // Not critical, the Map still has the state
  }
}

export function dropTab(tabId: number): void {
  tabs.delete(tabId);
  try {
    void chrome.storage.session.remove(keyFor(tabId));
  } catch {
    // ignore
  }
}
