import type {
  BridgeAllow,
  BridgeFolderQuestion,
} from '../../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';
import { isFullPath } from '@shared/editor';
import { getMcpPort, getMcpSites } from '@shared/mcp-sites';

const ANSWER_TIMEOUT_MS = 1000;

/**
 * Tells the MCP server that the user allowed this site
 * The server trusts it because it comes from the extension, a web page can't send it
 */
export async function allowOnMcpServer(origin: string): Promise<boolean> {
  // The page asks for this, so check that the user really said yes
  if (!(await getMcpSites()).includes(origin)) return false;
  return (await askMcpServer({ allow: origin })) !== null;
}

export async function canReachMcpServer(): Promise<boolean> {
  return (await askMcpServer()) !== null;
}

// A browser can't see where a file is on disk, but the server runs in the project of the user
export async function findFolderOnMcpServer(file: string): Promise<string | null> {
  const answer = (await askMcpServer({ folderOf: file })) as { folder?: unknown } | null;
  const folder = answer?.folder;
  return typeof folder === 'string' && isFullPath(folder) ? folder : null;
}

/**
 * Opens a short connection and returns the answer, or null when the server is not there
 * Without a message an open connection is enough
 */
async function askMcpServer(message?: BridgeAllow | BridgeFolderQuestion): Promise<unknown> {
  const port = await getMcpPort();
  return new Promise((resolve) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}`);
    const done = (answer: unknown): void => {
      clearTimeout(timer);
      socket.close();
      resolve(answer);
    };
    const timer = setTimeout(() => done(null), ANSWER_TIMEOUT_MS);
    socket.onopen = () => (message ? socket.send(JSON.stringify(message)) : done({}));
    socket.onmessage = (event) => done(readJson(event.data));
    // The server is not running
    socket.onerror = () => done(null);
  });
}

function readJson(data: unknown): unknown {
  try {
    return JSON.parse(String(data)) ?? {};
  } catch {
    return {};
  }
}
