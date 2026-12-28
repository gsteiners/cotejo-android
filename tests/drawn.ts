// The board as a test sees it: what is on the screen, and what the device keeps of it.
import type { Element } from '../src/boards';
import type { Board } from '../src/store';
import { Point, wait } from './browser';
import { at, b, press, stored } from './setup';

export const BOARD = 'section[aria-label="Quadro"]';
export const shown = () => b.run<boolean>(`!!document.querySelector('${BOARD} canvas.interactive') && !document.querySelector('${BOARD} .late')`);
/** What is on the disk. */
export const setting = <T>(name: string) => b.run<T | null>(`new Promise((ok) => { const open = indexedDB.open('stacks-leitor'); open.onsuccess = () => { const r = open.result.transaction('settings').objectStore('settings').get('${name}'); r.onsuccess = () => { open.result.close(); ok(r.result ?? null); }; }; })`);
export interface Kept { key: string; name: string; elements: Element[]; view: { scrollX: number; scrollY: number; zoom: { value: number } } }
/** The board that is open or, without one, the last that changed. */
export async function kept(): Promise<Kept | null> {
  const [all, open, seen] = [await stored('boards') as unknown as Board[], await setting<{ key: string }>('boardOpen'), await setting<Record<string, Kept['view']>>('seen')];
  const board = all.find((one) => one.key === open?.key) ?? all.sort((x, y) => (x.versions[0].at < y.versions[0].at ? 1 : -1))[0];
  if (!board) return null;
  const [{ name, scene }] = board.versions;
  return { key: board.key, name, elements: scene.elements, view: seen?.[board.key] ?? { scrollX: 0, scrollY: 0, zoom: { value: 1 } } };
}
export const boxes = async () => (await kept())?.elements.filter((e) => e.type === 'rectangle').length ?? 0;
/** Asks now and then: each time, `kept` reads the whole board from the disk, and a slow computer would do nothing else. */
export const until = <T>(what: string, get: () => Promise<T>) => b.until(what, async () => { const got = await get(); if (!got) await wait(250); return got; }, 20000);

/** Touches what a selector finds. */
export async function tapOn(selector: string) {
  const p = await b.until(selector, () => b.run<Point | null>(`(() => { const e = [...document.querySelectorAll(${JSON.stringify(selector)})].find((e) => e.getClientRects().length && !e.closest('[inert]')); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`));
  await b.tap(p);
}
/** From the list of the boards: the one asked, the first or, without any, a new one. */
export async function openBoard(name = '') {
  await press('Quadros');
  await until('the list', () => b.run('!!document.querySelector(\'dialog[aria-label="Quadros"] form\')'));
  await wait(200);
  const has = await b.run<string | null>(`[...document.querySelectorAll('[data-listed-board]')].find((e) => e.innerText.includes(${JSON.stringify(name)}))?.dataset.listedBoard ?? null`);
  if (has) await tapOn(`[data-listed-board="${has}"] .row`); else await newBoard(name);
  await opened();
}
export async function newBoard(name: string) {
  if (name) { await tapOn('input[aria-label="Nome do quadro novo"]'); await b.send('Input.insertText', { text: name }); }
  await press('Criar quadro');
}
export async function opened() {
  await until('the board', shown);
  await wait(700);
}
export const canvas = () => b.run<{ x: number; y: number; width: number; height: number }>(`(() => { const r = document.querySelector('${BOARD} canvas.interactive').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
/** The middle of a box of a card on the screen, by how the board was last kept. */
export async function boxOf(n: number): Promise<Point> {
  const { elements, view } = (await kept())!;
  const e = elements.filter((e) => e.type === 'rectangle')[n];
  const r = await canvas();
  return { x: r.x + (e.x + e.width / 2 + view.scrollX) * view.zoom.value, y: r.y + (e.y + Math.min(e.height / 2, 40) + view.scrollY) * view.zoom.value };
}
/** Puts a passage of the page on the board. */
export async function put(line = 4, num = 1) {
  const before = await boxes();
  await b.drag(await at(line, 0, num), [await at(line, 3, num)], { hold: 600 });
  await press('Pôr no quadro');
  await until('the card to be kept', async () => await boxes() === before + 3);
  await wait(300);
}
