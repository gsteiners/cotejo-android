// What the tablet keeps. The names are of this program alone: other apps at the same address share the storage of the browser.
import type { Seen } from './board/Canvas';
import { Clock, Lean, Picture, Scene as Drawing, Version, drawn, heard, join, lean, merge as mergeDrawings, packed, pruned, same, saidOf, unpacked } from './boards';
import type { Codebook } from './codes';
import { FigureMark, Framed, PackedFigures, framing, joinedFigures } from './figures';
import { Edit, Move, NewEdit, hasUnder, movedChange, movedState, movesOf } from './edits';
import type { Koofr, Waiting } from './koofr';
import { tr } from './lang';
import { KeptMark, Packed, joinedKept, keeping } from './old';
import { Change, Saved, There, chosen, compared, isNothing, isUndone, merge, nextChange, settled } from './states';
import { Request, apart, joined } from './requests';
import type { Order } from './shelf';
import type { Language } from './translate';
import type { Theme } from './View';
import { newKey, ofZotero } from './marks';
import { NoteThere, NotesThere, Written, arrived, meet, settledNote, writing } from './notes';

export type { Change, Saved, There };

const NAME = 'stacks-leitor';

export interface Shelved {
  /** Made from the PDF itself: the same file, added again, is the same book, with its highlights. */
  id: string;
  title: string;
  authors: string;
  year: number;
  /** It is an EPUB, and not a PDF. What the names here call the PDF is then the EPUB. */
  epub?: boolean;
  /** How many pages it has; 0 until a PDF without a package is opened. */
  pages: number;
  pdfSize: number;
  /** 0 when there is no package. */
  packSize: number;
  added: string;
  opened: string;
  /** Where the reading stopped: the page, from 0, and how far down it, from 0 to 1. In an EPUB, how far in the text of the chapter. */
  place: { page: number; part: number } | null;
  /** Of an EPUB, how much of its whole text is before that, from 0 to 1. */
  read?: number;
  zoom: number;
  /** The key of the PDF in Zotero, which came with the package; empty if it is not there, and missing if the package is of `FORMAT` 1. */
  attachment?: string;
  /** When the package was made. */
  made?: string;
  /** The requests that Cotejo had dealt with by then, of any device. Missing if the package came before the reader kept this. */
  answered?: string[];
  /** What the package has of the old highlights, and which of those had something done to them that says that they were gone over. Missing if it does not tell them apart, or came before the reader kept this. */
  review?: Packed & { over: string[] };
  /** What the package answered of the figures: see `PackedFigures`. */
  adjusted?: PackedFigures['adjusted'];
  /** When Zotero was last asked about this book: in whose library, and the version it had then. `missing` is that the PDF is not there. */
  zotero?: { library: string; version: number; at: string; missing?: boolean };
}

/** The user in zotero.org. The key was typed here, and goes nowhere but there. */
export interface Account { key: string; user: string; name: string; writes: boolean; /** Whether the user lets what is done here be sent. */ sending: boolean }

let opening: Promise<IDBDatabase> | undefined;
const database = () => opening ??= new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open(NAME, 7);
  // A new version of the program only adds here: what is there may not have been sent to Zotero yet.
  request.onupgradeneeded = ({ oldVersion }) => {
    if (oldVersion < 1) {
      request.result.createObjectStore('books', { keyPath: 'id' });
      request.result.createObjectStore('changes', { keyPath: ['book', 'key'] });
      request.result.createObjectStore('settings');
    }
    if (oldVersion < 2) request.result.createObjectStore('zotero', { keyPath: ['book', 'key'] });
    if (oldVersion < 3) request.result.createObjectStore('requests', { keyPath: ['book', 'id'] });
    if (oldVersion < 4) request.result.createObjectStore('kept', { keyPath: ['book', 'key'] });
    if (oldVersion < 5) {
      request.result.createObjectStore('notes', { keyPath: 'book' });
      request.result.createObjectStore('written', { keyPath: 'book' });
    }
    if (oldVersion < 6) request.result.createObjectStore('figures', { keyPath: ['book', 'key'] });
    if (oldVersion < 7) {
      request.result.createObjectStore('boards', { keyPath: 'key' });
      request.result.createObjectStore('pictures', { keyPath: 'name' });
    }
  };
  request.onsuccess = () => {
    request.result.onversionchange = () => { request.result.close(); opening = undefined; };
    resolve(request.result);
  };
  request.onerror = () => { opening = undefined; reject(request.error); };
});

type Store = 'books' | 'changes' | 'settings' | 'zotero' | 'requests' | 'kept' | 'figures' | 'notes' | 'written' | 'boards' | 'pictures';
async function read<T>(store: Store, what: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const request = what((await database()).transaction(store).objectStore(store));
  return new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}
/** It ends when what was written is on the disk. */
async function write(store: Store, what: (s: IDBObjectStore) => void): Promise<void> {
  const change = (await database()).transaction(store, 'readwrite', { durability: 'strict' });
  what(change.objectStore(store));
  return ended(change);
}
const ended = (change: IDBTransaction) => new Promise<void>((resolve, reject) => { change.oncomplete = () => resolve(); change.onabort = change.onerror = () => reject(change.error); });
/** When all that this page began to write is on the disk: a change waits for those before it in the same place. */
export const flushed = async () => { const db = await database(); await ended(db.transaction([...db.objectStoreNames], 'readwrite')); };
const got = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });

export const allBooks = () => read<Shelved[]>('books', (s) => s.getAll());
export const putBook = (b: Shelved) => write('books', (s) => s.put(b));
/** Changes some fields, and only if the book is still here. */
export const updateBook = (id: string, fields: Partial<Shelved>) => write('books', (s) => {
  const request = s.get(id) as IDBRequest<Shelved | undefined>;
  request.onsuccess = () => { if (request.result) s.put({ ...request.result, ...fields }); };
});

const ofBook = (book: string) => IDBKeyRange.bound([book], [book, []]);
export const allThere = () => read<There[]>('zotero', (s) => s.getAll());
export const allChanges = () => read<Change[]>('changes', (s) => s.getAll());
/** What was done here to a book, and how Zotero had it, as they are at one moment. */
export async function kept(book: string): Promise<{ changes: Change[]; there: There[] }> {
  const at = (await database()).transaction(['changes', 'zotero']);
  const [changes, there] = await Promise.all([got<Change[]>(at.objectStore('changes').getAll(ofBook(book))), got<There[]>(at.objectStore('zotero').getAll(ofBook(book)))]);
  return { changes, there };
}

/**
 * Reads and writes the changes and what Zotero has with nobody else in between: the user may change a highlight while it is being sent.
 * `work` waits for nothing but the database, or the transaction would end before it. The changes have their codes as they are after what was
 * done to the codes; what Zotero has goes through `moves` to be compared with them, until Zotero has that too.
 */
async function together<T>(work: (changes: IDBObjectStore, zotero: IDBObjectStore, moves: Move[], settings: IDBObjectStore) => Promise<T>): Promise<T> {
  const change = (await database()).transaction(['changes', 'zotero', 'settings'], 'readwrite', { durability: 'strict' });
  const end = ended(change);
  let done: T;
  try {
    const settings = change.objectStore('settings');
    done = await work(change.objectStore('changes'), change.objectStore('zotero'), movesOf((await codesIn(settings)).edits), settings);
  } catch (e) { end.catch(() => {}); try { change.abort(); } catch { /* it had already failed */ } throw e; }
  await end;
  return done;
}
const put = (changes: IDBObjectStore, book: string, key: string, change: Change | undefined) => { if (change) changes.put(change); else changes.delete([book, key]); };

/** Leaves some highlights as the user wants them, all of them or none. `was` is how the page had it before anything was done here: what Zotero is known to have wins over it. */
export const keepMarks = (marks: { about: { book: string; key: string; was: Saved | null; trashed: boolean }; now: Saved | null }[]) => together(async (changes, zotero, moves) => {
  for (const { about, now } of marks) {
    const id = [about.book, about.key];
    const [old, there] = [await got<Change | undefined>(changes.get(id)), await got<There | undefined>(zotero.get(id))];
    put(changes, about.book, about.key, nextChange(old, there ? { ...about, was: there.trashed ? null : movedState(there.state, moves), trashed: there.trashed } : about, now));
  }
});

/** Changes that now have what Zotero needs, by the key they had. */
export const complete = (book: string, done: Map<string, Change>) => together(async (changes) => {
  for (const [key, change] of done) {
    const old = await got<Change | undefined>(changes.get([book, key]));
    if (old?.at !== change.at) continue; // it changed meanwhile, and is completed the next time
    if (key !== change.key) {
      changes.delete([book, key]);
      const other = await got<Change | undefined>(changes.get([book, change.key]));
      if (other && other.at >= change.at) continue;
    }
    changes.put(change);
  }
});

const movedThere = (there: There | undefined, moves: Move[]) => there && { ...there, state: movedState(there.state, moves) };

/** Whether a change has all that Zotero needs. One made with a package of `FORMAT` 1 waits for a new one. */
export const canGo = (c: Change) => ofZotero(c.key) && (!c.now || !!c.now.position);
export const isWaiting = (c: Change) => canGo(c) && c.theirs === undefined && !c.problem;
/** What the user is told that waits: not what was taken back, of which it is only left to know whether it had arrived. */
export const isToSend = (c: Change) => isWaiting(c) && !isUndone(c);
/** It did not go, and only the user can say what to do. */
export const isStuck = (c: Change) => canGo(c) && !isWaiting(c);

/** What Zotero has of a book, just read. */
export const keepThere = (book: string, there: There[]) => write('zotero', (s) => { s.delete(ofBook(book)); there.forEach((t) => s.put(t)); });

/** Looks at the changes of a book over what Zotero has: some it already has, some go over what somebody did there, and some the user must choose. */
export const compare = (book: string) => together(async (changes, zotero, moves) => {
  for (const c of await got<Change[]>(changes.getAll(ofBook(book)))) {
    if (canGo(c)) put(changes, book, c.key, compared(c, movedThere(await got<There | undefined>(zotero.get([book, c.key])), moves)));
  }
});

/** Notes what is about to be sent, as the answer may never come, or the user may take it back before it does. Gives what is still to be sent: what changed since it was read is left for the next time. */
export const trying = (these: Change[]) => together(async (changes, _, moves) => {
  const still: Change[] = [];
  for (const c of these) {
    const latest = await got<Change | undefined>(changes.get([c.book, c.key]));
    if (latest?.at !== c.at) continue;
    changes.put({ ...latest, tried: movedState(c.now, moves) });
    still.push(c);
  }
  return still;
});

/** Zotero has this now. */
export const settle = (sent: Change, there: There) => together(async (changes, zotero, moves) => {
  zotero.put(there);
  const latest = await got<Change | undefined>(changes.get([sent.book, sent.key]));
  if (latest) put(changes, sent.book, sent.key, settled(latest, movedState(sent.now, moves), movedThere(there, moves)!));
});

/** Zotero refused this, and does not have it. If it changed while it was being sent, it goes again as it is now. */
export const refuse = (sent: Change, problem: string) => together(async (changes) => {
  const latest = await got<Change | undefined>(changes.get([sent.book, sent.key]));
  if (!latest) return;
  const { tried: _, ...rest } = latest;
  if (latest.at === sent.at) changes.put({ ...rest, problem }); else put(changes, sent.book, sent.key, isNothing(rest) ? undefined : rest);
});

/** What the user decided about a change that could not go: one side or, of what was refused, to try again or to leave it as it is in Zotero. */
export const decide = ({ book, key }: Change, what: 'mine' | 'theirs' | 'again' | 'drop') => together(async (changes, zotero, moves) => {
  const c = await got<Change | undefined>(changes.get([book, key]));
  if (!c) return;
  if (what === 'drop') return void changes.delete([book, key]);
  if (what === 'again') { const { problem: _, ...rest } = c; return void changes.put(rest); }
  const next = chosen(c, what, movedThere(await got<There | undefined>(zotero.get([book, key])), moves), newKey);
  changes.delete([book, key]);
  if (next) changes.put(next);
});

// --------------------------------------------------------------------------- the codes themselves

/** Whose codes these are, what was last read of them, and what was done to them here and Zotero does not have. */
export interface KeptCodes { library: string; account: Account | undefined; book: Codebook | undefined; edits: Edit[] }
async function codesIn(settings: IDBObjectStore): Promise<KeptCodes> {
  const [account, last, edits = []] = await Promise.all([got<Account | undefined>(settings.get('account')), got<Codebook | undefined>(settings.get('codebook')), got<Edit[] | undefined>(settings.get('edits'))]);
  // Without an account, they are still of the last one there was.
  const library = account ? `users/${account.user}` : last?.library ?? '';
  return { library, account, book: last?.library === library ? last : undefined, edits: edits.filter((e) => !e.library || e.library === library) };
}
export const keptCodes = async () => codesIn((await database()).transaction('settings').objectStore('settings'));
const allEdits = async (settings: IDBObjectStore) => (await got<Edit[] | undefined>(settings.get('edits'))) ?? [];

/** Keeps what was done to the codes. A move also goes through the changes to highlights that wait, so that these say nothing of the old names. */
export const addEdits = (these: NewEdit[]) => together(async (changes, _, __, settings) => {
  const { library, book } = await codesIn(settings);
  const all = await allEdits(settings);
  const made: Edit[] = [];
  for (const e of these) {
    // Later than what it is done over, also when the clock of another computer is ahead.
    const at = Math.max(Date.now(), (all.at(-1)?.at ?? 0) + 1, ...[...(book?.meta.values() ?? [])].map((m) => m.updatedAt + 1));
    const edit: Edit = { ...e, id: newKey(), library, at };
    if (edit.what === 'move') {
      edit.before = [];
      for (const c of await got<Change[]>(changes.getAll())) {
        const next = movedChange(c, [edit]);
        if (next === c) continue;
        edit.before.push(c);
        put(changes, c.book, c.key, isNothing(next) ? undefined : next);
      }
    }
    all.push(edit);
    made.push(edit);
  }
  settings.put(all, 'edits');
  return made;
});

/** The note is about to be written with these. False is that one was taken back meanwhile, and none is noted. */
export const noteGoes = (ids: string[]) => together(async (_, __, ___, settings) => {
  const all = await allEdits(settings);
  if (!ids.every((id) => all.some((e) => e.id === id))) return false;
  settings.put(all.map((e) => (e.what !== 'move' && ids.includes(e.id) ? { ...e, stage: 'started' } : e)), 'edits');
  return true;
});

/** Takes these back, if it is certain that Zotero has nothing of them: all, or none. What was done since to the highlights stays. */
export const takeBack = (ids: string[]) => together(async (changes, _, __, settings) => {
  const all = await allEdits(settings);
  const these = all.filter((e) => ids.includes(e.id));
  if (these.length !== ids.length || these.some((e) => e.stage)) return false;
  for (const e of these.reverse()) if (e.what === 'move') for (const old of e.before ?? []) {
    const latest = await got<Change | undefined>(changes.get([old.book, old.key]));
    const then = movedChange(old, [e]);
    const back = <S extends Saved | null | undefined>(was: S, moved: S, now: S) => (was && moved && now ? merge(moved, was, now)[0] : now);
    const tried = back(old.tried, then.tried, latest?.tried);
    changes.put(!latest ? old : latest.at === old.at ? { ...old, tried } : { ...latest, tried, was: back(old.was, then.was, latest.was), now: back(old.now, then.now, latest.now) });
  }
  settings.put(all.filter((e) => !ids.includes(e.id)), 'edits');
  return true;
});

/** How far a move is in Zotero. False is that it was taken back meanwhile. When it is done, what was read of Zotero is as Zotero is now, also in the books that are not asked at this time. */
export const moveIs = (id: string, stage: 'started' | 'done') => together(async (_, zotero, __, settings) => {
  const all = await allEdits(settings);
  const move = all.find((e) => e.id === id);
  if (move?.what !== 'move') return false;
  const { before: ___, ...rest } = move; // it cannot be taken back any more
  settings.put(all.map((e) => (e === move ? { ...rest, stage } : e)), 'edits');
  if (stage === 'done') for (const t of await got<There[]>(zotero.getAll())) {
    const state = movedState(t.state, [move]);
    if (state !== t.state) zotero.put({ ...t, state, tags: state.tags.map((tag) => t.tags.find((o) => o.tag === tag) ?? { tag }) });
  }
  return true;
});

/** The codes as Zotero has them now, with these edits in them. */
export const keepCodebook = (book: Codebook, done: string[]) => together(async (_, __, ___, settings) => {
  settings.put(book, 'codebook');
  settings.put((await allEdits(settings)).filter((e) => !done.includes(e.id)), 'edits');
});

/** How many highlights of the books of this device have a code, or one under it. */
export const marksWith = (key: string) => together(async (changes, zotero, moves) => {
  const now = new Map((await got<There[]>(zotero.getAll())).filter((t) => !t.trashed).map((t) => [`${t.book}/${t.key}`, movedState(t.state, moves)]));
  for (const c of await got<Change[]>(changes.getAll())) if (c.now) now.set(`${c.book}/${c.key}`, c.now); else now.delete(`${c.book}/${c.key}`);
  return new Set([...now].filter(([, s]) => hasUnder(s.tags, key)).map(([id]) => id));
});

// --------------------------------------------------------------------------- requests to correct citations

export const allRequests = () => read<Request[]>('requests', (s) => s.getAll());
export const requestsOf = (book: string) => read<Request[]>('requests', (s) => s.getAll(ofBook(book)));
/** Those that this device says to Cotejo; the others are said by who made them. */
export const ours = (requests: Request[]) => requests.filter((r) => !r.theirs);
/** Changes the requests of a book, as they are at that moment: they may be on their way to the computer. Gives them as they were left. */
export async function changeRequests(book: string, work: (old: Request[]) => Request[]): Promise<Request[]> {
  const change = (await database()).transaction('requests', 'readwrite', { durability: 'strict' });
  const end = ended(change);
  const store = change.objectStore('requests');
  const old = await got<Request[]>(store.getAll(ofBook(book)));
  const next = work(old);
  old.filter((r) => !next.some((n) => n.id === r.id)).forEach((r) => store.delete([book, r.id]));
  next.filter((n) => !old.includes(n)).forEach((n) => store.put(n));
  await end;
  return next;
}
/** All of ours, about to leave: from now on the computer may have them, even if the answer is lost. */
export async function leaving(): Promise<Request[]> {
  const change = (await database()).transaction('requests', 'readwrite', { durability: 'strict' });
  const end = ended(change);
  const store = change.objectStore('requests');
  const all = ours(await got<Request[]>(store.getAll())).map((r) => ({ ...r, sent: true }));
  all.forEach((r) => store.put(r));
  await end;
  return all;
}
/** What Cotejo has dealt with is in the package, as it was left there, and is not asked any more. */
export const forgetAnswered = (book: string, ids: string[] = []) => changeRequests(book, (old) => old.filter((r) => !ids.includes(r.id)));
/** What a package answered, for one that came before this was kept. */
export const keepAnswered = (book: string, made: string | undefined, answered: string[]) => write('books', (s) => {
  const request = s.get(book) as IDBRequest<Shelved | undefined>;
  request.onsuccess = () => { const b = request.result; if (b && !b.answered && b.made === made) s.put({ ...b, answered }); };
});
/**
 * Takes what the other devices ask, and gives the books where something changed. What is new comes only to a book of which it is known what its
 * package answered, or what Cotejo has done already would come back; what we have is taken back wherever it is.
 */
export async function takeRequests(theirs: Request[]): Promise<string[]> {
  const change = (await database()).transaction(['books', 'requests'], 'readwrite', { durability: 'strict' });
  const end = ended(change);
  const store = change.objectStore('requests');
  const [books, all] = await Promise.all([got<Shelved[]>(change.objectStore('books').getAll()), got<Request[]>(store.getAll())]);
  const answered = new Map(books.map((b) => [b.id, b.answered]));
  const changed: string[] = [];
  for (const book of new Set([...all, ...theirs].map((r) => r.book))) {
    const old = all.filter((r) => r.book === book);
    const here = new Set(old.map((r) => r.id));
    const next = joined(old, theirs.filter((r) => r.book === book && (answered.get(book) || here.has(r.id))), answered.get(book));
    const [gone, put] = [old.filter((r) => !next.some((n) => n.id === r.id)), next.filter((n) => !old.includes(n))];
    gone.forEach((r) => store.delete([book, r.id]));
    put.forEach((r) => store.put(r));
    if (gone.length + put.length) changed.push(book);
  }
  await end;
  return changed;
}

// --------------------------------------------------------------------------- old highlights that stay as they are

export const allKept = () => read<KeptMark[]>('kept', (s) => s.getAll());
export const keptOf = (book: string) => read<KeptMark[]>('kept', (s) => s.getAll(ofBook(book)));
/** Changes what is kept of a book, as it is at that moment, and gives it as it was left. */
const changeKept = (book: string, work: (old: KeptMark[]) => KeptMark[]) => changeSaid('kept', book, work);
/** The same of the figures, which are kept in the same way. */
async function changeSaid<T extends { book: string; key: string }>(where: 'kept' | 'figures', book: string, work: (old: T[]) => T[]): Promise<T[]> {
  const change = (await database()).transaction(where, 'readwrite', { durability: 'strict' });
  const end = ended(change);
  const store = change.objectStore(where);
  const old = await got<T[]>(store.getAll(ofBook(book)));
  const next = work(old);
  old.filter((m) => !next.some((n) => n.key === m.key)).forEach((m) => store.delete([book, m.key]));
  next.filter((n) => !old.includes(n)).forEach((n) => store.put(n));
  await end;
  return next;
}
/** The user says of some highlights that they stay as they are, or no longer. */
export const keepAsIs = (book: string, packed: Packed, marks: { key: string; kept: boolean }[]) => changeKept(book, (old) => {
  const now = keeping(old, packed, book, marks);
  return [...old.filter((m) => !now.some((n) => n.key === m.key)), ...now];
});
/** What a package knows is not said any more. */
export const forgetKept = (book: string, packed: Packed) => changeKept(book, (old) => joinedKept(old, [], packed));
/** Takes what the other devices say, and gives the books where something changed. What is of a book that is not here is heard again when it is. */
export async function takeKept(theirs: KeptMark[]): Promise<string[]> {
  const changed: string[] = [];
  for (const { id, review = {} } of await allBooks()) {
    const said = theirs.filter((m) => m.book === id);
    if (!said.length) continue;
    let before: KeptMark[] = [];
    const now = await changeKept(id, (old) => joinedKept(before = old, said, review));
    if (now.length !== before.length || now.some((m) => !before.includes(m))) changed.push(id);
  }
  return changed;
}

/** Where the user drew the figures of the PDFs, by their captions, while no package has it. */
export const allFigures = () => read<FigureMark[]>('figures', (s) => s.getAll());
export const figuresSaid = (book: string) => read<FigureMark[]>('figures', (s) => s.getAll(ofBook(book)));
export const sayFigure = (about: Pick<FigureMark, 'book' | 'about'>, packed: PackedFigures, now: Framed) => changeSaid<FigureMark>('figures', about.book, (old) => {
  const mark = framing(old, packed, about, now);
  return [...old.filter((m) => m.key !== mark.key), mark];
});
export const forgetFigures = (book: string, packed: Parameters<typeof joinedFigures>[2]) => changeSaid<FigureMark>('figures', book, (old) => joinedFigures(old, [], packed));
/** As `takeKept`. */
export async function takeFigures(theirs: FigureMark[]): Promise<string[]> {
  const changed: string[] = [];
  for (const { id, adjusted } of await allBooks()) {
    const said = theirs.filter((m) => m.book === id);
    if (!said.length) continue;
    let before: FigureMark[] = [];
    const now = await changeSaid<FigureMark>('figures', id, (old) => joinedFigures(before = old, said, { adjusted }));
    if (now.length !== before.length || now.some((m) => !before.includes(m))) changed.push(id);
  }
  return changed;
}

// --------------------------------------------------------------------------- the notes of the works

/** What is kept of the notes of a book: what Zotero had when it was last asked, and what was written here and it does not have, of which there is one at most. */
export interface KeptNotes { there: NotesThere | undefined; written: Written | undefined }
export const allWritten = () => read<Written[]>('written', (s) => s.getAll());
/** Reads and writes both with nobody else in between, as `together`: somebody may be writing while the note is sent. `work` gives how what was written stays: null when there is nothing left of it, and undefined when nothing changes. */
async function withNotes(book: string, work: (kept: KeptNotes, notes: IDBObjectStore) => Written | null | undefined): Promise<KeptNotes> {
  const change = (await database()).transaction(['notes', 'written'], 'readwrite', { durability: 'strict' });
  const end = ended(change);
  const [notes, written] = [change.objectStore('notes'), change.objectStore('written')];
  const [there, w] = await Promise.all([got<NotesThere | undefined>(notes.get(book)), got<Written | undefined>(written.get(book))]);
  const next = work({ there, written: w }, notes);
  if (next) written.put(next); else if (next === null) written.delete(book);
  const now = await got<NotesThere | undefined>(notes.get(book));
  await end;
  return { there: now, written: next === undefined ? w : next ?? undefined };
}
export async function notesOf(book: string): Promise<KeptNotes> {
  const at = (await database()).transaction(['notes', 'written']);
  const [there, written] = await Promise.all([got<NotesThere | undefined>(at.objectStore('notes').get(book)), got<Written | undefined>(at.objectStore('written').get(book))]);
  return { there, written };
}
/** What Zotero has, just read. `lost` is what became there of the note that is written here, when it is not among them. */
export const keepNotes = (there: NotesThere, lost: 'missing' | 'trashed') => withNotes(there.book, ({ written: w }, notes) => {
  notes.put(there);
  return w && meet(w, there.all.find((n) => n.key === w.key)?.html ?? null, lost === 'trashed');
});
/** Keeps what was written over the note as it was: `over`. */
export const writeNote = (book: string, over: { key: string; html: string }, html: string, problem = '') => withNotes(book, (kept) => {
  const next = writing({ book, ...kept, over, html, key: newKey(), now: Date.now() });
  return next && problem ? { ...next, problem } : next;
});
/** What the user decided about a note that could not go. */
export const decideNote = (book: string, side: 'mine' | 'theirs') => withNotes(book, ({ written: w }) => w && settledNote(w, side, newKey));
/** The note is about to be sent, and the answer may never come. False is that it changed since it was read. */
export async function noteLeaves(w: Written): Promise<boolean> {
  let same = false;
  await withNotes(w.book, ({ written: now }) => { same = !!now && now.key === w.key && now.at === w.at && now.mine === w.mine; return same ? { ...now!, sent: w.mine } : undefined; });
  return same;
}
/** Zotero has it now, as `note`. */
export const noteArrived = (sent: Written, note: NoteThere) => withNotes(sent.book, ({ there, written: w }, notes) => {
  if (there) notes.put({ ...there, all: [...there.all.filter((n) => n.key !== note.key), note] });
  return w?.key === sent.key ? arrived(w, sent, note.html) : undefined;
});
/** Zotero refused it, and does not have it. If it changed meanwhile, it goes again as it is now. */
export const noteRefused = (sent: Written, problem: string) => withNotes(sent.book, ({ written: w }) => {
  if (w?.key !== sent.key) return undefined;
  const { sent: _, ...rest } = w;
  return rest.mine === sent.mine ? { ...rest, problem } : rest;
});

// --------------------------------------------------------------------------- the boards

/** What somebody's file in Koofr said when it was last read, or written if it is ours. `as` tells whether it changed. */
interface Told { as: string; clock: Clock; said: string }
/**
 * A board, by the key that it has in Cotejo too. Of its versions, the first is the newest and the others are those from which another device, or the
 * computer, may have gone on: without them, what was deleted here would come back. `told` is by who has the file.
 */
export interface Board { key: string; versions: Version[]; told: Record<string, Told> }
/** Its name in Koofr says what it has. */
export interface KeptPicture extends Picture { name: string }

export const allBoards = () => read<Board[]>('boards', (s) => s.getAll());
export const boardOf = (key: string) => read<Board | undefined>('boards', (s) => s.get(key));
/** Whether what is newest in a board is in no file of Koofr, and so may exist only here. */
export const isOnlyHere = (b: Board) => !Object.values(b.told).some((t) => t.said === saidOf(b.versions[0]));
export const pictureOf = (name: string) => read<KeptPicture | undefined>('pictures', (s) => s.get(name));
export const picturesHere = async () => new Set(await read('pictures', (s) => s.getAllKeys()) as string[]);
export const keepPicture = (picture: KeptPicture) => write('pictures', (s) => s.put(picture));

/** Changes a board as it is at that moment, which may not be how the page had it. Undefined leaves it as it was. */
async function changeBoard(key: string, work: (old: Board | undefined) => Board | undefined, pictures: KeptPicture[] = []): Promise<Board | undefined> {
  const change = (await database()).transaction(['boards', 'pictures'], 'readwrite', { durability: 'strict' });
  const end = ended(change);
  const store = change.objectStore('boards');
  const old = await got<Board | undefined>(store.get(key));
  let next: Board | undefined;
  try { next = work(old); } catch (e) { end.catch(() => {}); change.abort(); throw e; }
  if (next) store.put(next);
  pictures.forEach((p) => change.objectStore('pictures').put(p));
  await end;
  return next ?? old;
}
const newest = (key: string, head: Version, known: Version[], told: Board['told']): Board => ({ key, told, versions: pruned(head, known, Object.values(told).map((t) => t.clock)) });

/**
 * Keeps what the user drew, or that they deleted the board (`gone`), as a version of this device: from then on it is what goes to Koofr. `over` is the
 * version it was drawn over: if another came meanwhile, both are joined, and what is given is what there is to show. A null `key` is a new board.
 */
export async function keepDrawing(key: string | null, over: Version | undefined, name: string, scene: Drawing, gone = false): Promise<Board> {
  const told = await lean(scene, over?.scene);
  return keepLean(key, over, name, told.scene, told.pictures, gone);
}
/** The same with a drawing that is already as it is told, and only its new pictures. */
export async function keepLean(key: string | null, over: Version | undefined, name: string, scene: Lean, pictures: Map<string, Picture> = new Map(), gone = false): Promise<Board> {
  const { id } = await deviceHere();
  key ??= [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  return (await changeBoard(key, (old) => {
    const head = old?.versions[0];
    const late = head && over && saidOf(head) !== saidOf(over);
    const now = drawn(head, id, new Date().toISOString().replace(/\.\d+/, ''), late && name === over.name ? head.name : name, late ? mergeDrawings(over.scene, scene, head.scene).scene as Lean : scene, gone);
    return head && same(head, now) ? undefined : newest(key!, now, [...old?.versions ?? [], now], old?.told ?? {});
  }, [...pictures].map(([name, p]) => ({ name, ...p }))))!;
}
/** Takes what the files of the others say, all of those there are of a board. Gives whether the drawing changed. */
export async function takeBoard(key: string, sides: Record<string, { as: string; versions: Version[] }>, still: (who: string) => boolean): Promise<boolean> {
  let changed = false;
  await changeBoard(key, (old) => {
    const known = [...old?.versions ?? [], ...Object.values(sides).flatMap((s) => s.versions)];
    const head = heard(old?.versions[0], known, Object.values(sides).map((s) => s.versions[0]));
    if (!head) return undefined;
    changed = !old || saidOf(head) !== saidOf(old.versions[0]);
    const told = Object.fromEntries(Object.entries(old?.told ?? {}).filter(([who]) => still(who)));
    for (const [who, { as, versions: [v] }] of Object.entries(sides)) told[who] = { as, clock: v.clock, said: saidOf(v) };
    return newest(key, head, known, told);
  });
  return changed;
}
/** Our file is in Koofr now, with this version as the newest. */
export const boardArrived = (key: string, who: string, as: string, sent: Version) => changeBoard(key, (old) => old && { ...old, told: { ...old.told, [who]: { as, clock: sent.clock, said: saidOf(sent) } } });

/** `reading` is the book that is open, `tries` how many times it began to be opened by itself and did not get there, `copied` when the last safety copy was made, `recent` the keys of the last codes used, `told` the last list of books that went to Koofr, `asked` the last requests, `device` which one of the user's devices this is, `theme` the paper that books are read on, `order` that of the books in the library, `edits` what was done to the codes and Zotero does not have, `awake` whether the screen stays on while a book is open, `share` how much of the screen the second view has, `hideEmpty` whether the tree of the codes shows only those the book has, and `remarks` whether the margin says where there are comments, which it does until the user says no. */
interface Settings { /** What was asked from Koofr and is not here yet. */ coming: Coming[]; reading: string; tries: number; copied: string; account: Account; codebook: Codebook; edits: Edit[]; hideEmpty: boolean; remarks: boolean; recent: string[]; koofr: Koofr; told: string; asked: string; device: Device; theme: Theme; awake: boolean; share: number; order: Order; translateInto: Language; /** The board that is open, to be opened again if Android closes the page, and how many times it began to be and did not get there. */ boardOpen: BoardOpen; boardTries: number; /** Where each board is looked at, by its key. */ seen: Record<string, Seen> }
export interface BoardOpen { key: string; /** It has all of the screen. */ full: boolean }
export const setting = <K extends keyof Settings>(name: K) => read<Settings[K] | undefined>('settings', (s) => s.get(name));
export const setSetting = <K extends keyof Settings>(name: K, value: Settings[K] | undefined) => write('settings', (s) => { if (value === undefined) s.delete(name); else s.put(value, name); });

/** A book, or only its package, on its way from Koofr (`bring.ts`). It is kept so that it goes on if Android closes the page. */
export interface Coming {
  id: string;
  wanted: Waiting;
  /** Its package is here, and it is this kind of file that is missing. */
  kind?: 'pdf' | 'epub';
  /** The browser was given that file to bring by itself. */
  behind?: boolean;
  /** The browser could not: this page brings it. */
  here?: boolean;
  /** The user gave it up in the notice of Android: `sw.js` writes this. */
  off?: boolean;
}
export const allComing = async () => (await setting('coming')) ?? [];
/** In one transaction, as another window or `sw.js` may be changing it. */
export const changeComing = (work: (old: Coming[]) => Coming[]) => write('settings', (s) => {
  const request = s.get('coming') as IDBRequest<Coming[] | undefined>;
  request.onsuccess = () => { s.put(work(request.result ?? []), 'coming'); };
});

/** `moved` is that, before each device had files of its own in Koofr, this one wrote those that were for all. */
export interface Device { id: string; moved: boolean }
/** Which device this is, for the computer to tell them apart: a number drawn the first time, that says nothing of it. */
export async function deviceHere(): Promise<Device> {
  const change = (await database()).transaction('settings', 'readwrite', { durability: 'strict' }); // one alone, or two that ask at once would draw two
  const end = ended(change);
  const store = change.objectStore('settings');
  let device = await got<Device | undefined>(store.get('device'));
  if (!device) {
    const id = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
    device = { id, moved: await got(store.get('told')) !== undefined };
    store.put(device, 'device');
  }
  await end;
  return device;
}

// --------------------------------------------------------------------------- files

const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(NAME, { create: true });
type FileKind = 'pdf' | 'epub' | 'stacks';
export const fileOf = async (id: string, kind: FileKind) => (await (await folder()).getFileHandle(`${id}.${kind}`)).getFile();

/** Something to be kept, read a part at a time: a file, or one that is still far. */
export interface Source { size: number; part: (start: number, end: number) => Promise<ArrayBuffer> }
export const local = (file: File): Source => ({ size: file.size, part: (start, end) => file.slice(start, end).arrayBuffer() });

/** Copies a file, a part at a time. The one that was there stays until the new one is whole. */
export async function keepFile(id: string, kind: FileKind, from: Source, progress: (part: number) => void) {
  const files = await folder();
  const name = `${id}.${kind}`;
  const handle = await files.getFileHandle(name, { create: true });
  const to = await handle.createWritable();
  try {
    for (let at = 0; at < from.size; at += 1 << 23) {
      progress(at / from.size);
      await to.write(await from.part(at, Math.min(at + (1 << 23), from.size)));
    }
    await to.close();
  } catch (e) {
    await to.abort().catch(() => {});
    if (!(await handle.getFile()).size) await files.removeEntry(name).catch(() => {}); // there was none before
    throw e;
  }
}
/** Keeps what the browser brought by itself, unless it is here already: `sw.js` does the same, under the same lock, as the page may be closed by then. */
export const keepBrought = (id: string, kind: FileKind, body: ReadableStream<Uint8Array>) => navigator.locks.request(STORING, async () => {
  if (await sizeHere(id, kind)) { await body.cancel(); return; }
  const to = await (await (await folder()).getFileHandle(`${id}.${kind}`, { create: true })).createWritable();
  await body.pipeTo(to); // it is whole or it is not there, as above
});
/** Waits until `sw.js` is not keeping anything. */
export const brought = () => navigator.locks.request(STORING, () => {});
const STORING = 'stacks-leitor-guardar';
/** How much there is of a file: 0 if it is not here, or did not come whole. */
export const sizeHere = (id: string, kind: FileKind) => fileOf(id, kind).then((f) => f.size, () => 0);
/** Takes away a file that turned out not to be of the book. */
export const dropFile = async (id: string, kind: FileKind) => (await folder()).removeEntry(`${id}.${kind}`).catch(() => {});

// What the translator needs, in a folder of its own. It can always come again.
const languages = async (create = false) => (await folder()).getDirectoryHandle('idiomas', { create });
/** By its name, or null. What is looked for in a list of the folder may be missed, if others come and go meanwhile. */
export async function pieceOf(name: string): Promise<File | null> {
  const file = await languages().then((from) => from.getFileHandle(name)).then((h) => h.getFile()).catch(() => null);
  return file?.size ? file : null; // an empty one was not finished
}
/** All there are, with their sizes: to count them or to delete them. */
export async function piecesKept(): Promise<Map<string, number>> {
  const kept = new Map<string, number>();
  const from = await languages().catch(() => null);
  if (!from) return kept; // nothing ever came
  for await (const entry of (from as unknown as { values: () => AsyncIterable<FileSystemHandle> }).values()) {
    const file = await (entry as FileSystemFileHandle).getFile().catch(() => null);
    if (file) kept.set(entry.name, file.size);
  }
  return kept;
}
export async function keepPiece(name: string, body: ArrayBuffer) {
  const to = await (await (await languages(true)).getFileHandle(name, { create: true })).createWritable();
  try {
    await to.write(body);
    await to.close();
  } catch (e) {
    await to.abort().catch(() => {});
    await dropPiece(name);
    throw e;
  }
}
export const dropPiece = async (name: string) => languages().then((from) => from.removeEntry(name)).catch(() => {});

/** The book leaves; what was done in it and is not in Zotero stays, and is there if it comes back. */
export async function removeBook(id: string) {
  await write('books', (s) => s.delete(id));
  await write('zotero', (s) => s.delete(ofBook(id)));
  await write('notes', (s) => s.delete(id));
  const files = await folder();
  for (const kind of ['pdf', 'epub', 'stacks']) await files.removeEntry(`${id}.${kind}`).catch(() => {});
}

/** The same file gives the same id: its size, and what is in its beginning and its end, where every change to a PDF shows, and to an EPUB, as the list of what is in it is at the end. */
export async function idOf(pdf: File): Promise<string> {
  const part = 1 << 20;
  const said = new Blob([`${pdf.size}:`, pdf.slice(0, part), pdf.slice(Math.max(part, pdf.size - part))]);
  const hash = await crypto.subtle.digest('SHA-256', await said.arrayBuffer());
  return [...new Uint8Array(hash).slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// --------------------------------------------------------------------------- safety copy

interface Copy { boards?: ReturnType<typeof packed>[]; pictures?: KeptPicture[]; program: typeof NAME; format: 1; at: string; books: Pick<Shelved, 'id' | 'title' | 'authors' | 'year' | 'pdfSize'>[]; changes: Change[]; requests?: Request[]; renoted?: Request[]; kept?: KeptMark[]; figures?: FigureMark[]; edits?: Edit[]; notes?: Written[] }

/** Cotejo reads the requests of this same file, for who does not use Koofr. */
export async function safetyCopy(): Promise<File> {
  const at = new Date().toISOString();
  const books = (await allBooks()).map(({ id, title, authors, year, pdfSize }) => ({ id, title, authors, year, pdfSize }));
  const copy: Copy = { program: NAME, format: 1, at, books, changes: await allChanges(), ...apart(await leaving()), kept: (await allKept()).filter((m) => !m.theirs), figures: (await allFigures()).filter((m) => !m.theirs), edits: await setting('edits'), notes: await allWritten(),
    boards: (await allBoards()).map((b) => packed(b.key, '', b.versions)), pictures: await read<KeptPicture[]>('pictures', (s) => s.getAll()) };
  return new File([JSON.stringify(copy)], tr`cópia do leitor ${at.slice(0, 16).replace('T', ' ').replace(':', 'h')}.json`, { type: 'application/json' });
}

/** Puts back what a copy has. What is here is kept, unless the copy has something newer. */
export async function restore(file: File): Promise<number> {
  let copy: Copy;
  try { copy = JSON.parse(await file.text()); } catch { throw new Error(tr`“${file.name}” não é uma cópia do leitor.`); }
  if (copy?.program !== NAME || !Array.isArray(copy.changes)) throw new Error(tr`“${file.name}” não é uma cópia do leitor.`);
  if (copy.format !== 1) throw new Error(tr`Esta cópia é de uma versão mais nova do leitor. Atualize-o primeiro.`);
  const here = new Map((await allChanges()).map((c) => [`${c.book}/${c.key}`, c.at]));
  const newer = copy.changes.filter((c) => (here.get(`${c.book}/${c.key}`) ?? '') < c.at);
  // Only what was done: how it stood with Zotero then says nothing about now.
  await write('changes', (s) => newer.forEach(({ book, key, was, now, at }) => s.put({ book, key, was, now, at })));
  // If the user has said anything else of the citations of a book since, that is what counts.
  const all = await allRequests();
  const [asked, known] = [new Set(ours(all).map((r) => r.book)), new Set(all.map((r) => r.id))]; // one that another device says is here already, as it is now
  const requests = [...copy.requests ?? [], ...copy.renoted ?? []].filter((r) => !asked.has(r.book) && !known.has(r.id));
  await write('requests', (s) => requests.forEach((r) => s.put(r)));
  const said = new Map((await allKept()).map((m) => [`${m.book}/${m.key}`, m.at]));
  const marks = (copy.kept ?? []).filter((m) => (said.get(`${m.book}/${m.key}`) ?? '') < m.at);
  await write('kept', (s) => marks.forEach((m) => s.put(m)));
  const drawn = new Map((await allFigures()).map((m) => [`${m.book}/${m.key}`, m.at]));
  const figures = (copy.figures ?? []).filter((m) => (drawn.get(`${m.book}/${m.key}`) ?? '') < m.at);
  await write('figures', (s) => figures.forEach((m) => s.put(m)));
  // The same with the codes. What Zotero already had when the copy was made is not in it.
  const edits = (await setting('edits'))?.length ? [] : copy.edits ?? [];
  if (edits.length) await setSetting('edits', edits);
  // And with the reading notes: how each stood with Zotero then is only of use to compare it with what is there now.
  const writtenHere = new Set((await allWritten()).map((w) => w.book));
  const notes = (copy.notes ?? []).filter((w) => !writtenHere.has(w.book));
  await write('written', (s) => notes.forEach((w) => s.put(w)));
  // Boards are joined, and not chosen: a copy that knows less than what is here changes nothing.
  const pictures = copy.pictures ?? [];
  await write('pictures', (s) => pictures.forEach((p) => s.put(p)));
  let boards = 0;
  for (const told of copy.boards ?? []) {
    const versions = unpacked(told);
    await changeBoard(told.board, (old) => {
      const known = [...old?.versions ?? [], ...versions];
      const head = old ? join(old.versions[0], versions[0], known) : versions[0];
      if (old && saidOf(head) === saidOf(old.versions[0])) return undefined;
      boards++;
      return newest(told.board, head, known, old?.told ?? {});
    });
  }
  return newer.length + requests.filter((r) => !r.withdrawn).length + marks.length + figures.length + edits.length + notes.length + boards;
}
