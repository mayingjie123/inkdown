import { describe, expect, it } from 'vitest';
import { createHeadingId, extractHeadings, matchesHeadingId, toggleTaskAtLine } from './markdown';

describe('markdown utilities', () => {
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

  it('matches bare anchor slugs against line-suffixed heading ids', () => {
    expect(matchesHeadingId('第二节-91', '第二节')).toBe(true);
    expect(matchesHeadingId('custom-id', 'custom-id')).toBe(true);
    expect(matchesHeadingId('第二节-91', '第三节')).toBe(false);
    expect(matchesHeadingId('第二节-extra', '第二节')).toBe(false);
  });

  it('toggles only the requested task item', () => {
    const source = '- [ ] first\n- [x] second';
    expect(toggleTaskAtLine(source, 0, true)).toBe('- [x] first\n- [x] second');
    expect(toggleTaskAtLine(source, 1, false)).toBe('- [ ] first\n- [ ] second');
    expect(toggleTaskAtLine(source, 9, true)).toBe(source);
  });
});
