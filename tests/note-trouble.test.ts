// The reading note when something goes wrong: an answer that is lost, another note that was not known of, what the editor does not know, and what Zotero refuses.
import { beforeEach, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { wait } from './browser';
import { TAG, notes, written, plain, status, say, show, syncing, start, mine, reading } from './notes';
import { add, address, agree, at, b, fine, folder, go, library, press, text } from './setup';
import { addPack, connectTo, open, panel, read, unanswered, zotero } from './zotero';

beforeEach(async () => {
  await open();
  await press('Fechar');
  await library();
});

test('an answer that is lost or late makes no second note, and what was written meanwhile goes after it', async () => {
  await reading();
  await start();
  await say('Primeiro');
  const lost = unanswered('lost');
  await syncing();
  await lost.arrived();
  expect(mine().length).toBe(1);
  await syncing();
  expect(mine().length).toBe(1);
  await b.until('it to be known', async () => (await status()) === 'Guardada no Zotero.');
  await say(' segundo');
  const late = unanswered('late');
  await panel();
  await press('Sincronizar agora');
  await late.arrived();
  await show();
  await say(' terceiro');
  late.go();
  await wait(500);
  await syncing();
  expect(mine().length).toBe(1);
  expect(mine()[0].note).toContain('<p>Primeiro segundo terceiro</p>');
  fine();
});

test('without having read the notes it warns that there may be another, and two are both kept', async () => {
  await addPack([[1, 6, 0, 3]]);
  await read();
  await press('Notas');
  await press('Escrever a nota de leitura');
  expect(await agree(false)).toContain('Ainda não perguntei ao Zotero');
  expect(await written()).toBe('');
  await press('Escrever a nota de leitura');
  await agree();
  await b.until('the editor', () => b.run('!!document.querySelector("#nota-de-leitura")'));
  await say('Sem conta');
  expect(await status()).toContain('quando você conectar');
  zotero.note('READ2222', { note: '<p>A primeira</p>', tags: TAG });
  await panel();
  await connectTo();
  await syncing();
  expect(mine().length).toBe(2);
  expect(await notes()).toContain('mais de uma nota de leitura');
  await press('Fechar');
  await library();
  await read();
  await show();
  await b.until('the first one', async () => (await plain()) === 'A primeira');
  expect(await b.run<string>('document.querySelector("[data-notes] details summary").firstChild.data')).toBe('An Invented Book');
  fine();
});

test('a note with a table is only shown, one that Zotero refuses says why, and the safety copy has what was not sent', async () => {
  zotero.note('READ2222', { note: '<p>Um</p><table><tbody><tr><td>célula</td></tr></tbody></table>', tags: TAG });
  await reading();
  expect(await notes()).toContain('célula');
  expect(await written()).toBe('');
  zotero.note('READ2222', { note: '<p>Um</p>' });
  await syncing();
  await b.until('the editor', () => b.run('!!document.querySelector("#nota-de-leitura")'));
  zotero.cleans = () => { throw new Error('refused'); };
  const answer = zotero.answer.bind(zotero);
  zotero.answer = (method, url, headers, body) => (method === 'POST' ? { status: 200, headers: {}, body: { failed: { 0: { code: 400, message: 'Nota recusada' } } } } : answer(method, url, headers, body));
  await say(' e não foi');
  await syncing();
  expect(await notes()).toContain('A nota não foi ao Zotero: Nota recusada');
  expect(await plain()).toBe('Um e não foi');
  // The copy goes to another device, that has nothing.
  await press('Fechar');
  await library();
  const copy = await b.run<{ notes: unknown[] }>(`(async () => { const db = await new Promise((r) => { const q = indexedDB.open('stacks-leitor'); q.onsuccess = () => r(q.result); }); const notes = await new Promise((r) => { const q = db.transaction('written').objectStore('written').getAll(); q.onsuccess = () => r(q.result); }); db.close(); return { program: 'stacks-leitor', format: 1, at: new Date().toISOString(), books: [], changes: [], notes }; })()`);
  expect(copy.notes.length).toBe(1);
  writeFileSync(join(folder, 'copia.json'), JSON.stringify(copy));
  await go('about:blank');
  await b.send('Storage.clearDataForOrigin', { origin: new URL(address()).origin, storageTypes: 'all' });
  await go(address());
  await library();
  expect(readFileSync(join(folder, 'copia.json'), 'utf8')).toContain('e não foi');
  await add('copia.json');
  expect(await text()).toContain('1 destaque, código, correção, nota ou quadro recuperado');
  await add('book.pdf', 'zotero.stacks');
  await read();
  await show();
  await b.until('the note', async () => (await plain()) === 'Um e não foi');
  fine();
});
