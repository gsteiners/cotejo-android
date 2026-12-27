// The links that lead to a highlight from outside, as those of a card: to what is here, to what is gone, and to a book that is not in the device.
import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { holding, inCotejo, inReader, linkIn } from '../src/links';
import { pack, pdf } from './book';
import { wait } from './browser';
import { enter, leave, start, still } from './koofr';
import { add, address, at, b, fine, folder, go, library, press, quote, settled, text } from './setup';

const link = (highlight: string, file = 'PALCO222', page = 9) => inReader({ highlight, file, page }, address());
/** As when the link is opened in a tab of its own. */
async function arrive(to: string) {
  await go('about:blank');
  await go(to);
}
/** Gives it to the page that is open, as the program does that was installed. */
const lead = (to: string) => b.run(`void (location.hash = ${JSON.stringify(new URL(to).hash)})`);
const hash = () => b.run<string>('location.hash');
const page = () => b.run<string>('[...document.querySelectorAll("header button")].map((e) => e.innerText).find((t) => t.includes("/12"))');
const notice = (what: string) => b.until(`“${what}”`, () => b.run<boolean>(`[...document.querySelectorAll('[role=status]')].some((e) => e.innerText.includes(${JSON.stringify(what)}))`), 20000);
const sought = (what: string) => b.until(`“${what}”`, () => b.run<boolean>(`(document.querySelector('[data-sought]')?.innerText ?? '').includes(${JSON.stringify(what)})`), 20000);
const opened = (what: string) => b.until(`the highlight “${what}”`, async () => (await quote()) === what, 25000);

/** Puts another book beside the invented one, with a highlight in the page 9 and another in the 2. */
async function another() {
  const file = pdf(12, 500); // or it would be the invented book again
  writeFileSync(join(folder, 'palco.pdf'), file);
  writeFileSync(join(folder, 'palco.stacks'), pack(12, file.length, [[9, 12, 0, 3], [2, 6, 0, 3]], 'Um palco', 'PALCO222'));
  await press('Fechar');
  await library();
  await add('palco.pdf', 'palco.stacks');
}

test('an address is read as it was written, and nothing else is taken for one', () => {
  const mark = { highlight: 'MARK0002', file: 'PALCO222', page: 12 };
  expect(inReader(mark, 'https://exemplo.org/leitor/')).toBe('https://exemplo.org/leitor/#destaque=MARK0002&arquivo=PALCO222&p=12');
  expect(inCotejo({ ...mark, page: 0 })).toBe('http://127.0.0.1:8000/#/leitor?destaque=MARK0002&arquivo=PALCO222');
  expect(linkIn('#destaque=MARK0002&arquivo=PALCO222&p=12')).toEqual(mark);
  expect(linkIn('#destaque=MARK0002&arquivo=PALCO222')).toEqual({ ...mark, page: 0 });
  expect(linkIn('#destaque=MARK0002&arquivo=PALCO222&p=x')).toEqual({ ...mark, page: 0 });
  for (const other of ['', '#', '#destaque=MARK0002', '#destaque=../../x&arquivo=PALCO222', '#destaque=mark0002&arquivo=PALCO222', '#/leitor/2']) expect(linkIn(other)).toBeNull();
  const books = [{ id: 1, attachment: 'PALCO222', opened: '2026-01-01' }, { id: 2, attachment: 'PALCO222', opened: '2026-02-01' }, { id: 3, opened: '2026-03-01' }];
  expect(holding(books, 'PALCO222')?.id).toBe(2);
  expect(holding(books, 'OUTRO222')).toBeUndefined();
});

test('a link opens the book at its highlight, and is forgotten once it was followed', async () => {
  await another();
  await arrive(link('MARK0002'));
  await opened('Line 12 is here');
  await settled();
  expect(await page()).toContain('9/12');
  expect(await hash()).toBe('');
  await b.shot('arrived');
  // The same one again, from another place, and another one of the book that is open: both are gone to.
  await press('← Citações da página');
  await b.run('void document.querySelector("[data-scroll]").scrollTo(0, 0)');
  await b.until('the first page', async () => (await page()).includes('1/12'));
  await lead(link('MARK0002'));
  await opened('Line 12 is here');
  await b.until('the page', async () => (await page()).includes('9/12'));
  await lead(link('MARK0003', 'PALCO222', 2));
  await opened('Line 6 is here');
  await b.until('the page', async () => (await page()).includes('2/12'));
  await press('←'); // of the panel, or of the bar
  // Opened again without a link, the book is only as it was left.
  await arrive(address());
  await settled();
  expect(await b.run('document.querySelectorAll("aside .quote").length')).toBe(0);
  fine();
});

test('without the highlight it goes to the page, and says so', async () => {
  await another();
  await arrive(link('GONE2222'));
  await notice('Este destaque não está aqui');
  await settled();
  expect(await page()).toContain('9/12');
  await arrive(link('GONE2222', 'PALCO222', 90)); // a page that the book does not have
  await notice('Este destaque não está aqui');
  fine();
});

test('from one book to another, a highlight that was just made here is found', async () => {
  await another();
  await press('Um palco');
  await settled();
  await b.drag(await at(16, 0, 1), [await at(16, 3, 1)], { hold: 600 });
  await press('Copiar como cartão');
  await notice('Cartão copiado.');
  const { elements } = JSON.parse(await b.run<string>('window.copy'));
  const to = elements[4].link as string;
  expect(to.startsWith(`${address()}#destaque=`)).toBe(true);
  await press('Fechar');
  await library();
  await press('An Invented Book');
  await settled();
  await lead(to);
  await opened('Line 16 is here');
  expect(await text()).toContain('Um palco');
  fine();
});

test('a book that is not here is said, and comes from Koofr to be opened at the highlight', async () => {
  await start();
  await arrive(link('MARK0002', 'ATTACH22'));
  await sought('Para procurá-lo no Koofr, conecte a sua conta');
  await b.shot('sought-alone');
  await press('Agora não');
  expect(await b.run('document.querySelector("[data-sought]")')).toBeNull();

  await leave('O outro palco', pdf(12, 1000), '2026-02-01T00:00:00Z', [[9, 12, 0, 3]]);
  await enter();
  await lead(link('MARK0002', 'NADA2222'));
  await sought('nem no Koofr');
  await lead(link('MARK0002', 'ATTACH22'));
  await sought('está em “O outro palco”, que não está neste aparelho');
  await b.shot('sought');
  await press('Baixar e abrir');
  await opened('Line 12 is here');
  await settled();
  expect(await page()).toContain('9/12');
  fine();
});

test('what another window changed is seen when one comes back to this one, and is not undone here', async () => {
  await another();
  await press('Um palco');
  await settled();
  await b.drag(await at(16, 0, 1), [await at(16, 3, 1)], { hold: 600 });
  await press('Destacar em vermelho');
  await wait(300);
  const covers = (color: string) => b.run<number>(`[...document.querySelectorAll('[data-page="1"] > .cover')].filter((e) => e.style.background === ${JSON.stringify(color)}).length`);
  expect(await covers('rgb(255, 102, 102)')).toBe(1);
  await b.run(`new Promise((r) => { indexedDB.open('stacks-leitor').onsuccess = (e) => {
    const db = e.target.result, t = db.transaction('changes', 'readwrite'), s = t.objectStore('changes');
    s.getAll().onsuccess = (q) => { const c = q.target.result[0]; s.put({ ...c, now: { ...c.now, color: '#5fb236' } }); };
    t.oncomplete = () => { db.close(); r(); };
  }; })`);
  await b.run('void document.dispatchEvent(new Event("visibilitychange"))');
  await b.until('the other colour', async () => (await covers('rgb(95, 178, 54)')) === 1);
  expect(await covers('rgb(255, 102, 102)')).toBe(0);
  fine();
});
