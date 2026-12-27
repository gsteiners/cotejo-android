import { beforeEach, expect, test } from 'bun:test';
import { agree, at, b, fine, library, press, text } from './setup';
import { RED, YELLOW, addPack, arrives, connectTo, inTheComputer, mark, marks, only, open, panel, read, still, syncNow, unanswered, write, zotero } from './zotero';

beforeEach(async () => {
  await open();
  await press('Fechar');
  await library();
});
const stuck = () => b.run<number>('document.querySelectorAll("[data-stuck]").length');

test('when both sides changed the comment, the user chooses, and nothing is sent before', async () => {
  inTheComputer('MARK0002', [1, 6, 0, 3], { tags: [{ tag: 'cod: a' }] });
  await addPack([[1, 6, 0, 3]]);
  await connectTo();
  await read();
  for (const [side, comment] of [['Ficar com o do Zotero', 'do computador 1'], ['Ficar com o daqui', 'daqui 2']]) {
    const turn = comment.at(-1);
    await b.tap(await at(6, 1));
    await b.run('document.querySelector("textarea").select()');
    await b.send('Input.insertText', { text: `daqui ${turn}` });
    zotero.edit('MARK0002', { annotationComment: `do computador ${turn}`, tags: [{ tag: `cod: ${turn}` }] });
    const sent = zotero.posts().length;
    await panel();
    await syncNow();
    expect(zotero.posts().length).toBe(sent);
    expect(only().annotationComment).toBe(`do computador ${turn}`);
    expect(await text()).toContain('mudou o comentário');
    expect(await stuck()).toBe(1);
    await b.shot(`conflict-${turn}`);
    await press(side);
    await b.until('it to be settled', async () => (await stuck()) === 0);
    await syncNow();
    expect(only().annotationComment).toBe(comment);
    expect(only().tags).toEqual([{ tag: `cod: ${turn}` }]);
  }
  await b.tap(await at(6, 1));
  expect(await b.run<string>('document.querySelector("textarea").value')).toBe('daqui 2');
  fine();
});

test('a highlight deleted on one side and changed on the other is not lost', async () => {
  inTheComputer('MARK0002', [1, 6, 0, 3]);
  inTheComputer('MARK0003', [1, 8, 0, 3]);
  await addPack([[1, 6, 0, 3], [1, 8, 0, 3]]);
  await connectTo();
  await read();
  await b.tap(await at(6, 1));
  await press('Mudar para vermelho');
  zotero.items.delete('MARK0002'); // erased, also from the trash
  zotero.version++;
  await b.tap(await at(8, 1));
  await press('Excluir');
  zotero.edit('MARK0003', { annotationComment: 'importante' });
  await panel();
  await syncNow();
  expect(await stuck()).toBe(2);
  expect(await text()).toContain('foi excluído no Zotero');
  expect(await text()).toContain('ele mudou no Zotero');
  expect(await marks(RED)).toBe(1);
  await press('Ficar com o daqui');
  await b.until('one', async () => (await stuck()) === 1);
  await press('Ficar com o do Zotero');
  await b.until('none', async () => (await stuck()) === 0);
  await syncNow();
  expect([await marks(RED), await marks(YELLOW)]).toEqual([1, 1]);
  expect(zotero.items.size).toBe(2);
  expect(zotero.items.has('MARK0002')).toBe(false);
  expect(zotero.items.get('MARK0003')).toMatchObject({ annotationComment: 'importante' });
  fine();
});

test('what is done while it is being sent, or changes there at that moment, is not lost', async () => {
  await addPack();
  await connectTo();
  await read();
  await mark(6);
  await b.tap(await at(6, 1));
  let release = () => {};
  const held = new Promise<void>((r) => { release = r; });
  let sending = false;
  zotero.after = async (method) => { if (method === 'POST' && !sending) { sending = true; await held; } };
  await b.until('it to be sent', () => sending, 12000);
  await write('durante');
  await press('Mudar para azul');
  release();
  await b.until('the rest', () => only().annotationColor === '#2ea8e5' && only().annotationComment === 'durante', 12000);
  expect(await b.run<string>('document.querySelector("textarea").value')).toBe('durante');
  // Between the reading and the sending, somebody writes there.
  let once = true;
  zotero.before = async (method) => { if (method === 'POST' && once) { once = false; zotero.edit(only().key, { tags: [{ tag: 'cod: novo' }] }); } };
  await press('Mudar para verde');
  await b.until('the green', () => only().annotationColor === '#5fb236', 12000);
  expect(only().tags).toEqual([{ tag: 'cod: novo' }]);
  await panel();
  await still();
  expect(await stuck()).toBe(0);
  fine();
});

for (const how of ['late', 'lost'] as const) test(`what is taken back before the answer comes is taken back in Zotero too: the answer is ${how}`, async () => {
  inTheComputer('MARK0002', [1, 8, 0, 3]);
  await addPack([[1, 8, 0, 3]]);
  await connectTo();
  await read();
  const old = () => zotero.items.get('MARK0002')!;
  // Made, and deleted.
  let sent = unanswered(how);
  await mark(6);
  await sent.arrived();
  const made = [...zotero.items.keys()].find((k) => k !== 'MARK0002')!;
  await b.tap(await at(6, 1));
  await press('Excluir');
  sent.go();
  await arrives('the trash', () => zotero.items.get(made)!.deleted);
  await still();
  expect([await marks(RED), await marks(YELLOW)]).toEqual([0, 1]);
  // Another colour, and undone.
  sent = unanswered(how);
  await b.tap(await at(8, 1));
  await press('Mudar para vermelho');
  await sent.arrived();
  expect(old().annotationColor).toBe('#ff6666');
  await press('Desfazer');
  sent.go();
  await arrives('the yellow', () => old().annotationColor === '#ffd400');
  await still();
  expect([await marks(RED), await marks(YELLOW)]).toEqual([0, 1]);
  // Deleted, and undone.
  sent = unanswered(how);
  await b.tap(await at(8, 1));
  await press('Excluir');
  await sent.arrived();
  expect(old().deleted).toBe(true);
  await press('Desfazer');
  sent.go();
  await arrives('it to leave the trash', () => !old().deleted);
  await still();
  expect([await marks(RED), await marks(YELLOW)]).toEqual([0, 1]);
  // Nothing is left to send or to choose.
  const posts = zotero.posts().length;
  await panel();
  await syncNow();
  expect(zotero.posts()).toHaveLength(posts);
  expect(await text()).not.toContain('espera o envio');
  expect(await stuck()).toBe(0);
  fine();
});

test('what was taken back and only waits for the answer is not said to be waiting, and what changed there is not replaced', async () => {
  await addPack();
  await connectTo();
  await read();
  const sent = unanswered('lost');
  await mark(6);
  await sent.arrived();
  zotero.before = async () => false;
  await b.tap(await at(6, 1));
  await press('Excluir');
  await panel();
  await syncNow();
  expect(await text()).toContain('Sem internet');
  expect(await text()).not.toContain('espera o envio');
  // Meanwhile somebody writes in it.
  zotero.edit(only().key, { annotationComment: 'importante' });
  zotero.before = async () => {};
  await syncNow();
  expect(await stuck()).toBe(1);
  expect(await text()).toContain('ele mudou no Zotero');
  expect(only().deleted).toBeUndefined();
  await press('Ficar com o daqui');
  await b.until('none', async () => (await stuck()) === 0);
  await syncNow();
  expect(only().deleted).toBe(true);
  expect(await marks(RED)).toBe(0);
  fine();
});

test('what Zotero refuses is said, with the reason, and a key that only reads sends nothing', async () => {
  inTheComputer('MARK0002', [1, 6, 0, 3]);
  await addPack([[1, 6, 0, 3]]);
  await connectTo();
  await read();
  const real = zotero.answer.bind(zotero);
  zotero.answer = (method, ...rest) => (method === 'POST' ? { status: 200, body: { successful: {}, unchanged: {}, failed: { 0: { code: 400, message: 'Annotation position is too long' } } } } : real(method, ...rest));
  await b.tap(await at(6, 1));
  await press('Mudar para vermelho');
  await panel();
  await syncNow();
  expect(await text()).toContain('O Zotero recusou esta mudança: Annotation position is too long');
  await press('Deixar como está lá');
  expect(await agree()).toContain('se perde');
  await b.until('it to go back', async () => (await marks(YELLOW)) === 1);
  zotero.answer = real;
  await press('Desconectar');
  expect(await agree()).toContain('A chave é apagada deste aparelho');
  zotero.writes = false;
  await b.until('the form', () => b.run('!!document.querySelector("[aria-label^=Chave]")'));
  await connectTo(false);
  expect(await text()).toContain('Esta chave só lê');
  // The key is no longer good.
  zotero.key = 'another';
  zotero.version++;
  await syncNow();
  expect(await text()).toContain('não aceita mais esta chave');
  fine();
});
