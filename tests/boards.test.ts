// The joining of boards, and what is told of them: the same as Cotejo does, over drawn boards. No browser.
import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join as path, resolve } from 'node:path';
import { Lean, Version, drawn, fromFile, heard, join, lean, merge, packed, pictureName, pruned, saidOf, same, textOf, toFile, unpacked } from '../src/boards';

const COTEJO = resolve(process.env.COTEJO_DIR ?? path(import.meta.dir, '../../cotejo'), 'backend');
const PAIRS = Number(process.env.BOARD_PAIRS) || 1500;
const folder = mkdtempSync(path(tmpdir(), 'boards-'));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

test.skipIf(!existsSync(COTEJO))('drawn boards are joined as Cotejo joins them', async () => {
  const file = path(folder, 'pairs.json');
  // `tests` of Cotejo makes a folder of its own for the data, and what is asked of it reads no vault.
  const child = Bun.spawnSync(['uv', 'run', '--frozen', 'python', '-c', 'import sys; from tests.test_board_share import write_pairs; write_pairs(sys.argv[1], int(sys.argv[2]))', file, String(PAIRS)], {
    cwd: COTEJO, env: { ...process.env, COTEJO_OBSIDIAN_DIR: '', COTEJO_KOOFR_URL: 'http://127.0.0.1:9', PYTHONDONTWRITEBYTECODE: '1' },
  });
  expect(child.stderr.toString()).toBe('');
  const all = JSON.parse(readFileSync(file, 'utf8'));
  expect(all.length).toBe(PAIRS);
  for (const [seed, p] of all.entries()) {
    const before = textOf([p.base, p.a, p.b]);
    for (const [a, b] of [[p.a, p.b], [p.b, p.a]]) {
      const { scene, twice, kept } = merge(p.base, a, b);
      if (textOf(scene) !== p.merged) expect({ seed, ...scene }).toEqual({ seed, ...JSON.parse(p.merged) }); // it says where
      expect([seed, textOf(scene) === p.merged, twice, kept]).toEqual([seed, true, p.twice, p.kept]);
    }
    expect(textOf([p.base, p.a, p.b])).toBe(before);
    const known = unpacked(p.known);
    const [one, two, three, four] = known;
    const head = heard(two, known, [four, three])!;
    expect([seed, textOf(head) === p.head, saidOf(head), same(one, two)]).toEqual([seed, true, p.said, p.same]);
    expect(pruned(head, known, [one.clock, three.clock]).map(saidOf)).toEqual(p.pruned);
    expect(textOf(packed('k'.repeat(32), 'pc', [head, one])) === p.packed).toBe(true);
  }
}, 120000);

const box = (id: string, version = 1, more = {}) => ({ id, type: 'rectangle', x: 0, y: 0, width: 10, height: 10, version, versionNonce: 7, isDeleted: false, index: `a${id}`, ...more });
const scene = (...elements: object[]): Lean => ({ elements, appState: {}, files: {} });

test('values are written as Python writes them', () => {
  expect(textOf({ b: [1, -0, 1e-7, 1e21, 0.1], a: 'é\x7f\ud83c"', c: null, d: true })).toBe('{"a":"\\u00e9\\u007f\\ud83c\\"","b":[1,0,1e-7,1e+21,0.1],"c":null,"d":true}');
});

test('what one deleted and the other did not see is told by the version they had in common', () => {
  const first = drawn(undefined, 'pc', '1', 'Peça', scene(box('A'), box('B')));
  const [here, there] = [drawn(first, 'a', '2', 'Peça', scene(box('A'))), drawn(first, 'b', '3', 'Elenco', scene(box('A', 2, { x: 5 }), box('B')))];
  const now = join(here, there, [first]);
  expect([now.scene.elements.map((e) => [e.id, e.x]), now.name, now.clock, now.at]).toEqual([[['A', 5]], 'Elenco', { pc: 1, a: 1, b: 1 }, '3']);
  expect(join(here, there, []).scene.elements.length).toBe(2); // without it, nothing is known to be deleted
  expect(join({ ...here, gone: true }, there, [first]).gone).toBe(false);
  expect([join(first, here, []), join(now, there, [])]).toEqual([here, now]);
});

test('a file goes and comes back, and what is not one is refused', async () => {
  const photo = { mimeType: 'image/jpeg', dataURL: 'data:image/jpeg;base64,AAAA' };
  const told = await lean({ elements: [box('A', 1, { fileId: 'f1', link: 'meia \ud83c' }), box('B', 1, { fileId: 'f2' }), box('C', 1, { isDeleted: true })], appState: { scrollX: 4, viewBackgroundColor: '#fff' }, files: { f1: { ...photo, id: 'f1', created: 5 } } }, { ...scene(), files: { f2: 'other' } });
  const name = await pictureName(photo);
  expect([told.scene.files, told.scene.appState, told.scene.elements.length, [...told.pictures]]).toEqual([{ f1: name, f2: 'other' }, { viewBackgroundColor: '#fff' }, 2, [[name, photo]]]);
  const version: Version = drawn(undefined, 'a', '1', 'Peça', { ...told.scene, files: { f1: name } });
  const file = await toFile(packed('k', 'a', [version]));
  expect(unpacked(await fromFile(await file.arrayBuffer()))).toEqual([version]);
  expect(fromFile((await file.arrayBuffer()).slice(0, 40))).rejects.toThrow();
  for (const wrong of [null, {}, { ...packed('k', 'a', [version]), format: 2 }, { ...packed('k', 'a', [version]), elements: [] }]) expect(() => unpacked(wrong)).toThrow();
});
