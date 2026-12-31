// Drawing crops and moving their corners. `crops.test.ts` has how they are shown.
import { afterEach, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openBook } from '../src/book';
import { Box, cropAt } from '../src/marks';
import { PAGE, crop, flags, pack, pdf, wordBox } from './book';
import { Point, wait } from './browser';
import { epub, epubPack } from './epub';
import { add, address, at, b, bar, chosen, fine, folder, go, header, library, panel, press, quote, scrolled, settled, text, toTop } from './setup';
import { addPack, arrives, connectTo, only, open as openZotero, panel as zoteroPanel, read, syncNow, zotero } from './zotero';

const TABLET = { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true };
afterEach(() => b.send('Emulation.setDeviceMetricsOverride', TABLET));

/** Opens a book whose package knows Zotero, in place of the invented one, which is of the first packages and has no places in the file. */
async function open(marked?: object, title = 'Um palco') {
  const file = pdf(12, title.length); // another file is another book
  writeFileSync(join(folder, `${title}.pdf`), file);
  writeFileSync(join(folder, `${title}.stacks`), pack(12, file.length, marked ? [[1, 6, 0, 3]] : [], title, 'PALCO222', undefined, marked ? { marked: { 0: marked } } : {}));
  await press('Fechar');
  await library();
  await add(`${title}.pdf`, `${title}.stacks`);
  await press(title);
  await settled();
}
const sheet = (num = 1) => b.run<{ x: number; y: number; width: number; height: number }>(`(() => { const { x, y, width, height } = document.querySelector('[data-page="${num}"]').getBoundingClientRect(); return { x, y, width, height }; })()`);
/** A place of a page, in points, on the screen. */
const on = async (x: number, y: number, num = 1): Promise<Point> => { const s = await sheet(num); return { x: s.x + (x * s.width) / PAGE.width, y: s.y + (y * s.width) / PAGE.width }; };
const boxes = (what: string) => b.run<number[][]>(`[...document.querySelectorAll('${what}')].map((e) => {
  const page = [...document.querySelectorAll('[data-scroll] [data-page]')].find((p) => { const [a, r] = [e.getBoundingClientRect(), p.getBoundingClientRect()]; return a.y + a.height / 2 >= r.y && a.y + a.height / 2 < r.bottom; }).getBoundingClientRect();
  const { x, y, right, bottom } = e.getBoundingClientRect();
  const by = ${PAGE.width} / page.width;
  return [(x + 2 - page.x) * by, (y + 2 - page.y) * by, (right - 2 - page.x) * by, (bottom - 2 - page.y) * by];
})`);
const crops = () => boxes('[data-page] [data-crop]');
const near = (is: number[], should: number[], by = 1.5) => is.forEach((v, i) => { if (Math.abs(v - should[i]) > by) throw new Error(`${is.map((n) => n.toFixed(1))} is not ${should}`); });
const cropping = () => b.run<boolean>('!!document.querySelector("[data-cropping]")');
const toast = () => b.run<string>('document.querySelector("[data-toast]")?.innerText.split("\\n").filter((l) => l.trim()).join(" | ") ?? ""');
const corners = () => b.run<Record<string, { x: number; y: number; left: number; top: number; right: number; bottom: number }>>(`Object.fromEntries([...document.querySelectorAll('[data-corner]')].map((e) => { const { left, top, right, bottom } = e.getBoundingClientRect(); return [e.dataset.corner, { x: (left + right) / 2, y: (top + bottom) / 2, left, top, right, bottom }]; }))`);
const zoomOf = async () => (await sheet()).width;

test('a finger draws a crop, once, and it is there to be commented, coded and undone', async () => {
  await open();
  await press('Recortar');
  expect(await text()).toContain('Arraste para desenhar o recorte.');
  const before = await scrolled();
  await b.touch('touchStart', [await on(60, 80)]);
  for (const [x, y] of [[80, 90], [150, 120], [300, 200]]) { await b.touch('touchMove', [await on(x, y)]); await wait(20); }
  near((await boxes('[data-drawn]'))[0], [60, 80, 300, 200]);
  await b.shot('cropping');
  await b.touch('touchEnd', []);
  await wait(150);
  expect(await scrolled()).toBe(before);
  expect([await cropping(), await chosen(), (await crops()).length]).toEqual([false, 0, 1]);
  near((await crops())[0], [60, 80, 300, 200]);
  expect(await toast()).toBe('Recorte criado | Códigos | Comentar | Desfazer');
  await b.shot('cropped');

  // One finger scrolls again.
  const from = await on(200, 160);
  await b.drag(from, [{ x: from.x, y: from.y - 80 }]);
  expect(await scrolled()).toBeGreaterThan(before + 30);
  await press('Desfazer a última');
  expect(await crops()).toEqual([]);
  expect(await bar()).toBe(false);
  fine();
});

test('drawn from any corner and out of the page, it takes only what is on the page; one too small is refused; it takes the last colour', async () => {
  await open();
  await b.drag(await at(6, 0), [await at(6, 3)], { hold: 600 });
  await press('Destacar em verde');
  await press('Recortar');
  expect(await toast()).toBe('');
  await b.tap(await at(6, 1)); // it opens nothing
  expect(await panel()).toBe(true);
  expect(await quote()).toBe('');
  await b.drag(await on(100, 100), [await on(200, 107)]);
  expect([await cropping(), (await crops()).length]).toEqual([true, 0]);
  expect(await text()).toContain('O recorte é pequeno demais');
  const { x, y } = await on(200, 180);
  await b.drag({ x, y }, [{ x: x - 700 < 5 ? 5 : x - 700, y: y - 60 }]);
  expect(await cropping()).toBe(false);
  const [[x0, , x1, y1]] = await crops();
  near([x0, x1, y1], [0, 200, 180]);
  expect(await b.run<string>('getComputedStyle(document.querySelector("[data-crop]")).borderTopColor')).toBe('rgb(95, 178, 54)');

  // Given up by its button, and by what is opened from the list.
  await press('Recortar');
  await press('Cancelar');
  expect(await cropping()).toBe(false);
  await press('Recortar');
  await press('Destaques');
  await b.run('document.querySelector("[data-listed]").click()');
  await wait(400);
  expect([await cropping(), (await crops()).length]).toEqual([false, 1]);
  fine();
});

test('meanwhile two fingers make the pages larger and move them, and draw nothing', async () => {
  await open();
  await press('Recortar');
  const [width, top] = [await zoomOf(), await scrolled()];
  const two = (y: number, apart: number, x = 420): Point[] => [{ x: x - apart, y }, { x: x + apart, y }];
  // The second finger comes a little after the first, which has already begun a rectangle.
  await b.touch('touchStart', [two(420, 80)[0]]);
  await b.touch('touchMove', [{ x: 345, y: 424 }]);
  await wait(40);
  await b.touch('touchStart', two(420, 80));
  for (let i = 1; i <= 10; i++) { await b.touch('touchMove', two(420 - i * 20, 80)); await wait(16); }
  await b.touch('touchEnd', []);
  await wait(300);
  expect(await zoomOf()).toBeCloseTo(width, 0);
  expect(Math.abs(await scrolled() - top - 200)).toBeLessThan(12);
  expect([await cropping(), (await crops()).length]).toEqual([true, 0]);

  // Larger, and what was between the fingers goes with them.
  const word = await at(20, 3);
  await b.touch('touchStart', two(word.y, 60, word.x));
  for (let i = 1; i <= 10; i++) { await b.touch('touchMove', two(word.y - i * 5, 60 + i * 6, word.x)); await wait(16); }
  await b.touch('touchEnd', []);
  await wait(500);
  expect(await zoomOf()).toBeGreaterThan(width * 1.8);
  const now = await at(20, 3);
  expect(Math.abs(now.y - (word.y - 50))).toBeLessThan(8);
  expect(Math.abs(now.x - word.x)).toBeLessThan(8);
  await b.shot('cropping-larger');

  // It still draws, where the finger is.
  const [a, z] = [{ x: 300, y: 200 }, { x: 600, y: 380 }];
  const s = await sheet();
  await b.drag(a, [z]);
  const by = PAGE.width / s.width;
  near((await crops())[0], [(a.x - s.x) * by, (a.y - s.y) * by, (z.x - s.x) * by, (z.y - s.y) * by]);
  fine();
});

test('a pen draws, and the hand that rests with it does not spoil it; near the edge the page comes along', async () => {
  await open();
  await press('Recortar');
  const from = await on(80, 120);
  await b.pen(true);
  await b.touch('touchStart', [from]);
  await b.pen(false);
  await b.touch('touchMove', [{ x: from.x + 60, y: from.y + 30 }]);
  const hand = { x: 700, y: 560 };
  await b.touch('touchStart', [{ x: from.x + 60, y: from.y + 30 }, hand]);
  await b.touch('touchMove', [{ x: from.x + 200, y: 600 }, hand]);
  await wait(500);
  const top = await scrolled();
  expect(top).toBeGreaterThan(80);
  await b.touch('touchMove', [{ x: from.x + 200, y: 400 }, hand]);
  await wait(50);
  await b.touch('touchEnd', []);
  await wait(200);
  const [[x0, y0, x1, y1]] = await crops();
  near([x0, y0], [80, 120]);
  const s = await sheet();
  near([x1, y1], [(from.x + 200 - s.x) * PAGE.width / s.width, (400 - s.y) * PAGE.width / s.width], 3);
  fine();
});

test('the corners change it, out of what it covers, and in the middle a finger scrolls', async () => {
  await open({ ...crop([80, 90, 300, 180]), color: '#ff6666' });
  await b.tap(await at(6, 3));
  await wait(400);
  const all = await corners();
  expect(Object.keys(all).sort()).toEqual(['ne', 'nw', 'se', 'sw']);
  const [low, high] = [await on(80, 90), await on(300, 180)];
  for (const [name, c] of Object.entries(all)) {
    expect([c.right - c.left, c.bottom - c.top]).toEqual([44, 44]);
    expect(name[1] === 'w' ? c.right <= low.x + 1 : c.left >= high.x - 1).toBe(true);
    expect(name[0] === 'n' ? c.bottom <= low.y + 1 : c.top >= high.y - 1).toBe(true);
  }
  await b.shot('crop-corners');
  const scale = (await sheet()).width / PAGE.width;
  const pull = async (name: string, x: number, y: number) => { const c = (await corners())[name]; await b.drag(c, [{ x: c.x + x * scale, y: c.y + y * scale }]); };
  await pull('se', 40, 30);
  near((await crops())[0], [80, 90, 340, 210]);
  await pull('nw', 30, -20);
  near((await crops())[0], [110, 70, 340, 210]);
  await pull('sw', 400, -400); // no further than the smallest that Zotero takes
  near((await crops())[0], [330, 70, 340, 80]);
  expect(await panel()).toBe(true);
  for (let i = 0; i < 3; i++) await press('Desfazer a última');
  near((await crops())[0], [80, 90, 300, 180]);
  const before = await scrolled();
  const middle = await on(190, 160);
  await b.drag(middle, [{ x: middle.x, y: middle.y - 90 }]);
  expect(await scrolled()).toBeGreaterThan(before + 30);
  near((await crops())[0], [80, 90, 300, 180]);

  // With a passage chosen, only that has handles.
  await wait(600); // a finger that comes while the pages move only stops them
  await b.drag(await at(12, 1), [await at(12, 3)], { hold: 600 });
  expect(await corners()).toEqual({});
  await press('Cancelar');
  expect(Object.keys(await corners()).length).toBe(4);
  await press('Excluir');
  expect(await toast()).toBe('Recorte excluído | Desfazer');
  expect(await corners()).toEqual({});
  fine();
});

test('one of the whole page has its corners where they can be touched, and one inside the PDF has none', async () => {
  await open({ ...crop([0, 0, PAGE.width, PAGE.height]) });
  await b.tap(await at(6, 1));
  await wait(400);
  const c = await corners();
  const { left, right } = await b.run<{ left: number; right: number }>('(() => { const { left, right } = document.querySelector("[data-scroll]").getBoundingClientRect(); return { left, right }; })()');
  for (const name of ['nw', 'ne']) expect([c[name].left >= left, c[name].right <= right]).toEqual([true, true]);
  const scale = (await sheet()).width / PAGE.width;
  await b.drag(c.nw, [{ x: c.nw.x + 50 * scale, y: c.nw.y + 40 * scale }]);
  near((await crops())[0], [50, 40, PAGE.width, PAGE.height]);
  await open({ ...crop([80, 100, 300, 220]), embedded: true }, 'Outro palco');
  await b.tap(await at(6, 3));
  await wait(400);
  expect(await b.run<boolean>('document.querySelector("[data-crop]").dataset.selected !== undefined')).toBe(true);
  expect(await corners()).toEqual({});
  fine();
});

test('it goes to Zotero as an image without text, and its new corners after it', async () => {
  await openZotero();
  await press('Fechar');
  await library();
  await addPack();
  await connectTo();
  await read();
  await press('Recortar');
  await b.drag(await on(60, 80), [await on(300, 200)]);
  await press('Comentar');
  await b.until('the comment', () => b.run('document.activeElement?.tagName === "TEXTAREA"'));
  await b.send('Input.insertText', { text: 'a planta do palco' });
  await arrives('the crop', () => [...zotero.items.values()].some((d) => d.annotationComment));
  const made = only();
  expect([made.annotationType, 'annotationText' in made, made.annotationColor, made.annotationPageLabel, made.annotationComment]).toEqual(['image', false, '#ffd400', '11', 'a planta do palco']);
  const { pageIndex, rects } = JSON.parse(made.annotationPosition);
  expect([pageIndex, rects.length]).toEqual([0, 1]);
  near(rects[0], [60, PAGE.height - 200, 300, PAGE.height - 80]);
  expect(made.annotationSortIndex).toMatch(/^00000\|\d{6}\|000(79|80|81)$/);

  const c = (await corners()).se;
  const scale = (await sheet()).width / PAGE.width;
  await b.drag(c, [{ x: c.x + 40 * scale, y: c.y }]);
  await zoteroPanel();
  await syncNow();
  near(JSON.parse(only().annotationPosition).rects[0], [60, PAGE.height - 200, 340, PAGE.height - 80]);
  expect(only().annotationComment).toBe('a planta do palco');
  expect(await text()).not.toContain('para escolher');
  await press('Desfazer a última');
  await zoteroPanel();
  await syncNow();
  near(JSON.parse(only().annotationPosition).rects[0], [60, PAGE.height - 200, 300, PAGE.height - 80]);
  fine();
});

test('there is no such button in an EPUB, nor with a package that does not say where things are in the file, nor without one', async () => {
  const has = () => b.run<boolean>('!!document.querySelector("[aria-label=Recortar]")');
  expect(await has()).toBe(false); // the invented book is of the first packages
  await open();
  expect(await has()).toBe(true);
  await press('Fechar');
  await library();
  writeFileSync(join(folder, 'sozinho.pdf'), pdf(3));
  await add('sozinho.pdf');
  await press('sozinho');
  await settled();
  expect(await has()).toBe(false);
  writeFileSync(join(folder, 'livro.epub'), epub());
  writeFileSync(join(folder, 'livro.stacks'), epubPack(epub().length));
  await press('Fechar');
  await library();
  await add('livro.epub', 'livro.stacks');
  await press('An Invented EPUB');
  await b.until('the text', () => b.run('!!document.querySelector("[data-chapter]")'), 20000);
  expect(await has()).toBe(false);
  fine();
});

test('on a phone the button fits, in the bar or in the box of the appearance, the panel leaves, and a crop is drawn and changed', async () => {
  await open();
  for (const [width, height] of [[360, 640], [393, 760], [640, 340], [780, 360]]) {
    await go('about:blank');
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
    await go(address());
    await settled();
    await toTop();
    expect(await header()).toBe(true);
    await press('Painel');
    expect(await panel()).toBe(true);
    const standing = height > width;
    if (standing) await press('Aparência');
    await press('Recortar');
    expect([await panel(), await cropping(), await b.run<boolean>('!!document.querySelector("dialog")')]).toEqual([false, true, false]);
    const cancel = await b.run<{ height: number; left: number; right: number }>('(() => { const { height, left, right } = [...document.querySelectorAll("[data-cropbar] button")][0].getBoundingClientRect(); return { height, left, right }; })()');
    expect([cancel.height >= 40, cancel.left >= 0, cancel.right <= width]).toEqual([true, true, true]);
    await b.shot(`cropping-phone-${width}`);
    await b.drag(await on(60, 60), [await on(300, 120)]);
    near((await crops())[0], [60, 60, 300, 120]);
    const seen = await b.run<{ left: number; right: number }[]>('[...document.querySelectorAll("header button, [data-toast] button")].map((e) => { const { left, right } = e.getBoundingClientRect(); return { left, right }; })');
    expect([Math.min(...seen.map((r) => r.left)) >= 0, Math.max(...seen.map((r) => r.right)) <= width]).toEqual([true, true]);
    await b.shot(`cropped-phone-${width}`);
    await press('Desfazer a última');
  }
  fine();
});

test('on pages that are turned and cut, and in the order of reading, it is where Cotejo would put it', async () => {
  // The numbers are those that `highlights._crop` of Cotejo gives for the same rectangles.
  const { contents } = await openBook(new Blob([flags().pack as Uint8Array<ArrayBuffer>]));
  const seen: [Box, string][] = [[[80, 160, 280, 290], '00000|000000|00130'], [[270, 80, 400, 280], '00001|000000|00130'], [[100, 270, 300, 400], '00002|000000|00130'], [[160, 100, 290, 300], '00003|000000|00130']];
  seen.forEach(([box, sort], i) => {
    const made = cropAt(contents[i], box)!;
    expect(JSON.parse(made.position)).toEqual({ pageIndex: i, rects: [[100, 300, 300, 430]] });
    expect([made.sort, made.label, made.text]).toEqual([sort, String(i + 1), '']);
  });
  const [page] = (await openBook(new Blob([pack(1, 1, [], '', 'PALCO222') as Uint8Array<ArrayBuffer>]))).contents;
  const w = wordBox(5, 2);
  const before = page.text.slice(0, page.words.find((o) => o[2] === w.x0 && o[3] === w.y0)![0]).replace(/\s/g, '').length;
  expect(cropAt(page, [w.x0 + 1, w.y0, w.x0 + 60, w.y0 + 40])!.sort).toBe(`00000|${String(before).padStart(6, '0')}|${String(Math.trunc(w.y0)).padStart(5, '0')}`);
  expect(JSON.parse(cropAt(page, [100, 900, -50, 500])!.position).rects).toEqual([[0, 0, 100, 100]]);
  expect([cropAt(page, [10, 10, 19, 200]), cropAt(page, [500, 10, 900, 200])]).toEqual([null, null]);
});

test('the first tap after a quick stroke counts, and a mouse that draws opens nothing under it', async () => {
  await open({}, 'Um palco de luz');
  await press('Recortar');
  await b.drag(await on(100, 200), [await on(300, 280)]);
  await press('Recortar');
  expect(await cropping()).toBe(true);
  const mouse = async (type: string, p: Point) => { await b.send('Input.dispatchMouseEvent', { type, ...p, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 }); await wait(30); };
  await mouse('mousePressed', await on(50, 100));
  await mouse('mouseMoved', await on(90, 120));
  await mouse('mouseMoved', await at(6, 1)); // over a highlight
  await mouse('mouseReleased', await at(6, 1));
  await wait(300);
  expect([await cropping(), (await crops()).length, await quote(), await b.run<number>('document.querySelectorAll("[data-selected]").length')]).toEqual([false, 2, '', 0]);
  fine();
});

test('lying down, the bar of a phone has room for it with everything else that may be there', async () => {
  await open();
  await go('about:blank');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 640, height: 340, deviceScaleFactor: 2.75, mobile: true });
  await go(address());
  await settled();
  await press('Recortar');
  await b.drag(await on(60, 60), [await on(300, 120)]);
  await press('Buscar no livro');
  await b.run('document.querySelector("aside input").focus()');
  await b.send('Input.insertText', { text: 'Line 9' });
  await b.until('results', async () => (await b.run<number>('document.querySelectorAll("aside mark").length')) > 0);
  await b.run('document.querySelector("aside mark").closest("button").click()');
  await b.until('the way back', () => b.run('document.querySelector("header").textContent.includes("Voltar")'));
  for (const [width, height, count] of [[640, 340, 9], [780, 360, 9], [360, 640, 8]]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
    await wait(300);
    const all = await b.run<{ top: number; left: number; right: number }[]>('[...document.querySelectorAll("header button")].map((e) => e.getBoundingClientRect()).filter((r) => r.width).map(({ top, left, right }) => ({ top, left, right }))');
    expect([width, all.length, new Set(all.map((r) => r.top)).size]).toEqual([width, count, 1]);
    expect([width, Math.min(...all.map((r) => r.left)) >= 0, Math.max(...all.map((r) => r.right)) <= width]).toEqual([width, true, true]);
    await b.shot(`cropping-bar-${width}`);
  }
  fine();
});
