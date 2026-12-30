import type { BgInbound, PageInbound, PageOutbound } from '@shared/messages';
import { NS, isPageOutbound } from '@shared/messages';
import { findProjectFolder } from './project-folder';

let lookedForFolder = false;

relayPageToBackground();
relayBackgroundToPage();
requestInitialState();

function relayPageToBackground(): void {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const data = event.data;
    if (!isPageOutbound(data)) return;
    routeToBackground(data);
  });
}

function routeToBackground(msg: PageOutbound): void {
  switch (msg.cmd) {
    case 'detected':
      void send({ type: 'detected', state: msg.payload });
      // Angular is loaded now, so its files are in the list of the page
      if (msg.payload.mode === 'yes' && !lookedForFolder) {
        lookedForFolder = true;
        void findProjectFolder().catch(() => undefined);
      }
      return;
    case 'tick':
      void send({ type: 'tick', summary: msg.payload });
      return;
    case 'report':
      void send({ type: 'reportResult', id: msg.id, report: msg.payload, fps: msg.fps });
      return;
    case 'mcpAllow': {
      const answer: PageInbound = { ns: NS, dir: 'in', cmd: 'mcpAllowed', id: msg.id };
      void send({ type: 'mcpAllow' }).then(() =>
        window.postMessage(answer, window.location.origin),
      );
      return;
    }
    default:
      return;
  }
}

function relayBackgroundToPage(): void {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || typeof msg !== 'object' || (msg as { ns?: string }).ns !== NS) {
      sendResponse({ ok: false });
      return false;
    }
    window.postMessage(msg as PageInbound, window.location.origin);
    sendResponse({ ok: true });
    return false;
  });
}

async function requestInitialState(): Promise<void> {
  try {
    const response = await chrome.runtime.sendMessage<BgInbound>({ type: 'getTabState' });
    if (response?.options) {
      window.postMessage(
        {
          ns: NS,
          dir: 'in',
          cmd: 'init',
          payload: response.options,
          id: 'initial',
        } satisfies PageInbound,
        window.location.origin,
      );
    }
  } catch {
    // The background may still be starting
  }
}

function send(message: BgInbound): Promise<unknown> {
  // After an extension update this old script still runs, and sendMessage throws
  // right away, before it returns a promise, so .catch() alone is not enough
  try {
    return chrome.runtime.sendMessage(message).catch(() => undefined);
  } catch {
    return Promise.resolve(undefined);
  }
}
