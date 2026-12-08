import { syntaxTree } from '@codemirror/language';
import type { EditorState, Extension } from '@codemirror/state';
import { EditorView } from '@codemirror/view';

/** Returns the URL of the inline link or autolink covering `pos`, if any. */
function linkTarget(state: EditorState, pos: number): string | null {
  let node = syntaxTree(state).resolveInner(pos, 1);
  for (;;) {
    if (node.name === 'Link' || node.name === 'Autolink') {
      const url = node.getChild('URL');
      return url ? state.sliceDoc(url.from, url.to) : null;
    }
    const parent = node.parent;
    if (!parent) return null;
    node = parent;
  }
}

/** Cmd/Ctrl+click on a Markdown link opens it; plain clicks keep moving the caret. */
export function linkOpener(open: (href: string) => void): Extension {
  return EditorView.domEventHandlers({
    click(event, view) {
      if (!event.metaKey && !event.ctrlKey) return false;
      const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
      if (pos === null) return false;
      const href = linkTarget(view.state, pos);
      if (href === null) return false;
      open(href);
      return true;
    },
  });
}
