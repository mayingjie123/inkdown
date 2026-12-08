import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownPreview } from './MarkdownPreview';
import { extractHeadings } from '../domain/markdown';

describe('MarkdownPreview', () => {
  it('renders stable heading ids that match the outline', () => {
    const source = '# 你好 世界\n\n## 你好 世界\n\n### 使用 `Inkdown`';
    const first = renderToStaticMarkup(<MarkdownPreview content={source} onToggleTask={vi.fn()} onOpenLink={vi.fn()} />);
    const second = renderToStaticMarkup(<MarkdownPreview content={source} onToggleTask={vi.fn()} onOpenLink={vi.fn()} />);
    for (const heading of extractHeadings(source)) {
      expect(first).toContain(`id="${heading.id}"`);
    }
    expect(second).toBe(first);
  });

  it('renders editable tasks and ignores unsafe raw HTML', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview content={'- [ ] task\n\n<script>alert(1)</script>'} onToggleTask={vi.fn()} onOpenLink={vi.fn()} />,
    );
    expect(html).toContain('type="checkbox"');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('renders local and web links as anchors', () => {
    const html = renderToStaticMarkup(
      <MarkdownPreview content={'[web](https://example.com)\n\n[local](./other.md)'} onToggleTask={vi.fn()} onOpenLink={vi.fn()} />,
    );
    expect(html).toContain('href="https://example.com"');
    expect(html).toContain('href="./other.md"');
  });
});
