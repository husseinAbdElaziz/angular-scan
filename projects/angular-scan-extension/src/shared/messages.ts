import type { WhyCount } from '../../../angular-scan/src/lib/utils/why-tracker/why-tracker';
import type { DetectionState, ScanOptions, TickSummary } from './settings';

export const NS = 'angular-scan';

export type PageInbound =
  | { ns: typeof NS; dir: 'in'; cmd: 'init'; payload: ScanOptions; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'setOptions'; payload: Partial<ScanOptions>; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'probe'; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'stop'; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'reset'; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'pause'; paused: boolean; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'getReport'; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'highlight'; componentIds: string[]; id: string }
  | { ns: typeof NS; dir: 'in'; cmd: 'mcpAllowed'; id: string }
  /** The user just allowed this site, so connect to the MCP server now */
  | { ns: typeof NS; dir: 'in'; cmd: 'mcpConnect'; id: string };

export type PageOutbound =
  | { ns: typeof NS; dir: 'out'; cmd: 'detected'; payload: DetectionState }
  | { ns: typeof NS; dir: 'out'; cmd: 'tick'; payload: TickSummary }
  | { ns: typeof NS; dir: 'out'; cmd: 'report'; payload: ComponentReport[]; fps: Fps; id: string }
  | { ns: typeof NS; dir: 'out'; cmd: 'ack'; id: string }
  /** A site that is not local asks the extension to tell the MCP server that the user allowed it */
  | { ns: typeof NS; dir: 'out'; cmd: 'mcpAllow'; id: string };

export interface SourceLocation {
  file?: string;
  line?: number;
  column?: number;
}

/** Frames per second. Null when we don't know, for example in a hidden tab */
export interface Fps {
  now: number | null;
  lowest: number | null;
}

export interface ReportResponse {
  ok: boolean;
  report: ComponentReport[];
  fps?: Fps;
}

export type { WhyCount };

export interface ComponentReport {
  id: string;
  name: string;
  renders: number;
  wasted: number;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: string[];
  why: WhyCount[];
  rps5s: number;
  rpsPeak: number;
  sourceLocation: SourceLocation | null;
}

export type BgInbound =
  | { type: 'getTabState' }
  | { type: 'setEnabled'; enabled: boolean }
  | { type: 'setOptions'; patch: Partial<ScanOptions> }
  | { type: 'getReport' }
  | { type: 'reportResult'; id: string; report: ComponentReport[]; fps: Fps }
  | { type: 'highlight'; componentIds: string[] }
  | { type: 'reset' }
  | { type: 'record'; action: 'start' | 'stop' | 'close' }
  | { type: 'detected'; state: DetectionState }
  | { type: 'tick'; summary: TickSummary }
  | { type: 'mcpAllow' }
  | { type: 'mcpConnect' }
  | { type: 'mcpStatus' }
  | { type: 'mcpFolder'; host: string; file: string };

/** `on` counts from zero. `stopped` keeps the numbers of the recording on the screen */
export type Recording = 'on' | 'stopped';

export interface BgTabStateResponse {
  detected: DetectionState;
  options: ScanOptions;
  recording?: Recording;
  lastSummary?: TickSummary;
}

/** A tab where Angular Scan is active, for the tab list of the report page */
export interface ScanTabInfo {
  tabId: number;
  title: string;
  url: string;
  host: string | null;
  detected: DetectionState;
  lastSummary?: TickSummary;
}

export interface ScanTabsResponse {
  ok: boolean;
  tabs: ScanTabInfo[];
}

export function isPageInbound(value: unknown): value is PageInbound {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { ns?: unknown }).ns === NS &&
    (value as { dir?: unknown }).dir === 'in'
  );
}

export function isPageOutbound(value: unknown): value is PageOutbound {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { ns?: unknown }).ns === NS &&
    (value as { dir?: unknown }).dir === 'out'
  );
}
