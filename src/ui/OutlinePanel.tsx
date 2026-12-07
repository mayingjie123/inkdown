import type { Heading } from '../domain/markdown';

interface OutlinePanelProps {
  headings: Heading[];
  onSelect: (heading: Heading) => void;
}

export function OutlinePanel({ headings, onSelect }: OutlinePanelProps) {
  return (
    <nav id="outline-panel" className="document-outline" aria-label="文档大纲">
      <h2>大纲</h2>
      {!headings.length && <p>暂无标题</p>}
      {headings.map((heading) => (
        <button
          type="button"
          key={heading.line}
          style={{ paddingLeft: 14 + (heading.level - 1) * 10 }}
          onClick={() => onSelect(heading)}
        >
          {heading.text}
        </button>
      ))}
    </nav>
  );
}
