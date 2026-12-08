export type ResolvedLink =
  | { kind: 'external'; url: string }
  | { kind: 'anchor'; id: string }
  | { kind: 'file'; path: string };

const MARKDOWN_FILE = /\.(?:md|markdown|mdown|mkd|txt)$/i;

export function isMarkdownFile(filePath: string): boolean {
  return MARKDOWN_FILE.test(filePath);
}

function decode(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

function parentDirectory(filePath: string): string {
  const index = filePath.lastIndexOf('/');
  return index === -1 ? '' : filePath.slice(0, index);
}

/** Collapses `.` and `..` segments in a POSIX-style absolute path. */
function normalizePath(path: string): string {
  const segments: string[] = [];
  for (const segment of path.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  }
  return '/' + segments.join('/');
}

/**
 * Classifies a Markdown link target relative to the document containing it.
 * Returns null for targets the app cannot act on (custom schemes, relative
 * links inside an unsaved document, ...).
 */
export function resolveLink(href: string, documentPath: string): ResolvedLink | null {
  const target = href.trim();
  if (/^(?:https?:|mailto:)/i.test(target)) return { kind: 'external', url: target };
  const hashIndex = target.indexOf('#');
  const location = hashIndex === -1 ? target : target.slice(0, hashIndex);
  const anchor = hashIndex === -1 ? '' : decode(target.slice(hashIndex + 1));
  if (!location) return anchor ? { kind: 'anchor', id: anchor } : null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(location) || (!location.startsWith('/') && !documentPath)) return null;
  const decoded = decode(location);
  return {
    kind: 'file',
    path: normalizePath(decoded.startsWith('/') ? decoded : `${parentDirectory(documentPath)}/${decoded}`),
  };
}
