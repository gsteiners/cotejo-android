// The line over the books, with Koofr, Zotero, the safety copy and the device: what it says of each, and the box that each opens.
import { afterEach, beforeEach, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pack, pdf } from './book';
import { wait } from './browser';
import { enter, files, koofr, leave, start } from './koofr';
import { add, address, agree, b, boxed, closeSettings, fine, folder, go, how, inSettings, library, press, text, tile } from './setup';
import { addPack, connectTo, mark, open, read, zotero } from './zotero';

const TABLET = { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true };
const screen = (size: object) => b.send('Emulation.setDeviceMetricsOverride', { ...TABLET, ...size });
const tone = (which: string) => b.run<string>(`document.querySelector('[data-tile=${which}]').dataset.tone`);
const says = (which: string, what: string) => b.until(`${which} to say “${what}”`, async () => (await how(which)) === what, 15000);
/** What is said in the box, and what is said under it. */
const alerts = () => b.run<{ inside: string[]; outside: string[] }>(`(() => { const all = [...document.querySelectorAll('[role=alert]')]; const of = (yes) => all.filter((e) => !!e.closest('dialog') === yes).map((e) => e.innerText); return { inside: of(true), outside: of(false) }; })()`);

beforeEach(async () => { await start(); await press('Fechar'); await library(); });
afterEach(async () => { await b.speak('pt-BR'); await screen(TABLET); });

test('they are over the books, however many there are, and nothing is left under them', async () => {
  const names = Array.from({ length: 7 }, (_, n) => {
    const file = pdf(2, n * 1000);
    writeFileSync(join(folder, `many${n}.pdf`), file);
    writeFileSync(join(folder, `many${n}.stacks`), pack(2, file.length, [], `Play ${n}`));
    return [`many${n}.pdf`, `many${n}.stacks`];
  }).flat();
  await add(...names);
  for (const [name, size] of Object.entries({ tablet: TABLET, standing: { width: 360, height: 640 }, lying: { width: 640, height: 340 } })) {
    await screen(size);
    await wait(200);
    const { bottom, first, after } = await b.run<{ bottom: number; first: number; after: number }>(`(() => {
      const main = document.querySelector('main'); const list = main.querySelector('ul');
      return { bottom: document.querySelector('[data-tiles]').getBoundingClientRect().bottom, first: list.getBoundingClientRect().top, after: [...main.children].filter((e) => e.getClientRects().length && list.compareDocumentPosition(e) & 4).length };
    })()`);
    expect(bottom).toBeLessThan(size.height / 1.8);
    expect(first).toBeGreaterThan(bottom);
    expect(after).toBe(0);
    await b.shot(`tiles-many-${name}`);
  }
  fine();
});

test('who has no account is told what each is for, and is led to where it is connected', async () => {
  await add('book.stacks'); // so that something is said over the books
  expect([await how('koofr'), await how('zotero'), await how('copy')]).toEqual(['Conectar', 'Conectar', 'Nada a copiar']);
  expect(await how('device')).toMatch(/^[\d.,]+ [MG]B livres$/);
  expect([await tone('koofr'), await tone('zotero'), await tone('copy'), await tone('device')]).toEqual(['', '', '', '']);
  await screen({ width: 640, height: 340 });
  for (const [name, part] of [['Koofr', 'Conta do Koofr'], ['Zotero', 'Zotero']]) {
    await tile(name);
    expect(await b.run('document.querySelector("dialog").innerText')).toContain(name === 'Koofr' ? 'chegam aqui sem cabo' : 'podem ir para lá');
    await b.shot(`tiles-new-${name}`);
    await press(`Conectar o ${name}`);
    // The settings open at that part, although it is not the first.
    await b.until('the part to be seen', () => b.run(`(() => {
      const [box, e] = [document.querySelector('dialog[aria-label="Configurações"]'), document.querySelector('dialog section[aria-label="${part}"]')];
      if (!box || !e) return false;
      const [r, own] = [e.getBoundingClientRect(), box.getBoundingClientRect()];
      return box.scrollTop > 0 && r.top >= own.top - 2 && r.top < own.bottom - 60;
    })()`));
    await closeSettings();
  }
  fine();
});

test('each says what waits, and is quiet once there is nothing', async () => {
  await open();
  await addPack();
  await connectTo(false);
  await says('zotero', 'Em dia');
  await read();
  await mark(6);
  await press('Fechar');
  await library();
  await says('zotero', '1 a enviar');
  expect([await how('copy'), await tone('zotero'), await tone('copy')]).toEqual(['1 sem cópia', 'todo', 'todo']);
  await tile('Zotero');
  expect(await text()).toContain('O envio está desligado');
  await b.shot('tiles-zotero');
  await closeSettings();
  await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: folder });
  await tile('Cópia');
  await press('Fazer uma cópia');
  await b.until('the copy', async () => (await alerts()).inside.some((s) => s.includes('A cópia foi para os downloads')));
  await b.shot('tiles-copy');
  await closeSettings();
  expect([await how('copy'), await tone('copy')]).toEqual(['Em dia', '']);
  await inSettings(async () => { await b.run('document.querySelector("[aria-label=Zotero] input[type=checkbox]").click()'); await agree(); });
  await b.until('it to arrive', () => zotero.items.size);
  await says('zotero', 'Em dia');
  expect(await tone('zotero')).toBe('');
  fine();
});

test('a download says how it goes in its box, and over the books if that is closed', async () => {
  await leave('Another Book', pdf(3), '2026-02-01T00:00:00Z');
  const name = await leave('A Third Book', pdf(4), '2026-02-02T00:00:00Z');
  await enter();
  await says('koofr', '2 a baixar');
  expect(await tone('koofr')).toBe('todo');
  files.delete(`${name}.pdf`);
  await tile('Koofr');
  await press('Baixar A Third Book');
  await b.until('why not', async () => (await alerts()).inside.some((s) => s.includes('Este livro não está mais no Koofr.')));
  expect((await alerts()).outside).toEqual([]);
  await b.shot('tiles-koofr');
  let free = () => {};
  const held = new Promise<void>((r) => { free = r; });
  koofr.before = async (file) => { if (file.endsWith('.pdf')) await held; };
  await press('Baixar Another Book');
  await b.until('it to be said', () => b.run('!!document.querySelector("dialog [role=status]")'));
  await closeSettings();
  expect(await b.run('document.querySelector("main > [role=status]")?.innerText')).toContain('Another Book');
  free();
  await b.until('the book', () => b.run('[...document.querySelectorAll("[data-book]")].some((e) => e.innerText.includes("Another Book"))'));
  await says('koofr', '1 a baixar');
  expect(await boxed()).toBe(false);
  fine();
});

test('the reader is installed from the box of the device, when the browser offers it', async () => {
  await b.run('(() => { const e = new Event("beforeinstallprompt", { cancelable: true }); e.prompt = async () => { window.installed = true; }; dispatchEvent(e); })()');
  await says('device', 'Instalar');
  expect(await tone('device')).toBe('todo');
  await tile('Aparelho');
  await b.shot('tiles-device');
  await press('Instalar o leitor');
  expect(await b.run('window.installed')).toBe(true);
  await closeSettings();
  expect(await how('device')).toContain('livres');
  fine();
});

test('the four fit in a phone that stands, in both languages, and nothing moves when they are known', async () => {
  await leave('Another Book', pdf(3), '2026-02-01T00:00:00Z');
  await enter();
  for (const language of ['pt-BR', 'en-US']) {
    await b.speak(language);
    await go('about:blank');
    await go(address());
    await library();
    for (const [width, height] of [[360, 640], [640, 340], [1204, 612]]) {
      await screen({ width, height });
      await wait(200);
      const { cut, low } = await b.run<{ cut: string[]; low: number }>(`(() => { const all = [...document.querySelectorAll('[data-tile]')]; return { cut: all.flatMap((e) => [...e.querySelectorAll('.block')].filter((s) => s.scrollWidth > s.clientWidth).map((s) => s.innerText)), low: Math.min(...all.map((e) => e.getBoundingClientRect().height)) }; })()`);
      expect({ language, width, cut }).toEqual({ language, width, cut: [] });
      expect(low).toBeGreaterThanOrEqual(44);
      await b.shot(`tiles-${language}-${width}`);
    }
  }
  fine();
});
