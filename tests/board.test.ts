// The board of Excalidraw beside the page (the prototype): brought apart, kept in the device, and going from the page to a card and back.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pack } from './book';
import { Point, wait } from './browser';
import { add, address, at, b, fine, folder, go, library, press, settled, site, text } from './setup';

const BOARD = 'section[aria-label="Quadro"]';
const shown = () => b.run<boolean>(`!!document.querySelector('${BOARD} canvas.interactive')`);
interface Kept { elements: { id: string; type: string; x: number; y: number; width: number; height: number; text?: string; fileId?: string; customData?: { cotejo?: { highlight: string; page: number } } }[]; view: { scrollX: number; scrollY: number; zoom: { value: number } } }
/** What is on the disk. */
const setting = <T>(name: string) => b.run<T | null>(`new Promise((ok) => { const open = indexedDB.open('stacks-leitor'); open.onsuccess = () => { const r = open.result.transaction('settings').objectStore('settings').get('${name}'); r.onsuccess = () => { open.result.close(); ok(r.result ?? null); }; }; })`);
const kept = () => setting<Kept>('board');
const cards = async () => (await kept())?.elements.filter((e) => e.type === 'rectangle').length ?? 0;
/** Asks now and then: each time, `cards` reads the whole board from the disk, and a slow computer would do nothing else. */
const until = (what: string, get: () => Promise<unknown>) => b.until(what, async () => { const got = await get(); if (!got) await wait(250); return got; }, 20000);

async function openBoard() {
  await press('Aparência');
  await press('Quadro (teste)');
  await until('the board', shown);
  await wait(700);
}
/** The middle of a box of a card on the screen, by how the board was last kept. */
async function boxOf(n: number): Promise<Point> {
  const { elements, view } = (await kept())!;
  const e = elements.filter((e) => e.type === 'rectangle')[n];
  const r = await b.run<{ x: number; y: number }>(`(() => { const r = document.querySelector('${BOARD} canvas.interactive').getBoundingClientRect(); return { x: r.x, y: r.y }; })()`);
  return { x: r.x + (e.x + e.width / 2 + view.scrollX) * view.zoom.value, y: r.y + (e.y + Math.min(e.height / 2, 40) + view.scrollY) * view.zoom.value };
}
/** Puts a passage of the page on the board. */
async function put(line = 4, num = 1) {
  const before = await cards();
  await b.drag(await at(line, 0, num), [await at(line, 3, num)], { hold: 600 });
  await press('Pôr no quadro');
  await until('the card to be kept', async () => await cards() === before + 3);
  await wait(300);
}

beforeEach(async () => {
  await press('Fechar');
  await library();
  writeFileSync(join(folder, 'marked.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, [], undefined, 'ATTACH22'));
  await add('marked.stacks');
  await press('An Invented Book');
  await settled();
});
afterEach(() => b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true }));

test('a passage goes to the board, and its card leads back to it', async () => {
  const asked: string[] = [];
  site.change = (name, t) => { if (name.startsWith('quadro/')) asked.push(name); return t; };
  await b.run(`void (window.refused = [], addEventListener('securitypolicyviolation', (e) => refused.push(e.violatedDirective + ' ' + e.blockedURI)))`);
  await openBoard();
  await b.shot('board-empty');
  expect(asked.length).toBe(1);
  await put();
  await b.shot('board-card');
  await b.run('void (document.querySelector("[data-scroll]").scrollTop = 4000)');
  await wait(600);
  await b.tap(await boxOf(0));
  await until('the passage', () => b.run('[...document.querySelectorAll("[data-page]")].some((e) => e.dataset.page === "1" && e.getBoundingClientRect().bottom > 60)'));
  await wait(400);
  await b.shot('board-led');
  expect(await shown()).toBe(true);
  // The same with a pen, after which a hand that rests does not draw.
  await b.run('void (document.querySelector("[data-scroll]").scrollTop = 4000)');
  await wait(600);
  await b.pen(true);
  await b.tap(await boxOf(0));
  await until('the passage', () => b.run('document.querySelector("[data-scroll]").scrollTop < 500'));
  await b.pen(false);
  // The letters are inside the script, as the page takes none from an address.
  expect(await b.run('document.fonts.load("20px Excalifont").then((all) => all.length)')).toBeGreaterThan(0);
  expect(await b.run('window.refused')).toEqual([]);
  fine();
});

/** Up to where the page is scrolled, and where the board is looked at. */
const places = async () => ({ page: await b.run<number>('document.querySelector("[data-scroll]").scrollTop'), view: (await kept())!.view });
const editor = () => b.run<{ value: string; bottom: number; top: number } | null>(`(() => { const e = document.querySelector('.excalidraw-wysiwyg'); if (!e) return null; const r = e.getBoundingClientRect(); return { value: e.value, bottom: r.bottom, top: r.top }; })()`);

test('moving a card, staying on it or writing in it is not going to its passage, and each side has its own touches', async () => {
  await openBoard();
  await put();
  await b.run('void (document.querySelector("[data-scroll]").scrollTop = 4000)');
  await wait(1000);
  const from = await boxOf(0);
  const [before, at0] = [await places(), (await kept())!.elements[0]];
  await b.drag(from, [{ x: from.x + 20, y: from.y + 190 }]);
  await until('the move to be kept', async () => (await kept())!.elements[0].y > at0.y + 100);
  await wait(500);
  expect((await places()).page).toBe(before.page);
  // The card goes whole.
  const { elements } = (await kept())!;
  expect(new Set(elements.map((e) => Math.round(e.x))).size).toBeLessThanOrEqual(2); // boxes and texts
  await b.touch('touchStart', [await boxOf(0)]);
  await wait(900);
  await b.touch('touchEnd', []);
  await wait(500);
  expect((await places()).page).toBe(before.page);
  await b.run('void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))');
  const empty = await b.run<Point>(`(() => { const r = document.querySelector('${BOARD} canvas.interactive').getBoundingClientRect(); return { x: r.x + 60, y: r.y + 330 }; })()`);
  await b.tap(empty);
  // The page scrolls, and the board stays.
  const view = (await places()).view;
  await b.drag({ x: 300, y: 500 }, [{ x: 300, y: 300 }]);
  await wait(1200);
  const after = await places();
  expect(after.page).toBeGreaterThan(before.page + 100);
  expect(after.view).toEqual(view);
  // Two fingers move the board, and the page stays.
  await b.touch('touchStart', [empty, { x: empty.x + 100, y: empty.y }]);
  for (let i = 1; i <= 10; i++) { await b.touch('touchMove', [{ x: empty.x, y: empty.y - i * 8 }, { x: empty.x + 100, y: empty.y - i * 8 }]); await wait(20); }
  await b.touch('touchEnd', []);
  await until('the board to move', async () => Math.abs((await places()).view.scrollY - view.scrollY) > 30);
  expect((await places()).page).toBe(after.page);
  fine();
});

test('a finger that shakes still leads to the passage and moves nothing, also after one whose end was not heard', async () => {
  await openBoard();
  await put();
  const { x, y } = (await kept())!.elements[0];
  const lead = async (by: number) => {
    await b.run('void (document.querySelector("[data-scroll]").scrollTop = 4000)');
    await wait(900);
    const on = await boxOf(0);
    await b.touch('touchStart', [on]);
    for (const d of [by / 2, by]) { await wait(30); await b.touch('touchMove', [{ x: on.x + d, y: on.y + d / 2 }]); }
    await b.touch('touchEnd', []);
    await until('the passage', () => b.run('document.querySelector("[data-scroll]").scrollTop < 500'));
    await wait(1000);
    const [now] = (await kept())!.elements;
    expect([now.x, now.y]).toEqual([x, y]);
  };
  await lead(2);
  await lead(7); // chosen by now
  await b.run(`void document.querySelector('${BOARD} .excalidraw button').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, pointerId: 99, pointerType: 'touch', isPrimary: true }))`);
  await lead(0);
  fine();
});

test('two taps write in a card, over the keyboard, and what is written is kept', async () => {
  await openBoard();
  await put();
  const from = await boxOf(0);
  await b.drag(from, [{ x: from.x, y: from.y + 250 }]);
  await until('the move to be kept', async () => (await boxOf(0)).y > from.y + 200);
  await b.run('void (document.querySelector("[data-scroll]").scrollTop = 4000)');
  await wait(600);
  const place = await b.run<number>('document.querySelector("[data-scroll]").scrollTop');
  const card = await boxOf(0);
  await b.touch('touchStart', [card]);
  await b.touch('touchEnd', []);
  await wait(80);
  await b.touch('touchStart', [card]);
  await b.touch('touchEnd', []);
  await until('the text to be written in', editor);
  await wait(500);
  // The first touch went to the passage at once, and the second came back.
  expect(await b.run('document.querySelector("[data-scroll]").scrollTop')).toBe(place);
  await b.run(`(() => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - 290 }); visualViewport.dispatchEvent(new Event('resize')); })()`);
  await wait(800);
  await b.send('Input.insertText', { text: ' e o que penso disso' });
  await wait(500);
  await b.shot('board-writing');
  const now = (await editor())!;
  expect(now.value).toContain('e o que penso disso');
  expect(now.bottom).toBeLessThan(612 - 290);
  expect(now.top).toBeGreaterThan(108); // under the bar of the board
  expect(await b.run('document.querySelector(".App-bottom-bar")?.checkVisibility() ?? false')).toBe(false);
  await b.run(`(() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); })()`);
  await until('it to be kept', async () => (await kept())!.elements.some((e) => e.text?.replace(/\s+/g, ' ').includes('e o que penso disso')));
  fine();
});

test('the board is there after the page is lost, without internet, and a new version brings its own', async () => {
  await b.until('the program to be kept', () => b.run('navigator.serviceWorker.ready.then(() => !!navigator.serviceWorker.controller)'));
  await openBoard();
  await put();
  site.on = false;
  await go('about:blank');
  await go(address());
  await settled();
  await openBoard();
  await b.shot('board-offline');
  expect(await cards()).toBe(3);
  site.on = true;
  const version = await b.run<string>('document.documentElement.dataset.version');
  const asked: string[] = [];
  site.change = (name, t) => { if (name.startsWith('quadro/')) asked.push(name); return t.replaceAll(version, 'another'); };
  await go(address()); // asked by `update`, Chrome 159 without a window never looks for it
  await settled();
  await until('the board of the new one', async () => { await b.run('0'); return asked.length; });
  await until('it to wait', () => b.run('navigator.serviceWorker.getRegistration().then((r) => !!r.waiting)'));
  expect(await b.run('caches.open("stacks-leitor-another").then((c) => c.keys()).then((all) => all.some((r) => r.url.includes("/quadro/")))')).toBe(true);
  fine();
});

test('what comes damaged is not run, and is asked for again', async () => {
  site.change = (name, t) => (name.startsWith('quadro/') ? `window.wrong = true;${t}` : t);
  await press('Aparência');
  await press('Quadro (teste)');
  await until('the trouble', async () => (await text()).includes('chegou com defeito'));
  expect(await b.run('window.wrong ?? false')).toBe(false);
  site.on = false;
  await press('Tentar de novo');
  await until('the trouble', async () => (await text()).includes('respondeu com um erro (503)'));
  site.on = true;
  site.change = (_, t) => t;
  await press('Tentar de novo');
  await until('the board', shown);
  fine();
});

test('a crop goes with its picture, a highlight goes from its panel, and a card of another book opens it beside the board', async () => {
  await openBoard();
  await press('Recortar');
  await wait(200);
  await b.drag(await at(6, 0), [await at(12, 5, 1, 1)]);
  await until('the crop', async () => (await text()).includes('Recorte criado'));
  await b.tap(await at(9, 2));
  await until('its panel', () => b.run('!!document.querySelector("aside textarea")'));
  await b.shot('board-under-panel');
  await press('Pôr no quadro');
  await until('the card', async () => await cards() === 3);
  expect((await kept())!.elements.filter((e) => e.type === 'image').length).toBe(1);
  expect(Object.keys((await setting<object>('pictures'))!)).toEqual([(await kept())!.elements.find((e) => e.type === 'image')!.fileId!]);
  await b.shot('board-crop');
  // Another book.
  const file = (await import('./book')).pdf(12, 500);
  writeFileSync(join(folder, 'palco.pdf'), file);
  writeFileSync(join(folder, 'palco.stacks'), pack(12, file.length, [[9, 12, 0, 3]], 'Um palco', 'PALCO222'));
  await press('Fechar');
  await library();
  await add('palco.pdf', 'palco.stacks');
  await press('Um palco');
  await settled();
  await openBoard();
  await b.tap(await boxOf(0));
  await until('the other book', async () => (await b.run<string>('document.querySelector("header")?.innerText ?? ""')).includes('An Invented Book'));
  await until('the board', shown);
  await wait(500);
  expect(await cards()).toBe(3);
  await press('Fechar o quadro');
  expect(await shown()).toBe(false);
  expect(await text()).toContain('Nesta página');
  fine();
});

test('the board full of invented cards opens, moves and leads to pages', async () => {
  await openBoard();
  await press('Encher para testar');
  await until('the cards', async () => await cards() === 360);
  const { elements } = (await kept())!;
  expect(elements.filter((e) => e.type === 'image').length).toBe(20);
  expect(Object.keys((await setting<object>('pictures'))!).length).toBe(20);
  await wait(600);
  await b.shot('board-full');
  await press('Fechar o quadro');
  await openBoard();
  // One that is on the screen, and not under the bars.
  const boxes = (await kept())!.elements.filter((e) => e.type === 'rectangle');
  let on = -1;
  for (let n = 0; n < boxes.length && on < 0; n += 3) { const p = await boxOf(n); if (boxes[n].customData!.cotejo!.page > 3 && p.y > 220 && p.y < 480 && p.x > 640 && p.x < 1130) on = n; }
  await b.tap(await boxOf(on));
  await until('its page', () => b.run('document.querySelector("[data-scroll]").scrollTop > 500'));
  fine();
});

test('on a tablet that stands the board is under the page, goes over it to be written in, and a note is read over it', async () => {
  await b.send('Emulation.setDeviceMetricsOverride', { width: 800, height: 1204, deviceScaleFactor: 2, mobile: true });
  await wait(500);
  await openBoard();
  await put();
  await b.shot('board-standing');
  const top = () => b.run<number>(`document.querySelector('${BOARD}').getBoundingClientRect().top`);
  expect(await top()).toBeGreaterThan(500);
  const card = await boxOf(0);
  for (let i = 0; i < 2; i++) { await b.touch('touchStart', [card]); await b.touch('touchEnd', []); await wait(80); }
  await until('the text to be written in', editor);
  await b.run(`(() => { Object.defineProperty(visualViewport, 'height', { configurable: true, get: () => innerHeight - 480 }); visualViewport.dispatchEvent(new Event('resize')); })()`);
  await wait(800);
  await b.shot('board-standing-writing');
  const now = (await editor())!;
  expect(now.bottom).toBeLessThan(1204 - 480);
  expect(now.top).toBeGreaterThan(await top() + 40);
  await b.run(`(() => { delete visualViewport.height; visualViewport.dispatchEvent(new Event('resize')); })()`);
  await wait(500);
  // The note goes over the board, which is there when it is closed.
  await press('Aparência');
  await press('Dividir a tela');
  await until('the second view', () => b.run('!!document.querySelector(\'section[aria-label="Segunda vista"]\')'));
  expect(await b.run(`document.querySelector('${BOARD}').inert`)).toBe(true);
  await press('Fechar a divisão');
  await wait(300);
  expect(await b.run(`document.querySelector('${BOARD}').inert`)).toBe(false);
  expect(await shown()).toBe(true);
  fine();
});

test('a note opened from its citation takes the place of the board, which comes back when it is closed', async () => {
  await openBoard();
  await put();
  await b.tap(await at(4, 2));
  await press('Dividir a tela');
  await until('the note', () => b.run('!!document.querySelector(\'section[aria-label="Segunda vista"] canvas\')'));
  await wait(500);
  await b.shot('board-note');
  const seen = () => b.run<string>(`getComputedStyle(document.querySelector('${BOARD}')).opacity`);
  expect(await seen()).toBe('0'); // or it shows through
  await press('Fechar a divisão');
  await wait(300);
  expect(await seen()).toBe('1');
  await b.shot('board-again');
  await press('Fechar o quadro');
  expect(await shown()).toBe(false);
  fine();
});

test('a pinch over a full board only stretches what is drawn, and then all of it is drawn at the new size', async () => {
  await openBoard();
  await press('Encher para testar');
  await until('the cards', async () => await cards() === 360);
  await wait(800);
  await b.run(`void (window.draws = 0, (() => { const d = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (...a) { draws++; return d.apply(this, a); }; })())`);
  const scene = `document.querySelector('${BOARD} .excalidraw__canvas-wrapper canvas')`;
  const pts = (d: number) => [{ x: 900 - d, y: 330 }, { x: 900 + d, y: 330 }];
  /** How many points of the drawing are not of the paper. */
  const ink = () => b.run<number>(`(() => { const c = ${scene}; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] + d[i + 1] + d[i + 2] < 720) n++; return n; })()`);
  // Where the size is not a whole number of the pixels of the screen, as almost always, Excalidraw made its canvas again, empty, at each step.
  expect(await b.run(`${scene}.getBoundingClientRect().width * devicePixelRatio % 1`)).not.toBe(0);
  const pinch = async (a: number, z: number, name: string) => {
    await b.touch('touchStart', [pts(a)[0]]);
    await b.touch('touchStart', pts(a));
    await wait(300);
    await b.run('void (draws = 0)');
    for (let i = 1; i <= 30; i++) { await b.touch('touchMove', pts(a + (z - a) * i / 30)); await wait(12); if (i % 5 === 0) expect(await ink()).toBeGreaterThan(50000); }
    const during = await b.run<{ draws: number; how: string }>(`({ draws, how: ${scene}.style.transform })`);
    await b.shot(`${name}-moving`);
    await b.touch('touchEnd', []);
    // What is left to be made again takes some frames, and a browser without a window gives none unless it is asked.
    for (let [same, was] = [0, -1]; same < 10; await wait(50)) { const now = await b.run<number>('new Promise((ok) => requestAnimationFrame(() => ok(draws)))'); same = now === was ? same + 1 : 0; was = now; }
    await b.shot(`${name}-still`);
    expect(await b.run(`${scene}.style.transform`)).toBe('');
    return during;
  };
  const closer = await pinch(40, 160, 'pinch-in');
  expect(closer.draws).toBeLessThan(1500); // two or three times, and not at each of the 30 steps
  expect(closer.how).toContain('scale(');
  expect((await kept())!.view.zoom.value).toBeGreaterThan(0.3); // of some 0.1
  const picture = () => b.run<number[]>(`(() => { const c = ${scene}; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; const all = []; for (let i = 0; i < d.length; i += 4) all.push((d[i] + d[i + 1] + d[i + 2]) / 3 | 0); return all; })()`);
  // Away, more comes in from the sides, and has to be drawn, but not at each step: that was some 12 thousand pictures.
  expect((await pinch(160, 50, 'pinch-out')).draws).toBeLessThan(4000);
  // Nothing stays as it was before: it is the same as in a board that has just been opened.
  const after = await picture();
  await press('Fechar o quadro');
  await openBoard();
  await b.shot('pinch-out-opened');
  const opened = await picture();
  expect(opened.length).toBe(after.length);
  const off = opened.filter((v, i) => Math.abs(v - after[i]) > 24).length / opened.length;
  expect(off).toBeLessThan(0.002);
  fine();
});
