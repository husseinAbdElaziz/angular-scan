import { isLocalOrigin } from '../../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';
import { isFullPath, saveFoundFolder } from '@shared/editor';

// `ng serve` loads Angular from its cache, with the full path of the project in the URL:
// http://localhost:4200/@fs/Users/me/my-app/.angular/cache/22.0.0/my-app/vite/deps/@angular_core.js
const CACHE_URL = /\/@fs(\/.+?)\/\.angular\/cache\//;
const MAX_LENGTH = 500;

/**
 * Finds the project folder on this computer, so the user doesn't have to type it to open a file
 * Only for a local dev server. A path from another site is not on this computer
 */
export async function findProjectFolder(): Promise<void> {
  if (!isLocalOrigin(location.origin)) return;
  for (const entry of performance.getEntriesByType('resource')) {
    // A file from another server says nothing about this project
    if (!entry.name.startsWith(`${location.origin}/@fs/`)) continue;
    const folder = folderOf(entry.name);
    if (!folder) continue;
    await saveFoundFolder(location.host, folder);
    return;
  }
  // Another project can run on this port now, for example one with webpack. Don't keep the old folder
  await saveFoundFolder(location.host, '');
}

function folderOf(url: string): string | null {
  let path: string;
  try {
    path = decodeURIComponent(new URL(url).pathname);
  } catch {
    return null;
  }
  // On Windows the path is /C:/Users/me/my-app
  const folder = CACHE_URL.exec(path)?.[1].replace(/^\/([a-z]:)/i, '$1');
  if (!folder || folder.length > MAX_LENGTH || folder.split('/').includes('..')) return null;
  return isFullPath(folder) ? folder : null;
}
