import { NS, type PageOutbound } from '@shared/messages';

/** The extension answers fast, and without an answer the page just tries to connect */
const ANSWER_TIMEOUT_MS = 1500;

/** Asks the extension to tell the MCP server that the user allowed this site. Waits for the answer */
export function askExtensionToAllow(): Promise<void> {
  return new Promise((resolve) => {
    const id = `mcp-${Date.now()}`;
    const done = (): void => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      resolve();
    };
    const onMessage = (event: MessageEvent): void => {
      const data = event.data as { ns?: unknown; cmd?: unknown; id?: unknown } | null;
      if (event.source !== window || data?.ns !== NS) return;
      if (data.cmd === 'mcpAllowed' && data.id === id) done();
    };
    const timer = setTimeout(done, ANSWER_TIMEOUT_MS);
    window.addEventListener('message', onMessage);
    const message: PageOutbound = { ns: NS, dir: 'out', cmd: 'mcpAllow', id };
    window.postMessage(message, window.location.origin);
  });
}
