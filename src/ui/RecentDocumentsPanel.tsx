import type { RecentDocument } from '../domain/document';

interface RecentDocumentsPanelProps {
  recents: RecentDocument[];
  onOpen: (entry: RecentDocument) => void;
}

export function RecentDocumentsPanel({ recents, onOpen }: RecentDocumentsPanelProps) {
  return (
    <aside id="recent-panel" className="recent-documents">
      <h2>最近打开</h2>
      {recents.length === 0 && <p>尚未打开文件</p>}
      {recents.map((item) => (
        <button
          type="button"
          key={item.path || item.name}
          title={item.path || item.name}
          onClick={() => onOpen(item)}
        >
          <strong>{item.name}</strong>
          {item.path && <small>{item.path}</small>}
          <span>{item.summary || '暂无正文摘要'}</span>
        </button>
      ))}
    </aside>
  );
}
