// Two devices with their boards, as a test has them: the reader has no screen for them yet, so what it does is given to the page (`window.ts`).
import { beforeAll, beforeEach } from 'bun:test';
import { join } from 'node:path';
import type { Element, Scene } from '../src/boards';
import type { Board } from '../src/store';
import { enter, koofr, start } from './koofr';
import { address, b, go, library, press } from './setup';

export const DEVICES = { tablet: () => address(), phone: () => address().replace('localhost', '127.0.0.1') };
export type Device = keyof typeof DEVICES;

export const el = (id: string, more: Element = {}): Element => ({
  id, type: 'rectangle', x: 0, y: 0, width: 100, height: 50, angle: 0, strokeColor: '#000', groupIds: [], frameId: null, boundElements: null, version: 1, versionNonce: 5, index: `a${id}`, isDeleted: false, link: null, ...more,
});
export const words = (id: string, said: string, more: Element = {}) => el(id, { type: 'text', text: said, originalText: said, width: 80, height: 20, fontSize: 16, fontFamily: 5, lineHeight: 1.25, autoResize: true, textAlign: 'left', verticalAlign: 'top', containerId: null, ...more });
export const photo = (said: string) => ({ mimeType: 'image/jpeg', dataURL: `data:image/jpeg;base64,${btoa(said)}` });

let code = '';
/** Whether there is internet. */
export const net = { on: true };
/** In the page, with what the reader does with the boards. */
export const run = <T>(what: string) => b.run<T>(`(async () => { ${what} })()`);
export async function take(device: Device) {
  await go(DEVICES[device]());
  await b.until('the page', () => b.run(`location.href === ${JSON.stringify(DEVICES[device]())} && document.readyState === 'complete'`));
  await b.run(code);
}
/** The internet comes back with no page open, or the one that is would send what it has before its turn. */
export async function online() {
  await go('about:blank');
  net.on = true;
}
export const boards = () => run<Board[]>('return allBoards()');
export const board = async (key: string) => (await boards()).find((one) => one.key === key)!;
export const exchange = () => run('await exchange()');
/** The user draws over what the device has. A null key is a new board. What `change` needs from here comes in `given`, as it runs in the page. */
export const draw = (key: string | null, change: (old: Element[], given: Element[]) => Element[], { name = '', files = {}, given = [] as Element[] } = {}) => run<Board>(`
  const old = (await allBoards()).find((one) => one.key === ${JSON.stringify(key)})?.versions[0];
  const change = ${change};
  return keepDrawing(${JSON.stringify(key)}, old, ${JSON.stringify(name)} || old.name, { ...old?.scene, elements: change(old?.scene.elements ?? [], ${JSON.stringify(given)}), files: ${JSON.stringify(files)} });`);
export const seen = (one: Board) => one.versions[0].scene.elements;

beforeAll(async () => {
  const { outputs, success, logs } = await Bun.build({ entrypoints: [join(import.meta.dir, 'window.ts')], target: 'browser', format: 'iife', define: { 'process.env.NODE_ENV': '"production"' } });
  if (!success) throw new Error(logs.join('\n'));
  code = `${await outputs[0].text()}; undefined`;
  await b.send('Emulation.setCPUThrottlingRate', { rate: 1 }); // nothing here is about how fast it is, and the pages are opened many times
});
beforeEach(async () => {
  await start();
  net.on = true;
  koofr.before = () => net.on;
  await b.send('Storage.clearDataForOrigin', { origin: new URL(DEVICES.phone()).origin, storageTypes: 'all' });
  await press('Fechar');
  await library();
  await enter();
  await go(DEVICES.phone());
  await library();
  await enter();
});
