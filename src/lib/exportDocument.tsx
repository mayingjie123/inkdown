import { renderToStaticMarkup } from 'react-dom/server';
import { StaticMarkdown } from '../components/MarkdownPreview';
import { createHtmlDocument } from './export';

export function renderHtmlExport(title: string, content: string): string {
  const body = renderToStaticMarkup(<StaticMarkdown content={content} />);
  return createHtmlDocument(title, body);
}
