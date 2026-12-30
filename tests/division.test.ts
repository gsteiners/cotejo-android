// The second view, beside the text or under it; going from a note to the text and back; and a highlight and a citation in the same place.
import { afterEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PAGE, pack, wordBox } from './book';
import { wait } from './browser';
import { begin, find, leave, read, where } from './epub';
import { add, address, at, b, fine, folder, go, handle, library, press, quote, scrolled, settled, text } from './setup';

const [LYING, STANDING] = [{ width: 780, height: 360 }, { width: 393, height: 760 }];
const size = (to: { width: number; height: number }) => b.send('Emulation.setDeviceMetricsOverride', { ...to, deviceScaleFactor: 2.75, mobile: true });
const SECOND = 'section[aria-label="Segunda vista"]';
const divided = () => b.run<boolean>(`!!document.querySelector('${SECOND}')`);
const panel = () => b.run<string>('[...document.querySelectorAll("aside > div")].map((e) => e.innerText).join()'); // without the second view
interface Box { left: number; top: number; right: number; bottom: number; width: number; height: number }
const box = (what: string) => b.run<Box | null>(`(() => { const e = ${what}; if (!e) return null; const { left, top, right, bottom, width, height } = e.getBoundingClientRect(); return { left, top, right, bottom, width, height }; })()`);
const views = async () => [(await box('document.querySelector("[data-scroll]")'))!, (await box(`document.querySelector('${SECOND} [data-scroll]')`))!];
/** The note that is marked in the second view, on what of it is on the screen. */
const GREEN = 'e.style.background === "rgb(0, 168, 136)"';
const marked = () => box(`[...document.querySelectorAll('${SECOND} .cover')].find((e) => ${GREEN})`);
const inSight = async () => { const [m, [, v]] = [await marked(), await views()]; return !!m && m.top >= v.top && m.bottom <= v.bottom && m.left >= v.left - 1 && m.left < v.right; };
const outlined = () => b.run<number>('document.querySelectorAll("[data-selected]").length');
const pressed = () => b.run<string>('document.querySelector("aside [role=group] [aria-pressed=true]")?.innerText.trim() ?? ""');

afterEach(() => b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true }));

test('where notes have no numbers, one goes from the passage to the note and back', async () => {
  await begin();
  leave({ unnumbered: true });
  await read();
  await b.tap(await where(1, 'Parágrafo 3 do'));
  expect(await panel()).toContain('Nota sem número');
  expect(await panel()).toContain('O Cotejo deduziu o trecho');
  await press('Ver a nota');
  await wait(400);
  expect(await find(3, '3. Rui Sá')).not.toBeNull();
  await b.tap(await where(3, '4. Rui Sá'));
  expect(await panel()).toContain('Livro da luz (Rio: Editora, 1980), 4.');
  await press('Ver o trecho');
  await wait(400);
  expect(await find(1, 'Parágrafo 4 do')).not.toBeNull();
  // With the screen divided, the passage leads to the note beside it, and is marked in the text.
  await press('Dividir a tela');
  await wait(900);
  await b.tap(await where(1, 'Parágrafo 5 do'));
  await wait(600);
  expect(await inSight()).toBe(true);
  expect(await b.run('[...document.querySelector("[data-scroll]").querySelectorAll(".cover")].some((e) => e.style.background === "rgb(51, 140, 237)")')).toBe(true);
  fine();
});

/** The book with highlights that Zotero has: over the citation of the first page, and over a line without one. */
async function marks(on: Parameters<typeof pack>[2] = [[1, 4, 0, 1], [1, 8, 0, 3]]) {
  await press('Fechar');
  await library();
  writeFileSync(join(folder, 'marked.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, on, undefined, 'ATTACH22'));
  await add('marked.stacks');
  await press('An Invented Book');
  await settled();
}

test('touching again goes from the highlight to the citation in the same place, and back', async () => {
  await marks();
  const here = await at(4, 0);
  await b.tap(here);
  expect(await pressed()).toBe('Destaque');
  expect(await panel()).toContain('Seu destaque');
  expect(await panel()).not.toContain('A Cited Work');
  expect(await outlined()).toBeGreaterThan(0);
  await b.shot('both-highlight');
  await wait(500); // two taps at once are of the zoom
  await b.tap(here);
  expect(await pressed()).toBe('Citação');
  expect(await panel()).toContain('A Cited Work');
  expect(await panel()).not.toContain('Seu destaque');
  expect(await outlined()).toBe(0);
  await b.shot('both-citation');
  // The handles are those of the citation now.
  const from = await handle('end');
  const [now, to] = [await at(4, 1, 1, 0.95), await at(4, 4, 1, 0.95)];
  await b.drag(from, [{ x: from.x + to.x - now.x, y: from.y }]);
  expect(await panel()).toContain('Você mudou este trecho.');
  await wait(500);
  await b.tap(here);
  expect(await pressed()).toBe('Destaque');
  // The buttons do the same, and what was being written in one is there when it comes back.
  await press('Citação');
  await press('Corrigir…');
  await b.run('(() => { const i = document.getElementById("titulo"); i.focus(); i.select(); })()');
  await b.send('Input.insertText', { text: 'Um livro raro' });
  await press('Destaque');
  expect(await panel()).toContain('Seu destaque');
  await press('Citação');
  expect(await b.run('document.getElementById("titulo").value')).toBe('Um livro raro');
  // Where there is only a highlight, nothing is offered.
  await b.tap(await at(8, 1));
  expect(await pressed()).toBe('');
  expect(await quote()).toBe('Line 8 is here');
  fine();
});

test('the number of a note comes before the highlight over it', async () => {
  await marks();
  await b.tap(await at(4, 2, 1, 0.97));
  expect(await panel()).toContain('Nota 1');
  await b.tap(await at(4, 1));
  expect(await pressed()).toBe('Destaque');
  fine();
});

/** Where a word is in the second view, once it is on the screen there. */
async function there(line: number, index: number, num = 1) {
  const { x0, x1, y0, y1 } = wordBox(line, index, num);
  const [, view] = await views();
  const p = await b.run<{ x: number; y: number }>(`(() => { const r = document.querySelector('${SECOND} [data-page="${num}"]').getBoundingClientRect(); const k = r.width / ${PAGE.width}; return { x: r.x + ${(x0 + x1) / 2} * k, y: r.y + ${(y0 + y1) / 2} * k }; })()`);
  expect(p.y > view.top && p.y < view.bottom).toBe(true);
  return p;
}

test('with the screen divided, a highlight and what is under it are both in the panel, in either view', async () => {
  // Over the citation, over a line without one, over the first note and over the second, which cites nothing.
  await marks([[1, 4, 0, 1], [1, 8, 0, 3], [1, 29, 1, 4], [1, 30, 1, 2]]);
  await b.tap(await at(4, 2, 1, 0.97));
  await press('Dividir a tela');
  await wait(900);
  expect(await panel()).toBe('');
  // In the text: the highlight, the citation, and the highlight again.
  const here = await at(4, 0);
  for (const what of ['Destaque', 'Citação', 'Destaque']) {
    await b.tap(here);
    expect(await pressed()).toBe(what);
    await wait(500);
  }
  await press('← Segunda vista');
  expect(await panel()).toBe('');
  expect(await inSight()).toBe(true);
  // In the notes: the panel opens over them, and its buttons go from one to the other.
  await b.tap(await there(29, 2));
  expect(await pressed()).toBe('Destaque');
  expect(await panel()).toContain('Seu destaque');
  expect(await quote()).toBe('Someone, A Cited Work,');
  await b.shot('divided-both');
  await press('Citação');
  expect(await panel()).toContain('A Cited Work');
  expect(await panel()).not.toContain('Seu destaque');
  await b.shot('divided-both-citation');
  await wait(500);
  await press('← Segunda vista');
  expect(await panel()).toBe('');
  expect(await inSight()).toBe(true);
  // One that cites nothing.
  await b.tap(await there(30, 1));
  expect(await pressed()).toBe('Destaque');
  await press('Nota');
  expect(await panel()).toContain('Nenhuma citação reconhecida');
  await wait(500);
  await press('← Segunda vista');
  // Without a highlight there, the note is only gone to, as before.
  await b.tap(await there(29, 6));
  expect(await panel()).toBe('');
  // Two taps at once are not a touch on what the first of them opened.
  const p = await there(29, 2);
  await b.tap(p);
  await b.tap(p);
  await wait(600);
  expect(await panel()).toBe('');
  expect(await divided()).toBe(true);
  await press('Fechar a divisão');
  fine();
});

for (const [name, to] of [['a tablet', null], ['a phone standing', STANDING], ['a phone lying', LYING]] as const) test(`on ${name}, a note is dragged with the screen divided, and the second view has it`, async () => {
  if (to) {
    await go('about:blank');
    await size(to);
    await go(address());
    await b.until('the book or the library', () => b.run('!!document.querySelector("[data-scroll]") || document.body?.innerText.includes("An Invented Book")'));
    await wait(200);
    if (await b.run('!document.querySelector("[data-scroll]")')) await press('An Invented Book');
    await settled();
  }
  await marks([]);
  await b.tap(await at(4, 2, 1, 0.97));
  await press('Dividir a tela');
  await wait(900);
  // The text goes to the note, which is opened by a touch on its words.
  await b.run(`(() => { const e = document.querySelector('[data-scroll]'); const r = e.querySelector('[data-page="1"]').getBoundingClientRect(); e.scrollTop += r.top + ${wordBox(29, 0).y0} * r.width / ${PAGE.width} - e.getBoundingClientRect().top - 60; })()`);
  await wait(900);
  await b.tap(await at(29, 2));
  await b.until('the note', async () => (await panel()).includes('onde a nota começa'));
  await b.shot(`divided-note-${name.replaceAll(' ', '-')}`);
  const from = await handle('end');
  const [now, less] = [await at(29, -1, 1, 0.95), await at(29, 3, 1, 0.95)];
  await b.drag(from, [{ x: from.x + less.x - now.x, y: from.y }]);
  await b.until('the shorter note', async () => (await panel()).includes('Você corrigiu esta nota.'));
  expect(await panel()).not.toContain('1901, p. 12.');
  await press('← Segunda vista');
  await wait(500);
  expect(await panel()).toBe('');
  expect(await inSight()).toBe(true);
  // What is marked there ends where the note does now.
  const [m, end] = [(await marked())!, await there(29, 3)];
  expect(m.right).toBeGreaterThan(end.x);
  expect(m.right).toBeLessThan((await there(29, 4)).x);
  await press('Desfazer a última');
  await b.until('the whole note', async () => (await marked())!.right > (await there(29, 6)).x);
  await press('Fechar a divisão');
  fine();
});

test('on a tablet, the notes stay beside the text, and follow what is touched in it', async () => {
  await b.tap(await at(4, 2, 1, 0.97));
  await press('Dividir a tela');
  await wait(900);
  expect(await panel()).toBe('');
  const [text_, notes] = await views();
  expect(Math.abs(text_.width - notes.width)).toBeLessThan(40);
  expect(await inSight()).toBe(true);
  expect(await b.run(`document.querySelectorAll('${SECOND} canvas').length > 0`)).toBe(true);
  await b.shot('divided-tablet');
  // What has its own things to be dealt with is over the notes, which are there when it goes.
  await press('Citação');
  expect(await panel()).toContain('A Cited Work');
  expect(await divided()).toBe(true);
  await press('← Segunda vista');
  expect(await panel()).toBe('');
  expect(await inSight()).toBe(true);
  // Another note, from the text: the text stays where it is.
  const num = 2;
  await b.run(`(() => { const e = document.querySelector("[data-scroll]"); e.scrollTop += e.querySelector('[data-page="${num}"]').getBoundingClientRect().top - 150; })()`);
  await wait(900);
  const before = await scrolled();
  await b.tap(await at(4, 0, num));
  await wait(600);
  expect(await scrolled()).toBe(before);
  expect(await panel()).toBe('');
  expect(await inSight()).toBe(true);
  expect(await b.run<string>(`[...document.querySelectorAll('${SECOND} .cover')].find((e) => ${GREEN}).closest('[data-page]').dataset.page`)).toBe(String(num));
  // And back to the text from the note.
  await b.run('document.querySelector("[data-scroll]").scrollTop = 0');
  await wait(300);
  await press('Ver no texto');
  await wait(400);
  expect(await b.run(`(() => { const r = document.querySelector('[data-page="${num}"]').getBoundingClientRect(); return r.top < 400 && r.bottom > 100; })()`)).toBe(true);
  await press('Fechar a divisão');
  await wait(300);
  expect(await divided()).toBe(false);
  expect(await text()).toContain('Nesta página'); // the panel that was there
  fine();
});

for (const [name, to] of [['standing', STANDING], ['lying', LYING]] as const) test(`on a phone ${name}, both views are of use`, async () => {
  await begin();
  leave();
  await go('about:blank');
  await size(to);
  await go(address());
  await library();
  await read();
  await b.tap(await where(1, 'Parágrafo 2 do'));
  await press('Dividir a tela');
  await wait(900);
  const [first, second] = await views();
  if (name === 'lying') { expect(second.left).toBeGreaterThanOrEqual(first.right); expect(first.width).toBeGreaterThan(350); } else { expect(second.top).toBeGreaterThanOrEqual(first.bottom); expect(second.height).toBeGreaterThan(220); }
  // The lines of the text are not cut by the second view, and what was touched is still seen.
  const p = await where(1, 'Parágrafo 2 do');
  expect(p.x > first.left && p.x < first.right && p.y > first.top && p.y < first.bottom).toBe(true);
  expect(await b.run('(() => { const e = document.querySelector("[data-scroll]"); return e.scrollWidth <= e.clientWidth; })()')).toBe(true);
  expect(await inSight()).toBe(true);
  // Every button is on the screen, and high enough for a finger.
  const small = await b.run<string[]>(`[...document.querySelectorAll('button, select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > innerWidth || r.height < 38); }).map((e) => e.innerText)`);
  expect(small).toEqual([]);
  await b.shot(`divided-phone-${name}`);
  await b.tap(await where(1, 'Parágrafo 1 do'));
  await wait(500);
  expect(await inSight()).toBe(true);
  // The edge is dragged, and how it was left is kept.
  const e = (await box('document.querySelector("[role=separator]")'))!;
  const middle = { x: (e.left + e.right) / 2, y: (e.top + e.bottom) / 2 };
  await b.drag(middle, [name === 'lying' ? { x: middle.x + 120, y: middle.y } : { x: middle.x, y: middle.y + 120 }]);
  await wait(600);
  const [, less] = await views();
  expect(name === 'lying' ? second.width - less.width : second.height - less.height).toBeGreaterThan(80);
  await b.shot(`divided-phone-${name}-less`);
  await press('Fechar a divisão');
  await wait(300);
  await press('Aparência');
  await press('Dividir a tela');
  await wait(600);
  expect(Math.abs((await views())[1].width - less.width) + Math.abs((await views())[1].height - less.height)).toBeLessThan(4);
  await press('Aparência');
  await b.run('[...document.querySelectorAll("dialog button")].find((e) => e.innerText === "Fechar a divisão").click()');
  await wait(300);
  expect(await divided()).toBe(false);
  fine();
});

test('a page of a PDF is made to be read in half of a phone, and is as it was after that', async () => {
  await go('about:blank');
  await size(LYING);
  await go(address());
  await b.until('the book or the library', () => b.run('!!document.querySelector("[data-scroll]") || document.body?.innerText.includes("An Invented Book")'));
  await wait(200);
  if (await b.run('!document.querySelector("[data-scroll]")')) await press('An Invented Book');
  await settled();
  const wide = () => b.run<number>('document.querySelector("[data-page]").getBoundingClientRect().width');
  const was = await wide();
  await b.tap(await at(4, 2, 1, 0.97));
  await press('Dividir a tela');
  await wait(1000);
  await b.shot('divided-phone-pdf');
  const [first] = await views();
  const [from, to] = [await at(4, 0, 1, 0), await at(14, -1, 1, 1)]; // one of the longest lines
  expect(from.x).toBeGreaterThanOrEqual(first.left);
  expect(to.x).toBeLessThanOrEqual(first.right);
  expect(from.y > first.top && from.y < first.bottom).toBe(true);
  expect(await inSight()).toBe(true);
  await press('Fechar a divisão');
  await wait(600);
  expect(Math.abs(await wide() - was)).toBeLessThan(2);
  fine();
});

test('the screen stays on while a book is open, if the user asks for it', async () => {
  // The browser of the tests has no screen to keep on: what is asked of it is told here.
  const { identifier } = await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `
    window.lights = [];
    Object.defineProperty(navigator, 'wakeLock', { value: { request: async (what) => { const held = { what, released: false, release: async () => { held.released = true; } }; window.lights.push(held); return held; } } });` });
  const lights = () => b.run<boolean[]>('window.lights.map((l) => !l.released)');
  await press('Fechar');
  await go(address());
  await library();
  await press('An Invented Book');
  await settled();
  expect(await lights()).toEqual([]);
  await press('Fechar');
  await library();
  await press('Configurações');
  await b.until('the settings', () => b.run('!!document.querySelector("section[aria-label=Tela] input:not(:disabled)")'));
  await b.run('document.querySelector("section[aria-label=Tela] input").click()');
  await b.shot('settings-screen');
  await press('Fechar');
  expect(await lights()).toEqual([]); // not in the library
  await press('An Invented Book');
  await settled();
  expect(await lights()).toEqual([true]);
  // The browser lets go of it when the reader leaves the screen.
  await b.run('(() => { window.lights[0].released = true; document.dispatchEvent(new Event("visibilitychange")); })()');
  await wait(100);
  expect(await lights()).toEqual([false, true]);
  await press('Fechar');
  await library();
  expect(await lights()).toEqual([false, false]);
  await b.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  fine();
});
