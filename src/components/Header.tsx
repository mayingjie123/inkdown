import { memo, useEffect, useRef, useState } from 'react';
import {
  Check, ChevronDown, Download, FileCode2, FileDown,
  FolderSearch, HardDriveDownload, Menu, MoreHorizontal, PanelLeftClose,
  PanelLeftOpen, Printer, Save, Share2, Trash2,
} from 'lucide-react';
import type { SaveStatus, ViewMode } from './HeaderTypes';

interface HeaderProps {
  title: string;
  filePath: string | null;
  workspaceName: string | null;
  relativePath: string;
  dirty: boolean;
  saveStatus: SaveStatus;
  mode: ViewMode;
  sidebarVisible: boolean;
  onTitleChange: (title: string) => Promise<boolean>;
  onModeChange: (mode: ViewMode) => void;
  onToggleSidebar: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onExport: (format: 'markdown' | 'html' | 'pdf') => void;
  onReveal: () => void;
  onDelete: () => void;
}

const statusText: Record<SaveStatus, string> = {
  saved: '已保存',
  saving: '保存中',
  dirty: '未保存',
  error: '保存失败',
};

function HeaderImpl({
  title, filePath, workspaceName, relativePath, dirty, saveStatus, mode,
  sidebarVisible, onTitleChange, onModeChange, onToggleSidebar, onSave,
  onSaveAs, onExport, onReveal, onDelete,
}: HeaderProps) {
  const [draftTitle, setDraftTitle] = useState(title);
  const [exportOpen, setExportOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => setDraftTitle(title), [title]);

  useEffect(() => {
    const closeMenus = (event: MouseEvent) => {
      if (!exportRef.current?.contains(event.target as Node)) setExportOpen(false);
      if (!moreRef.current?.contains(event.target as Node)) setMoreOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setExportOpen(false); setMoreOpen(false); }
    };
    document.addEventListener('mousedown', closeMenus);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('mousedown', closeMenus);
      document.removeEventListener('keydown', onEscape);
    };
  }, []);

  const commitTitle = async () => {
    const next = draftTitle.trim();
    if (!next || next === title) { setDraftTitle(title); return; }
    const ok = await onTitleChange(next);
    if (!ok) setDraftTitle(title);
  };

  const directorySegments = relativePath.split(/[\\/]/).slice(0, -1);

  return (
    <header className="topbar">
      <div className="topbar-document">
        <button type="button" className="icon-button sidebar-toggle no-drag" onClick={onToggleSidebar} title={sidebarVisible ? '收起侧栏' : '展开侧栏'} aria-label={sidebarVisible ? '收起侧栏' : '展开侧栏'}>
          <span className="desktop-sidebar-icon">{sidebarVisible ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}</span>
          <span className="mobile-sidebar-icon"><Menu size={19} /></span>
        </button>
        <div className="document-heading">
          <div className="document-breadcrumb">
            {workspaceName ? (
              <>
                <span className="breadcrumb-workspace">{workspaceName}</span>
                {directorySegments.map((segment) => (
                  <span className="breadcrumb-segment" key={segment}><span>/</span>{segment}</span>
                ))}
              </>
            ) : (
              <span className="breadcrumb-workspace">{filePath ? '本地文件' : '未保存的草稿'}</span>
            )}
          </div>
          <div className="document-name-row">
            <input
              className="document-title-input no-drag"
              value={draftTitle}
              onChange={(event) => setDraftTitle(event.target.value)}
              onBlur={() => { void commitTitle(); }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
                if (event.key === 'Escape') { setDraftTitle(title); event.currentTarget.blur(); }
              }}
              aria-label="文档标题"
              spellCheck={false}
              style={{ width: `${Math.min(Math.max(draftTitle.length + 1, 9), 26)}ch` }}
            />
            {filePath && (
              <span className={`dirty-mark ${dirty ? 'visible' : ''}`} title={dirty ? '有未保存的更改' : '所有更改已保存'}>
                {dirty ? '●' : ''}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="view-switcher no-drag" role="group" aria-label="编辑视图">
        <button type="button" className={mode === 'edit' ? 'active' : ''} onClick={() => onModeChange('edit')}>编辑</button>
        <button type="button" className={mode === 'split' ? 'active' : ''} onClick={() => onModeChange('split')}>分栏</button>
        <button type="button" className={mode === 'preview' ? 'active' : ''} onClick={() => onModeChange('preview')}>预览</button>
      </div>

      <div className="topbar-actions no-drag">
        <button
          type="button"
          className={`save-status ${saveStatus} ${filePath ? '' : 'draft'}`}
          onClick={onSave}
          title={filePath ? '保存到磁盘 (⌘S)' : '保存草稿到磁盘 (⌘S)'}
        >
          {filePath && saveStatus === 'saved' ? <Check size={13} /> : <span className="saving-dot" />}
          <span>{filePath ? statusText[saveStatus] : '草稿'}</span>
        </button>
        <button type="button" className="icon-button import-button" onClick={onSave} title="保存 (⌘S)" aria-label="保存">
          <Save size={17} />
        </button>
        <div className="popover-anchor" ref={exportRef}>
          <button type="button" className="export-button" onClick={() => setExportOpen(!exportOpen)} aria-expanded={exportOpen}>
            <Share2 size={15} /><span>导出</span><ChevronDown size={13} />
          </button>
          {exportOpen && (
            <div className="popover export-menu">
              <div className="popover-label">导出当前文档</div>
              <button type="button" onClick={() => { onExport('markdown'); setExportOpen(false); }}><FileDown size={16} /><span><strong>Markdown 副本</strong><small>另存为 .md 文件</small></span></button>
              <button type="button" onClick={() => { onExport('html'); setExportOpen(false); }}><FileCode2 size={16} /><span><strong>HTML 网页</strong><small>可独立打开的网页</small></span></button>
              <button type="button" onClick={() => { onExport('pdf'); setExportOpen(false); }}><Printer size={16} /><span><strong>PDF / 打印</strong><small>使用系统打印为 PDF</small></span></button>
            </div>
          )}
        </div>
        <div className="popover-anchor" ref={moreRef}>
          <button type="button" className="icon-button more-button" onClick={() => setMoreOpen(!moreOpen)} title="更多操作" aria-label="更多操作"><MoreHorizontal size={19} /></button>
          {moreOpen && (
            <div className="popover more-menu">
              <button type="button" onClick={() => { onSaveAs(); setMoreOpen(false); }}><HardDriveDownload size={15} /><span>另存为…</span></button>
              <button type="button" disabled={!filePath} onClick={() => { onReveal(); setMoreOpen(false); }}><FolderSearch size={15} /><span>在 Finder 中显示</span></button>
              <button type="button" disabled={!filePath} onClick={() => { onExport('markdown'); setMoreOpen(false); }}><Download size={15} /><span>下载副本</span></button>
              <div className="menu-separator" />
              <button type="button" className="danger" disabled={!filePath} onClick={() => { onDelete(); setMoreOpen(false); }}><Trash2 size={15} /><span>移到废纸篓</span></button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export const Header = memo(HeaderImpl);
