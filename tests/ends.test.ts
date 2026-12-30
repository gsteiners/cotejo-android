// What a note becomes when its ends are dragged: the rules that Cotejo follows when it is told.
import { expect, test } from 'bun:test';
import type { Page } from '../src/book';
import { corrected, endsOf, partsBetween, sameEnds, stretched, withNotes } from '../src/ends';
import type { Said } from '../src/requests';
import type { Range } from '../src/text';
import type { Note } from '../src/types';

/** Two pages with notes at their feet: the third goes on in the second page. */
const BODY = 'The play opened in the spring.\n';
const FEET = ['1 Prado, O arco.\n2 Luz, A cena, p. 1 – 3.\n3 Correio do Palco,', '4 de maio.\n5 Reis, O ponto, 1954 e 1960.'];
const text = FEET.map((f) => BODY + f);
const place = (num: number, what: string, end = false): [number, number] => { const at = text[num - 1].indexOf(what); expect(at).toBeGreaterThanOrEqual(0); return [num, at + (end ? what.length : 0)]; };
const range = (num: number, what: string, to = num, last = what): Range => [place(num, what), place(to, last, true)];
const note = (id: number, number: string, words: string, ...parts: Range[]) => ({ id, number, text: words, start_page: parts[0][0][0], start_pos: parts[0][0][1], marker_page: 0, parts }) as Note;
const notes = [
  note(1, '1', 'Prado, O arco.', range(1, 'Prado, O arco.')),
  note(2, '2', 'Luz, A cena, p. 1–3.', range(1, 'Luz, A cena, p. 1 – 3.')),
  note(3, '3', 'Correio do Palco, 4 de maio.', range(1, 'Correio do Palco,'), range(2, '4 de maio.')),
  note(5, '5', 'Reis, O ponto, 1954 e 1960.', range(2, 'Reis, O ponto, 1954 e 1960.')),
];
const pages = text.map((t, i) => ({ page_num: i + 1, text: t, notes: notes.filter((n) => n.parts.some(([a]) => a[0] === i + 1)), layout: { body: [0, t.length], holes: [[BODY.length, t.length]] } })) as unknown as Page[];

test('the ends of a note are those of its parts, and the text between them is not of it', () => {
  expect(endsOf(notes[2])).toEqual([place(1, 'Correio'), place(2, 'maio.', true)]);
  expect(partsBetween(pages, notes[2], endsOf(notes[2])!)).toEqual(notes[2].parts);
  expect(stretched(pages, notes, notes[2], endsOf(notes[2])!)).toMatchObject({ number: null, text: 'Correio do Palco, 4 de maio.' });
  // From the foot of a page to that of the next.
  const over = stretched(pages, notes, notes[1], [endsOf(notes[1])![0], place(2, 'maio.', true)])!;
  expect(over.text).toBe('Luz, A cena, p. 1–3. 3 Correio do Palco, 4 de maio.');
  expect(over.text).not.toContain('spring');
  // Only one end moved: the other part stays as it was.
  expect(partsBetween(pages, notes[2], [place(1, 'do Palco'), endsOf(notes[2])![1]])).toEqual([range(1, 'do Palco,'), notes[2].parts[1]]);
});

test('a number that is taken with the note is its number, and a year is not', () => {
  expect(stretched(pages, notes, notes[1], range(1, '3 Correio do Palco,'))).toMatchObject({ number: '3', text: 'Correio do Palco,', start: place(1, 'Correio') });
  expect(stretched(pages, notes, notes[1], range(1, 'Correio do Palco,'))).toMatchObject({ number: '3' }); // where another one begins
  expect(stretched(pages, notes, notes[1], range(1, 'A cena, p. 1 – 3.'))).toMatchObject({ number: null, text: 'A cena, p. 1–3.' });
  expect(stretched(pages, notes, notes[3], range(2, '1954 e 1960.'))).toMatchObject({ number: null, text: '1954 e 1960.' });
  expect(stretched(pages, notes, notes[0], [place(1, '.\n2'), place(1, '.\n2', false)])).toBeNull();
  expect(stretched(pages, notes, notes[0], [place(1, '.\n2'), [1, place(1, '.\n2')[1] + 1]])).toBeNull(); // only a full stop
});

test('what was said of a note is in the list and on the pages, and only there', () => {
  const said = (renoted: object, id = 1) => [{ id: 9, note_id: id, renoted: { note: { was: '', ...renoted }, of: [] } }] as unknown as Said[];
  expect(corrected(pages, notes, [])).toBe(notes);
  expect(withNotes(pages, notes, notes)).toBe(pages);
  const [start, end] = range(1, 'Prado, O arco.\n2 Luz,');
  const now = corrected(pages, notes, said({ number: '1', text: 'Prado, O arco. 2 Luz,', start, end }));
  expect(now[0].text).toBe('Prado, O arco. 2 Luz,');
  expect(sameEnds(endsOf(now[0]), [start, end])).toBe(true);
  expect(now.slice(1)).toEqual(notes.slice(1));
  const shown = withNotes(pages, notes, now);
  expect(shown[0].notes[0]).toBe(now[0]);
  expect(shown[1]).toBe(pages[1]);
  // From a device whose package had another text: what it says is shown, where the note was.
  const other = corrected(pages, notes, said({ number: '1', text: 'Outra coisa', start, end }))[0];
  expect([other.text, other.parts]).toEqual(['Outra coisa', notes[0].parts]);
  // From one that does not say where.
  expect(corrected(pages, notes, said({ number: '7', text: 'O arco' }))[0]).toMatchObject({ number: '7', text: 'O arco', parts: notes[0].parts });
});
