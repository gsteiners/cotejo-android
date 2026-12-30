// Highlights, and citations, as cards for Excalidraw, in the text that it copies itself: one pastes it in a drawing of Obsidian. It does as `cards/draw.ts` of Cotejo,
// with the data as `cards`, in `excerpts.py`, gives them: a change to one goes to the other, and `cards.test.ts` compares them.
//
// A card is three boxes in a group, each with its link: the passage opens the highlight in Cotejo; the reference, with the codes, in Zotero; and the
// last one, here. All of them keep the keys in `customData`, by which Cotejo knows of which highlight or citation a card is.
import type { Book, Mark } from './book';
import { isEpub } from './book';
import { isCode, pathOf } from './codes';
import type { Crops } from './crops';
import { tr } from './lang';
import { MarkLink, inCotejo, inReader, nameOf } from './links';
import { Box, Crop, isCrop } from './marks';
import { citedAs, inZotero, insideMarks } from './notes';
import { Citation, pageLabel } from './types';

export interface Card extends MarkLink {
  /** Of a crop. */
  area: Box | null;
  text: string;
  comment: string;
  color: string;
  codes: string[];
  /** The citation, as (Silva, 2010, p. 45). */
  said: string;
  /** Of a citation: what is cited, as `Silva, Título (2010)`. */
  cites?: string;
}
/** The picture of a crop, as Excalidraw keeps it: known by its content. */
export interface Picture { id: string; dataURL: string; width: number; height: number }

/** From there on a drawing gets hard to use, and Android may refuse the copy. */
export const MOST = 60;
/** Letters that are copied with a picture. Android refuses what is close to 1 MB, also counting what other programs are passing at that moment. */
export const LONGEST_COPY = 500_000;
/** What a picture has in Cotejo, in pixels across, and those that are tried here until one fits in a copy. */
const PIXELS = 820;
const WIDTHS = [600, 450, 300];
const PATIENCE = 15_000; // ms for the page of a crop to be drawn

const tidy = (text: string) => text.replace(/\xad/g, '').replace(/\s+/g, ' ').trim();
/** Whether a highlight has something to put in a card. A crop has its picture. */
export const saysSomething = (mark: Pick<Mark, 'kind' | 'text' | 'comment'>) => isCrop(mark) || !!mark.text.trim() || !!mark.comment.trim();

/** `page` is where the highlight begins, from 1, and `file` the key of the attachment in Zotero. */
export function cardOf(book: Pick<Book, 'format' | 'contents' | 'said' | 'work'>, file: string, mark: Pick<Mark, 'key' | 'kind' | 'text' | 'comment' | 'color' | 'tags' | 'label'>, page: number, area: Box | null = null): Card {
  const epub = isEpub(book);
  // What is printed on the page is worth more than the label, which Zotero often takes from the count of the file.
  const label = (!epub && book.contents[page - 1]?.layout?.printed_page) || (mark.label && (epub || mark.label !== String(page)) ? mark.label : '');
  return {
    highlight: mark.key, file, page: epub ? 0 : page, area, text: insideMarks(tidy(mark.text)), comment: tidy(mark.comment), color: mark.color, codes: mark.tags.filter(isCode).map(pathOf),
    said: citedAs(book.said, book.work, label || !epub ? pageLabel({ page_num: page, printed_page: label }) : ''),
  };
}

const short = (text: string, most: number) => { const t = tidy(text).replace(/^[ .,;:]+$/, '').replace(/[ .,;:]+$/, ''); return t.length <= most ? t : `${t.slice(0, most - 1).trimEnd()}…`; };
const TITLED = ['work', 'periodical piece', 'diary', 'photograph', 'map', 'painting', 'image'];
/** What a citation is of, in few words: `cited_as`, in `excerpts.py`, but for the place of an archive, which it takes from the whole book. */
export function workCited(c: Pick<Citation, 'cited_author_name' | 'cited_title' | 'cited_year' | 'cited_kind'>): string {
  const year = c.cited_year ? ` (${c.cited_year})` : '';
  const [author, title] = [tidy(c.cited_author_name), tidy(c.cited_title)];
  if (c.cited_kind === 'newspaper') return author + year;
  if (!TITLED.includes(c.cited_kind)) return short(title || author, 100); // the others are known by the whole reference
  return [author, author && title.startsWith(author) ? '' : short(title.split(': ')[0], 80)].filter(Boolean).join(', ') + year;
}

/** The card of a citation, or null when no package has it. One whose passage was not found has its note. */
export function cardOfCited(book: Pick<Book, 'format' | 'said' | 'work'>, file: string, c: Citation): Card | null {
  const citation = nameOf(c);
  const epub = isEpub(book);
  return citation === null ? null : {
    highlight: '', citation, file, page: epub ? 0 : c.page_num, area: null, text: insideMarks(tidy(c.quote_passage || c.note_text)), comment: '', color: '', codes: [],
    said: citedAs(book.said, book.work, c.printed_page || !epub ? pageLabel(c) : ''), cites: workCited(c),
  };
}

// --------------------------------------------------------------------------- the drawing

const WIDTH = 420, PAD = 5, LINE = 1.15;
const BETWEEN = 24, COLUMNS = 40;
/** From there on the cards go on in another column. */
const TALLEST = 2000;
/** A picture is no taller than this, nor much larger than on the page. */
const PICTURE = 600, LARGER = 1.5;
const LONGEST = 400, TITLE = 90;
/** The colour of the card of a citation, which has none of its own: that of its passage in the page. */
const CITATION = '#338ced';
/** Helvetica, among the letters of Excalidraw. Android has another in its place, the same for this page and for Obsidian. */
const FONT = 2;

const cut = (text: string, most: number) => (text.length <= most ? text : `${text.slice(0, most).replace(/\s+\S*$/, '').replace(/[\s.,;:]+$/, '')}…`);

let paper: CanvasRenderingContext2D | undefined;
const pen = () => (paper ??= document.createElement('canvas').getContext('2d')!);
/** The lines a text takes. Excalidraw breaks them again when they are pasted, and the boxes must already have the height. */
function wrap(text: string, size: number, width: number): string[] {
  pen().font = `${size}px Helvetica, Arial, sans-serif`;
  const fits = (s: string) => pen().measureText(s).width <= width;
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(' ')) {
      if (fits(line ? `${line} ${word}` : word)) { line = line ? `${line} ${word}` : word; continue; }
      if (line) lines.push(line);
      line = '';
      for (const letter of word) { // an address is longer than a line
        if (line && !fits(line + letter)) { lines.push(line); line = ''; }
        line += letter;
      }
    }
    lines.push(line);
  }
  return lines;
}

const LETTERS = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => LETTERS[n % LETTERS.length]).join('');
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0] >>> 1;

type Element = Record<string, unknown> & { height: number };
export interface Drawn { elements: Element[]; files: Record<string, { mimeType: 'image/jpeg'; id: string; dataURL: string; created: number }> }
const element = (type: string, more: Record<string, unknown> & { height: number }): Element => ({
  id: newId(), type, angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid', strokeWidth: 1, strokeStyle: 'solid', roughness: 0, opacity: 100,
  groupIds: [], frameId: null, roundness: null, seed: seed(), version: 1, versionNonce: seed(), isDeleted: false, boundElements: null, updated: Date.now(), link: null, locked: false, ...more,
});

function written(text: string, size: number, x: number, y: number, more: Record<string, unknown>) {
  const lines = wrap(text, size, WIDTH - 2 * PAD);
  return element('text', {
    x, y, width: Math.max(...lines.map((l) => pen().measureText(l).width)), height: lines.length * size * LINE, text: lines.join('\n'), originalText: text, fontSize: size, fontFamily: FONT,
    textAlign: 'left', verticalAlign: 'top', containerId: null, autoResize: true, lineHeight: LINE, ...more,
  });
}

/** A box with its text inside. */
function box(text: string, size: number, x: number, y: number, ink: string, look: Record<string, unknown>): Element[] {
  const id = newId();
  const inside = written(text, size, x + PAD, y + PAD, { containerId: id, groupIds: look.groupIds, strokeColor: ink });
  return [element('rectangle', { id, x, y, width: WIDTH, height: inside.height + 2 * PAD, boundElements: [{ id: inside.id, type: 'text' }], ...look }), inside];
}

/** The colour of a highlight as paper, where one reads. */
const pale = (color: string) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(color.slice(i, i + 2), 16)) * 0.15).toString(16).padStart(2, '0')).join('')}`;

/** The box of a crop: the picture, in the middle, and the comment under it. */
function pictured(p: Picture, area: Box, comment: string, x: number, y: number, look: Record<string, unknown>): Element[] {
  const point = Math.sqrt(((area[2] - area[0]) * (area[3] - area[1])) / (p.width * p.height)); // the size of a dot on the page
  const width = Math.min(WIDTH - 2 * PAD, p.width * point * LARGER, (PICTURE * p.width) / p.height);
  const height = (width * p.height) / p.width;
  const id = newId();
  const said = comment ? written(comment, 18, x + PAD, y + height + 2 * PAD, { containerId: id, groupIds: look.groupIds, strokeColor: '#1e1e1e', verticalAlign: 'bottom' }) : null;
  return [
    element('rectangle', { id, x, y, width: WIDTH, height: height + 2 * PAD + (said ? said.height + PAD : 0), boundElements: said && [{ id: said.id, type: 'text' }], ...look }),
    ...(said ? [said] : []),
    element('image', { x: x + (WIDTH - width) / 2, y: y + PAD, width, height, fileId: p.id, status: 'saved', scale: [1, 1], crop: null, ...look, strokeColor: 'transparent', backgroundColor: 'transparent' }),
  ];
}

function drawOne(c: Card, title: string, reader: string, x: number, y: number, picture?: Picture): { elements: Element[]; height: number } {
  const color = /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : c.citation ? CITATION : '#aaaaaa';
  const look = { groupIds: [newId()], strokeColor: color, customData: { cotejo: { ...(c.citation ? { citation: c.citation } : { highlight: c.highlight }), file: c.file, page: c.page } } };
  const comment = c.comment && `✎ ${cut(c.comment, LONGEST)}`;
  const cites = c.cites && tr`Cita: ${c.cites}`;
  const body = [c.text && `“${cut(c.text, LONGEST)}”`, cites, comment].filter(Boolean).join('\n\n') || tr`Recorte da página`;
  const about = [`${c.said} ${cut(title, TITLE)}`, c.codes.map((p) => p.split('/').join(' › ')).join(' · ')].filter(Boolean).join('\n');
  const upper = { ...look, backgroundColor: pale(color), link: inCotejo(c) };
  const passage = picture && c.area ? pictured(picture, c.area, comment, x, y, upper) : box(body, 18, x, y, '#1e1e1e', upper);
  const reference = box(about, 14, x, y + passage[0].height, '#495057', { ...look, backgroundColor: '#f1f3f5', link: inZotero(c.file, c.highlight, c.page || null) });
  // It is seen on the computer too, so it says where this one opens.
  const device = box(tr`Abrir no tablet ou celular`, 12, x, y + passage[0].height + reference[0].height, '#495057', { ...look, backgroundColor: '#ffffff', link: inReader(c, reader) });
  return { elements: [...passage, ...reference, ...device], height: passage[0].height + reference[0].height + device[0].height };
}

/** The cards of a book one under the other, in columns. `reader` is the address of this program. */
export function draw(cards: Card[], title: string, reader: string, picture?: Picture): Drawn {
  const elements: Element[] = [];
  let [x, y] = [0, 0];
  for (const c of cards) {
    let drawn = drawOne(c, title, reader, x, y, picture);
    if (y > 0 && y + drawn.height > TALLEST) {
      x += WIDTH + COLUMNS;
      y = 0;
      drawn = drawOne(c, title, reader, x, y, picture);
    }
    elements.push(...drawn.elements);
    y += drawn.height + BETWEEN;
  }
  return { elements, files: picture ? { [picture.id]: { mimeType: 'image/jpeg', id: picture.id, dataURL: picture.dataURL, created: Date.now() } } : {} };
}
/** The text Excalidraw copies, by which it knows what is pasted. */
export const asCopied = (drawn: Drawn) => JSON.stringify({ type: 'excalidraw/clipboard', ...drawn });

// --------------------------------------------------------------------------- the picture of a crop

/** As the page is drawn, or null if it cannot be. A rough one may come first, and is better than none if the other does not come. */
const drawnOf = (crops: Crops, crop: Crop, wide = WIDTHS[0]) => new Promise<Blob | null>((done) => {
  let [best, over, leave] = [null as Blob | null, false, () => {}];
  const end = () => { if (over) return; over = true; clearTimeout(timer); leave(); done(best); };
  const timer = setTimeout(end, PATIENCE);
  const stop = crops.ask(crop, wide, (blob, last) => { best = blob; if (last) end(); }, end);
  if (over) stop(); else leave = stop;
});

export async function jpegOf(from: ImageBitmap | HTMLCanvasElement, wide: number): Promise<Picture | null> {
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.min(wide, from.width);
  const height = canvas.height = Math.max(1, Math.round((width * from.height) / from.width));
  const pen = canvas.getContext('2d')!;
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(from, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((made) => canvas.toBlob(made, 'image/jpeg', 0.8));
  canvas.width = canvas.height = 0;
  if (!blob) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-1', await blob.arrayBuffer()));
  const dataURL = await new Promise<string>((made, failed) => { const reader = new FileReader(); reader.onload = () => made(reader.result as string); reader.onerror = () => failed(reader.error); reader.readAsDataURL(blob); });
  return { id: Array.from(digest, (n) => n.toString(16).padStart(2, '0')).join(''), dataURL, width, height };
}

/** The picture of a crop for a card that goes to the board of here, where there is no clipboard to be too large for: with the points it has in Cotejo. */
export async function pictureOf(crops: Crops, crop: Crop): Promise<Picture | undefined> {
  try {
    const blob = await drawnOf(crops, crop, PIXELS);
    return (blob && await jpegOf(await createImageBitmap(blob), PIXELS)) ?? undefined;
  } catch { return undefined; /* the card goes without it */ }
}

/** The card of a crop with its picture, to be copied: as large as fits. Null is that there is none that does. */
export async function withPicture(card: Card, title: string, reader: string, crops: Crops, crop: Crop): Promise<string | null> {
  try {
    const blob = await drawnOf(crops, crop);
    const drawn = blob && await createImageBitmap(blob);
    for (const width of drawn ? WIDTHS : []) {
      const picture = await jpegOf(drawn!, width);
      const text = picture && asCopied(draw([card], title, reader, picture));
      if (text && text.length <= LONGEST_COPY) return text;
    }
  } catch { /* the card goes without it */ }
  return null;
}
