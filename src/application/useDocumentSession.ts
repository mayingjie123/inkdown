import { useCallback, useRef, useState } from 'react';
import { BLANK_DOCUMENT, type DocumentFile, type RecentDocument } from '../domain/document';
import { isMarkdownFile, resolveLink } from '../domain/link';
import { desktop } from '../infrastructure/desktop';
import { downloadMarkdown } from '../infrastructure/download';

interface Options {
  remember: (document: DocumentFile) => void;
  requestBrowserFile: () => void;
}

/**
 * Application layer: owns the current document, its dirty state, and the
 * open/save/new use cases. Persistence details live in infrastructure.
 */
export function useDocumentSession({ remember, requestBrowserFile }: Options) {
  const [file, setFile] = useState<DocumentFile>(BLANK_DOCUMENT);
  const [content, setContent] = useState('');
  const [generation, setGeneration] = useState(0);
  const busy = useRef(false);
  // Browser mode keeps picked files around so recents can be reopened.
  const uploads = useRef(new Map<string, File>());

  const dirty = content !== file.content;

  const withLock = useCallback(async (task: () => Promise<void> | void) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await task();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error));
    } finally {
      busy.current = false;
    }
  }, []);

  const load = useCallback((next: DocumentFile) => {
    if (next !== BLANK_DOCUMENT) remember(next);
    setFile(next);
    setContent(next.content);
    setGeneration((value) => value + 1);
  }, [remember]);

  const save = useCallback(() => withLock(async () => {
    if (desktop && file.path) {
      const written = await desktop.writeFile(file.path, content, file.content);
      if (!written) throw new Error('保存失败。请检查文件是否已被修改，或选择另存为。');
      const next = { ...file, content };
      setFile(next);
      remember(next);
      return;
    }
    if (desktop) {
      const saved = await desktop.saveAs({ defaultName: file.name, content });
      if (!saved) return;
      const next = { name: saved.name, path: saved.path, content };
      setFile(next);
      remember(next);
      return;
    }
    downloadMarkdown(file.name, content);
    setFile({ ...file, content });
  }), [content, file, remember, withLock]);

  const saveAs = useCallback(() => withLock(async () => {
    if (!desktop) return;
    const saved = await desktop.saveAs({ defaultName: file.name, content });
    if (!saved) return;
    const next = { name: saved.name, path: saved.path, content };
    setFile(next);
    remember(next);
  }), [content, file.name, remember, withLock]);

  const openDocument = useCallback((path?: string, upload?: File) => withLock(async () => {
    if (!desktop && !upload) {
      requestBrowserFile();
      return;
    }
    if (dirty && !window.confirm('放弃当前文档未保存的更改？')) return;
    if (upload) {
      uploads.current.set(upload.name, upload);
      load({ name: upload.name, path: '', content: await upload.text() });
      return;
    }
    const opened = path ? await desktop!.readFile(path) : (await desktop!.openFiles())[0];
    if (opened) load(opened);
  }), [dirty, load, requestBrowserFile, withLock]);

  const newDocument = useCallback(() => withLock(() => {
    if (dirty && !window.confirm('放弃当前文档未保存的更改？')) return;
    load(BLANK_DOCUMENT);
  }), [dirty, load, withLock]);

  const openRecent = useCallback((entry: RecentDocument) => {
    openDocument(entry.path, uploads.current.get(entry.name));
  }, [openDocument]);

  /** Follows a Markdown link: web links open in the browser, other documents replace this one. */
  const openLink = useCallback((href: string) => {
    const target = resolveLink(href, file.path);
    if (!target || target.kind === 'anchor') return;
    if (target.kind === 'external') {
      if (desktop) void desktop.openExternal(target.url).catch(() => {});
      else window.open(target.url, '_blank', 'noopener,noreferrer');
      return;
    }
    if (desktop && !isMarkdownFile(target.path)) {
      desktop.openPath(target.path).catch((error) => window.alert(error instanceof Error ? error.message : String(error)));
      return;
    }
    void openDocument(target.path);
  }, [file.path, openDocument]);

  return { file, content, dirty, generation, setContent, newDocument, openDocument, openRecent, openLink, save, saveAs };
}
