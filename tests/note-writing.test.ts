// The reading note: made here, kept in the device, sent to Zotero, and what is asked when it changed on both sides.
import { beforeEach, expect, test } from 'bun:test';
import { wait } from './browser';
import { TAG, notes, written, plain, status, say, show, syncing, start, mine, reading } from './notes';
import { at, b, fine, library, press, text } from './setup';
import { ATTACHMENT, WORK, arrives, inTheComputer, open, panel, read, syncNow, zotero } from './zotero';

beforeEach(async () => {
  await open();
  await press('Fechar');
  await library();
});

test('a note begun here goes to Zotero with its tag, and comes back with what changed there', async () => {
  zotero.note('NOTE2222', { note: '<p>Anterior, do usuário</p>' });
  const before = JSON.stringify(zotero.noteOf('NOTE2222'));
  await reading();
  await start();
  expect(zotero.posts()).toEqual([]); // nothing was written yet
  await say('O palco vazio');
  expect(await plain()).toMatch(/^An Invented Book\s+O palco vazio$/);
  expect(await status()).toContain('quando você parar de escrever');
  await press('Negrito');
  await say(' é forte');
  await b.shot('note-writing');
  expect(await b.run('document.querySelector("header").innerText.includes("Zotero · 1")')).toBe(true);
  await arrives('the note, a while after the last letter', () => mine().length);
  expect(mine()[0]).toMatchObject({ itemType: 'note', parentItem: WORK, tags: TAG, note: '<div data-schema-version="9"><h1>An Invented Book</h1>\n<p>O palco vazio<strong> é forte</strong></p></div>' });
  await b.until('it to be said', async () => (await status()) === 'Guardada no Zotero.');
  // In the computer it is written again in another way, and then goes on.
  const { key } = mine()[0];
  zotero.note(key, { note: '<div class="zotero-note znv1"><div data-schema-version="9"><h1>An Invented Book</h1><p>O palco vazio<b> é forte</b></p><p>Do Cotejo</p></div></div>' });
  await syncing();
  await b.until('what came', async () => (await plain()).includes('Do Cotejo'));
  const posts = zotero.posts().length;
  await say(', e daqui');
  await syncing();
  expect(zotero.posts().length).toBe(posts + 1);
  expect(zotero.posts().at(-1)!.body).toEqual([{ key, version: expect.any(Number), note: expect.stringContaining('<p>Do Cotejo, e daqui</p>') }]);
  expect(mine().length).toBe(1);
  expect(JSON.stringify(zotero.noteOf('NOTE2222'))).toBe(before);
  // It is the same after closing.
  await press('Fechar');
  await library();
  await read();
  await show();
  await b.until('the note', async () => (await plain()).endsWith('Do Cotejo, e daqui'));
  fine();
});

test('a passage goes to the note with its reference and its link, highlighted first, and both are taken back at once', async () => {
  inTheComputer('MARK0002', [1, 6, 0, 3]);
  await reading();
  await start();
  await say('Começo');
  await b.drag(await at(8, 0), [await at(8, 3)], { hold: 600 });
  await press('Levar para a nota');
  await b.until('it to be said', async () => (await text()).includes('Destacado e levado para a nota'));
  await press('Ver a nota');
  await b.until('the quotation', async () => (await written()).includes('blockquote'));
  await wait(700);
  await panel();
  await syncNow();
  const made = [...zotero.items.values()].find((i) => i.key !== 'MARK0002')!;
  expect(made.annotationText).toBe('Line 8 is here');
  const quote = `<blockquote><p>“Line 8 is here” <a href="zotero://open-pdf/library/items/${ATTACHMENT}?page=1&amp;annotation=${made.key}">(Nobody, 2000, p. 11)</a></p></blockquote>`;
  expect(mine()[0].note).toContain(`<p>Começo</p>\n${quote}`);
  // One that is there already goes too, after what was written.
  await b.tap(await at(6, 1));
  await press('Levar para a nota');
  await b.until('the second', async () => (await text()).includes('Trecho levado para a nota'));
  await press('Desfazer');
  await wait(700);
  await press('Desfazer a última mudança');
  await wait(700);
  // Both go back to it, one after the other, and are taken back again.
  const quotes = async () => (await written()).split('<blockquote').length - 1;
  await b.tap(await at(12, 9)); // lets go of the highlight
  await show();
  expect(await quotes()).toBe(0);
  await press('Refazer o que você desfez');
  expect(await quotes()).toBe(1);
  expect(await written()).toContain('Line 8 is here');
  await press('Refazer o que você desfez');
  expect(await quotes()).toBe(2);
  for (let i = 0; i < 2; i++) await press('Desfazer a última mudança');
  expect(await quotes()).toBe(0);
  await wait(700);
  await panel();
  await syncNow();
  expect(mine()[0].note).not.toContain('blockquote');
  expect(mine()[0].note).toContain('<p>Começo</p>');
  expect(zotero.items.get(made.key)!.deleted).toBe(true);
  expect(zotero.items.get('MARK0002')!.deleted).toBeUndefined();
  fine();
});

test('when both sides changed it, nothing is sent until the user chooses', async () => {
  zotero.note('READ2222', { note: '<p>Um</p>', tags: TAG });
  await reading();
  expect(await plain()).toBe('Um');
  for (const [side, name] of [['theirs', 'No Zotero'], ['mine', 'Aqui']] as const) {
    await say(' aqui');
    zotero.note('READ2222', { note: `<p>Lá ${side}</p>` });
    const posts = zotero.posts().length;
    await syncing();
    expect(await notes()).toContain('Esta nota mudou aqui e no Zotero');
    expect(zotero.posts().length).toBe(posts);
    expect(await b.run('document.querySelector("header").innerText.includes("para escolher")')).toBe(true);
    if (side === 'mine') await b.shot('note-both');
    const here = await b.run<string>('document.querySelector("[data-versions] article [data-note]").innerText');
    await b.run(`[...document.querySelectorAll('[data-versions] article')].find((e) => e.querySelector('h3').innerText === '${name}').querySelector('button').click()`);
    await b.until('the editor', () => b.run('!!document.querySelector("#nota-de-leitura")'));
    await syncing();
    expect(await plain()).toBe(side === 'mine' ? here : 'Lá theirs');
    expect(zotero.noteOf('READ2222')!.note).toContain(await plain());
  }
  fine();
});

test('one deleted there while it changed here is asked about, and begins again with another key', async () => {
  zotero.note('READ2222', { note: '<p>Um</p>', tags: TAG });
  await reading();
  await say(' e dois');
  zotero.note('READ2222', { deleted: true });
  await syncing();
  expect(await notes()).toContain('foi excluída no Zotero');
  await press('Ficar com esta');
  await syncing();
  expect(mine().filter((n) => !n.deleted).map((n) => n.note)).toEqual(['<div data-schema-version="9"><p>Um e dois</p></div>']);
  expect(zotero.noteOf('READ2222')).toMatchObject({ deleted: true, note: '<p>Um</p>' });
  fine();
});

