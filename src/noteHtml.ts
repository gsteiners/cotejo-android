// The HTML of the notes of Zotero: what of it is shown, what the editor here can change, and when two notes say the same. It has no database or network.
//
// It does as `services/note_html.py` of Cotejo, and a change to one goes to the other: a note that one of them can change and the other cannot, or
// that is the same to only one of them, would be lost or asked about for nothing. The one difference is who reads the HTML: here it is the browser,
// in a document apart, where nothing of it runs or is asked for. What comes out has only what is in the lists below, so nothing in a note can run here.
import { tr } from './lang';

/** Of the editor of Zotero: the one it gives to notes with nothing newer. */
const SCHEMA = 9;
/** What Python takes for a space. */
const SPACE = '\\t\\n\\v\\f\\r\\x85 \\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000';
const LINKS = new RegExp(`^(?:(?:https?|zotero|obsidian)://[^${SPACE}]+|mailto:[^${SPACE}]+)$`, 'i');
const HEADINGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const GROUPS = new Set(['div', 'body', 'html', 'section', 'article', 'main', 'header', 'footer', 'address', 'dl', 'dt', 'dd', 'figure', 'figcaption']);
const TABLE = new Set(['table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th']);
const BLOCKS = new Set(['p', 'blockquote', 'ul', 'ol', 'li', 'hr', 'pre', ...HEADINGS, ...GROUPS, ...TABLE]);
const DROPPED = new Set(['script', 'style', 'head', 'title', 'template', 'iframe', 'object', 'svg', 'noscript', 'textarea', 'select', 'button', 'audio', 'video']);
const SIMPLE: Record<string, string> = { b: 'strong', strong: 'strong', i: 'em', em: 'em', cite: 'em', u: 'u', s: 's', strike: 's', del: 's', sub: 'sub', sup: 'sup', code: 'code' };
/** From the outside in. */
const MARKS = ['a', 'strong', 'em', 'u', 's', 'sub', 'sup', 'color', 'background-color', 'code'];
/** Attributes that say nothing of what is written. */
const IDLE = new Set(['class', 'rel', 'target', 'xmlns', 'data-schema-version', 'data-citation-items']);

type Marks = Record<string, string>;
type Run = [text: string, marks: Marks];
interface Tag { tag: string; attrs: [name: string, value: string][]; inside: Piece[] }
type Piece = Tag | string;
/** `whole` is that the editor here knows all there was in it. One that is not is only to be seen: changing it here would lose the rest. */
export interface Clean { html: string; whole: boolean }

const isText = (p: Piece) => typeof p === 'string';
const strip = (text: string) => text.replace(new RegExp(`^[${SPACE}]+|[${SPACE}]+$`, 'g'), '');
const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const quoted = (text: string) => escaped(text).replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

const inside = (node: Node): Piece[] => [...node.childNodes].flatMap((n): Piece[] => {
  if (n.nodeType === Node.TEXT_NODE) return [n.nodeValue!];
  if (n.nodeType !== Node.ELEMENT_NODE) return [];
  const { localName, attributes } = n as Element;
  return [{ tag: localName, attrs: [...attributes].map((a) => [a.name, a.value]), inside: inside(n) }];
});
/** Read by the browser as it reads any page, but in one that is not shown: scripts do not run there, and pictures are not asked for. */
function treeOf(html: string): Piece[] {
  const { documentElement, head, body } = new DOMParser().parseFromString(`<!doctype html>${html.normalize('NFC').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')}`, 'text/html');
  const attrs = [documentElement, body].flatMap((e) => [...e.attributes].map((a): [string, string] => [a.name, a.value]));
  // What the browser puts in the head, as a script at the beginning, is of the note too.
  return [{ tag: 'body', attrs, inside: [...inside(head), ...inside(body)] }];
}

/** A colour as the browser says it, whichever way it was written; empty when it is not one of these ways. */
function colorOf(value: string): string {
  let parts: number[], alpha = 1;
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(value)?.[1];
  const said = /^rgba?\(([0-9]{1,3}), ?([0-9]{1,3}), ?([0-9]{1,3})(?:, ?([0-9.]{1,8}))?\)$/.exec(value);
  if (hex) {
    const digits = hex.length > 4 ? hex : [...hex].map((c) => c + c).join('');
    parts = digits.match(/../g)!.map((d) => parseInt(d, 16));
    if (parts.length === 4) alpha = parts[3] / 255;
  } else if (said) {
    parts = said.slice(1, 4).map(Number);
    if (said[4] && /^[0-9]*\.?[0-9]+$/.test(said[4])) alpha = Number(said[4]);
  } else return '';
  const rgb = parts.slice(0, 3).join(', ');
  return alpha >= 1 ? `rgb(${rgb})` : `rgba(${rgb}, ${Number(alpha.toFixed(2))})`;
}

const hasBlock = (p: Piece): boolean => !isText(p) && !DROPPED.has((p as Tag).tag) && (BLOCKS.has((p as Tag).tag) || (p as Tag).inside.some(hasBlock));
const textIn = (p: Piece): string => (typeof p === 'string' ? p : p.tag === 'br' ? '\n' : DROPPED.has(p.tag) ? '' : p.inside.map(textIn).join(''));
/** These, inside another, without going into those that were found. */
const allIn = (t: Tag, tags: string[]): Tag[] => t.inside.flatMap((p) => (typeof p === 'string' ? [] : tags.includes(p.tag) ? [p] : allIn(p, tags)));

class Writer {
  whole = true;
  constructor(readonly show: boolean) {}

  // ------------------------------------------------------------------------- the text

  private styled(style: string): Marks {
    const marks: Marks = {};
    for (const part of style.toLowerCase().split(';')) {
      if (!strip(part)) continue;
      const at = part.indexOf(':');
      const [name, value] = (at < 0 ? [part, ''] : [part.slice(0, at), part.slice(at + 1)]).map(strip);
      const color = name === 'color' || name === 'background-color' ? colorOf(value) : '';
      if (name === 'font-weight' && /^(?:bold(?:er)?|[5-9][0-9][0-9])$/.test(value)) marks.strong = '';
      else if (name === 'font-style' && value === 'italic') marks.em = '';
      else if ((name === 'text-decoration' || name === 'text-decoration-line') && (value === 'underline' || value === 'line-through')) marks[value === 'underline' ? 'u' : 's'] = '';
      else if (color) marks[name] = color;
      else this.whole = false;
    }
    return marks;
  }

  /** The text of something in a line, in pieces with the marks of each. A break is `\n`, which no text has by then. */
  private runs(piece: Piece, marks: Marks): Run[] {
    if (typeof piece === 'string') return [[piece.replace(/[ \t\r\n\f\v\xa0]{2,}|[ \t\r\n\f\v]/g, ' '), marks]];
    const { tag } = piece;
    if (tag === 'br') return [['\n', marks]];
    if (tag === 'img') { this.whole = false; return [[tr`[imagem]`, marks]]; }
    if (DROPPED.has(tag)) { this.whole = false; return []; }
    const attrs = new Map(piece.attrs.filter(([k, v]) => !IDLE.has(k) && v));
    const taken = (name: string) => { const value = attrs.get(name) ?? ''; attrs.delete(name); return value; };
    const style = taken('style');
    if (tag === 'a') {
      const address = strip(taken('href'));
      taken('title');
      if (LINKS.test(address)) marks = { ...marks, a: address }; else this.whole = false;
    } else if (Object.hasOwn(SIMPLE, tag)) marks = { ...marks, [SIMPLE[tag]]: '' };
    else if (tag !== 'span' || !style) this.whole = false; // what Zotero makes of a citation, of a highlight or of a formula is a span too
    if (attrs.size) this.whole = false;
    const all = { ...marks, ...this.styled(style) };
    return piece.inside.flatMap((p) => this.runs(p, all));
  }

  private marked(runs: Run[], order = 0): string {
    if (order === MARKS.length) return runs.map(([text]) => (text === '\n' ? '<br>' : escaped(text))).join('');
    const mark = MARKS[order];
    let written = '';
    for (let from = 0, to = 0; from < runs.length; from = to) {
      const value = runs[from][1][mark];
      while (to < runs.length && runs[to][1][mark] === value) to++;
      const within = this.marked(runs.slice(from, to), order + 1);
      written += value === undefined ? within : mark === 'a' ? `<a href="${quoted(value)}">${within}</a>` : value ? `<span style="${mark}: ${value}">${within}</span>` : `<${mark}>${within}</${mark}>`;
    }
    return written;
  }

  /** What is in a line, with one space where there were many, and none at its ends. */
  private line(pieces: Piece[]): string {
    const runs: Run[] = [];
    const trim = () => {
      while (runs.length && runs.at(-1)![0] !== '\n') {
        const [text, marks] = runs.pop()!;
        const left = text.replace(/ +$/, '');
        if (left) { runs.push([left, marks]); return; }
      }
    };
    for (const [said, marks] of pieces.flatMap((p) => this.runs(p, {}))) {
      const last = runs.at(-1)?.[0];
      const text = said !== '\n' && (last === undefined || last === '\n' || last.endsWith(' ')) ? said.replace(/^ +/, '') : said;
      if (text === '\n') trim();
      if (text) runs.push([text, marks]);
    }
    trim();
    return this.marked(runs);
  }

  // ------------------------------------------------------------------------- the blocks

  /** An attribute the editor here does not keep, as the one that centres a paragraph. */
  private checked(t: Tag, ...known: string[]) {
    if (t.attrs.some(([k, v]) => v && !IDLE.has(k) && !known.includes(k) && !(k === 'dir' && v === 'ltr'))) this.whole = false;
  }

  blocks(pieces: Piece[]): string[] {
    const found: string[] = [];
    let loose: Piece[] = [];
    const gather = () => {
      const line = this.line(loose);
      if (line) found.push(`<p>${line}</p>`);
      loose = [];
    };
    for (const p of pieces) {
      // An old note may have a paragraph inside a mark. The mark is lost, and the paragraph is not.
      if (typeof p === 'string' || !hasBlock(p)) { loose.push(p); continue; }
      gather();
      found.push(...this.block(p));
    }
    gather();
    return found;
  }

  private block(t: Tag): string[] {
    const { tag } = t;
    if (tag === 'hr') return ['<hr>'];
    if (HEADINGS.has(tag) || tag === 'p') {
      if (t.inside.some(hasBlock)) { this.whole = false; return this.blocks(t.inside); }
      this.checked(t);
      return [`<${tag}>${this.line(t.inside)}</${tag}>`];
    }
    if (tag === 'blockquote') {
      this.checked(t);
      return [`<blockquote>${this.blocks(t.inside).join('') || '<p></p>'}</blockquote>`];
    }
    if (tag === 'ul' || tag === 'ol') {
      this.checked(t, 'start');
      const items = t.inside.filter((p) => typeof p !== 'string' || strip(p)).map((p) => this.item(typeof p !== 'string' && p.tag === 'li' ? p : { tag: 'li', attrs: [], inside: [p] }));
      const first = (tag === 'ol' && t.attrs.find(([k]) => k === 'start')?.[1]) || '';
      const numbered = /^[0-9]{1,6}$/.test(first) && Number(first) !== 1 ? ` start="${Number(first)}"` : '';
      return items.length ? [`<${tag}${numbered}>${items.join('')}</${tag}>`] : [];
    }
    if (tag === 'li') return this.block({ tag: 'ul', attrs: [], inside: [t] });
    if (tag === 'pre' || TABLE.has(tag)) {
      this.whole = false;
      if (this.show && tag === 'pre') return [`<pre>${escaped(textIn(t))}</pre>`];
      if (this.show && tag === 'table') {
        const rows = allIn(t, ['tr']).map((row) => `<tr>${allIn(row, ['td', 'th']).map((cell) => `<${cell.tag}>${this.blocks(cell.inside).join('\n')}</${cell.tag}>`).join('')}</tr>`);
        return [`<table><tbody>${rows.join('')}</tbody></table>`];
      }
      return this.blocks(t.inside);
    }
    if (GROUPS.has(tag)) this.checked(t); else this.whole = false;
    return this.blocks(t.inside);
  }

  private item(t: Tag): string {
    this.checked(t);
    const blocks = this.blocks(t.inside);
    // Alone, the paragraph goes without its tag, as Zotero writes it.
    return `<li>${blocks.length === 1 && blocks[0].startsWith('<p>') ? blocks[0].slice(3, -4) : blocks.join('')}</li>`;
  }
}

/** A note with only what is known here. With `show`, it also has what can be seen and not changed, as tables. */
export function clean(html: string, show = false): Clean {
  const writer = new Writer(show);
  const blocks = writer.blocks(treeOf(html));
  while (blocks.at(-1) === '<p></p>') blocks.pop(); // the line where one would go on writing
  return { html: blocks.join('\n'), whole: writer.whole };
}

/** Whether two notes say the same, however each was written. What is not known here is compared as it is. */
export function same(a: string | null | undefined, b: string | null | undefined): boolean {
  if (a == null || b == null || a === b) return (a ?? null) === (b ?? null);
  const [one, other] = [clean(a), clean(b)];
  if (one.whole && other.whole) return one.html === other.html;
  const words = (html: string) => html.split(new RegExp(`[${SPACE}]+`)).filter(Boolean).join(' ');
  return one.whole === other.whole && words(a) === words(b);
}

/** A note as Zotero keeps it. */
export const wrapped = (html: string) => `<div data-schema-version="${SCHEMA}">${html}</div>`;

/** The name of a note: its first line, as Zotero does. */
export function titleOf(html: string): string {
  const { body } = new DOMParser().parseFromString(clean(html, true).html, 'text/html');
  for (const block of body.children) {
    const said = block.textContent!.replace(/\s+/g, ' ').trim();
    if (said) return said.length > 120 ? `${said.slice(0, 119)}…` : said;
  }
  return '';
}
