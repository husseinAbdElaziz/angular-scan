import type { NgDebugApi } from '../../models/NgDebugApi';
import type { ScanReport, ScanReportComponent } from '../../models/ScanReport';
import { readComponentFacts } from '../component-facts/component-facts';
import { groupComponents, type GroupInput } from '../group-components/group-components';
import type { RunTotals } from '../run-log/run-log';
import { MAX_REASONS, topReasons } from '../why-tracker/why-tracker';

/** What a scanner gives to AI agents */
export interface AgentApi {
  getReport(): ScanReport;
  reset(): void;
}

type AgentWindow = Window & { __ANGULAR_SCAN__?: AgentApi };

/** Chrome DevTools sends this event to ask the page for its tools */
interface ToolDiscoveryEvent extends Event {
  respondWith(group: { name: string; description: string; tools: readonly object[] }): void;
}

const DISCOVERY_EVENT = 'devtoolstooldiscovery';
/** A big app has hundreds of components, and the agent pays for every row */
const DEFAULT_LIMIT = 20;
/** The agent gets only the triggers that cost the most */
const MAX_TRIGGERS = 10;

const reportDescription = (prefix: string): string => `
Shows which Angular components rendered, and how many of those renders were wasted.

A wasted render: Angular checked the component, but nothing changed on the page.

To measure one action: call \`${prefix}reset\`, do the action, then call this tool.

Params:
- \`limit\`: How many components to return. Default: ${DEFAULT_LIMIT}.

Returns:
- \`source\`: \`lib\` (angular-scan inside the app) or \`extension\` (the browser extension).
- \`renders\`, \`wasted\`: The totals of all runs. Components that left the page count here too.
- \`paused\`: \`true\` when the user stopped a recording in the extension.
  The counts are those of the recording, and \`${prefix}reset\` does nothing.
  Ask the user to click "Back to live" in the extension.
- \`runs\`: How many times Angular ran change detection.
- \`ms\`: The time of all runs together. \`wastedMs\`: the time of all wasted renders together.
- \`triggers\`: What started the runs. The ${MAX_TRIGGERS} with the most wasted renders.
  - \`name\`: A listener in a template, like \`click on <button> in App\`.
    \`unknown\` is a timer, an HTTP answer or other code.
  - \`runs\`, \`ms\`: How many runs it started, and their time together.
  - \`renders\`, \`wasted\`: The counts of these runs.
    Many runs with many wasted renders: it fires too often, or the components are not OnPush.
- \`components\`: One row per component that is on the page now, most wasted first.
  - \`name\`: The class name.
  - \`selector\`: How templates use it, like \`app-item\`.
  - \`parents\`: The components that have it in their template. Look there for a bad input.
  - \`onPush\`: \`false\` means Angular checks it in every run.
  - \`copies\`: How many of it are on the page.
  - \`renders\`, \`wasted\`: The counts of all its copies together.
  - \`ms\`: The time Angular spent on it, without its child components.
  - \`wastedMs\`: The part of \`ms\` that the wasted renders took. Fix the biggest first.
    Chrome rounds its clock to 0.1 ms, so the time of a small component is rough.
  - \`newCopies\`: Inputs that got a new object with the same content, like \`ItemList.items\`.
    Fix: keep that value in a signal or a \`computed()\`.
  - \`why\`: Why it rendered, with a count. The ${MAX_REASONS} most often. Kinds:
    - \`first\`: it was new on the page.
    - \`input\`: the input \`name\` changed.
    - \`field\`: the field \`name\` changed, in the component or in its service.
    - \`unknown\`: something outside it changed.
    - \`input-no-effect\`: wasted, the input \`name\` got a new value but the page is the same.
    - \`not-on-push\`: wasted, it is not OnPush, so Angular checks it every time.
    - \`asked\`: wasted, an event, a signal or \`markForCheck()\` asked for it.
  - \`source\`: The file and line of the component. Only the extension sends it.
- \`moreComponents\`: How many components are not in the list because of \`limit\`.
`.trim();

const resetDescription = (prefix: string): string => `
Sets all render counts back to zero.

Call it before the action you want to measure, then call \`${prefix}get_report\`.
`.trim();

/** Two digits are enough, and the report stays small */
function round(ms: number): number {
  return Math.round(ms * 100) / 100;
}

// The totals come from the runs, a component that left the page has no row
export function toScanReport(
  source: ScanReport['source'],
  components: ScanReportComponent[],
  runs: RunTotals,
): ScanReport {
  return {
    source,
    renders: runs.renders,
    wasted: runs.wasted,
    ms: round(runs.ms),
    wastedMs: round(runs.wastedMs),
    runs: runs.runs,
    triggers: runs.triggers.map((trigger) => ({ ...trigger, ms: round(trigger.ms) })),
    components: components.map((component) => ({
      ...component,
      ms: round(component.ms),
      wastedMs: round(component.wastedMs),
      why: topReasons(component.why),
    })),
  };
}

/** The report of the lib: one row per component, with what the code says about it */
export function toLibReport(
  ng: Pick<NgDebugApi, 'getComponent' | 'getOwningComponent'>,
  components: readonly GroupInput[],
  runs: RunTotals,
): ScanReport {
  const rows = groupComponents(components).map(({ hosts, ...group }) => ({
    ...group,
    ...readComponentFacts(ng, hosts),
  }));
  return toScanReport('lib', rows, runs);
}

/** One tool for an AI agent, in the shape that Chrome DevTools and MCP use */
export interface AgentTool {
  name: string;
  description: string;
  inputSchema: { type: 'object'; properties: Record<string, object> };
  /** The api comes with each call, our MCP server asks a different page each time */
  execute(api: AsyncAgentApi, args?: { limit?: unknown }): Promise<unknown>;
}

/** The scanner can be in another process, then its answers come later */
export interface AsyncAgentApi {
  getReport(): ScanReport | Promise<ScanReport>;
  reset(): void | Promise<void>;
}

/** The two tools. Chrome DevTools needs the prefix in the names, our MCP server doesn't */
export function createAgentTools(prefix = 'angular_scan:'): AgentTool[] {
  return [
    {
      name: `${prefix}get_report`,
      description: reportDescription(prefix),
      inputSchema: {
        type: 'object',
        properties: {
          limit: {
            type: 'number',
            description: `How many components to return. Default: ${DEFAULT_LIMIT}.`,
          },
        },
      },
      execute: async (api, args = {}) => {
        // The agent writes this value, so it can be anything
        const limit =
          typeof args.limit === 'number' && args.limit >= 0 ? args.limit : DEFAULT_LIMIT;
        const report = await api.getReport();
        const components = report.components.slice(0, limit);
        return {
          ...report,
          triggers: report.triggers.slice(0, MAX_TRIGGERS),
          components,
          moreComponents: report.components.length - components.length,
        };
      },
    },
    {
      name: `${prefix}reset`,
      description: resetDescription(prefix),
      inputSchema: { type: 'object', properties: {} },
      execute: async (api) => {
        await api.reset();
        return { ok: true };
      },
    },
  ];
}

/**
 * Lets AI agents read the scan result. Returns a function that removes it again
 * Agents with chrome-devtools-mcp get two tools, other scripts use `window.__ANGULAR_SCAN__`
 */
export function registerAgentTools(win: Window, api: AgentApi): () => void {
  const target: AgentWindow = win;
  // If the lib and the extension scan the same page, the last one to start answers
  // That is the extension, and its report has more in it
  const previous = target.__ANGULAR_SCAN__;
  target.__ANGULAR_SCAN__ = api;

  // Chrome DevTools calls a tool with the arguments only
  const tools = createAgentTools().map((tool) => ({
    ...tool,
    execute: (args?: { limit?: unknown }) => tool.execute(api, args),
  }));

  const onDiscovery = (event: Event): void => {
    if (target.__ANGULAR_SCAN__ !== api) return;
    (event as ToolDiscoveryEvent).respondWith({
      name: 'Angular Scan',
      description: 'Render counts and wasted renders of the Angular components on this page.',
      tools,
    });
  };
  win.addEventListener(DISCOVERY_EVENT, onDiscovery);

  return () => {
    win.removeEventListener(DISCOVERY_EVENT, onDiscovery);
    if (target.__ANGULAR_SCAN__ !== api) return;
    // Give the answer back to the scanner that was here before
    if (previous) target.__ANGULAR_SCAN__ = previous;
    else delete target.__ANGULAR_SCAN__;
  };
}
