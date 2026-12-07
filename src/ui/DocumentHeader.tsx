import { Moon, Sun } from 'lucide-react';
import type { Theme } from '../domain/theme';

interface DocumentHeaderProps {
  name: string;
  dirty: boolean;
  preview: boolean;
  theme: Theme;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
  onTogglePreview: () => void;
  onToggleTheme: () => void;
}

export function DocumentHeader({
  name, dirty, preview, theme, onNew, onOpen, onSave, onTogglePreview, onToggleTheme,
}: DocumentHeaderProps) {
  return (
    <header>
      <strong>{name}{dirty && ' *'}</strong>
      <button type="button" onClick={onNew}>新建</button>
      <button type="button" onClick={onOpen}>打开</button>
      <button type="button" onClick={onSave}>保存</button>
      <button type="button" aria-pressed={preview} onClick={onTogglePreview}>
        {preview ? '返回编辑' : '预览'}
      </button>
      <button
        type="button"
        className="theme-toggle"
        onClick={onToggleTheme}
        title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'}
        aria-label="切换主题"
      >
        {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      </button>
    </header>
  );
}
