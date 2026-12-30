import type { IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type {
  BridgeAnswer,
  BridgeCommand,
  BridgeRequest,
} from '../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';
import type { AsyncAgentApi } from '../../angular-scan/src/lib/utils/agent-tools/agent-tools';
import { cleanReport } from './clean-report';
import { folderWith } from './project-folder';
import { isAllowedOrigin, isOurExtension, toOrigin } from './origin';

/** A report of 2000 components is about 1 MB */
const MAX_MESSAGE_BYTES = 4 * 1024 * 1024;
const MAX_PAGES = 20;
const ANSWER_TIMEOUT_MS = 5000;
const MAX_REFUSED = 5;
const MAX_ALLOWED_BY_USER = 50;
const PORT_RETRY_MS = 3000;

/** A browser tab that runs angular-scan and is connected to us */
export interface Page {
  /** Like `http://localhost:4200`. The browser tells us, not the page */
  origin: string;
  api: AsyncAgentApi;
}

export interface Pages {
  /** The page that connected last. With `filter`, the last one that has this text in its origin */
  find(filter?: string): Page | undefined;
  origins(): string[];
  /** Sites that tried to connect and were kept out. The browser shows no reason, so we tell it */
  refused(): string[];
  /** Why the server could not start, for example the port is in use */
  error(): string | null;
  close(): void;
}

export interface PageRules {
  /** Sites from `--origin` */
  origins: readonly string[];
  /** The extensions that can allow more sites, when the user clicks Allow there */
  extensionIds: readonly string[];
  /** The folders where the project can be, the extension asks which one has a file */
  folders?: () => Promise<readonly string[]>;
}

export function listenForPages(
  port: number,
  { origins, extensionIds, folders = async () => [] }: PageRules,
): Pages {
  const pages: Page[] = [];
  let error: string | null = null;
  const refused = new Set<string>();
  const allowedByUser = new Set<string>();

  let retryTimer: NodeJS.Timeout | undefined;
  let closed = false;
  let server = listen();

  function listen(): WebSocketServer {
    const current = new WebSocketServer({
      // Only this computer can connect, not the network
      host: '127.0.0.1',
      port,
      maxPayload: MAX_MESSAGE_BYTES,
      verifyClient: ({ origin }: { origin: string }) => {
        if (isOurExtension(origin, extensionIds)) return true;
        const site = toOrigin(origin ?? '');
        // The OK of the user counts for one connection
        // So after the user turns MCP off, the site can't come back by itself
        const allowedOnce = site !== null && allowedByUser.delete(site);
        if (allowedOnce || isAllowedOrigin(origin, origins)) return pages.length < MAX_PAGES;
        // Any website can try, so keep only a real origin, and only the newest few
        if (site) {
          refused.delete(site);
          refused.add(site);
          const [oldest] = refused;
          if (refused.size > MAX_REFUSED) refused.delete(oldest);
        }
        return false;
      },
    });

    current.on('listening', () => (error = null));
    current.on('error', (cause: NodeJS.ErrnoException) => {
      error = cause.message;
      if (cause.code !== 'EADDRINUSE') return;
      error = `Port ${port} is in use, maybe by another angular-scan-mcp, for example one you started by hand or one of another agent. Close that one. This one takes the port by itself when it is free.`;
      // An old copy can take a moment to stop, so keep trying
      current.close();
      if (!closed) retryTimer = setTimeout(() => (server = listen()), PORT_RETRY_MS);
    });
    current.on('connection', onConnection);
    return current;
  }

  function onConnection(socket: WebSocket, request: IncomingMessage): void {
    // Without this a broken connection would stop the whole server
    socket.on('error', () => socket.terminate());
    if (isOurExtension(request.headers.origin, extensionIds)) {
      socket.on('message', (data) => {
        void answerExtension(data).then((answer) => socket.send(JSON.stringify(answer)));
      });
      return;
    }
    const page: Page = { origin: request.headers.origin ?? '', api: remoteApi(socket) };
    pages.push(page);
    socket.on('close', () => pages.splice(pages.indexOf(page), 1));
  }

  /** The extension has two messages: the user allowed a site, or it needs the folder of a file */
  async function answerExtension(
    data: unknown,
  ): Promise<{ ok: boolean } | { folder: string | null }> {
    const message = readJson(data);
    if ('folderOf' in message) {
      const places = await folders().catch(() => []);
      return { folder: folderWith(message.folderOf, places) };
    }
    return { ok: allow(message.allow) };
  }

  /** Returns false if it is not a site */
  function allow(value: unknown): boolean {
    try {
      const site = toOrigin(String(value));
      if (!site || allowedByUser.size >= MAX_ALLOWED_BY_USER) return false;
      allowedByUser.add(site);
      refused.delete(site);
      return true;
    } catch {
      return false;
    }
  }

  return {
    find: (filter = '') => pages.findLast((page) => page.origin.includes(filter)),
    origins: () => pages.map((page) => page.origin),
    refused: () => [...refused],
    error: () => error,
    close: () => {
      closed = true;
      clearTimeout(retryTimer);
      server.close();
    },
  };
}

/** Asks the page over the socket. We only ever send `getReport` and `reset` */
function remoteApi(socket: WebSocket): AsyncAgentApi {
  let nextId = 1;
  const waiting = new Map<number, (answer: BridgeAnswer) => void>();

  socket.on('message', (data) => {
    try {
      const answer = JSON.parse(String(data)) as BridgeAnswer;
      waiting.get(answer.id)?.(answer);
    } catch {
      // Not JSON, so not from angular-scan
    }
  });

  const ask = (cmd: BridgeCommand): Promise<BridgeAnswer> =>
    new Promise((resolve, reject) => {
      const request: BridgeRequest = { id: nextId++, cmd };
      const timer = setTimeout(() => {
        waiting.delete(request.id);
        reject(new Error('The page did not answer in 5 seconds. Is the tab still open?'));
      }, ANSWER_TIMEOUT_MS);
      waiting.set(request.id, (answer) => {
        clearTimeout(timer);
        waiting.delete(request.id);
        resolve(answer);
      });
      socket.send(JSON.stringify(request));
    });

  return {
    getReport: async () => {
      const report = cleanReport((await ask('getReport')).report);
      if (!report) throw new Error('The page sent something that is not a report.');
      return report;
    },
    reset: async () => {
      await ask('reset');
    },
  };
}

/** Something that is not a JSON object is read as an empty one, so it gets a "no" */
function readJson(data: unknown): { allow?: unknown; folderOf?: unknown } {
  try {
    const value: unknown = JSON.parse(String(data));
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
}
