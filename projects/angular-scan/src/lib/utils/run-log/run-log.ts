import type { ScanTrigger } from '../../models/ScanReport';

/** The runs of change detection since the last reset */
export interface RunTotals {
  runs: number;
  /** Time of all runs together */
  ms: number;
  /** All renders of all runs. A component that left the page is still counted here */
  renders: number;
  wasted: number;
  /** Time of all wasted renders together */
  wastedMs: number;
  /** What started the runs, most wasted first */
  triggers: ScanTrigger[];
}

/** Counts the runs of change detection, and what started them */
export interface RunLog {
  /** Call when a `(click)` or another listener of a template starts */
  listener(listenerFn: unknown): void;
  /** Call at the end of a run. A run that checked no component is not counted */
  add(run: { ms: number; renders: number; wasted: number; wastedMs: number }): void;
  read(): RunTotals;
  reset(): void;
}

/** A timer, an HTTP answer, a signal that was set from outside. We can't see these */
const UNKNOWN = 'unknown';

export function createRunLog(): RunLog {
  const triggers = new Map<string, ScanTrigger>();
  /** The first listener that ran after the last run */
  let waiting: string | null = null;
  let wastedMs = 0;

  return {
    listener(listenerFn) {
      // A click can call more listeners, for example the output of a child. The first one started it
      waiting ??= triggerName(listenerFn);
    },

    add({ ms, renders, wasted, wastedMs: runWastedMs }) {
      const name = waiting ?? UNKNOWN;
      waiting = null;
      if (renders === 0) return;
      wastedMs += runWastedMs;
      const old = triggers.get(name) ?? { name, runs: 0, ms: 0, renders: 0, wasted: 0 };
      triggers.set(name, {
        name,
        runs: old.runs + 1,
        ms: old.ms + ms,
        renders: old.renders + renders,
        wasted: old.wasted + wasted,
      });
    },

    read() {
      const list = [...triggers.values()].sort((a, b) => b.wasted - a.wasted || b.ms - a.ms);
      const total = (key: 'runs' | 'ms' | 'renders' | 'wasted'): number =>
        list.reduce((sum, trigger) => sum + trigger[key], 0);
      return {
        runs: total('runs'),
        ms: total('ms'),
        renders: total('renders'),
        wasted: total('wasted'),
        wastedMs,
        triggers: list,
      };
    },

    reset() {
      triggers.clear();
      waiting = null;
      wastedMs = 0;
    },
  };
}

// Angular names a listener like `App_Template_button_click_3_listener`
// Inside `@if` or `@for` there is more in the middle: `App_For_2_Template_...`
const TEMPLATE_LISTENER =
  /^(.+?)(?:_\w+_\d+)*_Template_(.+?)_((?:keydown|keyup|keypress)_\w+|[^_]+)_\d+_listener$/;
// A listener in `host: {}` is named like `RouterLink_click_HostBindingHandler`
const HOST_LISTENER = /^(.+?)_(\w+)_HostBindingHandler$/;

/** Turns the name of a listener into text like `click on <button> in App` */
export function triggerName(listenerFn: unknown): string {
  const name = typeof listenerFn === 'function' ? listenerFn.name : '';
  const inTemplate = TEMPLATE_LISTENER.exec(name);
  if (inTemplate) {
    const [, component, tag, event] = inTemplate;
    // Angular writes `app-item` as `app_item`, and `keydown.enter` as `keydown_enter`
    return `${event.replaceAll('_', '.')} on <${tag.replaceAll('_', '-')}> in ${component}`;
  }
  const onHost = HOST_LISTENER.exec(name);
  if (onHost) return `${onHost[2]} on the host of ${onHost[1]}`;
  return name || UNKNOWN;
}
