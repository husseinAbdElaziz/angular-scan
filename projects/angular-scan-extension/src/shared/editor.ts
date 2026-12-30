import type { BgInbound, SourceLocation } from './messages';

export type Editor = 'vscode' | 'cursor' | 'webstorm' | 'custom';

export interface EditorSettings {
  editor: Editor;
  /** Full path of the project on this computer, typed by the user. Each site has its own */
  folder: string;
  /** The folder we found from the dev server. Used when the user typed none */
  foundFolder?: string;
  /** The link of an editor that is not in our list, like `idea://open?file={path}&line={line}` */
  customUrl: string;
}

const folderKey = (host: string) => `folder:${host}`;
const foundFolderKey = (host: string) => `foundFolder:${host}`;

// Paths are different on each computer, so don't sync them
export async function getEditorSettings(host: string): Promise<EditorSettings> {
  const saved = await chrome.storage.local.get([
    'editor',
    'editorUrl',
    folderKey(host),
    foundFolderKey(host),
  ]);
  return {
    editor: saved.editor ?? 'vscode',
    folder: saved[folderKey(host)] ?? '',
    foundFolder: saved[foundFolderKey(host)] ?? '',
    customUrl: saved.editorUrl ?? '',
  };
}

export async function saveFoundFolder(host: string, folder: string): Promise<void> {
  await chrome.storage.local.set({ [foundFolderKey(host)]: folder });
}

export async function saveEditorSettings(
  host: string,
  { editor, folder, customUrl }: EditorSettings,
): Promise<void> {
  await chrome.storage.local.set({ editor, editorUrl: customUrl, [folderKey(host)]: folder });
}

// A web link would open in the tab of the app and replace it, and the others can run code or read files
const NOT_AN_EDITOR = new Set([
  'http',
  'https',
  'javascript',
  'data',
  'blob',
  'file',
  'ftp',
  'ws',
  'wss',
  'about',
  'chrome',
  'chrome-extension',
  'view-source',
]);

/** The link of a custom editor must start with the editor's own scheme, and say where the path goes */
export function isEditorLink(link: string): boolean {
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(link)?.[1].toLowerCase();
  return !!scheme && !NOT_AN_EDITOR.has(scheme) && link.includes('{path}');
}

/** A custom editor that has no good link yet can't open a file */
export function needsEditorLink({ editor, customUrl }: Omit<EditorSettings, 'folder'>): boolean {
  return editor === 'custom' && !isEditorLink(customUrl);
}

/**
 * When no folder is typed or found, ask the MCP server where the file is
 * We ask on each click and don't save it, another project can run on the same port tomorrow
 */
export async function withFolder(
  host: string,
  settings: EditorSettings,
  source: SourceLocation | null,
): Promise<EditorSettings> {
  if (settings.folder || settings.foundFolder || !source?.file) return settings;
  try {
    const answer = await chrome.runtime.sendMessage<BgInbound, { folder?: string | null }>({
      type: 'mcpFolder',
      host,
      file: source.file,
    });
    return { ...settings, foundFolder: answer?.folder ?? '' };
  } catch {
    return settings;
  }
}

export function isFullPath(folder: string): boolean {
  return /^(\/|[a-z]:[\\/])/i.test(folder);
}

/** Null when we can't build a safe path */
export function editorUrl(
  { editor, folder: typed, foundFolder = '', customUrl }: EditorSettings,
  source: SourceLocation | null,
): string | null {
  // What the user typed wins
  const folder = typed || foundFolder;
  if (!source?.file || !isFullPath(folder)) return null;
  const root = folder.replace(/\\/g, '/').replace(/\/+$/, '');
  const file = source.file.replace(/\\/g, '/');
  // The page gives us this path, so it must stay inside the project
  if (file.split('/').includes('..')) return null;
  const path = file.startsWith(`${root}/`) ? file : `${root}/${file.replace(/^\/+/, '')}`;
  // The page gives us the line too, so it must be a plain number
  const line = Number.isInteger(source.line) ? source.line : 1;
  if (editor === 'webstorm') return `webstorm://open?file=${encodeURIComponent(path)}&line=${line}`;
  const encoded = path
    .split('/')
    .map(encodeURIComponent)
    .join('/')
    .replace(/^(\/?[a-z])%3A/i, '$1:');
  if (editor === 'custom') {
    if (!isEditorLink(customUrl)) return null;
    return customUrl.replaceAll('{path}', () => encoded).replaceAll('{line}', () => String(line));
  }
  return `${editor}://file/${encoded.replace(/^\//, '')}:${line}`;
}

/** The page stays open, Chrome only asks if it can open the editor */
export function openEditor(url: string): void {
  void chrome.tabs.update({ url });
}
