import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { Moon, Sun } from 'lucide-react';
import { EditorPane } from './components/EditorPane';
import { MarkdownPreview } from './components/MarkdownPreview';
import { desktop } from './lib/desktop';
import { extractHeadings, toggleTaskAtLine } from './lib/markdown';

const noop = () => {};
const blank = { name: '未命名.md', path: '', content: '' };
const themeKey = 'inkdown.theme.v1';

type Theme = 'light' | 'dark';

function readTheme(): Theme {
  try {
    const stored = localStorage.getItem(themeKey);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch { /* Fall back to the system preference. */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

type Recent = { name: string; path: string; summary: string };
const historyKey = 'inkdown.recent-documents';
function readHistory(): Recent[] {
  try {
    const entries = JSON.parse(localStorage.getItem(historyKey) || '[]');
    return entries.filter((item: Recent) => item && [item.name, item.path, item.summary].every(v => typeof v === 'string')).slice(0, 20);
  } catch { return []; }
}

export default function SingleDocument() {
  const [file, setFile] = useState(blank);
  const [content, setContent] = useState('');
  const [panel, setPanel] = useState<'recent' | 'outline' | null>(null);
  const [preview, setPreview] = useState(false);
  const [generation, resetEditor] = useState(0);
  const editor = useRef<ReactCodeMirrorRef>(null);
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const dirty = content !== file.content;

  const [recent, setRecent] = useState(readHistory);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const uploads = useRef(new Map<string, File>());
  const headings = useMemo(() => extractHeadings(content), [content]);

  function remember(next: typeof blank) {
    const summary = next.content.split(/\r?\n/).filter(line => !/^\s*#/.test(line)).join(' ').replace(/\s+/g, ' ').trim().slice(0, 120);
    const entry = { name: next.name, path: next.path, summary };
    const entries = [entry, ...recent.filter(item => (item.path || item.name) !== (entry.path || entry.name))].slice(0, 20);
    setRecent(entries);
    try { localStorage.setItem(historyKey, JSON.stringify(entries)); } catch { /* Keep session history in memory. */ }
  }

  function load(next: typeof blank) {
    if (next !== blank) remember(next);
    setPanel(null);
    setFile(next);
    setContent(next.content);
    resetEditor(n => n + 1);
    setPreview(false);
  }

  async function act(action: string, path?: string, upload?: File) {
    if (busy.current) return;
    busy.current = true;
    try {
      if (action === 'file:save') {
        if (desktop && file.path) {
          if (!desktop.writeFileSync(file.path, content, file.content)) throw Error('保存失败。请检查文件是否已被修改，或选择另存为。');
          setFile({ ...file, content });
          remember({ ...file, content });
        } else if (desktop) {
          const saved = await desktop.saveAs({ defaultName: file.name, content });
          if (saved) { setFile({ ...saved, content }); remember({ ...saved, content }); }
        } else {
          const link = document.createElement('a');
          link.href = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
          link.download = file.name;
          link.click();
          setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          setFile({ ...file, content });
        }
      } else if (action === 'file:save-as' && desktop) {
        const saved = await desktop.saveAs({ defaultName: file.name, content });
        if (saved) { setFile({ ...saved, content }); remember({ ...saved, content }); }
      } else if (action === 'file:new' || action === 'file:open') {
        if (action === 'file:open' && !desktop && !upload) { input.current?.click(); return; }
        if (dirty && !window.confirm('放弃当前文档未保存的更改？')) return;
        if (action === 'file:new') load(blank);
        else if (upload) {
          uploads.current.set(upload.name, upload);
          load({ path: '', name: upload.name, content: await upload.text() });
        }
        else if (desktop) {
          const opened = path ? await desktop.readFile(path) : (await desktop.openFiles())[0];
          if (opened) load(opened);
        }
      }
    } catch (error) { window.alert(String(error)); }
    finally { busy.current = false; }
  }

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#1b1b20' : '#f4f4f7');
    try { localStorage.setItem(themeKey, theme); } catch { /* Preference is optional. */ }
    desktop?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    const menu = desktop?.onMenuAction(action => { void act(action); });
    const open = desktop?.onOpenPaths(paths => { if (paths[0]) void act('file:open', paths[0]); });
    const guard = (event: BeforeUnloadEvent) => { if (dirty) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', guard);
    return () => { menu?.(); open?.(); window.removeEventListener('beforeunload', guard); };
  });
  return <main className="single-document">
    <header><strong>{file.name}{dirty && ' *'}</strong>
      <button onClick={() => void act('file:new')}>新建</button>
      <button onClick={() => void act('file:open')}>打开</button>
      <button onClick={() => void act('file:save')}>保存</button>
      <button aria-pressed={preview} onClick={() => setPreview(!preview)}>{preview ? '返回编辑' : '预览'}</button>
      <button className="theme-toggle" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} title={theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'} aria-label="切换主题">
        {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      </button>
      <input hidden ref={input} type="file" accept=".md,.markdown,.txt,.mdown,.mkd" onChange={e => {
        const selected = e.target.files?.[0];
        e.target.value = '';
        if (selected) void act('file:open', undefined, selected);
      }} />
    </header>
    <div className="panel-controls">
      <button className="recent-toggle" aria-controls="recent-panel" aria-expanded={panel === 'recent'} onClick={() => setPanel(panel === 'recent' ? null : 'recent')}>最近打开</button>
      <button aria-controls="outline-panel" aria-expanded={panel === 'outline'} onClick={() => setPanel(panel === 'outline' ? null : 'outline')}>大纲</button>
    </div>
    <div className="document-columns" data-panel={panel}>
      <aside id="recent-panel" className="recent-documents"><h2>最近打开</h2>
        {recent.length === 0 && <p>尚未打开文件</p>}
        {recent.map(item => <button key={item.path || item.name} title={item.path || item.name}
          onClick={() => void act('file:open', item.path, uploads.current.get(item.name))}>
          <strong>{item.name}</strong>{item.path && <small>{item.path}</small>}
          <span>{item.summary || '暂无正文摘要'}</span>
        </button>)}
      </aside>
      <div className="document-page">
    <section hidden={preview} className="editor-scroll-wrap"><EditorPane key={generation} live value={content} onChange={setContent} editorRef={editor} theme={theme} onFocus={noop} onCursorChange={noop}/></section>
    {preview && <section className="preview-scroll"><article className="markdown-body"><MarkdownPreview path={file.path} content={content} onToggleTask={(line, checked) => setContent(value => toggleTaskAtLine(value, line, checked))}/></article></section>}
      </div>
      <nav id="outline-panel" className="document-outline" aria-label="文档大纲"><h2>大纲</h2>
        {!headings.length && <p>暂无标题</p>}
        {headings.map(h => <button key={h.line} style={{ paddingLeft: 14 + (h.level - 1) * 10 }} onClick={() => {
          setPanel(null);
          if (preview) document.querySelector(`.markdown-body [data-line="${h.line + 1}"]`)?.scrollIntoView({ block: 'start' });
          else {
            const view = editor.current?.view;
            if (view) { view.dispatch({ selection: { anchor: view.state.doc.line(h.line + 1).from }, scrollIntoView: true }); view.focus(); }
          }
        }}>{h.text}</button>)}
      </nav>
    </div>
  </main>;
}
