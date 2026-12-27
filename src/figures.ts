// The figures whose caption is in a highlight or in a citation, to be shown beside its text. The package says where each one is and what its caption is
// (`pack/captions.py`, `pack/pictures.py`); whose it is, is said here, as `of` in `figures.py` of Cotejo does: a change to one goes to the other. A highlight
// has the figure when it has any part of the caption. A citation, only when half of its passage is there, as the passages that Cotejo finds may go through
// the caption of a figure that has nothing to do with them.
//
// The user may say here where a figure is, as in Cotejo (`change`, in `figures.py`). It is of the caption and not of the highlight, and goes to Cotejo by
// Koofr: what is kept is how the figure is now (`FigureMark`), and of all that say something of a caption the last one counts. It has no page, database
// or network.
import type { Book, Page } from './book';
import type { Box, Crop } from './marks';
import type { Request } from './requests';
import type { Picture } from './pictures';
import { Range, onPage } from './text';

/** A figure of a PDF, as the package has it. */
export interface Figure {
  /** Where its caption is or, if it is `alone`, the passage for which the user drew it, as Cotejo knows of no caption there. */
  caption: Range;
  page: number;
  /** In points of the page as it is seen. Without one, the user took the figure off: the caption has none. */
  box?: Box;
  /** It lies on its side: 1 when it is read upwards, and -1 downwards. */
  turn?: 1 | -1;
  /** The user drew it, or took it off. */
  mine?: true;
  alone?: true;
}
/** What a package says of the figures of a PDF: as they are, those that Cotejo finds where the user has others, and the captions of which something was said, and when. */
export interface PackedFigures { figures?: Figure[]; replaced?: Figure[]; adjusted?: { caption: Range; text: string; at: string }[] }

/** Where the figure of a caption is, or that it has none (no `areas`), or that it is the one that Cotejo finds (null). */
export interface Framed { caption: Range; /** What is written there, by which it is known when the text changes. */ text: string; /** As in `Figure`. */ alone?: true; areas: Pick<Crop, 'page' | 'box'>[] | null }
/** What the user said here of a figure. With `theirs`, it was in another device. `key` is its caption. */
export interface FigureMark extends Framed { book: string; key: string; about: Request['about']; at: string; theirs?: boolean }

/** What is shown: a part of a page of a PDF, or a picture of an EPUB, with its caption. */
export type Shown = { caption: Range; /** As in `Figure`. */ mine?: true; alone?: true } & ({ crop: Crop; picture?: undefined } | { picture: Picture; crop?: undefined });

/** The figures of a passage. `cited` is that it is of a citation, and not of a highlight. */
export const figuresOf = (book: Pick<Book, 'contents' | 'figures'>, passage: Range, cited: boolean): Shown[] => captionedBy(book, passage, cited).shown;

/** The same, and the caption in it whose figure the user took off, if there is one. */
export function captionedBy({ contents, figures = [] }: Pick<Book, 'contents' | 'figures'>, passage: Range, cited: boolean): { shown: Shown[]; leftOut: Range | null } {
  const common = (other: Range) => contents.slice(passage[0][0] - 1, passage[1][0]).reduce((sum, page) => {
    const [a, b] = [onPage(passage, page), onPage(other, page)];
    return sum + (a && b ? Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) : 0);
  }, 0);
  const lengthOf = (range: Range) => contents.slice(range[0][0] - 1, range[1][0]).reduce((sum, page) => { const on = onPage(range, page); return sum + (on ? on[1] - on[0] : 0); }, 0);
  const whole = lengthOf(passage);
  /** By their captions, as one figure may have many parts, and one caption many pictures. */
  const [labelled, alone] = [new Map<string, { caption: Range; shared: number; shown: Shown[] }>(), [] as Shown[]];
  const put = (caption: Range, shown: Shown | null) => {
    const shared = common(caption);
    if (!shared) return;
    const key = caption.flat().join();
    if (!labelled.has(key)) labelled.set(key, { caption, shared, shown: [] });
    if (shown) labelled.get(key)!.shown.push(shown);
  };
  for (const page of contents.slice(passage[0][0] - 1, passage[1][0])) for (const picture of page.pictures ?? []) if (picture.caption) {
    const caption: Range = [[page.page_num, picture.caption[0]], [page.page_num, picture.caption[1]]];
    put(caption, { caption, picture });
  }
  for (const { caption, page, box, turn, mine, alone: stands } of figures) {
    const shown: Shown | null = box ? { caption, ...(mine && { mine }), ...(stands && { alone: stands }), crop: { page, box, ...(turn && { turn }) } } : null;
    if (!stands) put(caption, shown);
    else if (shown && 2 * common(caption) > Math.max(whole, lengthOf(caption))) alone.push(shown);
  }
  let all = [...labelled.values()];
  if (cited && 2 * all.reduce((sum, { shared }) => sum + shared, 0) < whole) all = [];
  return { shown: [...all.flatMap(({ shown }) => shown), ...alone], leftOut: all.find(({ shown }) => !shown.length)?.caption ?? null };
}

// --------------------------------------------------------------------------- what the user said of them

const same = (a: Range, b: Range) => a.flat().join() === b.flat().join();
/** The text between two places, as it is in the pages: `_text` in `figures.py`. */
export const writtenIn = (contents: Pick<Page, 'text'>[], [[page, start], [last, end]]: Range) =>
  contents.slice(page - 1, last).map(({ text }, i) => text.slice(i ? 0 : start, page + i === last ? end : undefined)).join('\n');
export const figureKey = ({ caption, text }: Pick<Framed, 'caption' | 'text'>) => `${caption.flat().join('.')}|${text}`;

/** Where a caption is in this text, as `_located` there: another package may have it a little off. Null if it is not there. */
export function locatedIn(contents: Pick<Page, 'text'>[], { caption, text }: Pick<Framed, 'caption' | 'text'>): Range | null {
  if (writtenIn(contents, caption) === text) return caption;
  const [[page], [last]] = caption;
  const at = page === last ? contents[page - 1]?.text.indexOf(text) ?? -1 : -1;
  return at < 0 ? null : [[page, at], [page, at + text.length]];
}

/** How a passage is read: 1 when upwards, -1 when downwards, and 0 as most. As `turn_of` in `pdf_pictures.py`. */
export function turnOf({ text, words }: Pick<Page, 'text' | 'words'>, [start, end]: [number, number]): 0 | 1 | -1 {
  const turns: (0 | 1 | -1)[] = [];
  for (const line of text.matchAll(/[^\n]+/g)) {
    const [from, to] = [line.index, line.index + line[0].length];
    if (from >= end || to <= start) continue;
    const here = words.filter((w) => w[0] >= from && w[0] < to);
    if (!here.length) continue;
    const long = here.filter((w) => w[1] - w[0] > 3);
    const upright = long.length > 0 && long.filter((w) => w[5] - w[3] > 1.5 * (w[4] - w[2])).length > 0.6 * long.length;
    turns.push(!upright ? 0 : here[0][3] >= here.at(-1)![3] ? 1 : -1);
  }
  const count = (t: number) => turns.filter((o) => o === t).length;
  return turns.reduce((most, t) => (count(t) > count(most) ? t : most), turns[0] ?? 0);
}

/** The figure that Cotejo finds for a caption, if the package has it. */
export const automaticOf = ({ figures = [], replaced = [] }: PackedFigures, caption: Range) => [...replaced, ...figures.filter((f) => !f.mine)].filter((f) => same(f.caption, caption));

/** How the figure of a caption is, to be said again when it is undone. */
export function framedNow({ contents, figures = [] }: Pick<Book, 'contents' | 'figures'>, caption: Range, alone: boolean): Framed {
  const own = figures.filter((f) => same(f.caption, caption) && !!f.alone === alone);
  return { caption, text: writtenIn(contents, caption), ...(alone && { alone }), areas: alone || own.some((f) => f.mine) ? own.flatMap(({ page, box }) => (box ? { page, box } : [])) : null };
}

type Known = PackedFigures & { contents?: Pick<Page, 'text'>[] };
/** What the package answers: nothing that was said of a caption before it knew of it counts any more. Without its text, only of those that are where they were. */
const answeredBy = ({ adjusted = [], contents }: Known) => {
  const at = new Map(adjusted.map((a) => [figureKey(a), a.at]));
  return (m: FigureMark) => m.at <= (at.get(figureKey({ caption: (contents && locatedIn(contents, m)) ?? m.caption, text: m.text })) ?? '');
};

/** The figures of a book as they are now: those of the package, and over them what was said since. */
export function withFigures(book: Pick<Book, 'contents'> & PackedFigures, said: FigureMark[]): Figure[] | undefined {
  const over = answeredBy(book);
  let now = book.figures;
  for (const { areas, alone, ...m } of [...said].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))) {
    const caption = locatedIn(book.contents, m);
    if (!caption || over({ areas, alone, ...m })) continue;
    const own = { caption, mine: true as const, ...(alone && { alone }) };
    const drawn = areas === null ? automaticOf(book, caption) : areas.map(({ page, box }): Figure => {
      const on = onPage(caption, book.contents[page - 1]);
      const turn = on && turnOf(book.contents[page - 1], on);
      return { ...own, page, box, ...(turn && { turn }) };
    });
    const old = now ?? [];
    const at = old.findIndex((f) => same(f.caption, caption));
    const rest = old.filter((f) => !same(f.caption, caption));
    now = rest.toSpliced(at < 0 ? rest.length : at, 0, ...(drawn.length || alone || areas === null ? drawn : [{ ...own, page: caption[0][0] }]));
  }
  return now;
}

/** What is known of the figures of a book with what another device says: of the same caption the last word counts, and what the package answered goes. It gives the same in whatever order they are heard. */
export function joinedFigures(old: FigureMark[], theirs: FigureMark[], packed: Known): FigureMark[] {
  const last = new Map<string, FigureMark>();
  for (const m of [...old, ...theirs.map((t) => ({ ...t, theirs: true }))]) {
    const known = last.get(m.key);
    if (!known || m.at > known.at) last.set(m.key, m);
  }
  const over = answeredBy(packed);
  return [...last.values()].filter((m) => !over(m));
}

/** Says how the figure of a caption is now. It is later than all that was said of it, also if the clock of another device, or of the computer, is ahead. */
export function framing(said: FigureMark[], { adjusted = [] }: PackedFigures, about: Pick<FigureMark, 'book' | 'about'>, now: Framed, time = Date.now()): FigureMark {
  const known = [...said, ...adjusted].filter((m) => m.text === now.text && m.caption[0][0] === now.caption[0][0]).map((m) => Date.parse(m.at) || 0);
  return { ...about, key: figureKey(now), ...now, at: new Date(Math.max(time, ...known.map((at) => at + 1))).toISOString() };
}

/** Whether what came from another device has what it needs. */
export const isFigureMark = (m: FigureMark) => !!(m?.book && m.key && m.at && m.text && m.about && Array.isArray(m.caption) && (m.areas === null || Array.isArray(m.areas) && m.areas.every((a) => a?.page && a.box?.length === 4)));
