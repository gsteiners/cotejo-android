// A phone and a tablet with the same book: what is said of the citations in one is seen, changed and undone in the other, through Koofr and without the computer.
import { beforeEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Request } from '../src/requests';
import { pack } from './book';
import { enter, koofr, start } from './koofr';
import { add, address, at, b, fine, folder, go, library, meanwhile, press, settled, stored, text } from './setup';

type More = Parameters<typeof pack>[6];
const LIBRARY = [['ZOTERO01', 'Eva Luz; Rui Sá', 'A terra e a luz', 2001, 0]];
/** The browser keeps what each address has apart, as if they were two devices. */
const [TABLET, PHONE] = [() => address(), () => address().replace('localhost', '127.0.0.1')];
const panel = () => b.run<string>('document.querySelector("aside")?.innerText ?? ""');
const has = (what: string) => b.until(what, async () => (await panel()).includes(what), 20000);
const hasNot = (what: string) => b.until(`no more “${what}”`, async () => !(await panel()).includes(what), 20000);
const own = (n: number): Request[] => (Object.entries(koofr.written).filter(([name]) => name.startsWith('pedidos-'))[n]?.[1].requests ?? []);
const looked = () => b.run('document.dispatchEvent(new Event("visibilitychange"))'); // as when one comes back to it

const packed = (more: More = {}, made?: string) => writeFileSync(join(folder, 'both.stacks'), pack(12, readFileSync(join(folder, 'book.pdf')).length, [], undefined, 'ATTACH22', made, { library: LIBRARY, ...more }));
/** Takes the other device in the hand, with the book open. */
async function take(device: () => string) {
  await go(device());
  await b.until('the reader', () => b.run('!!document.querySelector("[data-book], [data-page] canvas")'));
  if (await b.run('!!document.querySelector("[data-book]")')) await press('An Invented Book');
  await settled();
}

beforeEach(async () => {
  await start();
  packed();
  await b.send('Storage.clearDataForOrigin', { origin: new URL(PHONE()).origin, storageTypes: 'all' });
  await press('Fechar');
  await library();
  await add('both.stacks');
  await enter();
  await go(PHONE());
  await library();
  await add('book.pdf', 'both.stacks');
  await enter();
});

test('what is said in the phone is seen in the tablet, which takes it back, and the phone knows', async () => {
  await take(PHONE);
  await b.tap(await at(4, 1));
  await press('Corrigir…');
  await b.run('(() => { const i = document.getElementById("titulo"); i.focus(); i.select(); })()');
  await b.send('Input.insertText', { text: 'O sal' });
  await press('Salvar');
  await has('Você corrigiu a obra citada');
  await b.until('it to leave', () => own(0).length === 1);

  await go(TABLET());
  await library();
  await b.until('the sign', async () => (await text()).includes('1 correção de outro aparelho'));
  expect(await text()).not.toContain('feita aqui');
  await b.shot('devices-library');
  await take(TABLET);
  await has('conferida em outro aparelho');
  await b.tap(await at(4, 1));
  await has('O sal, 1901');
  await has('Foi em outro aparelho.');
  await b.shot('devices-correction');
  // What is said here goes in the file of this one, with what it takes back; nothing was written over that of the phone.
  await press('Não é citação');
  await has('O Cotejo ainda vai receber.');
  await b.until('it to leave', () => own(1).length === 2);
  expect(own(0).map((r) => [r.what, !!r.withdrawn])).toEqual([['update', false]]);
  expect(own(1).map((r) => [r.what, !!r.withdrawn, r.theirs]).sort()).toEqual([['reject', false, undefined], ['update', true, undefined]]);

  await take(PHONE);
  await b.until('the phone to say it too', () => !!own(0)[0].withdrawn);
  await has('não é citação');
  // Taken back there too, nothing is said of it in any of them.
  await take(TABLET);
  await press('p. 11 · Cita');
  await press('Voltar atrás');
  await b.until('it to leave', () => own(1).length === 2 && own(1).every((r) => r.withdrawn));
  await take(PHONE);
  await hasNot('não é citação');
  expect(await panel()).not.toContain('em outro aparelho');
  expect(await panel()).toContain('A Cited Work, 1901');
  fine();
});

test('what comes while the book is open is seen at once, and undoing here does not reach it', async () => {
  await take(PHONE);
  await b.tap(await at(4, 1));
  await press('Confirmar');
  await b.until('it to leave', () => own(0).length === 1);
  await has('Você confirmou esta citação');
  // The tablet, meanwhile, says that it is none: what it would leave in Koofr.
  const [first] = own(0);
  koofr.written['pedidos-0000000f.json'] = { format: 1, requests: [{ ...first, withdrawn: true }, { ...first, id: 'OTHERS01', what: 'reject', at: '2099-01-01T00:00:00.000Z' }] } as never;
  await looked();
  await has('Você disse que não é citação');
  await has('Foi em outro aparelho.');
  await press('Desfazer a última');
  await b.until('why not', async () => (await text()).includes('Isto mudou depois em outro aparelho'));
  expect(await panel()).toContain('Você disse que não é citação');
  // It may be taken back all the same, by saying so.
  await press('Voltar atrás');
  await hasNot('Você disse que não é citação');
  await b.until('both taken back', () => own(0).length === 2 && own(0).every((r) => r.withdrawn));
  await press('Desfazer a última');
  await has('Você disse que não é citação');
  fine();
});

test('what was undone is not done again over what was said since in another device', async () => {
  await take(PHONE);
  await b.tap(await at(4, 1));
  await press('Confirmar');
  await b.until('it to leave', () => own(0).length === 1);
  const [first] = own(0);
  await press('Desfazer a última');
  await b.until('it to be taken back', () => own(0).every((r) => r.withdrawn));
  koofr.written['pedidos-0000000f.json'] = { format: 1, requests: [{ ...first, id: 'OTHERS01', what: 'reject', at: '2099-01-01T00:00:00.000Z' }] } as never;
  await looked();
  await has('Você disse que não é citação');
  await press('Refazer o que você desfez');
  await b.until('why not', async () => (await text()).includes('não dá para refazer aqui'));
  expect(await panel()).toContain('Você disse que não é citação');
  expect(await b.run('!!document.querySelector("[aria-label^=Refazer]")')).toBe(false);
  fine();
});

test('what comes while the book is being opened is seen in it', async () => {
  await take(PHONE);
  await b.tap(await at(4, 1));
  await press('Confirmar');
  await b.until('it to leave', () => own(0).length === 1);
  await press('Fechar');
  await library();
  const [first] = own(0);
  await meanwhile(async () => {
    koofr.written['pedidos-0000000f.json'] = { format: 1, requests: [{ ...first, withdrawn: true }, { ...first, id: 'OTHERS01', what: 'reject', at: '2099-01-01T00:00:00.000Z' }] } as never;
    await looked();
    await b.until('it to be kept', async () => (await stored('requests')).some((r) => r.id === 'OTHERS01'));
  });
  await b.tap(await at(4, 1));
  await has('Você disse que não é citação');
  await has('Foi em outro aparelho.');
  fine();
});

test('a citation made in one is one in both, changed in the other and gone from both; and the package has the last word', async () => {
  await take(PHONE);
  await b.drag(await at(9, 0), [await at(9, 3)], { hold: 600 });
  await press('Criar citação');
  await has('Nova citação');
  for (const [id, value] of [['autor', 'Eva Luz'], ['titulo', 'O mar']]) {
    await b.run(`(() => { const i = document.getElementById('${id}'); i.focus(); i.select(); })()`);
    await b.send('Input.insertText', { text: value });
  }
  await press('Salvar');
  await b.until('it to leave', () => own(0).length === 1);
  const { made } = own(0)[0];

  await take(TABLET);
  await has('criada em outro aparelho');
  await b.tap(await at(9, 1));
  await has('Você criou esta citação');
  await press('Corrigir…');
  await b.run('(() => { const i = document.getElementById("titulo"); i.focus(); i.select(); })()');
  await b.send('Input.insertText', { text: 'O rio' });
  await press('Salvar');
  await has('O rio');
  await b.until('it to leave', () => own(1).length === 2);
  expect(own(1).map((r) => [r.made === made, !!r.withdrawn, r.cited?.title]).sort((x, y) => Number(x[1]) - Number(y[1]))).toEqual([[true, false, 'O rio'], [true, true, 'O mar']]);

  await take(PHONE);
  await b.until('the change', async () => (await panel()).includes('O rio'), 20000);
  expect(await panel()).not.toContain('O mar');
  await b.tap(await at(9, 1));
  await press('Excluir');
  await b.until('it to go', () => own(0).length === 2 && own(0).every((r) => r.withdrawn));
  await take(TABLET);
  await hasNot('O rio');

  // The computer dealt with one, and only the phone has its package: the tablet goes on asking, and the phone does not hear it.
  await b.tap(await at(4, 1));
  await press('Confirmar');
  await b.until('it to leave', () => own(1).some((r) => r.what === 'confirm'));
  const answered = [...own(0), ...own(1)].map((r) => r.id);
  await go(PHONE());
  await b.until('the reader', () => b.run('!!document.querySelector("[data-page] canvas")'));
  await press('Fechar');
  await library();
  await b.until('that of the tablet', async () => (await text()).includes('1 correção de outro aparelho'));
  packed({ answered, cited: { 1: { review: 'confirmed' } } }, '2026-05-01T00:00:00Z');
  await add('both.stacks');
  await b.until('nothing to say', () => own(0).length === 0, 20000);
  koofr.asked.length = 0;
  await looked();
  await b.until('Koofr to be asked again', () => koofr.asked.some((a) => a.url.includes('files/list')));
  await b.until('no sign', async () => !(await text()).includes('de outro aparelho'));
  await take(PHONE);
  await b.tap(await at(4, 1));
  await has('Confirmada no Cotejo.');
  fine();
});

test('a book that was here before the reader kept what its package answered does not bring that back', async () => {
  packed({ answered: ['DONE0001'], cited: { 1: { review: 'confirmed' } } }, '2026-05-01T00:00:00Z');
  await add('both.stacks');
  await b.run(`new Promise((r) => { indexedDB.open('stacks-leitor').onsuccess = (e) => { const t = e.target.result.transaction('books', 'readwrite'); const s = t.objectStore('books'); s.getAll().onsuccess = (q) => { const { answered, ...rest } = q.target.result[0]; s.put(rest); }; t.oncomplete = () => { e.target.result.close(); r(); }; }; })`);
  const [book] = await b.run<string[]>(`new Promise((r) => { indexedDB.open('stacks-leitor').onsuccess = (e) => { e.target.result.transaction('books').objectStore('books').getAllKeys().onsuccess = (q) => { e.target.result.close(); r(q.target.result); }; }; })`);
  const of = (page: number, review: string) => [{ origins: [{ page, pos: 0, note: '1', raw: '' }], page, printed: '', cited: { author: 'Someone', title: 'A Cited Work', year: 1901, kind: 'work', key: '', work: 1 }, review, quote: '', n: 0 }];
  const about = { title: 'An Invented Book', attachment: 'ATTACH22', size: 1 };
  koofr.written['pedidos-0000000f.json'] = { format: 1, requests: [
    { id: 'DONE0001', book, at: '2026-04-01T00:00:00.000Z', about, what: 'reject', of: of(1, '') },
    { id: 'NEXT0001', book, at: '2026-04-02T00:00:00.000Z', about, what: 'reject', of: of(2, '') },
    { id: 'ODD00001', book, at: '2026-04-02T00:00:00.000Z', about, what: 'dance', of: [] },
    { id: 'AWAY0001', book: 'another', at: '2026-04-02T00:00:00.000Z', about, what: 'reject', of: of(2, '') },
  ] } as never;
  await looked();
  await b.until('only the other', async () => (await text()).includes('1 correção de outro aparelho'), 20000);
  await take(PHONE);
  await has('Uma correção feita em outro aparelho não aparece aqui'); // its citation is none of this package
  // A file that is not whole is left for later.
  koofr.written['pedidos-0000000f.json'] = { format: 9 } as never;
  await looked();
  await has('Uma correção feita em outro aparelho não aparece aqui');
  fine();
});
