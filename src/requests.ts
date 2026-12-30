// What the user says of a citation here is a request, which Cotejo carries out (`services/tablet_requests.py` there, which reads these shapes).
// This has no page, database or network. A citation has at most three requests that count: one about the work it is of, or whether it is a citation,
// one about its passage, and one about its note, which goes for all the citations of that note. None depends on the others. One that was made here has a
// single request, which says all there is of it.
// Those of the user's other devices are kept with ours (`theirs`), so that they are seen, changed and undone here as if they had been made here.
import type { Range } from './text';
import type { Citation, Note, Origin, Place } from './types';

/** Which work is cited. `key` is the one of Zotero, and `work` the number in Cotejo: either may be missing. */
export interface Cited { author: string; title: string; year: number; kind: string; key: string; work: number | null }
/** A citation as the package had it, as its id changes when Cotejo reads the work again. `n` tells apart those that are the same in everything. */
export interface Name { origins: Origin[]; page: number; printed: string; cited: Cited; review: string; quote: string; n: number }

/** What a citation supports now: `was` is what the package had, by which Cotejo knows whether it changed there. */
export interface Passage { start: Place; end: Place; text: string; was: string; /** The number of the page where it ends. */ printed: string }
/**
 * How a note is corrected: it is one with a neighbour, or it has this number and this text. `start` and `end` are where the user left its ends, when
 * they were dragged, and `text` is then what is between them: a Cotejo that does not know them takes the text as if it was typed. `was` is what the
 * package had, `note_text` of the citation.
 */
export interface Renoted { join?: 'before' | 'after'; number?: string; text?: string; start?: Place; end?: Place; was: string }
/** What the user wants of a citation. `cited` comes only with `update`, `passage` with `resize` and `note` with `note`; `create`, which goes through `make`, has both. */
export interface Wish { what: 'confirm' | 'reject' | 'update' | 'resize' | 'create' | 'note'; cited?: Cited; passage?: Passage; note?: Renoted }
/** What there is to say of a citation that the user makes. */
export interface Making { cited: Cited; passage: Passage }
const LANES = ['work', 'passage', 'note'] as const;
type Lane = (typeof LANES)[number];
const laneOf = ({ what }: Pick<Wish, 'what'>): Lane => (what === 'resize' ? 'passage' : what === 'note' ? 'note' : 'work');
export interface Request extends Wish {
  book: string; id: string; at: string;
  /** Which PDF it is, also if the book leaves the tablet. */
  about: { title: string; attachment: string; size: number };
  /** The citations it is about: many when a cited work is corrected everywhere, and none with `create`. */
  of: Name[];
  /** Only with `create`: which citation it is while no package has it. It stays the same when the citation changes, unlike the `id` of the request. */
  made?: number;
  /** It may have reached the computer, so it cannot just vanish: it is `withdrawn`, and Cotejo undoes what it did. */
  sent?: boolean;
  withdrawn?: boolean;
  /** It is of another device, which is who says it to Cotejo. Taking it back is ours to say: then it is not `theirs` any more. */
  theirs?: boolean;
}

export const citedOf = (c: Citation): Cited => ({ author: c.cited_author_name, title: c.cited_title, year: c.cited_year, kind: c.cited_kind, key: c.cited_zotero_key ?? '', work: c.cited_work_id });
export const sameCited = (a: Cited, b: Cited) => a.author === b.author && a.title === b.title && a.year === b.year && a.kind === b.kind;

/** Not its review: once Cotejo has changed the passage it is reviewed, and what was said of its work still stands. */
const plain = ({ origins, cited }: Pick<Name, 'origins' | 'cited'>) => JSON.stringify([origins.map((o) => [o.page, o.note, o.raw]), cited.author, cited.title, cited.year, cited.kind]);
const keyOf = (n: Name) => `${plain(n)}${n.n}`;

/** The name of each citation of a package, by its id. Those of an old package, which does not say where they came from, have none. */
export function namesOf(citations: Citation[]): Map<number, Name> {
  const seen = new Map<string, number>();
  const names = new Map<number, Name>();
  for (const c of citations) {
    if (!c.origins?.length) continue;
    const name = { origins: c.origins, page: c.page_num, printed: c.printed_page, cited: citedOf(c), review: c.review, quote: c.quote_passage.slice(0, 300), n: 0 };
    const n = seen.get(plain(name)) ?? 0;
    seen.set(plain(name), n + 1);
    names.set(c.id, { ...name, n });
  }
  return names;
}

/** A citation with what the user said of it. One that they say is none stays, `gone`, so that they can change their mind. */
export interface Said extends Citation { request?: Request; resized?: Request; /** Its note was corrected, maybe from another citation that has it. */ renoted?: Request; gone?: boolean; /** It was made here, and no package has it. */ made?: number }

/** The note called at the end of a passage, or inside it, which is the one of a citation made there: `create` of `corrections.py` has the same rule. */
export const noteOf = (notes: Note[], [[from, a], [to, b]]: Range): Note | null => notes
  .filter(({ marker_page: p, marker_start: at }) => p > 0 && (p > from || (p === from && at >= a)) && (p < to || (p === to && at <= b + 3)))
  .reduce<Note | null>((last, n) => (!last || n.marker_page > last.marker_page || (n.marker_page === last.marker_page && n.marker_start > last.marker_start) ? n : last), null);

/** A note once it is corrected, as near as can be told here: Cotejo reads the text of two that are joined again, in the page. */
export function renotedAs(notes: Note[], note: Note, { join, number, text }: Renoted): Pick<Note, 'number' | 'text'> {
  if (!join) return { number: number ?? note.number, text: text ?? note.text };
  const order = notes.toSorted((a, b) => a.start_page - b.start_page || a.start_pos - b.start_pos);
  const at = order.findIndex((n) => n.id === note.id);
  const [first, second] = join === 'before' ? [order[at - 1], note] : [note, order[at + 1]];
  return first && second ? { number: first.number, text: [first.text, second.number === '?' ? '' : second.number, second.text].filter(Boolean).join(' ') } : note;
}
/** Whether there is a note before this one, or after it, to be joined with. */
export const besideNote = (notes: Note[], note: Note, join: 'before' | 'after') => notes.some((n) => (n.start_page - note.start_page || n.start_pos - note.start_pos) * (join === 'before' ? -1 : 1) > 0);

/** One of these citations by which Cotejo knows the note, to be corrected: those made here are not in it yet. */
export const namedBy = (note: Note, citations: Said[]) => citations.find((c) => !c.made && !c.gone && c.note_id === note.id && !!c.origins?.length);

/** The citations made here, as Cotejo will have them. */
const madeHere = (requests: Request[], notes: Note[]): Said[] => requests.flatMap((request) => {
  const { made, cited, passage, withdrawn } = request;
  if (request.what !== 'create' || withdrawn || !made || !cited || !passage) return [];
  const { start, end, text, printed } = passage;
  const note = noteOf(notes, [start, end]);
  return [{
    id: made, made, request, review: 'created', confidence: 'high', explanation: '', resolved: 1, stance: 'cites', engagement_depth: 'undetermined', section_name: '', document_id: null,
    cited_author_name: cited.author, cited_title: cited.title, cited_year: cited.year, cited_kind: cited.kind, cited_zotero_key: cited.key, cited_work_id: cited.work, cited_thinker_id: null,
    start_page: start[0], start_pos: start[1], end_page: end[0], end_pos: end[1], page_num: end[0], printed_page: printed, quote_passage: text,
    note_id: note?.id ?? null, note_text: note ? `[${note.number}] ${note.text}` : '',
  }];
});

/** Those that count, from the first to the last: two devices may have said something of the same citation, and then it is what was said last that is seen. */
const inTurn = (requests: Request[]) => requests.filter((r) => !r.withdrawn).sort((a, b) => (a.at !== b.at ? (a.at < b.at ? -1 : 1) : a.id < b.id ? -1 : 1));

/**
 * The citations with the requests over them and those made here, and how many of the requests are about none of these: `lost` are ours, and `late`
 * those of another device, which may have another package. `fits` says whether a passage is, in the text of this one, what its device saw.
 */
export function withRequests(citations: Citation[], names: Map<number, Name>, requests: Request[], notes: Note[] = [], fits: (p: Passage) => boolean = () => true): { citations: Said[]; lost: number; late: number } {
  const all = inTurn(requests);
  const these = all.filter((r) => !r.theirs || !r.passage || fits(r.passage));
  const made = madeHere(these, notes);
  const elsewhere = all.length - these.length;
  const wanted = new Map(these.flatMap((r) => r.of.map((n) => [laneOf(r) + keyOf(n), r] as const)));
  if (!wanted.size) return { citations: made.length ? [...citations, ...made] : citations, lost: 0, late: elsewhere };
  const found = new Set<Request>();
  /** By the note, as it is of others too. */
  const corrected = new Map<number, Request>();
  const looked = citations.map((as): Said => {
    const name = names.get(as.id);
    const [request, resized, renoted] = name ? LANES.map((lane) => wanted.get(lane + keyOf(name))) : [];
    if (renoted && as.note_id !== null && as.note_text === renoted.note!.was) { found.add(renoted); corrected.set(as.note_id, renoted); } // another note is not what was seen
    let c: Said = as;
    if (resized?.passage) {
      found.add(resized);
      const { start, end, text, printed } = resized.passage;
      c = { ...c, resized, review: c.review === 'created' ? c.review : 'corrected', start_page: start[0], start_pos: start[1], end_page: end[0], end_pos: end[1], page_num: end[0], printed_page: printed, quote_passage: text };
    }
    if (!request) return c;
    found.add(request);
    if (request.what === 'reject') return { ...c, request, gone: true };
    if (request.what === 'confirm' || !request.cited) return { ...c, request, review: c.review || 'confirmed' };
    const { author, title, year, kind, key, work } = request.cited;
    return { ...c, request, review: 'corrected', cited_author_name: author, cited_title: title, cited_year: year, cited_kind: kind, cited_zotero_key: key, cited_work_id: work };
  });
  const said = !corrected.size ? looked : looked.map((c): Said => {
    const renoted = c.note_id === null ? undefined : corrected.get(c.note_id);
    const note = renoted && notes.find((n) => n.id === c.note_id);
    if (!note) return c;
    const now = renotedAs(notes, note, renoted.note!);
    return { ...c, renoted, note_text: `[${now.number}] ${now.text}` };
  });
  const missing = [...new Set(wanted.values())].filter((r) => !found.has(r));
  const late = missing.filter((r) => r.theirs).length;
  return { citations: [...said, ...made], lost: missing.length - late, late: late + elsewhere };
}

/** Who has not been looked at, also if its passage was changed meanwhile. */
export const isOpen = (c: Said) => !c.request && !c.gone && !(c.resized ? c.resized.of[0].review : c.review);

export interface Before { lane: Lane; was: [Name, Wish | null][] }
const wishOf = (r: Request | undefined): Wish | null => (r ? { what: r.what, ...(r.cited ? { cited: r.cited } : {}), ...(r.passage ? { passage: r.passage } : {}), ...(r.note ? { note: r.note } : {}) } : null);
/** What is wanted of some citations now, to put it back when the user undoes. */
export const wishes = (requests: Request[], of: Name[], lane: Lane = 'work'): Before => {
  const all = inTurn(requests);
  return { lane, was: of.map((n) => [n, wishOf(all.findLast((r) => laneOf(r) === lane && r.of.some((o) => keyOf(o) === keyOf(n))))]) };
};
/** Whether something else is wanted of them now: it was said in another device, and undoing here would take it back unseen. */
export const changedSince = (requests: Request[], { lane, was }: Before) => JSON.stringify(wishes(requests, was.map(([n]) => n), lane).was) !== JSON.stringify(was);
/** What there is to say now of a citation that was made here. */
export const makingOf = (requests: Request[], made: number): Making | null => {
  const r = requests.find((o) => o.made === made && !o.withdrawn);
  return r ? { cited: r.cited!, passage: r.passage! } : null;
};
/** Taken back by us, whoever had said it. */
const takenBack = ({ theirs: _, ...r }: Request, at: string): Request => ({ ...r, withdrawn: true, at });

type About = Pick<Request, 'book' | 'about'>;
/** The requests of a book once this is what the user wants of these citations; null is nothing, as in the package. What was said of the other thing stays. */
export function wish(requests: Request[], about: About, of: Name[], want: Wish | null, newId: () => string, lane: Lane = want ? laneOf(want) : 'work', at = new Date().toISOString()): Request[] {
  const these = new Set(of.map(keyOf));
  const next: Request[] = [];
  for (const r of requests) {
    const left = r.of.filter((n) => !these.has(keyOf(n)));
    if (r.withdrawn || laneOf(r) !== lane || left.length === r.of.length) { next.push(r); continue; }
    if (r.sent) next.push(takenBack(r, at));
    if (left.length) { const { sent: _, theirs: __, ...rest } = r; next.push({ ...rest, id: newId(), of: left }); }
  }
  if (want) next.push({ ...about, id: newId(), at, ...want, of });
  return next;
}

/** The requests of a book once this is what there is to say of a citation made here; null is that there is none. Cotejo undoes what may have reached it, and makes the citation again. */
export function make(requests: Request[], about: About, made: number, want: Making | null, newId: () => string, at = new Date().toISOString()): Request[] {
  const next = requests.flatMap((r) => (r.made !== made || r.withdrawn ? [r] : r.sent ? [takenBack(r, at)] : []));
  if (want) next.push({ ...about, id: newId(), at, what: 'create', cited: want.cited, passage: want.passage, made, of: [] });
  return next;
}

/** Puts back what was wanted before, all that was the same in one request. */
export function backTo(requests: Request[], about: About, before: Before, newId: () => string): Request[] {
  const groups = new Map<string, Before['was']>();
  for (const b of before.was) groups.set(JSON.stringify(b[1]), [...(groups.get(JSON.stringify(b[1])) ?? []), b]);
  return [...groups.values()].reduce((all, g) => wish(all, about, g.map(([n]) => n), g[0][1], newId, before.lane), requests);
}

/**
 * The requests of a book once we know what the other devices ask. Each one is known by its `id` in all of them, and once somebody took it back it
 * stays so, whatever the others still say; what Cotejo has `answered` is in the package. So it does not matter in which order they are heard, or how
 * many times. One that is no longer asked there stays here: it was answered in a package that we do not have yet.
 * A citation made by the user is one, also when two devices changed it before knowing of each other: the last word on it counts, and the others are
 * taken back, or Cotejo would make it twice.
 */
export function joined(old: Request[], theirs: Request[], answered: string[] = []): Request[] {
  const all = new Map(old.map((r) => [r.id, r]));
  for (const r of theirs) {
    const known = all.get(r.id);
    if (!known) all.set(r.id, { ...r, sent: true, theirs: true });
    else if (r.withdrawn && !known.withdrawn) all.set(r.id, { ...known, withdrawn: true, at: r.at });
  }
  for (const id of answered) all.delete(id);
  const last = new Map<number, Request>();
  for (const r of inTurn([...all.values()])) {
    if (!r.made) continue;
    const before = last.get(r.made);
    if (before) all.set(before.id, takenBack({ ...before, sent: true }, r.at));
    last.set(r.made, r);
  }
  return [...all.values()];
}

/** Those of notes go to Koofr, and to the safety copy, beside the others, as a Cotejo that does not know them would refuse the whole file. */
export const apart = (requests: Request[]) => {
  const renoted = requests.filter((r) => r.what === 'note');
  return { requests: requests.filter((r) => r.what !== 'note'), ...(renoted.length ? { renoted } : {}) };
};

/** Who has to look at it: the rule is that of `doubtsOf` of Cotejo, without the opinions of its model. */
export const doubtful = (c: Said) => !c.review && !c.gone && c.confidence === 'low';

// --------------------------------------------------------------------------- choosing the work

/** A work of Cotejo or of Zotero, as the package has it. */
export type Listed = [key: string, author: string, title: string, year: number, work: number];
export interface Option { cited: Cited; source: 'acervo' | 'obra' | 'zotero' }

const wordsOf = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const MAX_OPTIONS = 12;

/** The works that may be the one cited, ready to be searched as `suggest_cited` of Cotejo does: the words need not all match, as they usually come from a reference that was read badly. */
export function searcher(citations: Said[], library: Listed[]) {
  const listed = library.map(([key, author, title, year, work]): Option => ({ source: work ? 'acervo' : 'zotero', cited: { author, title, year, kind: 'work', key, work: work || null } }));
  const keys = new Set(library.map(([key]) => key).filter(Boolean));
  const own = new Map<string, Option>();
  for (const c of citations) {
    const cited = citedOf(c);
    if (c.gone || cited.work || keys.has(cited.key) || doubtful(c) || !cited.author || !cited.title) continue;
    own.set(JSON.stringify(cited), { source: 'obra', cited });
  }
  const options = [...listed.filter((o) => o.source === 'acervo'), ...own.values(), ...listed.filter((o) => o.source === 'zotero')]
    .map((option) => ({ option, words: wordsOf(`${option.cited.author} ${option.cited.title} ${option.cited.year || ''}`) }));
  return (q: string): Option[] => {
    const wanted = [...new Set(wordsOf(q).filter((w) => w.length > 2))];
    if (!wanted.length) return [];
    const score = (words: string[]) => wanted.reduce((n, w) => n + (words.includes(w) ? w.length : words.some((t) => t.startsWith(w)) ? 0.7 * w.length : 0), 0) - 0.02 * words.join(' ').length;
    const ranked = options.map(({ option, words }) => ({ option, score: score(words) })).filter((o) => o.score >= 2).sort((a, b) => b.score - a.score);
    return ranked.slice(0, MAX_OPTIONS).filter((o) => o.score >= ranked[0].score * 0.4).map((o) => o.option);
  };
}
