// Of whom each figure is, without a browser. The rules are those of `figures.of` of Cotejo, and were compared with it over real books.
import { expect, test } from 'bun:test';
import type { Page } from '../src/book';
import { Figure, FigureMark, automaticOf, captionedBy, figureKey, figuresOf, framedNow, framing, isFigureMark, joinedFigures, turnOf, withFigures } from '../src/figures';
import type { Range } from '../src/text';

/** Pages of 100 letters. */
const contents = [1, 2, 3].map((page_num) => ({ page_num, text: 'x'.repeat(100) }) as Page);
const range = (page: number, start: number, end: number, last = page): Range => [[page, start], [last, end]];
const figure = (caption: Range, more: Partial<Figure> = {}): Figure => ({ caption, page: caption[0][0], box: [10, 20, 110, 70], ...more });
const of = (figures: Figure[], passage: Range, cited = false) => figuresOf({ contents, figures }, passage, cited).map(({ crop }) => crop!.page + (crop!.turn ? `/${crop!.turn}` : ''));

test('a highlight has the figure when it has any part of the caption', () => {
  const figures = [figure(range(1, 40, 60))];
  expect([range(1, 59, 80), range(1, 0, 41), range(1, 45, 50), range(1, 0, 40), range(1, 60, 90), range(2, 40, 60)].map((r) => of(figures, r).length)).toEqual([1, 1, 1, 0, 0, 0]);
  expect(of([figure(range(2, 0, 20))], range(1, 90, 5, 2))).toEqual(['2']); // it goes on in the next page
});

test('a citation, only when half of its passage is the caption', () => {
  const figures = [figure(range(1, 40, 60))];
  expect([range(1, 45, 65), range(1, 50, 70), range(1, 51, 71), range(1, 0, 100)].map((r) => of(figures, r, true).length)).toEqual([1, 1, 0, 0]);
  // Two captions together are half of it, also when the user took the figure of one off.
  const two = [figure(range(1, 0, 20)), figure(range(1, 20, 40), { box: undefined, mine: true })];
  expect(of(two, range(1, 0, 70), true)).toEqual(['1']);
  expect(of([two[0]], range(1, 0, 70), true)).toEqual([]);
});

test('what the user drew: many parts, one taken off, and a passage that is no caption', () => {
  expect(of([figure(range(1, 40, 60), { mine: true }), figure(range(1, 40, 60), { mine: true, page: 2, turn: -1 })], range(1, 45, 50))).toEqual(['1', '2/-1']);
  expect(of([figure(range(1, 40, 60), { mine: true, box: undefined })], range(1, 45, 50))).toEqual([]);
  // It has to be mostly that passage, on both sides.
  const alone = [figure(range(1, 40, 60), { mine: true, alone: true })];
  expect([range(1, 41, 60), range(1, 45, 50), range(1, 20, 90)].map((r) => of(alone, r).length)).toEqual([1, 0, 0]);
  expect(of(alone, range(1, 41, 60), true).length).toBe(1);
});

test('in an EPUB they are the pictures of the chapter, by their captions', () => {
  const picture = (at: number, caption?: [number, number]) => ({ at, width: 30, height: 20, type: 'image/png', data: [0, 1, false], caption }) as never;
  const book = { contents: [contents[0], { ...contents[1], pictures: [picture(0, [0, 30]), picture(0, [0, 30]), picture(50)] } as Page] };
  expect(figuresOf(book, range(2, 10, 20), false).length).toBe(2);
  expect(figuresOf(book, range(2, 30, 100), false)).toEqual([]);
  expect(figuresOf(book, range(1, 0, 30), false)).toEqual([]);
});

// --------------------------------------------------------------------------- what the user says of them

const TEXT = 'Uma linha qualquer.\nFigura 1. O palco, em 1860.\nO pano de boca sobe.\nTabela 1. Atores.\n';
const words = (upright = false) => [...TEXT.matchAll(/\S+/g)].map((w, i) => (upright ? [w.index, w.index + w[0].length, 10, 500 - i * 20, 20, 518 - i * 20] : [w.index, w.index + w[0].length, i * 40, 10, i * 40 + 38, 20]));
const written = [1, 2, 3].map((page_num) => ({ page_num, text: TEXT, words: words(page_num === 2) }) as unknown as Page);
const place = (what: string, page = 1): Range => [[page, TEXT.indexOf(what)], [page, TEXT.indexOf(what) + what.length]];
const [FIGURE, TABLE] = ['Figura 1. O palco, em 1860.', 'Tabela 1. Atores.'];
const about = { book: 'b', about: { title: 'Um palco', attachment: '', size: 1 } };
const area = (page: number, x = 0) => ({ page, box: [x, 0, x + 50, 50] as [number, number, number, number] });
const said = (what: string, areas: FigureMark['areas'], at: string, more: Partial<FigureMark> = {}): FigureMark => {
  const m = { caption: place(what), text: what, ...(what === TABLE && { alone: true as const }), areas, ...more };
  return { ...about, ...m, key: figureKey(m), at: `2026-01-01T${at}:00.000Z` };
};
const FOUND: Figure = { caption: place(FIGURE), page: 1, box: [1, 2, 60, 70] };
const seen = (book: Parameters<typeof withFigures>[0], marks: FigureMark[]) => (withFigures(book, marks) ?? []).map((f) => [f.page, f.box?.[0] ?? null, !!f.mine, !!f.alone]);

test('what the user says goes over the package, by its caption, and can go back to what Cotejo finds', () => {
  const book = { contents: written, figures: [FOUND, { ...FOUND, caption: place(FIGURE, 3), page: 3 }] };
  expect(seen(book, [])).toEqual([[1, 1, false, false], [3, 1, false, false]]);
  expect(withFigures(book, [])).toBe(book.figures);
  expect(seen(book, [said(FIGURE, [area(1, 5), area(3, 6)], '10:00')])).toEqual([[1, 5, true, false], [3, 6, true, false], [3, 1, false, false]]);
  expect(seen(book, [said(FIGURE, [], '10:00')])).toEqual([[1, null, true, false], [3, 1, false, false]]);
  expect(seen(book, [said(FIGURE, null, '10:00')])).toEqual([[1, 1, false, false], [3, 1, false, false]]);
  expect(seen(book, [said(TABLE, [area(1, 5)], '10:00')]).at(-1)).toEqual([1, 5, true, true]);
  expect(seen(book, [said(TABLE, [], '10:00')]).length).toBe(2);
  // One that the user had replaced before the package was made, which has both.
  const replaced = { contents: written, figures: [{ ...FOUND, box: [9, 9, 60, 70] as const, mine: true }] as never, replaced: [FOUND] };
  expect(seen(replaced, [said(FIGURE, null, '10:00')])).toEqual([[1, 1, false, false]]);
  expect(automaticOf(replaced, place(FIGURE))).toEqual([FOUND]);
  expect(automaticOf(replaced, place(TABLE))).toEqual([]);
});

test('the caption whose figure was taken off is known, and how each is now can be said again', () => {
  const book = { contents: written, figures: [FOUND] };
  expect(framedNow(book, place(FIGURE), false)).toEqual({ caption: place(FIGURE), text: FIGURE, areas: null });
  expect(framedNow(book, place(TABLE), true)).toEqual({ caption: place(TABLE), text: TABLE, alone: true, areas: [] });
  const off = { contents: written, figures: withFigures(book, [said(FIGURE, [], '10:00')]) };
  expect(captionedBy(off, place('Figura 1.'), false)).toEqual({ shown: [], leftOut: place(FIGURE) });
  expect(framedNow(off, place(FIGURE), false).areas).toEqual([]);
  const two = { contents: written, figures: withFigures(book, [said(FIGURE, [area(1, 5), area(3, 6)], '10:00')]) };
  expect(framedNow(two, place(FIGURE), false).areas).toEqual([area(1, 5), area(3, 6)]);
});

test('a caption that is a little off in another package is found by its text, and one that is not there says nothing', () => {
  const book = { contents: written, figures: [FOUND] };
  const off = said(FIGURE, [area(1, 5)], '10:00', { caption: [[1, 3], [1, 3 + FIGURE.length]] });
  expect(seen(book, [off])).toEqual([[1, 5, true, false]]);
  expect(seen(book, [said(FIGURE, [area(1, 5)], '10:00', { text: 'Figura 9. Outra' })])).toEqual([[1, 1, false, false]]);
  // And the package answers it where the caption is now.
  const adjusted = [{ caption: place(FIGURE), text: FIGURE, at: '2026-01-01T11:00:00.000Z' }];
  expect(seen({ ...book, adjusted }, [off])).toEqual([[1, 1, false, false]]);
  expect(joinedFigures([off], [], { adjusted, contents: written })).toEqual([]);
  expect(joinedFigures([off], [], { adjusted })).toEqual([off]);
});

test('one that is read upwards is drawn as its caption is', () => {
  expect([1, 2].map((n) => turnOf(written[n - 1], [place(FIGURE)[0][1], place(FIGURE)[1][1]]))).toEqual([0, 1]);
  const downwards = { ...written[1], words: written[1].words.map(([a, b, x0, y0, x1, y1]) => [a, b, x0, 600 - y1, x1, 600 - y0]) } as Page;
  expect(turnOf(downwards, [0, TEXT.length])).toBe(-1);
  const m = said(FIGURE, [area(2), area(3)], '10:00', { caption: place(FIGURE, 2) });
  expect(withFigures({ contents: written }, [m])!.map((f) => f.turn)).toEqual([1, undefined]);
});

test('of what the devices and Cotejo say the last word counts, in whatever order it is heard', () => {
  const adjusted = [{ caption: place(TABLE), text: TABLE, at: '2026-01-01T11:00:00.000Z' }];
  const all = [said(FIGURE, [area(1, 1)], '09:00'), said(FIGURE, [], '12:00'), said(FIGURE, null, '10:00'), said(TABLE, [area(1)], '10:59'), said(TABLE, [], '11:00')];
  for (let turn = 0; turn < 60; turn++) {
    const heard = all.map((m) => ({ m, n: Math.random() })).sort((a, b) => a.n - b.n).map(({ m }) => m);
    let have: FigureMark[] = [];
    for (let i = 0; i < heard.length; i += 2) have = joinedFigures(have, heard.slice(i, i + 2), { adjusted });
    have = joinedFigures(have, heard.slice(0, turn % 5), { adjusted }); // and again
    expect(have.map((m) => [m.text, m.areas, m.theirs])).toEqual([[FIGURE, [], true]]);
  }
  const mine = [said(FIGURE, [], '12:00')];
  expect(joinedFigures(mine, [said(FIGURE, [], '12:00')], {})[0]).toBe(mine[0]);
  // What is said now is later than all of it, also with a clock that is behind.
  const now = framing(mine, { adjusted }, about, { caption: place(FIGURE), text: FIGURE, areas: null }, Date.parse('2026-01-01T08:00:00Z'));
  expect([now.at, now.key]).toEqual(['2026-01-01T12:00:00.001Z', mine[0].key]);
  expect(framing([], { adjusted }, about, { caption: place(TABLE), text: TABLE, alone: true, areas: [] }, 0).at).toBe('2026-01-01T11:00:00.001Z');
  expect([now, { ...now, areas: [{ page: 1 }] }, { ...now, caption: undefined }, null].map((m) => isFigureMark(m as never))).toEqual([true, false, false, false]);
});
