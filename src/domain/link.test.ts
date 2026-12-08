import { describe, expect, it } from 'vitest';
import { isMarkdownFile, resolveLink } from './link';

describe('resolveLink', () => {
  const doc = '/Users/me/notes/a.md';

  it('keeps web and mail links external', () => {
    expect(resolveLink('https://example.com/x?y=1#z', doc)).toEqual({ kind: 'external', url: 'https://example.com/x?y=1#z' });
    expect(resolveLink('mailto:me@example.com', doc)).toEqual({ kind: 'external', url: 'mailto:me@example.com' });
  });

  it('resolves relative documents against the current file', () => {
    expect(resolveLink('./b.md', doc)).toEqual({ kind: 'file', path: '/Users/me/notes/b.md' });
    expect(resolveLink('../refs/c%20d.md#intro', doc)).toEqual({ kind: 'file', path: '/Users/me/refs/c d.md' });
    expect(resolveLink('/abs/e.md', doc)).toEqual({ kind: 'file', path: '/abs/e.md' });
  });

  it('treats bare hashes as in-page anchors', () => {
    expect(resolveLink('#Section-Title', doc)).toEqual({ kind: 'anchor', id: 'Section-Title' });
    expect(resolveLink('', doc)).toBeNull();
  });

  it('ignores custom schemes and relative links without a document', () => {
    expect(resolveLink('obsidian://open?vault=x', doc)).toBeNull();
    expect(resolveLink('b.md', '')).toBeNull();
  });
});

describe('isMarkdownFile', () => {
  it('matches the extensions the editor opens', () => {
    expect(isMarkdownFile('/x/README.MD')).toBe(true);
    expect(isMarkdownFile('/x/notes.txt')).toBe(true);
    expect(isMarkdownFile('/x/manual.pdf')).toBe(false);
  });
});
