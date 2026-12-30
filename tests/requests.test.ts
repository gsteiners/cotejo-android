import { expect, test } from 'bun:test';
import { Listed, Making, Name, Request, Wish, apart, backTo, besideNote, changedSince, doubtful, isOpen, joined, make as made, makingOf, namesOf, noteOf, searcher, wish, wishes, withRequests } from '../src/requests';
import type { Citation, Note } from '../src/types';

let last = 0;
const id = () => `R${++last}`;
const about = { book: 'b', about: { title: 'Um livro', attachment: 'ATTACH22', size: 9 } };
const make = (n: number, more: Partial<Citation> = {}): Citation => ({
  id: n, page_num: n, printed_page: String(n + 10), cited_work_id: null, cited_author_name: 'Ana Prado', cited_title: 'A luz', cited_year: 1990, cited_zotero_key: '', cited_kind: 'work', confidence: 'low', review: '',
  quote_passage: 'Um trecho', origins: [{ page: n, pos: 5, note: String(n), raw: 'Prado, A luz' }], ...more,
}) as Citation;
const ALL = [1, 2, 3, 4].map((n) => make(n));
const names = namesOf(ALL);
const name = (...ids: number[]): Name[] => ids.map((n) => names.get(n)!);
const over = (requests: Request[], citations = ALL) => withRequests(citations, namesOf(citations), requests);
const OTHER: Wish = { what: 'update', cited: { author: 'Eva Luz', title: 'A terra', year: 2001, kind: 'work', key: 'ZOTERO01', work: 7 } };

test('what the user said goes over the package, and only the last word on each citation counts', () => {
  let r = wish([], about, name(1), { what: 'confirm' }, id);
  r = wish(r, about, name(2), { what: 'reject' }, id);
  r = wish(r, about, name(3, 4), OTHER, id);
  expect(over(r).citations.map((c) => [c.review, !!c.gone, c.cited_title, c.cited_work_id])).toEqual([['confirmed', false, 'A luz', null], ['', true, 'A luz', null], ['corrected', false, 'A terra', 7], ['corrected', false, 'A terra', 7]]);
  expect(over(r).citations.some(doubtful)).toBe(false);
  r = wish(r, about, name(1), { what: 'reject' }, id);
  expect(r.map((x) => [x.what, x.of.length])).toEqual([['reject', 1], ['update', 2], ['reject', 1]]);
  // One of many leaves the others as they were.
  r = wish(r, about, name(4), null, id);
  expect(over(r).citations.map((c) => c.request?.what)).toEqual(['reject', 'reject', 'update', undefined]);
  expect(over([]).citations).toEqual(ALL);
});

test('what may have reached the computer is withdrawn, and does not vanish', () => {
  const sent = wish([], about, name(1, 2), OTHER, id).map((r) => ({ ...r, sent: true }));
  const r = wish(sent, about, name(1), { what: 'confirm' }, id);
  expect(r.map((x) => [x.what, x.of.length, !!x.withdrawn, !!x.sent])).toEqual([['update', 2, true, true], ['update', 1, false, false], ['confirm', 1, false, false]]);
  expect(new Set(r.map((x) => x.id)).size).toBe(3);
  expect(over(r).citations.map((c) => c.request?.what)).toEqual(['confirm', 'update', undefined, undefined]);
  // What was withdrawn is not withdrawn again.
  expect(wish(r, about, name(1, 2), null, id)).toEqual([r[0]]);
});

test('what is said of the passage and what is said of the work leave each other alone', () => {
  const moved: Wish = { what: 'resize', passage: { start: [1, 0], end: [2, 9], text: 'Outro trecho', was: 'Um trecho', printed: '12' } };
  const both = wish(wish([], about, name(1), moved, id), about, name(1, 2), OTHER, id);
  expect(over(both).citations[0]).toMatchObject({ cited_title: 'A terra', quote_passage: 'Outro trecho', start_page: 1, end_page: 2, printed_page: '12', review: 'corrected' });
  expect(over(wish(both, about, name(1, 2), null, id)).citations[0]).toMatchObject({ cited_title: 'A luz', quote_passage: 'Outro trecho' });
  expect(over(wish(both, about, name(1), null, id, 'passage')).citations[0]).toMatchObject({ cited_title: 'A terra', quote_passage: 'Um trecho' });
  // A passage alone leaves the work to be confirmed.
  const [c] = over(wish([], about, name(1), moved, id)).citations;
  expect([isOpen(c), doubtful(c), isOpen(over(both).citations[0])]).toEqual([true, false, false]);
  // The next package has the passage, and the citation reviewed for it: what was said of the work is still of it.
  expect(over(wish([], about, name(1), { what: 'reject' }, id), [make(1, { review: 'corrected', quote_passage: 'Outro trecho' })])).toMatchObject({ citations: [{ gone: true }], lost: 0 });
  const before = wishes(both, name(1), 'passage');
  expect(over(backTo(wish(both, about, name(1), null, id, 'passage'), about, before, id)).citations[0].quote_passage).toBe('Outro trecho');
});

test('a note is corrected for all the citations it has, apart from the rest, and only while it is what was seen', () => {
  const note = (id: number, number: string, text: string, start_page = 1) => ({ id, number, text, start_page, start_pos: id }) as Note;
  const notes = [note(11, '4', 'Correio do Palco,'), note(12, '1', 'January 1962, em Hale'), note(13, '5', 'Luz, A terra', 2)];
  const cut = [1, 2, 3].map((n) => make(n, { note_id: n < 3 ? 12 : 13, note_text: n < 3 ? '[1] January 1962, em Hale' : '[5] Luz, A terra' }));
  const names = namesOf(cut);
  const said = (requests: Request[], citations = cut) => withRequests(citations, namesOf(citations), requests, notes);
  const join: Wish = { what: 'note', note: { join: 'before', was: '[1] January 1962, em Hale' } };
  const r = wish(wish([], about, [names.get(1)!], { what: 'reject' }, id), about, [names.get(1)!], join, id);
  expect(said(r).citations.map((c) => [c.note_text, !!c.gone, !!c.renoted, isOpen(c)])).toEqual([['[4] Correio do Palco, 1 January 1962, em Hale', true, true, false], ['[4] Correio do Palco, 1 January 1962, em Hale', false, true, true], ['[5] Luz, A terra', false, false, true]]);
  const typed = wish(r, about, [names.get(1)!], { what: 'note', note: { number: '4', text: 'O que é', was: '[1] January 1962, em Hale' } }, id);
  expect([typed.length, said(typed).citations[1].note_text]).toEqual([2, '[4] O que é']);
  expect(said(wish(typed, about, [names.get(1)!], null, id, 'note')).citations[1].note_text).toBe(cut[1].note_text);
  expect(changedSince(typed, wishes(r, [names.get(1)!], 'note'))).toBe(true);
  expect(said(backTo(typed, about, wishes(r, [names.get(1)!], 'note'), id)).citations[1].note_text).toContain('Correio');
  // In a package that has it already, or where the note is another.
  expect(said(r, cut.map((c) => ({ ...c, note_text: '[4] Outra' })))).toMatchObject({ citations: [{ note_text: '[4] Outra' }, {}, {}], lost: 1 });
  expect([besideNote(notes, notes[0], 'before'), besideNote(notes, notes[0], 'after'), besideNote(notes, notes[2], 'after')]).toEqual([false, true, false]);
  expect(apart(r)).toEqual({ requests: [r[0]], renoted: [r[1]] });
  expect(apart([r[0]])).toEqual({ requests: [r[0]] });
});

test('a citation made here is one more, and each change of it is a request in place of the last', () => {
  const luz: Making = { cited: OTHER.cited!, passage: { start: [1, 4], end: [2, 9], text: 'Outro trecho', was: '', printed: '12' } };
  const note = (id: number, marker_page: number, marker_start: number) => ({ id, number: String(id), text: 'Luz, A terra', marker_page, marker_start }) as Note;
  const notes = [note(1, 1, 3), note(2, 1, 4), note(3, 2, 12), note(4, 2, 13), note(5, 0, 0)];
  expect([noteOf(notes, [[1, 4], [2, 9]])?.id, noteOf(notes, [[1, 4], [1, 9]])?.id, noteOf(notes, [[3, 0], [3, 9]])]).toEqual([3, 2, null]);
  let r = made(wish([], about, name(1), { what: 'confirm' }, id), about, -5, luz, id);
  expect(r[1]).toMatchObject({ what: 'create', of: [], made: -5, ...luz });
  const all = withRequests(ALL, names, r, notes);
  expect([all.lost, all.citations.length, all.citations[0].review]).toEqual([0, 5, 'confirmed']);
  expect(all.citations[4]).toMatchObject({ id: -5, made: -5, cited_title: 'A terra', cited_work_id: 7, quote_passage: 'Outro trecho', start_page: 1, end_pos: 9, page_num: 2, printed_page: '12', review: 'created', note_id: 3 });
  expect([isOpen(all.citations[4]), doubtful(all.citations[4])]).toEqual([false, false]);
  // While nobody may have it, it is only replaced; after that, what it was is taken back.
  r = made(r, about, -5, { ...luz, cited: { ...luz.cited, title: 'O sal' } }, id);
  expect(r.map((x) => [x.what, x.cited?.title])).toEqual([['confirm', undefined], ['create', 'O sal']]);
  r = made(r.map((x) => ({ ...x, sent: true })), about, -5, luz, id);
  expect(r.map((x) => [x.what, x.cited?.title, !!x.withdrawn])).toEqual([['confirm', undefined, false], ['create', 'O sal', true], ['create', 'A terra', false]]);
  expect(over(r).citations.length).toBe(5);
  expect(over(made(r, about, -5, null, id)).citations.length).toBe(4);
  // What is said of the others leaves it alone.
  expect(over(wish(r, about, name(1, 2), { what: 'reject' }, id)).citations.length).toBe(5);
});

test('undoing puts back what was wanted of each one', () => {
  const first = wish(wish([], about, name(1), { what: 'confirm' }, id), about, name(2, 3), { what: 'reject' }, id);
  const before = wishes(first, name(1, 2, 3, 4));
  const after = wish(first, about, name(1, 2, 3, 4), OTHER, id);
  expect(over(after).citations.every((c) => c.cited_title === 'A terra')).toBe(true);
  expect(over(backTo(after, about, before, id)).citations.map((c) => c.request?.what)).toEqual(['confirm', 'reject', 'reject', undefined]);
});

test('a citation is known in another package, whatever its number, and one that changed is not', () => {
  const r = wish(wish([], about, name(1), { what: 'reject' }, id), about, name(2), { what: 'confirm' }, id);
  const again = [make(2, { id: 91, origins: [{ page: 2, pos: 80, note: '2', raw: 'Prado, A luz' }] }), make(1, { id: 92, cited_title: 'A luz alta' })];
  expect(over(r, again)).toMatchObject({ citations: [{ id: 91, review: 'confirmed' }, { id: 92, cited_title: 'A luz alta' }], lost: 1 });
  // Two that are the same in everything are still two, and one without an origin cannot be named.
  const twins = [make(1), make(1, { id: 2 }), make(3, { origins: undefined })];
  const own = namesOf(twins);
  expect([...own.keys()]).toEqual([1, 2]);
  expect(withRequests(twins, own, wish([], about, [own.get(2)!], { what: 'reject' }, id)).citations.map((c) => !!c.gone)).toEqual([false, true, false]);
});

test('the work is found among those of Cotejo, of this book and of Zotero', () => {
  const library: Listed[] = [['KEY1', 'David Hale', 'Songs on Stage', 1998, 4], ['KEY2', 'Júlia Hale; Rui Sá', 'Canções no palco', 2003, 0]];
  const search = searcher([make(1, { cited_author_name: 'Carla Nunes', cited_title: 'Livro 3 da luz', cited_year: 1983, confidence: 'high' }), make(2, { cited_title: 'Lixo da luz' })], library);
  const found = (q: string) => search(q).map((o) => [o.cited.title, o.source]);
  expect(found('hale songs')[0]).toEqual(['Songs on Stage', 'acervo']);
  expect(found('CANCOES')).toEqual([['Canções no palco', 'zotero']]);
  expect(found('livro nunes 1983')[0]).toEqual(['Livro 3 da luz', 'obra']);
  expect(found('lixo')).toEqual([]); // what is doubtful is not offered
  expect([found('zz'), found('xadrez')]).toEqual([[], []]);
});

/** As it is in the file that a device leaves in Koofr: only what is its own to say. */
const leftBy = (requests: Request[]) => requests.filter((r) => !r.theirs).map((r) => ({ ...r, sent: true }));
const time = (n: number) => new Date(Date.UTC(2026, 0, 1, 0, 0, n)).toISOString();

test('what is said in one device is seen in the other, which may change it or take it back', () => {
  let phone = wish([], about, name(1), { what: 'reject' }, id, 'work', time(1));
  let tablet = joined([], leftBy(phone));
  expect([over(tablet).citations[0].gone, tablet[0].theirs, leftBy(tablet)]).toEqual([true, true, []]);
  expect(joined(tablet, leftBy(phone))).toEqual(tablet);
  // The tablet says something else: the phone learns that its own is no more, and what there is now.
  phone = leftBy(phone);
  tablet = wish(tablet, about, name(1), OTHER, id, 'work', time(2));
  expect(leftBy(tablet).map((r) => [r.what, !!r.withdrawn])).toEqual([['reject', true], ['update', false]]);
  phone = joined(phone, leftBy(tablet));
  expect([over(phone).citations[0].cited_title, over(phone).citations[0].gone, phone.map((r) => [!!r.withdrawn, !!r.theirs])]).toEqual(['A terra', undefined, [[true, false], [false, true]]]);
  // One taken back does not come back from a file that has not heard of it, and one that is not asked there any more was answered, but not here yet.
  expect(over(joined(phone, [{ ...phone[0], withdrawn: false }])).citations[0].cited_title).toBe('A terra');
  expect(over(joined(tablet, [])).citations[0].cited_title).toBe('A terra');
  // What Cotejo has done is in the package, whoever still asks for it.
  expect(joined(phone, leftBy(tablet), phone.map((r) => r.id))).toEqual([]);
  expect(joined([], leftBy(tablet), tablet.map((r) => r.id))).toEqual([]);
});

test('of two things said of a citation in two devices, the last is seen, and undoing does not reach what came later', () => {
  const [phone, tablet] = [wish([], about, name(1, 2), OTHER, id, 'work', time(1)), wish([], about, name(2), { what: 'reject' }, id, 'work', time(2))];
  for (const all of [joined(phone, leftBy(tablet)), joined(tablet, leftBy(phone))]) {
    expect(over(all).citations.map((c) => c.request?.what)).toEqual(['update', 'reject', undefined, undefined]);
    expect(over(all)).toMatchObject({ lost: 0, late: 0 });
    // Taking back the one that is seen takes back both, or the other would come up from under it.
    expect(over(wish(all, about, name(2), null, id)).citations.map((c) => c.request?.what)).toEqual(['update', undefined, undefined, undefined]);
  }
  const after = wishes(phone, name(1, 2));
  expect([changedSince(phone, after), changedSince(joined(phone, leftBy(tablet)), after)]).toEqual([false, true]);
});

test('a citation made in one device and changed in two at once is still one', () => {
  const making = (title: string): Making => ({ cited: { ...OTHER.cited!, title }, passage: { start: [1, 4], end: [2, 9], text: 'Outro trecho', was: '', printed: '12' } });
  const first = leftBy(made([], about, -5, making('A terra'), id, time(1)));
  const phone = made(first, about, -5, making('O sal'), id, time(2));
  const tablet = made(joined([], first), about, -5, making('O mar'), id, time(3));
  const [a, b] = [joined(phone, leftBy(tablet)), joined(tablet, leftBy(phone))];
  for (const all of [a, b]) {
    expect(over(all).citations.slice(4).map((c) => c.cited_title)).toEqual(['O mar']);
    expect(makingOf(all, -5)?.cited.title).toBe('O mar');
    expect(leftBy(all).filter((r) => r.withdrawn).length).toBe(2); // the first, and the one that lost: any of them may say it
  }
  expect(over(joined(a, leftBy(made(b.map((r) => ({ ...r, sent: true })), about, -5, null, id, time(4))))).citations.length).toBe(4);
});

test('what is of another package is not put in the wrong place', () => {
  const passage = { start: [1, 0], end: [2, 9], text: 'Outro trecho', was: 'Um trecho', printed: '12' } as Making['passage'];
  let there = wish([], about, name(1), { what: 'resize', passage }, id);
  there = made(there, about, -5, { cited: OTHER.cited!, passage }, id);
  there = wish(there, about, name(2), { what: 'confirm' }, id);
  const here = joined([], leftBy(there));
  const citations = [ALL[0], make(2, { cited_title: 'A luz alta' })];
  const own = namesOf(citations);
  expect(withRequests(citations, own, here, [], () => false)).toEqual({ citations, lost: 0, late: 3 });
  expect(withRequests(citations, own, here, [], () => true)).toMatchObject({ citations: [{ quote_passage: 'Outro trecho' }, {}, { made: -5 }], lost: 0, late: 1 });
  expect(withRequests(citations, own, there, [], () => false).citations.length).toBe(3); // ours are where we put them
});

test('devices that hear of each other at any time end with the same', () => {
  let seed = 7;
  const chance = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  for (let run = 0; run < 300; run++) {
    const devices: Request[][] = [[], [], []];
    const files: Request[][] = [[], [], []];
    const answered: string[][] = [[], [], []];
    let done: string[] = [];
    const goes = (d: number) => {
      devices[d] = devices[d].map((r) => (r.theirs ? r : { ...r, sent: true }));
      files[d] = leftBy(devices[d]);
      devices[d] = joined(devices[d], files.flatMap((f, i) => (i === d ? [] : f)), answered[d]);
      files[d] = leftBy(devices[d]);
    };
    for (let n = 1; n < 30; n++) {
      const d = chance(3);
      const what = chance(8);
      const of = name(...[1, 2, 3, 4].filter(() => chance(2)));
      if (what < 3 && of.length) devices[d] = wish(devices[d], about, of, [{ what: 'confirm' }, { what: 'reject' }, OTHER, null][chance(4)] as Wish | null, id, 'work', time(n));
      else if (what === 3) devices[d] = made(devices[d], about, -1 - chance(2), chance(3) ? { cited: { ...OTHER.cited!, title: `T${n}` }, passage: { start: [1, 0], end: [1, 9], text: 'x', was: '', printed: '' } } : null, id, time(n));
      else if (what === 4 && !chance(4)) done = [...new Set([...done, ...files.flat().map((r) => r.id)])]; // the computer deals with all there is
      else if (what === 5) { answered[d] = done; devices[d] = devices[d].filter((r) => !done.includes(r.id)); } // a new package
      else goes(d);
    }
    answered.fill(done);
    for (let turn = 0; turn < 3; turn++) for (let d = 0; d < 3; d++) goes(d);
    const seen = devices.map((r) => { const { citations } = over(r); return citations.map((c) => [c.id, c.request?.id, c.cited_title, !!c.gone]); });
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
    // What the computer is asked, by all the files, is what is seen: the same request in two files counts once, and taken back in one of them is taken back.
    const back = new Set(files.flat().filter((r) => r.withdrawn).map((r) => r.id));
    const asked = new Set(files.flat().filter((r) => !back.has(r.id) && !done.includes(r.id)).map((r) => r.id));
    expect([...asked].sort()).toEqual(devices[0].filter((r) => !r.withdrawn).map((r) => r.id).sort());
    expect(seen[0].filter(([n]) => (n as number) < 0).length).toBe(new Set(devices[0].filter((r) => r.made && !r.withdrawn).map((r) => r.made)).size);
  }
});
