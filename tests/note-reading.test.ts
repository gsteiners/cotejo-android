// The notes of a work in the panel: what Zotero has, shown without internet too, and what is in them that does not run.
import { beforeEach, expect, test } from 'bun:test';
import { wait } from './browser';
import { b, fine, library, press, scrolled, settled, text } from './setup';
import { ATTACHMENT, addPack, connectTo, inTheComputer, open, panel, read, syncNow, zotero } from './zotero';

beforeEach(async () => {
  await open();
  await press('Fechar');
  await library();
});
const notes = () => b.run<string>('document.querySelector("[data-notes]")?.innerText ?? ""');
const seen = <T>(code: string) => b.run<T>(`(() => { const n = document.querySelector('[data-notes]'); ${code} })()`);
const tap = async (selector: string) => { const p = await b.run<{ x: number; y: number }>(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: 'center' }); const r = e.getClientRects()[0]; return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`); await b.tap(p); };

test('the notes of the work are shown, also without internet, and nothing in them runs', async () => {
  zotero.note('NOTE2222', { note: `<div data-schema-version="9"><h1>Fichamento do palco</h1><p>Com <b>força</b> e um <a href="https://exemplo.org/a">site</a>.</p><script>window.ran = 1</script><p onclick="window.ran = 1"><img src="x" onerror="window.ran = 1"></p>
    <table><tbody><tr><th>Ato</th><td>1</td></tr></tbody></table></div>` });
  zotero.note('NOTE3333', { note: '<p>Outra, mais curta</p>', dateAdded: '2026-02-02T00:00:00Z' });
  zotero.note('NOTE4444', { note: '<p>De outra obra</p>', parentItem: 'WORKBB33' });
  zotero.note('NOTE5555', { note: '<p>Jogada fora</p>', deleted: true });
  await addPack([[1, 6, 0, 3]]);
  await connectTo(false);
  await read();
  await panel();
  await syncNow();
  await press('Painel');
  await press('Notas');
  await b.until('the notes', async () => (await notes()).includes('Fichamento do palco'));
  expect(await seen<string[]>('return [...n.querySelectorAll("summary")].map((e) => e.firstChild.data)')).toEqual(['Fichamento do palco', 'Outra, mais curta']);
  await tap('[data-notes] summary');
  expect(await notes()).toContain('[imagem]');
  expect(await seen<string>('return n.querySelector("table").innerText.replace(/\\s+/g, " ").trim()')).toBe('Ato 1');
  expect(await seen('return !!n.querySelector("img, script, [onclick]")')).toBe(false);
  expect(await b.run('window.ran')).toBeUndefined();
  await b.shot('notes-shown');
  // A link of the internet goes outside: here it is only seen that the page stays.
  expect(await seen<string>('return n.querySelector("a").href')).toBe('https://exemplo.org/a');
  // Nothing of it was sent, and nothing more is asked while nothing changes there.
  expect(zotero.posts()).toEqual([]);
  await panel();
  const { length } = zotero.asked;
  await syncNow();
  expect(zotero.asked.length).toBe(length + 1);
  zotero.before = async () => false;
  await press('Fechar');
  await library();
  await read();
  await press('Notas');
  await b.until('the notes without internet', async () => (await notes()).includes('Outra, mais curta'));
  fine();
});

test('a link of a note goes to the highlight, or says why it cannot', async () => {
  const link = (key: string, page: number, file = ATTACHMENT) => `<p><a href="zotero://open-pdf/library/items/${file}?page=${page}&amp;annotation=${key}">${key}</a></p>`;
  zotero.note('NOTE2222', { note: `${link('MARK0002', 6)}${link('GONE2222', 9)}${link('AWAY2222', 1, 'OTHER222')}<p><a href="http://127.0.0.1:8000/#/leitor?destaque=MARK0002&amp;arquivo=${ATTACHMENT}&amp;p=6">do Cotejo</a></p>` });
  inTheComputer('MARK0002', [6, 6, 0, 3]);
  await addPack([[6, 6, 0, 3]]);
  await connectTo(false);
  await read();
  await panel();
  await syncNow();
  await press('Painel');
  await press('Notas');
  await b.until('the notes', async () => (await notes()).includes('GONE2222'));
  const from = await scrolled();
  const follow = async (n: number) => { await tap(`[data-notes] p:nth-of-type(${n}) a`); await wait(400); };
  await follow(1);
  const there = await scrolled();
  expect(there).toBeGreaterThan(from + 1000);
  expect(await notes()).toContain('GONE2222'); // the note is still there
  await press('← Voltar');
  await wait(300);
  expect(Math.abs((await scrolled()) - from)).toBeLessThan(60); // to the page it was on
  await follow(2);
  expect(await text()).toContain('Este destaque não existe mais');
  expect(await scrolled()).toBeGreaterThan(there);
  await follow(3);
  expect(await text()).toContain('Este link é de outro livro');
  await follow(4);
  await wait(200);
  expect(Math.abs((await scrolled()) - there)).toBeLessThan(3);
  fine();
});

test('a key that does not read notes, a PDF with no work above it and a book of no account say what to do', async () => {
  zotero.readsNotes = false;
  zotero.note('NOTE2222', { note: '<p>Escondida</p>' });
  await addPack([[1, 6, 0, 3]]);
  await read();
  await press('Notas');
  expect(await notes()).toContain('conecte a sua conta');
  await press('Fechar');
  await library();
  await connectTo();
  await read();
  await press('Notas');
  await b.until('the notice', async () => (await notes()).includes('Allow notes access'));
  expect(await notes()).not.toContain('Escrever a nota');
  zotero.readsNotes = true;
  zotero.work = '';
  zotero.version++;
  await panel();
  await syncNow();
  await press('Painel');
  await press('Notas');
  await b.until('where the PDF is', async () => (await notes()).includes('não está dentro de uma obra'));
  expect(await notes()).not.toContain('Escrever a nota');
  fine();
});

test('the four tabs fit in a phone that stands, and the notes are at its foot, as the others', async () => {
  zotero.note('NOTE2222', { note: '<p>Curta</p>' });
  await addPack([[1, 6, 0, 3]]);
  await b.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 2.75, mobile: true });
  await connectTo(false);
  await read();
  await settled();
  await press('Painel');
  const tabs = () => b.run<number[]>(`[...document.querySelectorAll('[aria-label="Listas do livro"] button')].flatMap((e) => { const r = e.getBoundingClientRect(); return [r.left, r.right, r.height, e.scrollWidth - e.clientWidth]; })`);
  const all = await tabs();
  for (let i = 0; i < all.length; i += 4) { expect(all[i]).toBeGreaterThanOrEqual(0); expect(all[i + 1]).toBeLessThanOrEqual(360); expect(all[i + 2]).toBeGreaterThanOrEqual(40); expect(all[i + 3]).toBeLessThanOrEqual(0); }
  const top = () => b.run<number>('document.querySelector("aside").getBoundingClientRect().top');
  const others = await top();
  expect(others).toBeGreaterThan(200);
  await press('Notas');
  await b.until('the notes', async () => (await notes()).includes('Curta'));
  expect(await top()).toBe(others);
  await b.shot('notes-phone');
  fine();
});
