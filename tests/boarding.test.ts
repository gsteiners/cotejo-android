// The board as a part of the program: it goes on being there from one book to another and without any, its cards keep their links, and what the reader and the board undo are two things.
import { beforeEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FILE, PICTURE } from '../src/boards';
import type { Board } from '../src/store';
import { pack, pdf } from './book';
import { wait } from './browser';
import { BOARD, boxOf, boxes, canvas, kept, newBoard, openBoard, opened, put, shown, tapOn, until } from './drawn';
import { enter, koofr, start } from './koofr';
import { program } from './program';
import { add, address, agree, at, b, fine, folder, go, library, press, settled, site, stored, text } from './setup';

const marks = async () => (await stored('changes')).filter((c) => (c as { now?: unknown }).now).length;
const scroll = () => b.run<number>('document.querySelector("[data-scroll]").scrollTop');
const title = () => b.run<string>('document.querySelector("header")?.innerText ?? ""');
const full = () => b.run<boolean>('!!document.querySelector("[data-full]")');
const boardText = () => b.run<string>(`document.querySelector('${BOARD}')?.innerText ?? ''`);
/** Out of the book, with the board where it is. */
const toLibrary = async () => { await press('Fechar'); await library(); };
async function another() {
  const file = pdf(12, 500);
  writeFileSync(join(folder, 'palco.pdf'), file);
  writeFileSync(join(folder, 'palco.stacks'), pack(12, file.length, [], 'Um palco', 'PALCO222'));
  await add('palco.pdf', 'palco.stacks');
}

beforeEach(async () => {
  await press('Fechar');
  await library();
  writeFileSync(join(folder, 'marked.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, [], undefined, 'ATTACH22'));
  await add('marked.stacks');
  await press('An Invented Book');
  await settled();
});

test('a passage is highlighted and put there in one step, which one touch takes back, and a card that changed since stays', async () => {
  await openBoard();
  await put();
  expect(await marks()).toBe(1);
  await until('what was done', async () => (await text()).includes('Destacado e posto no quadro'));
  await b.shot('board-put');
  await press('Desfazer no livro');
  await until('the card to go', async () => await boxes() === 0);
  expect(await marks()).toBe(0);
  await press('Refazer no livro');
  await until('the card to be back', async () => await boxes() === 3);
  expect(await marks()).toBe(1);
  await press('Desfazer no livro');
  await until('the card to go again', async () => await boxes() === 0);
  expect(await marks()).toBe(0);
  // The undoing of the board does not bring back the card of a highlight that is gone.
  await tapOn(`${BOARD} [data-testid="button-undo"], ${BOARD} button[aria-label="Desfazer"]`).catch(() => {});
  await wait(1500);
  expect(await boxes()).toBe(0);
  // Something written in the card is not lost with it.
  await put(6);
  const on = await boxOf(0);
  for (let i = 0; i < 2; i++) { await b.touch('touchStart', [on]); await b.touch('touchEnd', []); await wait(80); }
  await until('the text to be written in', () => b.run('!!document.querySelector(".excalidraw-wysiwyg")'));
  await b.send('Input.insertText', { text: ' o que penso disso ' });
  const { x, y } = await canvas();
  await b.tap({ x: x + 60, y: y + 330 });
  await until('it to be kept', async () => (await kept())!.elements.some((e) => e.text?.includes('penso disso')));
  await press('Desfazer no livro');
  await until('to be told', async () => (await text()).includes('O cartão mudou depois, e continua no quadro'));
  expect(await boxes()).toBe(3);
  expect(await marks()).toBe(0);
  fine();
});

test('what was taken off a board that is closed goes back to it, where it was', async () => {
  await openBoard();
  await put();
  const was = (await kept())!.elements;
  await press('Fechar o quadro');
  await b.until('it to close', async () => !(await shown()));
  await press('Desfazer a última');
  await until('the card to go', async () => await boxes() === 0);
  await press('Refazer o que você desfez');
  await until('the card to be back', async () => await boxes() === 3);
  const plain = (all: typeof was) => all.map(({ id, x, y, link, type, customData, version }) => ({ id, x, y, link, type, customData, newer: version > was.find((e) => e.id === id)!.version + 1 }));
  expect(plain((await kept())!.elements)).toEqual(plain(was).map((e) => ({ ...e, newer: true })));
  expect(await marks()).toBe(1);
  fine();
});

test('the card of a crop goes back with its picture, also when the board was opened again without it', async () => {
  await openBoard();
  await press('Recortar');
  const [from, to] = [await at(10, 0), await at(14, 6)];
  await b.drag(from, [to]);
  await b.until('the crop', async () => await marks() === 1);
  await b.tap({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });
  await press('Pôr no quadro');
  const pictures = async () => {
    const [board] = await stored('boards') as unknown as Board[];
    const { elements, files } = board.versions[0].scene;
    return elements.filter((e) => e.type === 'image' && files[e.fileId]).length;
  };
  await until('the card', async () => await pictures() === 1);
  await press('Desfazer no livro');
  await until('it to go', async () => await pictures() === 0);
  await press('Fechar o quadro');
  await b.until('it to close', async () => !(await shown()));
  await openBoard();
  await press('Refazer no livro');
  await until('it to be back', async () => await pictures() === 1);
  await b.shot('board-crop-back');
  fine();
});

test('cards have no link on the screen, and are kept with it', async () => {
  await openBoard();
  await put();
  const all = (await kept())!.elements.filter((e) => e.type === 'rectangle');
  expect(all.map((e) => e.link)).toEqual([expect.stringContaining('#/leitor?destaque='), expect.stringContaining('zotero:'), expect.stringContaining('#destaque=')]);
  expect(all.every((e) => !e.customData?.address)).toBe(true);
  // Also after it was moved, and after it was opened again.
  const from = await boxOf(0);
  await b.drag(from, [{ x: from.x, y: from.y + 120 }]);
  await until('the move', async () => (await kept())!.elements.find((e) => e.id === all[0].id)!.y > all[0].y + 80);
  expect((await kept())!.elements.filter((e) => e.type === 'rectangle').map((e) => e.link)).toEqual(all.map((e) => e.link));
  fine();
});

test('a citation goes to the board as a highlight does, and its card leads to it', async () => {
  await openBoard();
  await b.tap(await at(4, 1));
  await b.until('the buttons', () => b.run('(() => { const e = document.querySelector("[aria-label=\'Copiar como cartão\']"); e?.scrollIntoView({ block: "center" }); return !!e; })()'));
  await b.shot('board-citation-panel');
  await press('Pôr no quadro');
  await until('the card to be kept', async () => await boxes() === 3);
  expect(await marks()).toBe(0);
  const card = (await kept())!.elements.filter((e) => e.type === 'rectangle');
  expect(card.map((e) => e.link)).toEqual([expect.stringContaining('#/leitor?citacao='), 'zotero://open-pdf/library/items/ATTACH22?page=1', expect.stringContaining('#citacao=')]);
  expect(card.every((e) => !e.customData?.address && e.customData?.cotejo.citation && !e.customData.cotejo.highlight)).toBe(true);
  await b.shot('board-citation');
  // It is there already, and the panel says so.
  await b.tap(await at(4, 1));
  await press('Ver no quadro');
  await wait(600);
  expect(await boxes()).toBe(3);
  await b.run('void document.querySelector("[data-scroll]").scrollTo(0, 3000)');
  await wait(400);
  const far = await scroll();
  await b.tap(await boxOf(0));
  await until('the passage', async () => await scroll() < far - 500);
  await press('Desfazer no livro');
  await until('the card to go', async () => await boxes() === 0);
  fine();
});

test('the board stays from one book to another and without any, over all of the screen or beside, and is there when Android closed the page', async () => {
  await openBoard();
  await put();
  await b.run(`void (document.querySelector('${BOARD} canvas.interactive').own = true)`);
  const same = () => b.run<boolean>(`!!document.querySelector('${BOARD} canvas.interactive')?.own`);
  await toLibrary();
  expect(await shown()).toBe(true);
  await b.shot('board-library');
  await another();
  await press('Um palco');
  await settled();
  expect(await title()).toContain('Um palco');
  expect(await same()).toBe(true);
  await press('Quadro em tela cheia');
  await until('all of the screen', full);
  await b.shot('board-whole');
  expect((await canvas()).width).toBe(1204);
  // From there a card opens its book, beside.
  await wait(900);
  await b.tap(await boxOf(0));
  await until('the book', async () => (await title()).includes('An Invented Book'));
  await settled();
  expect(await full()).toBe(false);
  expect(await same()).toBe(true);
  await press('Quadro em tela cheia');
  await until('all of the screen', full);
  await wait(500);
  await go('about:blank');
  await go(address());
  await opened();
  expect(await full()).toBe(true);
  expect(await boxes()).toBe(3);
  await press('Mostrar o livro ao lado');
  await settled();
  await press('Fechar o quadro');
  expect(await shown()).toBe(false);
  await go('about:blank');
  await go(address());
  await settled();
  expect(await shown()).toBe(false);
  fine();
});

test('a card of a book that is not here says which one, and the library looks for it', async () => {
  await openBoard();
  await put();
  await toLibrary();
  await press('Excluir').catch(() => {});
  await b.run(`new Promise((ok) => { indexedDB.open('stacks-leitor').onsuccess = (e) => { const d = e.target.result; const t = d.transaction('books', 'readwrite'); t.objectStore('books').clear(); t.oncomplete = () => { d.close(); ok(0); }; }; })`);
  await go('about:blank');
  await go(address());
  await opened();
  await b.tap(await boxOf(0));
  await until('to be told', async () => (await boardText()).includes('O livro deste cartão não está neste aparelho: ('));
  await b.shot('board-no-book');
  await press('Procurar o livro');
  await until('the library to say so', async () => (await text()).includes('não está neste aparelho'));
  expect(await shown()).toBe(true);
  fine();
});

test('a highlight that has its card leads to it, the list puts what is not there, and one copies cards for Obsidian as before', async () => {
  await openBoard();
  await put(4);
  await put(8);
  await press('Fechar o quadro');
  await settled();
  await b.drag(await at(12, 0), [await at(12, 3)], { hold: 600 });
  await press('Destacar');
  await until('three', async () => await marks() === 3);
  await openBoard();
  await settled();
  await b.tap(await at(4, 1));
  await until('its panel', () => b.run('!!document.querySelector("aside textarea")'));
  await wait(300);
  await b.shot('board-panel-there');
  expect(await text()).toContain('No quadro');
  await press('Copiar como cartão');
  await until('the copy', () => b.run('(window.copy ?? "").includes("excalidraw/clipboard")'));
  await press('Ver no quadro');
  await wait(1000);
  expect(await b.run('!document.querySelector("aside textarea")')).toBe(true);
  await press('Painel');
  await press('Destaques');
  await wait(300);
  await b.shot('board-list');
  await press('Pôr estes destaques no quadro');
  await until('the third', async () => await boxes() === 9);
  await until('to be told', async () => (await text()).includes('2 já estavam no quadro'));
  await press('Desfazer no livro');
  await until('only that one to go', async () => await boxes() === 6);
  expect(await marks()).toBe(3);
  fine();
});

test('boards are made, renamed and deleted from the library, without a book', async () => {
  await toLibrary();
  await press('Quadros');
  await b.shot('boards-none');
  await newBoard('A temporada');
  await opened();
  expect(await full()).toBe(true);
  expect(await boardText()).toContain('A temporada');
  await press('Mostrar a biblioteca ao lado');
  await wait(400);
  await press('Quadros');
  await newBoard('Os cenógrafos');
  await opened();
  expect(await boardText()).toContain('Os cenógrafos');
  await press('Quadros');
  await press('Mudar o nome de A temporada');
  await b.run('document.querySelector(\'input[aria-label="Nome do quadro"]\').select()');
  await b.send('Input.insertText', { text: 'A temporada de 1880' });
  await press('Guardar');
  await until('the name', async () => (await text()).includes('A temporada de 1880'));
  await b.shot('boards');
  await press('Excluir Os cenógrafos');
  expect(await agree()).toContain('Os cenógrafos');
  await until('it to go', async () => !(await text()).includes('Os cenógrafos'));
  expect(await shown()).toBe(false);
  const all = await stored('boards') as unknown as { versions: { name: string; gone: boolean }[] }[];
  expect(all.map((one) => [one.versions[0].name, one.versions[0].gone]).sort()).toEqual([['A temporada de 1880', false], ['Os cenógrafos', true]]);
  fine();
});

test('what our Excalidraw does not know is not lost: the board is only seen, and its cards still lead', async () => {
  await openBoard();
  await put();
  await press('Fechar o quadro');
  await b.run(await program());
  await b.run(`(async () => { const [one] = await allBoards(); const [head] = one.versions; await keepDrawing(one.key, head, head.name, { ...head.scene, files: {}, elements: [...head.scene.elements, { ...head.scene.elements[0], id: 'note', type: 'stickynote', link: null, customData: {}, y: 600 }] }); return 0; })()`);
  await b.run('void (document.querySelector("[data-scroll]").scrollTop = 4000)');
  await openBoard();
  await until('to be told', async () => (await boardText()).includes('stickynote'));
  await b.shot('board-locked');
  const [before, page] = [JSON.stringify((await kept())!.elements), await scroll()];
  const from = await boxOf(0);
  await b.drag(from, [{ x: from.x, y: from.y + 100 }]); // moves the sight, and not the card
  await wait(1500);
  expect(JSON.stringify((await kept())!.elements)).toBe(before);
  expect(await scroll()).toBe(page);
  await b.tap(await boxOf(0));
  await until('the passage', async () => await scroll() < 500);
  await settled();
  await b.drag(await at(8, 0), [await at(8, 3)], { hold: 600 });
  await press('Pôr no quadro');
  await until('to be told', async () => (await text()).includes('Este quadro só pode ser visto aqui'));
  expect(await marks()).toBe(1);
  fine();
});

test('with one finger on each side at once the board goes on with its own, and two on the page change only the page', async () => {
  await openBoard();
  await put();
  const zoom = (await kept())!.view.zoom.value;
  const [card, was] = [await boxOf(0), (await kept())!.elements[0]];
  await b.run('void (document.querySelector("[data-scroll]").scrollTop = 1000)');
  await wait(700);
  const page = await scroll();
  const left = { x: 300, y: 500 };
  await b.touch('touchStart', [card]);
  await b.touch('touchStart', [card, left]);
  for (let i = 1; i <= 12; i++) { await b.touch('touchMove', [{ x: card.x, y: card.y + i * 10 }, { x: left.x, y: left.y - i * 20 }]); await wait(20); }
  await b.touch('touchEnd', []);
  await until('the card to move', async () => (await kept())!.elements[0].y > was.y + 60);
  await wait(500);
  expect(await scroll()).toBe(page); // the browser scrolls nothing while another finger is where it may not
  expect((await kept())!.view.zoom.value).toBe(zoom);
  expect((await kept())!.elements[0].y).toBeLessThan(was.y + 200);
  expect((await kept())!.elements[0].x).toBeCloseTo(was.x, 0);
  // Two on the page change only the page.
  const width = () => b.run<number>('document.querySelector("[data-page]").getBoundingClientRect().width');
  const [wide, view] = [await width(), (await kept())!.view];
  await b.touch('touchStart', [{ x: 250, y: 300 }, { x: 350, y: 300 }]);
  for (let i = 1; i <= 10; i++) { await b.touch('touchMove', [{ x: 250 - i * 8, y: 300 }, { x: 350 + i * 8, y: 300 }]); await wait(20); }
  await b.touch('touchEnd', []);
  await until('the page to grow', async () => await width() > wide * 1.3);
  expect((await kept())!.view).toEqual(view);
  fine();
});

test('on a phone a board alone has all of the screen, and lying down it goes beside the book', async () => {
  await toLibrary();
  const screen = async (width: number, height: number) => { await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 3, mobile: true }); await wait(500); };
  try {
    await screen(360, 640);
    await b.shot('phone-boards-library');
    await openBoard('No celular');
    expect(await full()).toBe(true);
    await b.shot('phone-board');
    await press('Fechar o quadro');
    await press('An Invented Book');
    await settled();
    await press('Aparência');
    await b.shot('phone-view');
    await openBoard();
    await b.shot('phone-board-over');
    expect(await full()).toBe(true);
    await screen(640, 340);
    await press('Mostrar o livro ao lado');
    await settled();
    await put();
    await b.shot('phone-board-beside');
    expect((await canvas()).height).toBeGreaterThan(200);
    // Every button of the board is large enough for a finger.
    expect(await b.run(`[...document.querySelectorAll('${BOARD} > div:first-child button')].every((e) => e.getBoundingClientRect().height >= 40 && e.getBoundingClientRect().width >= 36)`)).toBe(true);
    await screen(360, 640);
    await b.shot('phone-board-standing');
    fine();
  } finally { await screen(1204, 612); }
});

const LYING = [640, 340] as const, STANDING = [360, 640] as const;
const screen = async ([width, height]: readonly [number, number], scale = 3) => { await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: true }); await wait(500); };
/** Counts from now on the times that the board had all of the screen, even for a moment. */
const watchGrowing = () => b.run(`void (window.grew = 0, new MutationObserver(() => { if (document.querySelector('[data-full]')) grew++; }).observe(document.body, { subtree: true, childList: true }))`);

test('on a phone the board stays where it is while a card opens another book beside it', async () => {
  await toLibrary();
  await another();
  await press('An Invented Book');
  await settled();
  await openBoard('No celular');
  await put();
  await toLibrary();
  await press('Um palco');
  await settled();
  try {
    for (const size of [LYING, STANDING]) {
      await screen(size);
      await settled();
      await watchGrowing();
      await b.tap(await boxOf(0));
      await until('the book of the card', async () => (await title()).includes('An Invented Book') || await b.run('document.querySelector("[data-scroll]") && !document.querySelector("header p")?.innerText.includes("Um palco")'));
      await settled();
      expect(await b.run('window.grew')).toBe(0);
      expect(await shown()).toBe(true);
      await screen([1204, 612], 2.125);
      await toLibrary();
      await press('Um palco');
      await settled();
    }
    fine();
  } finally { await screen([1204, 612], 2.125); }
});

test('on a phone the library is beside the board, as the book was, and another book is chosen there', async () => {
  await toLibrary();
  await another();
  try {
    for (const size of [LYING, STANDING]) {
      await screen(size);
      await press('An Invented Book');
      await settled();
      if (!await shown()) {
        await press('Aparência');
        await openBoard('No celular');
        await press('Mostrar o livro ao lado');
        await settled();
      }
      await watchGrowing();
      await toLibrary();
      await b.shot(`phone-library-${size[0]}`);
      expect(await shown()).toBe(true);
      await press('Um palco');
      await settled();
      expect(await shown()).toBe(true);
      expect(await b.run('window.grew')).toBe(0);
      await toLibrary();
      // And over all of the screen, when it is asked for.
      await press('Quadro em tela cheia');
      await until('all of the screen', full);
      await press('Mostrar a biblioteca ao lado');
      expect(await full()).toBe(false);
    }
    fine();
  } finally { await screen([1204, 612], 2.125); }
});

test('ten passages of two books, tied and read again without internet, and then they go to Koofr by themselves', async () => {
  await start();
  await toLibrary();
  await another();
  await enter();
  koofr.before = () => false;
  site.on = false;
  await press('An Invented Book');
  await settled();
  site.on = true; // the drawing proper was never opened before in this device
  await openBoard('Dez trechos');
  site.on = false;
  for (const line of [2, 4, 6, 8, 10]) await put(line);
  await toLibrary();
  await press('Um palco');
  await settled();
  for (const line of [2, 4, 6, 8, 10]) await put(line);
  await b.shot('board-ten');
  expect(await boxes()).toBe(30);
  expect(koofr.sent).toEqual([]);
  const { key } = (await kept())!;
  // All of them on the screen, to be tied and gone back to.
  await b.run(`void document.querySelector('${BOARD} .excalidraw').dispatchEvent(new KeyboardEvent('keydown', { key: '!', code: 'Digit1', shiftKey: true, bubbles: true }))`);
  const heads = async () => { const { elements } = (await kept())!; return elements.filter((e) => e.type === 'rectangle').flatMap((e, n) => (n % 3 ? [] : [{ n, mark: e.customData!.cotejo as { highlight: string; file: string }}])); };
  const spots = async () => Promise.all((await heads()).map(({ n }) => boxOf(n)));
  await until('all of them to fit', async () => { const { y, height } = await canvas(); return (await spots()).every((p) => p.y > y && p.y < y + height); });
  await wait(1500); // it goes there little by little, and is kept after that
  await b.shot('board-ten-fit');
  await tapOn(`${BOARD} label[title^="Flecha"]`);
  const at10 = await spots();
  const [from, to] = [at10[1], at10[8]]; // of one book and of the other
  await b.drag({ x: from.x, y: from.y }, [{ x: from.x + 150, y: (from.y + to.y) / 2 }, { x: to.x, y: to.y }]);
  await b.shot('board-ten-arrow');
  await until('the arrow, tied to both', async () => (await kept())!.elements.filter((e) => e.type === 'rectangle' && e.boundElements?.some((t: { type: string }) => t.type === 'arrow')).length === 2);
  const books = { ATTACH22: 'An Invented Book', PALCO222: 'Um palco' } as Record<string, string>;
  const all = await heads();
  expect(new Set(all.map((h) => h.mark.highlight)).size).toBe(10);
  const before = await b.run<number>('history.length');
  // Now one book and now the other.
  for (const h of [0, 5, 1, 6, 2, 7, 3, 8, 4, 9].map((i) => all[i])) {
    await b.run('void (document.querySelector("[data-scroll]").scrollTop = 4000)');
    await wait(300);
    const on = await boxOf(h.n);
    await b.tap({ x: on.x - 30, y: on.y }); // the arrow goes over the middle of some
    await until(`the book of ${h.n}`, async () => (await title()).includes(books[h.mark.file]));
    await settled();
    await until(`the passage of ${h.n}`, async () => await scroll() < 500);
  }
  await b.shot('board-ten-tied');
  expect(await b.run('history.length')).toBe(before); // nothing was opened to go there
  // The internet is back.
  koofr.before = () => {};
  await b.run('void dispatchEvent(new Event("online"))');
  await until('the board to go', async () => koofr.sent.some((n) => FILE.exec(n)?.[1] === key));
  expect(koofr.sent.some((n) => PICTURE.test(n))).toBe(false);
  fine();
});
