// The books that wait in the user's Koofr. The computer leaves them there (`pack/send.py`). All that is written from here is which books this device has,
// and what the user said of the citations, of the old highlights and of the figures: each device in files of its own, which the computer puts together. Each reads what the others said.
// The boards go the same way (`boards.ts`): a file of each device for each board that it changed, and their pictures apart, once each.
import { useSyncExternalStore } from 'react';
import { tr } from './lang';
import { FILE, PICTURE, fileName, fromFile, packed, pictureName, toFile, unpacked } from './boards';
import { openBook } from './book';
import { FigureMark, isFigureMark } from './figures';
import type { KeptMark } from './old';
import { Request, apart } from './requests';
import { Shelved, allBoards, allBooks, allFigures, allKept, allRequests, boardArrived, deviceHere, fileOf, isOnlyHere, keepAnswered, keepPicture, leaving, ours, pictureOf, picturesHere, setSetting, setting, takeBoard, takeFigures, takeKept, takeRequests } from './store';

const API = 'https://app.koofr.net'; // with that of Zotero, the only addresses the page may reach: see the CSP in index.html
const FOLDER = '/Leitor do Stacks';
const PART = 1 << 23;
const TRIES = 5;

/** The password is one that the user made in Koofr for this program. It was typed here, and goes nowhere but there. */
export interface Koofr { user: string; password: string; mount: string }

interface Sent { name: string; size: number }
/** A book of the list. `id` is what `idOf` gives for its PDF. */
export interface Waiting { id: string; title: string; authors: string | null; year: number; attachment: string; made: string; pdf: Sent; package: Sent & { sha256: string } }

const basic = (user: string, password: string) => `Basic ${btoa(String.fromCharCode(...new TextEncoder().encode(`${user}:${password}`)))}`;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The message is for the user. What went wrong on the way may be tried `again`. */
class Refused extends Error { constructor(message: string, readonly again = false, readonly status = 0) { super(message); } }

async function ask(who: Pick<Koofr, 'user' | 'password'>, path: string, range?: [start: number, end: number], form?: FormData): Promise<ArrayBuffer> {
  let answer: Response;
  let body: ArrayBuffer;
  try {
    answer = await fetch(API + path, {
      method: form ? 'POST' : 'GET', body: form,
      cache: 'no-store', referrerPolicy: 'no-referrer', credentials: 'omit', signal: AbortSignal.timeout(120000),
      headers: { Authorization: basic(who.user, who.password), ...(range ? { Range: `bytes=${range[0]}-${range[1] - 1}` } : {}) },
    });
    body = await answer.arrayBuffer();
  } catch {
    throw new Refused(tr`Sem internet, ou o Koofr não respondeu.`, true);
  }
  if (answer.status === 401) throw new Refused(tr`O Koofr não aceitou o e-mail ou a senha de aplicativo.`, false, 401);
  if (!answer.ok) throw new Refused(tr`O Koofr respondeu com um erro (${answer.status}).`, answer.status === 429 || answer.status >= 500, answer.status);
  if (range && body.byteLength !== range[1] - range[0]) throw new Refused(tr`O arquivo mudou no Koofr enquanto era baixado. Procure de novo.`);
  return body;
}
const read = (k: Koofr, name: string, range?: [number, number]) => ask(k, `/content/api/v2.1/mounts/${encodeURIComponent(k.mount)}/files/get?path=${encodeURIComponent(`${FOLDER}/${name}`)}`, range);
const put = (k: Koofr, name: string, what: object) => putFile(k, name, new Blob([JSON.stringify({ format: 1, at: new Date().toISOString().replace(/\.\d+/, ''), ...what })]));
async function putFile(k: Koofr, name: string, what: Blob) {
  const form = new FormData();
  form.append('file', what, name);
  await ask(k, `/content/api/v2.1/mounts/${encodeURIComponent(k.mount)}/files/put?path=${encodeURIComponent(FOLDER)}&filename=${name}&overwrite=true&autorename=false`, undefined, form);
}
const json = (body: ArrayBuffer) => JSON.parse(new TextDecoder().decode(body));

/** Finds whether Koofr knows the user, and keeps the password if it does. */
export async function connect(user: string, password: string): Promise<Koofr> {
  const who = { user: user.trim(), password: password.trim() };
  const { mounts } = json(await ask(who, '/api/v2.1/mounts')) as { mounts: { id: string; isPrimary: boolean }[] };
  const mount = mounts.find((m) => m.isPrimary)?.id;
  if (!mount) throw new Error(tr`O Koofr não disse qual é a pasta principal da conta.`);
  await setSetting('koofr', { ...who, mount });
  return { ...who, mount };
}

/** What there is to download; nothing if the computer has not sent anything yet. */
export async function waiting(k: Koofr): Promise<Waiting[]> {
  let body: ArrayBuffer;
  try { body = await read(k, 'livros.json'); } catch (e) { if (e instanceof Refused && e.status === 404) return []; throw e; }
  const said = json(body) as { format: number; books: Waiting[] };
  if (said.format !== 1) throw new Error(tr`A lista de livros do Koofr é de outra versão. Atualize o leitor.`);
  return said.books;
}

/**
 * Tells the computer which books are here, so that Cotejo can say it. It is written only when it changed or when the user asks:
 * what they do with the books, as where they are reading, does not go.
 */
export async function tell(k: Koofr, books: Shelved[], always: boolean) {
  const here = books.map((b) => ({ id: b.id, title: b.title, attachment: b.attachment ?? '', size: b.pdfSize, made: b.packSize ? b.made ?? '' : '' })).sort((a, b) => (a.id < b.id ? -1 : 1));
  const { id, moved } = await deviceHere();
  const said = `${id} ${k.user} ${JSON.stringify(here)}`;
  if (!always && await setting('told') === said) return;
  await put(k, `tablet-${id}.json`, { books: here, moved });
  await setSetting('told', said);
}

/** A file there, to be read in parts. A part that does not come is asked again: the internet of a tablet comes and goes. */
export function there(k: Koofr, { name, size }: Sent) {
  return {
    size,
    async part(start: number, end: number): Promise<ArrayBuffer> {
      for (let n = 1; ; n++) {
        try { return await read(k, name, [start, end]); } catch (e) {
          if (e instanceof Refused && e.status === 404) throw new Error(tr`Este livro não está mais no Koofr. Procure de novo.`);
          if (!(e instanceof Refused && e.again) || n === TRIES) throw e;
          await pause(n * 2000);
        }
      }
    },
  };
}

/** Whether it may come if it is tried again later. */
export const isPassing = (e: unknown) => e instanceof Refused && e.again;

/**
 * An address that gives a file for some time without the password. What the browser brings by itself cannot carry the password, as it does not do
 * the asking before (the preflight) that `Authorization` needs. It opens the file to who has it, so it is never kept nor shown.
 */
export async function linkOf(k: Koofr, { name }: Sent): Promise<string> {
  const { link } = json(await ask(k, `/api/v2.1/mounts/${encodeURIComponent(k.mount)}/files/download?path=${encodeURIComponent(`${FOLDER}/${name}`)}`)) as { link: string };
  const to = new URL(link, API);
  if (to.origin !== API) throw new Error(to.origin); // the page may reach no other
  return to.href;
}

/** The package of a book, whole and as it was sent. */
export async function packageOf(k: Koofr, book: Waiting): Promise<File> {
  const from = there(k, book.package);
  const parts: ArrayBuffer[] = [];
  for (let at = 0; at < from.size; at += PART) parts.push(await from.part(at, Math.min(at + PART, from.size)));
  const file = new File(parts, book.package.name);
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (hash !== book.package.sha256) throw new Error(tr`O pacote mudou no Koofr enquanto era baixado. Procure de novo.`);
  return file;
}

export const account = () => setting('koofr');

// --------------------------------------------------------------------------- what the user said of the citations

const SOON = 3000;
const AGAIN = 60000;
const OFTEN = 120000; // while the reader is seen: nothing says when another device wrote something
export interface Asking { /** `off` is without Koofr: they go in the safety copy. */ state: 'off' | 'waiting' | 'sent'; trouble: string }
let asking: Asking = { state: 'off', trouble: '' };
let timer = 0;
const watching = new Set<() => void>();
const say = (state: Asking['state'], trouble = '') => { asking = { state, trouble }; watching.forEach((f) => f()); };
export const useAsking = () => useSyncExternalStore((f) => { watching.add(f); return () => { watching.delete(f); }; }, () => asking);

/** Leaves there all the requests of this device that Cotejo has not answered, in place of the last ones. False is that they did not go. */
async function send(k: Koofr, id: string): Promise<boolean> {
  const last = await setting('asked');
  /** What was said here of the old highlights and of the figures. */
  const marks = async () => {
    const mine = <T extends { theirs?: boolean }>(all: T[]) => all.flatMap(({ theirs, ...m }) => (theirs ? [] : m));
    return { kept: mine(await allKept()), figures: mine(await allFigures()) };
  };
  const now = async () => {
    const { kept, figures } = await marks();
    return `${id} ${k.user} ${JSON.stringify(ours(await allRequests()).map((r) => [r.id, !!r.withdrawn]).sort())}${[kept, figures].map((of) => (of.length ? JSON.stringify(of.map((m) => [m.key, m.at])) : '')).join('')}`;
  };
  const these = await now();
  if (last === these || (!last && these.endsWith(' []'))) { say('sent'); return true; }
  say('waiting');
  try {
    const { kept, figures } = await marks();
    // Beside the requests and not among them, as a Cotejo that does not know of them would refuse the whole file.
    await put(k, `pedidos-${id}.json`, { ...apart(await leaving()), ...(kept.length && { kept }), ...(figures.length && { figures }) });
    await setSetting('asked', these);
    if (await now() === these) say('sent'); else sendSoon();
    return true;
  } catch (e) {
    say('waiting', e instanceof Error ? e.message : String(e));
    if (!timer) timer = window.setTimeout(() => { exchange().catch(() => {}); }, AGAIN);
    return false;
  }
}

interface Listed { name: string; type: string; size: number; modified?: number; hash?: string }
/** What each of the other devices asks, as it was last read: a file that did not change is not read again. */
const heard = new Map<string, { as: string; requests: Request[]; kept: KeptMark[]; figures: FigureMark[] }>();
const KINDS: Request['what'][] = ['confirm', 'reject', 'update', 'resize', 'create', 'note'];
const changing = new Set<(books: string[]) => void>();
/** Says in which books something came from another device. */
export const watchRequests = (f: (books: string[]) => void) => { changing.add(f); return () => { changing.delete(f); }; };
const redrawn = new Set<(keys: string[]) => void>();
/** Says which boards changed, or have more of their pictures, whoever changed them. */
export const watchBoards = (f: (keys: string[]) => void) => { redrawn.add(f); return () => { redrawn.delete(f); }; };
export const boardsChanged = (keys: string[]) => redrawn.forEach((f) => f(keys));

const listed = async (k: Koofr) => (json(await ask(k, `/api/v2.1/mounts/${encodeURIComponent(k.mount)}/files/list?path=${encodeURIComponent(FOLDER)}`)) as { files: Listed[] }).files;
const asOf = (k: Koofr, { size, modified, hash }: Listed) => JSON.stringify([k.user, size, modified, hash]);
/** Brings what the other devices ask. */
async function receive(k: Koofr, id: string, files: Listed[]) {
  const others = files.filter((f) => f.type === 'file' && f.size > 0 && /^pedidos-[0-9a-f]{8}\.json$/.test(f.name) && f.name !== `pedidos-${id}.json`);
  for (const name of [...heard.keys()]) if (!others.some((f) => f.name === name)) heard.delete(name);
  for (const { name, ...f } of others) {
    const as = asOf(k, { name, ...f });
    if (heard.get(name)?.as === as) continue;
    try {
      const said = json(await read(k, name)) as { format: number; requests: Request[]; renoted?: Request[]; kept?: KeptMark[]; figures?: FigureMark[] };
      if (said.format === 1) heard.set(name, { as, kept: (said.kept ?? []).filter((m) => m.book && m.key && m.at && typeof m.kept === 'boolean'), figures: (said.figures ?? []).filter(isFigureMark), requests: [...said.requests, ...said.renoted ?? []].filter((r) => r.id && r.book && Array.isArray(r.of) && KINDS.includes(r.what)) });
    } catch (e) {
      if (e instanceof Refused && e.again) throw e; // the others wait for the internet too
    } // it was being written, and is read the next time
  }
  const theirs = [...heard.values()].flatMap((h) => h.requests);
  const books = new Set(theirs.map((r) => r.book));
  for (const b of await allBooks()) if (books.has(b.id) && b.packSize && !b.answered) await keepAnswered(b.id, b.made, (await openBook(await fileOf(b.id, 'stacks'))).answered ?? []).catch(() => {});
  const all = [...heard.values()];
  const changed = [...new Set([...await takeRequests(theirs), ...await takeKept(all.flatMap((h) => h.kept)), ...await takeFigures(all.flatMap((h) => h.figures))])];
  if (changed.length) changing.forEach((f) => f(changed));
}

/** Files of boards that could not be understood, as they were: they are not read again until they change. */
const strange = new Set<string>();
/** What a file there has, or null if it is not what its name says. What fails on the way is tried again the next time. */
async function told<T>(k: Koofr, f: Listed, work: (data: unknown) => T | Promise<T>): Promise<T | null> {
  const body = await read(k, f.name);
  try { return await work(await fromFile(body)); } catch { strange.add(f.name + asOf(k, f)); return null; }
}

/** Joins the boards with those of the others, and leaves there what they do not have. Nothing is deleted there: a board that was is told to be gone. */
async function boards(k: Koofr, id: string, files: Listed[]) {
  const there = new Map(files.filter((f) => f.type === 'file' && f.size > 0).map((f) => [f.name, f]));
  const theirs = new Map<string, Map<string, Listed>>();
  for (const f of there.values()) {
    const [, key, who] = FILE.exec(f.name) ?? [];
    if (key) theirs.set(key, (theirs.get(key) ?? new Map()).set(who, f));
  }
  const here = new Map((await allBoards()).map((b) => [b.key, b]));
  for (const key of new Set([...here.keys(), ...theirs.keys()])) {
    const last = here.get(key)?.told ?? {};
    const now = theirs.get(key) ?? new Map<string, Listed>();
    const readable = [...now].filter(([who, f]) => who !== id && !strange.has(f.name + asOf(k, f)));
    const news = readable.some(([who, f]) => last[who]?.as !== asOf(k, f));
    if (!news && Object.keys(last).every((who) => now.has(who))) continue;
    // All of them, as the version that two have in common may be only in the file of a third.
    const sides: Parameters<typeof takeBoard>[1] = {};
    if (news) for (const [who, f] of readable) {
      const versions = await told(k, f, unpacked);
      if (versions) sides[who] = { as: asOf(k, f), versions };
    }
    if (await takeBoard(key, sides, (who) => now.has(who))) boardsChanged([key]);
  }
  const pictures = await picturesHere();
  for (const board of await allBoards()) {
    const [head] = board.versions;
    if (!head.gone) for (const name of new Set(Object.values(head.scene.files))) {
      const f = there.get(name);
      if (f && !pictures.has(name) && PICTURE.test(name) && !strange.has(name + asOf(k, f))) await told(k, f, async (data) => {
        const { mimeType, dataURL } = data as { mimeType: string; dataURL: string };
        if (await pictureName({ mimeType, dataURL }) !== name) throw new Error('picture');
        await keepPicture({ name, mimeType, dataURL });
        pictures.add(name);
        boardsChanged([board.key]);
      });
      const picture = !f && await pictureOf(name);
      if (!picture) continue;
      await putFile(k, name, await toFile({ mimeType: picture.mimeType, dataURL: picture.dataURL }));
      there.set(name, { name, type: 'file', size: 1 }); // another board may have it too
    }
    if (!isOnlyHere(board)) continue;
    await putFile(k, fileName(board.key, id), await toFile(packed(board.key, id, board.versions)));
    await boardArrived(board.key, id, '', head);
  }
}

/** Both ways: ours go first, as they may exist nowhere else. */
export async function exchange(): Promise<void> {
  clearTimeout(timer);
  timer = 0;
  // Another window of the program may be sending too.
  await navigator.locks.request('stacks-leitor-koofr', async () => {
    const k = await account();
    if (!k) return say('off');
    const { id } = await deviceHere();
    if (!(await send(k, id))) return;
    const files = await listed(k);
    await receive(k, id, files);
    await send(k, id); // one of ours may have been taken back
    await boards(k, id, files);
  });
}
/** A little after the last one, as many come in a row. */
export function sendSoon() {
  clearTimeout(timer);
  timer = window.setTimeout(() => { exchange().catch(() => {}); }, SOON);
  if (asking.state === 'sent') say('waiting');
}
export function startAsking() {
  const now = () => { exchange().catch(() => {}); };
  addEventListener('online', now);
  document.addEventListener('visibilitychange', () => { if (!document.hidden || timer) now(); }); // Android may close it when it leaves
  setInterval(() => { if (!document.hidden) now(); }, OFTEN);
  now();
}
