// The notes on a phone or a tablet that is written on: the keyboard, which covers the page without making it smaller, and the pull that opens a page again.
import { beforeEach, expect, test } from 'bun:test';
import { wait } from './browser';
import { TAG, plain, say, show } from './notes';
import { b, fine, library, press } from './setup';
import { addPack, connectTo, open, panel, read, syncNow, zotero } from './zotero';

beforeEach(async () => {
  await open();
  await press('Fechar');
  await library();
});
async function opened(width: number, height: number, note: string) {
  zotero.note('READ2222', { tags: TAG, note });
  await addPack([[1, 6, 0, 3]]);
  await connectTo(false);
  await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
  await read();
  await panel();
  await syncNow();
  await show();
  await b.run('void (window.same = true)');
}
/** A keyboard so high, with the page moved up by `moved`, as the browser does to show what is written in. */
const keyboard = async (high: number, moved = 0) => {
  await b.run(`(() => {
    for (const [name, get] of [['height', () => innerHeight - ${high}], ['offsetTop', () => ${moved}]]) Object.defineProperty(visualViewport, name, { configurable: true, get });
    visualViewport.dispatchEvent(new Event('resize'));
  })()`);
  await wait(300);
};
const measures = () => b.run<{ top: number; bottom: number; list: number; pages: number; tools: number; caret: number }>(`(() => {
  const of = (s) => document.querySelector(s).getBoundingClientRect();
  const at = getSelection().getRangeAt(0).cloneRange();
  const caret = at.getClientRects()[0] ?? at.startContainer.parentElement.getBoundingClientRect();
  return { top: of('aside').top, bottom: of('aside').bottom, list: of('[data-panel]').bottom, pages: of('[data-scroll]').height, tools: of('[aria-label="Formatação"]').top, caret: caret.bottom };
})()`);
const LONG = `<h1>Título</h1>${'<p>Um parágrafo da nota, com um texto que passa de uma linha.</p>'.repeat(30)}<p>Fim</p>`;

test('pulling down a short note does not open the page again, nor any other part of the panel or of the book', async () => {
  await opened(360, 740, '<p>Uma nota curta.</p>');
  for (const from of ['#nota-de-leitura p', '[aria-label="Formatação"]', '[data-note-status]', '[data-scroll]', 'header']) {
    const y = await b.run<number>(`document.querySelector('${from}').getBoundingClientRect().top + 12`);
    for (let i = 0; i < 2; i++) await b.drag({ x: 170, y }, [{ x: 170, y: Math.min(735, y + 420) }], { rest: 100 });
    await wait(400);
    expect([from, await b.run('window.same ?? false')]).toEqual([from, true]);
  }
  await say(' E mais.');
  expect(await plain()).toBe('Uma nota curta. E mais.');
  fine();
});

test('on a phone that stands, the note goes over the pages while the keyboard is there, and comes back', async () => {
  await opened(360, 740, LONG);
  await say(' escrito');
  const before = await measures();
  expect(before.top).toBeGreaterThan(200);
  for (const [high, moved] of [[320, 0], [320, 320], [260, 100]]) {
    await keyboard(high, moved);
    const now = await measures();
    const seen = 740 - high + moved;
    expect(now.list).toBeLessThanOrEqual(seen);
    expect(now.top).toBeGreaterThanOrEqual(moved);
    expect(now.caret).toBeLessThanOrEqual(seen);
    expect(now.caret).toBeGreaterThan(now.tools + 50);
    expect(now.list - now.tools).toBeGreaterThan(200); // there is room to write
    expect(now.pages).toBe(before.pages); // nothing of them is drawn again
    if (!moved) await b.shot('note-keyboard');
  }
  await say(' mais'); // it stays there while it is written
  expect((await measures()).list).toBeLessThanOrEqual(580);
  await keyboard(0);
  expect(await measures()).toMatchObject({ top: before.top, bottom: before.bottom, pages: before.pages });
  await b.shot('note-foot');
  fine();
});

test('lying down, and on a tablet, the note ends where the keyboard begins', async () => {
  await opened(1204, 612, LONG);
  await say(' escrito');
  for (const [width, height, high] of [[1204, 612, 330], [780, 360, 180], [612, 1204, 420]]) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await wait(400);
    const before = await measures();
    await keyboard(high);
    const now = await measures();
    expect(now.list).toBeLessThanOrEqual(height - high);
    expect(now.caret).toBeLessThanOrEqual(height - high);
    expect(now.pages).toBe(before.pages);
    if (width < height) expect(Math.abs(now.list - now.top - (before.bottom - before.top))).toBeLessThan(2); // where there is room, it only goes up
    await b.shot(`note-keyboard-${width}`);
    await keyboard(0);
  }
  fine();
});
