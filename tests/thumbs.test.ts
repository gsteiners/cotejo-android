// The pages of a PDF in small: finding one, going to it, and those that have highlights.
import { expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pack, pdf } from './book';
import { wait } from './browser';
import { add, b, boxed, css, fine, folder, library, paper, press, settled, text } from './setup';

const TABLET = { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true };
interface Seen { page: number; label: string; dots: string[]; current: boolean; x: number; y: number; width: number; height: number; right: number; drawn: boolean }
/** The pages that are there, in their order, whether they are seen or not. */
const all = () => b.run<Seen[]>(`[...document.querySelectorAll('[data-thumb]')].map((e) => {
  const r = e.getBoundingClientRect();
  return { page: +e.dataset.thumb, label: e.innerText.trim(), dots: [...e.querySelectorAll('[data-dot]')].map((d) => getComputedStyle(d).backgroundColor), current: e.getAttribute('aria-current') === 'page',
    x: r.x + r.width / 2, y: r.y + r.height / 2, width: r.width, height: r.height, right: r.right, drawn: !!e.querySelector('img')?.naturalWidth };
}).sort((a, b) => a.page - b.page)`);
const pages = async () => (await all()).map((t) => t.page);
const view = () => b.run<{ top: number; bottom: number; scroll: number }>('(() => { const e = document.querySelector("[data-thumbs]"); const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, scroll: e.scrollTop }; })()');
/** Those of which the middle is on the screen. */
const shown = async () => { const { top, bottom } = await view(); return (await all()).filter((t) => t.y > top && t.y < bottom); };
/** All that is seen was drawn. */
const drawn = () => b.until('the pages in small', async () => { const seen = await shown(); return seen.length > 0 && seen.every((t) => t.drawn) && seen; });
/** From the button with the page, in the bar. */
async function open(label: string) {
  await press(label);
  await press('Miniaturas das páginas');
  await b.until('the grid', async () => (await all()).length > 0);
}
/** By its button: the bar of the book, behind the grid, has one with the same name. */
async function shut() {
  await b.tap(await b.run('(() => { const r = document.querySelector("dialog header [aria-label=Fechar]").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()'));
  await b.until('the grid to close', async () => !(await boxed()));
}
const tapOn = async (page: number) => { await b.tap((await all()).find((t) => t.page === page)!); await b.until('the grid to close', async () => !(await boxed())); await settled(); };

/** Opens another book in place of the usual one. */
async function openBook(title: string, count: number, marks?: Parameters<typeof pack>[2], marked = {}) {
  const file = pdf(count);
  writeFileSync(join(folder, `${title}.pdf`), file);
  writeFileSync(join(folder, `${title}.stacks`), pack(count, file.length, marks, title, 'PALCO222', undefined, { marked }));
  await press('Fechar');
  await library();
  await add(`${title}.pdf`, `${title}.stacks`);
  await press(title);
  await settled();
}

test('a page is found in small and gone to, and one comes back from it', async () => {
  await open('p. 11');
  const seen = await drawn();
  expect(await pages()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  expect(seen[0]).toMatchObject({ label: '11', current: true, dots: [] }); // the printed number
  expect(await b.run<string>('document.activeElement.tagName')).toBe('DIALOG');
  await b.shot('thumbs');
  await tapOn(5);
  expect(await text()).toContain('p. 15 · 5/12');
  await press('Voltar');
  await wait(400);
  expect(await text()).toContain('p. 11 · 1/12');
  expect(await b.run('[...document.querySelectorAll("header button")].some((e) => e.innerText === "Voltar")')).toBe(false);
  // The page that is being read is already there: touching it only closes the grid.
  await open('p. 11');
  await tapOn(1);
  expect(await text()).toContain('p. 11 · 1/12');
  expect(await b.run('[...document.querySelectorAll("header button")].some((e) => e.innerText === "Voltar")')).toBe(false);
  fine();
});

test('the numbers have the colours of the highlights, and the grid may show only the pages with some', async () => {
  const mark = (color: string) => ({ color });
  await openBook('Um palco', 12, [[3, 6, 0, 3], [3, 8, 0, 3], [3, 10, 0, 3], [9, 5, 0, 3]], { 1: mark('#ff6666'), 2: mark('#ff6666'), 3: mark('#2ea8e5') });
  await open('p. 11');
  await drawn();
  const dots = Object.fromEntries((await all()).filter((t) => t.dots.length).map((t) => [t.page, t.dots]));
  expect(dots).toEqual({ 3: ['rgb(255, 212, 0)', 'rgb(255, 102, 102)'], 9: ['rgb(46, 168, 229)'] });
  await press('Anotadas · 2');
  await b.until('only two', async () => (await pages()).join() === '3,9');
  await b.shot('thumbs-marked');
  await tapOn(9);
  expect(await text()).toContain('p. 19 · 9/12');
  // It is as it was left.
  await open('p. 19');
  expect(await pages()).toEqual([3, 9]);
  await press('Todas');
  await b.until('all', async () => (await pages()).length === 12);
  expect((await all()).find((t) => t.current)!.page).toBe(9);
  fine();
});

test('in a long book only the pages near the screen exist, it opens at the one being read, and none is drawn twice', async () => {
  await openBook('Um livro longo', 200);
  await press('p. 11');
  await b.run('document.querySelector("dialog form input").focus()');
  await b.send('Input.insertText', { text: '130' });
  await press('Ir');
  await settled();
  // Every picture that is made is counted.
  await b.run('void (() => { window.made = 0; const { toBlob } = HTMLCanvasElement.prototype; HTMLCanvasElement.prototype.toBlob = function (...a) { window.made++; return toBlob.apply(this, a); }; })()');
  await open('p. 130');
  const seen = await drawn();
  expect(seen.map((t) => t.page)).toContain(120);
  expect((await all()).length).toBeLessThan(80);
  await wait(1500); // those just out of the screen, too
  const made = await b.until('those near it', async () => { const n = await b.run<number>('window.made'); await wait(1200); return n === await b.run<number>('window.made') && n; });
  await shut();
  await open('p. 130');
  await drawn();
  await wait(800);
  expect(await b.run<number>('window.made')).toBe(made);
  // Moved by a finger, it stays where it was left when the screen is turned.
  const { x, y } = (await shown())[0];
  await b.drag({ x, y: 500 }, [{ x, y: 150 }], { rest: 300 });
  await wait(500);
  const first = (await shown())[0].page;
  expect(first).toBeGreaterThan(seen[0].page);
  try {
    await b.send('Emulation.setDeviceMetricsOverride', { ...TABLET, width: 612, height: 1204 });
    await wait(500);
    expect((await shown()).map((t) => t.page)).toContain(first);
  } finally { await b.send('Emulation.setDeviceMetricsOverride', TABLET); }
  fine();
});

test('on a phone there are three in a row, and at night the pages in small are dark too', async () => {
  await openBook('Um palco', 40, [[3, 6, 0, 3], [21, 5, 0, 3]]);
  await paper('Noturno');
  await press('p. 11');
  await b.run('document.querySelector("dialog form input").focus()');
  await b.send('Input.insertText', { text: '30' });
  await press('Ir');
  await b.until('the page', async () => (await text()).includes('p. 30'));
  try {
    for (const [width, height, across] of [[360, 640, 3], [640, 340, 4]]) {
      await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
      await settled();
      const reading = await b.run<string>(`[...document.querySelectorAll('header button')].find((e) => e.innerText.startsWith('p. ')).innerText.match(/\\d+/)[0]`); // about where it was, as the screen is another
      expect(+reading).toBeGreaterThan(27);
      await press(`p. ${reading}`);
      await b.shot(`thumbs-goto-${width}`);
      await press('Miniaturas das páginas');
      const seen = await drawn();
      expect(seen.find((t) => t.current)?.label.split('\n')[0]).toBe(reading);
      expect(seen.filter((t) => Math.abs(t.y - seen[0].y) < 1).length).toBe(across);
      expect(Math.max(...seen.map((t) => t.right))).toBeLessThanOrEqual(width);
      expect(await b.run('document.querySelector("dialog header").scrollWidth <= innerWidth')).toBe(true);
      expect(await css('[data-thumb] img', 'filter')).toContain('invert(1)');
      await b.shot(`thumbs-${width}`);
      await shut();
    }
  } finally { await b.send('Emulation.setDeviceMetricsOverride', TABLET); }
  fine();
});

test('a PDF without a package has its pages in small, and nothing to filter them by', async () => {
  writeFileSync(join(folder, 'alone.pdf'), Buffer.concat([readFileSync(join(folder, 'book.pdf')), Buffer.from('\n')]));
  await press('Fechar');
  await library();
  await add('alone.pdf');
  await press('alone');
  await settled();
  await open('PDF');
  const seen = await drawn();
  expect(seen[0].label).toBe('1');
  expect(await text()).not.toContain('Anotadas');
  await tapOn(4);
  expect(await text()).toContain('4/12');
  fine();
});
