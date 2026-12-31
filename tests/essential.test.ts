// The essential highlights: the star in the panel, the tag that Zotero and Cotejo get, and the list with only them.
import { beforeEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pack } from './book';
import { wait } from './browser';
import { filters, listed, searchFor } from './lists';
import { add, at, b, fine, folder, library, press, settled, text, toTop } from './setup';
import { addPack, arrives, connectTo, inTheComputer, mark, open, panel, read, syncNow, zotero } from './zotero';

beforeEach(async () => {
  await open();
  await press('Fechar');
  await library();
});

const STAR = `[...document.querySelectorAll('aside button')].find((e) => e.innerText.trim() === 'Essencial' && e.getClientRects().length)`;
const starred = () => b.run<string>(`${STAR}.getAttribute('aria-pressed')`);
const tagsOf = (key: string) => zotero.items.get(key)!.tags;
const filter = async () => (await filters(), b.run<string>(`(() => { const e = [...document.querySelectorAll('aside button')].find((e) => e.innerText.trim().startsWith('Só essenciais')); return e ? e.innerText.trim() + (e.getAttribute('aria-pressed') === 'true' ? ' ✓' : '') : ''; })()`));
/** Four highlights, the third of them inside the PDF. */
async function withFour() {
  const marked = { 0: { color: '#ff6666', comment: 'Ver também a Ação', tags: ['cod: luz/lente'] }, 1: { tags: ['cod: terra'] }, 2: { comment: 'De outro programa' } };
  writeFileSync(join(folder, 'four.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, [[8, 6, 0, 3], [2, 7, 0, 3], [5, 9, 0, 4, true], [2, 5, 0, 1]], undefined, 'ATTACH22', undefined, { marked }));
  await add('four.stacks');
}
const keys = async () => (await listed()).map((l) => l.key.slice(-1)).join('');

test('the star puts and takes off the tag of Cotejo, whatever its capitals, and it goes both ways', async () => {
  inTheComputer('MARK0002', [1, 6, 0, 3], { tags: [{ tag: 'Essencial' }, { tag: 'cod: luz' }, { tag: 'lida', type: 1 }] });
  inTheComputer('MARK0003', [1, 8, 0, 3]);
  await addPack([[1, 6, 0, 3], [1, 8, 0, 3]]);
  await connectTo();
  await read();
  await b.tap(await at(6, 1));
  expect(await starred()).toBe('true');
  expect(await text()).toMatch(/Seu destaque · lida\s/); // the star says it, and not the tag
  await b.shot('essential-on');
  await press('Essencial');
  expect(await starred()).toBe('false');
  await panel();
  await syncNow();
  expect(tagsOf('MARK0002')).toEqual([{ tag: 'cod: luz' }, { tag: 'lida', type: 1 }]);
  expect(Object.keys(zotero.posts().at(-1)!.body[0]).sort()).toEqual(['key', 'tags', 'version']);

  // Undone after it was sent, it goes back as it was written.
  await press('Desfazer a última');
  await b.tap(await at(6, 1));
  expect(await starred()).toBe('true');
  await panel();
  await syncNow();
  expect(tagsOf('MARK0002').map((t: { tag: string }) => t.tag)).toEqual(['Essencial', 'cod: luz', 'lida']);

  // One that was not, and one made here.
  await b.tap(await at(8, 1));
  expect(await starred()).toBe('false');
  await press('Essencial');
  await mark(10);
  await b.tap(await at(10, 1));
  await press('Essencial');
  await panel();
  await syncNow();
  expect(tagsOf('MARK0003')).toEqual([{ tag: 'essencial' }]);
  const made = [...zotero.items.keys()].find((k) => !k.startsWith('MARK'))!;
  expect(tagsOf(made)).toEqual([{ tag: 'essencial' }]);

  // Marked and unmarked in the computer.
  zotero.edit('MARK0003', { tags: [] });
  zotero.edit(made, { tags: [{ tag: 'essencial' }, { tag: 'cod: terra' }] });
  await syncNow();
  await b.tap(await at(8, 1));
  expect(await starred()).toBe('false');
  await b.tap(await at(10, 1));
  expect(await starred()).toBe('true');
  // It is no code.
  await press('Códigos…');
  expect(await b.run<string[]>(`[...document.querySelectorAll('dialog [aria-label=Todos] button[aria-pressed]')].map((e) => e.getAttribute('aria-label'))`)).toEqual(['luz', 'terra']);
  await press('Pronto');
  fine();
});

test('what is marked on both sides at once, or unmarked before the answer comes, ends as the user left it', async () => {
  inTheComputer('MARK0002', [1, 6, 0, 3]);
  await addPack([[1, 6, 0, 3]]);
  await connectTo();
  await read();
  await b.tap(await at(6, 1));
  await press('Essencial');
  zotero.edit('MARK0002', { tags: [{ tag: 'essencial' }], annotationComment: 'de lá' });
  await panel();
  await syncNow();
  expect(tagsOf('MARK0002')).toEqual([{ tag: 'essencial' }]);
  expect(await text()).not.toContain('espera o envio');
  await b.tap(await at(6, 1));
  await press('Essencial');
  await press('Essencial');
  await press('Essencial');
  expect(await starred()).toBe('false');
  await arrives('the last of them', () => !tagsOf('MARK0002').length);
  expect(zotero.items.get('MARK0002')!.annotationComment).toBe('de lá');
  fine();
});

test('the list has only the essential ones when asked, together with what else is asked', async () => {
  await withFour();
  await read();
  await press('Destaques');
  expect(await filter()).toBe(''); // there is none
  const all = await keys();
  for (const key of ['MARK0002', 'MARK0003']) {
    await b.run(`void document.querySelector('[data-listed=${key}]').click()`);
    await wait(400);
    await press('Essencial');
    await press('← Destaques');
  }
  expect(await filter()).toBe('Só essenciais · 2');
  expect((await listed()).filter((l) => l.text.includes('★ essencial')).map((l) => l.key)).toEqual(['MARK0003', 'MARK0002']);
  await press('Só essenciais');
  expect([await filter(), await keys()]).toEqual(['Só essenciais · 2 ✓', '32']);
  expect(await text()).toContain('2 de 4 destaques');
  await b.shot('essential-list');
  await press('Com comentário');
  expect(await keys()).toBe('2');
  expect(await b.run<string>('document.querySelector("[aria-label=\'Copiar estes destaques\']").click(), new Promise((r) => setTimeout(() => r(window.copy), 200))')).toContain('Ver também a Ação');
  await press('Com comentário');
  await searchFor('acao');
  expect(await keys()).toBe('2');
  await searchFor('');

  // With none left it stays, to be turned off.
  for (const key of ['MARK0002', 'MARK0003']) {
    await b.run(`void document.querySelector('[data-listed=${key}]').click()`);
    await wait(400);
    await press('Essencial');
    await press('← Destaques');
  }
  expect([await filter(), await keys()]).toEqual(['Só essenciais · 0 ✓', '']);
  await press('Desfazer a última');
  expect([await filter(), await keys()]).toEqual(['Só essenciais · 1 ✓', '3']);
  await press('Desfazer a última');
  await press('Só essenciais');
  expect(await keys()).toBe(all);
  fine();
});

test('on a phone the star is seen without scrolling, and the filters are all on the screen', async () => {
  const seen = (what: string) => b.run<{ inside: boolean; height: number }>(`(() => { const [r, p] = [${what}, document.querySelector('aside')].map((e) => e.getBoundingClientRect()); return { inside: r.top >= p.top && r.bottom <= p.bottom && r.left >= p.left && r.right <= p.right, height: r.height }; })()`);
  await withFour();
  try {
    for (const [width, height, line] of [[780, 360, 6], [640, 340, 8], [360, 640, 10]]) {
      await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
      await wait(300);
      await b.until('the book in the library', async () => (await text()).includes('An Invented Book'));
      await press('An Invented Book');
      await settled();
      await toTop();
      await mark(line);
      await b.tap(await at(line, 1));
      await wait(400);
      const star = await seen(STAR);
      expect([width, star.inside, star.height >= 40]).toEqual([width, true, true]);
      await press('Essencial');
      await b.shot(`essential-phone-${width}`);
      await b.run('[...document.querySelectorAll("aside button")].find((e) => e.ariaLabel === "Fechar").click()');
      await wait(200);
      await b.run('[...document.querySelectorAll("header button")].find((e) => e.innerText.includes("Painel")).click()');
      await press('Destaques');
      await filters();
      await b.run('document.querySelector("aside select").scrollIntoView({ block: "start" })');
      for (const what of ['document.querySelector("aside select")', '[...document.querySelectorAll("aside button")].find((e) => e.innerText === "Com comentário")', '[...document.querySelectorAll("aside button")].find((e) => e.innerText.includes("Só essenciais"))']) {
        const { inside, height } = await seen(what);
        expect([width, what, inside, height >= 40]).toEqual([width, what, true, true]);
      }
      await b.shot(`essential-phone-list-${width}`);
      await press('Fechar');
      await library();
    }
  } finally {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true });
  }
  fine();
});
