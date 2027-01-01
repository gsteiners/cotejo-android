// Brings the books from Koofr while something else is done: another book is read, or the reader is not even on the screen. What was asked for is kept
// (`coming`, in `store.ts`), and goes on when the reader opens again. The package comes first, in the page: it is small, and says whether the book may
// be here. The file of the book is given to the browser (Background Fetch), which shows it among the notices of Android and goes on with the screen
// off or the reader closed. `sw.js` keeps what comes then, and here the book is put in the library. Chrome means to take Background Fetch away one
// day, and the browser or Koofr may refuse it: then the page brings the file in parts, which stops while the reader is not seen.
import { useSyncExternalStore } from 'react';
import { stayAwake } from './awake';
import type { Wanted } from './Downloads';
import { Koofr, account, isPassing, linkOf, packageOf, there } from './koofr';
import { tr } from './lang';
import { aboutPack, fresh, keepPack, packOf, refused, said, settlePack } from './packs';
import { Coming, allBooks, allComing, brought, changeComing, dropFile, fileOf, idOf, keepBrought, keepFile, local, putBook, sizeHere, updateBook } from './store';

interface Bringing {
  /** What was asked for and is not here yet. */
  coming: Coming[];
  /** What is being done, if anything is. */
  doing: string;
  /** The browser does it, and the reader may be closed. */
  behind: boolean;
  problems: string[];
  /** Grows when a book, or a new package, is in its place. */
  turn: number;
}
let state: Bringing = { coming: [], doing: '', behind: false, problems: [], turn: 0 };
const seeing = new Set<() => void>();
const say = (more: Partial<Bringing>) => { state = { ...state, ...more }; seeing.forEach((f) => f()); };
export const useBringing = () => useSyncExternalStore((f) => { seeing.add(f); return () => { seeing.delete(f); }; }, () => state);
export const isComing = ({ coming }: Bringing, id: string | undefined) => coming.some((c) => c.id === id);
export const forgetProblems = () => say({ problems: [] });

const TURN = 'stacks-leitor-baixar'; // one window at a time
const OURS = 'livros-';
const SOON = 3000; // ms for `sw.js` to begin keeping what has just come

/** What the page itself is bringing. */
let here = '';
/** What the browser is bringing, by the name of each request. */
const behind = new Map<string, { all: BackgroundFetchRegistration; ids: string[]; end: () => void }>();
const isBehind = (id: string) => [...behind.values()].some((b) => b.ids.includes(id));
async function show() {
  const coming = await allComing();
  const all = [...behind.values()];
  const ids = all.flatMap((b) => b.ids);
  const [got, total] = [all.reduce((n, b) => n + b.all.downloaded, 0), all.reduce((n, b) => n + b.all.downloadTotal, 0)];
  const percent = total ? Math.min(100, Math.round((got / total) * 100)) : 0;
  const one = ids.length === 1 && coming.find((c) => c.id === ids[0])?.wanted.title; // missing for a moment, when it was given up
  say({ coming, doing: here || (!coming.length || !ids.length ? '' : one ? tr`Baixando “${one}”… ${percent}%` : tr`Baixando ${ids.length} livros… ${percent}%`), behind: !here && ids.length > 0 });
}
const doing = (what: string) => { here = what; return show(); };
const problem = (what: string) => say({ problems: [...state.problems, what] });

// --------------------------------------------------------------------------- stopping

class Stopped extends Error {}
/** The user gave these up. */
const over = new Set<string>();
/** Another window goes on with it. */
let paused = false;
const waking = new Set<() => void>();
const check = (id: string) => { if (paused || over.has(id)) throw new Stopped(); };
/** Until the reader is on the screen again, or something has to stop. */
const seen = () => new Promise<void>((resolve) => {
  const wake = () => { if (document.hidden && !paused && !over.size) return; waking.delete(wake); document.removeEventListener('visibilitychange', wake); resolve(); };
  waking.add(wake);
  document.addEventListener('visibilitychange', wake);
  wake();
});
/** For a window that left the screen, as another took its place. What was asked for stays, and the other brings it. */
export function handOver() { paused = true; waking.forEach((f) => f()); }

/** Gives up all that was asked for and is not here. */
export async function giveUp() {
  const all = await allComing();
  all.forEach((c) => over.add(c.id));
  waking.forEach((f) => f());
  await changeComing(() => []);
  const browser = await manager();
  for (const name of browser ? await browser.getIds() : []) if (name.startsWith(OURS)) await (await browser!.get(name))?.abort().catch(() => {});
  await show();
  await navigator.locks.request(TURN, async () => { for (const c of all) await clear(c.id); });
  all.forEach((c) => over.delete(c.id));
}
/** Nothing is left of half a book. */
async function clear(id: string) {
  if ((await allBooks()).some((b) => b.id === id) || (await allComing()).some((c) => c.id === id)) return;
  for (const kind of ['pdf', 'epub', 'stacks'] as const) await dropFile(id, kind);
}

// --------------------------------------------------------------------------- the book that is open

let reading = '';
let applying: Promise<unknown> = Promise.resolve();
/** Says which book is open, or none. Its package is not changed under it, but when it closes; and it does not open while that is being done. */
export function openIs(id: string) {
  reading = id;
  if (!id && state.coming.length) go();
  return applying;
}
const apply = (work: () => Promise<void>) => { const done = work(); applying = done.catch(() => {}); return done; };

// --------------------------------------------------------------------------- bringing

export async function bring(wanted: Wanted[]) {
  forgetProblems();
  wanted.forEach((w) => over.delete(w.id));
  await changeComing((old) => [...old.filter((c) => !wanted.some((w) => w.id === c.id)), ...wanted.map((w) => ({ id: w.id, wanted: w }))]);
  await go();
}

let going = false;
let again = false;
/** Goes on with what was asked for, as far as it can. It may be called at any time. */
export async function go() {
  again = true;
  if (going) return;
  going = true;
  let awake = () => {};
  try {
    while (again) {
      again = paused = false;
      if (!(await allComing()).length) break;
      await navigator.locks.request(TURN, async () => {
        const k = await account();
        if (paused || !k) return;
        awake = stayAwake(); // Android stops what the page brings when the screen goes off
        try { await round(k); } finally { awake(); }
      });
    }
  } catch (e) { if (!(e instanceof Stopped)) problem(said(e)); }
  going = false;
  await doing('');
}

const change = (id: string, fields: Partial<Coming>) => changeComing((old) => old.map((c) => (c.id === id ? { ...c, ...fields } : c)));
async function leave(id: string) { await changeComing((old) => old.filter((c) => c.id !== id)); }
async function arrived(id: string) {
  await leave(id);
  say({ turn: state.turn + 1 });
  await show();
}

async function round(k: Koofr) {
  let stalled = '';
  /** Does something for each, as it is by then. What fails on the way waits for the internet, and the rest is said and left. */
  const each = async (what: (c: Coming) => Promise<unknown>) => {
    for (const { id } of await allComing()) {
      const c = (await allComing()).find((o) => o.id === id);
      if (!c) continue;
      try {
        check(id);
        await what(c);
      } catch (e) {
        if (e instanceof Stopped) { if (paused) throw e; continue; }
        const why = tr`Não consegui baixar “${c.wanted.title}”: ${said(e)}`;
        if (isPassing(e)) {
          stalled ||= why;
          await change(id, { here: false });
          if (!navigator.onLine) break; // the others would only take their time to fail too
        } else {
          problem(why);
          await leave(id);
          await clear(id);
        }
      }
    }
  };

  await each(async (c) => {
    if (c.off && !(c.kind && await sizeHere(c.id, c.kind))) { await leave(c.id); await clear(c.id); return; }
    if (c.kind || reading === c.id) return;
    await doing(tr`Baixando “${c.wanted.title}”…`);
    const pack = await packOf(await packageOf(k, c.wanted));
    check(c.id);
    const old = (await allBooks()).find((b) => b.id === c.id);
    const why = refused(old, pack);
    if (why) { problem(why); await leave(c.id); return; }
    if (!old) {
      await keepFile(c.id, 'stacks', local(pack.file), () => {});
      await change(c.id, { kind: pack.epub ? 'epub' : 'pdf' });
    } else if (reading !== c.id) {
      await apply(async () => { await keepPack(c.id, pack); await updateBook(c.id, aboutPack(pack)); });
      await arrived(c.id);
    }
  });
  if (!stalled) await launch(k);
  await doing('');
  await each(async (c) => {
    if (!c.kind || await finish(c) || isBehind(c.id)) return;
    if (c.behind) { await change(c.id, { behind: false }); c.behind = false; } // the browser did not bring it
    const from = there(k, c.wanted.pdf);
    await keepFile(c.id, c.kind, {
      size: from.size,
      async part(start, end) {
        for (;;) {
          check(c.id);
          // With the screen off, what fails is not the internet, and it goes on from there when the user comes back.
          try { return await from.part(start, end); } catch (e) { if (!isPassing(e) || !document.hidden) throw e; }
          await seen();
        }
      },
    }, (part) => { doing(tr`Baixando “${c.wanted.title}”… ${Math.round(part * 100)}%`); });
    check(c.id);
    await finish(c);
  });
  if (stalled) problem(`${stalled} ${tr`O que falta continua quando a internet voltar.`}`);
}

/** Puts in the library a book whose file is here. False is that it is not. */
async function finish(c: Coming): Promise<boolean> {
  const size = await sizeHere(c.id, c.kind!);
  if (!size) return false;
  const whole = size === c.wanted.pdf.size && await idOf(await fileOf(c.id, c.kind!)) === c.id;
  if (!whole) {
    await dropFile(c.id, c.kind!);
    if (c.behind) return false; // it may have been something else that came, and the page asks for it again
    throw new Error(tr`o ${c.kind === 'epub' ? 'EPUB' : 'PDF'} não chegou como saiu do computador. Tente de novo.`);
  }
  const pack = await packOf(await fileOf(c.id, 'stacks'));
  await settlePack(c.id, pack);
  await putBook({ ...fresh(c.id, pack.title, size), ...(await allBooks()).find((b) => b.id === c.id), ...aboutPack(pack) });
  await arrived(c.id);
  return true;
}

// --------------------------------------------------------------------------- what the browser does by itself

/** Without `sw.js` at work nobody would keep what comes. */
const manager = async () => { const r = await navigator.serviceWorker?.getRegistration().catch(() => undefined); return r?.active ? r.backgroundFetch ?? null : null; };

/** Gives to the browser the files that it may bring, all in one request: it lets a page make one at each touch. */
async function launch(k: Koofr) {
  const browser = await manager();
  if (!browser) return;
  const names = await browser.getIds();
  for (const name of names) if (name.startsWith(OURS)) { const all = await browser.get(name); if (all) await watch(all).catch(() => {}); }
  for (const [name, { end }] of [...behind]) if (!names.includes(name)) end(); // the page was asleep when it ended
  const lost = async () => { for (const c of await allComing()) if (c.behind && !isBehind(c.id) && !(await sizeHere(c.id, c.kind!))) return true; return false; };
  if (await lost()) { await new Promise((r) => setTimeout(r, SOON)); await brought(); }
  const these: Coming[] = [];
  for (const c of await allComing()) if (c.kind && !c.behind && !c.here && !c.off && !isBehind(c.id) && !(await sizeHere(c.id, c.kind))) these.push(c);
  if (!these.length) return;
  const mine = (c: Coming) => these.some((o) => o.id === c.id);
  try {
    const requests: Request[] = [];
    for (const c of these) requests.push(new Request(`${await linkOf(k, c.wanted.pdf)}#${c.id}.${c.kind}`, { credentials: 'omit', referrerPolicy: 'no-referrer' }));
    these.forEach((c) => check(c.id));
    const all = await browser.fetch(OURS + crypto.randomUUID(), requests, {
      title: these.length === 1 ? these[0].wanted.title : tr`${these.length} livros do Koofr`, downloadTotal: these.reduce((n, c) => n + c.wanted.pdf.size, 0),
      icons: [{ src: './icon-192.png', sizes: '192x192', type: 'image/png' }],
    });
    await changeComing((old) => old.map((c) => (mine(c) ? { ...c, behind: true } : c)));
    await watch(all);
  } catch (e) {
    if (e instanceof Stopped) return;
    await changeComing((old) => old.map((c) => (mine(c) ? { ...c, here: true } : c)));
  }
}

/** Follows what the browser brings, and keeps each file as soon as it comes, as `sw.js` only hears of them when all did. */
async function watch(all: BackgroundFetchRegistration) {
  if (behind.has(all.id)) return;
  const records = (await all.matchAll()).flatMap((record) => { const [, id, kind] = /#(\w+)\.(pdf|epub)$/.exec(record.request.url) ?? []; return id ? [{ record, id, kind: kind as 'pdf' | 'epub' }] : []; });
  if (!records.length) return;
  const keeping = new Set<Promise<void>>();
  const end = async () => {
    if (!behind.delete(all.id)) return;
    await Promise.allSettled(keeping);
    if (all.failureReason === 'aborted') await changeComing((old) => old.map((c) => (records.some((r) => r.id === c.id) ? { ...c, off: true } : c)));
    go();
  };
  behind.set(all.id, { all, ids: records.map((r) => r.id), end });
  // A file that was stopped never answers: it is here that the end is told.
  all.addEventListener('progress', () => { if (all.result) end(); else show(); });
  for (const { record, id, kind } of records) record.responseReady.then((answer) => {
    if (!answer.ok || !answer.body || over.has(id)) return;
    const kept = keepBrought(id, kind, answer.body).then(() => { go(); });
    keeping.add(kept);
    kept.catch(() => {}); // `sw.js` tries it too
  }, () => {});
  await show();
  if (all.result) end();
}

export function startBringing() {
  addEventListener('online', go);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
  navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data === 'brought') go(); });
  go();
}
