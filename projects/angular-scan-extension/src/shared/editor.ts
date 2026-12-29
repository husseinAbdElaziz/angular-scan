import type { SourceLocation } from './messages';

export type Editor = 'vscode' | 'cursor' | 'webstorm';

export interface EditorSettings {
  editor: Editor;
  /** Full path of the project on this computer. Each site has its own */
  folder: string;
}

const folderKey = (host: string) => `folder:${host}`;

// Paths are different on each computer, so don't sync them
export async function getEditorSettings(host: string): Promise<EditorSettings> {
  const saved = await chrome.storage.local.get(['editor', folderKey(host)]);
  return { editor: saved.editor ?? 'vscode', folder: saved[folderKey(host)] ?? '' };
}

export async function saveEditorSettings(
  host: string,
  { editor, folder }: EditorSettings,
): Promise<void> {
  await chrome.storage.local.set({ editor, [folderKey(host)]: folder });
}

export function isFullPath(folder: string): boolean {
  return /^(\/|[a-z]:[\\/])/i.test(folder);
}

/** Null when we can't build a safe path */
export function editorUrl(
  { editor, folder }: EditorSettings,
  source: SourceLocation | null,
): string | null {
  if (!source?.file || !isFullPath(folder)) return null;
  const root = folder.replace(/\\/g, '/').replace(/\/+$/, '');
  const file = source.file.replace(/\\/g, '/');
  // The page gives us this path, so it must stay inside the project
  if (file.split('/').includes('..')) return null;
  const path = file.startsWith(`${root}/`) ? file : `${root}/${file.replace(/^\/+/, '')}`;
  const line = source.line ?? 1;
  if (editor === 'webstorm') return `webstorm://open?file=${encodeURIComponent(path)}&line=${line}`;
  const encoded = path
    .split('/')
    .map(encodeURIComponent)
    .join('/')
    .replace(/^\//, '')
    .replace(/^([a-z])%3A/i, '$1:');
  return `${editor}://file/${encoded}:${line}`;
}

/** The page stays open, Chrome only asks if it can open the editor */
export function openEditor(url: string): void {
  void chrome.tabs.update({ url });
}
