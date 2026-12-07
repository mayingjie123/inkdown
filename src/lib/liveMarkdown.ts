import type { Range } from '@codemirror/state';
import { syntaxTree } from '@codemirror/language';
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';

function decorate(view: EditorView) {
  const marks: Range<Decoration>[] = [];
  const state = view.state;
  const selected = state.selection.ranges.map(range => ({
    from: state.doc.lineAt(range.from).from,
    to: state.doc.lineAt(range.to).to,
  }));
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({ from, to, enter(node) {
      const parent = node.node.parent?.name;
      const hidden = ['HeaderMark', 'EmphasisMark', 'CodeMark'].includes(node.name)
        || (parent === 'Link' && ['URL', 'LinkMark'].includes(node.name));
      if (hidden && !selected.some(range => node.from <= range.to && node.to >= range.from)) {
        marks.push(Decoration.replace({}).range(node.from, node.to));
      }
      const heading = /^ATXHeading([1-6])$/.exec(node.name);
      if (heading) {
        marks.push(Decoration.line({ class: 'writing-h' + heading[1] }).range(state.doc.lineAt(node.from).from));
      }
      const style = ({ StrongEmphasis: 'strong', Emphasis: 'em', InlineCode: 'code', Link: 'link' } as Record<string, string>)[node.name];
      if (style) marks.push(Decoration.mark({ class: 'live-' + style }).range(node.from, node.to));
    } });
  }
  return Decoration.set(marks, true);
}

function selectedLinesChanged(update: ViewUpdate) {
  if (!update.selectionSet) return false;
  const previous = update.startState.selection.ranges;
  const current = update.state.selection.ranges;
  const doc = update.state.doc;
  return previous.length !== current.length || current.some((range, i) =>
    doc.lineAt(previous[i].from).number !== doc.lineAt(range.from).number ||
    doc.lineAt(previous[i].to).number !== doc.lineAt(range.to).number);
}

export const liveMarkdown = ViewPlugin.fromClass(class {
  decorations;
  constructor(view: EditorView) { this.decorations = decorate(view); }
  update(update: ViewUpdate) {
    if (update.docChanged || selectedLinesChanged(update) || update.viewportChanged ||
        syntaxTree(update.startState) !== syntaxTree(update.state)) {
      this.decorations = decorate(update.view);
    }
  }
}, { decorations: plugin => plugin.decorations });
