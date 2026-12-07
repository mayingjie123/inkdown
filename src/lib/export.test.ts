import { describe, expect, it } from 'vitest';
import { createHtmlDocument } from './export';

describe('HTML export', () => {
  it('escapes the document title and preserves rendered content', () => {
    const result = createHtmlDocument('<script>alert("x")</script>', '<h1>正文</h1>');
    expect(result).toContain('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;');
    expect(result).toContain('<main><h1>正文</h1></main>');
    expect(result).toContain('<!doctype html>');
  });
});
