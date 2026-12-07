import { describe, expect, it } from 'vitest';
import { countWords, createHeadingId, extractHeadings, readingMinutes, toggleTaskAtLine } from './markdown';

describe('markdown utilities', () => {
  it('counts Chinese characters and Latin words', () => {
    expect(countWords('你好 Markdown')).toBe(3);
    expect(countWords('你好，world！这是 test。')).toBe(6);
  });

  it('does not count fenced code as prose', () => {
    expect(countWords('说明\n```ts\nconst invisible = true;\n```')).toBe(2);
  });

  it('extracts headings with stable line-based ids and source lines', () => {
    const result = extractHeadings('# 你好 世界\n\n## 你好 世界\n```md\n# 忽略\n```\n### 使用 `Inkdown`');
    expect(result).toEqual([
      { id: '你好-世界-1', level: 1, text: '你好 世界', line: 0 },
      { id: '你好-世界-3', level: 2, text: '你好 世界', line: 2 },
      { id: '使用-inkdown-7', level: 3, text: '使用 Inkdown', line: 6 },
    ]);
  });

  it('generates stable unique ids even for duplicate or empty headings', () => {
    expect(createHeadingId('重复标题', 2)).toBe('重复标题-2');
    expect(createHeadingId('重复标题', 5)).toBe('重复标题-5');
    expect(createHeadingId('***', 1)).toBe('section-1');
  });

  it('toggles only the requested task item', () => {
    const source = '- [ ] first\n- [x] second';
    expect(toggleTaskAtLine(source, 0, true)).toBe('- [x] first\n- [x] second');
    expect(toggleTaskAtLine(source, 1, false)).toBe('- [ ] first\n- [ ] second');
    expect(toggleTaskAtLine(source, 9, true)).toBe(source);
  });

  it('always reports at least one minute of reading time', () => {
    expect(readingMinutes('')).toBe(1);
  });
});
