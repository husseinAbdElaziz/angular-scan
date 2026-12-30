import type { ComponentFacts } from '../utils/component-facts/component-facts';
import type { WhyCount } from '../utils/why-tracker/why-tracker';

/** One component in the report. All its copies on the page are one row */
export interface ScanReportComponent extends ComponentFacts {
  name: string;
  /** How many of it are on the page */
  copies: number;
  renders: number;
  wasted: number;
  /** Time Angular spent on it, without the time of its child components */
  ms: number;
  /** The part of `ms` that the wasted renders took */
  wastedMs: number;
  /** Inputs that got a new copy of the same data, like `ItemList.items` */
  newCopies: string[];
  /** Why it rendered, most often first */
  why: WhyCount[];
  /** Where the component is in the code. Only the extension knows this */
  source?: { file?: string; line?: number; column?: number } | null;
}

/** One thing that made Angular run change detection */
export interface ScanTrigger {
  /** Like `click on <button> in App`. `unknown` is a timer, HTTP or other code */
  name: string;
  /** How many runs it started */
  runs: number;
  /** Time of these runs together */
  ms: number;
  /** How many components these runs rendered, and how many of them were wasted */
  renders: number;
  wasted: number;
}

/** The scan result as plain data, for AI agents and other tools */
export interface ScanReport {
  /** Who made it: the lib inside the app, or the browser extension */
  source: 'lib' | 'extension';
  /** The user stopped a recording in the extension, so the counts don't move */
  paused?: boolean;
  /** All renders of all runs. A component that left the page is still counted here */
  renders: number;
  wasted: number;
  /** Time of all runs together */
  ms: number;
  /** Time of all wasted renders together */
  wastedMs: number;
  /** How many times Angular ran change detection */
  runs: number;
  /** What started the runs, most wasted first */
  triggers: ScanTrigger[];
  /** Most wasted first */
  components: ScanReportComponent[];
}
