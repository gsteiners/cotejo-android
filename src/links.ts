// The addresses that lead to a highlight, or to a citation, from outside, as the links of a card in a drawing. They go by the keys of Zotero, as those of Cotejo
// (`frontend/src/reader/links.ts` there). Such links are in the drawings of the user: never change their shape. No page, database or network.

import type { Citation, Origin } from './types';

/** The page is for when the highlight is gone; 0 when it has none, as in an EPUB. That of a citation has its name, and no highlight. */
export interface MarkLink { highlight: string; citation?: string; file: string; page: number }
/** What tells a card apart from those of the same file. */
export const ofLink = (l: MarkLink) => l.citation || l.highlight;

const asked = ({ highlight, citation, file, page }: MarkLink) => new URLSearchParams({ ...(citation ? { citacao: citation } : { destaque: highlight }), arquivo: file, ...(page ? { p: String(page) } : {}) });

/** Here. What comes after the `#` is not sent to the site. */
export const inReader = (l: MarkLink, reader: string) => `${reader}#${asked(l)}`;
/** In Cotejo, at the address where `start.ps1` opens it. */
export const inCotejo = (l: MarkLink) => `http://127.0.0.1:8000/#/leitor?${asked(l)}`;

const KEY = /^[A-Z0-9]{8}$/;
/** What the address of the page asks for, or null if it is nothing of this. */
export function linkIn(hash: string): MarkLink | null {
  const said = new URLSearchParams(hash.replace(/^#/, ''));
  const [highlight, file] = [said.get('destaque') ?? '', said.get('arquivo') ?? ''];
  const citation = said.get('citacao') ?? '';
  const page = Math.max(0, Math.trunc(Number(said.get('p')) || 0));
  if (!KEY.test(file)) return null;
  return NAME.test(citation) ? { highlight: '', citation, file, page } : KEY.test(highlight) ? { highlight, file, page } : null;
}

// The name of a citation says where Cotejo read it, as ids change: `citation_links.py` there has the same rules, and says why.
const NAME = /^(\d{1,6})\.(\d{1,9})\.([0-9a-f]{8})(v?)\.([^\r\n]{0,40})$/;
/** FNV-1a. */
function sum(raw: string): string {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(raw)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h.toString(16).padStart(8, '0');
}
/** As Python counts letters, which is not by pairs. */
const cutNote = (note: string) => [...note].slice(0, 40).join('');
type Named = Pick<Citation, 'origins' | 'via' | 'page_num' | 'end_pos'>;
/** One that the user made in Cotejo comes from no reference, and is known by where it ends. The first packages do not say it of any. */
const originsOf = (c: Named): Origin[] => (c.origins?.length ? c.origins : c.origins ? [{ page: c.page_num, pos: c.end_pos, note: '', raw: '' }] : []);
/** Null is that no package has it, as one that was made here, or that the package is too old to say. */
export function nameOf(c: Named): string | null {
  const [origin] = originsOf(c);
  return origin ? `${origin.page}.${origin.pos}.${sum(origin.raw)}${c.via ? 'v' : ''}.${cutNote(origin.note)}` : null;
}
/** The citation that has a name now: the very same, that of the same reference near there, or one of the same note. */
export function named<C extends Named & { id: number }>(citations: C[], name: string): C | undefined {
  const said = NAME.exec(name);
  if (!said) return undefined;
  const [page, pos, total, via, note] = [Number(said[1]), Number(said[2]), said[3], !!said[4], said[5]];
  const orderOf = (c: C, o: Origin): number[] | null => {
    const far = Math.abs(o.page - page);
    if (far > 1) return null;
    const [mine, same] = [sum(o.raw), cutNote(o.note) === note];
    const how = same && mine === total && !far && o.pos === pos ? 0 : mine === total && o.raw ? 1 : same && (note || (!o.raw && mine === total)) ? 2 : null;
    return how === null ? null : [how, Number(!!c.via !== via), far, Math.abs(o.pos - pos), c.id];
  };
  const before = (a: number[], b: number[]) => { const i = a.findIndex((n, at) => n !== b[at]); return i >= 0 && a[i] < b[i]; };
  let best: { c: C; order: number[] } | undefined;
  for (const c of citations) for (const o of originsOf(c)) {
    const order = orderOf(c, o);
    if (order && (!best || before(order, best.order))) best = { c, order };
  }
  return best?.c;
}

/** The book of a file of Zotero among those here: the last one opened, if there are two. */
export const holding = <B extends { attachment?: string; opened: string }>(books: B[], file: string): B | undefined => books.filter((b) => b.attachment === file).sort((a, b) => (a.opened < b.opened ? 1 : -1))[0];
