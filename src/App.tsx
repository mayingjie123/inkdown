import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, UIEvent as ReactUIEvent } from 'react';
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import {
  AlertTriangle, BookOpen, Check, CheckCircle2, FileText,
  Maximize2, PenLine, Trash2, UploadCloud,
} from 'lucide-react';
import { Statusbar } from './components/Statusbar';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import type { SaveStatus, ViewMode } from './components/HeaderTypes';
import { Toolbar } from './components/Toolbar';
import { EditorPane } from './components/EditorPane';
import { MarkdownPreview, isRelativeImage } from './components/MarkdownPreview';
import { Landing } from './components/Landing';
import { Modal } from './components/Modal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { desktop, isDesktop, type FileContent, type WorkspaceInfo } from './lib/desktop';
import {
  countWords, downloadBlob, extractHeadings, toggleTaskAtLine, type Heading,
} from './lib/markdown';
import { runEditorAction, type EditorAction } from './lib/editorCommands';
import {
  parentDirectory, relativeDisplayPath, safeFilename, titleFromPath,
} from './lib/workspace';
const STORAGE = {
  workspace: 'inkdown.workspace.v2',
  file: 'inkdown.file.v2',
  theme: 'inkdown.theme.v1',
  viewMode: 'inkdown.view-mode.v1',
} as const;

const MARKDOWN_FILE = /\.(md|markdown|mdown|mkd|txt)$/i;
const NEW_FILE_CONTENT = '# 新的一页\n\n从这里开始写作…\n';

interface OpenDocument {
  path: string | null;
  title: string;
  content: string;
  savedContent: string;
  mtime: number;
  updatedAt: number;
}

interface Conflict {
  content: string;
  mtime: number;
}

function safeGet(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}

function safeSet(key: string, value: string): void {
  try { localStorage.setItem(key, value); } catch { /* Preferences are optional. */ }
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return '未知错误';
}

function documentFromFile(file: FileContent): OpenDocument {
  return {
    path: file.path,
    title: titleFromPath(file.path),
    content: file.content,
    savedContent: file.content,
    mtime: file.mtime,
    updatedAt: Date.now(),
  };
}

function storedTheme(): 'light' | 'dark' {
  const value = safeGet(STORAGE.theme);
  if (value === 'light' || value === 'dark') return value;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function storedMode(): ViewMode {
  const value = safeGet(STORAGE.viewMode);
  if (value === 'edit' || value === 'split' || value === 'preview') return value;
  return 'split';
}

/**
 * Content that settles after typing pauses. While the user keeps typing the
 * settled value stays fixed, so the whole-document preview re-parse and text
 * statistics never compete with keystrokes; when `resetKey` changes (opening
 * another file) the new value applies immediately instead of waiting out the
 * debounce.
 */
function useSettledContent(value: string, resetKey: string | null, quietMs: number): string {
  const [settled, setSettled] = useState({ key: resetKey, value });
  useEffect(() => {
    if (resetKey !== settled.key) {
      setSettled({ key: resetKey, value });
      return;
    }
    if (settled.value === value) return;
    const timer = window.setTimeout(() => setSettled({ key: resetKey, value }), quietMs);
    return () => window.clearTimeout(timer);
  }, [value, resetKey, quietMs, settled.key, settled.value]);
  return settled.key === resetKey ? settled.value : value;
}

export default function App() {
  const [doc, setDoc] = useState<OpenDocument | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceInfo | null>(null);
  const [recents, setRecents] = useState<string[]>([]);
  const [mode, setMode] = useState<ViewMode>(storedMode);
  const [live, setLive] = useState(() => safeGet('inkdown.live') === 'true');
  const [fontSize, setFontSize] = useState(() => {
    const stored = Number(safeGet('inkdown.font-size'));
    return stored >= 12 && stored <= 28 ? stored : 17;
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(storedTheme);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [sidebarVisible, setSidebarVisible] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [focusSearchSignal, setFocusSearchSignal] = useState(0);
  const [syncScroll, setSyncScroll] = useState(true);
  const [editorRatio, setEditorRatio] = useState(50);
  const [cursor, setCursor] = useState({ line: 1, column: 1 });
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [draftPromptOpen, setDraftPromptOpen] = useState(false);
  const [conflict, setConflict] = useState<Conflict | null>(null);
  const [toast, setToast] = useState('');
  const [booting, setBooting] = useState(Boolean(desktop));
  const [workspaceLoading, setWorkspaceLoading] = useState(false);
  const [dragging, setDragging] = useState(false);

  const editorRef = useRef<ReactCodeMirrorRef>(null);
  const splitRef = useRef<HTMLDivElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const scrollTimer = useRef<number | undefined>(undefined);
  const scrollOwner = useRef<'editor' | 'preview' | null>(null);
  // Cached scrollers for sync scroll: avoids a DOM query on every scroll event.
  const scrollScrollers = useRef<{ editor: HTMLElement | null; preview: HTMLElement | null }>({ editor: null, preview: null });
  const scrollFrame = useRef<number | undefined>(undefined);
  const docRef = useRef<OpenDocument | null>(null);
  const workspaceStateRef = useRef<WorkspaceInfo | null>(null);
  const draftPromptResolve = useRef<((value: boolean) => void) | null>(null);
  const openPathRef = useRef<((path: string) => Promise<void>) | null>(null);
  const openRequestId = useRef(0);

  docRef.current = doc;
  workspaceStateRef.current = workspace;

  const dirty = Boolean(doc && doc.content !== doc.savedContent);
  const deferredContent = useDeferredValue(doc?.content ?? '');
  const settledContent = useSettledContent(deferredContent, doc?.path ?? null, 220);
  // All expensive full-document work (outline, statistics, preview re-parse)
  // runs on the settled value: typing never blocks on any of it.
  const headings = useMemo(() => extractHeadings(settledContent), [settledContent]);
  const words = useMemo(() => countWords(settledContent), [settledContent]);
  const minutes = useMemo(() => Math.max(1, Math.ceil(words / 400)), [words]);
  const lineCount = useMemo(() => settledContent.split(/\r?\n/).length, [settledContent]);

  const notify = useCallback((message: string) => {
    window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(''), 2800);
  }, []);

  useEffect(() => () => {
    window.clearTimeout(toastTimer.current);
    window.clearTimeout(scrollTimer.current);
    if (scrollFrame.current !== undefined) window.cancelAnimationFrame(scrollFrame.current);
  }, []);

  const refreshWorkspace = useCallback(async (silent = false): Promise<void> => {
    const info = workspaceStateRef.current;
    if (!desktop || !info) return;
    try {
      setWorkspaceLoading(true);
      const next = await desktop.listWorkspace(info.path);
      setWorkspace(next);
      setRecents(next.recents);
    } catch (error) {
      if (!silent) notify(`刷新文件夹失败：${errorMessage(error)}`);
    } finally {
      setWorkspaceLoading(false);
    }
  }, [notify]);

  const saveDraft = useCallback(async (): Promise<boolean> => {
    const current = docRef.current;
    if (!current || !desktop) return false;
    try {
      const folder = workspaceStateRef.current?.path;
      const result = await desktop.saveAs({
        defaultName: `${safeFilename(current.title)}.md`,
        defaultPath: folder ? `${folder}/${safeFilename(current.title)}.md` : undefined,
        content: current.content,
      });
      if (!result) return false;
      setDoc((existing) => existing
        ? { ...existing, path: result.path, title: titleFromPath(result.path), savedContent: current.content, mtime: result.mtime }
        : existing);
      safeSet(STORAGE.file, result.path);
      setSaveStatus('saved');
      await refreshWorkspace(true);
      notify(`已保存到 ${result.name}`);
      return true;
    } catch (error) {
      setSaveStatus('error');
      notify(`保存失败：${errorMessage(error)}`);
      return false;
    }
  }, [notify, refreshWorkspace]);

  const saveCurrent = useCallback(async (expected?: string): Promise<boolean> => {
    const current = docRef.current;
    if (!current) return false;
    if (!desktop) {
      setSaveStatus('dirty');
      notify('浏览器预览模式无法写入磁盘，请使用桌面客户端');
      return false;
    }
    if (!current.path) return saveDraft();
    setSaveStatus('saving');
    try {
      const written = current.content;
      const result = desktop.writeFileSync(current.path, written, expected ?? current.savedContent);
      if (!result) {
        const disk = await desktop.readFile(current.path);
        if (docRef.current?.path === current.path && disk.content !== current.savedContent) {
          setConflict({ content: disk.content, mtime: disk.mtime });
        }
        throw new Error('磁盘文件已更改或无法写入');
      }
      setDoc((existing) => existing && existing.path === current.path
        ? { ...existing, savedContent: written, mtime: result.mtime }
        : existing);
      setSaveStatus(docRef.current?.content === written ? 'saved' : 'dirty');
      return true;
    } catch (error) {
      setSaveStatus('error');
      notify(`保存失败：${errorMessage(error)}`);
      return false;
    }
  }, [notify, saveDraft]);

  const ensureSaved = useCallback((): Promise<boolean> => {
    const current = docRef.current;
    if (!current || current.content === current.savedContent) return Promise.resolve(true);
    if (current.path) return saveCurrent();
    return new Promise<boolean>((resolve) => {
      draftPromptResolve.current = resolve;
      setDraftPromptOpen(true);
    });
  }, [saveCurrent]);

  const openPath = useCallback(async (filePath: string): Promise<void> => {
    if (!desktop) return;
    if (docRef.current?.path === filePath) {
      setMobileSidebarOpen(false);
      return;
    }
    const allowed = await ensureSaved();
    if (!allowed) return;
    const requestId = ++openRequestId.current;
    try {
      const file = await desktop.readFile(filePath);
      // A newer open request may have finished first; keep the latest selection.
      if (requestId !== openRequestId.current) return;
      setDoc(documentFromFile(file));
      setConflict(null);
      setSaveStatus('saved');
      safeSet(STORAGE.file, file.path);
      setMobileSidebarOpen(false);
      setCursor({ line: 1, column: 1 });
    } catch (error) {
      notify(`无法打开文件：${errorMessage(error)}`);
    }
  }, [ensureSaved, notify]);

  openPathRef.current = openPath;

  const applyWorkspace = useCallback(async (info: WorkspaceInfo, preferredPath?: string) => {
    setWorkspace(info);
    setRecents(info.recents);
    safeSet(STORAGE.workspace, info.path);
    const target = info.files.find((file) => file.path === preferredPath)
      ?? info.files.find((file) => file.path === docRef.current?.path)
      ?? info.files[0];
    if (target) {
      await openPath(target.path);
    } else {
      setDoc(null);
      notify('这个文件夹里还没有 Markdown 文件');
    }
  }, [notify, openPath]);

  const openWorkspacePath = useCallback(async (folder: string): Promise<void> => {
    if (!desktop) return;
    const allowed = await ensureSaved();
    if (!allowed) return;
    try {
      setWorkspaceLoading(true);
      const info = await desktop.listWorkspace(folder);
      await applyWorkspace(info);
    } catch (error) {
      notify(`无法打开文件夹：${errorMessage(error)}`);
    } finally {
      setWorkspaceLoading(false);
    }
  }, [applyWorkspace, ensureSaved, notify]);

  const openFolderDialog = useCallback(async (): Promise<void> => {
    if (!desktop) { notify('请在桌面应用中使用本地文件夹'); return; }
    const allowed = await ensureSaved();
    if (!allowed) return;
    try {
      const info = await desktop.openFolder();
      if (info) await applyWorkspace(info);
    } catch (error) {
      notify(`打开文件夹失败：${errorMessage(error)}`);
    }
  }, [applyWorkspace, ensureSaved, notify]);

  const openFilesDialog = useCallback(async (): Promise<void> => {
    if (!desktop) { notify('请在桌面应用中使用本地文件'); return; }
    const allowed = await ensureSaved();
    if (!allowed) return;
    try {
      const files = await desktop.openFiles();
      if (!files.length) return;
      const [first] = files;
      openRequestId.current += 1;
      setDoc(documentFromFile(first));
      setConflict(null);
      setSaveStatus('saved');
      safeSet(STORAGE.file, first.path);
      setMobileSidebarOpen(false);
      notify(files.length > 1 ? `已打开 ${first.name}（共选择 ${files.length} 个文件）` : `已打开 ${first.name}`);
    } catch (error) {
      notify(`打开文件失败：${errorMessage(error)}`);
    }
  }, [ensureSaved, notify]);

  const openRecent = useCallback((folder: string) => { void openWorkspacePath(folder); }, [openWorkspacePath]);

  const createNew = useCallback(async (): Promise<void> => {
    const allowed = await ensureSaved();
    if (!allowed) return;
    if (desktop && workspaceStateRef.current) {
      try {
        const folder = workspaceStateRef.current.path;
        const created = await desktop.createFile(folder, '未命名', NEW_FILE_CONTENT);
        const file = await desktop.readFile(created.path);
        openRequestId.current += 1;
        setDoc(documentFromFile(file));
        setConflict(null);
        setSaveStatus('saved');
        setMode('edit');
        safeSet(STORAGE.file, file.path);
        await refreshWorkspace(true);
        notify(`已创建 ${created.name}`);
        window.setTimeout(() => editorRef.current?.view?.focus(), 90);
        return;
      } catch (error) {
        notify(`新建文件失败：${errorMessage(error)}`);
      }
    }
    setDoc({
      path: null,
      title: '未命名',
      content: NEW_FILE_CONTENT,
      savedContent: NEW_FILE_CONTENT,
      mtime: 0,
      updatedAt: Date.now(),
    });
    setConflict(null);
    setSaveStatus('saved');
    setMode('edit');
    window.setTimeout(() => editorRef.current?.view?.focus(), 90);
  }, [ensureSaved, notify, refreshWorkspace]);

  const saveAs = useCallback(async (): Promise<void> => {
    const current = docRef.current;
    if (!current || !desktop) return;
    try {
      const result = await desktop.saveAs({
        defaultName: `${safeFilename(current.title)}.md`,
        defaultPath: current.path ?? undefined,
        content: current.content,
      });
      if (!result) return;
      setDoc((existing) => existing
        ? { ...existing, path: result.path, title: titleFromPath(result.path), savedContent: current.content, mtime: result.mtime }
        : existing);
      setSaveStatus('saved');
      safeSet(STORAGE.file, result.path);
      await refreshWorkspace(true);
      notify(`已保存为 ${result.name}`);
    } catch (error) {
      notify(`另存为失败：${errorMessage(error)}`);
    }
  }, [notify, refreshWorkspace]);

  const renameCurrent = useCallback(async (nextTitle: string): Promise<boolean> => {
    const current = docRef.current;
    if (!current) return false;
    if (!current.path || !desktop) {
      setDoc((existing) => existing ? { ...existing, title: nextTitle } : existing);
      return true;
    }
    try {
      const result = await desktop.renameFile(current.path, nextTitle);
      setDoc((existing) => existing
        ? { ...existing, path: result.path, title: titleFromPath(result.path), mtime: existing.mtime }
        : existing);
      safeSet(STORAGE.file, result.path);
      await refreshWorkspace(true);
      notify(`已重命名为 ${result.name}`);
      return true;
    } catch (error) {
      notify(`重命名失败：${errorMessage(error)}`);
      return false;
    }
  }, [notify, refreshWorkspace]);

  const requestDelete = useCallback(() => {
    if (!docRef.current) return;
    setDeleteOpen(true);
  }, []);

  const confirmDelete = useCallback(async (): Promise<void> => {
    const current = docRef.current;
    if (!current) { setDeleteOpen(false); return; }
    setDeleteOpen(false);
    if (!current.path || !desktop) {
      setDoc(null);
      notify('草稿已丢弃');
      return;
    }
    try {
      const info = workspaceStateRef.current;
      const index = info?.files.findIndex((file) => file.path === current.path) ?? -1;
      await desktop.deleteFile(current.path);
      // Clear the document first so a pending autosave cannot recreate the deleted file.
      setDoc(null);
      setConflict(null);
      if (info) {
        const remaining = info.files.filter((file) => file.path !== current.path);
        setWorkspace({ ...info, files: remaining });
        if (index >= 0) {
          const next = remaining[Math.max(0, Math.min(index, remaining.length - 1))];
          if (next) await openPath(next.path);
        }
      }
      await refreshWorkspace(true);
      notify('文件已移到废纸篓');
    } catch (error) {
      notify(`删除失败：${errorMessage(error)}`);
    }
  }, [notify, openPath, refreshWorkspace]);

  const handleTitleChange = useCallback((title: string) => renameCurrent(title), [renameCurrent]);

  const toggleTheme = useCallback(() => setTheme((current) => current === 'light' ? 'dark' : 'light'), []);

  const toggleSidebar = useCallback(() => {
    if (window.matchMedia('(max-width: 960px)').matches) setMobileSidebarOpen((open) => !open);
    else setSidebarVisible((visible) => !visible);
  }, []);

  const focusFileSearch = useCallback(() => {
    if (window.matchMedia('(max-width: 960px)').matches) setMobileSidebarOpen(true);
    else setSidebarVisible(true);
    setFocusSearchSignal((signal) => signal + 1);
  }, []);

  const saveAsCopy = useCallback(async (): Promise<void> => {
    const current = docRef.current;
    if (!current) return;
    const filename = `${safeFilename(current.title)} 副本.md`;
    if (desktop) {
      try {
        const result = await desktop.saveAs({ defaultName: filename, content: current.content });
        if (result) notify(`副本已保存为 ${result.name}`);
      } catch (error) {
        notify(`导出失败：${errorMessage(error)}`);
      }
      return;
    }
    downloadBlob(current.content, 'text/markdown;charset=utf-8', filename);
    notify('Markdown 已下载');
  }, [notify]);

  const handleExport = useCallback((format: 'markdown' | 'html' | 'pdf') => {
    const current = docRef.current;
    if (!current) return;
    if (format === 'markdown') { void saveAsCopy(); return; }
    if (format === 'html') {
      void import('./lib/exportDocument')
        .then(async ({ renderHtmlExport }) => {
          let html = renderHtmlExport(current.title, current.content);
          if (desktop) {
            if (current.path) {
              const page = new DOMParser().parseFromString(html, 'text/html');
              for (const image of page.querySelectorAll('img')) {
                const source = image.getAttribute('src') ?? '';
                if (isRelativeImage(source)) image.src = await desktop.readImage(current.path, source);
              }
              html = '<!doctype html>\n' + page.documentElement.outerHTML;
            }
            const result = await desktop.saveAs({
              defaultName: `${safeFilename(current.title)}.html`,
              content: html,
              extension: 'html',
            });
            if (result) notify(`HTML 已导出为 ${result.name}`);
          } else {
            downloadBlob(html, 'text/html;charset=utf-8', `${safeFilename(current.title)}.html`);
            notify('HTML 网页已导出');
          }
        })
        .catch(() => notify('HTML 导出失败，请重试'));
      return;
    }
    setMode('preview');
    window.setTimeout(() => window.print(), 120);
  }, [notify]);

  const handleReveal = useCallback(() => {
    const current = docRef.current;
    if (!desktop) return;
    if (current?.path) desktop.reveal(current.path);
    else if (workspaceStateRef.current) desktop.reveal(workspaceStateRef.current.path);
  }, []);

  const handleToggleTask = useCallback((line: number, checked: boolean) => {
    setDoc((existing) => existing
      ? { ...existing, content: toggleTaskAtLine(existing.content, line, checked), updatedAt: Date.now() }
      : existing);
  }, []);

  const handleContentChange = useCallback((content: string) => {
    setDoc((existing) => existing ? { ...existing, content, updatedAt: Date.now() } : existing);
  }, []);

  const handleEditorAction = useCallback((action: EditorAction) => {
    const view = editorRef.current?.view;
    if (!view || mode === 'preview') {
      if (action === 'search') focusFileSearch();
      return;
    }
    runEditorAction(view, action);
  }, [focusFileSearch, mode]);

  const handleHeading = useCallback((heading: Heading) => {
    setMobileSidebarOpen(false);
    if (mode === 'edit' || window.matchMedia('(max-width: 700px)').matches) {
      const view = editorRef.current?.view;
      if (view && mode !== 'preview') {
        const line = view.state.doc.line(Math.min(heading.line + 1, view.state.doc.lines));
        view.dispatch({ selection: { anchor: line.from }, scrollIntoView: true });
        view.focus();
      } else {
        setMode('preview');
      }
    }
    if (mode !== 'edit') {
      window.setTimeout(() => document.getElementById(heading.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    }
  }, [mode]);

  // Sync scroll: coalesced to one rAF per frame and cacheing the counterpart
  // scroller instead of querying the DOM on every scroll event.
  const handleScrollCapture = useCallback((event: ReactUIEvent<HTMLDivElement>) => {
    if (!syncScroll || mode !== 'split') return;
    const source = event.target as HTMLElement;
    const owner = source.classList.contains('cm-scroller') ? 'editor'
      : source.classList.contains('preview-scroll') ? 'preview' : null;
    if (!owner || (scrollOwner.current && scrollOwner.current !== owner)) return;
    scrollOwner.current = owner;
    window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => { scrollOwner.current = null; }, 100);
    const cache = scrollScrollers.current;
    if (!cache.editor || !cache.editor.isConnected) {
      cache.editor = splitRef.current?.querySelector<HTMLElement>('.cm-scroller') ?? null;
    }
    if (!cache.preview || !cache.preview.isConnected) cache.preview = previewRef.current;
    const destination = owner === 'editor' ? cache.preview : cache.editor;
    if (!destination) return;
    if (scrollFrame.current !== undefined) return;
    scrollFrame.current = window.requestAnimationFrame(() => {
      scrollFrame.current = undefined;
      const sourceRange = source.scrollHeight - source.clientHeight;
      const destinationRange = destination.scrollHeight - destination.clientHeight;
      if (sourceRange <= 0 || destinationRange <= 0) return;
      destination.scrollTop = (source.scrollTop / sourceRange) * destinationRange;
    });
  }, [syncScroll, mode]);

  // Stable callbacks for memoized children: inline arrows would defeat their
  // memo boundaries and re-render the whole tree on every App state change.
  const handleCursorChange = useCallback((line: number, column: number) => setCursor({ line, column }), []);
  const handleEditorFocus = useCallback(() => {
    scrollOwner.current = 'editor';
    window.setTimeout(() => { scrollOwner.current = null; }, 120);
  }, []);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);
  const openFile = useCallback((path: string) => { void openPath(path); }, [openPath]);
  const openFolder = useCallback(() => { void openFolderDialog(); }, [openFolderDialog]);
  const createNewFile = useCallback(() => { void createNew(); }, [createNew]);
  const refreshFiles = useCallback(() => { void refreshWorkspace(); }, [refreshWorkspace]);
  const showShortcuts = useCallback(() => setShortcutsOpen(true), []);
  const saveNow = useCallback(() => { void saveCurrent(); }, [saveCurrent]);
  const saveAsNow = useCallback(() => { void saveAs(); }, [saveAs]);
  const toggleSyncScroll = useCallback(() => {
    setSyncScroll((current) => !current);
    if (mode !== 'split') setMode('split');
  }, [mode]);

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!splitRef.current || window.matchMedia('(max-width: 700px)').matches) return;
    event.preventDefault();
    const startX = event.clientX;
    const startRatio = editorRatio;
    const width = splitRef.current.clientWidth;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      setEditorRatio(Math.min(70, Math.max(30, startRatio + ((moveEvent.clientX - startX) / width) * 100)));
    };
    const stop = () => {
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', stop);
      target.removeEventListener('pointercancel', stop);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', stop);
    target.addEventListener('pointercancel', stop);
  };

  const resolveDraftPrompt = async (choice: 'save' | 'discard' | 'cancel') => {
    const resolve = draftPromptResolve.current;
    draftPromptResolve.current = null;
    setDraftPromptOpen(false);
    if (!resolve) return;
    if (choice === 'cancel') { resolve(false); return; }
    if (choice === 'discard') { resolve(true); return; }
    const saved = await saveDraft();
    resolve(saved);
  };

  const loadDiskVersion = () => {
    if (!conflict) return;
    setDoc((existing) => existing
      ? { ...existing, content: conflict.content, savedContent: conflict.content, mtime: conflict.mtime }
      : existing);
    setConflict(null);
    setSaveStatus('saved');
    notify('已载入磁盘上的版本');
  };

  const overwriteWithMine = async () => {
    const saved = await saveCurrent(conflict?.content);
    if (saved) setConflict(null);
    if (saved) notify('已用本地修改覆盖磁盘文件');
  };

  const insertImage = async (file: File) => {
    const current = docRef.current;
    const view = editorRef.current?.view;
    if (!desktop || !current?.path || !view) { notify('请先保存文档并切换到编辑视图'); return; }
    try {
      const source = await desktop.saveImage(current.path, new Uint8Array(await file.arrayBuffer()));
      if (docRef.current?.path !== current.path || editorRef.current?.view !== view) return;
      view.dispatch(view.state.replaceSelection('![图片](' + source + ')'));
    } catch (error) { notify(errorMessage(error)); }
  };

  const handleDrop = async (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const bridge = desktop;
    if (!bridge) return;
    const image = Array.from(event.dataTransfer.files).find(file => file.type.startsWith('image/'));
    if (image && docRef.current) { await insertImage(image); return; }
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => bridge.getPathForFile(file))
      .filter(Boolean);
    const markdown = paths.find((path) => MARKDOWN_FILE.test(path));
    if (markdown) { await openPathRef.current?.(markdown); return; }
    const folder = paths[0];
    if (folder) await openWorkspacePath(folder);
    else notify('请拖入 Markdown 文件或文件夹');
  };

  // Boot: restore the previous workspace and file.
  useEffect(() => {
    if (!desktop) { setBooting(false); return; }
    let cancelled = false;
    void (async () => {
      try {
        const lastWorkspace = safeGet(STORAGE.workspace);
        // Recents and the existence probe run in parallel to cut boot time.
        const [recent, lastWorkspaceExists] = await Promise.all([
          desktop.recents(),
          lastWorkspace ? desktop.exists(lastWorkspace) : Promise.resolve(false),
        ]);
        if (!cancelled) setRecents(recent);
        if (lastWorkspace && lastWorkspaceExists) {
          const info = await desktop.listWorkspace(lastWorkspace);
          if (cancelled) return;
          setWorkspace(info);
          setRecents(info.recents);
          const lastFile = safeGet(STORAGE.file);
          const target = info.files.find((file) => file.path === lastFile) ?? info.files[0];
          if (target) {
            const file = await desktop.readFile(target.path);
            if (!cancelled) setDoc(documentFromFile(file));
          }
        }
      } catch {
        /* An unavailable previous workspace should not block the landing page. */
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Persist preferences.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    document.documentElement.classList.toggle('is-desktop', isDesktop);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f6f7f9' : '#17171b');
    safeSet(STORAGE.theme, theme);
  }, [theme]);

  useEffect(() => { safeSet(STORAGE.viewMode, mode); }, [mode]);

  // Window title and native edited indicator.
  useEffect(() => {
    const title = doc ? `${dirty ? '● ' : ''}${doc.title} — Inkdown` : 'Inkdown';
    document.title = title;
    desktop?.setTitle(title);
    desktop?.setEdited(dirty);
  }, [doc, dirty]);

  // Debounced autosave straight to disk. The "saving" indicator starts only
  // when the write actually happens, so typing does not toggle status state
  // (and re-render the whole tree) on every keystroke.
  useEffect(() => {
    if (conflict || !desktop || !doc?.path || doc.content === doc.savedContent) return;
    const timer = window.setTimeout(() => { void saveCurrent(); }, 700);
    return () => window.clearTimeout(timer);
  }, [conflict, desktop, doc?.content, doc?.savedContent, doc?.path, saveCurrent]);

  // Flush synchronously before the window closes.
  useEffect(() => {
    const flush = (event: BeforeUnloadEvent) => {
      const current = docRef.current;
      if (desktop && current?.path && current.content !== current.savedContent) {
        if (conflict || !desktop.writeFileSync(current.path, current.content, current.savedContent)) {
          event.preventDefault();
          event.returnValue = false;
          notify('关闭已取消，请先解决保存冲突或另存为');
        }
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, [conflict, notify]);

  // Watch the workspace and the current file.
  useEffect(() => {
    if (!desktop) return;
    const directories = new Set<string>();
    if (workspace?.path) directories.add(workspace.path);
    if (doc?.path) directories.add(parentDirectory(doc.path));
    void desktop.watch([...directories]);
  }, [workspace?.path, doc?.path]);

  const syncFromDisk = useCallback(async (changedFile = '') => {
    if (!desktop) return;
    const baseName = changedFile.split(/[\\/]/).pop() ?? '';
    // Ignore the temporary file used by atomic writes; the rename event follows.
    if (baseName.includes('.inkdown-')) return;

    const current = docRef.current;
    const activeName = current?.path?.split(/[\\/]/).pop() ?? '';
    const touchesActive = Boolean(baseName && activeName && baseName === activeName);
    const info = workspaceStateRef.current;

    if (info && !touchesActive) {
      try {
        const next = await desktop.listWorkspace(info.path);
        setWorkspace(next);
        setRecents(next.recents);
      } catch { /* The folder may have been moved. */ }
    }
    // A different file changed: the tree refresh above is all that is needed.
    if (!current?.path || (baseName && !touchesActive)) return;

    try {
      const file = await desktop.readFile(current.path);
      const latest = docRef.current;
      if (!latest || latest.path !== current.path) return;
      if (file.content === latest.content) {
        if (file.mtime !== latest.mtime) setDoc((existing) => existing ? { ...existing, mtime: file.mtime } : existing);
        return;
      }
      if (file.content === latest.savedContent) {
        setDoc((existing) => existing ? { ...existing, mtime: file.mtime } : existing);
        return;
      }
      if (latest.content !== latest.savedContent) {
        setConflict({ content: file.content, mtime: file.mtime });
        return;
      }
      setDoc((existing) => existing
        ? { ...existing, content: file.content, savedContent: file.content, mtime: file.mtime }
        : existing);
      notify('检测到磁盘更新，已同步');
    } catch {
      /* The file may be temporarily locked during an atomic write. */
    }
  }, [notify]);

  useEffect(() => {
    if (!desktop) return;
    let timer: number | undefined;
    let lastChanged = '';
    const off = desktop.onFileChanged(({ filename }) => {
      lastChanged = filename ?? '';
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { void syncFromDisk(lastChanged); }, 240);
    });
    return () => { off(); window.clearTimeout(timer); };
  }, [syncFromDisk]);

  // Actions invoked from the native menu.
  const actionsRef = useRef<Record<string, () => void>>({});
  actionsRef.current = {
    'file:new': () => { void createNew(); },
    'file:open': () => { void openFilesDialog(); },
    'file:save': () => { void saveCurrent(); },
    'file:save-as': () => { void saveAs(); },
    'file:reveal': handleReveal,
    'workspace:open': () => { void openFolderDialog(); },
    'view:mode-edit': () => setMode('edit'),
    'view:mode-split': () => setMode('split'),
    'view:mode-preview': () => setMode('preview'),
    'view:sidebar': toggleSidebar,
    'view:theme': toggleTheme,
    'edit:find': () => handleEditorAction('search'),
    'edit:search-files': focusFileSearch,
    'help:shortcuts': () => setShortcutsOpen(true),
    'help:about': () => notify('Inkdown 1.1 — 本地优先的 Markdown 编辑器'),
  };

  useEffect(() => {
    if (!desktop) return;
    return desktop.onMenuAction((action) => actionsRef.current[action]?.());
  }, []);

  useEffect(() => {
    if (!desktop) return;
    return desktop.onOpenPaths((paths) => {
      const first = paths.find((path) => MARKDOWN_FILE.test(path));
      if (first) void openPathRef.current?.(first);
    });
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const command = event.metaKey || event.ctrlKey;
      if (!command) return;
      const key = event.key.toLowerCase();
      let action: EditorAction | undefined;
      if (key === 'b' && !event.shiftKey) action = 'bold';
      if (key === 'i' && !event.shiftKey) action = 'italic';
      if (key === 'x' && event.shiftKey) action = 'strikethrough';
      if (key === 'k' && !event.shiftKey) action = 'link';
      if (action) {
        const target = event.target instanceof HTMLElement ? event.target : null;
        if (target?.closest('input, textarea, [contenteditable="true"]') && !target.closest('.cm-editor')) return;
        event.preventDefault();
        if (mode === 'preview') {
          setMode('edit');
          window.setTimeout(() => editorRef.current?.view && runEditorAction(editorRef.current.view, action!), 80);
        } else handleEditorAction(action);
        return;
      }
      if (key === 'e' && !event.shiftKey && doc) {
        event.preventDefault();
        setMode((current) => current === 'preview' ? 'edit' : 'preview');
      }
      if (!isDesktop && key === 's' && !event.shiftKey) { event.preventDefault(); void saveCurrent(); }
      if (!isDesktop && key === 'o' && !event.shiftKey) { event.preventDefault(); void openFilesDialog(); }
      if (!isDesktop && key === 'n' && !event.shiftKey) { event.preventDefault(); void createNew(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [createNew, doc, handleEditorAction, mode, openFilesDialog, saveCurrent]);

  const workspaceStyle: CSSProperties = mode === 'split'
    ? { gridTemplateColumns: `minmax(0, ${editorRatio}fr) 7px minmax(0, ${100 - editorRatio}fr)` }
    : { gridTemplateColumns: 'minmax(0, 1fr)' };

  const relativePath = relativeDisplayPath(workspace?.path ?? null, doc?.path ?? null);

  return (
    <div
      style={{ '--body-size': fontSize + 'px' } as CSSProperties}
      className={`app-shell ${sidebarVisible ? '' : 'sidebar-collapsed'} ${dragging ? 'is-dragging' : ''}`}
      onDragEnter={(event) => { if (event.dataTransfer.types.includes('Files')) setDragging(true); }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false); }}
      onDrop={(event) => { void handleDrop(event); }}
    >
      <Sidebar
        workspace={workspace}
        recents={recents}
        activePath={doc?.path ?? null}
        headings={headings}
        dirty={dirty}
        open={mobileSidebarOpen}
        loading={workspaceLoading}
        focusSearchSignal={focusSearchSignal}
        theme={theme}
        onClose={closeMobileSidebar}
        onOpenFile={openFile}
        onOpenFolder={openFolder}
        onOpenRecent={openRecent}
        onCreate={createNewFile}
        onRefresh={refreshFiles}
        onRevealWorkspace={handleReveal}
        onToggleTheme={toggleTheme}
        onShowShortcuts={showShortcuts}
        onHeading={handleHeading}
      />

      <section className="main-shell">
        {doc ? (
          <>
            <Header
              title={doc.title}
              filePath={doc.path}
              workspaceName={workspace?.name ?? null}
              relativePath={relativePath}
              dirty={dirty}
              saveStatus={saveStatus}
              mode={mode}
              sidebarVisible={sidebarVisible}
              onTitleChange={handleTitleChange}
              onModeChange={setMode}
              onToggleSidebar={toggleSidebar}
              onSave={saveNow}
              onSaveAs={saveAsNow}
              onExport={handleExport}
              onReveal={handleReveal}
              onDelete={requestDelete}
            />

            <Toolbar
              onAction={handleEditorAction}
              visible={mode !== 'preview'}
              syncScroll={syncScroll}
              onToggleSync={toggleSyncScroll}
            />

            {conflict && (
              <div className="conflict-banner" role="alert">
                <AlertTriangle size={15} />
                <span>这个文件已在磁盘上被其他程序修改，而你还有未保存的更改。</span>
                <button type="button" onClick={loadDiskVersion}>载入磁盘版本</button>
                <button type="button" className="primary" onClick={() => { void overwriteWithMine(); }}>用我的版本覆盖</button>
              </div>
            )}

            <div
              ref={splitRef}
              className={`workspace mode-${mode}`}
              style={workspaceStyle}
              onScrollCapture={handleScrollCapture}
            >
              {mode !== 'preview' && (
                <section className="editor-pane" aria-label="Markdown 源码">
                  <div className="pane-header">
                    <span><PenLine size={13} />MARKDOWN</span>
                    <button className="live-toggle" aria-pressed={live} onClick={() => {
                      safeSet('inkdown.live', String(!live));
                      setLive(!live);
                    }}>即时排版</button>
                    <span className="pane-meta">{lineCount} 行</span>
                    <button type="button" className="pane-expand" onClick={() => setMode('edit')} title="专注编辑" aria-label="专注编辑"><Maximize2 size={13} /></button>
                  </div>
                  <div className="editor-scroll-wrap" onPasteCapture={event => {
                    const image = Array.from(event.clipboardData.files).find(file => file.type.startsWith('image/'));
                    if (image) { event.preventDefault(); event.stopPropagation(); void insertImage(image); }
                  }}>
                    <EditorPane live={live}
                      value={doc.content}
                      onChange={handleContentChange}
                      editorRef={editorRef}
                      theme={theme}
                      onCursorChange={handleCursorChange}
                      onFocus={handleEditorFocus}
                    />
                  </div>
                </section>
              )}

              {mode === 'split' && (
                <div
                  className="split-resizer"
                  role="separator"
                  aria-label="调整编辑与预览宽度"
                  aria-valuenow={Math.round(editorRatio)}
                  tabIndex={0}
                  onPointerDown={startResize}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft') setEditorRatio((ratio) => Math.max(30, ratio - 3));
                    if (event.key === 'ArrowRight') setEditorRatio((ratio) => Math.min(70, ratio + 3));
                  }}
                ><span /></div>
              )}

              {mode !== 'edit' && (
                <section className="preview-pane" aria-label="Markdown 预览">
                  <div className="pane-header">
                    <span><BookOpen size={13} />实时预览</span>
                    <span className="render-status"><i />{settledContent === doc.content ? '已更新' : '渲染中'}</span>
                    <button type="button" className="pane-expand" onClick={() => setMode('preview')} title="阅读模式" aria-label="阅读模式"><Maximize2 size={13} /></button>
                  </div>
                  <div className="preview-scroll" ref={previewRef}>
                    <article className="markdown-body">
                      <MarkdownPreview path={doc.path} content={settledContent} onToggleTask={handleToggleTask} />
                    </article>
                  </div>
                </section>
              )}
            </div>

            <Statusbar fontSize={fontSize} onFontSize={size => {
              setFontSize(size);
              safeSet('inkdown.font-size', String(size));
            }}
              relativePath={relativePath}
              docPath={doc.path}
              words={words}
              minutes={minutes}
              cursor={cursor}
              saveStatus={saveStatus}
              dirty={dirty}
              workspaceLoading={workspaceLoading}
            />
          </>
        ) : (
          <Landing
            recents={recents}
            desktopMode={isDesktop}
            theme={theme}
            sidebarVisible={sidebarVisible}
            onToggleSidebar={toggleSidebar}
            onToggleTheme={toggleTheme}
            onOpenFolder={() => { void openFolderDialog(); }}
            onOpenFile={() => { void openFilesDialog(); }}
            onCreate={() => { void createNew(); }}
            onOpenRecent={openRecent}
          />
        )}
        {booting && (
          <div className="boot-overlay">
            <div className="boot-mark" aria-hidden="true"><span>i</span><i /></div>
            <span>正在打开工作区…</span>
          </div>
        )}
      </section>

      {shortcutsOpen && <ShortcutsModal onClose={() => setShortcutsOpen(false)} />}

      {deleteOpen && (
        <Modal
          title={doc?.path ? '把文件移到废纸篓？' : '丢弃这篇草稿？'}
          description={doc?.path ? '文件会移到系统废纸篓，可以随时恢复。' : '草稿尚未保存到磁盘，丢弃后无法恢复。'}
          onClose={() => setDeleteOpen(false)}
          className="delete-modal"
        >
          <div className="delete-document-preview">
            <FileText size={19} />
            <div><strong>{doc?.title ?? '未命名文档'}</strong><span>{words} 字 · {lineCount} 行</span></div>
          </div>
          <div className="delete-warning">
            <AlertTriangle size={15} />
            {doc?.path ? doc.path : '这是一篇尚未保存的草稿。'}
          </div>
          <div className="modal-actions">
            <button type="button" className="button-secondary" onClick={() => setDeleteOpen(false)}>取消</button>
            <button type="button" className="button-danger" onClick={() => { void confirmDelete(); }}>
              <Trash2 size={15} />{doc?.path ? '移到废纸篓' : '丢弃草稿'}
            </button>
          </div>
        </Modal>
      )}

      {draftPromptOpen && (
        <Modal
          title="保存这篇草稿？"
          description="当前文档还没有保存到磁盘。继续操作前，请选择如何处理。"
          onClose={() => { void resolveDraftPrompt('cancel'); }}
          className="draft-modal"
        >
          <div className="delete-warning"><AlertTriangle size={15} />未保存的草稿可能会丢失。</div>
          <div className="modal-actions draft-actions">
            <button type="button" className="button-secondary" onClick={() => { void resolveDraftPrompt('cancel'); }}>取消</button>
            <button type="button" className="button-secondary danger-text" onClick={() => { void resolveDraftPrompt('discard'); }}>不保存</button>
            <button type="button" className="button-primary" onClick={() => { void resolveDraftPrompt('save'); }}>保存…</button>
          </div>
        </Modal>
      )}

      {dragging && (
        <div className="drop-overlay">
          <div className="drop-card">
            <UploadCloud size={30} />
            <strong>松开以打开</strong>
            <span>Markdown 文件或整个文件夹</span>
          </div>
        </div>
      )}

      <div className={`toast ${toast ? 'visible' : ''}`} role="status" aria-live="polite">
        {toast ? <CheckCircle2 size={17} /> : <Check size={17} />}
        <span>{toast}</span>
      </div>
    </div>
  );
}
