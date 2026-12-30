import type { ScanReportComponent, ScanTrigger } from '../../models/ScanReport';
import type { RunTotals } from '../run-log/run-log';
import { registerAgentTools, toScanReport, type AgentApi } from './agent-tools';

type AgentWindow = Window & { __ANGULAR_SCAN__?: AgentApi };

interface Tool {
  name: string;
  execute: (args?: object) => Promise<unknown>;
}

interface ToolGroup {
  name: string;
  tools: Tool[];
}

function row(name: string, renders: number, wasted: number): ScanReportComponent {
  return { name, copies: 1, renders, wasted, ms: 0, wastedMs: 0, newCopies: [], why: [], parents: [] };
}

const NO_RUNS: RunTotals = { runs: 0, ms: 0, renders: 0, wasted: 0, wastedMs: 0, triggers: [] };

function makeApi(components: ScanReportComponent[] = [], runs = NO_RUNS): AgentApi {
  return { getReport: () => toScanReport('lib', components, runs), reset: vi.fn() };
}

/**
 * Asks the page for its tools, the same way Chrome DevTools does
 * Angular answers with its own group too, so keep only ours
 */
function discover(): ToolGroup[] {
  const groups: ToolGroup[] = [];
  const event = Object.assign(new Event('devtoolstooldiscovery'), {
    respondWith: (group: ToolGroup) => groups.push(group),
  });
  window.dispatchEvent(event);
  return groups.filter((group) => group.name === 'Angular Scan');
}

function findTool(name: string): Tool {
  const tool = discover()[0].tools.find((t) => t.name === name);
  if (!tool) throw new Error(`No tool with the name ${name}`);
  return tool;
}

describe('toScanReport', () => {
  it('takes the totals from the runs, so a component that left the page still counts', () => {
    const components = [
      { ...row('Bad', 4, 3), ms: 2, wastedMs: 1.5 },
      { ...row('Calm', 2, 0), ms: 1, wastedMs: 0.25 },
    ];
    // 2 renders more than the rows have: a component rendered and was removed
    const trigger: ScanTrigger = { name: 'unknown', runs: 3, ms: 5, renders: 8, wasted: 4 };
    const runs = { runs: 3, ms: 5, renders: 8, wasted: 4, wastedMs: 2.5, triggers: [trigger] };
    expect(toScanReport('extension', components, runs)).toEqual({
      source: 'extension',
      renders: 8,
      wasted: 4,
      ms: 5,
      wastedMs: 2.5,
      runs: 3,
      triggers: [trigger],
      components,
    });
  });

  it('rounds the times to two digits', () => {
    const trigger: ScanTrigger = { name: 'unknown', runs: 1, ms: 1.23456, renders: 1, wasted: 1 };
    const report = toScanReport(
      'lib',
      [{ ...row('Bad', 1, 1), ms: 0.30000000000000004, wastedMs: 0.126 }],
      { runs: 1, ms: 1.23456, renders: 1, wasted: 1, wastedMs: 0.126, triggers: [trigger] },
    );
    expect(report).toMatchObject({
      ms: 1.23,
      wastedMs: 0.13,
      triggers: [{ ms: 1.23 }],
      components: [{ ms: 0.3, wastedMs: 0.13 }],
    });
  });

  it('keeps the 5 reasons that happened most often, most often first', () => {
    const why = [1, 7, 3, 9, 2, 8].map((count) => ({
      kind: 'field' as const,
      name: `f${count}`,
      count,
    }));
    const [component] = toScanReport('lib', [{ ...row('Bad', 30, 0), why }], NO_RUNS).components;
    expect(component.why.map((reason) => reason.count)).toEqual([9, 8, 7, 3, 2]);
  });
});

describe('registerAgentTools', () => {
  let remove: () => void;

  afterEach(() => remove?.());

  it('answers Chrome DevTools with one group of two tools', () => {
    remove = registerAgentTools(window, makeApi());
    const groups = discover();
    expect(groups).toHaveLength(1);
    expect(groups[0].tools.map((t) => t.name)).toEqual([
      'angular_scan:get_report',
      'angular_scan:reset',
    ]);
  });

  it('get_report returns only `limit` components and says how many are left', async () => {
    const rows = [row('A', 3, 3), row('B', 2, 1), row('C', 1, 0)];
    remove = registerAgentTools(window, makeApi(rows, { ...NO_RUNS, renders: 6, wasted: 4 }));
    expect(await findTool('angular_scan:get_report').execute({ limit: 2 })).toEqual({
      source: 'lib',
      renders: 6,
      wasted: 4,
      ms: 0,
      wastedMs: 0,
      runs: 0,
      triggers: [],
      components: [row('A', 3, 3), row('B', 2, 1)],
      moreComponents: 1,
    });
  });

  it('get_report returns only the 10 triggers that cost the most', async () => {
    const triggers = Array.from({ length: 12 }, (_, i) => ({
      name: `t${i}`,
      runs: 1,
      ms: 1,
      renders: 1,
      wasted: 0,
    }));
    remove = registerAgentTools(window, makeApi([], { ...NO_RUNS, runs: 12, ms: 12, triggers }));
    const result = await findTool('angular_scan:get_report').execute();
    expect((result as { triggers: ScanTrigger[] }).triggers).toEqual(triggers.slice(0, 10));
  });

  it.each([[undefined], [{}], [{ limit: 'all' }], [{ limit: -1 }], [{ limit: NaN }]])(
    'get_report returns 20 components when the arguments are %j',
    async (args) => {
      const many = Array.from({ length: 25 }, (_, i) => row(`C${i}`, 1, 0));
      remove = registerAgentTools(window, makeApi(many));
      const result = await findTool('angular_scan:get_report').execute(args);
      expect(result).toMatchObject({ moreComponents: 5 });
      expect((result as { components: unknown[] }).components).toHaveLength(20);
    },
  );

  it('reset sets the counts back to zero', async () => {
    const api = makeApi();
    remove = registerAgentTools(window, api);
    expect(await findTool('angular_scan:reset').execute()).toEqual({ ok: true });
    expect(api.reset).toHaveBeenCalledOnce();
  });

  it('puts the api on the window, and removes it again', () => {
    const api = makeApi();
    remove = registerAgentTools(window, api);
    expect((window as AgentWindow).__ANGULAR_SCAN__).toBe(api);
    remove();
    expect((window as AgentWindow).__ANGULAR_SCAN__).toBeUndefined();
    expect(discover()).toEqual([]);
  });

  it('lets the scanner that started last answer, and gives it back when that one stops', async () => {
    const first = makeApi([row('FromFirst', 1, 0)]);
    const second = makeApi([row('FromSecond', 1, 0)]);
    const nameInReport = async () => {
      const report = await findTool('angular_scan:get_report').execute();
      return (report as { components: ScanReportComponent[] }).components[0].name;
    };
    remove = registerAgentTools(window, first);
    const removeSecond = registerAgentTools(window, second);

    expect(discover()).toHaveLength(1);
    expect(await nameInReport()).toBe('FromSecond');
    expect((window as AgentWindow).__ANGULAR_SCAN__).toBe(second);

    removeSecond();
    expect(discover()).toHaveLength(1);
    expect(await nameInReport()).toBe('FromFirst');
    expect((window as AgentWindow).__ANGULAR_SCAN__).toBe(first);
  });
});
