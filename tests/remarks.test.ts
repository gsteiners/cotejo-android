// The signs that say, in the margin, where there are comments, and what a touch on one shows.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pack } from './book';
import { wait } from './browser';
import { leave, ready, where, NAME, pull } from './epub';
import { add, address, at, b, bar, boxed, chosen, fine, folder, go, header, library, panel, press, quote, scrolled, settled, shut, text } from './setup';

interface Sign { keys: string; name: string; said: string; x: number; y: number; left: number; right: number; top: number; bottom: number; page: number }
const signs = () => b.run<Sign[]>(`[...document.querySelectorAll('[data-remark]')].map((e) => { const { left, right, top, bottom } = e.getBoundingClientRect(); return { keys: e.dataset.remark, name: e.getAttribute('aria-label'), said: e.innerText, left, right, top, bottom, x: (left + right) / 2, y: (top + bottom) / 2, page: Number(e.closest('[data-page]').dataset.page) }; })`);
const sign = async (keys: string) => (await signs()).find((s) => s.keys === keys)!;
const card = () => b.run<string>('document.querySelector("[data-remarks]")?.innerText.replace(/\\s*\\n\\s*/g, " | ") ?? ""');
const boxOf = (what: string) => b.run<{ left: number; right: number; top: number; bottom: number }>(`(() => { const { left, right, top, bottom } = document.querySelector('${what}').getBoundingClientRect(); return { left, right, top, bottom }; })()`);
const size = (width: number, height: number) => b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
afterEach(() => b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true }));

const marked = { 0: { comment: 'O primeiro' }, 1: { comment: 'O segundo,\nem duas linhas', color: '#ff6666' }, 2: { comment: 'O vizinho' }, 3: { comment: '  ' }, 4: { comment: 'De outro programa' } };
beforeEach(async () => {
  await press('Fechar');
  await library();
  writeFileSync(join(folder, 'remarks.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, [[1, 6, 0, 3], [1, 10, 0, 3], [1, 11, 0, 3], [1, 13, 0, 3], [1, 16, 0, 4, true]], undefined, 'ATTACH22', undefined, { marked }));
  await add('remarks.stacks');
});
const open = async () => { await press('An Invented Book'); await settled(); };

test('each comment has a sign beside its line, those of neighbours are one, and a touch shows what they say', async () => {
  await open();
  const all = await signs();
  expect(all.map((s) => [s.keys, s.name, s.said])).toEqual([['MARK0002', 'Comentário: O primeiro', ''], ['MARK0003 MARK0004', '2 comentários', '2'], ['MARK0006', 'Comentário: De outro programa', '']]);
  expect(Math.abs(all[0].y - (await at(6, 0)).y)).toBeLessThan(4);
  for (const [i, s] of all.entries()) {
    expect(s.bottom - s.top).toBeGreaterThanOrEqual(40);
    if (i) expect(s.top).toBeGreaterThanOrEqual(all[i - 1].bottom);
    expect(s.left).toBeGreaterThan((await at(1, -1, 1, 1)).x); // in the margin, and not over the text
  }
  await b.shot('remarks');
  await b.tap(all[0]);
  expect(await card()).toBe('O primeiro | Editar');
  const [box, line] = [await boxOf('[data-remarks]'), await at(6, 0, 1, 0.5, 1)];
  expect(box.top - line.y).toBeWithin(0, 30); // right under its passage
  expect(await quote()).toBe(''); // and the panel is as it was
  expect(await text()).toContain('Nesta página');
  await b.shot('remarks-open');
  // Another one takes its place; the same one closes it.
  await b.tap(await sign('MARK0003 MARK0004'));
  expect(await card()).toBe('Line 10 is here | O segundo, | em duas linhas | Editar | Line 11 is here | O vizinho | Editar');
  await b.shot('remarks-two');
  await b.tap(await sign('MARK0003 MARK0004'));
  expect(await card()).toBe('');
  // From there to the panel, with the comment ready to be written.
  await b.tap(await sign('MARK0002'));
  await b.run('document.querySelector("[data-remarks] button").click()');
  await wait(300);
  expect([await card(), await quote(), await b.run('document.activeElement.value')]).toEqual(['', 'Line 6 is here', 'O primeiro']);
  await b.send('Input.insertText', { text: ' de todos' });
  await wait(200);
  expect((await sign('MARK0002')).name).toBe('Comentário: O primeiro de todos');
  await b.run('(() => { const t = document.activeElement; t.select(); document.execCommand("delete"); })()');
  await wait(200);
  expect((await signs()).map((s) => s.keys)).toEqual(['MARK0003 MARK0004', 'MARK0006']);
  await press('Desfazer a última');
  expect((await sign('MARK0002')).name).toBe('Comentário: O primeiro');
  // One inside the PDF is only read.
  await b.tap(await sign('MARK0006'));
  expect(await card()).toBe('De outro programa | Abrir');
  await b.run('document.querySelector("[data-remarks] button").click()');
  await wait(300);
  expect(await text()).toContain('Este destaque está dentro do arquivo PDF');
  fine();
});

test('what is not a touch on a sign does not open it, and a touch elsewhere only closes the box', async () => {
  await open();
  const first = await sign('MARK0002');
  // Just out of it, on the margin: the bar goes, as ever.
  await b.tap({ x: first.x, y: first.top - 6 });
  expect([await card(), await header()]).toEqual(['', false]);
  await wait(400);
  await b.tap({ x: (await sign('MARK0002')).x, y: (await sign('MARK0002')).top - 6 });
  expect(await header()).toBe(true);
  await wait(400);
  // A hand that rests, and a finger that scrolls.
  await b.tap({ ...(await sign('MARK0002')), radiusX: 60, radiusY: 60 } as Sign);
  expect(await card()).toBe('');
  const before = await scrolled();
  const from = await sign('MARK0003 MARK0004');
  await b.drag(from, [{ x: from.x, y: from.y - 120 }]);
  await wait(500);
  expect(await card()).toBe('');
  expect(await scrolled()).toBeGreaterThan(before + 50);
  // With a passage chosen, the touch lets go of it, and only that.
  await b.drag(await at(20, 0), [await at(20, 3)], { hold: 600 });
  expect(await bar()).toBe(true);
  await wait(450);
  await b.tap(await sign('MARK0003 MARK0004'));
  expect([await chosen(), await card()]).toEqual([0, '']);
  await wait(400);
  // A touch where nothing is closes the box, and leaves the bar; choosing a passage closes it too.
  await b.tap(await sign('MARK0003 MARK0004'));
  expect(await card()).not.toBe('');
  await wait(400);
  await b.tap({ x: 20, y: 300 });
  expect([await card(), await header()]).toEqual(['', true]);
  await wait(400);
  await b.tap(await sign('MARK0003 MARK0004'));
  await b.drag(await at(20, 0), [await at(20, 3)], { hold: 600 });
  expect([await card(), await chosen()]).toEqual(['', 1]);
  fine();
});

test('they are hidden and shown in the box of Aa, which is kept, and nothing moves or is drawn again', async () => {
  await open();
  await b.run('void (window.drawn = document.querySelector(".drawn canvas"))');
  const [before, shape] = [await scrolled(), await boxOf('[data-page]')];
  const turn = async () => { await press('Aparência'); await b.run('document.querySelector("dialog input[type=checkbox]").click()'); await b.shot('remarks-view'); await shut(); };
  await turn();
  expect(await signs()).toEqual([]);
  expect([await b.run('window.drawn === document.querySelector(".drawn canvas")'), await scrolled(), await boxOf('[data-page]')]).toEqual([true, before, shape]);
  await go('about:blank');
  await go(address());
  await settled();
  expect(await signs()).toEqual([]);
  await turn();
  expect(await signs()).toHaveLength(3);
  // The second view has none.
  await press('Aparência');
  await press('Dividir a tela');
  await wait(800);
  expect(await b.run('document.querySelectorAll("[data-page=\'1\'] canvas").length')).toBe(2);
  expect(await signs()).toHaveLength(3);
  fine();
});

test('on a phone, and with the column as wide as the screen, the signs are at its side and their box fits', async () => {
  for (const [width, height] of [[780, 360], [393, 760]]) {
    await size(width, height);
    await wait(300);
    await open();
    const shown = async () => { const s = (await signs())[0]; expect(s.right).toBeLessThanOrEqual(width + 0.5); expect(s.left).toBeGreaterThan(width - 60); return s; };
    await shown();
    await b.shot(`remarks-phone-${width}`);
    const p = await at(3, 2);
    for (let i = 0; i < 2; i++) { await b.touch('touchStart', [p]); await b.touch('touchEnd', []); await wait(30); }
    await wait(700);
    expect(await b.run('document.querySelector("[data-page]").offsetWidth')).toBeGreaterThan(width);
    await b.run(`void document.querySelector('[data-remark="MARK0002"]').scrollIntoView({ block: 'center' })`);
    await wait(500);
    const s = await shown();
    expect((await at(1, -1, 1, 1)).x - s.left).toBeLessThan(20); // little of it is over the text
    await b.tap(await sign('MARK0002'));
    expect(await card()).toBe('O primeiro | Editar');
    await b.shot(`remarks-phone-column-${width}`);
    // The last word of a line is right beside the sign, and a tap on it is on what is there.
    await wait(400);
    const last = await at(6, -1);
    await b.tap({ x: (await sign('MARK0002')).left - 4, y: last.y });
    expect([await card(), await header()]).toEqual(['', true]);
    await wait(400);
    await b.tap(await sign('MARK0002'));
    const { left, right, top, bottom } = await boxOf('[data-remarks]');
    expect([left >= 0, right <= width, top >= 0, bottom <= height]).toEqual([true, true, true, true]);
    await press('Editar');
    await wait(300);
    expect([await panel(), await quote()]).toEqual([true, 'Line 6 is here']);
    await b.run('[...document.querySelectorAll("aside button")].find((e) => e.innerText === "Fechar").click()');
    await wait(200);
    await press('Aparência');
    await press('Ajustar à largura');
    await b.run('document.querySelector("dialog").close()');
    await wait(300);
    expect(await boxed()).toBe(false);
    await press('Fechar');
    await library();
  }
  fine();
});

test('in an EPUB they are beside the lines, whatever the size of the letters, and the text keeps its measures', async () => {
  leave();
  await add('livro.epub', 'livro.stacks');
  await press(NAME);
  await ready();
  const shape = () => b.run<string>('[...document.querySelectorAll("[data-chapter]")].map((e) => [e.offsetTop, e.offsetHeight].join()).join("|")');
  const before = await shape();
  const were = (await signs()).length;
  await pull(1, 'Parágrafo 2 do', 'Parágrafo 2 do');
  await press('Destacar em vermelho');
  await b.run('[...document.querySelectorAll("[data-toast] button")].find((e) => e.innerText === "Comentar").click()');
  await wait(300);
  await b.send('Input.insertText', { text: 'Sobre o ensaio' });
  await wait(300);
  expect(await shape()).toBe(before);
  const own = async () => (await signs()).find((s) => s.name === 'Comentário: Sobre o ensaio')!;
  expect(await signs()).toHaveLength(were + 1);
  await b.shot('remarks-epub');
  expect(Math.abs((await own()).y - (await where(1, 'Parágrafo 2 do')).y)).toBeLessThan(8);
  await press('Aparência');
  await press('Aumentar');
  await shut();
  await ready();
  expect(Math.abs((await own()).y - (await where(1, 'Parágrafo 2 do')).y)).toBeLessThan(8);
  await b.tap(await own());
  expect(await card()).toBe('Sobre o ensaio | Editar');
  await b.shot('remarks-epub-open');
  fine();
});
