import {
  editorUrl,
  getEditorSettings,
  isFullPath,
  needsEditorLink,
  openEditor,
  saveEditorSettings,
  withFolder,
  type Editor,
} from '@shared/editor';
import type {
  BgInbound,
  BgTabStateResponse,
  ComponentReport,
  Fps,
  Recording,
  ReportResponse,
} from '@shared/messages';
import {
  isLocalOrigin,
  isPort,
} from '../../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';
import { allowMcpSite, getMcpSites } from '@shared/mcp-sites';
import { copyText } from '@shared/clipboard';
import { DEFAULT_OPTIONS, type ScanOptions } from '@shared/settings';
import {
  copyLabel,
  copySource,
  drawBar,
  drawHint,
  drawSource,
  drawSummary,
  drawWhy,
  fpsText,
  groupComponents,
  showToast,
  syncRows,
  toggleWhy,
  type ComponentGroup,
} from '@shared/view';

interface PopupQuery {
  type: 'popupQuery';
  tabId: number;
  payload?: BgInbound;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const siteEl = $('site');
const enabledLabel = $('enabled-label');
const enabledText = $('enabled-text');
const enabledInput = $<HTMLInputElement>('enabled');
const messageEl = $('message');
const messageTitle = $('message-title');
const messageText = $('message-text');
const startBtn = $<HTMLButtonElement>('start');
const resultsEl = $('results');
const recordingEl = $('recording');
const recordingText = $('recording-text');
const recordingAction = $<HTMLButtonElement>('recording-action');
const recordBtn = $<HTMLButtonElement>('record');
const listEl = $<HTMLUListElement>('components');
const rowTemplate = $<HTMLTemplateElement>('row');
const optOverlay = $<HTMLInputElement>('opt-overlay');
const optBadges = $<HTMLInputElement>('opt-badges');
const optHeatmap = $<HTMLInputElement>('opt-heatmap');
const optEditor = $<HTMLSelectElement>('opt-editor');
const optFolder = $<HTMLInputElement>('opt-folder');
const optEditorUrl = $<HTMLInputElement>('opt-editor-url');
const editorOptions = $('editor-options');
const optLog = $<HTMLInputElement>('opt-log');
const optMcp = $<HTMLInputElement>('opt-mcp');
const optMcpPort = $<HTMLInputElement>('opt-mcp-port');
const mcpOptions = $('mcp-options');
const viewMain = $('view-main');
const viewSettings = $('view-settings');
const openSettings = $<HTMLButtonElement>('open-settings');
const mcpNotice = $<HTMLElement>('mcp-notice');
const mcpNoticeText = $<HTMLElement>('mcp-notice-text');
const mcpAllow = $<HTMLButtonElement>('mcp-allow');
const mcpHelp = $('mcp-help');
const optFlash = $<HTMLInputElement>('opt-flash');
const optFlashOut = $<HTMLOutputElement>('opt-flash-out');

// The side panel shows this same page, but it stays open
const isPanel = !chrome.extension.getViews({ type: 'popup' }).includes(window);

let tabId: number | null = null;
let windowId: number = chrome.windows.WINDOW_ID_CURRENT;
let host = '';
/** Like `https://staging.example.com`, the MCP server knows a site by it */
let origin = '';
let recording: Recording | undefined;
let groups: ComponentGroup[] = [];

void boot();

async function boot(): Promise<void> {
  $('version').textContent = chrome.runtime.getManifest().version;
  document.body.classList.toggle('panel', isPanel);
  $('open-panel').hidden = isPanel;
  wireInputs();
  await refresh();
  setInterval(refresh, 750);
  setInterval(refreshReport, 1500);
}

/** In the side panel the user can switch to another tab at any time */
async function followActiveTab(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.windowId) windowId = tab.windowId;
  // Chrome doesn't let extensions run on its own pages, and gives no url for them
  const canRun = !!tab?.id && /^(https?|file):/.test(tab.url ?? '');
  host = canRun ? new URL(tab.url!).host : '';
  origin = canRun ? new URL(tab.url!).origin : '';
  const nextId = canRun ? tab.id! : null;
  if (nextId === tabId) return;
  tabId = nextId;
  mcpNotice.hidden = true;
  const settings = await getEditorSettings(host);
  optEditor.value = settings.editor;
  optFolder.value = settings.folder;
  optEditorUrl.value = settings.customUrl;
  editorOptions.hidden = settings.editor !== 'custom';
  showFoundFolder(settings.foundFolder);
  renderReport([]);
  void refreshReport();
}

async function refresh(): Promise<void> {
  await followActiveTab();
  if (tabId == null) {
    siteEl.textContent = '';
    enabledLabel.hidden = true;
    showMessage('Can’t scan this page', 'Go to the tab of your Angular app.');
    return;
  }
  const asked = tabId;
  const state = await query({ type: 'popupQuery', tabId });
  if (state && asked === tabId) applyState(state);
}

async function refreshReport(): Promise<void> {
  if (tabId == null) return;
  const asked = tabId;
  const response = await chrome.runtime
    .sendMessage<
      PopupQuery,
      ReportResponse
    >({ type: 'popupQuery', tabId, payload: { type: 'getReport' } })
    .catch(() => null);
  if (!response?.ok || asked !== tabId) return;
  renderReport(response.report, response.fps);
}

function applyState(state: BgTabStateResponse): void {
  const { mode, angularVersion } = state.detected;
  const { options } = state;
  const canScan = mode === 'yes';
  const version = angularVersion ? `Angular ${angularVersion}` : 'Angular';

  siteEl.textContent = canScan ? `${host} · ${version}` : host;
  enabledLabel.hidden = !canScan;
  enabledInput.checked = options.enabled;
  enabledText.textContent = options.enabled ? 'On' : 'Off';

  if (canScan && options.enabled) {
    messageEl.hidden = true;
    resultsEl.hidden = false;
  } else if (canScan) {
    showMessage(
      'Scanning is off',
      'Start it, then use your app. You will see which components render, and which renders were wasted.',
      true,
    );
  } else if (mode === 'prod') {
    showMessage(
      'This is a production build',
      `${version} is here, but scanning only works in dev mode. Run your app with “ng serve”.`,
    );
  } else if (mode === 'no') {
    showMessage(
      'No Angular on this page',
      'Open an Angular app that runs in dev mode, for example with “ng serve”.',
    );
  } else {
    showMessage('Looking for Angular…', '');
  }

  recording = state.recording;
  recordingEl.hidden = !recording;
  recordBtn.hidden = !!recording;
  recordingEl.classList.toggle('recording--on', recording === 'on');
  setText(
    recordingText,
    recording === 'on'
      ? 'Recording. Use your app, then press Stop.'
      : 'These are the renders of your recording.',
  );
  setText(recordingAction, recording === 'on' ? 'Stop' : 'Back to live');

  optOverlay.checked = options.showOverlay;
  optBadges.checked = options.showBadges;
  optHeatmap.checked = options.showHeatmap;
  optLog.checked = options.log;
  optMcp.checked = options.mcp;
  mcpOptions.hidden = !options.mcp;
  mcpPort = options.mcpPort;
  // Don't change the number while the user types it
  if (document.activeElement !== optMcpPort) optMcpPort.value = String(mcpPort);
  void renderMcpNotice(options.mcp);
  // Don't move the slider while the user drags it
  if (!optFlash.matches(':active')) {
    optFlash.value = String(options.flashDurationMs);
    optFlashOut.value = `${options.flashDurationMs} ms`;
  }
  const tick = state.lastSummary;
  $('tick-time').textContent = tick ? `${tick.durationMs.toFixed(1)} ms` : '–';
}

/** A status is read out loud on each change, so don't set the same text again */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

function showMessage(title: string, text: string, canStart = false): void {
  resultsEl.hidden = true;
  messageEl.hidden = false;
  messageTitle.textContent = title;
  messageText.textContent = text;
  startBtn.hidden = !canStart;
}

function renderReport(report: ComponentReport[], fps?: Fps): void {
  $('fps').textContent = fpsText(fps);
  groups = groupComponents(report).sort((a, b) => b.wasted - a.wasted || b.renders - a.renders);
  const max = Math.max(1, ...groups.map((g) => g.renders));

  drawSummary(groups);
  syncRows(
    listEl,
    groups,
    () => rowTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement,
    (row, group) => updateRow(row, group, max),
  );
}

function updateRow(row: HTMLElement, group: ComponentGroup, max: number): void {
  const part = (name: string) => row.querySelector<HTMLElement>(`[data-${name}]`)!;
  part('name').textContent = group.name;
  part('name').title = group.name;
  part('copies').textContent = group.ids.length > 1 ? `×${group.ids.length}` : '';
  drawSource(part('source'), group);
  drawHint(part('hint'), group);
  drawWhy(part('why'), group);
  part('numbers').textContent =
    group.renders > 0 ? `${group.wasted} wasted of ${group.renders}` : 'No renders yet';
  drawBar(part('bar'), group.renders, group.wasted, max);
  setLabel(row.querySelector('[data-action="show"]')!, `Show ${group.name} on the page`);
  setLabel(row.querySelector('[data-action="copy"]')!, copyLabel(group));
}

function setLabel(button: HTMLElement, label: string): void {
  button.title = label;
  button.setAttribute('aria-label', label);
}

function wireInputs(): void {
  enabledInput.addEventListener('change', () => setEnabled(enabledInput.checked));
  startBtn.addEventListener('click', () => setEnabled(true));
  optOverlay.addEventListener('change', () => sendPatch({ showOverlay: optOverlay.checked }));
  optBadges.addEventListener('change', () => sendPatch({ showBadges: optBadges.checked }));
  optHeatmap.addEventListener('change', () => sendPatch({ showHeatmap: optHeatmap.checked }));
  optEditor.addEventListener('change', () => {
    // The link only matters for an editor that is not in the list
    editorOptions.hidden = optEditor.value !== 'custom';
    saveEditor();
  });
  optFolder.addEventListener('change', saveEditor);
  optEditorUrl.addEventListener('change', saveEditor);
  optLog.addEventListener('change', () => sendPatch({ log: optLog.checked }));
  optMcp.addEventListener('change', () => sendPatch({ mcp: optMcp.checked }));
  optMcpPort.addEventListener('change', () => {
    const port = Number(optMcpPort.value);
    if (!isPort(port)) {
      optMcpPort.value = String(mcpPort);
      return;
    }
    // Ask the new port now, not in 5 seconds
    mcpStatusAt = 0;
    sendPatch({ mcpPort: port });
  });
  $('mcp-copy').addEventListener('click', () => void copyMcpConfig());
  mcpAllow.addEventListener('click', () => {
    void allowMcpSite(origin).then(() => {
      mcpNotice.hidden = true;
      // The page waits longer after each failed try. This makes it connect now
      void send({ type: 'mcpConnect' });
    });
  });
  optFlash.addEventListener('input', () => {
    optFlashOut.value = `${optFlash.value} ms`;
  });
  optFlash.addEventListener('change', () => sendPatch({ flashDurationMs: Number(optFlash.value) }));
  recordBtn.addEventListener('click', () => void record('start'));
  recordingAction.addEventListener(
    'click',
    () => void record(recording === 'on' ? 'stop' : 'close'),
  );
  openSettings.addEventListener('click', () => showSettings(viewSettings.hidden));
  $('close-settings').addEventListener('click', () => showSettings(false));
  $('open-panel').addEventListener('click', () => {
    // Chrome only allows this directly in the click
    void chrome.sidePanel.open({ windowId }).then(() => window.close());
  });
  $('reset').addEventListener('click', () => void send({ type: 'reset' }).then(refreshReport));
  $('report-open').addEventListener('click', () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL(`src/reader/reader.html?tab=${tabId}`) });
  });
  listEl.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    const key = button?.closest<HTMLElement>('[data-key]')?.dataset.key;
    const group = groups.find((g) => g.key === key);
    if (!button || !group) return;
    if (button.dataset.action === 'why') toggleWhy(button);
    else if (button.dataset.action === 'copy') void copySource(group);
    else if (button.dataset.action === 'open') void openSource(group);
    else void send({ type: 'highlight', componentIds: group.ids });
  });
}

function showSettings(show: boolean): void {
  viewSettings.hidden = !show;
  viewMain.hidden = show;
  openSettings.setAttribute('aria-expanded', String(show));
  // Keyboard and screen reader users should land on the screen that opened
  if (show) $('settings-title').focus();
  else openSettings.focus();
  if (show) void getEditorSettings(host).then(({ foundFolder }) => showFoundFolder(foundFolder));
}

async function setEnabled(enabled: boolean): Promise<void> {
  await send({ type: 'setEnabled', enabled });
  await refreshReport();
}

async function record(action: 'start' | 'stop' | 'close'): Promise<void> {
  await send({ type: 'record', action });
  await refreshReport();
}

function editorSettings() {
  return {
    editor: optEditor.value as Editor,
    folder: optFolder.value.trim(),
    customUrl: optEditorUrl.value.trim(),
  };
}

function saveEditor(): void {
  const settings = editorSettings();
  if (settings.folder && !isFullPath(settings.folder)) {
    showToast('Use the full path, for example /Users/me/my-app');
    return;
  }
  // An empty link is fine while the user still types it
  if (settings.customUrl && needsEditorLink(settings)) {
    showToast('Use a link of your editor with {path}, like idea://open?file={path}&line={line}');
    return;
  }
  void saveEditorSettings(host, settings);
}

/** The found folder shows in the empty field, so the user sees there is nothing to type */
function showFoundFolder(found = ''): void {
  optFolder.placeholder = found || '/Users/me/my-app';
  optFolder.title = found ? `Found from your dev server: ${found}` : '';
}

async function openSource(group: ComponentGroup): Promise<void> {
  // Read it again, the page can find the folder after the popup opened
  const { foundFolder } = await getEditorSettings(host);
  showFoundFolder(foundFolder);
  if (needsEditorLink(editorSettings())) {
    showSettings(true);
    optEditorUrl.focus();
    showToast('Add the link of your editor first');
    return;
  }
  const settings = await withFolder(host, { ...editorSettings(), foundFolder }, group.source);
  if (!isFullPath(settings.folder || settings.foundFolder || '')) {
    showSettings(true);
    optFolder.focus();
    showToast('Add your project folder first');
    return;
  }
  const url = editorUrl(settings, group.source);
  if (url) openEditor(url);
  else showToast('This path is outside your project');
}

const MCP_STATUS_EVERY_MS = 5000;
let mcpPort = DEFAULT_OPTIONS.mcpPort;
let mcpServerUp = true;
let mcpStatusAt = 0;

/** Asks the background if the MCP server runs. Not on every refresh, each check opens a connection */
async function isMcpServerUp(): Promise<boolean> {
  if (Date.now() - mcpStatusAt < MCP_STATUS_EVERY_MS) return mcpServerUp;
  mcpStatusAt = Date.now();
  try {
    // Not with `send()`, that one is for messages to the tab
    const answer = await chrome.runtime.sendMessage<BgInbound, { ok?: boolean }>({
      type: 'mcpStatus',
    });
    mcpServerUp = answer?.ok === true;
  } catch {
    mcpServerUp = false;
  }
  return mcpServerUp;
}

/** Says on top why the MCP connection can't work, with the button that fixes it */
async function renderMcpNotice(mcpOn: boolean): Promise<void> {
  const site = origin;
  const on = mcpOn && site !== '';
  // A page opened from a file has no site, so the server can never let it in
  const fromFile = on && !/^https?:/.test(site);
  const canConnect = on && !fromFile;
  const needsOk = canConnect && !isLocalOrigin(site) && !(await getMcpSites()).includes(site);
  const serverDown = canConnect && !needsOk && !(await isMcpServerUp());
  // The user went to another tab while we waited
  if (site !== origin) return;
  let text = '';
  if (fromFile) {
    text = `A page opened from a file can't connect to the MCP server. Open your app from a dev server, for example with ng serve.`;
  } else if (needsOk) {
    text = `${site} is not on this computer, so it can't connect to the MCP server yet. If you allow it, this site can send its scan report to your AI agent.`;
  } else if (serverDown) {
    text = `Can’t reach angular-scan-mcp on port ${mcpPort} of this computer. Add it to your AI agent, then start the agent. If it runs already, check that it uses the same port.`;
  }
  setText(mcpNoticeText, text);
  mcpAllow.hidden = !needsOk;
  mcpHelp.hidden = !serverDown;
  mcpNotice.hidden = text === '';
}

/** What the user adds to their AI agent. The port is there only when it is not the default */
function mcpConfig(port: number): string {
  const args = ['-y', 'angular-scan-mcp'];
  if (port !== DEFAULT_OPTIONS.mcpPort) args.push('--port', String(port));
  return JSON.stringify({ mcpServers: { 'angular-scan': { command: 'npx', args } } }, null, 2);
}

async function copyMcpConfig(): Promise<void> {
  const copied = await copyText(mcpConfig(mcpPort));
  showToast(copied ? 'Copied. Paste it in the MCP config of your agent' : 'Could not copy');
}

function sendPatch(patch: Partial<ScanOptions>): void {
  void send({ type: 'setOptions', patch });
}

async function send(payload: BgInbound): Promise<void> {
  if (tabId == null) return;
  await chrome.runtime.sendMessage<PopupQuery>({ type: 'popupQuery', tabId, payload });
  await refresh();
}

async function query(msg: PopupQuery): Promise<BgTabStateResponse | null> {
  try {
    const r = await chrome.runtime.sendMessage<PopupQuery, BgTabStateResponse>(msg);
    return r ?? null;
  } catch {
    return null;
  }
}
