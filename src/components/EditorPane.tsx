import { liveMarkdown } from '../lib/liveMarkdown';
import { memo, useCallback, useMemo } from 'react';
import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { LanguageDescription, LanguageSupport, StreamLanguage, type Language } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';
import type { RefObject } from 'react';

import { javascript, json, typescript } from '@codemirror/legacy-modes/mode/javascript';
import { c, cpp, csharp, java } from '@codemirror/legacy-modes/mode/clike';
import { python } from '@codemirror/legacy-modes/mode/python';
import { rust } from '@codemirror/legacy-modes/mode/rust';
import { go } from '@codemirror/legacy-modes/mode/go';
import { css } from '@codemirror/legacy-modes/mode/css';
import { html, xml } from '@codemirror/legacy-modes/mode/xml';
import { yaml } from '@codemirror/legacy-modes/mode/yaml';
import { shell } from '@codemirror/legacy-modes/mode/shell';
import { standardSQL as sql } from '@codemirror/legacy-modes/mode/sql';
import { toml } from '@codemirror/legacy-modes/mode/toml';

interface EditorPaneProps {
  live: boolean;
  value: string;
  onChange: (value: string) => void;
  editorRef: RefObject<ReactCodeMirrorRef | null>;
  theme: 'light' | 'dark';
  onCursorChange: (line: number, column: number) => void;
  onFocus: () => void;
}

// Statically registered languages: keeps fenced-code highlighting instant while
// avoiding the ~130 lazy chunks pulled in by `@codemirror/language-data`.
const describe = (name: string, language: Language, alias: string[] = []) =>
  LanguageDescription.of({
    name,
    alias,
    load: async () => new LanguageSupport(language),
  });

const codeLanguages = [
  describe('JavaScript', StreamLanguage.define(javascript), ['js', 'jsx', 'mjs', 'node']),
  describe('TypeScript', StreamLanguage.define(typescript), ['ts', 'tsx']),
  describe('JSON', StreamLanguage.define(json)),
  describe('Python', StreamLanguage.define(python), ['py']),
  describe('Rust', StreamLanguage.define(rust), ['rs']),
  describe('Go', StreamLanguage.define(go), ['golang']),
  describe('Java', StreamLanguage.define(java)),
  describe('C', StreamLanguage.define(c)),
  describe('C++', StreamLanguage.define(cpp), ['cpp']),
  describe('C#', StreamLanguage.define(csharp), ['cs', 'csharp']),
  describe('CSS', StreamLanguage.define(css)),
  describe('HTML', StreamLanguage.define(html)),
  describe('XML', StreamLanguage.define(xml)),
  describe('YAML', StreamLanguage.define(yaml), ['yml']),
  describe('TOML', StreamLanguage.define(toml)),
  describe('Bash', StreamLanguage.define(shell), ['sh', 'shell', 'zsh']),
  describe('SQL', StreamLanguage.define(sql)),
];

// A module-level constant: `@uiw/react-codemirror` reconfigures the whole
// editor via `StateEffect.reconfigure` whenever prop identities change, so an
// inline object here would rebuild CodeMirror on every parent re-render.
const basicSetup = {
  lineNumbers: false,
  foldGutter: false,
  highlightActiveLineGutter: false,
  highlightActiveLine: false,
  highlightSelectionMatches: true,
  bracketMatching: true,
  closeBrackets: true,
  autocompletion: true,
  searchKeymap: true,
  historyKeymap: true,
} as const;

const editorTheme = EditorView.theme;

function EditorPaneImpl({ live, value, onChange, editorRef, theme, onCursorChange, onFocus }: EditorPaneProps) {
  const extensions = useMemo(() => [
    markdown({ base: markdownLanguage, codeLanguages, addKeymap: true }),
    EditorView.lineWrapping,
    ...(live ? [liveMarkdown] : []),
    editorTheme({
      '&': { height: '100%', fontSize: 'var(--body-size, 17px)', backgroundColor: 'transparent' },
      '.cm-scroller': { fontFamily: 'var(--font-editor)', lineHeight: '1.85', padding: '30px 0 160px' },
      '.cm-content': { maxWidth: '820px', margin: '0 auto', padding: '0 42px', caretColor: 'var(--accent)' },
      '.cm-line': { padding: '0' },
      '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
      '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--selection) !important' },
      '.cm-selectionMatch': { backgroundColor: 'var(--selection)' },
      '.cm-gutters': { display: 'none' },
      '.cm-activeLine': { backgroundColor: 'transparent' },
      '.cm-panels': { backgroundColor: 'var(--surface)', color: 'var(--text)', borderColor: 'var(--border)' },
      '.cm-panels.cm-panels-top': { borderBottom: '1px solid var(--border)' },
      '.cm-search': { padding: '10px 16px', fontSize: '15px' },
      '.cm-search input, .cm-search button': { fontFamily: 'var(--font-ui)' },
      '.cm-search input': { background: 'var(--background)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: '5px', padding: '4px 7px' },
      '.cm-search button': { background: 'var(--surface-hover)', color: 'var(--text)', border: '1px solid var(--border)', borderRadius: '5px', backgroundImage: 'none' },
      '.cm-tooltip': { backgroundColor: 'var(--surface)', border: '1px solid var(--border)', borderRadius: '8px' },
    }, { dark: theme === 'dark' }),
  ], [theme, live]);

  // Same identity across renders: otherwise the editor reconfigures on every
  // parent re-render (including every cursor move).
  const handleUpdate = useCallback((update: ViewUpdate) => {
    if (update.selectionSet || update.docChanged) {
      const head = update.state.selection.main.head;
      const line = update.state.doc.lineAt(head);
      onCursorChange(line.number, head - line.from + 1);
    }
  }, [onCursorChange]);

  return (
    <CodeMirror
      ref={editorRef}
      value={value}
      onChange={onChange}
      onUpdate={handleUpdate}
      onFocus={onFocus}
      extensions={extensions}
      theme={theme}
      placeholder="写下你的想法…"
      basicSetup={basicSetup}
      aria-label="Markdown 编辑器"
    />
  );
}

export const EditorPane = memo(EditorPaneImpl);
