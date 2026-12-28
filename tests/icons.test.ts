// The pictures of the buttons: the same as those of Cotejo for the same use, all of them in the legend, and none without a name.
import { afterEach, expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { wait } from './browser';
import { b, closeSettings, fine, library, press, settled } from './setup';
import { addPack, open, read } from './zotero';

const SRC = join(import.meta.dir, '../src');
const own = readFileSync(join(SRC, 'icons.tsx'), 'utf8').replaceAll('\r', '');
/** Each picture as it is written, by its name. */
const picturesIn = (code: string) => new Map([...code.slice(code.indexOf('PICTURES = {'), code.indexOf('} satisfies')).matchAll(/^  (\w+): (.+),$/gm)].map((m) => [m[1], m[2]]));
const cotejo = join(process.env.COTEJO_DIR ?? join(import.meta.dir, '../../cotejo'), 'frontend/src/icons.tsx');
/** Understood by themselves, and with nothing to say of them. */
const PLAIN = ['close', 'up', 'down', 'list', 'link'];

test.skipIf(!existsSync(cotejo))('a picture that Cotejo has too is drawn as there', () => {
  const theirs = picturesIn(readFileSync(cotejo, 'utf8').replaceAll('\r', ''));
  const shared = [...picturesIn(own)].filter(([name]) => theirs.has(name));
  expect(shared.length).toBeGreaterThan(20);
  for (const [name, drawn] of shared) expect([name, drawn]).toEqual([name, theirs.get(name)!]);
});

test('the legend has every picture that is used, each once, and no other', () => {
  const legend = [...own.slice(own.indexOf('const LEGEND')).matchAll(/\['(\w+)', tr`/g)].map((m) => m[1]);
  expect([...legend, ...PLAIN].sort()).toEqual([...picturesIn(own).keys()].sort());
  const code = [...readdirSync(SRC), ...readdirSync(join(SRC, 'board')).map((f) => `board/${f}`)].filter((f) => f.endsWith('.tsx') && f !== 'icons.tsx').map((f) => readFileSync(join(SRC, f), 'utf8'));
  const inUse = (name: string) => [own.slice(own.indexOf('} satisfies'), own.indexOf('const LEGEND')), ...code].some((c) => new RegExp(`(picture|name)=("${name}"|\\{[^}]*'${name}')`).test(c));
  expect([...picturesIn(own).keys()].filter((name) => !inUse(name))).toEqual([]);
  expect(code.filter((c) => c.includes('<svg'))).toEqual([]); // and none is drawn anywhere else
});

afterEach(() => b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true }));

/** What a screen reader has nothing to say of, among the buttons that are seen, and those too small for a finger. */
const wrong = () => b.run<string[]>(`[...document.querySelectorAll('button, select')].filter((e) => e.getClientRects().length && !e.closest('[inert]')).flatMap((e) => {
  const [name, r] = [e.getAttribute('aria-label') ?? e.innerText.trim(), e.getBoundingClientRect()];
  return !name || !/[\\p{L}\\d]/u.test(name) ? ['no name: ' + e.outerHTML.slice(0, 120)] : r.height < 39.5 || r.width < 35.5 ? [name + ': ' + r.width + ' x ' + r.height] : [];
})`);

test('on a phone every button has a name and room for a finger, and a highlight is dealt with in little more than what is seen', async () => {
  await press('Fechar');
  await library();
  await open();
  await addPack([[1, 6, 0, 3], [2, 5, 0, 3]]);
  for (const [width, height] of [[780, 360], [360, 640]]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2.75, mobile: true });
    await wait(300);
    expect([width, 'library', await wrong()]).toEqual([width, 'library', []]);
    await read();
    await press('Painel');
    expect([width, 'citations', await wrong()]).toEqual([width, 'citations', []]);
    await press('Destaques');
    await wait(200);
    expect([width, 'highlights', await wrong()]).toEqual([width, 'highlights', []]);
    // The first of them is on the screen, and not under what searches and filters them.
    const seen = await b.run<number>('document.querySelector("aside").getBoundingClientRect().bottom - document.querySelector("[data-listed]").getBoundingClientRect().top');
    expect(seen).toBeGreaterThan(60);
    await b.run('document.querySelector("[data-listed]").click()');
    await b.until('the highlight', () => b.run('!!document.querySelector("aside textarea")'));
    await wait(300);
    expect([width, 'highlight', await wrong()]).toEqual([width, 'highlight', []]);
    const [all, room] = await b.run<[number, number]>('(() => { const e = document.querySelector("[data-panel]"); return [e.scrollHeight, e.clientHeight]; })()');
    expect(all).toBeLessThan(room + 80); // it was twice the room
    await b.shot(`icons-highlight-${width}`);
    await press('← Destaques');
    await press('Fechar');
    await library();
  }
  fine();
});

test('what each picture is can be read from the reader, and in the settings', async () => {
  const shown = () => b.run<number>('document.querySelectorAll("dialog [data-picture]").length');
  const all = picturesIn(own).size - PLAIN.length;
  await press('Aparência');
  await press('O que é cada ícone');
  await b.until('the legend', async () => await shown() === all);
  await b.shot('icons-legend');
  await b.run('document.querySelector("dialog button[aria-label=Fechar]").click()');
  await b.until('it to close', () => b.run('!document.querySelector("dialog")'));
  await settled();
  await press('Fechar');
  await library();
  await press('Configurações');
  await b.until('the settings', () => b.run('!!document.querySelector("dialog [data-icons]")'));
  expect(await b.run('document.querySelector("dialog [data-picture]").checkVisibility()')).toBe(false); // folded, as it is long
  await b.run('document.querySelector("[data-icons] summary").click()');
  await b.until('it to open', () => b.run('document.querySelector("dialog [data-picture]").checkVisibility()'));
  await closeSettings();
  fine();
});
