// The cards for Excalidraw: the same as those of Cotejo, whose code is run beside ours, and what is copied from the bar, the panel and the list.
import { expect, test } from 'bun:test';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { cardOf, workCited } from '../src/cards';
import { crop, pack, pdf, wordBox } from './book';
import { listed, searchFor } from './lists';
import { add, address, at, b, fine, folder, library, press, settled, text } from './setup';

const COTEJO = resolve(process.env.COTEJO_DIR ?? join(import.meta.dir, '../../cotejo'), 'frontend/src/cards/draw.ts');
type Element = Record<string, any>;
interface Drawn { elements: Element[]; files: Record<string, { dataURL: string; mimeType: string }> }

/** Opens a book in place of the invented one. */
async function open(marks: Parameters<typeof pack>[2], marked: Record<number, object> = {}, attachment: string | undefined = 'PALCO222', title = 'Um palco') {
  const file = pdf(12);
  writeFileSync(join(folder, 'palco.pdf'), file);
  writeFileSync(join(folder, 'palco.stacks'), pack(12, file.length, marks, title, attachment, undefined, { marked }));
  await press('Fechar');
  await library();
  await add('palco.pdf', 'palco.stacks');
  await press(title);
  await settled();
}
const notice = (what: string) => b.until(`“${what}”`, () => b.run<boolean>(`[...document.querySelectorAll('[role=status]')].some((e) => e.innerText.includes(${JSON.stringify(what)}))`), 20000);
/** What was copied, once the notice says it. */
async function taken(said = 'Cartão copiado.'): Promise<Drawn> {
  await notice(said);
  const { type, ...drawn } = JSON.parse(await b.run<string>('window.copy'));
  expect(type).toBe('excalidraw/clipboard');
  return drawn;
}
const boxes = (d: Drawn) => d.elements.filter((e) => e.type === 'rectangle');
const texts = (d: Drawn) => d.elements.filter((e) => e.type === 'text').map((e) => e.originalText as string);

test('a passage is highlighted and copied as a card, with the three links and the keys', async () => {
  await open([]);
  await b.drag(await at(6, 0), [await at(6, 3)], { hold: 600 });
  await b.shot('card-bar');
  await press('Copiar como cartão');
  const card = await taken();
  const key = await b.run<string>(`new Promise((r) => { indexedDB.open('stacks-leitor').onsuccess = (e) => { const db = e.target.result; db.transaction('changes').objectStore('changes').getAll().onsuccess = (q) => { db.close(); r(q.target.result[0]?.key ?? ''); }; }; })`);
  expect(key).toMatch(/^[A-Z0-9]{8}$/);
  expect(texts(card)).toEqual(['“Line 6 is here”', '(Nobody, 2000, p. 11) Um palco', 'Abrir no tablet ou celular']);
  expect(boxes(card).map((e) => e.link)).toEqual([
    `http://127.0.0.1:8000/#/leitor?destaque=${key}&arquivo=PALCO222&p=1`, `zotero://open-pdf/library/items/PALCO222?page=1&annotation=${key}`, `${address()}#destaque=${key}&arquivo=PALCO222&p=1`,
  ]);
  expect(boxes(card).map((e) => e.customData.cotejo)).toEqual(Array(3).fill({ highlight: key, file: 'PALCO222', page: 1 }));
  expect(new Set(card.elements.flatMap((e) => e.groupIds)).size).toBe(1);
  expect(await b.run<number>('document.querySelectorAll("[data-page] > .cover").length')).toBeGreaterThan(0);
  await b.shot('card-copied');
  fine();
});

test('a citation is copied as a card, with its name in the place of the highlight', async () => {
  await open([]);
  await b.tap(await at(4, 1));
  await b.shot('card-citation-panel');
  await press('Copiar como cartão');
  const card = await taken();
  expect(texts(card)).toEqual(['“Here a sentence”\n\nCita: Someone, A Cited Work (1901)', '(Nobody, 2000, p. 11) Um palco', 'Abrir no tablet ou celular']);
  const { citation } = boxes(card)[0].customData.cotejo;
  expect(citation).toMatch(/^1\.\d+\.[0-9a-f]{8}\.1$/);
  expect(boxes(card).map((e) => e.customData.cotejo)).toEqual(Array(3).fill({ citation, file: 'PALCO222', page: 1 }));
  expect(boxes(card).map((e) => e.link)).toEqual([
    `http://127.0.0.1:8000/#/leitor?citacao=${citation}&arquivo=PALCO222&p=1`, 'zotero://open-pdf/library/items/PALCO222?page=1', `${address()}#citacao=${citation}&arquivo=PALCO222&p=1`,
  ]);
  expect(boxes(card)[0].strokeColor).toBe('#338ced');
  fine();
});

test('what is cited is said in few words', () => {
  const said = (kind: string, author: string, title: string, year = 0) => workCited({ cited_kind: kind, cited_author_name: author, cited_title: title, cited_year: year });
  expect(said('work', 'Ana Prado', 'A luz do palco: uma história', 1990)).toBe('Ana Prado, A luz do palco (1990)');
  expect(said('photograph', '', 'O palco vazio', 1901)).toBe('O palco vazio (1901)');
  expect(said('newspaper', 'Correio do Palco', 'Correio do Palco, 2 mar. 1901', 1901)).toBe('Correio do Palco (1901)');
  expect(said('archival', 'Teatro', `Livro de contas ${'da casa '.repeat(20)}`)).toMatch(/^Livro de contas .{80,83}…$/);
});

test('from the panel a card has the comment and the codes, also of a highlight that is inside the PDF', async () => {
  await open([[1, 6, 0, 3], [1, 8, 0, 3, true]], { 0: { comment: 'Ver a cena', tags: ['cod: luz/ponto', 'lida', 'essencial'], color: '#ff6666' } });
  await b.tap(await at(6, 1));
  await b.shot('card-panel');
  await press('Copiar como cartão');
  const card = await taken();
  expect(texts(card).slice(0, 2)).toEqual(['“Line 6 is here”\n\n✎ Ver a cena', '(Nobody, 2000, p. 11) Um palco\nluz › ponto']);
  expect(boxes(card)[0]).toMatchObject({ strokeColor: '#ff6666', backgroundColor: '#ffe8e8', customData: { cotejo: { highlight: 'MARK0002' } } });
  await b.tap(await at(8, 1));
  await press('Copiar como cartão');
  await notice('os links passam a abrir só a página');
  expect(boxes(await taken())[0].customData.cotejo.highlight).toBe('MARK0003');
  fine();
});

const BOX = [30, wordBox(8, 0).y0, 390, wordBox(14, 0).y1];
test('a crop goes with its picture when it is alone, and without it among others', async () => {
  await open([[1, 6, 0, 3], [1, 10, 0, 1], [2, 6, 0, 2]], { 1: { ...crop(BOX), comment: 'O desenho do palco' } });
  await b.tap(await at(10, 1));
  await press('Copiar como cartão');
  const card = await taken();
  const image = card.elements.find((e) => e.type === 'image')!;
  expect(image.width / image.height).toBeCloseTo((BOX[2] - BOX[0]) / (BOX[3] - BOX[1]), 1);
  expect(image.link).toBe(boxes(card)[0].link);
  const file = card.files[image.fileId];
  expect(file.dataURL.startsWith('data:image/jpeg;base64,/9j/')).toBe(true);
  // It has the page in it, and not only white.
  const seen = await b.run<{ width: number; darkest: number }>(`(async () => {
    const i = new Image(); i.src = ${JSON.stringify(file.dataURL)}; await i.decode();
    const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
    const p = c.getContext('2d'); p.drawImage(i, 0, 0);
    return { width: c.width, darkest: Math.min(...p.getImageData(0, 0, c.width, c.height).data.filter((_, n) => n % 4 === 0)) };
  })()`);
  expect(seen.width).toBe(600);
  expect(seen.darkest).toBeLessThan(100);

  await press('← Citações da página');
  await press('Destaques');
  await press('Copiar estes destaques como cartões');
  await notice('Os recortes foram sem a imagem');
  const all = await taken('3 cartões copiados.');
  expect(boxes(all).map((e) => e.customData.cotejo.highlight).filter((_, i) => i % 3 === 0)).toEqual(['MARK0002', 'MARK0003', 'MARK0004']);
  expect(all.elements.filter((e) => e.type === 'image')).toEqual([]);
  expect(texts(all)).toContain('✎ O desenho do palco');
  await b.shot('card-list');
  fine();
});

test('from the list go those that its filters leave, and not too many', async () => {
  await open(Array.from({ length: 61 }, (_, i): [number, number, number, number] => [1 + Math.floor(i / 20), 6 + (i % 20), 0, 3]));
  await press('Destaques');
  await press('Copiar estes destaques como cartões');
  await notice('São muitos para um desenho só. Escolha até 60');
  expect(await b.run('window.copy')).toBeUndefined();
  await searchFor('Line 6');
  const left = (await listed()).length;
  expect(left).toBeGreaterThan(1);
  await press('Copiar estes destaques como cartões');
  const cards = await taken(`${left} cartões copiados.`);
  expect(boxes(cards).length).toBe(3 * left);
  fine();
});

test('a book that did not come from Zotero has no cards, and says so without making a highlight', async () => {
  await open([], {}, '');
  await b.drag(await at(6, 0), [await at(6, 3)], { hold: 600 });
  await press('Copiar como cartão');
  await notice('este livro não veio de lá');
  expect(await b.run('window.copy')).toBeUndefined();
  expect(await text()).not.toContain('Desfazer');
  fine();
});

test('in an EPUB a card has no page to go to, and its text and codes are tidy', () => {
  const book = { format: 3, contents: [], said: undefined, work: { title: 'Um palco', authors: 'Nobody', year: 2000 } } as unknown as Parameters<typeof cardOf>[0];
  const mark = { key: 'MARK0002', kind: 'highlight', text: 'A “luz”\n des\u00adce ', comment: ' ver\n isto', color: '#ffd400', tags: ['lida', 'cod: luz/ponto'], label: '' };
  expect(cardOf(book, 'PALCO222', mark, 3)).toEqual({ highlight: 'MARK0002', file: 'PALCO222', page: 0, area: null, text: 'A ‘luz’ desce', comment: 'ver isto', color: '#ffd400', codes: ['luz/ponto'], said: '(Nobody, 2000)' });
});

// Of any size and kind: what the two programs draw must have the same boxes, in the same places, with the same words and links.
const PUBLISHED = 'https://gsteiners.github.io/cotejo-android/';
const MADE = Array.from({ length: 40 }, (_, i) => ({
  id: i + 1, highlight: `CARD${String(i + 2).padStart(4, '0')}`, file: 'PALCO222', page: i % 7 ? i : 0, area: null, embedded: false,
  text: i % 9 === 4 ? '' : 'A luz desce sobre o palco vazio, e a companhia ainda não chegou. '.repeat(1 + (i % 11)).trim() + (i % 5 ? '' : ` https://exemplo.org/${'x'.repeat(90)}`),
  comment: i % 3 ? '' : 'Comparar com a “primeira” montagem; rever. '.repeat(1 + (i % 13)).trim(), color: i % 8 ? ['#ffd400', '#ff6666', '#2ea8e5'][i % 3] : 'amarelo',
  codes: i % 4 ? ['luz/ponto', 'cena'].slice(0, i % 3) : [], said: `(Hale, 1990, p. ${i})`,
  ...(i % 6 === 5 && { highlight: '', citation: `${i}.90.811c9dc5v.nota & ${i}`, cites: 'Ana Prado, A luz do palco (1990)', color: '', codes: [] }),
}));
test.if(existsSync(COTEJO))('the cards are the same as those of Cotejo', async () => {
  const entry = join(folder, 'cards.ts');
  const from = (path: string) => JSON.stringify(path.replaceAll('\\', '/'));
  writeFileSync(entry, `import * as theirs from ${from(COTEJO)};\nimport * as ours from ${from(resolve(import.meta.dir, '../src/cards.ts'))};\nObject.assign(globalThis, { theirs, ours });`);
  const built = await Bun.build({ entrypoints: [entry], target: 'browser', format: 'iife' });
  if (!built.success) throw new Error(String(built.logs));
  await b.run(`${await built.outputs[0].text()};0`);
  const both = (cards: object[], title: string, picture: object | null) => b.run<{ ours: Drawn; theirs: Drawn }>(`(() => {
    const [cards, title, picture] = ${JSON.stringify([cards, title, picture])};
    return { ours: ours.draw(cards, title, ${JSON.stringify(PUBLISHED)}, picture ?? undefined), theirs: theirs.draw([{ title, cards }], () => title, new Map(picture ? [[cards[0].id, picture]] : [])) };
  })()`);
  /** Without what is drawn by lot, which each drawing has its own of, and with the address where Cotejo is open. */
  const plain = ({ elements, files }: Drawn, origin: string) => {
    const names = new Map<string, number>();
    const named = (id: string) => names.get(id) ?? names.set(id, names.size).get(id);
    return {
      files: Object.values(files).map(({ dataURL, mimeType }) => ({ dataURL, mimeType })),
      elements: elements.map(({ seed: _s, versionNonce: _v, updated: _u, ...e }) => ({
        ...e, id: named(e.id), groupIds: e.groupIds.map(named), containerId: e.containerId && named(e.containerId), boundElements: e.boundElements?.map((o: Element) => ({ ...o, id: named(o.id) })), link: e.link?.replace(origin, 'cotejo:'),
      })),
    };
  };
  const [own, here] = ['http://127.0.0.1:8000', new URL(address()).origin];
  const area = [30, 100, 390, 300];
  const picture = { id: 'f'.repeat(40), dataURL: 'data:image/jpeg;base64,AAAA', width: 600, height: 333 };
  const tall = { ...picture, width: 200, height: 900 };
  for (const [cards, title, shown] of [
    [MADE, 'Um palco', null], [MADE.slice(0, 1), 'O palco e a luz: '.repeat(12), null], [[{ ...MADE[1], area }], 'Um palco', picture], [[{ ...MADE[3], area }], 'Um palco', tall], [[{ ...MADE[4], area, comment: '' }], 'Um palco', null],
  ] as [object[], string, object | null][]) {
    const { ours, theirs } = await both(cards, title, shown);
    expect(plain(ours, own)).toEqual(plain(theirs, here));
  }
  expect(new Set((await both(MADE, 'Um palco', null)).ours.elements.map((e) => Math.floor(e.x / 460))).size).toBeGreaterThan(2); // and it is seen in columns
});
