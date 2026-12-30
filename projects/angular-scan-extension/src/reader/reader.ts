import { editorUrl, getEditorSettings, isEditorLink, openEditor, withFolder } from '@shared/editor';
import { saveCsv, saveJson } from '@shared/export';
import type { Fps, ReportResponse, ScanTabInfo, ScanTabsResponse } from '@shared/messages';
import {
  copyLabel,
  copySource,
  drawBar,
  drawHint,
  drawSource,
  drawSummary,
  drawWhy,
  groupComponents,
  percent,
  showToast,
  syncRows,
  toggleWhy,
  type ComponentGroup,
} from '@shared/view';
import { type LoadedReport, parseReportFile } from './parse';

type SortKey = 'name' | 'renders' | 'wasted' | 'perSecond';

const REFRESH_MS = 1500;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const liveBar = $('live-bar');
const fileBar = $('file-bar');
const tabSelect = $<HTMLSelectElement>('tab-select');
const autoInput = $<HTMLInputElement>('auto');
const fileInput = $<HTMLInputElement>('file-input');
const saveJsonBtn = $<HTMLButtonElement>('save-json');
const saveCsvBtn = $<HTMLButtonElement>('save-csv');
const emptyEl = $('empty');
const resultsEl = $('results');
const tableBody = $<HTMLTableSectionElement>('report-body');
const rowTemplate = $<HTMLTemplateElement>('row');
const searchInput = $<HTMLInputElement>('search');
const onlyWasted = $<HTMLInputElement>('only-wasted');
const headers = document.querySelectorAll<HTMLElement>('th[data-sort]');

let current: LoadedReport | null = null;
let fps: Fps | undefined;
let groups: ComponentGroup[] = [];
let before: { label: string; groups: Map<string, ComponentGroup> } | null = null;
let pickBefore = false;
const hosts = new Map<string, string>();
let sortKey: SortKey = 'wasted';
let sortDesc = true;

void boot();

async function boot(): Promise<void> {
  wireSource();
  wireFile();
  wireTable();
  // The popup sends the id of the tab the user came from
  await loadTabs(new URLSearchParams(location.search).get('tab') ?? '');
  setInterval(() => {
    if (autoInput.checked && !document.hidden && isLive()) void loadFromTab();
  }, REFRESH_MS);
}

function isLive(): boolean {
  return current?.origin !== 'file';
}

function wireSource(): void {
  tabSelect.addEventListener('change', () => void loadFromTab());
  autoInput.addEventListener('change', () => autoInput.checked && void loadFromTab());
  $('back-to-live').addEventListener('click', () => {
    current = null;
    void loadTabs(tabSelect.value);
  });
  // The user can open an app or start scanning in another tab, then come back here
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && isLive()) void loadTabs(tabSelect.value);
  });
  saveJsonBtn.addEventListener('click', () =>
    saveJson(Number(tabSelect.value), current?.rows ?? []),
  );
  saveCsvBtn.addEventListener('click', () => saveCsv(current?.rows ?? []));
}

async function loadTabs(selected: string): Promise<void> {
  const res = await sendMessage<ScanTabsResponse>({ type: 'listScanTabs' });
  const tabs = res?.tabs ?? [];
  tabs.forEach((t) => hosts.set(String(t.tabId), t.host ?? ''));
  tabSelect.replaceChildren(...tabs.map((t) => new Option(tabLabel(t), String(t.tabId))));
  if (tabs.some((t) => String(t.tabId) === selected)) tabSelect.value = selected;
  if (tabs.length === 0) {
    current = null;
    render();
    return;
  }
  await loadFromTab();
}

function tabLabel(t: ScanTabInfo): string {
  const title = t.title || `Tab ${t.tabId}`;
  return t.host && !title.includes(t.host) ? `${title} (${t.host})` : title;
}

async function loadFromTab(): Promise<void> {
  const tabId = tabSelect.value;
  if (!tabId) return;
  const res = await sendMessage<ReportResponse>({
    type: 'popupQuery',
    tabId: Number(tabId),
    payload: { type: 'getReport' },
  });
  // The user may have opened a file or picked another tab while we were waiting
  if (!isLive() || tabSelect.value !== tabId) return;
  current = {
    origin: 'live',
    label: tabSelect.selectedOptions[0]?.text ?? '',
    rows: res?.report ?? [],
  };
  fps = res?.fps;
  render();
}

function wireFile(): void {
  $('open-file').addEventListener('click', () => pickFile(false));
  $('compare').addEventListener('click', () => pickFile(true));
  $('stop-compare').addEventListener('click', () => {
    before = null;
    render();
  });
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) void loadFile(file, pickBefore);
    // Lets the user open the same file again
    fileInput.value = '';
  });
  document.addEventListener('dragover', (e) => {
    e.preventDefault();
    document.body.classList.add('dragover');
  });
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) document.body.classList.remove('dragover');
  });
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    document.body.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) void loadFile(file);
  });
}

function pickFile(asBefore: boolean): void {
  pickBefore = asBefore;
  fileInput.click();
}

async function loadFile(file: File, asBefore = false): Promise<void> {
  try {
    const report = parseReportFile(file.name, await file.text());
    if (asBefore)
      before = {
        label: file.name,
        groups: new Map(groupComponents(report.rows).map((g) => [g.key, g])),
      };
    else current = report;
    render();
  } catch (err) {
    showToast(`Can’t read this file: ${err instanceof Error ? err.message : 'unknown error'}`);
  }
}

function render(): void {
  const live = isLive();
  const rows = current?.rows ?? [];
  liveBar.hidden = !live || tabSelect.options.length === 0;
  fileBar.hidden = live;
  saveJsonBtn.hidden = !live;
  saveCsvBtn.hidden = !live;
  saveJsonBtn.disabled = rows.length === 0;
  saveCsvBtn.disabled = rows.length === 0;
  $('source-label').textContent = sourceText();

  $('compare-bar').hidden = !before || rows.length === 0;

  emptyEl.hidden = rows.length > 0;
  resultsEl.hidden = rows.length === 0;
  if (rows.length === 0) {
    renderEmpty();
    return;
  }

  groups = groupComponents(rows);
  drawSummary(groups);
  $('stat-components').textContent = String(groups.length);
  $('stat-renders').textContent = String(sum(groups, 'renders'));
  $('stat-fps-box').hidden = !live || fps?.lowest == null;
  $('stat-fps').textContent = String(fps?.lowest ?? '');
  if (before) compareWith(before);
  renderTable();
}

function sum(list: ComponentGroup[], key: 'renders' | 'wasted'): number {
  return list.reduce((total, group) => total + group[key], 0);
}

function compareWith({ label, groups: old }: NonNullable<typeof before>): void {
  const oldGroups = [...old.values()];
  const describe = (list: ComponentGroup[]) =>
    `${percent(sum(list, 'wasted'), sum(list, 'renders'))} wasted of ${sum(list, 'renders')} renders`;
  $('compare-text').textContent = `${label}: ${describe(oldGroups)}. Now: ${describe(groups)}.`;
  // A component that is gone is good to know too
  const keys = new Set(groups.map((g) => g.key));
  for (const group of oldGroups) {
    if (keys.has(group.key)) continue;
    groups.push({ ...group, ids: [], renders: 0, wasted: 0, perSecond: 0, newCopies: [], why: [] });
  }
}

/** The tab picker already shows the live tab, so only files need a label */
function sourceText(): string {
  if (current?.origin !== 'file') return '';
  const savedAt = current.generatedAt
    ? `, saved ${new Date(current.generatedAt).toLocaleString()}`
    : '';
  return `${current.label}${savedAt}`;
}

function renderEmpty(): void {
  let title = 'No Angular tabs found';
  let text =
    'Open your Angular app in dev mode and start scanning from the Angular Scan icon. Then come back here. You can also drop a saved report on this page.';
  if (current?.origin === 'file') {
    title = 'This file has no components';
    text = 'Open another file, or go back to your live tabs.';
  } else if (current) {
    title = 'No data from this tab yet';
    text = 'Go to the tab, click the Angular Scan icon and start scanning.';
  }
  $('empty-title').textContent = title;
  $('empty-text').textContent = text;
}

function renderTable(): void {
  headers.forEach((th) => {
    if (th.dataset.sort === sortKey) th.ariaSort = sortDesc ? 'descending' : 'ascending';
    else th.ariaSort = null;
  });
  const query = searchInput.value.trim().toLowerCase();
  const visible = groups
    .filter((g) => g.name.toLowerCase().includes(query) && (!onlyWasted.checked || g.wasted > 0))
    .sort(compare);
  const max = Math.max(1, ...groups.map((g) => g.renders));
  $('row-count').textContent = `${visible.length} of ${groups.length}`;
  syncRows(
    tableBody,
    visible,
    () => rowTemplate.content.firstElementChild!.cloneNode(true) as HTMLElement,
    (row, group) => updateRow(row, group, max),
  );
}

function compare(a: ComponentGroup, b: ComponentGroup): number {
  const direction = sortDesc ? -1 : 1;
  const order = sortKey === 'name' ? a.name.localeCompare(b.name) : a[sortKey] - b[sortKey];
  return order * direction || b.renders - a.renders;
}

function updateRow(row: HTMLElement, group: ComponentGroup, max: number): void {
  const part = (name: string) => row.querySelector<HTMLElement>(`[data-${name}]`)!;
  part('name').textContent = group.name;
  part('name').title = group.name;
  part('copies').textContent = group.ids.length > 1 ? `×${group.ids.length}` : '';
  drawSource(part('source'), group);
  // A saved file doesn't know the project folder
  (part('source') as HTMLButtonElement).disabled = !isLive();
  drawHint(part('hint'), group);
  drawWhy(part('why'), group);
  part('renders').textContent = String(group.renders);
  drawBar(part('bar'), group.renders, group.wasted, max);
  part('wasted').textContent =
    group.wasted > 0 ? `${group.wasted} (${percent(group.wasted, group.renders)})` : '0';
  const old = before?.groups.get(group.key);
  part('renders-before').textContent = old ? `was ${old.renders}` : before ? 'new' : '';
  part('wasted-before').textContent = old
    ? `was ${old.wasted} (${percent(old.wasted, old.renders)})`
    : '';
  part('now').textContent = group.perSecond.toFixed(1);
  const copy = row.querySelector<HTMLElement>('[data-action="copy"]')!;
  copy.title = copyLabel(group);
  copy.ariaLabel = copyLabel(group);
}

function wireTable(): void {
  headers.forEach((th) => {
    th.querySelector('button')!.addEventListener('click', () => {
      const key = th.dataset.sort as SortKey;
      sortDesc = sortKey === key ? !sortDesc : key !== 'name';
      sortKey = key;
      renderTable();
    });
  });
  searchInput.addEventListener('input', renderTable);
  onlyWasted.addEventListener('change', renderTable);
  tableBody.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement).closest<HTMLElement>('[data-action]');
    const key = button?.closest<HTMLElement>('[data-key]')?.dataset.key;
    const group = groups.find((g) => g.key === key);
    if (!button || !group) return;
    if (button.dataset.action === 'why') toggleWhy(button);
    else if (button.dataset.action === 'open') void openSource(group);
    else void copySource(group);
  });
}

async function openSource(group: ComponentGroup): Promise<void> {
  const host = hosts.get(tabSelect.value) ?? '';
  const settings = await withFolder(host, await getEditorSettings(host), group.source);
  const url = editorUrl(settings, group.source);
  if (url) openEditor(url);
  else if (settings.editor === 'custom' && !isEditorLink(settings.customUrl ?? '')) {
    showToast('Add the link of your editor first: click the Angular Scan icon, then Settings');
  } else showToast('Add your project folder first: click the Angular Scan icon, then Settings');
}

async function sendMessage<T>(msg: unknown): Promise<T | null> {
  try {
    return (await chrome.runtime.sendMessage(msg)) as T;
  } catch {
    return null;
  }
}
