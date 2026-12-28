// The boards of a tablet, a phone and the real Cotejo, with an invented vault: each changes them apart, and they end with the same.
import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Scene } from '../src/boards';
import { Device, board, boards, draw, el, exchange, net, online, photo, seen, take, words } from './drawing';
import { files, serve } from './koofr';
import { openBoard, put, until } from './drawn';
import { add, b, fine, folder, library, press, settled } from './setup';
import { pack } from './book';

const COTEJO = resolve(process.env.COTEJO_DIR ?? join(import.meta.dir, '../../cotejo'), 'backend');
let computer: { ask: <T>(method: string, url: string, body?: object) => Promise<T>; end: () => void } | null = null;
let vault = '';
async function turnOn() {
  vault = join(folder, 'vault');
  mkdirSync(join(vault, '.obsidian'), { recursive: true });
  mkdirSync(join(vault, 'Notas'), { recursive: true });
  const there = serve();
  const child = Bun.spawn(['uv', 'run', '--frozen', 'python', join(import.meta.dir, 'computer.py'), `http://127.0.0.1:${there.port}`, join(vault, 'Notas')], {
    cwd: COTEJO, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe', env: { ...process.env, PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' },
  });
  const trouble = new Response(child.stderr).text();
  const lines = child.stdout.getReader();
  let rest = '';
  const line = async () => {
    while (!rest.includes('\n')) {
      const { value, done } = await lines.read();
      if (done) throw new Error(await trouble);
      rest += new TextDecoder().decode(value);
    }
    const [one, ...more] = rest.split('\n');
    rest = more.join('\n');
    return one.trim();
  };
  expect(await line()).toBe('ready');
  computer = {
    async ask(method, url, body) {
      child.stdin.write(`${JSON.stringify([method, url, body ?? null]).replace(/[\x7f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`);
      child.stdin.flush();
      const [status, said] = JSON.parse(await line());
      if (status !== 200) throw new Error(JSON.stringify(said));
      return said;
    },
    end() { child.kill(); there.stop(true); },
  };
}
afterAll(() => computer?.end());

const inVault = (name: string) => join(vault, 'Notas', `${name}.excalidraw`);
const drawn = (name: string) => JSON.parse(readFileSync(inVault(name), 'utf8')) as Scene;
/** What the button *Sincronizar* does with the boards. */
async function sync() {
  await computer!.ask('POST', '/api/tablet/look');
  return computer!.ask<{ made: number; changed: number; failed: unknown[]; error: string; boards: { key: string; name: string; state: string }[] }>('POST', '/api/tablet/boards');
}

test.skipIf(!existsSync(COTEJO))('the tablet, the phone and the computer end with the same board, in whatever order they send it', async () => {
  await turnOn();
  type Who = Device | 'computer';
  const act = async (who: Who) => { if (who === 'computer') expect(await sync()).toMatchObject({ failed: [], error: '' }); else { await take(who); await exchange(); } };
  const orders: Who[][] = [['tablet', 'phone', 'computer'], ['tablet', 'computer', 'phone'], ['phone', 'tablet', 'computer'], ['phone', 'computer', 'tablet'], ['computer', 'tablet', 'phone'], ['computer', 'phone', 'tablet']];
  const all = ['computer', 'tablet', 'phone'] as const;
  const keys: string[] = [];
  /** The three have the same, with all that each of them did. */
  const check = async (n: number) => {
    const [name, key] = [`Peça ${n + 1}`, keys[n]];
    const phone = await board(key);
    await take('tablet');
    const tablet = await board(key);
    expect(phone.versions[0]).toEqual(tablet.versions[0]);
    const now = drawn(name);
    expect(now.elements).toEqual(seen(tablet));
    expect(now.elements.map((e) => e.id).filter((id) => id.length === 1).sort()).toEqual(['A', 'D', 'E', 'F', 'T']);
    expect(now.elements.find((e) => e.id === 'A')).toMatchObject({ x: 50, strokeColor: '#e00' });
    expect(now.elements.flatMap((e) => e.originalText ?? []).sort()).toEqual(['Sai', 'Volta']);
    expect([now.files!.f1.dataURL, now.plugin]).toEqual([photo(name).dataURL, 'x']);
  };
  for (const [n, order] of orders.entries()) {
    const name = `Peça ${n + 1}`;
    const made = await computer!.ask<{ id: number; revision: string }>('POST', '/api/boards', { name });
    const first = { type: 'excalidraw', version: 2, plugin: 'x', appState: {}, files: {}, elements: [el('A'), el('B', { x: 200 }), el('C', { x: 400 }), words('T', 'Entra', { y: 90 })] };
    await computer!.ask('PUT', '/api/boards', { id: made.id, revision: made.revision, scene: JSON.stringify(first) });
    for (const who of all) await act(who); // of the board of before, it is the second time that each one looks
    const { key } = (await boards()).find((one) => one.versions[0].name === name)!;
    keys.push(key);
    if (n) { await check(n - 1); await take('phone'); }

    // Each changes it without knowing of the others: one deletes, and all write.
    net.on = false;
    await draw(key, (old, given) => [...old.map((e) => (e.id === 'A' ? { ...e, strokeColor: '#e00', version: 2 } : e.id === 'T' ? { ...e, text: 'Volta', originalText: 'Volta', version: 2 } : e)), ...given], { given: [el('E', { y: 400 })] });
    await take('tablet');
    await draw(key, (old, given) => [...old.filter((e) => e.id !== 'C').map((e) => (e.id === 'A' ? { ...e, x: 50, version: 2 } : e.id === 'T' ? { ...e, text: 'Sai', originalText: 'Sai', version: 2 } : e)), ...given],
      { given: [el('D', { type: 'image', fileId: 'f1', y: 300 })], files: { f1: photo(name) } });
    const there = drawn(name);
    writeFileSync(inVault(name), JSON.stringify({ ...there, elements: [...there.elements.filter((e) => e.id !== 'B'), el('F', { y: 500 })] }));
    await online();
    for (const who of order) await act(who);
  }
  for (const who of all) await act(who);
  await check(orders.length - 1);
  // Nobody has anything else to say.
  const written = () => JSON.stringify([...[...files].map(([f, bytes]) => [f, Bun.hash(bytes).toString()]).sort(), ...orders.map((_, n) => readFileSync(inVault(`Peça ${n + 1}`), 'utf8'))]);
  const before = written();
  for (const who of all) await act(who);
  expect(written()).toBe(before);

  // One that was made in a device is born in the vault; one that was deleted there leaves the devices, and what one of them draws without knowing is asked about.
  await take('tablet');
  const { key } = await draw(null, (_, given) => given, { name: 'Peça 1', given: [el('A')] });
  await act('tablet');
  expect((await sync()).made).toBe(1);
  expect(drawn('Peça 1 (2)').elements.map((e) => e.id)).toEqual(['A']);
  await act('phone');
  expect((await board(key)).versions[0].name).toBe('Peça 1 (2)');
  rmSync(inVault('Peça 1 (2)'));
  net.on = false;
  await draw(key, (old, given) => [...old, ...given], { given: [el('B')] });
  await online();
  await act('computer');
  await act('tablet');
  expect((await board(key)).versions[0].gone).toBe(true);
  await act('phone');
  expect((await sync()).boards.filter((one) => one.state)).toMatchObject([{ key, state: 'ask' }]);
  expect(existsSync(inVault('Peça 1 (2)'))).toBe(false);
  await computer!.ask('POST', `/api/tablet/boards/${key}`, { keep: true });
  expect(drawn('Peça 1 (2)').elements.map((e) => e.id)).toEqual(['A', 'B']);
  await act('tablet');
  expect([(await board(key)).versions[0].gone, seen(await board(key)).length]).toEqual([false, 2]);
  fine();
}, 240000);

test.skipIf(!existsSync(COTEJO))('the cards that the reader puts on a board have their links in the vault, and what is drawn there comes back', async () => {
  if (!computer) await turnOn();
  await take('tablet');
  await library();
  writeFileSync(join(folder, 'marked.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, [], undefined, 'ATTACH22'));
  await add('marked.stacks');
  await press('An Invented Book');
  await settled();
  await openBoard('Com cartões');
  await put();
  await exchange();
  await sync();
  const links = () => drawn('Com cartões').elements.filter((e) => e.type === 'rectangle').map((e) => e.link);
  const said = links();
  expect(said).toEqual([expect.stringContaining('#/leitor?destaque='), expect.stringContaining('zotero:'), expect.stringContaining('#destaque=')]);
  expect(JSON.stringify(drawn('Com cartões'))).not.toContain('"address"');
  // Obsidian draws beside the card, and the board that is open in the tablet has it.
  const scene = drawn('Com cartões');
  writeFileSync(inVault('Com cartões'), JSON.stringify({ ...scene, elements: [...scene.elements, el('obsidian', { x: 900 })] }));
  await sync();
  await b.run('void dispatchEvent(new Event("online"))');
  await until('it to come', async () => (await boards()).some((one) => seen(one).some((e) => e.id === 'obsidian')));
  await put(8); // over what came
  await exchange();
  await sync();
  expect(links().filter((l) => l?.includes('#/leitor')).length).toBe(2);
  expect(drawn('Com cartões').elements.some((e) => e.id === 'obsidian' && !e.isDeleted)).toBe(true);
  fine();
}, 240000);
