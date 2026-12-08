export interface Heading {
  id: string;
  level: number;
  text: string;
  line: number;
}

export function createHeadingId(text: string, line: number): string {
  const base = text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-') || 'section';
  return `${base}-${line}`;
}

/** Heading ids carry a line suffix (`标题-12`) while anchor links use the bare slug (`#标题`). */
export function matchesHeadingId(headingId: string, anchor: string): boolean {
  if (headingId === anchor) return true;
  return headingId.startsWith(`${anchor}-`) && /^\d+$/.test(headingId.slice(anchor.length + 1));
}

function cleanHeadingText(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_~`]/g, '')
    .trim();
}

export function extractHeadings(markdown: string): Heading[] {
  const headings: Heading[] = [];
  let fence: string | undefined;

  markdown.split(/\r?\n/).forEach((line, index) => {
    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1][0];
      if (!fence) fence = marker;
      else if (fence === marker) fence = undefined;
      return;
    }
    if (fence) return;
    const match = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (!match) return;
    const text = cleanHeadingText(match[2]);
    if (!text) return;
    headings.push({ id: createHeadingId(text, index + 1), level: match[1].length, text, line: index });
  });

  return headings;
}

export function toggleTaskAtLine(markdown: string, lineIndex: number, checked: boolean): string {
  const lines = markdown.split(/\r?\n/);
  if (lineIndex < 0 || lineIndex >= lines.length) return markdown;
  const marker = checked ? 'x' : ' ';
  lines[lineIndex] = lines[lineIndex].replace(
    /^(\s*[-*+]\s+\[)[ xX](\])/,
    `$1${marker}$2`,
  );
  return lines.join('\n');
}
