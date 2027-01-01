// Saying where the figure of a caption is: drawing it, moving its corners, joining parts, taking it off and going back to the one that Cotejo finds.
import { afterEach, expect, test } from 'bun:test';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FigureMark } from '../src/figures';
import { LINES, PAGE, pack, pdf, wordBox } from './book';
import { Point, wait } from './browser';
import { enter, koofr, start } from './koofr';
import { add, address, at, b, fine, folder, go, library, panel, press, settled, text, tile } from './setup';

const TABLET = { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true };
const STANDING = { width: 360, height: 740, deviceScaleFactor: 3, mobile: true };
afterEach(() => b.send('Emulation.setDeviceMetricsOverride', TABLET));

const lineAt = (line: number, num: number) => `Running head ${num}\n${LINES.slice(0, line - 1).join('\n')}\n`.length;
const captionOf = (num: number) => [[num, lineAt(7, num)], [num, lineAt(7, num) + LINES[6].length]];
/** The caption is the line 7 of the first page, and its figure is over the lines 10 to 14. A citation has that line too, and nothing knows of a caption in the line 15. */
const BOX = [30, wordBox(10, 0).y0, 390, wordBox(14, 0).y1];
const FOUND = { caption: captionOf(1), page: 1, box: BOX };
const FILE = pdf(12);
const packed = (more: Parameters<typeof pack>[6] = {}, made?: string) => writeFileSync(join(folder, 'Um palco.stacks'), pack(12, FILE.length, [[1, 7, 0, 3], [1, 15, 0, 3]], 'Um palco', 'PALCO222', made, {
  cited: { 1: { start_page: 1, start_pos: lineAt(7, 1), end_page: 1, end_pos: lineAt(8, 1) - 1, quote_passage: LINES[6] } }, figures: [FOUND], ...more,
}));
const file = () => { writeFileSync(join(folder, 'Um palco.pdf'), FILE); packed(); };
async function open() {
  file();
  await press('Fechar');
  await library();
  await add('Um palco.pdf', 'Um palco.stacks');
  await press('Um palco');
  await settled();
}
const sheet = (num = 1) => b.run<{ x: number; y: number; width: number }>(`(() => { const { x, y, width } = document.querySelector('[data-page="${num}"]').getBoundingClientRect(); return { x, y, width }; })()`);
const on = async (x: number, y: number, num = 1): Promise<Point> => { const s = await sheet(num); return { x: s.x + (x * s.width) / PAGE.width, y: s.y + (y * s.width) / PAGE.width }; };
/** The figure that is being drawn, in points of its page. */
const drawn = (num = 1) => b.run<number[] | null>(`(() => {
  const e = document.querySelector('[data-drawn]');
  if (!e) return null;
  const [a, p] = [e.getBoundingClientRect(), document.querySelector('[data-page="${num}"]').getBoundingClientRect()];
  const by = ${PAGE.width} / p.width;
  return [(a.x - p.x) * by, (a.y - p.y) * by, (a.right - p.x) * by, (a.bottom - p.y) * by];
})()`);
const near = (is: number[] | null, should: number[], by = 1.5) => { if (!is || is.some((v, i) => Math.abs(v - should[i]) > by)) throw new Error(`${is?.map((n) => n.toFixed(1))} is not ${should}`); };
/** Waits for the figure to be drawn there: it is shown only after it was kept in the disk, which others may be using. */
const comes = (should: number[], by = 1.5) => b.until(`the figure at ${should}`, async () => { const is = await drawn(); return !!is && is.every((v, i) => Math.abs(v - should[i]) <= by); });
/** Which parts of the pages the panel shows as figures. */
const shown = () => b.run<string[]>(`[...document.querySelectorAll('aside [data-figures] [data-picture-of]')].filter((e) => e.getClientRects().length).map((e) => e.dataset.pictureOf)`);
const framing = () => b.run<string>(`document.querySelector('[data-framebar] p')?.innerText ?? ''`);
const buttons = () => b.run<string[]>(`[...document.querySelectorAll('[data-framebar] button')].map((e) => e.innerText)`);
const highlighted = async (line = 7) => { await b.tap(await at(line, 1)); await wait(400); };
const cited = async () => { await b.run(`document.querySelector('[data-cited="1"]').click()`); await wait(400); };
const draw = async (from: [number, number], to: [number, number], num = 1) => { await b.drag(await on(...from, num), [await on(...to, num)]); await wait(250); };
const own = () => Object.entries(koofr.written).filter(([name]) => name.startsWith('pedidos-')).map(([, said]) => said.figures ?? []);

test('the figure is drawn again, its corners move, and what has the same caption follows; each stroke is undone alone', async () => {
  await open();
  await highlighted();
  const first = `1|${BOX.join('|')}`;
  expect(await shown()).toEqual([first]);
  await press('Ajustar a figura');
  await wait(300);
  expect(await framing()).toBe('Arraste os cantos, ou desenhe a figura de novo.');
  expect(await buttons()).toEqual(['Juntar outra parte', 'Tirar a figura', 'Pronto']);
  await comes(BOX);
  expect(await panel()).toBe(true); // there is room for it beside the pages
  await b.shot('framing');

  await draw([60, 100], [300, 170]);
  await comes([60, 100, 300, 170]);
  expect(await buttons()).toContain('Usar a automática');
  const corner = await b.run<Point>(`(() => { const r = document.querySelector('[data-corner=se] span').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  const by = (await sheet()).width / PAGE.width;
  await b.drag(corner, [{ x: corner.x + 40 * by, y: corner.y + 20 * by }]);
  await wait(250);
  await comes([60, 100, 340, 190]);
  await b.tap(await on(200, 260)); // too small to be one, and it opens nothing
  await b.until('why not', async () => (await text()).includes('A área é pequena demais'));
  near(await drawn(), [60, 100, 340, 190]);
  // Two fingers still make the page larger, and draw nothing.
  const wide = (await sheet()).width;
  const two = (apart: number): Point[] => [{ x: 420 - apart, y: 300 }, { x: 420 + apart, y: 300 }];
  await b.touch('touchStart', two(60));
  for (let i = 1; i <= 10; i++) { await b.touch('touchMove', two(60 + i * 5)); await wait(16); }
  await b.touch('touchEnd', []);
  await wait(500);
  expect((await sheet()).width).toBeGreaterThan(wide * 1.3);
  near(await drawn(), [60, 100, 340, 190]);
  await press('Pronto');
  await wait(200);
  expect([await framing(), await drawn()]).toEqual(['', null]);

  // The citation of the same caption has it too.
  const [adjusted] = await shown();
  await press('← ');
  await press('Citações');
  await cited();
  expect(await shown()).toEqual([adjusted]);
  await press('Desfazer a última');
  await b.until('the first stroke', async () => ![undefined, adjusted].includes((await shown())[0]));
  const [before] = await shown();
  near(before.split('|').slice(1).map(Number), [60, 100, 300, 170]);
  await press('Desfazer a última');
  await b.until('the figure of Cotejo', async () => (await shown())[0] === first);
  expect(await shown()).toEqual([first]);
  expect(await b.run('!!document.querySelector("[aria-label^=Desfazer]")')).toBe(false);
  for (const drawn of [before, adjusted]) {
    await press('Refazer o que você desfez');
    await b.until('the stroke again', async () => (await shown())[0] === drawn);
  }
  fine();
});

test('it is in many parts, one is taken off, and then all; the one that Cotejo finds comes back; and it is there when the book opens again', async () => {
  await open();
  await highlighted();
  await press('Ajustar a figura');
  await press('Juntar outra parte');
  expect(await framing()).toBe('Arraste para desenhar a outra parte.');
  expect(await drawn()).toBe(null);
  await draw([60, 90], [300, 140]);
  await comes([60, 90, 300, 140]);
  expect(await buttons()).toEqual(['Seguinte (2 de 2)', 'Juntar outra parte', 'Usar a automática', 'Tirar esta', 'Pronto']);
  await press('Seguinte (2 de 2)');
  await wait(300);
  await comes(BOX);
  await press('Tirar esta');
  await wait(300);
  await comes([60, 90, 300, 140]);
  await press('Tirar a figura');
  await wait(300);
  expect([await framing(), await drawn(), await buttons()]).toEqual(['Arraste para desenhar a figura.', null, ['Usar a automática', 'Pronto']]);
  await press('Pronto');
  expect(await shown()).toEqual([]);
  await press('Fechar');
  await library();
  await press('Um palco');
  await settled();
  await highlighted();
  expect(await shown()).toEqual([]);
  await press('Juntar uma figura');
  await press('Usar a automática');
  await wait(300);
  await comes(BOX);
  expect(await buttons()).toEqual(['Juntar outra parte', 'Tirar a figura', 'Pronto']);
  await press('Pronto');
  expect(await shown()).toEqual([`1|${BOX.join('|')}`]);
  fine();
});

test('a passage that is no caption may have one; and what is opened meanwhile ends the drawing', async () => {
  await open();
  await highlighted(15);
  expect(await shown()).toEqual([]);
  await press('Juntar uma figura');
  expect([await framing(), await buttons()]).toEqual(['Arraste para desenhar a figura.', ['Pronto']]);
  await draw([60, 190], [300, 240]);
  expect(await buttons()).toEqual(['Juntar outra parte', 'Tirar a figura', 'Pronto']);
  await press('Recortar');
  expect([await framing(), await b.run('!!document.querySelector("[data-cropbar]")')]).toEqual(['', true]);
  await press('Cancelar');
  await highlighted(15);
  expect((await shown()).length).toBe(1);
  // The page had moved to it: the other is reached by the list.
  await press('← ');
  await press('Destaques');
  await b.run(`document.querySelector('[data-listed]').click()`);
  await wait(500);
  expect(await shown()).toEqual([`1|${BOX.join('|')}`]);
  fine();
});

test('on a phone that stands the bar fits, the panel gives way to the page, and comes back', async () => {
  file();
  await press('Fechar');
  await library();
  await add('Um palco.pdf', 'Um palco.stacks');
  await go('about:blank');
  await b.send('Emulation.setDeviceMetricsOverride', STANDING);
  await go(address());
  await b.until('the book in the library', () => b.run('!!document.querySelector("[data-book]")'));
  await press('Um palco');
  await settled();
  await highlighted();
  expect(await panel()).toBe(true);
  await press('Ajustar a figura');
  await wait(400);
  expect(await panel()).toBe(false);
  await comes(BOX, 2);
  await press('Juntar outra parte');
  await draw([60, 100], [300, 150]);
  const fits = await b.run<{ left: number; right: number; top: number; bottom: number; high: number }>(`(() => {
    const all = [...document.querySelectorAll('[data-framebar], [data-framebar] button')].map((e) => e.getBoundingClientRect());
    return { left: Math.min(...all.map((r) => r.left)), right: Math.max(...all.map((r) => r.right)), top: all[0].top, bottom: all[0].bottom, high: Math.min(...all.map((r) => r.height)) };
  })()`);
  expect(fits.left).toBeGreaterThanOrEqual(0);
  expect(fits.right).toBeLessThanOrEqual(360);
  expect(fits.high).toBeGreaterThanOrEqual(40);
  expect(fits.bottom - fits.top).toBeLessThan(740 / 3);
  await b.shot('framing-phone');
  // A palm that rests on the bar takes nothing off.
  const off = await b.run<Point>(`(() => { const r = [...document.querySelectorAll('[data-framebar] button')].find((e) => e.innerText === 'Tirar esta').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await b.tap({ ...off, radiusX: 60, radiusY: 60 } as Point);
  await wait(200);
  expect(await buttons()).toContain('Seguinte (2 de 2)');
  await press('Pronto');
  await wait(400);
  expect(await panel()).toBe(true);
  expect((await shown()).length).toBe(2);
  fine();
});

test('one drawn in the tablet is in the phone, which changes it, and the package of the computer has the last word', async () => {
  await start();
  const PHONE = address().replace('localhost', '127.0.0.1');
  await b.send('Storage.clearDataForOrigin', { origin: new URL(PHONE).origin, storageTypes: 'all' });
  file();
  const opened = async (where: string) => { await go(where); await b.until('the reader', () => b.run('!!document.querySelector("[data-book], [data-page] canvas")')); if (await b.run('!!document.querySelector("[data-book]")')) await press('Um palco'); await settled(); };
  for (const where of [address(), PHONE]) {
    await go(where);
    if (where === address()) { await b.until('the book', () => b.run('!!document.querySelector("[data-page] canvas")'), 25000); await press('Fechar'); }
    await library();
    await add('Um palco.pdf', 'Um palco.stacks');
    await enter();
  }
  await opened(address());
  await highlighted();
  await press('Ajustar a figura');
  await draw([60, 100], [300, 170]);
  await b.until('it to leave', () => own().some((f) => f.length === 1), 20000);
  const [mark] = own().find((f) => f.length)! as FigureMark[];
  expect([mark.caption, mark.text, mark.alone, mark.areas!.length, mark.about.attachment, mark.theirs]).toEqual([captionOf(1) as never, LINES[6], undefined, 1, 'PALCO222', undefined]);

  await opened(PHONE);
  await highlighted();
  const from = `1|${mark.areas![0].box.join('|')}`;
  await b.until('that of the tablet', async () => (await shown())[0] === from, 20000);
  await press('Ajustar a figura');
  await press('Tirar a figura');
  await press('Pronto');
  await b.until('it to leave too', () => own().filter((f) => f.length).length === 2, 20000);

  await opened(address());
  await highlighted();
  await b.until('what the phone said', async () => !(await shown()).length, 20000);

  // Cotejo has both, and there the figure was drawn again later.
  const at_ = own().flat().map((m) => m.at).sort().at(-1)!;
  packed({ figures: [{ ...FOUND, box: [50, 50, 200, 200], mine: true }], replaced: [FOUND], adjusted: [{ caption: captionOf(1), text: LINES[6], at: new Date(Date.parse(at_) + 5000).toISOString() }] }, '2099-01-01T00:00:00Z');
  await press('Fechar');
  await library();
  await add('Um palco.stacks');
  await press('Um palco');
  await settled();
  await highlighted();
  expect(await shown()).toEqual(['1|50|50|200|200']);
  await b.until('nothing left to say', () => own().filter((f) => f.length).length === 1, 20000);
  await press('Ajustar a figura');
  await press('Usar a automática');
  await press('Pronto');
  expect(await shown()).toEqual([`1|${BOX.join('|')}`]);
  fine();
});

test('the safety copy has them, for the computer and for another tablet', async () => {
  await open();
  await highlighted();
  await press('Ajustar a figura');
  await press('Tirar a figura');
  await press('Pronto');
  await press('Fechar');
  await library();
  await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
  await tile('Cópia');
  await press('Fazer uma cópia');
  const copy = await b.until('the copy', () => readdirSync(folder).find((f) => f.startsWith('cópia do leitor') && f.endsWith('.json')));
  const { figures } = JSON.parse(readFileSync(join(folder, copy), 'utf-8'));
  expect(figures.map((m: FigureMark) => [m.text, m.areas])).toEqual([[LINES[6], []]]);
  await go('about:blank');
  await b.send('Storage.clearDataForOrigin', { origin: new URL(address()).origin, storageTypes: 'all' });
  await go(address());
  await library();
  await add(copy, 'Um palco.pdf', 'Um palco.stacks');
  await press('Um palco');
  await settled();
  await highlighted();
  expect(await shown()).toEqual([]);
  await press('Juntar uma figura');
  await press('Usar a automática');
  await press('Pronto');
  expect(await shown()).toEqual([`1|${BOX.join('|')}`]);
  fine();
});
