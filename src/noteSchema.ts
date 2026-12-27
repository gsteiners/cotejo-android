import { baseKeymap, chainCommands, exitCode, toggleMark } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { DOMOutputSpec, DOMParser, DOMSerializer, Mark, MarkSpec, Node, Schema } from 'prosemirror-model';
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list';
import { Command, EditorState, Selection, TextSelection, Transaction } from 'prosemirror-state';
import { tr } from './lang';

/**
 * What the reading note may have, and how it is read and written in HTML. It is what `clean`, in `services/note_html.py`, lets through, and
 * nothing else: what this knew and that did not would not be saved, and the other way round it would be lost here without a word.
 */

const LINKS = /^(?:(?:https?|zotero|obsidian):\/\/|mailto:)\S+$/i;
const COLOR = /^rgba?\([\d., ]+\)$/;

const simple = (tag: string, others: string[] = [], style?: string): MarkSpec => ({
  parseDOM: [...[tag, ...others].map((t) => ({ tag: t })), ...(style ? [{ style }] : [])],
  toDOM: (): DOMOutputSpec => [tag, 0],
});
const color = (style: string): MarkSpec => ({
  attrs: { color: {} },
  parseDOM: [{ style, getAttrs: (color) => COLOR.test(color) && { color } }],
  toDOM: (m): DOMOutputSpec => ['span', { style: `${style}: ${m.attrs.color}` }, 0],
});

export const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    heading: {
      group: 'block', content: 'inline*', defining: true, attrs: { level: { default: 1 } },
      parseDOM: [1, 2, 3, 4, 5, 6].map((level) => ({ tag: `h${level}`, attrs: { level } })), toDOM: (n) => [`h${n.attrs.level}`, 0],
    },
    blockquote: { group: 'block', content: 'block+', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    bullet_list: { group: 'block', content: 'list_item+', parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0] },
    ordered_list: {
      group: 'block', content: 'list_item+', attrs: { order: { default: 1 } },
      parseDOM: [{ tag: 'ol', getAttrs: (dom) => ({ order: Number(dom.getAttribute('start') ?? 1) || 1 }) }], toDOM: (n) => ['ol', n.attrs.order === 1 ? {} : { start: n.attrs.order }, 0],
    },
    list_item: { content: 'paragraph block*', defining: true, parseDOM: [{ tag: 'li' }], toDOM: () => ['li', 0] },
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    text: { group: 'inline' },
    hard_break: { group: 'inline', inline: true, selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
  },
  marks: {
    link: {
      attrs: { href: {} }, inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: (dom) => { const href = dom.getAttribute('href')!.trim(); return LINKS.test(href) && { href }; } }],
      toDOM: (m) => ['a', { href: m.attrs.href, title: m.attrs.href, rel: 'noopener noreferrer nofollow' }, 0],
    },
    strong: { ...simple('strong', ['b']), parseDOM: [{ tag: 'strong' }, { tag: 'b' }, { style: 'font-weight', getAttrs: (v) => /^(bold(er)?|[5-9]\d\d)$/.test(v) && null }] },
    em: simple('em', ['i'], 'font-style=italic'),
    underline: simple('u', [], 'text-decoration=underline'),
    strike: simple('s', ['del', 'strike'], 'text-decoration=line-through'),
    sub: simple('sub'),
    sup: simple('sup'),
    text_color: color('color'),
    background: color('background-color'),
    code: simple('code'),
  },
});
const { nodes, marks } = schema;

const inPage = (html: string) => new window.DOMParser().parseFromString(html, 'text/html').body;
export const read = (html: string): Node => DOMParser.fromSchema(schema).parse(inPage(html));
/** What is pasted comes without its colours, which are of the page it was in. */
export const pasted = new DOMParser(schema, DOMParser.fromSchema(schema).rules.filter((r) => !('style' in r) || (r.style !== 'color' && r.style !== 'background-color')));

export function write(doc: Node): string {
  const box = document.createElement('div');
  box.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
  return box.innerHTML;
}
/** Whether two texts are the same, but for the spaces, which the server puts in order. */
export const alike = (a: string, b: string) => { const [x, y] = [a, b].map((html) => write(read(html)).replace(/(?:\s|&nbsp;)+|<p><\/p>/g, '')); return x === y; };

/** A new note begins with the title of the work: the first line is the name of a note in Zotero. */
export const blank = (title: string): Node => nodes.doc.create(null, [nodes.heading.create(null, schema.text(title)), nodes.paragraph.create()]);

const breakLine: Command = chainCommands(exitCode, (state, dispatch) => { dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView()); return true; });
const keys = {
  'Mod-b': toggleMark(marks.strong), 'Mod-i': toggleMark(marks.em), 'Mod-u': toggleMark(marks.underline),
  'Mod-z': undo, 'Mod-y': redo, 'Shift-Mod-z': redo,
  Enter: splitListItem(nodes.list_item), 'Shift-Enter': breakLine, Tab: sinkListItem(nodes.list_item), 'Shift-Tab': liftListItem(nodes.list_item),
};
/** The cursor starts at the end, where one goes on writing, and after a quotation or a list, not in it. */
export const begin = (written: Node) => {
  const doc = written.lastChild?.isTextblock ? written : written.copy(written.content.addToEnd(nodes.paragraph.create()));
  return EditorState.create({ doc, selection: Selection.atEnd(doc), plugins: [history(), keymap(keys), keymap(baseKeymap)] });
};

// --------------------------------------------------------------------------- what the buttons say and do

export const blockAt = (state: EditorState) => { const n = state.selection.$from.parent; return n.type === nodes.heading ? String(n.attrs.level) : '0'; };
export const setBlock = (level: number): Command => (state, dispatch) => {
  const change = state.tr;
  // `setBlockType` of the library gives up when only part of the selection can change.
  change.setBlockType(state.selection.from, state.selection.to, level ? nodes.heading : nodes.paragraph, level ? { level } : null);
  if (!change.docChanged) return false;
  dispatch?.(change.scrollIntoView());
  return true;
};
export const isInside = (state: EditorState, name: 'blockquote' | 'bullet_list' | 'ordered_list') => {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type.name === name) return true;
  return false;
};
export const hasMark = (state: EditorState, name: 'strong' | 'em' | 'link') => {
  const { from, to, empty, $from } = state.selection;
  return empty ? !!marks[name].isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from, to, marks[name]);
};

/** The link the cursor is in, whole. */
export function linkAt(state: EditorState): { from: number; to: number; href: string } | null {
  const { $from } = state.selection;
  const { parent, parentOffset } = $from;
  const linkOf = (n?: Node | null): Mark | undefined => n?.marks.find((m) => m.type === marks.link);
  const at = parent.childAfter(parentOffset);
  const near = linkOf(at.node) ? at : parent.childBefore(parentOffset);
  const mark = linkOf(near.node);
  if (!mark) return null;
  let [first, last] = [near.index, near.index];
  while (first > 0 && mark.isInSet(parent.child(first - 1).marks)) first--;
  while (last < parent.childCount - 1 && mark.isInSet(parent.child(last + 1).marks)) last++;
  let from = $from.start();
  for (let i = 0; i < first; i++) from += parent.child(i).nodeSize;
  let to = from;
  for (let i = first; i <= last; i++) to += parent.child(i).nodeSize;
  return { from, to, href: mark.attrs.href };
}
/** Puts a link on what is selected or on the one the cursor is in, or writes the address; empty takes it off. Gives what is wrong with it. */
export function setLink(state: EditorState, written: string): { change?: Transaction; problem?: string } {
  const text = written.trim();
  const href = /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(text) ? `https://${text}` : text;
  if (href && !LINKS.test(href)) return { problem: tr`O endereço deve começar com https://, zotero://, obsidian:// ou mailto:.` };
  const { empty } = state.selection;
  const { from, to } = empty ? linkAt(state) ?? state.selection : state.selection;
  const change = state.tr;
  if (from === to) return { change: href ? change.replaceSelectionWith(schema.text(href, [marks.link.create({ href })]), false) : change };
  change.removeMark(from, to, marks.link);
  return { change: href ? change.addMark(from, to, marks.link.create({ href })) : change };
}

// --------------------------------------------------------------------------- a highlight brought to the note

export interface Brought { text: string; said: string; href: string }
/** From there on ABNT sets a quotation apart, without quotation marks: `LONG`, in `excerpts.py`. */
const LONG = 240;

/** Puts a passage, with its reference, where the cursor is, and the cursor in the line after it. Nothing that was written is taken away. */
export function bring(state: EditorState, { text, said, href }: Brought): Transaction {
  const reference = schema.text(said, [marks.link.create({ href })]);
  const words = text.replace(/\s+/g, ' ').trim();
  const quote = nodes.blockquote.create(null, nodes.paragraph.create(null, words ? [schema.text(words.length > LONG ? `${words} ` : `“${words}” `), reference] : [reference]));
  const { $to } = state.selection;
  const change = state.tr;
  let depth = $to.depth;
  for (let d = 1; d < $to.depth; d++) if ($to.node(d).type === nodes.blockquote) { depth = d; break; } // after another quotation, and not inside it
  let from: number, to: number;
  if (depth && depth === $to.depth && $to.parent.type === nodes.paragraph && !$to.parent.content.size && $to.node(-1).type !== nodes.list_item) [from, to] = [$to.before(), $to.after()];
  else {
    if (!depth) from = $to.pos;
    else if (depth < $to.depth || $to.parentOffset === $to.parent.content.size) from = $to.after(depth);
    else if (!$to.parentOffset) from = $to.before(depth);
    else { change.split($to.pos); from = $to.pos + 1; }
    to = from;
  }
  const next = change.doc.resolve(to).nodeAfter;
  const free = next?.type === nodes.paragraph && !next.content.size;
  change.replaceWith(from, to, free ? [quote] : [quote, nodes.paragraph.create()]);
  return change.setSelection(TextSelection.create(change.doc, from + quote.nodeSize + 1)).scrollIntoView();
}
