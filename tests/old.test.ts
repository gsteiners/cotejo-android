// The rules of the old highlights, without a page.
import { expect, test } from 'bun:test';
import { KeptMark, countToReview, joinedKept, keeping, nextToReview, oldOf, standing } from '../src/old';

const on = (key: string, more: object = {}) => ({ key, tags: [] as string[], comment: '', ...more });
const said = (key: string, kept: boolean, at: string, more: object = {}): KeptMark => ({ book: 'b', key, kept, at: `2026-12-27T${at}:00.000Z`, ...more });

test('an old one was gone over with a code, a comment, the star or being kept', () => {
  const old = oldOf({ old: ['A', 'B'], kept: [['B', 1, '']] }, []);
  expect(standing(on('A'), null)).toBe('');
  expect(standing(on('A'), old)).toBe('todo');
  expect(standing(on('B'), old)).toBe('done');
  expect(standing(on('C'), old)).toBe('new');
  expect(standing(on('A', { embedded: true }), old)).toBe('');
  for (const more of [{ tags: ['cod: luz'] }, { tags: ['Essencial'] }, { comment: ' x ' }]) expect(standing(on('A', more), old)).toBe('done');
  for (const more of [{ tags: ['cod:', 'lida'] }, { comment: ' \n' }]) expect(standing(on('A', more), old)).toBe('todo');
  expect(oldOf({}, [said('A', true, '10:00')])).toBeNull();
});

test('the last word counts, of the package or of any device, in whatever order they are heard', () => {
  const packed = { old: ['A', 'B', 'C'], kept: [['A', 1, '2026-12-27T12:00:00.000Z'], ['B', 0, '2026-12-27T12:00:00.000Z']] as [string, 0 | 1, string][] };
  const all = [said('A', false, '11:00'), said('A', false, '13:00'), said('B', true, '12:00'), said('C', true, '09:00'), said('C', false, '10:00')];
  const want = [['A', false], ['C', false]];
  for (let turn = 0; turn < 60; turn++) {
    const heard = all.map((m) => ({ m, n: Math.random() })).sort((a, b) => a.n - b.n).map(({ m }) => m);
    let have: KeptMark[] = [];
    for (let i = 0; i < heard.length; i += 2) have = joinedKept(have, heard.slice(i, i + 2), packed);
    have = joinedKept(have, heard.slice(0, turn % 5), packed); // and again
    expect(have.map((m) => [m.key, m.kept]).sort()).toEqual(want);
    expect([...oldOf(packed, have)!.kept]).toEqual([]);
  }
  // A file that says the same again changes nothing, and what is ours is not taken for being of another.
  const mine = [said('C', true, '10:00')];
  expect(joinedKept(mine, [said('C', true, '10:00')], packed)[0]).toBe(mine[0]);
});

test('what is said now is later than all that was said, also with a clock that is late', () => {
  const packed = { old: ['A', 'B'], kept: [['A', 0, '2026-12-27T12:00:00.000Z']] as [string, 0 | 1, string][] };
  const now = Date.parse('2026-12-27T08:00:00.000Z');
  const made = keeping([said('B', true, '09:00')], packed, 'b', [{ key: 'A', kept: true }, { key: 'B', kept: false }], now);
  expect(made.map((m) => m.at)).toEqual(['2026-12-27T12:00:00.001Z', '2026-12-27T09:00:00.001Z']);
  expect([...oldOf(packed, joinedKept([said('B', true, '09:00')], made, packed))!.kept]).toEqual(['A']);
});

test('after one comes the next, and at the end those that were skipped', () => {
  const order = ['A', 'B', 'C', 'D'];
  expect(nextToReview(order, new Set(['A', 'C', 'D']), 'A')).toBe('C');
  expect(nextToReview(order, new Set(['A', 'D']), 'D')).toBe('A');
  expect(nextToReview(order, new Set(['D']), 'D')).toBeNull();
  expect(nextToReview(order, new Set(['C']), 'gone')).toBe('C');
});

test('the library counts them without opening the package', () => {
  const review = { old: ['A', 'B', 'C', 'D', 'E'], kept: [['B', 1, '']] as [string, 0 | 1, string][], over: ['C'] };
  expect(countToReview(review, [], () => undefined)).toBe(3);
  const now: Record<string, ReturnType<typeof on> | null> = { A: null, C: on('C'), D: on('D', { comment: 'visto' }) }; // deleted, without its code any more, and commented
  expect(countToReview(review, [said('B', false, '10:00')], (key) => now[key])).toBe(3);
});
