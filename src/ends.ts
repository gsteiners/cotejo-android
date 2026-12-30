// A note whose ends the user drags on the page. The rules are those of `_by_page`, `_between` and `span`, in `note_edits.py` of Cotejo, which carries
// it out: what is seen here is what it will read there. This has no page, database or network.
import { Page, notesByPage } from './book';
import { textOf } from './marks';
import { Renoted, Said, renotedAs } from './requests';
import type { Range } from './text';
import type { Note, Place } from './types';

/** `MAX_NOTE` there. */
export const LONGEST_NOTE = 20000;
/** What may be the number of a note, where one begins. */
const NUMBER = /^[\s([]*(\d{1,4})(?!\d)(\s*[.):\]\-–—])?[\s.):\]]*/;

const isBefore = ([p, a]: Place, [q, b]: Place) => p < q || (p === q && a < b);
const isSame = (a: Place, b: Place) => a[0] === b[0] && a[1] === b[1];
export const sameEnds = (a: Range | null, b: Range | null) => !!a && !!b && isSame(a[0], b[0]) && isSame(a[1], b[1]);

/** From the beginning of a note to its end, or null for one without a place, which only a very old reading has. */
export const endsOf = (n: Note): Range | null => (n.start_page ? [n.parts[0][0], n.parts.at(-1)![1]] : null);

/** What is marked, page by page. When it is in the notes at the foot of a page and goes on in the next one, the running text between them is not of it. */
function byPage(pages: Page[], [start, end]: Range): Range[] {
  if (start[0] === end[0]) return [[start, end]];
  const atFoot = pages[start[0] - 1].layout?.holes.some(([a, b]) => a <= start[1] && start[1] < b);
  return pages.slice(start[0] - 1, end[0]).flatMap(({ page_num: num, text, layout }) => {
    const [low, high] = layout?.body ?? [0, text.length];
    const [from, to] = [num === start[0] ? start[1] : low, num === end[0] ? end[1] : high];
    return (atFoot ? layout?.holes ?? [] : [[from, to]]).flatMap(([a, b]): Range[] => (Math.max(a, from) < Math.min(b, to) ? [[[num, Math.max(a, from)], [num, Math.min(b, to)]]] : []));
  });
}

/** What a note has between two places. When only one of its ends was moved, what it has as far as the other stays as it was read. */
export function partsBetween(pages: Page[], { parts }: Pick<Note, 'parts'>, [start, end]: Range): Range[] {
  const kept = parts.filter(([a, b]) => isBefore(a, end) && isBefore(start, b)).map(([a, b]): Range => [isBefore(a, start) ? start : a, isBefore(end, b) ? end : b]);
  if (!kept.length || (!isSame(start, parts[0][0]) && !isSame(end, parts.at(-1)![1]))) return byPage(pages, [start, end]);
  if (isBefore(start, kept[0][0])) kept.splice(0, 1, ...byPage(pages, [start, kept[0][1]]));
  if (isBefore(kept.at(-1)![1], end)) kept.splice(-1, 1, ...byPage(pages, [kept.at(-1)![0], end]));
  return kept;
}

/** Without the pieces where there is no word, as in `_joined`. */
const worded = (pages: Page[], parts: Range[]) => parts.filter(([[num, a], [, b]]) => /[\p{L}\p{N}_]/u.test(pages[num - 1].text.slice(a, b)));

/** The gaps that some PDFs leave are closed, as in `clean_note`. */
const said = (pages: Page[], parts: Range[]) => textOf(pages, ...parts).replace(/(\d)\s*([–-])\s+(\d)/g, '$1$2$3').replace(/(\p{Ll})- (\p{Ll})/gu, '$1-$2');

/**
 * What a note becomes with its ends in other places, or null if nothing is there. What is marked may begin with a number, which is then that of the
 * note and not of its text; `number` is null when there is none, and the note goes on with the one it has. All the notes are as they were read.
 */
export function stretched(pages: Page[], notes: Note[], note: Note, [start, end]: Range): { number: string | null; text: string; start: Place; end: Place } | null {
  const all = notes.filter((n) => n.start_page).sort((a, b) => (isBefore(a.parts[0][0], b.parts[0][0]) ? -1 : 1));
  const begins = (n: Note) => n.parts[0][0];
  const there = all.find((n) => isSame(begins(n), start));
  let number = there && there.id !== note.id ? there.number : null;
  const found = there ? null : NUMBER.exec(pages[start[0] - 1].text.slice(start[1]));
  if (found) {
    const last = all.findLast((n) => isBefore(begins(n), start))?.number ?? '';
    const over = all.filter((n) => n.parts.some(([a, b]) => isBefore(a, end) && isBefore(start, b))).map((n) => n.number);
    if (found[2] || [...over, /^\d+$/.test(last) ? String(Number(last) + 1) : ''].includes(found[1])) [number, start] = [found[1], [start[0], start[1] + found[0].length]];
  }
  const text = isBefore(start, end) ? said(pages, worded(pages, partsBetween(pages, note, [start, end]))) : '';
  return /[\p{L}\p{N}]/u.test(text) ? { number, text, start, end } : null;
}

/** A note as the user said that it is. In a package with another text, as that of another device may be, what is said of its place does not count. */
function placed(pages: Page[], notes: Note[], note: Note, renoted: Renoted): Note {
  const now = { ...note, ...renotedAs(notes, note, renoted) };
  const { start, end } = renoted;
  if (!start || !end || !pages[end[0] - 1]) return now;
  const parts = worded(pages, partsBetween(pages, note, [start, end]));
  return parts.length && said(pages, parts) === now.text ? { ...now, parts, start_page: start[0], start_pos: start[1] } : now;
}

/** The notes with what was said of them, which their citations have. The very same list, if nothing was. */
export function corrected(pages: Page[], notes: Note[], citations: Said[]): Note[] {
  const wanted = new Map(citations.flatMap((c) => (c.renoted?.note && c.note_id !== null ? [[c.note_id, c.renoted.note] as const] : [])));
  return wanted.size ? notes.map((n) => (wanted.has(n.id) ? placed(pages, notes, n, wanted.get(n.id)!) : n)) : notes;
}

/** The pages with the notes as they are `now`. A page where none changed stays the same. */
export function withNotes(pages: Page[], was: Note[], now: Note[]): Page[] {
  if (was === now) return pages;
  const changed = new Set(now.filter((n, i) => n !== was[i]).map((n) => n.id));
  const on = notesByPage(now);
  return pages.map((page) => {
    const notes = on.get(page.page_num) ?? [];
    return [...notes, ...page.notes].some((n) => changed.has(n.id)) ? { ...page, notes } : page;
  });
}
