import type { PageInbound, PageOutbound } from '@shared/messages';
import { NS } from '@shared/messages';
import { DEFAULT_OPTIONS } from '@shared/settings';
import { probeAngular } from '@shared/detection';
import { Scanner } from './scanner';

declare global {
  interface Window {
    __angularScanBridge?: {
      version: string;
      stop: () => void;
    };
  }
}

if (window.__angularScanBridge) {
  // Already running, don't register twice
} else {
  init();
}

function init(): void {
  let scanner: Scanner | null = null;
  let detected = probeAngular();
  let attempts = 0;
  const maxAttempts = 20;

  const announce = (): void => {
    detected = probeAngular();
    emit({ ns: NS, dir: 'out', cmd: 'detected', payload: detected });
  };

  const settle = (): void => {
    announce();
    // Angular is ready a bit before the root element gets its version, so keep looking
    if (detected.mode === 'yes' && detected.angularVersion) return;
    if (attempts >= maxAttempts) return;
    attempts++;
    setTimeout(settle, 500);
  };

  const attachListener = (): void => {
    window.addEventListener('message', (event) => {
      if (event.source !== window) return;
      const data = event.data;
      if (!isPageInbound(data)) return;
      handle(data);
    });
  };

  const handle = (msg: PageInbound): void => {
    if (msg.cmd === 'probe') {
      announce();
      return;
    }
    if (detected.mode !== 'yes') return;
    switch (msg.cmd) {
      case 'init': {
        if (!scanner) scanner = new Scanner({ ...DEFAULT_OPTIONS, ...msg.payload });
        else scanner.setOptions(msg.payload);
        if (msg.payload.enabled) scanner.start();
        ack(msg.id);
        return;
      }
      case 'setOptions': {
        scanner?.setOptions(msg.payload);
        ack(msg.id);
        return;
      }
      case 'stop': {
        scanner?.stop();
        ack(msg.id);
        return;
      }
      case 'reset': {
        scanner?.reset();
        ack(msg.id);
        return;
      }
      case 'pause': {
        scanner?.setPaused(msg.paused);
        ack(msg.id);
        return;
      }
      case 'getReport': {
        const payload = scanner?.report() ?? [];
        const fps = scanner?.fps() ?? { now: null, lowest: null };
        emit({ ns: NS, dir: 'out', cmd: 'report', payload, fps, id: msg.id });
        return;
      }
      case 'highlight': {
        scanner?.highlight(msg.componentIds);
        ack(msg.id);
        return;
      }
      case 'mcpConnect': {
        scanner?.reconnectMcp();
        ack(msg.id);
        return;
      }
      default:
        return;
    }
  };

  window.__angularScanBridge = {
    version: '0.3.0',
    stop: () => {
      scanner?.stop();
      scanner = null;
    },
  };

  attachListener();
  settle();
}

function isPageInbound(value: unknown): value is PageInbound {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { ns?: unknown; dir?: unknown }).ns === NS &&
    (value as { dir?: unknown }).dir === 'in'
  );
}

function emit(msg: PageOutbound): void {
  window.postMessage(msg, window.location.origin);
}

function ack(id: string): void {
  emit({ ns: NS, dir: 'out', cmd: 'ack', id });
}
