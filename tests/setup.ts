// What every test file starts with: a browser and an address of its own, with nothing kept there, and the invented book open.
import { afterAll, beforeAll, beforeEach, expect, setDefaultTimeout } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';
import { PAGE, pack, pdf, wordBox } from './book';
import { Point, launch, wait } from './browser';

setDefaultTimeout(120000); // more than some waits of `until` one after the other, so that it is they that say what did not come
const PAGES = 12;
const DIST = resolve(import.meta.dir, '../dist');
export let b: Awaited<ReturnType<typeof launch>>;
export let folder = '';
export let began = 0; // where the scroll was when the book opened

export const text = () => b.run<string>('document.body?.innerText ?? ""'); // there is no body for a moment, while a page opens again
export const scrolled = () => b.run<number>('document.querySelector("[data-page]").closest(".overflow-auto").scrollTop');
export const chosen = () => b.run<number>('document.querySelectorAll("[data-chosen]").length');
export const bar = () => b.run<boolean>('!!document.querySelector("[data-bar]")');
/** Where a word is on the screen: at the part of its width and height asked. */
export async function at(line: number, index: number, num = 1, partX = 0.5, partY = 0.5): Promise<Point> {
  const sheet = await b.run<{ x: number; y: number; width: number }>(`(() => { const r = document.querySelector('[data-page="${num}"]').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width }; })()`);
  const { x0, x1, y0, y1 } = wordBox(line, index, num);
  const scale = sheet.width / PAGE.width;
  return { x: sheet.x + (x0 + (x1 - x0) * partX) * scale, y: sheet.y + (y0 + (y1 - y0) * partY) * scale };
}
/** Asks until the answer is the same after some time: what comes late, as from the disk, may still move the rest. */
async function calm<T>(what: string, get: () => Promise<T | null>, ms: number): Promise<T> {
  let last = '';
  return b.until(what, async () => {
    const got = await get();
    const now = JSON.stringify(got);
    if (got !== null && now === last) return got;
    last = now;
    await wait(ms);
    return null;
  });
}
/** Presses a button once it is there, can be pressed and does not move any more. */
export async function press(name: string) {
  const place = () => b.run<Point | null>(`(() => {
    const el = [...document.querySelectorAll('button')].find((e) => e.getClientRects().length && !e.closest('[inert]') && (e.getAttribute('aria-label') ?? e.innerText).startsWith(${JSON.stringify(name)}));
    if (!el || el.disabled) return null;
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`);
  const p = await calm(name, place, 30).catch(() => null);
  if (!p) throw new Error(`There is no button “${name}” ${await b.run('[document.querySelectorAll("[data-chosen]").length, document.querySelector("[data-page]")?.closest(".overflow-auto").scrollTop, document.body.innerText.slice(0,300)].join(" # ")')}`);
  await b.tap(p);
}
/** A key with Ctrl, and with Shift, as of a keyboard tied to the tablet. */
export async function control(letter: string, shift = false) {
  const key = { key: shift ? letter.toUpperCase() : letter, code: `Key${letter.toUpperCase()}`, windowsVirtualKeyCode: letter.toUpperCase().charCodeAt(0), modifiers: shift ? 10 : 2 };
  await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key });
  await b.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
  await wait(100);
}
/** A finger on a book that has just opened. It leaves without waiting for the page to answer: that takes long while the page is busy, and would be a finger that holds still, which selects. */
export async function touch(p: Point) {
  const down = b.touch('touchStart', [p]);
  await wait(40);
  await Promise.all([down, b.touch('touchEnd', [])]);
  await wait(120);
}
export const handle = (edge: 'start' | 'end') => b.run<Point>(`(() => { const r = document.querySelector('[data-edge="${edge}"] span').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
/** Writes in the box that is open. */
export async function type(what: string) {
  await b.run('document.querySelector("dialog input:not([type=range])").focus()');
  await b.send('Input.insertText', { text: what });
}
/** Closes the box that is open by a touch outside it. */
export async function shut() {
  await b.tap({ x: 20, y: 560 });
  await b.until('the box to close', () => b.run('!document.querySelector("dialog")'));
}
/** Says yes to what is asked, or no, and gives what the question said. */
export async function agree(yes = true) {
  const { said, x, y } = await b.until('the question', () => b.run<{ said: string; x: number; y: number } | null>(`(() => {
    const e = document.querySelector('dialog [data-yes]');
    if (!e) return null;
    const r = (${yes} ? e : e.previousElementSibling).getBoundingClientRect();
    return { said: e.closest('dialog').innerText, x: r.x + r.width / 2, y: r.y + r.height / 2 };
  })()`));
  await b.tap({ x, y });
  await b.until('the question to go', () => b.run('!document.querySelector("dialog [data-yes]")'));
  return said;
}
/** Does something in the settings, which are opened in the library and closed after it. In a book, or with them open, it is only done. */
export async function inSettings<T>(what: () => Promise<T>) {
  const open = () => b.run<boolean>(`!!document.querySelector('dialog[aria-label="Configurações"]')`);
  if (await open() || !(await b.run('!!document.querySelector("input[type=file]")'))) return what();
  await press('Configurações');
  await b.until('the settings', open);
  const got = await what();
  await closeSettings();
  return got;
}
export async function closeSettings() {
  await press('Fechar');
  await b.until('the settings to close', () => b.run('!document.querySelector("dialog")'));
}
/** Opens one of the boxes of the line over the books, by its name. */
export async function tile(name: string) {
  await press(name);
  await b.until('the box', boxed);
}
/** Does something in one of them, and closes it. */
export async function inTile<T>(name: string, what: () => Promise<T>) {
  await tile(name);
  const got = await what();
  await closeSettings();
  return got;
}
/** What the line says of one of them. */
export const how = (which: string) => b.run<string>(`document.querySelector('[data-tile=${which}] .truncate')?.innerText ?? ''`);
export const css = (selector: string, name: string) => b.run<string>(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).${name}`);
export const header = () => b.run<boolean>('!!document.querySelector("header")');
export const panel = () => b.run<boolean>('!!document.querySelector("aside")');
export const boxed = () => b.run<boolean>('!!document.querySelector("dialog")');
/** Puts another paper under the text. */
export const paper = async (name: string) => { await press('Aparência'); await press(name); await shut(); };
/** Along the slider, from 0 to 1. */
export async function slide(to: number) {
  const { from, y, left, width } = await b.run<{ from: number; y: number; left: number; width: number }>('(() => { const e = document.querySelector("dialog input[type=range]"); const r = e.getBoundingClientRect(); return { from: r.x + 15 + (r.width - 30) * e.value / e.max, y: r.y + r.height / 2, left: r.x + 15, width: r.width - 30 }; })()');
  await b.drag({ x: from, y }, [{ x: left + width * to, y }]);
  await wait(400);
}
export const along = () => b.run<string>('document.querySelector("[data-along]").innerText');
export const quote = () => b.run<string>('[...document.querySelectorAll("aside .quote")].find((e) => e.getClientRects().length)?.innerText ?? ""');
/** What the bar copies: `browser.ts` keeps it in the page, so that the clipboard of the computer is left alone. */
export async function copied() {
  await press('Copiar');
  return b.run<string>('window.copy');
}

// The program at an address, in a folder, as in GitHub Pages. A test may take it away or put another version in its place.
export const site = { on: true, change: (_: string, text: string) => text, languages: null as ((name: string, range: string) => Promise<Response>) | null };
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const serve = () => Bun.serve({
  port: 0,
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (!site.on || !path.startsWith('/leitor/')) return new Response('', { status: 503 });
    const name = path.slice(8) || 'index.html';
    if (site.languages && name.startsWith('idiomas/')) return site.languages(name.slice(8), request.headers.get('range') ?? '');
    const file = Bun.file(join(DIST, name));
    if (!(await file.exists())) return new Response('', { status: 404 });
    const kind = extname(name);
    return new Response(kind === '.png' ? file : site.change(name, await file.text()), { headers: { 'content-type': TYPES[kind] } });
  },
});
let server: ReturnType<typeof serve>;
/** `ADDRESS` is for a test to see the published reader, and not the one built here. */
export const address = () => process.env.ADDRESS ?? `http://localhost:${server.port}/leitor/`;

/** Gives files to the library, and waits until it is done with them. */
export async function add(...names: string[]) {
  await b.files('input[type=file]', names.map((n) => join(folder, n)));
  await wait(100);
  await b.until('the files', () => b.run('!document.querySelector("[role=status]")'));
  await wait(100);
}
/** Opens the book from the library and stops halfway: the rest was read, but its PDF does not come. Something is done meanwhile, and then it opens. */
export async function meanwhile(what: () => Promise<unknown>) {
  await b.run(`void (() => {
    const { slice } = Blob.prototype;
    const free = new Promise((r) => { window.free = () => { Blob.prototype.slice = slice; r(); }; });
    Blob.prototype.slice = function (...range) {
      const part = slice.apply(this, range);
      if (this.size !== ${statSync(join(folder, 'book.pdf')).size}) return part;
      window.held = true;
      part.arrayBuffer = async () => { await free; return Blob.prototype.arrayBuffer.call(part); };
      return part;
    };
  })()`);
  await press('An Invented Book');
  await b.until('the PDF to be asked for', () => b.run('!!window.held'));
  await what();
  expect(await b.run('!!document.querySelector("[data-page]")')).toBe(false);
  await b.run('window.free()');
  await settled();
}
/** All that is kept in one of the stores of the reader. */
export const stored = (store: string) => b.run<Record<string, unknown>[]>(`new Promise((r) => { indexedDB.open('stacks-leitor').onsuccess = (e) => { const d = e.target.result; d.transaction('${store}').objectStore('${store}').getAll().onsuccess = (q) => { d.close(); r(q.target.result); }; }; })`);
/** Waits for the first page and for everything to settle: a finger that comes while the pages move only stops them. */
export async function settled() {
  // With other browsers at work, what is kept in the disk may take more than ten seconds to be read.
  try { await b.until('a page', () => b.run('!!document.querySelector("[data-page] canvas")'), 25000); }
  catch (e) { throw new Error(`${(e as Error).message}, and there is: ${await b.run('[location.href, document.readyState, document.querySelectorAll("[data-page]").length, document.body?.innerText.slice(0, 300)].join(" | ")')}`); }
  await calm('the pages to settle', () => b.run<number[] | null>('(() => { const e = document.querySelector("[data-page]")?.closest(".overflow-auto"); return e && [e.scrollTop, e.scrollLeft, e.scrollHeight, e.clientWidth, e.querySelectorAll("canvas").length]; })()'), 300);
}
/** Goes to the beginning of the book, for who touches its first lines: it opens where the reading stopped, which on a screen of another shape may be further down. */
export async function toTop() {
  await b.run('void (document.querySelector("[data-scroll]").scrollTop = 0)');
  await settled();
}
/** The library, with its books: they come from the disk after the rest, and what there is to choose of Zotero after them, which pushes them down. */
export const library = () => calm('the library', () => b.run<number | null>('document.querySelector("input[type=file]") && document.querySelector("[data-tiles=ready]") && document.querySelector("main").getBoundingClientRect().height'), 150);
export async function go(to: string) {
  await b.send('Page.navigate', { url: to });
  await wait(100);
}

beforeAll(async () => {
  if (!existsSync(DIST)) throw new Error('Build the reader first: bun run build');
  folder = mkdtempSync(join(tmpdir(), 'leitor-livro-'));
  const file = pdf(PAGES);
  writeFileSync(join(folder, 'book.pdf'), file);
  writeFileSync(join(folder, 'book.stacks'), pack(PAGES, file.length));
  server = serve();
  b = await launch();
});
afterAll(async () => {
  await b?.close();
  server?.stop(true);
  rmSync(folder, { recursive: true, force: true });
});
beforeEach(async () => {
  b.problems.length = b.dialogs.length = 0;
  Object.assign(site, { on: true, change: (_: string, text: string) => text, languages: null });
  await go('about:blank');
  await b.send('Storage.clearDataForOrigin', { origin: new URL(address()).origin, storageTypes: 'all' });
  await go(address());
  await library();
  await add('book.pdf', 'book.stacks');
  await press('An Invented Book');
  await settled();
  began = await scrolled();
});
export const fine = () => expect(b.problems).toEqual([]);
