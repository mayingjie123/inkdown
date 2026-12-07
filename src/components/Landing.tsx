import { FilePlus2, FileText, FolderOpen, FolderPlus, Menu, Moon, Sun } from 'lucide-react';

interface LandingProps {
  recents: string[];
  desktopMode: boolean;
  theme: 'light' | 'dark';
  sidebarVisible: boolean;
  onToggleSidebar: () => void;
  onToggleTheme: () => void;
  onOpenFolder: () => void;
  onOpenFile: () => void;
  onCreate: () => void;
  onOpenRecent: (path: string) => void;
}

function folderName(folder: string): string {
  return folder.split(/[\\/]/).filter(Boolean).pop() ?? folder;
}

export function Landing({
  recents, desktopMode, theme, sidebarVisible, onToggleSidebar, onToggleTheme,
  onOpenFolder, onOpenFile, onCreate, onOpenRecent,
}: LandingProps) {
  return (
    <div className="landing">
      <div className="landing-topbar">
        <button type="button" className="icon-button no-drag" onClick={onToggleSidebar} aria-label={sidebarVisible ? '收起侧栏' : '展开侧栏'}>
          <Menu size={18} />
        </button>
        <span className="landing-topbar-name">inkdown<span>.</span></span>
        <button type="button" className="icon-button no-drag landing-theme" onClick={onToggleTheme} aria-label="切换主题">
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </div>

      <div className="landing-scroll">
        <section className="landing-hero">
          <div className="hero-mark" aria-hidden="true"><span>i</span><i /></div>
          <p className="hero-eyebrow">LOCAL-FIRST MARKDOWN EDITOR</p>
          <h1>让 Markdown<br />回到本地。</h1>
          <p className="hero-subtitle">
            打开任意文件夹，像编辑普通文档一样编写 Markdown。<br />
            内容直接保存为磁盘上的 <code>.md</code> 文件，不经过云端。
          </p>
          <div className="hero-actions">
            <button type="button" className="hero-primary" onClick={onOpenFolder} disabled={!desktopMode} title={desktopMode ? '打开文件夹 (⇧⌘O)' : '请在桌面应用中使用'}>
              <FolderOpen size={18} />
              打开文件夹
            </button>
            <button type="button" className="hero-secondary" onClick={onOpenFile} disabled={!desktopMode}>
              <FileText size={16} />
              打开文件
            </button>
            <button type="button" className="hero-secondary" onClick={onCreate}>
              <FilePlus2 size={16} />
              新建文档
            </button>
          </div>
          <div className="hero-shortcuts">
            <span><kbd>⇧⌘O</kbd> 打开文件夹</span>
            <span><kbd>⌘O</kbd> 打开文件</span>
            <span><kbd>⌘N</kbd> 新建</span>
          </div>
          {!desktopMode && (
            <div className="hero-browser-note">
              当前是浏览器预览模式。文件读写需要启动桌面客户端：
              <code>pnpm desktop</code>
            </div>
          )}
        </section>

        {recents.length > 0 && (
          <section className="landing-recents">
            <div className="landing-section-title">
              <span>最近打开</span>
              <button type="button" onClick={onOpenFolder}><FolderPlus size={13} />选择其他文件夹</button>
            </div>
            <div className="recent-grid">
              {recents.slice(0, 6).map((folder) => (
                <button type="button" key={folder} className="recent-card" onClick={() => onOpenRecent(folder)} title={folder}>
                  <span className="recent-card-icon"><FolderOpen size={18} /></span>
                  <span className="recent-card-copy">
                    <strong>{folderName(folder)}</strong>
                    <small>{folder}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="landing-features">
          <div><strong>直接读写磁盘</strong><span>⌘S 保存回原文件，外部修改自动同步</span></div>
          <div><strong>专注的写作体验</strong><span>实时预览、大纲导航、代码高亮与公式</span></div>
          <div><strong>你的文件属于你</strong><span>标准 Markdown 文件，无私有格式、无账号</span></div>
        </section>
      </div>
    </div>
  );
}
