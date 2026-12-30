import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { folderWith } from './project-folder';

describe('folderWith', () => {
  const base = mkdtempSync(join(tmpdir(), 'angular-scan-mcp-'));
  const project = join(base, 'my-app');
  const other = join(base, 'other');
  mkdirSync(join(project, 'src/app'), { recursive: true });
  mkdirSync(other);
  writeFileSync(join(project, 'src/app/app.ts'), '');
  writeFileSync(join(base, 'secret.txt'), '');

  afterAll(() => rmSync(base, { recursive: true, force: true }));

  it('returns the folder that has the file', () => {
    expect(folderWith('src/app/app.ts', [other, project])).toBe(project);
  });

  it('reads the paths of webpack and of Windows', () => {
    expect(folderWith('./src/app/app.ts', [project])).toBe(project);
    expect(folderWith('src\\app\\app.ts', [project])).toBe(project);
  });

  it('returns null when no folder has the file', () => {
    expect(folderWith('src/app/missing.ts', [other, project])).toBeNull();
    expect(folderWith('src/app/app.ts', [])).toBeNull();
  });

  it('does not count a folder as a file', () => {
    expect(folderWith('src/app', [project])).toBeNull();
  });

  it.each([
    ['../secret.txt'],
    ['src/../../secret.txt'],
    ['src\\..\\..\\secret.txt'],
    [join(project, 'src/app/app.ts')],
    ['C:/Users/me/app.ts'],
    ['src/app/app.ts\0'],
    ['a'.repeat(501)],
    [''],
    [42],
    [undefined],
  ])('refuses %j, it could leave the folder', (file) => {
    expect(folderWith(file, [project])).toBeNull();
  });
});
