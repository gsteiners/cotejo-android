// Going over the old highlights: one by one, many at once, and in two devices.
import { beforeEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { KeptMark } from '../src/old';
import { pack } from './book';
import { wait } from './browser';
import { NAME, find, leave, ready } from './epub';
import { enter, koofr, start } from './koofr';
import { filters, listed } from './lists';
import { add, address, agree, at, b, fine, folder, go, library, press, settled, text } from './setup';
import { connectTo, inTheComputer, open, panel, read, syncNow, write, zotero } from './zotero';

const AT: [number, number, number, number, boolean?][] = [[1, 6, 0, 3], [2, 5, 0, 3], [3, 7, 0, 3], [5, 6, 0, 3], [8, 6, 0, 3], [9, 6, 0, 3, true]];
const KEYS = ['MARK0002', 'MARK0003', 'MARK0004', 'MARK0005', 'MARK0006'];
type More = NonNullable<Parameters<typeof pack>[6]>;
/** Five highlights of before, the third of them with a code, and one inside the PDF. */
const packed = (more: More = {}, made?: string) =>
  writeFileSync(join(folder, 'old.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, AT, undefined, 'ATTACH22', made, { old: KEYS, marked: { 2: { tags: ['cod: luz'] } }, ...more }));

const left = () => b.run<number>('Number(document.querySelector("[data-review]")?.dataset.review ?? -1)');
/** The highlight that is on the screen to be gone over, by its page. */
const now = () => b.run<number>(`(() => {
  const r = document.querySelector('[data-selected]')?.getBoundingClientRect();
  const on = r && [...document.querySelectorAll('[data-page]')].find((p) => { const q = p.getBoundingClientRect(); return q.top <= r.top && q.bottom >= r.bottom; });
  return Number(on?.dataset.page ?? 0);
})()`);
const on = (page: number) => b.until(`that of page ${page}`, async () => await now() === page);
const badge = () => b.run<string>('document.querySelector("[data-badge=todo]")?.innerText ?? ""');
/** It comes from the disk, after the library is seen. */
const badged = (what: string) => b.until(what, async () => (await badge()).includes(what));
/** Presses a button of the bar, after the time in which a second tap would be taken for the same one. */
const act = (name: string) => wait(320).then(() => b.run(`[...document.querySelectorAll('[data-review] button')].find((e) => e.innerText.trim() === ${JSON.stringify(name)}).click()`));
const chip = async (name: string) => (await filters(), b.run<string>(`[...document.querySelectorAll('aside button[aria-pressed]')].find((e) => e.innerText.startsWith(${JSON.stringify(name)}))?.innerText.trim() ?? ''`));
const keys = async () => (await listed()).map((l) => l.key.slice(-1)).join('');
const pick = async (...these: string[]) => { for (const k of these) await b.run(`document.querySelector('[data-listed=${k}]').click()`); };

beforeEach(async () => {
  packed();
  await press('Fechar');
  await library();
});

test('one after the other, and at the end those that were skipped; another day it goes on from there', async () => {
  await add('old.stacks');
  await badged('4 a rever');
  await b.shot('review-library');
  await read();
  await press('Destaques');
  expect([await chip('A rever'), await chip('Novos')]).toEqual(['A rever · 4', '']);
  await b.shot('review-list');
  await press('Rever um a um');
  await on(1);
  expect(await left()).toBe(4);
  await wait(300);
  await b.shot('review-bar');
  await act('Pular');
  await on(2);
  await act('Essencial');
  await on(5); // the third had a code
  expect(await left()).toBe(3);
  await act('Manter');
  await on(8);
  expect(await left()).toBe(2);
  // A comment is written without leaving, and then one goes on.
  await act('Comentar');
  await write('serve ainda');
  expect([await now(), await left()]).toEqual([8, 1]);
  await act('Próximo');
  await on(1);
  await act('Pular');
  await b.until('the end', async () => (await text()).includes('Só ficou este, que você pulou'));
  expect(await left()).toBe(-1);

  expect(await chip('A rever')).toBe('A rever · 1');
  await press('Fechar');
  await library();
  await badged('1 a rever');
  await read();
  await press('Destaques');
  await press('Rever um a um');
  await on(1);
  await act('Códigos');
  await b.until('the codes', () => b.run('!!document.querySelector("dialog input")'));
  await press('luz');
  await press('Pronto');
  await b.until('the end', async () => (await text()).includes('Não há mais nada a rever aqui'));
  await press('Fechar');
  await library();
  expect(await badge()).toBe('');
  fine();
});

test('undoing brings back the one that it was about, and what is opened meanwhile is not taken for it', async () => {
  await add('old.stacks');
  await read();
  await press('Destaques');
  await press('Rever um a um');
  await on(1);
  await act('Excluir');
  await on(2);
  expect(await left()).toBe(3);
  expect(await text()).toContain('1 destaque excluído');
  await press('Desfazer');
  await on(1);
  expect(await left()).toBe(4);
  // Done again, it goes on to the next one, as when it was done.
  await press('Refazer');
  await on(2);
  expect(await left()).toBe(3);
  await press('Desfazer');
  await on(1);
  await act('Manter');
  await on(2);
  await press('Desfazer');
  await on(1);
  await press('Refazer');
  await on(2);
  await press('Desfazer');
  await on(1);
  expect(await left()).toBe(4);
  // A citation of the same page is opened: nothing can be done to the highlight, which is not seen, until one goes back to it.
  await b.tap(await at(4, 1));
  expect(await b.run('document.querySelector("[data-review]").innerText')).not.toContain('Excluir');
  await press('Voltar ao destaque a rever');
  await on(1);
  // A tap on nothing does not lose it.
  await b.tap({ ...(await at(6, 1)), y: (await at(6, 1)).y + 400 }).catch(() => {});
  expect(await b.run('document.querySelector("[data-review]").innerText')).toContain('Excluir');
  await press('Terminar a revisão');
  expect(await left()).toBe(-1);
  fine();
});

test('the lists ask for the old and the new, and many are dealt with and undone at once', async () => {
  packed({ old: KEYS.slice(0, 4) });
  await add('old.stacks');
  await read();
  await press('Destaques');
  expect([await chip('A rever'), await chip('Novos')]).toEqual(['A rever · 3', 'Novos · 1']);
  await b.run(`[...document.querySelectorAll('aside button')].find((e) => e.innerText.startsWith('Novos')).click()`);
  expect(await keys()).toBe('6');
  await b.run(`[...document.querySelectorAll('aside button')].find((e) => e.innerText.startsWith('A rever')).click()`);
  expect(await keys()).toBe('235');
  await press('Selecionar');
  await pick('MARK0002', 'MARK0003');
  await b.shot('review-many');
  await press('Manter assim');
  await b.until('them to leave the list', async () => await keys() === '5');
  expect(await text()).toContain('2 destaques ficam como estão');
  await press('Desfazer');
  await b.until('them to be back', async () => await keys() === '235');
  await pick('MARK0002', 'MARK0005');
  await b.run(`[...document.querySelectorAll('aside [aria-label="Destaques selecionados"] button')].find((e) => e.innerText.trim() === 'Essencial').click()`);
  expect(await keys()).toBe('3');
  expect(await text()).toContain('2 destaques agora são essenciais');
  await press('Desfazer');
  expect(await keys()).toBe('235');
  await press('Todos');
  await b.run(`[...document.querySelectorAll('aside [aria-label="Destaques selecionados"] button')].find((e) => e.innerText.trim() === 'Excluir').click()`);
  await b.until('the question', async () => (await text()).includes('Excluir os 3 destaques selecionados?'));
  await b.shot('review-delete');
  await agree();
  expect(await keys()).toBe('');
  expect(await text()).toContain('3 destaques excluídos');
  await press('Desfazer');
  expect(await keys()).toBe('235');
  await press('Refazer');
  expect(await keys()).toBe('');
  await press('Desfazer');
  expect(await keys()).toBe('235');
  fine();
});

test('fifty deleted at once leave Zotero and come back to it', async () => {
  await open();
  const many = Array.from({ length: 48 }, (_, i): [number, number, number, number] => [1 + (i % 12), 5 + Math.floor(i / 12), 0, 3]);
  const names = many.map((_, i) => `MARK000${i + 2}`.slice(0, 5) + `M${String(i + 2).padStart(3, '0')}`.slice(-3)); // eight letters each
  const data = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(pack(12, readFileSync(join(folder, 'book.pdf')).length, many, undefined, 'ATTACH22'))));
  for (const page of data.pages) for (const h of page.highlights) h.key = names[h.id - 1];
  writeFileSync(join(folder, 'many.stacks'), Bun.gzipSync(new TextEncoder().encode(JSON.stringify({ ...data, old: names }))));
  many.forEach((where, i) => inTheComputer(names[i], where));
  await add('many.stacks');
  await connectTo();
  await badged('48 a rever');
  await read();
  await press('Destaques');
  await press('Selecionar');
  await press('Todos');
  await b.run(`[...document.querySelectorAll('aside [aria-label="Destaques selecionados"] button')].find((e) => e.innerText.trim() === 'Excluir').click()`);
  await agree();
  await panel();
  await syncNow();
  expect([...zotero.items.values()].filter((d) => d.deleted).length).toBe(48);
  await press('Desfazer a última');
  await syncNow();
  expect([...zotero.items.values()].filter((d) => d.deleted).length).toBe(0);
  fine();
});

test('what is kept in one device is kept in the other, the last word counts, and the package answers', async () => {
  await start();
  await b.send('Storage.clearDataForOrigin', { origin: new URL(address().replace('localhost', '127.0.0.1')).origin, storageTypes: 'all' });
  await add('old.stacks');
  await enter();
  await read();
  const own = (n: number) => (Object.entries(koofr.written).filter(([name]) => name.startsWith('pedidos-'))[n]?.[1] ?? {}) as { requests?: unknown[]; kept?: KeptMark[] };
  const mine = (n: number) => (own(n).kept ?? []).map((m) => [m.key, m.kept]).sort();
  await press('Destaques');
  await press('Rever um a um');
  await on(1);
  await act('Manter');
  await on(2);
  await act('Manter');
  await on(5);
  await b.until('them to leave', () => mine(0).length === 2, 20000);
  expect(own(0).requests).toEqual([]);
  expect(own(0).kept![0]).toEqual({ book: expect.any(String), key: 'MARK0002', kept: true, at: expect.any(String) });

  const phone = address().replace('localhost', '127.0.0.1');
  await go(phone);
  await library();
  await add('book.pdf', 'old.stacks');
  await enter();
  await b.until('two less', async () => (await badge()).includes('2 a rever'), 20000);
  await read();
  await press('Destaques');
  await b.run(`document.querySelector('[data-listed=MARK0003]').click()`);
  await b.until('what was said', async () => (await text()).includes('mantido na revisão'));
  await press('Pôr a rever');
  await b.until('it to leave', () => mine(1).length === 1, 20000);
  expect(mine(1)).toEqual([['MARK0003', false]]);

  await go(address());
  await settled();
  await press('Destaques');
  await b.until('three', async () => await chip('A rever') === 'A rever · 3', 20000);
  await b.until('only its own', () => mine(0).length === 1, 20000);
  await press('Fechar');
  await library();
  // The computer took both, and its package says so.
  const [a, c] = [own(0).kept![0], own(1).kept![0]];
  packed({ kept: [[a.key, 1, a.at], [c.key, 0, c.at]] }, '2026-05-01T00:00:00Z');
  await add('old.stacks');
  await b.until('nothing to say', () => mine(0).length === 0, 20000);
  await badged('3 a rever');
  fine();
});

test('in an EPUB it goes from one chapter to another', async () => {
  const marks = [[1, 2], [1, 14], [2, 3]].map(([chapter, n], i) => ({ key: `OLDMARK${i + 2}`, text: `Parágrafo ${n} do`, cfi: `epubcfi(/6/${2 * chapter}!/4/${2 * n + 2},/1:0,/1:${`Parágrafo ${n} do`.length})`, sort: `0000${chapter - 1}|0000${1000 + n}` }));
  leave({ marks });
  const file = join(folder, 'livro.stacks');
  const data = JSON.parse(new TextDecoder().decode(Bun.gunzipSync(readFileSync(file))));
  writeFileSync(file, Bun.gzipSync(new TextEncoder().encode(JSON.stringify({ ...data, old: marks.map((m) => m.key) }))));
  await add('livro.epub', 'livro.stacks');
  await badged('3 a rever');
  await press(NAME);
  await ready();
  await press('Destaques');
  await press('Rever um a um');
  /** Whether the one of now is on these words, and seen. */
  const over = (chapter: number, words: string) => b.until(words, async () => {
    const at = await find(chapter, words);
    const r = await b.run<{ x: number; y: number; right: number; bottom: number } | null>(`(() => { const r = document.querySelector('[data-selected]')?.getBoundingClientRect(); return r ? { x: r.x, y: r.y, right: r.right, bottom: r.bottom } : null; })()`);
    return at && r && r.x - 2 <= at.x && at.x <= r.right && r.y - 2 <= at.y && at.y <= r.bottom + 2;
  });
  await over(1, 'Parágrafo 2 do');
  await act('Manter');
  await over(1, 'Parágrafo 14 do');
  await act('Essencial');
  await over(2, 'Parágrafo 3 do');
  await wait(400);
  await b.shot('review-epub');
  await act('Excluir');
  await b.until('the end', async () => (await text()).includes('Não há mais nada a rever aqui'));
  await press('Desfazer');
  await wait(300);
  await press('Fechar');
  await library();
  await badged('1 a rever');
  fine();
});

test('on a phone the bar is within reach and leaves the page to be seen', async () => {
  await add('old.stacks');
  try {
    for (const [width, height] of [[360, 640], [780, 360]]) {
      await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
      await wait(300);
      await press('An Invented Book');
      await settled();
      await b.run('[...document.querySelectorAll("header button")].find((e) => e.innerText.includes("Painel")).click()');
      await press('Destaques');
      await press('Rever um a um');
      await on(1);
      await wait(400);
      await b.shot(`review-phone-${width}`);
      const seen = await b.run<{ inside: boolean; high: boolean; panel: boolean; clear: boolean }>(`(() => {
        const bar = document.querySelector('[data-review]').getBoundingClientRect();
        const buttons = [...document.querySelectorAll('[data-review] button')].map((e) => e.getBoundingClientRect());
        const mark = document.querySelector('[data-selected]').getBoundingClientRect();
        return { inside: buttons.every((r) => r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight), high: buttons.every((r) => r.height >= 40 && r.width >= 40), panel: !!document.querySelector('aside'), clear: mark.bottom <= bar.top && mark.top >= 0 };
      })()`);
      expect([width, seen]).toEqual([width, { inside: true, high: true, panel: false, clear: true }]);
      // Two taps in place of one are only of the highlight that was seen. What was said of it leaves the next one to be seen too.
      const before = await left();
      await b.run(`(() => { const e = [...document.querySelectorAll('[data-review] button')].find((e) => e.innerText.trim() === 'Manter'); e.click(); e.click(); })()`);
      await b.until('the next one', async () => await now() > 1);
      await wait(500);
      expect(await left()).toBe(before - 1);
      await b.shot(`review-told-${width}`);
      expect(await b.run(`document.querySelector('[data-selected]').getBoundingClientRect().bottom <= document.querySelector('[data-review]').parentElement.getBoundingClientRect().top`)).toBe(true);
      await press('Desfazer');
      await on(1);
      await press('Terminar a revisão');
      await press('Fechar');
      await library();
    }
  } finally {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true });
  }
  fine();
});
