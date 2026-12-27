// Choosing many highlights in their list, and putting codes on all of them at once.
import { beforeEach, expect, test } from 'bun:test';
import { wait } from './browser';
import { filters, listed, searchFor } from './lists';
import { address, b, fine, go, library, press, settled, text } from './setup';
import { addPack, connectTo, inTheComputer, noteOfCodes, open, panel, read, syncNow, zotero } from './zotero';

beforeEach(async () => {
  await open();
  await press('Fechar');
  await library();
});

const [LINES, KEYS] = [[6, 8, 10, 12], ['MARK0002', 'MARK0003', 'MARK0004', 'MARK0005']];
/** Four highlights, of which the first has a code and the last is inside the PDF. */
async function withFour() {
  noteOfCodes(['cod: luz/lente', 'cod: terra'], { terra: { color: '#30a46c', updatedAt: 5 } });
  inTheComputer(KEYS[0], [1, 6, 0, 3], { tags: [{ tag: 'cod: terra' }, { tag: 'lida', type: 1 }] });
  inTheComputer(KEYS[1], [1, 8, 0, 3], { annotationComment: 'O segundo' });
  inTheComputer(KEYS[2], [1, 10, 0, 3]);
  await addPack(LINES.map((line, i): [number, number, number, number, boolean] => [1, line, 0, 3, i === 3]));
  await connectTo();
  await read();
  await press('Destaques');
}
const touch = (key: string) => b.run(`void document.querySelector('[data-listed=${key}]').click()`).then(() => wait(100));
/** Those with their box marked, by the last number of their keys. */
const on = () => b.run<string>(`[...document.querySelectorAll('[data-listed][aria-pressed=true]')].map((e) => e.dataset.listed.slice(-1)).join('')`);
const count = () => b.run<string>('document.querySelector("[data-picked-marks]")?.innerText ?? ""');
const codes = () => b.run<string[]>(`[...document.querySelectorAll('dialog [aria-label=Todos] button[aria-pressed]')].map((e) => e.innerText.replace(/\\s+/g, ' ').trim() + ':' + e.getAttribute('aria-pressed'))`);
const tagsOf = (key: string) => zotero.items.get(key)!.tags.map((t: { tag: string }) => t.tag);
const toast = () => b.run<string>('document.querySelector("[data-toast] [role=status]")?.innerText ?? ""');

test('a code goes to all that were chosen with one touch, in one step, and Zotero gets it', async () => {
  await withFour();
  await press('Selecionar destaques');
  expect([await count(), await on()]).toEqual(['Toque nos destaques', '']);
  expect(await b.run('[...document.querySelectorAll("aside button")].find((e) => e.innerText === "Códigos…").disabled')).toBe(true);
  await touch(KEYS[0]);
  await touch(KEYS[1]);
  await touch(KEYS[3]); // it cannot be changed
  expect([await count(), await on()]).toEqual(['2 selecionados', '23']);
  expect(await text()).not.toContain('Seu destaque'); // none was opened
  await touch(KEYS[1]);
  expect(await count()).toBe('1 selecionado');
  await press('Todos');
  expect([await count(), await on()]).toEqual(['3 selecionados', '234']);
  await b.shot('selecting');
  await press('Códigos…');
  expect(await b.run('document.querySelector("dialog [role=status]").innerText')).toBe('em 3 destaques');
  expect(await codes()).toEqual(['luz:false', 'terra em 1 de 3:mixed']);
  await b.shot('selecting-codes');
  await press('terra');
  expect(await codes()).toEqual(['luz:false', 'terra ✓:true']);
  await press('luz');
  await press('Pronto');
  // The next ones may be chosen now.
  expect([await count(), await on(), await toast()]).toEqual(['Toque nos destaques', '', '“luz” posto em 3 destaques']);
  await b.shot('selecting-done');
  expect((await listed()).map((l) => l.text.includes('terra') && l.text.includes('luz'))).toEqual([true, true, true, false]);
  await b.until('Zotero to have them', async () => { await b.run('0'); return KEYS.slice(0, 3).every((k) => tagsOf(k).length >= 2); }, 20000);
  expect(KEYS.slice(0, 3).map(tagsOf)).toEqual([['cod: luz', 'cod: terra', 'lida'], ['cod: luz', 'cod: terra'], ['cod: luz', 'cod: terra']]);

  // Each touch is undone at once, and what one had before stays with it.
  await press('Desfazer a última');
  await press('Desfazer a última');
  await panel();
  await syncNow();
  expect(KEYS.slice(0, 3).map(tagsOf)).toEqual([['cod: terra', 'lida'], [], []]);
  expect(zotero.items.get(KEYS[1])!.annotationComment).toBe('O segundo');
  expect(await text()).not.toContain('Desfazer');
  fine();
});

test('those chosen stay so with another filter, also when a code takes them out of the list', async () => {
  await withFour();
  await press('Selecionar destaques');
  await touch(KEYS[0]);
  await searchFor('segundo');
  expect(await count()).toBe('1 selecionado · 1 fora desta lista');
  await touch(KEYS[1]);
  expect(await count()).toBe('2 selecionados · 1 fora desta lista');
  await searchFor('');
  expect([await count(), await on()]).toEqual(['2 selecionados', '23']);
  await press('Terminar a seleção');
  expect([await count(), await on()]).toEqual(['', '']);

  // All those without a code, which leave the list as soon as they have one.
  await filters();
  await b.run(`(() => { const s = document.querySelector('aside select'); s.value = '/'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wait(200);
  await press('Selecionar destaques');
  await press('Todos');
  expect(await on()).toBe('34');
  await press('Códigos…');
  await press('Códigos de luz');
  await press('luz/lente');
  expect(await b.run('document.querySelector("dialog [role=status]").innerText')).toBe('em 2 destaques');
  await press('terra');
  await press('luz/lente'); // it comes off both
  await press('Pronto');
  expect((await listed()).map((l) => l.key)).toEqual([KEYS[3]]);
  expect(await toast()).toBe('“lente” tirado de 2 destaques');

  // Without a change they stay chosen, and what was done is there after the book is opened again.
  await filters();
  await b.run(`(() => { const s = document.querySelector('aside select'); s.value = 'terra'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wait(200);
  await touch(KEYS[2]);
  await press('Códigos…');
  await press('Pronto');
  expect(await on()).toBe('4');
  await go('about:blank');
  await go(address());
  await settled();
  await press('Destaques');
  expect((await listed()).map((l) => l.text.includes('terra'))).toEqual([true, true, true, false]);
  await touch(KEYS[1]);
  expect(await text()).toContain('Seu destaque'); // a touch opens it again
  fine();
});

test('undoing for many leaves alone one that was deleted meanwhile in Zotero', async () => {
  await withFour();
  await press('Selecionar destaques');
  await press('Todos');
  await press('Códigos…');
  await press('luz');
  await press('Pronto');
  await panel();
  await syncNow();
  zotero.edit(KEYS[1], { deleted: 1 });
  await syncNow();
  await press('Desfazer a última');
  await wait(200);
  await syncNow();
  expect([tagsOf(KEYS[0]), tagsOf(KEYS[2]), !!zotero.items.get(KEYS[1])!.deleted]).toEqual([['cod: terra', 'lida'], [], true]);
  fine();
});

test('on a phone, what is done with those chosen stays on the screen, high enough for a finger', async () => {
  await withFour();
  try {
    for (const [width, height] of [[780, 360], [360, 640]]) {
      await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
      await wait(400);
      if (!(await b.run('!!document.querySelector("aside")'))) { await b.run('[...document.querySelectorAll("header button")].find((e) => /Painel/.test(e.innerText)).click()'); await wait(200); }
      await press('Destaques');
      if (!(await count())) await press('Selecionar destaques');
      await touch(KEYS[2]);
      await b.run('void (document.querySelector("aside > :last-child").scrollTop = 9999)');
      await wait(300);
      await b.shot(`selecting-phone-${width}`);
      const all = await b.run<{ inside: boolean; height: number }[]>(`[...document.querySelectorAll('[aria-label="Destaques selecionados"] button')].map((e) => { const [r, p] = [e, document.querySelector('aside')].map((e) => e.getBoundingClientRect()); return { inside: r.top >= p.top && r.bottom <= p.bottom && r.left >= p.left && r.right <= p.right, height: r.height }; })`);
      expect(all).toHaveLength(5);
      for (const { inside, height } of all) expect([inside, height >= 40]).toEqual([true, true]);
    }
  } finally {
    await b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true });
  }
  fine();
});
