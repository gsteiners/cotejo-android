// Of whom each figure is, without a browser. The rules are those of `figures.of` of Cotejo, and were compared with it over real books.
import { expect, test } from 'bun:test';
import type { Page } from '../src/book';
import { Figure, figuresOf } from '../src/figures';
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
