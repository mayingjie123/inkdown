import { memo } from 'react';
import { ChevronRight, HardDrive, RefreshCw } from 'lucide-react';
import type { SaveStatus } from './HeaderTypes';

interface StatusbarProps {
  fontSize: number;
  onFontSize: (size: number) => void;
  relativePath: string;
  docPath: string | null;
  words: number;
  minutes: number;
  cursor: { line: number; column: number };
  saveStatus: SaveStatus;
  dirty: boolean;
  workspaceLoading: boolean;
}

/**
 * Isolated so high-frequency cursor updates re-render only this bar instead
 * of the sidebar, header, editor and preview tree.
 */
function StatusbarImpl({ fontSize, onFontSize, relativePath, docPath, words, minutes, cursor, saveStatus, dirty, workspaceLoading }: StatusbarProps) {
  return (
    <footer className="statusbar">
      <div>
        <HardDrive size={12} />
        <span className="status-path" title={docPath ?? undefined}>{relativePath}</span>
        <ChevronRight size={11} />
        <span>UTF-8</span>
        <span className="gfm-label">GFM</span>
        {workspaceLoading && <RefreshCw size={11} className="spinning" />}
      </div>
      <div>
        <select aria-label="正文字号" title="正文字号" value={fontSize} onChange={event => onFontSize(Number(event.target.value))}>
          {[12, 14, 16, 17, 18, 20, 22, 24, 28].map(size => <option key={size} value={size}>{size}px</option>)}
        </select>
        <span>{words.toLocaleString()} 字</span>
        <span>约 {minutes} 分钟阅读</span>
        <span className="cursor-status">行 {cursor.line}，列 {cursor.column}</span>
        <span className={`status-save ${saveStatus}`}>
          {!docPath ? '草稿 · 未写入磁盘' : dirty ? '未保存' : '已写入磁盘'}
        </span>
      </div>
    </footer>
  );
}

export const Statusbar = memo(StatusbarImpl);
