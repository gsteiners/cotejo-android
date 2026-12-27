import { expect, test } from 'bun:test';
import { gunzipSync, gzipSync } from 'bun';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { LINES, flags, pack, pdf, wordBox } from './book';
import { wait } from './browser';
import { begin, leave, pull, read, where } from './epub';
import { add, address, at, b, fine, folder, go, library, press, quote, settled } from './setup';

/** Opens a book in place of the invented one. */
async function open(title: string, file: Uint8Array, packed: Uint8Array) {
  writeFileSync(join(folder, `${title}.pdf`), file);
  writeFileSync(join(folder, `${title}.stacks`), packed);
  await press('Fechar');
  await library();
  await add(`${title}.pdf`, `${title}.stacks`);
  await press(title);
  await settled();
}
const shown = (where: string, n = 0) => `[...document.querySelectorAll('${where}')].filter((e) => e.getClientRects().length)[${n}]`;
interface Seen { x: number; y: number; width: number; height: number; natural: number }
const figure = (where: string, n = 0) => b.until(`the figure in ${where}`, () => b.run<Seen | null>(`(() => {
  const img = ${shown(`${where} .picture img`, n)};
  if (!img?.naturalWidth) return null;
  const r = img.getBoundingClientRect();
  return { width: r.width, height: r.height, x: r.x + r.width / 2, y: r.y + r.height / 2, natural: img.naturalWidth };
})()`), 15000);
const figures = (where: string) => b.run<number>(`[...document.querySelectorAll('${where} [data-figures] .picture')].filter((e) => e.getClientRects().length).length`);
/** The colours of the four corners, in the order of reading. */
const corners = (where: string, n = 0) => b.run<string>(`(() => {
  const img = ${shown(`${where} .picture img`, n)};
  const own = document.createElement('canvas');
  [own.width, own.height] = [img.naturalWidth, img.naturalHeight];
  const pen = own.getContext('2d');
  pen.drawImage(img, 0, 0);
  const NAMES = { '100': 'red', '010': 'green', '001': 'blue', '110': 'yellow' };
  return [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]].map(([x, y]) => NAMES[[...pen.getImageData(own.width * x, own.height * y, 1, 1).data].slice(0, 3).map((v) => (v > 200 ? 1 : v < 55 ? 0 : '?')).join('')] ?? '?').join(' ');
})()`);

/** The caption is the line 7 of the first page, whose citation is moved to it, and that of the second page goes through the caption there. The figure is over the lines 10 to 14. */
const BOX = [30, wordBox(10, 0).y0, 390, wordBox(14, 0).y1];
const lineAt = (line: number, num: number) => `Running head ${num}\n${LINES.slice(0, line - 1).join('\n')}\n`.length;
const captionOf = (num: number) => [[num, lineAt(7, num)], [num, lineAt(7, num) + LINES[6].length]];
const captioned = (box = BOX) => {
  const file = pdf(12);
  const passage = (num: number, from: number, to: number) => ({ start_page: num, start_pos: lineAt(from, num), end_page: num, end_pos: lineAt(to, num) - 1, quote_passage: LINES[from - 1] });
  return open('Um palco', file, pack(12, file.length, [[1, 20, 0, 3]], 'Um palco', 'PALCO222', undefined, {
    cited: { 1: passage(1, 7, 8), 2: passage(2, 4, 12) }, figures: [1, 2].map((num) => ({ caption: captionOf(num), page: num, box })),
  }));
};

test('a highlight made here over a caption has its figure, with no internet, and so has the citation', async () => {
  await captioned();
  await b.drag(await at(7, 1), [await at(7, 4)], { hold: 600 });
  await press('Destacar em vermelho');
  await b.tap(await at(7, 2));
  await wait(300);
  expect(await quote()).toBe('7 is here only');
  const { width, height, natural, x, y } = await figure('aside');
  expect(width / height).toBeCloseTo((BOX[2] - BOX[0]) / (BOX[3] - BOX[1]), 1);
  expect(natural).toBeGreaterThanOrEqual(Math.floor(width * 2));
  await b.shot('figure-panel');

  // Alone, under what its caption says.
  await b.tap({ x, y });
  await b.until('the figure alone', () => b.run('!!document.querySelector("dialog")'));
  expect((await figure('dialog')).width).toBeGreaterThan(width * 1.5);
  expect(await b.run<string>('document.querySelector("dialog p").innerText')).toBe(LINES[6]);
  await b.shot('figure-alone');
  await press('Fechar a figura');
  await b.until('it to close', () => b.run('!document.querySelector("dialog")'));

  // The citation in the same place, which a tap brings.
  await b.tap(await at(7, 2));
  await wait(400);
  expect(await b.run<string>(`document.querySelector('aside [aria-pressed=true] .truncate')?.innerText ?? ''`)).toBe('Citação');
  expect(await figures('aside')).toBe(1);
  await figure('aside');

  // In the list, only the highlight that has a caption.
  await press('← Citações');
  await press('Destaques');
  await figure('[data-listed]');
  expect(await b.run<number[]>(`[...document.querySelectorAll('[data-listed]')].map((e) => e.querySelectorAll('[data-figures]').length)`)).toEqual([1, 0]);
  expect((await figure('[data-listed]')).height).toBeLessThanOrEqual(97);
  await b.shot('figure-list');
  fine();
});

test('a citation that only goes through a caption has no figure', async () => {
  await captioned();
  await press('Citações');
  await press('No livro todo');
  await b.run(`document.querySelector('[data-cited="2"]').click()`);
  await wait(500);
  expect(await quote()).toBe(LINES[3]);
  expect(await figures('aside')).toBe(0);
  await press('← Citações');
  await b.run(`document.querySelector('[data-cited="1"]').click()`);
  await wait(500);
  expect(await figures('aside')).toBe(1);
  fine();
});

test('one that lies on its side is turned to be read, from the page and drawn apart, and one of many parts has them all', async () => {
  const made = flags();
  const data = JSON.parse(new TextDecoder().decode(gunzipSync(made.pack as Uint8Array<ArrayBuffer>)));
  const text = 'Mapa 1. A bandeira';
  const boxOf = (page: number) => data.pages[page - 1].highlights[0].boxes[0];
  const caption = [[1, 0], [1, text.length]];
  data.figures = [{ caption, page: 1, box: boxOf(1), turn: 1, mine: true }, { caption, page: 1, box: boxOf(1), turn: -1, mine: true }, { caption, page: 4, box: boxOf(4), turn: 1, mine: true }];
  const words = [[0, 4, 20, 500, 60, 512], [5, 7, 65, 500, 80, 512], [8, 9, 85, 500, 95, 512], [10, 18, 100, 500, 170, 512]];
  const mark = { key: 'LEGENDA2', embedded: false, id: 9, kind: 'highlight', color: '#ffd400', comment: '', tags: [], text, label: '1', sort: '00000|000000|00000', position: JSON.stringify({ pageIndex: 0, rects: [[40, 78, 190, 90]] }), start: 0, end: text.length, boxes: [[20, 500, 170, 512]] };
  Object.assign(data.pages[0], { text, words, body: [0, text.length], highlights: [mark] });
  await open('A Book of Flags', made.file, gzipSync(new TextEncoder().encode(JSON.stringify(data))) as Uint8Array);
  await press('Destaques');
  await b.run(`document.querySelector('[data-listed="LEGENDA2"]').click()`);
  await wait(500);
  expect(await figures('aside')).toBe(3);
  const seen = ['blue red yellow green', 'green yellow red blue', 'red green blue yellow'];
  for (const [i, colours] of seen.entries()) {
    await b.run(`document.querySelectorAll('aside [data-figures] button')[${i}].scrollIntoView({ block: 'center' })`);
    const { width, height } = await figure('aside', i);
    expect(await corners('aside', i)).toBe(colours);
    expect(width / height).toBeCloseTo(i === 2 ? 200 / 130 : 130 / 200, 1);
  }
  await b.shot('figure-turned');
  // Larger than the page has it, it is drawn apart.
  for (const i of [0, 1]) {
    await b.run(`document.querySelectorAll('aside [data-figures] button')[${i}].click()`);
    const whole = await figure('dialog');
    await press('Aumentar a figura');
    await press('Aumentar a figura');
    await b.until('a sharper one', async () => (await figure('dialog')).natural > whole.natural, 15000);
    expect(await corners('dialog')).toBe(seen[i]);
    await press('Fechar a figura');
    await b.until('it to close', () => b.run('!document.querySelector("dialog")'));
  }
  fine();
});

test('on a phone that lies down, the figure leaves the buttons of the highlight in sight', async () => {
  // Taller than wide: with nothing to stop it, it would take the whole screen.
  const tall = [30, wordBox(10, 0).y0, 230, wordBox(27, 0).y1];
  await captioned(tall);
  await go('about:blank');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 760, height: 360, deviceScaleFactor: 2.75, mobile: true });
  try {
    await go(address());
    await settled();
    await b.drag(await at(7, 1), [await at(7, 4)], { hold: 600 });
    await press('Destacar em vermelho');
    await b.tap(await at(7, 2));
    await wait(400);
    const { width, height } = await figure('aside');
    expect(height).toBeLessThanOrEqual(0.3 * 360 + 1);
    expect(height).toBeGreaterThan(0.25 * 360);
    expect(width / height).toBeCloseTo((tall[2] - tall[0]) / (tall[3] - tall[1]), 1);
    expect(await b.run<number>(`document.querySelector('[aria-label="Mudar para azul"]').getBoundingClientRect().bottom`)).toBeLessThan(360);
    await b.shot('figure-phone');
    fine();
  } finally {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true });
  }
});

test('in an EPUB the figure is the picture of the book', async () => {
  await begin();
  leave({ pictures: true, captions: true });
  await read();
  await pull(1, 'Parágrafo 3 do', 'Parágrafo 3 do');
  await press('Destacar em vermelho');
  await b.tap(await where(1, 'grafo 3 do'));
  await wait(300);
  const { natural, width, height, x, y } = await figure('aside');
  expect([natural, Math.round((width / height) * 10)]).toEqual([300, 15]);
  await b.shot('figure-epub');
  await b.tap({ x, y });
  await b.until('the figure alone', () => b.run('!!document.querySelector("dialog")'));
  expect(await b.run<string>('document.querySelector("dialog p").innerText')).toStartWith('Parágrafo 3 do capítulo 1');
  expect((await figure('dialog')).height).toBeGreaterThan(height);
  await press('Fechar a figura');
  await b.until('it to close', () => b.run('!document.querySelector("dialog")'));
  await press('← Citações');
  await press('Destaques');
  expect((await figure('[data-listed]')).natural).toBe(300);
  fine();
});
