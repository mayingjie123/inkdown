import { describe, expect, it } from 'vitest';
import {
  buildFileTree, formatRelativeTime, isInsideWorkspace, parentDirectory,
  relativeDisplayPath, safeFilename, titleFromPath,
} from './workspace';
import type { WorkspaceFile } from './desktop';

const file = (relativePath: string): WorkspaceFile => ({
  path: `/docs/${relativePath}`,
  name: relativePath.split('/').pop() ?? relativePath,
  relativePath,
  mtime: 0,
  size: 1,
});

describe('workspace helpers', () => {
  it('builds a sorted folder tree with folders before files', () => {
    const tree = buildFileTree([
      file('beta.md'),
      file('notes/today.md'),
      file('notes/archive/old.md'),
      file('alpha.md'),
    ]);
    expect(tree.map((node) => node.name)).toEqual(['notes', 'alpha.md', 'beta.md']);
    expect(tree[0].children.map((node) => node.name)).toEqual(['archive', 'today.md']);
    expect(tree[0].children[0].children[0].name).toBe('old.md');
  });

  it('derives display titles from file names', () => {
    expect(titleFromPath('/Users/ma/notes/周报.md')).toBe('周报');
    expect(titleFromPath('C:\\notes\\readme.markdown')).toBe('readme');
    expect(titleFromPath('/notes/no-extension')).toBe('no-extension');
  });

  it('creates safe save-as file names', () => {
    expect(safeFilename('项目:设计/评审?')).toBe('项目-设计-评审-');
    expect(safeFilename('   ')).toBe('未命名文档');
    expect(safeFilename('a'.repeat(100))).toHaveLength(80);
  });

  it('recognises files inside the workspace', () => {
    expect(isInsideWorkspace('/docs', '/docs/notes/a.md')).toBe(true);
    expect(isInsideWorkspace('/docs/', '/docs/a.md')).toBe(true);
    expect(isInsideWorkspace('/docs', '/other/a.md')).toBe(false);
    expect(relativeDisplayPath('/docs', '/docs/notes/a.md')).toBe('notes/a.md');
    expect(relativeDisplayPath(null, '/tmp/a.md')).toBe('/tmp/a.md');
  });

  it('finds the parent directory across separators', () => {
    expect(parentDirectory('/docs/notes/a.md')).toBe('/docs/notes');
    expect(parentDirectory('C:\\docs\\a.md')).toBe('C:\\docs');
  });

  it('formats recent timestamps', () => {
    expect(formatRelativeTime(Date.now())).toBe('刚刚');
  });
});
