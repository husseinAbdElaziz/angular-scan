import { copyText } from './clipboard';
import type { ComponentReport, Fps, SourceLocation, WhyCount } from './messages';
import { whyText } from './why';

const MAX_REASONS = 5;

/** All copies of one component on the page, shown as one row */
export interface ComponentGroup {
  key: string;
  name: string;
  ids: string[];
  renders: number;
  wasted: number;
  perSecond: number;
  newCopies: string[];
  why: WhyCount[];
  source: SourceLocation | null;
}

export function groupComponents(rows: ComponentReport[]): ComponentGroup[] {
  const groups = new Map<string, ComponentGroup>();
  for (const row of rows) {
    const key = `${row.name}|${row.sourceLocation?.file ?? ''}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        // The dev build renames `App` to `_App`. Show the name people know
        name: row.name.replace(/^_(?=[A-Z])/, ''),
        ids: [],
        renders: 0,
        wasted: 0,
        perSecond: 0,
        newCopies: [],
        why: [],
        source: row.sourceLocation,
      };
      groups.set(key, group);
    }
    group.ids.push(row.id);
    group.renders += row.renders;
    group.wasted += row.wasted;
    group.perSecond += row.rps5s;
    group.newCopies = [...new Set([...group.newCopies, ...row.newCopies])];
    group.why = addReasons(group.why, row.why);
  }
  return [...groups.values()];
}

function addReasons(a: WhyCount[], b: WhyCount[]): WhyCount[] {
  const total = new Map<string, WhyCount>();
  for (const reason of [...a, ...b]) {
    const key = `${reason.kind} ${reason.name ?? ''}`;
    total.set(key, { ...reason, count: reason.count + (total.get(key)?.count ?? 0) });
  }
  return [...total.values()];
}

export function percent(part: number, total: number): string {
  if (part === 0 || total === 0) return '0%';
  const value = (part / total) * 100;
  return value < 1 ? '<1%' : `${Math.round(value)}%`;
}

export function shortSource(source: SourceLocation | null): string {
  if (!source?.file) return '';
  const file = source.file.split('/').pop() ?? source.file;
  return source.line != null ? `${file}:${source.line}` : file;
}

/** Shows where the component sends new copies of the same data */
export function drawHint(hint: HTMLElement, { newCopies }: ComponentGroup): void {
  hint.hidden = newCopies.length === 0;
  hint.textContent = `New copy, same data: ${newCopies.join(', ')}`;
  hint.title =
    'The object is new, but its content is the same. Keep it in a signal or a computed().';
}

/** The source path. A click opens it in the editor */
export function drawSource(button: HTMLElement, { name, source }: ComponentGroup): void {
  button.hidden = !source?.file;
  button.textContent = shortSource(source);
  button.title = source?.file ? `Open ${fullSource(source)} in your editor` : name;
}

export function fpsText(fps: Fps | undefined): string {
  if (fps?.lowest == null) return '';
  return fps.now == null ? `${fps.lowest} FPS lowest` : `${fps.now} FPS now, ${fps.lowest} lowest`;
}

/** Lists the most common reasons why the component rendered */
export function drawWhy(list: HTMLElement, { why, renders }: ComponentGroup): void {
  const top = [...why].sort((a, b) => b.count - a.count).slice(0, MAX_REASONS);
  const lines = top.map((reason) => `${reason.count}× ${whyText(reason)}`);
  if (lines.length === 0) lines.push(renders > 0 ? 'This file has no reasons' : 'No renders yet');
  list.replaceChildren(
    ...lines.map((line) => {
      const item = document.createElement('li');
      item.textContent = line;
      return item;
    }),
  );
}

/** Opens or closes the reasons of one row */
export function toggleWhy(button: HTMLElement): void {
  const open = button.ariaExpanded !== 'true';
  button.ariaExpanded = String(open);
  button.closest('[data-key]')!.querySelector<HTMLElement>('[data-why]')!.hidden = !open;
}

function fullSource(source: SourceLocation): string {
  return source.line != null ? `${source.file}:${source.line}` : `${source.file}`;
}

/** Draws needed and wasted renders. A full bar means `max` renders */
export function drawBar(bar: HTMLElement, renders: number, wasted: number, max: number): void {
  const parts: [string, number][] = [
    ['bar__needed', renders - wasted],
    ['bar__wasted', wasted],
  ];
  bar.replaceChildren(
    ...parts
      .filter(([, count]) => count > 0)
      .map(([className, count]) => {
        const part = document.createElement('span');
        part.className = className;
        part.style.width = `${(count / max) * 100}%`;
        return part;
      }),
  );
  bar.title = `${renders - wasted} needed, ${wasted} wasted`;
}

/** Fills the summary block. The popup and the report page use the same markup */
export function drawSummary(groups: ComponentGroup[]): void {
  const renders = groups.reduce((sum, g) => sum + g.renders, 0);
  const wasted = groups.reduce((sum, g) => sum + g.wasted, 0);
  const set = (id: string, text: string) => (document.getElementById(id)!.textContent = text);
  set('wasted-percent', renders > 0 ? percent(wasted, renders) : '0');
  set(
    'summary-text',
    renders > 0 ? 'of renders were wasted' : 'renders yet. Click around in your app.',
  );
  set('needed-count', String(renders - wasted));
  set('wasted-count', String(wasted));
  drawBar(document.getElementById('summary-bar')!, renders, wasted, Math.max(1, renders));
}

/**
 * Updates a live list without building it again.
 * This keeps the focus and the scroll position while new numbers come in
 */
export function syncRows<T extends { key: string }>(
  parent: HTMLElement,
  items: T[],
  create: (key: string) => HTMLElement,
  update: (row: HTMLElement, item: T) => void,
): void {
  const old = new Map([...parent.children].map((el) => [(el as HTMLElement).dataset.key, el]));
  items.forEach((item, i) => {
    let row = old.get(item.key) as HTMLElement | undefined;
    old.delete(item.key);
    if (!row) {
      row = create(item.key);
      row.dataset.key = item.key;
    }
    update(row, item);
    if (parent.children[i] !== row) parent.insertBefore(row, parent.children[i] ?? null);
  });
  old.forEach((el) => el.remove());
}

export async function copySource(group: ComponentGroup): Promise<void> {
  const text = group.source?.file ? fullSource(group.source) : group.name;
  showToast((await copyText(text)) ? `Copied ${text}` : 'Copy failed');
}

export function copyLabel(group: ComponentGroup): string {
  return group.source?.file ? `Copy path: ${fullSource(group.source)}` : `Copy name: ${group.name}`;
}

let toastTimer = 0;

/** Needs an element with id "toast" on the page */
export function showToast(message: string): void {
  const toast = document.getElementById('toast')!;
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('show'), 1800);
}
