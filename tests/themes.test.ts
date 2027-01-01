// The colours and the letters of the program: those of Cotejo, chosen in the settings, and there before anything is drawn or measured.
import { afterEach, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { wait } from './browser';
import { NAME, begin, leave, ready, where } from './epub';
import { add, address, at, b, closeSettings, css, fine, go, library, press, settled } from './setup';

const THEMES = { Azul: 'azul', Branco: 'branco', Monokai: 'monokai', Darcula: 'darcula', Gruvbox: 'gruvbox' };
const TABLET = { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true };
const screen = (size: object) => b.send('Emulation.setDeviceMetricsOverride', { ...TABLET, ...size });
afterEach(() => screen({}));

const coloursIn = (css: string) => new Map([...css.replaceAll('\r', '').matchAll(/\[data-theme='(\w+)'\] \{\n  color-scheme: (\w+);([^}]+)\}/g)]
  .map(([, name, scheme, said]) => [name, new Map([['scheme', scheme], ...[...said.matchAll(/(--color-[\w-]+): (#\w+);/g)].map((m): [string, string] => [m[1], m[2]])])]));
const lettersIn = (css: string) => css.match(/--font-\w+: [^;]+;/g);
const own = readFileSync(join(import.meta.dir, '../src/index.css'), 'utf8');
const cotejo = join(process.env.COTEJO_DIR ?? join(import.meta.dir, '../../cotejo'), 'frontend/src/index.css');

test.skipIf(!existsSync(cotejo))('the themes and the letters are those of Cotejo', () => {
  const css = readFileSync(cotejo, 'utf8');
  const [ours, theirs] = [coloursIn(own), coloursIn(css)];
  expect([...ours.keys()]).toEqual(Object.values(THEMES));
  expect([...theirs.keys()]).toEqual([...ours.keys()]);
  for (const [name, colours] of ours) {
    expect(colours.size).toBeGreaterThan(15);
    for (const [colour, value] of colours) expect([name, colour, value]).toEqual([name, colour, theirs.get(name)!.get(colour)!]);
  }
  expect(lettersIn(own)).toEqual(lettersIn(css));
});

const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')})`;

test('a theme changes the program at once, and not the paper, and is there when it opens again', async () => {
  const colours = coloursIn(own);
  for (const [name, theme] of Object.entries(THEMES)) {
    const of = (colour: string) => colours.get(theme)!.get(`--color-${colour}`)!;
    await press('Fechar');
    await library();
    await press('Configurações');
    await press(name);
    expect(await css('body', 'backgroundColor')).toBe(rgb(of('page')));
    expect(await css('dialog', 'color')).toBe(rgb(of('ink')));
    expect(await b.run<string>('(() => { const e = document.createElement("i"); e.style.color = document.querySelector("meta[name=theme-color]").content; return e.style.color; })()')).toBe(rgb(of('card')));
    expect(await b.run('document.querySelector("dialog [data-theme][aria-pressed=true]").dataset.theme')).toBe(theme);
    await b.shot(`theme-${theme}-settings`);
    await closeSettings();
    await b.shot(`theme-${theme}-library`);
    await go('about:blank');
    await go(address());
    await b.until('the page', () => b.run('!!document.body'));
    expect(await css('html', 'colorScheme')).toBe(theme === 'branco' ? 'light' : 'dark');
    expect(await css('body', 'backgroundColor')).toBe(rgb(of('page')));
    await library();
    await press('An Invented Book');
    await settled();
    expect(await css('[data-page]', 'backgroundColor')).toBe('rgb(255, 255, 255)');
    await b.tap(await at(4, 1));
    await wait(200);
    await b.shot(`theme-${theme}-book`);
  }
  fine();
});

test('on a phone the themes fit, each with room for a finger', async () => {
  await press('Fechar');
  await library();
  for (const [width, height] of [[640, 340], [360, 640]]) {
    await screen({ width, height });
    await press('Configurações');
    await wait(200);
    const places = await b.run<[number, number, number][]>('[...document.querySelectorAll("dialog button[data-theme]")].map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.height]; })');
    expect(places.length).toBe(5);
    for (const [left, right, height] of places) expect([left >= 0, right <= width, height >= 40]).toEqual([true, true, true]);
    expect(await b.run('[...document.querySelectorAll("dialog button[data-theme]")].filter((e) => e.scrollWidth > e.clientWidth).length')).toBe(0);
    await b.shot(`themes-${width}`);
    await closeSettings();
  }
  fine();
});

test('the letters are there before the text of a book is measured, so that what is marked is where it is said', async () => {
  await begin();
  leave({ marks: [{ key: 'MARK0002', text: 'Parágrafo 3 do capítulo 1 fala do ensaio', cfi: 'epubcfi(/6/2!/4/8,/1:0,/1:40)', sort: '00000|00000200', color: '#ff6666' }] });
  await add('livro.epub', 'livro.stacks');
  // The library is opened again with the book in it: the letters were not asked for by anything else before.
  await go('about:blank');
  await go(address());
  await library();
  expect(await b.run('[...document.fonts].filter((f) => f.status !== "loaded").length')).toBe(0);
  expect(await b.run('new Set([...document.fonts].map((f) => f.family.replaceAll(\'"\', ""))).size')).toBe(3);
  await press(NAME);
  await ready();
  expect(await css('.paper-text', 'fontFamily')).toStartWith('"Source Serif 4 Variable"');
  const end = await where(1, 'Parágrafo 3 do capítulo 1 fala do ensaio', true);
  const over = await b.run<{ right: number; y: number; bottom: number }>('(() => { const all = [...document.querySelectorAll("[data-chapter] > .cover")].filter((e) => e.style.background === "rgb(255, 102, 102)").map((e) => e.getBoundingClientRect()); const r = all.at(-1); return { right: r.right, y: r.y, bottom: r.bottom }; })()');
  expect(Math.abs(over.right - end.x)).toBeLessThan(8);
  expect(over.y < end.y && end.y < over.bottom).toBe(true);
  await b.shot('letters-epub');
  fine();
});
