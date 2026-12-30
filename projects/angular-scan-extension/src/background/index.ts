import { allowOnMcpServer, canReachMcpServer, findFolderOnMcpServer } from './mcp-allow';
import type {
  BgInbound,
  BgTabStateResponse,
  ComponentReport,
  Fps,
  PageInbound,
  ReportResponse,
  ScanTabInfo,
  ScanTabsResponse,
} from '@shared/messages';
import { NS } from '@shared/messages';
import { getOriginOptions, hostOf, setOriginOptions } from '@shared/storage';
import { forgetBadge, refreshBadge } from './badge';
import { dropTab, getTab, hydrate, listTabs, updateTab, type TabState } from './tab-state';

// When frames disagree, the higher one wins
// An ad iframe without Angular must not hide the app
const MODE_RANK = { unknown: 0, no: 1, prod: 2, yes: 3 } as const;

const NOTHING_DETECTED = {
  detected: { mode: 'unknown' },
  frames: [],
  lastSummary: undefined,
} satisfies Partial<TabState>;

interface FrameReport {
  report: ComponentReport[];
  fps?: Fps;
}

const pendingReports = new Map<string, (result: FrameReport) => void>();

chrome.runtime.onInstalled.addListener(() => {
  chrome.action.setBadgeText({ text: '' }).catch(() => {});
});

chrome.tabs.onRemoved.addListener((tabId) => {
  dropTab(tabId);
  forgetBadge(tabId);
});

chrome.tabs.onUpdated.addListener(async (tabId, info, tab) => {
  if (info.status !== 'loading' || !tab.url) return;
  await hydrate();
  const host = hostOf(tab.url);
  const options = host ? await getOriginOptions(host) : { ...(await getOriginOptions('')) };
  updateTab(tabId, { host, options, ...NOTHING_DETECTED });
  await refreshBadge(getTab(tabId));
  // Route changes and the Back button also land here, but the page doesn't load again
  // So ask it to tell us again what it found
  await sendToPage(tabId, { ns: NS, dir: 'in', cmd: 'probe', id: cryptoId() });
});

chrome.runtime.onMessage.addListener((rawMsg, sender, sendResponse) => {
  if ((rawMsg as BgInbound | undefined)?.type === 'mcpAllow') {
    void allowFromPage(sender).then((ok) => sendResponse({ ok }));
    return true;
  }
  if ((rawMsg as BgInbound | undefined)?.type === 'mcpStatus') {
    void canReachMcpServer().then((ok) => sendResponse({ ok }));
    return true;
  }
  if ((rawMsg as BgInbound | undefined)?.type === 'mcpFolder') {
    const { host, file } = rawMsg as Extract<BgInbound, { type: 'mcpFolder' }>;
    void folderFromMcp(host, file).then((folder) => sendResponse({ folder }));
    return true;
  }
  const tabId = sender.tab?.id;
  // The report page is ours, but it opens in a tab, so it has a tab id too
  const isOurPage = sender.url?.startsWith(chrome.runtime.getURL(''));
  if (tabId == null || isOurPage) {
    void handlePopupMessage(rawMsg as BgInbound | PopupQuery | ListScanTabs, sendResponse);
    return true;
  }
  void handleTabMessage(tabId, sender.frameId ?? 0, rawMsg as BgInbound, sendResponse);
  return true;
});

/** Any script on the page can ask this, so only when the user turned on the MCP connection for its tab */
async function allowFromPage(sender: chrome.runtime.MessageSender): Promise<boolean> {
  await hydrate();
  if (sender.tab?.id == null || !getTab(sender.tab.id).options.mcp) return false;
  // Chrome tells us the site of the sender, the page can't choose it
  return allowOnMcpServer(sender.origin ?? '');
}

/** When MCP is off for this site, we don't talk to the server */
async function folderFromMcp(host: string, file: string): Promise<string | null> {
  if (!(await getOriginOptions(host)).mcp) return null;
  return findFolderOnMcpServer(file);
}

async function handleTabMessage(
  tabId: number,
  frameId: number,
  msg: BgInbound,
  sendResponse: (r: unknown) => void,
): Promise<void> {
  await hydrate();
  const state = getTab(tabId);
  switch (msg.type) {
    case 'getTabState': {
      // The top frame asks this once, when a new page starts. Forget the old page
      if (frameId === 0) updateTab(tabId, { ...NOTHING_DETECTED, recording: undefined });
      sendResponse(stateResponse(state));
      return;
    }
    case 'detected': {
      if (MODE_RANK[msg.state.mode] >= MODE_RANK[state.detected.mode]) {
        updateTab(tabId, { detected: msg.state });
      }
      if (msg.state.mode === 'yes') {
        if (!state.frames.includes(frameId)) {
          updateTab(tabId, { frames: [...state.frames, frameId] });
        }
        await sendToPage(
          tabId,
          { ns: NS, dir: 'in', cmd: 'init', payload: state.options, id: cryptoId() },
          frameId,
        );
      }
      await refreshBadge(state);
      sendResponse({ ok: true });
      return;
    }
    case 'tick': {
      updateTab(tabId, { lastSummary: msg.summary });
      await refreshBadge(getTab(tabId));
      sendResponse({ ok: true });
      return;
    }
    case 'reportResult': {
      const resolve = pendingReports.get(msg.id);
      pendingReports.delete(msg.id);
      resolve?.({ report: msg.report, fps: msg.fps });
      sendResponse({ ok: true });
      return;
    }
    default:
      sendResponse({ ok: false, error: 'unknown' });
  }
}

interface PopupQuery {
  type: 'popupQuery';
  tabId: number;
  payload?: BgInbound;
}

interface ListScanTabs {
  type: 'listScanTabs';
}

async function handlePopupMessage(
  msg: BgInbound | PopupQuery | ListScanTabs,
  sendResponse: (r: unknown) => void,
): Promise<void> {
  if (!('type' in msg)) {
    sendResponse({ ok: false });
    return;
  }
  if (msg.type === 'listScanTabs') {
    await handleListScanTabs(sendResponse);
    return;
  }
  if (msg.type !== 'popupQuery') {
    sendResponse({ ok: false });
    return;
  }
  await hydrate();
  const { tabId, payload } = msg;
  const state = getTab(tabId);
  if (!payload) {
    sendResponse(stateResponse(state));
    return;
  }

  switch (payload.type) {
    case 'setEnabled': {
      const options = state.host
        ? await setOriginOptions(state.host, { enabled: payload.enabled })
        : { ...state.options, enabled: payload.enabled };
      if (state.recording) await record(tabId, 'close');
      updateTab(tabId, { options });
      await sendToPage(tabId, {
        ns: NS,
        dir: 'in',
        cmd: payload.enabled ? 'init' : 'stop',
        payload: options,
        id: cryptoId(),
      } as PageInbound);
      await refreshBadge(getTab(tabId));
      sendResponse({ ok: true, options });
      return;
    }
    case 'setOptions': {
      const options = state.host
        ? await setOriginOptions(state.host, payload.patch)
        : { ...state.options, ...payload.patch };
      updateTab(tabId, { options });
      await sendToPage(tabId, {
        ns: NS,
        dir: 'in',
        cmd: 'setOptions',
        payload: options,
        id: cryptoId(),
      });
      await refreshBadge(getTab(tabId));
      sendResponse({ ok: true, options });
      return;
    }
    case 'reset': {
      await sendToPage(tabId, { ns: NS, dir: 'in', cmd: 'reset', id: cryptoId() });
      updateTab(tabId, { lastSummary: undefined });
      await refreshBadge(getTab(tabId));
      sendResponse({ ok: true });
      return;
    }
    case 'record': {
      await record(tabId, payload.action);
      sendResponse({ ok: true });
      return;
    }
    case 'mcpConnect': {
      await sendToPage(tabId, { ns: NS, dir: 'in', cmd: 'mcpConnect', id: cryptoId() });
      sendResponse({ ok: true });
      return;
    }
    case 'getReport': {
      sendResponse(await requestReport(tabId));
      return;
    }
    case 'highlight': {
      const idsByFrame = new Map<number, string[]>();
      for (const fullId of payload.componentIds) {
        const [frame, id] = fullId.split(':');
        const frameId = Number(frame);
        idsByFrame.set(frameId, [...(idsByFrame.get(frameId) ?? []), id]);
      }
      for (const [frameId, componentIds] of idsByFrame) {
        await sendToPage(
          tabId,
          { ns: NS, dir: 'in', cmd: 'highlight', componentIds, id: cryptoId() },
          frameId,
        );
      }
      sendResponse({ ok: true });
      return;
    }
    default:
      sendResponse({ ok: false, error: 'unsupported' });
  }
}

function stateResponse({
  detected,
  options,
  recording,
  lastSummary,
}: TabState): BgTabStateResponse {
  return { detected, options, recording, lastSummary };
}

async function record(tabId: number, action: 'start' | 'stop' | 'close'): Promise<void> {
  const recording = { start: 'on', stop: 'stopped', close: undefined } as const;
  updateTab(tabId, { recording: recording[action] });
  if (action === 'start')
    await sendToPage(tabId, { ns: NS, dir: 'in', cmd: 'reset', id: cryptoId() });
  await sendToPage(tabId, {
    ns: NS,
    dir: 'in',
    cmd: 'pause',
    paused: action === 'stop',
    id: cryptoId(),
  });
}

async function handleListScanTabs(sendResponse: (r: unknown) => void): Promise<void> {
  await hydrate();
  const tabs: ScanTabInfo[] = [];
  for (const state of listTabs()) {
    if (state.detected.mode !== 'yes') continue;
    let title = '';
    let url = '';
    try {
      const tab = await chrome.tabs.get(state.tabId);
      title = tab.title ?? '';
      url = tab.url ?? '';
    } catch {
      continue; // The tab was closed
    }
    tabs.push({
      tabId: state.tabId,
      title,
      url,
      host: state.host,
      detected: state.detected,
      lastSummary: state.lastSummary,
    });
  }
  const response: ScanTabsResponse = { ok: true, tabs };
  sendResponse(response);
}

async function requestReport(tabId: number): Promise<ReportResponse> {
  const frames = await Promise.all(
    getTab(tabId).frames.map((frameId) => requestFrameReport(tabId, frameId)),
  );
  // The browser draws all frames of a tab together, so one number is enough
  return { ok: true, report: frames.flatMap((f) => f.report), fps: frames.find((f) => f.fps)?.fps };
}

async function requestFrameReport(tabId: number, frameId: number): Promise<FrameReport> {
  const id = cryptoId();
  const promise = new Promise<FrameReport>((resolve) => {
    pendingReports.set(id, resolve);
    setTimeout(() => {
      if (pendingReports.delete(id)) resolve({ report: [] });
    }, 1500);
  });
  const sent = await sendToPage(tabId, { ns: NS, dir: 'in', cmd: 'getReport', id }, frameId);
  if (!sent) {
    pendingReports.delete(id);
    return { report: [] };
  }
  const { report, fps } = await promise;
  // Every frame starts its ids at c1, so add the frame id to keep them unique
  return { report: report.map((row) => ({ ...row, id: `${frameId}:${row.id}` })), fps };
}

/** Sends to one frame, or to all frames of the tab when there is no `frameId` */
async function sendToPage(tabId: number, message: PageInbound, frameId?: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, message, frameId === undefined ? {} : { frameId });
    return true;
  } catch {
    // The content script may not be ready yet
    return false;
  }
}

function cryptoId(): string {
  return Math.random().toString(36).slice(2, 10);
}
