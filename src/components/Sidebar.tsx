import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight, Clock3, FilePlus2, Files, FileText, Folder, FolderOpen,
  FolderPlus, Keyboard, ListTree, Moon, RefreshCw, Search, Sun, X,
} from 'lucide-react';
import type { WorkspaceInfo } from '../lib/desktop';
import { buildFileTree, type FileTreeNode } from '../lib/workspace';
import type { Heading } from '../lib/markdown';

interface SidebarProps {
  workspace: WorkspaceInfo | null;
  recents: string[];
  activePath: string | null;
  headings: Heading[];
  dirty: boolean;
  open: boolean;
  loading: boolean;
  focusSearchSignal: number;
  theme: 'light' | 'dark';
  onClose: () => void;
  onOpenFile: (path: string) => void;
  onOpenFolder: () => void;
  onOpenRecent: (path: string) => void;
  onCreate: () => void;
  onRefresh: () => void;
  onRevealWorkspace: () => void;
  onToggleTheme: () => void;
  onShowShortcuts: () => void;
  onHeading: (heading: Heading) => void;
}

interface FileRowProps {
  node: FileTreeNode;
  depth: number;
  activePath: string | null;
  dirty: boolean;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  onOpen: (path: string) => void;
}

// Memoized so typing in the editor never re-renders the (potentially large)
// file tree; it only updates when its own row state changes.
const FileRow = memo(function FileRow({ node, depth, activePath, dirty, expanded, onToggle, onOpen }: FileRowProps) {
  if (node.type === 'folder') {
    const isOpen = expanded.has(node.path);
    return (
      <div className="tree-folder">
        <button
          type="button"
          className="tree-row folder-row"
          style={{ paddingLeft: `${8 + depth * 14}px` }}
          onClick={() => onToggle(node.path)}
          aria-expanded={isOpen}
        >
          <ChevronRight size={12} className={`tree-chevron ${isOpen ? 'open' : ''}`} />
          {isOpen ? <FolderOpen size={14} className="tree-folder-icon" /> : <Folder size={14} className="tree-folder-icon" />}
          <span className="tree-label">{node.name}</span>
        </button>
        {isOpen && node.children.map((child) => (
          <FileRow
            key={child.path}
            node={child}
            depth={depth + 1}
            activePath={child.type === 'folder' || child.path === activePath ? activePath : null}
            dirty={dirty && (child.type === 'folder' || child.path === activePath)}
            expanded={expanded}
            onToggle={onToggle}
            onOpen={onOpen}
          />
        ))}
      </div>
    );
  }
  const isActive = node.path === activePath;
  return (
    <button
      type="button"
      className={`tree-row file-row ${isActive ? 'active' : ''}`}
      style={{ paddingLeft: `${22 + depth * 14}px` }}
      onClick={() => onOpen(node.path)}
      title={node.file?.relativePath ?? node.name}
    >
      <FileText size={14} className="tree-file-icon" />
      <span className="tree-label">{node.name}</span>
      {isActive && dirty && <span className="tree-dirty" aria-label="未保存" />}
    </button>
  );
});

function SidebarImpl({
  workspace, recents, activePath, headings, dirty, open, loading, focusSearchSignal, theme,
  onClose, onOpenFile, onOpenFolder, onOpenRecent, onCreate, onRefresh,
  onRevealWorkspace, onToggleTheme, onShowShortcuts, onHeading,
}: SidebarProps) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<'files' | 'outline'>('files');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const inputRef = useRef<HTMLInputElement>(null);
  const workspacePathRef = useRef<string | null>(null);
  const tree = useMemo(() => buildFileTree(workspace?.files ?? []), [workspace?.files]);
  const folders = useMemo(() => {
    const out: string[] = [];
    const collect = (nodes: FileTreeNode[]) => {
      for (const node of nodes) {
        if (node.type === 'folder') { out.push(node.path); collect(node.children); }
      }
    };
    collect(tree);
    return out;
  }, [tree]);
  const normalized = query.trim().toLocaleLowerCase();
  const matches = useMemo(() => (workspace?.files ?? [])
    .filter((file) => file.relativePath.toLocaleLowerCase().includes(normalized))
    .slice(0, 400), [workspace?.files, normalized]);

  // Folder expansion survives file-list refreshes (autosave, watchers): only
  // switching to a different workspace resets it. Newly added folders open up.
  useEffect(() => {
    const workspacePath = workspace?.path ?? null;
    const pathChanged = workspacePathRef.current !== workspacePath;
    workspacePathRef.current = workspacePath;
    if (pathChanged) {
      setExpanded(new Set(folders));
      return;
    }
    setExpanded((current) => {
      if (folders.every((folder) => current.has(folder))) return current;
      const next = new Set(current);
      for (const folder of folders) next.add(folder);
      return next;
    });
  }, [workspace?.path, folders]);

  useEffect(() => {
    if (!focusSearchSignal) return;
    setTab('files');
    window.setTimeout(() => inputRef.current?.focus(), 50);
  }, [focusSearchSignal]);

  const toggleFolder = useCallback((path: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path); else next.add(path);
      return next;
    });
  }, []);

  return (
    <>
      <div className={`sidebar-backdrop ${open ? 'visible' : ''}`} onClick={onClose} />
      <aside className={`sidebar ${open ? 'mobile-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark" aria-hidden="true"><span>i</span><i /></div>
          <div className="brand-name">inkdown<span>.</span></div>
          <span className="brand-badge">LOCAL</span>
          <button type="button" className="icon-button mobile-close" onClick={onClose} aria-label="关闭侧栏"><X size={18} /></button>
        </div>

        <button type="button" className="new-document" onClick={onCreate}>
          <FilePlus2 size={17} />
          <span>新建 Markdown</span>
          <kbd>⌘N</kbd>
        </button>

        {workspace && (
          <div className="workspace-card">
            <button type="button" className="workspace-main" onClick={onRevealWorkspace} title={workspace.path}>
              <span className="workspace-icon"><FolderOpen size={16} /></span>
              <span className="workspace-copy">
                <strong>{workspace.name}</strong>
                <small>{workspace.files.length} 个 Markdown 文件</small>
              </span>
            </button>
            <button type="button" className="icon-button workspace-action" onClick={onRefresh} title="刷新文件列表" aria-label="刷新文件列表">
              <RefreshCw size={14} className={loading ? 'spinning' : ''} />
            </button>
            <button type="button" className="icon-button workspace-action" onClick={onOpenFolder} title="打开其他文件夹" aria-label="打开其他文件夹">
              <FolderPlus size={14} />
            </button>
          </div>
        )}

        <div className="sidebar-tabs" role="tablist" aria-label="侧栏视图">
          <button type="button" role="tab" aria-selected={tab === 'files'} className={tab === 'files' ? 'active' : ''} onClick={() => setTab('files')}>
            <Files size={14} />文件<span className="tab-count">{workspace?.files.length ?? 0}</span>
          </button>
          <button type="button" role="tab" aria-selected={tab === 'outline'} className={tab === 'outline' ? 'active' : ''} onClick={() => setTab('outline')}>
            <ListTree size={14} />大纲<span className="tab-count">{headings.length}</span>
          </button>
        </div>

        {tab === 'files' ? (
          workspace ? (
            <>
              <div className="document-search">
                <Search size={15} />
                <input
                  ref={inputRef}
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索文件…"
                  aria-label="搜索文件"
                />
                {query && <button type="button" onClick={() => setQuery('')} aria-label="清空搜索"><X size={13} /></button>}
              </div>

              <div className="section-label"><span>{normalized ? '搜索结果' : '文件'}</span><span>{normalized ? matches.length : workspace.files.length}</span></div>

              <div className="file-tree">
                {loading && !workspace.files.length && <div className="tree-loading"><span className="saving-dot" />正在读取文件夹…</div>}
                {!normalized && tree.map((node) => (
                  <FileRow
                    key={node.path}
                    node={node}
                    depth={0}
                    activePath={node.type === 'folder' || node.path === activePath ? activePath : null}
                    dirty={dirty && (node.type === 'folder' || node.path === activePath)}
                    expanded={expanded}
                    onToggle={toggleFolder}
                    onOpen={onOpenFile}
                  />
                ))}
                {normalized && matches.map((file) => (
                  <button
                    type="button"
                    key={file.path}
                    className={`tree-row file-row search-row ${file.path === activePath ? 'active' : ''}`}
                    onClick={() => onOpenFile(file.path)}
                    title={file.path}
                  >
                    <FileText size={14} className="tree-file-icon" />
                    <span className="search-file-copy">
                      <span className="tree-label">{file.name}</span>
                      <small>{file.relativePath}</small>
                    </span>
                  </button>
                ))}
                {!loading && normalized && !matches.length && (
                  <div className="empty-state"><Search size={22} /><strong>没有匹配的文件</strong><span>试试其他关键词</span></div>
                )}
                {!loading && !normalized && !workspace.files.length && (
                  <div className="empty-state"><FileText size={22} /><strong>文件夹里还没有 Markdown</strong><span>点击「新建 Markdown」开始写作</span></div>
                )}
              </div>
            </>
          ) : (
            <div className="recent-panel">
              <div className="recent-heading"><Clock3 size={13} /><span>最近打开</span></div>
              {recents.length ? recents.map((folder) => (
                <button type="button" key={folder} className="recent-folder" onClick={() => onOpenRecent(folder)} title={folder}>
                  <Folder size={15} />
                  <span>
                    <strong>{folder.split(/[\\/]/).filter(Boolean).pop()}</strong>
                    <small>{folder}</small>
                  </span>
                </button>
              )) : (
                <div className="empty-state">
                  <FolderOpen size={26} />
                  <strong>还没有打开文件夹</strong>
                  <span>打开一个文件夹，即可直接编辑其中的 Markdown 文件</span>
                  <button type="button" className="empty-action" onClick={onOpenFolder}>打开文件夹</button>
                </div>
              )}
            </div>
          )
        ) : (
          <div className="outline-panel">
            <div className="section-label"><span>当前文档</span><span>{headings.length}</span></div>
            <div className="outline-list">
              {headings.map((heading) => (
                <button
                  type="button"
                  key={`${heading.id}-${heading.line}`}
                  style={{ paddingLeft: `${12 + (heading.level - 1) * 13}px` }}
                  className={`outline-item level-${heading.level}`}
                  onClick={() => { onHeading(heading); onClose(); }}
                >
                  <span>{heading.text}</span>
                </button>
              ))}
              {!headings.length && (
                <div className="empty-state"><ListTree size={24} /><strong>还没有大纲</strong><span>使用 # 创建标题</span></div>
              )}
            </div>
          </div>
        )}

        <div className="sidebar-footer">
          <button type="button" className="footer-action" onClick={onOpenFolder} title="打开文件夹 (⇧⌘O)"><FolderOpen size={15} /><span>打开文件夹</span></button>
          <button type="button" className="footer-action" onClick={onShowShortcuts} title="键盘快捷键"><Keyboard size={15} /></button>
          <button type="button" className="icon-button" onClick={onToggleTheme} title={theme === 'light' ? '切换至深色模式' : '切换至浅色模式'} aria-label="切换主题">
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
        <div className="privacy-note"><span className="status-dot" />直接读写本地文件 · 不上传</div>
      </aside>
    </>
  );
}

export const Sidebar = memo(SidebarImpl);
