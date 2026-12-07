export interface DocumentFile {
  name: string;
  path: string;
  content: string;
}

export interface RecentDocument {
  name: string;
  path: string;
  summary: string;
}

export const BLANK_DOCUMENT: DocumentFile = { name: '未命名.md', path: '', content: '' };

/** Builds the one-line excerpt shown in the recent-documents list. */
export function documentSummary(content: string): string {
  return content
    .split(/\r?\n/)
    .filter((line) => !/^\s*#/.test(line))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}
