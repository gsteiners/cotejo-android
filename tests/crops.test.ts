import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crop, flags, pack, pdf, wordBox } from './book';
import { Point, wait } from './browser';
import { add, address, at, b, fine, folder, go, library, panel, paper, press, quote, settled } from './setup';

/** Opens a book in place of the invented one, with its list of highlights when it has the panel. */
async function open(title: string, file: Uint8Array, packed: Uint8Array) {
  writeFileSync(join(folder, `${title}.pdf`), file);
  writeFileSync(join(folder, `${title}.stacks`), packed);
  await press('Fechar');
  await library();
  await add(`${title}.pdf`, `${title}.stacks`);
  await press(title);
  await settled();
}
// Over the lines 3 to 8 of the first page: a citation is in the line 4, and a highlight in the 6.
const BOX = [30, wordBox(3, 0).y0, 390, wordBox(8, 0).y1];
const withCrop = (box = BOX) => { const file = pdf(12); return open('Um palco', file, pack(12, file.length, [[1, 6, 0, 3], [1, 3, 0, 1]], 'Um palco', 'PALCO222', undefined, { marked: { 1: { ...crop(box), color: '#ff6666' } } })); };

const frame = () => b.run<{ x: number; y: number; width: number; height: number; chosen: boolean; color: string; paint: string }>(`(() => {
  const e = document.querySelector('[data-page="1"] [data-crop]');
  const { x, y, width, height } = e.getBoundingClientRect();
  return { x, y, width, height, chosen: e.dataset.selected !== undefined, color: getComputedStyle(e).borderTopColor, paint: getComputedStyle(e).backgroundColor };
})()`);
const shown = (where: string) => `document.querySelector('${where} [data-picture-of] img')`;
const picture = (where: string) => b.until('the picture of the crop', () => b.run<{ width: number; height: number; x: number; y: number; natural: number } | null>(`(() => {
  const img = ${shown(where)};
  if (!img?.naturalWidth) return null;
  const r = img.getBoundingClientRect();
  return { width: r.width, height: r.height, x: r.x + r.width / 2, y: r.y + r.height / 2, natural: img.naturalWidth };
})()`), 15000);
const tab = () => b.run<string>(`document.querySelector('aside [aria-pressed=true] .truncate')?.innerText ?? ''`);
const slowTap = async (p: Point) => { await b.tap(p); await wait(400); }; // two at once are something else
const crops = () => b.run<number>('document.querySelectorAll("[data-page] [data-crop]").length');

test('a crop is a frame, and taps go from it to what it covers', async () => {
  await withCrop();
  expect(await crops()).toBe(1);
  const before = await frame();
  expect([before.chosen, before.color, before.paint]).toEqual([false, 'rgb(255, 102, 102)', 'rgba(0, 0, 0, 0)']);
  await b.shot('crop-page');

  await slowTap(await at(6, 1));
  expect((await frame()).chosen).toBe(true);
  expect(await b.run<string>('document.querySelector("aside").innerText')).toContain('Seu recorte');
  const { width, height, natural } = await picture('aside');
  expect(width / height).toBeCloseTo((BOX[2] - BOX[0]) / (BOX[3] - BOX[1]), 1);
  expect(natural).toBeGreaterThanOrEqual(Math.floor(width * 2));
  await b.shot('crop-panel');
  await slowTap(await at(6, 1));
  expect(await quote()).toBe('Line 6 is here');
  expect((await frame()).chosen).toBe(false);
  await slowTap(await at(6, 1));
  expect((await frame()).chosen).toBe(true);

  // Over the citation, it is the crop and then the citation. The crop is open already, so this tap goes on.
  await slowTap(await at(4, 1));
  expect(await tab()).toBe('Citação');
  await slowTap(await at(4, 1));
  expect(await tab()).toBe('Recorte');
  fine();
});

test('in the list a crop has its picture, made only when it is seen', async () => {
  await withCrop();
  await press('Destaques');
  const { height } = await picture('[data-listed="MARK0003"]');
  expect(height).toBeLessThanOrEqual(97);
  expect(await b.run<string>(`document.querySelector('[data-listed="MARK0003"]').innerText`)).toContain('recorte');
  await b.shot('crop-list');
  await press('Copiar estes destaques');
  expect(await b.run<string>('window.copy')).toContain('(recorte) (p. 11)');
  fine();
});

/** The colours of the four corners of a picture, in the order of reading. */
const corners = (where: string) => b.run<string>(`(() => {
  const img = ${shown(where)};
  const own = document.createElement('canvas');
  [own.width, own.height] = [img.naturalWidth, img.naturalHeight];
  const pen = own.getContext('2d');
  pen.drawImage(img, 0, 0);
  const NAMES = { '100': 'red', '010': 'green', '001': 'blue', '110': 'yellow' };
  return [[0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]].map(([x, y]) => NAMES[[...pen.getImageData(own.width * x, own.height * y, 1, 1).data].slice(0, 3).map((v) => (v > 200 ? 1 : v < 55 ? 0 : '?')).join('')] ?? '?').join(' ');
})()`);

test('on pages that are turned and cut, the picture is what the crop covers', async () => {
  const { file, pack } = flags();
  await open('A Book of Flags', file, pack);
  await press('Destaques');
  const seen = ['red green blue yellow', 'blue red yellow green', 'yellow blue green red', 'green yellow red blue'];
  for (const [i, colours] of seen.entries()) {
    const row = `[data-listed="FLAG000${i + 2}"]`;
    await b.run(`document.querySelector('${row}').scrollIntoView({ block: 'center' })`);
    await picture(row);
    expect(await corners(row)).toBe(colours);
  }

  // The last page is far: going to it by the list brings the crop to the screen, though there is no text there.
  await b.run(`document.querySelector('[data-listed="FLAG0005"]').click()`);
  await wait(600);
  const { y, chosen } = await b.run<{ y: number; chosen: boolean }>(`(() => { const e = document.querySelector('[data-page="4"] [data-crop]'); return { y: e.getBoundingClientRect().y, chosen: e.dataset.selected !== undefined }; })()`);
  expect(chosen).toBe(true);
  expect(y).toBeGreaterThan(100);
  expect(y).toBeLessThan(400);

  // Alone on the screen, sharper and with the same colours.
  const small = await picture('aside');
  await b.tap(small);
  await b.until('the picture alone', () => b.run('!!document.querySelector("dialog")'));
  const whole = await picture('dialog');
  expect(whole.height).toBeGreaterThan(small.height * 1.5);
  await press('Aumentar a figura');
  const wide = await b.until('a sharper one', async () => { const p = await picture('dialog'); return p.natural > whole.natural && p; }, 15000);
  expect(wide.width).toBeGreaterThan(whole.width * 1.4);
  expect(await corners('dialog')).toBe('green yellow red blue');
  await b.shot('crop-alone');
  await press('Fechar a figura');
  await b.until('it to close', () => b.run('!document.querySelector("dialog")'));
  expect(await panel()).toBe(true);
  fine();
});

test('on a phone, a crop that is touched stays in sight with its picture, and at night the page is dark and the picture is not', async () => {
  await withCrop([30, wordBox(22, 0).y0, 390, wordBox(27, 0).y1]);
  await paper('Noturno');
  await go('about:blank');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 393, height: 760, deviceScaleFactor: 2.75, mobile: true });
  try {
    await go(address());
    await settled();
    await slowTap(await at(24, 1));
    const { x, width } = await picture('aside');
    expect([x > 0, x < 393, width <= 393]).toEqual([true, true, true]);
    expect((await frame()).chosen).toBe(true);
    expect(await b.run<boolean>('document.querySelector("[data-crop]").getBoundingClientRect().top < document.querySelector("aside").getBoundingClientRect().top - 40')).toBe(true);
    await b.shot('crop-phone-night');
    fine();
  } finally {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true });
  }
});
