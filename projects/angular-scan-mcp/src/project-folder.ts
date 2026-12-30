import { statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

const MAX_LENGTH = 500;

/**
 * Returns the first folder that really has this file, or null
 * The extension asks this to open a file in the editor. A browser can't see where a project is on disk
 */
export function folderWith(file: unknown, folders: readonly string[]): string | null {
  if (typeof file !== 'string' || !file || file.length > MAX_LENGTH || file.includes('\0')) {
    return null;
  }
  const path = file.replace(/\\/g, '/').replace(/^\.\//, '');
  // The path comes from a page, so it must stay inside the folder
  if (isAbsolute(path) || /^[a-z]:/i.test(path) || path.split('/').includes('..')) return null;
  return folders.find((folder) => isFile(join(folder, path))) ?? null;
}

function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}
