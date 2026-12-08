import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { EditorView } from '@codemirror/view';
import { useDocumentSession } from './application/useDocumentSession';
import { useRecentDocuments } from './application/useRecentDocuments';
import { useTheme } from './application/useTheme';
import { extractHeadings, matchesHeadingId, toggleTaskAtLine, type Heading } from './domain/markdown';
import type { RecentDocument } from './domain/document';
import { resolveLink } from './domain/link';
import { desktop } from './infrastructure/desktop';
import { DocumentHeader } from './ui/DocumentHeader';
import { EditorPane } from './ui/EditorPane';
import { MarkdownPreview } from './ui/MarkdownPreview';
import { OutlinePanel } from './ui/OutlinePanel';
import { RecentDocumentsPanel } from './ui/RecentDocumentsPanel';

type Panel = 'recent' | 'outline' | null;

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const { recents, remember } = useRecentDocuments();

  const fileInput = useRef<HTMLInputElement>(null);
  const requestBrowserFile = useCallback(() => fileInput.current?.click(), []);
  const session = useDocumentSession({ remember, requestBrowserFile });

  const headings = useMemo(() => extractHeadings(session.content), [session.content]);
  const [panel, setPanel] = useState<Panel>(null);
  const [preview, setPreview] = useState(false);
  const editor = useRef<ReactCodeMirrorRef>(null);

  // Every load (new/open/recent) resets the side panels and returns to editing.
  useEffect(() => {
    setPanel(null);
    setPreview(false);
  }, [session.generation]);

  const revealInFinder = () => {
    if (desktop && session.file.path) void desktop.showInFolder(session.file.path);
  };

  // Native menu actions are routed through a ref so subscriptions stay stable.
  const menuActions = useRef<Record<string, () => void>>({});
  menuActions.current = {
    'file:new': () => { void session.newDocument(); },
    'file:open': () => { void session.openDocument(); },
    'file:save': () => { void session.save(); },
    'file:save-as': () => { void session.saveAs(); },
    'file:show-in-folder': revealInFinder,
  };
  useEffect(() => {
    if (!desktop) return;
    return desktop.onMenuAction((action) => menuActions.current[action]?.());
  }, []);

  const openDocumentRef = useRef(session.openDocument);
  openDocumentRef.current = session.openDocument;
  useEffect(() => {
    if (!desktop) return;
    return desktop.onOpenPaths((paths) => {
      if (paths[0]) void openDocumentRef.current(paths[0]);
    });
  }, []);

  // Warn before closing with unsaved changes.
  const dirtyRef = useRef(session.dirty);
  dirtyRef.current = session.dirty;
  useEffect(() => {
    const guard = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, []);

  const handleFilePicked = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    event.target.value = '';
    if (selected) void session.openDocument(undefined, selected);
  };

  const jumpToLine = (line: number) => {
    if (preview) {
      document.querySelector(`.markdown-body [data-line="${line + 1}"]`)?.scrollIntoView({ block: 'start' });
      return;
    }
    const view = editor.current?.view;
    if (!view) return;
    // Park the heading below the top edge so its section body is visible, not just the heading line.
    const anchor = view.state.doc.line(line + 1).from;
    const yMargin = Math.min(Math.round(view.scrollDOM.clientHeight * 0.15), 120);
    view.dispatch({ selection: { anchor }, effects: EditorView.scrollIntoView(anchor, { y: 'start', yMargin }) });
    view.focus();
  };

  const handleHeadingSelect = (heading: Heading) => {
    setPanel(null);
    jumpToLine(heading.line);
  };

  // `#anchor` links stay inside the document; everything else is routed by the session.
  const handleOpenLink = (href: string) => {
    const target = resolveLink(href, session.file.path);
    if (target?.kind !== 'anchor') {
      void session.openLink(href);
      return;
    }
    if (preview) {
      const heading = Array.from(document.querySelectorAll<HTMLElement>('.markdown-body :is(h1,h2,h3,h4,h5,h6)'))
        .find((element) => matchesHeadingId(element.id, target.id));
      heading?.scrollIntoView({ block: 'start' });
      return;
    }
    const heading = headings.find((item) => matchesHeadingId(item.id, target.id));
    if (heading) jumpToLine(heading.line);
  };

  return (
    <main className="single-document">
      <DocumentHeader
        name={session.file.name}
        filePath={session.file.path}
        dirty={session.dirty}
        mode={preview ? 'preview' : 'edit'}
        theme={theme}
        onModeChange={(mode) => setPreview(mode === 'preview')}
        onNew={() => { void session.newDocument(); }}
        onOpen={() => { void session.openDocument(); }}
        onSave={() => { void session.save(); }}
        onReveal={revealInFinder}
        onToggleTheme={toggleTheme}
      />
      <input hidden ref={fileInput} type="file" accept=".md,.markdown,.txt,.mdown,.mkd" onChange={handleFilePicked} />

      <div className="panel-controls">
        <button
          type="button"
          className="recent-toggle"
          aria-controls="recent-panel"
          aria-expanded={panel === 'recent'}
          onClick={() => setPanel(panel === 'recent' ? null : 'recent')}
        >
          最近打开
        </button>
        <button
          type="button"
          aria-controls="outline-panel"
          aria-expanded={panel === 'outline'}
          onClick={() => setPanel(panel === 'outline' ? null : 'outline')}
        >
          大纲
        </button>
      </div>

      <div className="document-columns" data-panel={panel}>
        <RecentDocumentsPanel
          recents={recents}
          onOpen={(entry: RecentDocument) => { void session.openRecent(entry); }}
        />

        <div className="document-page">
          <section hidden={preview} className="editor-scroll-wrap">
            <EditorPane
              key={session.generation}
              live
              value={session.content}
              onChange={session.setContent}
              editorRef={editor}
              theme={theme}
              onOpenLink={handleOpenLink}
            />
          </section>
          {preview && (
            <section className="preview-scroll">
              <article className="markdown-body">
                <MarkdownPreview
                  path={session.file.path}
                  content={session.content}
                  onToggleTask={(line, checked) => session.setContent(value => toggleTaskAtLine(value, line, checked))}
                  onOpenLink={handleOpenLink}
                />
              </article>
            </section>
          )}
        </div>

        <OutlinePanel headings={headings} onSelect={handleHeadingSelect} />
      </div>
    </main>
  );
}
