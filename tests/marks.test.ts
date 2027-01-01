import { expect, test } from 'bun:test';
import { wait } from './browser';
import { at, b, bar, began, chosen, control, copied, fine, handle, press, quote, scrolled, text } from './setup';

test('highlights are made, changed, deleted and undone', async () => {
  const covers = (style: string) => b.run<number>(`[...document.querySelectorAll('[data-page="1"] > .cover')].filter((e) => ${style}).length`);
  const red = 'e.style.background === "rgb(255, 102, 102)"';
  await b.drag(await at(4, 0), [await at(4, 3)], { hold: 600 });
  await press('Destacar em vermelho');
  expect(await chosen()).toBe(0);
  expect(await covers(red)).toBe(1);

  await b.tap(await at(4, 1));
  expect(await quote()).toBe('Here a sentence has'); // without the number of the note
  await b.shot('mark');
  await press('Mudar para azul');
  expect(await covers(red)).toBe(0);
  expect(await covers('e.style.background === "rgb(46, 168, 229)"')).toBe(1);
  await press('Trocar por sublinhado');
  expect(await covers('e.style.borderBottom.startsWith("2px solid rgb(46, 168, 229)")')).toBe(1);

  await b.run('document.querySelector("textarea").focus()');
  for (const letter of 'ab') await b.send('Input.insertText', { text: letter });
  expect(await b.run<string>('document.querySelector("textarea").value')).toBe('ab');
  await press('Desfazer'); // the two letters are one change
  expect(await b.run<string>('document.querySelector("textarea").value')).toBe('');

  await press('Excluir');
  expect(await covers('e.style.borderBottom.startsWith("2px solid")')).toBe(0);
  await press('Desfazer');
  expect(await covers('e.style.borderBottom.startsWith("2px solid")')).toBe(1);
  for (let i = 0; i < 3; i++) await press('Desfazer');
  expect(await covers('e.style.borderBottom.startsWith("2px solid")')).toBe(0);
  expect(await text()).not.toContain('Desfazer');
  fine();
});

test('what was undone is done again, by the button and by the keys, until something else is done', async () => {
  const [red, blue] = ['rgb(255, 102, 102)', 'rgb(46, 168, 229)'];
  const colours = () => b.run<string>(`[...document.querySelectorAll('[data-page="1"] > .cover')].map((e) => e.style.background).filter((c) => c === red || c === blue).join()`.replace('red', JSON.stringify(red)).replace('blue', JSON.stringify(blue)));
  const may = () => b.run<string>(`['Desfazer a última mudança', 'Refazer o que você desfez'].map((n) => Number(!!document.querySelector('header [aria-label="' + n + '"]'))).join('')`);
  const comment = () => b.run<string>('document.querySelector("aside textarea").value');
  await b.drag(await at(6, 0), [await at(6, 3)], { hold: 600 });
  await press('Destacar em vermelho');
  expect([await colours(), await may()]).toEqual([red, '10']);
  await b.tap(await at(6, 1));
  await press('Mudar para azul');
  await b.run('document.querySelector("aside textarea").focus()');
  for (const letter of 'ab') await b.send('Input.insertText', { text: letter });
  // In a field the keys are of what is written there.
  await control('z');
  expect([await colours(), await may()]).toEqual([blue, '10']);
  await b.run('document.activeElement.blur()');
  expect(await comment()).toBe('a');
  await control('z');
  expect([await comment(), await colours(), await may()]).toEqual(['', blue, '11']);
  await control('z');
  expect([await colours(), await may()]).toEqual([red, '11']);
  await control('z');
  expect([await colours(), await may()]).toEqual(['', '01']);
  await control('z'); // there is nothing else
  expect([await colours(), await may()]).toEqual(['', '01']);
  await b.shot('redo');
  await control('z', true);
  expect([await colours(), await may()]).toEqual([red, '11']);
  await control('y');
  expect([await colours(), await may()]).toEqual([blue, '11']);
  await press('Refazer o que você desfez');
  expect(await may()).toBe('10');
  await b.tap(await at(6, 1));
  expect(await comment()).toBe('a');
  // What was deleted goes again, with a box open the keys do nothing, and another change ends it.
  await press('Excluir');
  await control('z');
  expect(await colours()).toBe(blue);
  await control('z', true);
  expect(await colours()).toBe('');
  await press('Aparência');
  await control('z');
  expect(await colours()).toBe('');
  await press('Fechar');
  await wait(200);
  await control('z');
  expect([await colours(), await may()]).toEqual([blue, '11']);
  await b.drag(await at(8, 0), [await at(8, 3)], { hold: 600 });
  await press('Destacar em vermelho');
  expect(await may()).toBe('10');
  await control('z', true);
  expect([await colours(), await may()]).toEqual([`${blue},${red}`, '10']);
  fine();
});

test('a passage goes on to the next page, around the notes, and no further', async () => {
  await b.run('void (document.querySelector("[data-page]").closest(".overflow-auto").scrollTop = 600)');
  await wait(400);
  const from = await at(28, 9);
  await b.drag(from, [{ x: from.x, y: 606 }], { hold: 600, rest: 700 });
  await b.shot('two-pages');
  const said = await copied();
  expect(said).toStartWith('with words Running head 2 The first line');
  expect(said).not.toContain('nobody calls');
  // How far the pages went by themselves depends on how fast the computer is.
  await b.run('void (document.querySelector("[data-page]").closest(".overflow-auto").scrollTop = 1200)');
  await wait(400);
  await b.drag(await at(12, 3, 2), [{ x: from.x, y: 606 }], { hold: 600, rest: 2500 });
  expect(await copied()).not.toContain('Running head 4');
  fine();
});

test('a highlight that is touched shows where it is, and its handles change it', async () => {
  const selected = () => b.run<number>('document.querySelectorAll("[data-selected]").length');
  const pull = async (edge: 'start' | 'end', fromIndex: number, line: number, index: number) => {
    const side = edge === 'start' ? 0.05 : 0.95;
    const [from, own, to] = [await handle(edge), await at(6, fromIndex, 1, side), await at(line, index, 1, side)];
    await b.drag(from, [{ x: from.x + to.x - own.x, y: from.y + to.y - own.y }]);
  };
  await b.drag(await at(6, 1), [await at(6, 3)], { hold: 600 });
  await press('Destacar em verde');
  expect(await selected()).toBe(0);
  await b.tap(await at(6, 2));
  expect(await selected()).toBe(1);
  expect(await bar()).toBe(false);
  await b.shot('selected');
  await pull('end', 3, 7, 1);
  expect(await quote()).toBe('6 is here only to fill the page with words Line 7');
  expect(await selected()).toBe(2);
  await pull('start', 1, 6, 4);
  expect(await quote()).toBe('only to fill the page with words Line 7');
  expect(await scrolled()).toBe(began);
  await press('Desfazer');
  await press('Desfazer');
  expect(await quote()).toBe('6 is here');
  // A touch elsewhere lets it go.
  await b.tap(await at(12, 9));
  expect(await selected()).toBe(0);
  fine();
});
