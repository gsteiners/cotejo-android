// The links that lead to a highlight from outside, as those of a card: to what is here, to what is gone, and to a book that is not in the device.
import { expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { holding, inCotejo, inReader, linkIn, nameOf, named } from '../src/links';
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

/** The name of the citation of a page of the invented books. */
async function cited(num: number) {
  const { citations } = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(pack(12, 1, [], 'Um palco', 'PALCO222'))));
  return nameOf(citations[num - 1])!;
}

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

test('a citation has the name that Cotejo gives it, and is found by it after another reading', () => {
  // Those of `name_of`, in `citation_links.py`, for the same citations.
  const luz = { id: 1, page_num: 12, end_pos: 350, origins: [{ page: 12, pos: 345, note: '4', raw: 'Ana Prado, A “luz” do palco: iluminação 🎭 (Rio, 1990)' }] };
  const name = '12.345.edeeab4ev.4';
  expect(nameOf({ ...luz, via: true })).toBe(name);
  expect(nameOf({ page_num: 7, end_pos: 90, origins: [] })).toBe('7.90.811c9dc5.');
  expect(nameOf({ page_num: 7, end_pos: 90 })).toBeNull(); // of an old package, or made here
  const link = { highlight: '', citation: name, file: 'PALCO222', page: 12 };
  expect(linkIn(new URL(inReader(link, 'https://exemplo.org/')).hash)).toEqual(link);
  expect(inCotejo(link)).toBe('http://127.0.0.1:8000/#/leitor?citacao=12.345.edeeab4ev.4&arquivo=PALCO222&p=12');
  expect(linkIn('#citacao=12.345.x.4&arquivo=PALCO222')).toBeNull();
  const [own, twin] = [{ ...luz, id: 2, via: true }, luz];
  const moved = { ...own, id: 5, origins: [{ ...luz.origins[0], page: 13, pos: 9, note: '5' }] };
  const other = { ...luz, id: 6, origins: [{ page: 12, pos: 340, note: '4', raw: 'Prado, A luz' }] };
  const far = { ...own, id: 7, origins: [{ ...luz.origins[0], page: 40 }] };
  expect([[twin, own, moved], [other, moved], [far, other], [far]].map((all) => named(all, name)?.id)).toEqual([2, 5, 6, undefined]);
});

test('a link to a citation opens it, and one that is not there leads to its page', async () => {
  await another();
  const name = await cited(9);
  await arrive(inReader({ highlight: '', citation: name, file: 'PALCO222', page: 9 }, address()));
  await b.until('the citation', () => b.run<boolean>('(document.querySelector("aside")?.innerText ?? "").includes("A Cited Work")'), 25000);
  await settled();
  expect(await page()).toContain('9/12');
  expect(await hash()).toBe('');
  await lead(inReader({ highlight: '', citation: '3.1.00000000.9', file: 'PALCO222', page: 3 }, address()));
  await notice('Esta citação não está neste pacote');
  await b.until('the page', async () => (await page()).includes('3/12'));
  fine();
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
  await sought('leva a “O outro palco”, que não está neste aparelho');
  await b.shot('sought');
  await press('Baixar e abrir');
  await opened('Line 12 is here');
  await settled();
  expect(await page()).toContain('9/12');
  fine();
});

/** The tabs of the reader, the one of the tests among them. */
const tabs = async () => (await b.send('Target.getTargets')).targetInfos.filter((t: { type: string; url: string }) => t.type === 'page' && t.url.startsWith(address())).map((t: { targetId: string }) => t.targetId) as string[];
/** Follows a link, and waits until its book is open: a tab that is busy hears the next one late, and what is heard late is not obeyed (`FRESH`, in `tabs.ts`). */
async function follow(to: string) {
  const { targetId } = await b.send('Target.createTarget', { url: to });
  const { sessionId } = await b.send('Target.attachToTarget', { targetId, flatten: true });
  const there = async (code: string) => (await b.send('Runtime.evaluate', { expression: code, returnByValue: true, awaitPromise: true }, sessionId)).result.value;
  await b.until('the book in the new tab', () => there('!!document.querySelector("[data-page] canvas") && !!document.querySelector("aside .quote")'));
  await there('new Promise((r) => requestIdleCallback(r, { timeout: 5000 }))');
  await b.send('Target.detachFromTarget', { sessionId });
  return targetId as string;
}

test('each link opens a tab, and those of the links before it close', async () => {
  await another();
  await press('Um palco');
  await settled();
  const [own] = await tabs();
  await b.run('void (window.close = () => { window.asked = (window.asked ?? 0) + 1; })'); // so that this one is not lost, whatever the browser does
  const [asked, clear] = [() => b.run<number>('window.asked ?? 0'), () => b.run('void (window.asked = 0)')];
  const first = await follow(link('MARK0002'));
  await b.until('this one to be asked', asked);
  expect(await b.run('document.hidden')).toBe(true);
  await b.until('the first', async () => (await tabs()).includes(first));
  const second = await follow(link('MARK0003', 'PALCO222', 2));
  await b.until('the first to close', async () => !(await tabs()).includes(first));
  expect((await tabs()).sort()).toEqual([own, second].sort());

  // What is being written is not lost, nor is a tab that is seen taken from the user.
  await b.until('the second to ask this one too', async () => (await asked()) > 1);
  await clear();
  await b.run('void document.body.append(document.createElement("form"))');
  const third = await follow(link('MARK0002'));
  await b.until('the second to close', async () => !(await tabs()).includes(second));
  expect(await asked()).toBe(0);
  await b.run('void document.querySelector("body > form").remove()');
  // One said long ago, which a tab that was frozen hears when the user comes back to it.
  await b.run('new Promise((r) => { const c = new BroadcastChannel("stacks-leitor-abas"); c.postMessage(Date.now() - 60000); c.close(); setTimeout(r, 100); })');
  await b.send('Target.activateTarget', { targetId: own });
  await b.until('this one to be seen', () => b.run('!document.hidden'));
  await b.run('(() => { const c = new BroadcastChannel("stacks-leitor-abas"); c.postMessage(Date.now()); c.close(); })()');
  await b.until('the third, which is hidden now, to give way', async () => !(await tabs()).includes(third));
  await wait(300);
  expect(await asked()).toBe(0);
  expect(await tabs()).toEqual([own]);
  expect(third).not.toBe(own);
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
