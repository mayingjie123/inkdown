import { memo } from 'react';
import {
  Bold, Code2, Heading1, Heading2, Heading3, Image, Italic, Link2,
  List, ListChecks, ListOrdered, Minus, Quote, Redo2, Search, Strikethrough,
  Table2, Undo2, WholeWord,
} from 'lucide-react';
import type { EditorAction } from '../lib/editorCommands';

interface ToolbarProps {
  onAction: (action: EditorAction) => void;
  syncScroll: boolean;
  onToggleSync: () => void;
  visible: boolean;
}

interface Tool {
  action: EditorAction;
  label: string;
  shortcut?: string;
  icon: typeof Bold;
}

const groups: Tool[][] = [
  [
    { action: 'undo', label: '撤销', shortcut: '⌘Z', icon: Undo2 },
    { action: 'redo', label: '重做', shortcut: '⇧⌘Z', icon: Redo2 },
  ],
  [
    { action: 'heading1', label: '一级标题', icon: Heading1 },
    { action: 'heading2', label: '二级标题', icon: Heading2 },
    { action: 'heading3', label: '三级标题', icon: Heading3 },
  ],
  [
    { action: 'bold', label: '加粗', shortcut: '⌘B', icon: Bold },
    { action: 'italic', label: '斜体', shortcut: '⌘I', icon: Italic },
    { action: 'strikethrough', label: '删除线', shortcut: '⇧⌘X', icon: Strikethrough },
    { action: 'inlineCode', label: '行内代码', icon: Code2 },
  ],
  [
    { action: 'bulletList', label: '无序列表', icon: List },
    { action: 'orderedList', label: '有序列表', icon: ListOrdered },
    { action: 'taskList', label: '任务列表', icon: ListChecks },
    { action: 'quote', label: '引用', icon: Quote },
  ],
  [
    { action: 'link', label: '插入链接', shortcut: '⌘K', icon: Link2 },
    { action: 'image', label: '插入图片', icon: Image },
    { action: 'table', label: '插入表格', icon: Table2 },
    { action: 'codeBlock', label: '代码块', icon: WholeWord },
    { action: 'divider', label: '分割线', icon: Minus },
  ],
];

function ToolbarImpl({ onAction, syncScroll, onToggleSync, visible }: ToolbarProps) {
  return (
    <div className={`format-toolbar ${visible ? '' : 'is-muted'}`} aria-label="Markdown 格式工具栏">
      <div className="toolbar-scroll">
        {groups.map((group, index) => (
          <div className="toolbar-group" key={index}>
            {group.map(({ action, label, shortcut, icon: Icon }) => (
              <button
                type="button"
                className="icon-button toolbar-button"
                key={action}
                title={`${label}${shortcut ? ` (${shortcut})` : ''}`}
                aria-label={label}
                disabled={!visible && action !== 'search'}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onAction(action)}
              >
                <Icon size={16} strokeWidth={1.8} />
              </button>
            ))}
          </div>
        ))}
      </div>
      <div className="toolbar-end">
        <button type="button" className="icon-button toolbar-button search-tool" onClick={() => onAction('search')} title="在文档中查找 (⌘F)" aria-label="在文档中查找">
          <Search size={16} />
        </button>
        <button
          type="button"
          className={`sync-button ${syncScroll ? 'active' : ''}`}
          onClick={onToggleSync}
          title={syncScroll ? '关闭同步滚动' : '开启同步滚动'}
          aria-pressed={syncScroll}
        >
          <Link2 size={14} />
          <span>同步滚动</span>
        </button>
      </div>
    </div>
  );
}

export const Toolbar = memo(ToolbarImpl);
