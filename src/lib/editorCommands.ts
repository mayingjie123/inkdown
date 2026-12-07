import { redo, undo } from '@codemirror/commands';
import { openSearchPanel } from '@codemirror/search';
import type { EditorView } from '@codemirror/view';

export type EditorAction =
  | 'bold' | 'italic' | 'strikethrough' | 'inlineCode'
  | 'heading1' | 'heading2' | 'heading3'
  | 'quote' | 'bulletList' | 'orderedList' | 'taskList'
  | 'link' | 'image' | 'codeBlock' | 'table' | 'divider'
  | 'undo' | 'redo' | 'search';

function toggleWrap(view: EditorView, marker: string, placeholder: string): boolean {
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);
  const value = selected || placeholder;
  let changes;
  let selection;

  if (selected.startsWith(marker) && selected.endsWith(marker) && selected.length >= marker.length * 2) {
    changes = { from, to, insert: selected.slice(marker.length, -marker.length) };
    selection = { anchor: from, head: to - marker.length * 2 };
  } else if (
    from >= marker.length &&
    view.state.sliceDoc(from - marker.length, from) === marker &&
    view.state.sliceDoc(to, to + marker.length) === marker
  ) {
    changes = [
      { from: to, to: to + marker.length, insert: '' },
      { from: from - marker.length, to: from, insert: '' },
    ];
    selection = { anchor: from - marker.length, head: to - marker.length };
  } else {
    changes = { from, to, insert: `${marker}${value}${marker}` };
    selection = { anchor: from + marker.length, head: from + marker.length + value.length };
  }

  view.dispatch({ changes, selection, scrollIntoView: true });
  view.focus();
  return true;
}

function toggleLines(
  view: EditorView,
  pattern: RegExp,
  prefix: string | ((index: number) => string),
): boolean {
  const { from, to } = view.state.selection.main;
  const start = view.state.doc.lineAt(from).number;
  let end = view.state.doc.lineAt(to).number;
  if (to > from && view.state.doc.lineAt(to).from === to && end > start) end -= 1;
  const lines = Array.from({ length: end - start + 1 }, (_, index) => view.state.doc.line(start + index));
  const allMarked = lines.every((line) => pattern.test(line.text));
  const changes = lines.map((line, index) => {
    if (allMarked) {
      const match = line.text.match(pattern);
      return { from: line.from, to: line.from + (match?.[0].length ?? 0), insert: '' };
    }
    const cleaned = line.text.replace(pattern, '');
    const insertion = typeof prefix === 'function' ? prefix(index) : prefix;
    return { from: line.from, to: line.to, insert: `${insertion}${cleaned}` };
  });
  view.dispatch({ changes, scrollIntoView: true });
  view.focus();
  return true;
}

function insertBlock(view: EditorView, block: string, selectionOffset = 0): boolean {
  const { from, to } = view.state.selection.main;
  const line = view.state.doc.lineAt(from);
  const before = line.from === 0 || view.state.sliceDoc(Math.max(0, line.from - 2), line.from) === '\n\n' ? '' : '\n';
  const insert = `${before}${block}`;
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + before.length + selectionOffset },
    scrollIntoView: true,
  });
  view.focus();
  return true;
}

export function runEditorAction(view: EditorView, action: EditorAction): boolean {
  switch (action) {
    case 'bold': return toggleWrap(view, '**', '加粗文字');
    case 'italic': return toggleWrap(view, '*', '斜体文字');
    case 'strikethrough': return toggleWrap(view, '~~', '删除线文字');
    case 'inlineCode': return toggleWrap(view, '`', '代码');
    case 'heading1': return toggleLines(view, /^#{1,6}\s+/, '# ');
    case 'heading2': return toggleLines(view, /^#{1,6}\s+/, '## ');
    case 'heading3': return toggleLines(view, /^#{1,6}\s+/, '### ');
    case 'quote': return toggleLines(view, /^>\s?/, '> ');
    case 'bulletList': return toggleLines(view, /^\s*[-*+]\s+/, '- ');
    case 'orderedList': return toggleLines(view, /^\s*\d+\.\s+/, (index) => `${index + 1}. `);
    case 'taskList': return toggleLines(view, /^\s*[-*+]\s+\[[ xX]\]\s+/, '- [ ] ');
    case 'link': {
      const { from, to } = view.state.selection.main;
      const selected = view.state.sliceDoc(from, to) || '链接文字';
      view.dispatch({
        changes: { from, to, insert: `[${selected}](https://)` },
        selection: { anchor: from + selected.length + 3, head: from + selected.length + 11 },
        scrollIntoView: true,
      });
      view.focus();
      return true;
    }
    case 'image': return insertBlock(view, '![图片描述](https://)', 2);
    case 'codeBlock': return insertBlock(view, '```ts\n// 在这里输入代码\n```\n', 6);
    case 'table': return insertBlock(view, '| 标题 | 标题 |\n| --- | --- |\n| 内容 | 内容 |\n', 2);
    case 'divider': return insertBlock(view, '\n---\n');
    case 'undo': return undo(view);
    case 'redo': return redo(view);
    case 'search': return openSearchPanel(view);
    default: return false;
  }
}
