// The boards through Koofr, among the devices alone, and in the safety copy.
import { expect, test } from 'bun:test';
import { FILE, PICTURE, fileName, toFile } from '../src/boards';
import type { Board } from '../src/store';
import { board, boards, draw, el, exchange, net, online, photo, run, seen, take, words } from './drawing';
import { BOARD, canvas, openBoard, opened, tapOn, until } from './drawn';
import { files, koofr } from './koofr';
import { b, fine, press } from './setup';

test('two devices understand each other without the computer', async () => {
  await take('tablet');
  const { key } = await draw(null, (_, given) => given, { name: 'Elenco', given: [el('A', { type: 'image', fileId: 'f1' }), words('T', 'Entra')], files: { f1: photo('one') } });
  await exchange();
  // The pictures go first, and once.
  expect(koofr.sent.map((n) => (PICTURE.test(n) ? 'picture' : FILE.exec(n)![1]))).toEqual(['picture', key]);
  await draw(key, (old) => old.map((e) => (e.id === 'A' ? { ...e, x: 30, version: 2 } : e)));
  await exchange();
  await exchange();
  expect(koofr.sent.length).toBe(3);

  await take('phone'); // it does it by itself, as soon as it opens
  await b.until('the board, and then its picture', () => run('return (await picturesHere()).size === 1'));
  const there = await board(key);
  expect([there.versions[0].name, seen(there).map((e) => [e.id, e.x]), await run('return [...await picturesHere()]')]).toEqual(['Elenco', [['A', 30], ['T', 0]], [koofr.sent[0]]]);
  await exchange();
  expect(koofr.sent.length).toBe(3); // it has nothing to say
  // Both change it without internet: one deletes what the other did not touch, and both write in the same text.
  net.on = false;
  await draw(key, (old) => old.filter((e) => e.id !== 'A').map((e) => ({ ...e, text: 'Sai', originalText: 'Sai', version: 2 })));
  await take('tablet');
  await draw(key, (old) => old.map((e) => (e.id === 'T' ? { ...e, text: 'Volta', originalText: 'Volta', version: 2 } : e)));
  await online();
  await take('tablet');
  await exchange();
  await take('phone');
  await exchange();
  const one = await board(key);
  await take('tablet');
  await exchange();
  const other = await board(key);
  expect(other.versions[0]).toEqual(one.versions[0]);
  expect(seen(one).map((e) => e.originalText).sort()).toEqual(['Sai', 'Volta']);
  expect(seen(one).some((e) => e.id === 'A')).toBe(false); // what one of them deleted did not come back
  const sent = koofr.sent.length;
  await exchange();
  await take('phone');
  await exchange();
  expect(koofr.sent.length).toBe(sent);
  fine();
});

test('what came while the user was drawing is joined to what they drew', async () => {
  await take('tablet');
  const old = await draw(null, () => [], { name: 'Elenco' });
  const next = await run<Board>(`const [{ key, versions: [over] }] = await allBoards();
    await keepDrawing(key, over, 'Atores', { elements: [${JSON.stringify(el('A'))}] });
    return keepDrawing(key, over, over.name, { elements: [${JSON.stringify(el('B'))}] });`);
  expect([next.versions[0].name, seen(next).map((e) => e.id), Object.values(next.versions[0].clock)]).toEqual(['Atores', ['A', 'B'], [3]]);
  expect(next.key).toBe(old.key);
  const again = await run<Board>(`const [{ key, versions: [over] }] = await allBoards(); return keepDrawing(key, over, over.name, over.scene);`);
  expect(again.versions[0]).toEqual(next.versions[0]); // nothing was drawn
});

test('what another device does comes to the board that is open, over what is drawn here, and a board deleted there says so', async () => {
  await take('phone');
  const { key } = await draw(null, (_, given) => given, { name: 'Aberto', given: [el('one')] });
  await exchange();
  await take('tablet');
  await exchange();
  await openBoard('Aberto');
  const count = `document.querySelector('${BOARD} canvas.interactive')`;
  await b.run(`void (${count}.own = true)`);
  net.on = false;
  await run(`const [one] = await allBoards(); window.old = one.versions[0]; return 0;`);
  await run(`await keepDrawing('${key}', window.old, 'Outro nome', { ...window.old.scene, files: {}, elements: [...window.old.scene.elements, ${JSON.stringify(el('two', { x: 300 }))}] }); return 0;`);
  net.on = true;
  await exchange();
  await b.run('void document.dispatchEvent(new Event("visibilitychange"))');
  await until('the name', () => b.run(`document.querySelector('[data-board-name]').innerText === 'Outro nome'`));
  // Drawn here after that: it goes over what came, and nothing is lost.
  await tapOn(`${BOARD} label[title^="Retângulo"]`);
  const { x, y } = await canvas();
  await b.drag({ x: x + 120, y: y + 250 }, [{ x: x + 220, y: y + 320 }]);
  await until('all three', async () => seen(await board(key)).length === 3);
  expect(await b.run(`${count}.own`)).toBe(true); // it was not opened again
  await exchange();
  await b.shot('board-joined');
  await take('phone');
  await exchange();
  expect(seen(await board(key)).length).toBe(3);
  await run(`const [one] = await allBoards(); const [h] = one.versions; await keepDrawing(one.key, h, h.name, { ...h.scene, files: {} }, true); return 0;`);
  await exchange();
  await take('tablet');
  await opened();
  await b.run('void dispatchEvent(new Event("online"))'); // the reader itself asks Koofr, and says it to the board
  await until('to be told', () => b.run(`document.querySelector('${BOARD}').innerText.includes('foi excluído em outro aparelho')`));
  await b.shot('board-gone');
  await press('Manter o quadro');
  await until('it to be back', async () => !(await board(key)).versions[0].gone);
  await until('nothing more to say', () => b.run(`!document.querySelector('${BOARD}').innerText.includes('foi excluído')`));
  fine();
});

test('what is there and is not understood stops nothing, and what goes away from there goes again', async () => {
  await take('tablet');
  const { key } = await draw(null, () => [], { name: 'Elenco' });
  files.set(fileName(key, 'c'.repeat(8)), new Uint8Array(await (await toFile({ format: 2 })).arrayBuffer()));
  files.set(fileName('0'.repeat(32), 'c'.repeat(8)), new TextEncoder().encode('half'));
  await exchange();
  const asked = koofr.asked.length;
  expect(koofr.sent.length).toBe(1);
  await exchange();
  expect(koofr.asked.slice(asked).filter((a) => a.url.includes('/files/get'))).toEqual([]); // it is not read again until it changes
  for (const name of files.keys()) files.delete(name);
  await exchange();
  expect([koofr.sent.length, koofr.sent[1]]).toEqual([2, koofr.sent[0]]);
  fine();
});

test('the safety copy has the boards, and what is newer here stays', async () => {
  await take('tablet');
  net.on = false;
  const { key } = await draw(null, (_, given) => given, { name: 'Elenco', given: [el('A', { type: 'image', fileId: 'f1' })], files: { f1: photo('one') } });
  const copy = await run<string>('return (await safetyCopy()).text()');
  const back = (text: string) => run<number>(`return restore(new File([${JSON.stringify(text)}], 'copy.json'))`);
  await draw(key, (old) => old.map((e) => ({ ...e, x: 9, version: 2 })));
  expect([await back(copy), seen(await board(key))[0].x]).toEqual([0, 9]);
  await take('phone');
  expect(await back(copy)).toBe(1);
  expect([seen(await board(key)).map((e) => [e.id, e.x]), (await run<string[]>('return [...await picturesHere()]')).length]).toEqual([[['A', 0]], 1]);
  expect(await back(copy)).toBe(0);
  // And it goes to Koofr from there.
  await online();
  await take('phone');
  await exchange();
  expect(koofr.sent.length).toBe(2);
});
