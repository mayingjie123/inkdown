import { Eye, FolderOpen, Moon, SquarePen, Sun } from 'lucide-react';
import type { Theme } from '../domain/theme';

export type ViewMode = 'edit' | 'preview';

interface DocumentHeaderProps {
  name: string;
  filePath: string;
  dirty: boolean;
  mode: ViewMode;
  theme: Theme;
  onModeChange: (mode: ViewMode) => void;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onReveal: () => void;
  onToggleTheme: () => void;
}

export function DocumentHeader({
  name, filePath, dirty, mode, theme, onModeChange, onNew, onOpen, onSave, onReveal, onToggleTheme,
}: DocumentHeaderProps) {
  return (
    <header>
      <div className="mode-switch" role="tablist" aria-label="编辑 / 预览">
        <button type="button" role="tab" aria-selected={mode === 'edit'} onClick={() => onModeChange('edit')}>
          <SquarePen size={16} />
          <span className="mode-label">编辑</span>
        </button>
        <button type="button" role="tab" aria-selected={mode === 'preview'} onClick={() => onModeChange('preview')}>
          <Eye size={16} />
          <span className="mode-label">预览</span>
        </button>
      </div>

      <strong title={name}>{name}{dirty && ' *'}</strong>

      <div className="header-actions">
        <button type="button" onClick={onNew}>新建</button>
        <button type="button" onClick={onOpen}>打开</button>
        <button type="button" onClick={onSave}>保存</button>
        <button
          type="button"
          className="icon-button"
          disabled={!filePath}
          onClick={onReveal}
          title={filePath ? '在 Finder 中打开' : '保存文档后可在 Finder 中打开'}
          aria-label="在 Finder 中打开"
        >
          <FolderOpen size={16} />
        </button>
        <button
          type="button"
          className="icon-button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
          aria-label="切换主题"
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>
    </header>
  );
}
