import type { AngularScanOptions } from '../../models/AngularScanOptions';
import type { ScanReport } from '../../models/ScanReport';
import type { AgentApi } from '../agent-tools/agent-tools';

/** The MCP server can ask the page for these two things only. It can never run code here */
export type BridgeCommand = 'getReport' | 'reset';

/** From the MCP server to the page */
export interface BridgeRequest {
  id: number;
  cmd: BridgeCommand;
}

/** From the page to the MCP server. `report` is there for `getReport` */
export interface BridgeAnswer {
  id: number;
  report?: ScanReport;
}

/** From the extension to the MCP server: the user allowed this site in the extension */
export interface BridgeAllow {
  allow: string;
}

/** From the extension to the MCP server: which folder on this computer has this file? */
export interface BridgeFolderQuestion {
  folderOf: string;
}

export const DEFAULT_MCP_PORT = 9719;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True for a page on this computer. Any other site needs the user's OK before it can connect */
export function isLocalOrigin(origin: string): boolean {
  try {
    const { protocol, hostname } = new URL(origin);
    if (protocol !== 'http:' && protocol !== 'https:') return false;
    return LOCAL_HOSTS.has(hostname) || hostname.endsWith('.localhost');
  } catch {
    return false;
  }
}

const FIRST_RETRY_MS = 2000;
const MAX_RETRY_MS = 30_000;

/**
 * Connects the page to `angular-scan-mcp` on this computer, so an AI agent can read the report
 * Does nothing when `mcp` is off. Returns a function that closes the connection
 */
export function connectAgentBridge(
  win: Window,
  api: AgentApi,
  mcp: AngularScanOptions['mcp'],
  /** Runs before every try to connect. The extension uses it to tell the server about an allowed site */
  beforeConnect?: () => Promise<void>,
): () => void {
  if (!mcp) return () => {};
  const port = typeof mcp === 'object' ? mcp.port : DEFAULT_MCP_PORT;
  let socket: WebSocket | null = null;
  let retryIn = FIRST_RETRY_MS;
  let retryTimer = 0;
  let stopped = false;

  const connect = async (): Promise<void> => {
    if (beforeConnect) await beforeConnect();
    if (stopped) return;
    // The number and not `localhost`, so the report can't go to another computer
    const current = new WebSocket(`ws://127.0.0.1:${port}`);
    socket = current;
    current.onopen = () => (retryIn = FIRST_RETRY_MS);
    current.onmessage = (event) => {
      const request = readRequest(event.data);
      if (!request) return;
      const answer: BridgeAnswer = { id: request.id };
      if (request.cmd === 'reset') api.reset();
      else answer.report = api.getReport();
      current.send(JSON.stringify(answer));
    };
    current.onclose = () => {
      if (stopped) return;
      // Chrome logs every failed connect in the console, so wait longer each time
      retryTimer = win.setTimeout(() => void connect(), retryIn);
      retryIn = Math.min(retryIn * 2, MAX_RETRY_MS);
    };
  };
  void connect();

  return () => {
    stopped = true;
    win.clearTimeout(retryTimer);
    socket?.close();
  };
}

/** Another program can listen on the port, so trust nothing in the message */
function readRequest(data: unknown): BridgeRequest | null {
  try {
    const { id, cmd } = JSON.parse(String(data)) as Partial<BridgeRequest>;
    if (typeof id !== 'number') return null;
    return cmd === 'getReport' || cmd === 'reset' ? { id, cmd } : null;
  } catch {
    return null;
  }
}
