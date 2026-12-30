import type { ScanReport } from '../../models/ScanReport';
import type { AgentApi } from '../agent-tools/agent-tools';
import { connectAgentBridge, isLocalOrigin } from './agent-bridge';

const REPORT: ScanReport = {
  source: 'lib',
  renders: 1,
  wasted: 0,
  ms: 0.1,
  wastedMs: 0,
  runs: 1,
  triggers: [],
  components: [],
};

/** Stands in for the browser WebSocket, the test plays the server */
class FakeSocket {
  static all: FakeSocket[] = [];
  readonly sent: unknown[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: (() => void) | null = null;

  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }

  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }

  close(): void {
    this.closed = true;
    this.onclose?.();
  }

  /** The server sends a message to the page */
  receive(data: unknown): void {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) });
  }
}

function makeApi(): AgentApi {
  return { getReport: () => REPORT, reset: vi.fn() };
}

describe('isLocalOrigin', () => {
  it.each([
    'http://localhost:4200',
    'https://localhost',
    'http://127.0.0.1:4200',
    'http://[::1]:4200',
    'http://shop.localhost:4200',
  ])('says yes to %s', (origin) => {
    expect(isLocalOrigin(origin)).toBe(true);
  });

  it.each([
    'https://staging.example.com',
    'http://192.168.1.10:4200',
    'http://localhost.evil.example',
    'http://evil-localhost:4200',
    'file://localhost/index.html',
    'null',
    '',
  ])('says no to %s', (origin) => {
    expect(isLocalOrigin(origin)).toBe(false);
  });
});

describe('connectAgentBridge', () => {
  beforeEach(() => {
    FakeSocket.all = [];
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it.each([[undefined], [false]])('does not connect when the option is %s', (mcp) => {
    connectAgentBridge(window, makeApi(), mcp);
    expect(FakeSocket.all).toHaveLength(0);
  });

  it.each([
    [true, 'ws://127.0.0.1:9719'],
    [{ port: 4999 }, 'ws://127.0.0.1:4999'],
  ])('connects to this computer only, with the option %j', (mcp, url) => {
    const stop = connectAgentBridge(window, makeApi(), mcp);
    expect(FakeSocket.all.map((socket) => socket.url)).toEqual([url]);
    stop();
  });

  it('answers with the report', () => {
    const stop = connectAgentBridge(window, makeApi(), true);
    const [socket] = FakeSocket.all;
    socket.receive({ id: 7, cmd: 'getReport' });
    expect(socket.sent).toEqual([{ id: 7, report: REPORT }]);
    stop();
  });

  it('resets the counts', () => {
    const api = makeApi();
    const stop = connectAgentBridge(window, api, true);
    const [socket] = FakeSocket.all;
    socket.receive({ id: 8, cmd: 'reset' });
    expect(api.reset).toHaveBeenCalledOnce();
    expect(socket.sent).toEqual([{ id: 8 }]);
    stop();
  });

  it.each([
    [{ id: 1, cmd: 'eval', code: 'alert(1)' }],
    [{ id: 1 }],
    [{ cmd: 'getReport' }],
    [{ id: '1', cmd: 'reset' }],
    ['not json'],
    [null],
  ])('ignores the message %j', (message) => {
    const api = makeApi();
    const stop = connectAgentBridge(window, api, true);
    const [socket] = FakeSocket.all;
    socket.receive(message);
    expect(socket.sent).toEqual([]);
    expect(api.reset).not.toHaveBeenCalled();
    stop();
  });

  it('tries again when the server is not there, and waits longer each time', () => {
    const stop = connectAgentBridge(window, makeApi(), true);
    FakeSocket.all[0].onclose?.();
    vi.advanceTimersByTime(1999);
    expect(FakeSocket.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeSocket.all).toHaveLength(2);

    FakeSocket.all[1].onclose?.();
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(2);
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(3);
    stop();
  });

  it('waits the short time again after a connection that worked', () => {
    const stop = connectAgentBridge(window, makeApi(), true);
    FakeSocket.all[0].onclose?.();
    vi.advanceTimersByTime(2000);
    FakeSocket.all[1].onopen?.();
    FakeSocket.all[1].onclose?.();
    vi.advanceTimersByTime(2000);
    expect(FakeSocket.all).toHaveLength(3);
    stop();
  });

  it('waits for `beforeConnect` before every try', async () => {
    let allow = (): void => {};
    const beforeConnect = vi.fn(() => new Promise<void>((resolve) => (allow = resolve)));
    const stop = connectAgentBridge(window, makeApi(), true, beforeConnect);
    expect(FakeSocket.all).toHaveLength(0);

    allow();
    await Promise.resolve();
    expect(FakeSocket.all).toHaveLength(1);

    FakeSocket.all[0].onclose?.();
    vi.advanceTimersByTime(2000);
    expect(beforeConnect).toHaveBeenCalledTimes(2);
    expect(FakeSocket.all).toHaveLength(1);
    stop();
  });

  it('does not connect when it is stopped while `beforeConnect` waits', async () => {
    let allow = (): void => {};
    const stop = connectAgentBridge(
      window,
      makeApi(),
      true,
      () => new Promise<void>((resolve) => (allow = resolve)),
    );
    stop();
    allow();
    await Promise.resolve();
    expect(FakeSocket.all).toHaveLength(0);
  });

  it('closes the connection and stops trying when it is stopped', () => {
    const stop = connectAgentBridge(window, makeApi(), true);
    stop();
    expect(FakeSocket.all[0].closed).toBe(true);
    vi.advanceTimersByTime(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
