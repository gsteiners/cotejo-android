import { beforeEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pdf } from './book';
import { wait } from './browser';
import { enter, files, koofr, leave, start, still } from './koofr';
import { address, b, closeSettings, fine, folder, go, library, press, settled, site, stored, text, tile } from './setup';

beforeEach(async () => {
  await start();
  await press('Fechar');
  await library();
});

const shelved = (title: string) => b.run<boolean>(`[...document.querySelectorAll('[data-book]')].some((e) => e.innerText.includes(${JSON.stringify(title)}))`);
const bringing = () => b.run<string>(`document.querySelector('[data-bringing]')?.dataset.bringing ?? ''`);
const inParts = () => koofr.asked.filter((a) => a.url.includes('/files/get?') && a.url.includes('.pdf')).length;
const files_ = () => b.run<string[]>('navigator.storage.getDirectory().then((d) => d.getDirectoryHandle("stacks-leitor")).then(async (d) => { const all = []; for await (const k of d.keys()) all.push(k); return all.sort(); })');
function gate() {
  let free = () => {};
  const held = new Promise<void>((r) => { free = r; });
  return { held, free: () => free() };
}

/**
 * What the browser brings by itself does not go through `Fetch.enable`, and would ask the real Koofr: its requests are turned to the address of the
 * test, before any page opens. It gives the same files, when it is let.
 */
async function byItself(held: Promise<unknown> = Promise.resolve()) {
  koofr.links = true;
  const asked: string[] = [];
  site.languages = async (name) => {
    const wanted = decodeURIComponent(name);
    asked.push(wanted);
    await held;
    const file = files.get(wanted);
    return file ? new Response(file as Uint8Array<ArrayBuffer>) : new Response('', { status: 404 });
  };
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (window.BackgroundFetchManager && !window.turned) {
    window.turned = true;
    const real = BackgroundFetchManager.prototype.fetch;
    BackgroundFetchManager.prototype.fetch = function (id, requests, options) {
      const turned = requests.map((r) => {
        const from = new URL(r.url);
        if (from.origin !== 'https://app.koofr.net' || r.headers.has('Authorization')) throw new Error('a request that the browser cannot make: ' + r.url);
        return new Request('./idiomas/' + from.pathname.split('/').pop() + from.hash, { credentials: 'omit' });
      });
      return real.call(this, id, turned, options);
    };
  }` });
  await go(address());
  await library();
  await b.until('the program to be kept', () => b.run('navigator.serviceWorker.getRegistration().then((r) => !!r?.active)'));
  return asked;
}

test('another book is read while one comes, and it is in the library after that', async () => {
  const { held, free } = gate();
  await leave('Another Book', pdf(12, 5000), '2026-02-01T00:00:00Z');
  await enter();
  koofr.before = async (name, range) => { if (name.endsWith('.pdf') && range) await held; };
  await tile('Koofr');
  await press('Baixar Another Book');
  await b.until('it to begin', async () => (await bringing()) === 'here');
  expect(await text()).toContain('Pode ler outro livro enquanto isso');
  await b.until('the part to be asked', () => inParts());
  await closeSettings();
  await press('An Invented Book');
  await settled();
  free();
  await b.until('the book', async () => (await stored('books')).length === 2);
  expect(await b.run('!!document.querySelector("[data-page]")')).toBe(true);
  await press('Fechar');
  await library();
  expect(await shelved('Another Book')).toBe(true);
  await press('Another Book');
  await settled();
  expect(await text()).not.toContain('sem o pacote');
  fine();
});

test('what was being brought when the reader closed goes on when it opens, and is given up only when asked', async () => {
  const { held, free } = gate();
  await leave('Another Book', pdf(12, 5000), '2026-02-01T00:00:00Z');
  await enter();
  const before = await files_();
  koofr.before = async (name, range) => { if (name.endsWith('.pdf') && range) await held; };
  await tile('Koofr');
  await press('Baixar Another Book');
  await b.until('the part to be asked', () => inParts());
  await go('about:blank');
  koofr.before = (name, range) => (name.endsWith('.pdf') && range ? false : undefined);
  await go(address());
  await library();
  await b.until('it to go on', async () => (await bringing()) === 'here');
  await b.until('it to wait for the internet', async () => (await text()).includes('O que falta continua quando a internet voltar.'), 40000);
  expect(await shelved('Another Book')).toBe(false);
  free();
  koofr.before = () => {};
  await b.run('void dispatchEvent(new Event("online"))');
  await b.until('the book', () => shelved('Another Book'));
  // And one that is given up leaves nothing.
  await leave('A Third Book', pdf(12, 9000), '2026-02-02T00:00:00Z');
  const second = gate();
  const now = await files_();
  koofr.before = async (name, range) => { if (name.startsWith('A Third') && name.endsWith('.pdf') && range) await second.held; };
  await tile('Koofr');
  await press('Procurar de novo');
  await still();
  const asked = inParts();
  await press('Baixar A Third Book');
  await b.until('the part to be asked', () => inParts() > asked);
  await press('Cancelar o que foi pedido');
  second.free();
  await still();
  await b.until('the files to go', async () => (await files_()).length === now.length);
  expect(now.length).toBe(before.length + 2);
  expect(await shelved('A Third Book')).toBe(false);
  await press('Baixar A Third Book');
  await b.until('the book', () => shelved('A Third Book'));
  fine();
});

test('a new package waits until its book closes', async () => {
  const made = async () => (await stored('books'))[0].made;
  const { held, free } = gate();
  await leave('The Same Book', readFileSync(join(folder, 'book.pdf')), '2026-03-01T00:00:00Z');
  await enter();
  const old = await made();
  koofr.before = async (name, range) => { if (name.endsWith('.stacks') && range) await held; };
  await tile('Koofr');
  await press('Atualizar The Same Book');
  await b.until('it to begin', async () => (await bringing()) === 'here');
  await closeSettings();
  await press('An Invented Book');
  await settled();
  free();
  await wait(1000);
  expect(await made()).toBe(old);
  await press('Fechar');
  await b.until('the package', async () => (await made()) === '2026-03-01T00:00:00Z');
  await b.until('the new title', () => shelved('The Same Book'));
  fine();
});

test('the browser brings them by itself, also with the reader closed', async () => {
  const { held, free } = gate();
  const asked = await byItself(held);
  await leave('Another Book', pdf(12, 5000), '2026-02-01T00:00:00Z');
  await leave('A Third Book', pdf(12, 9000), '2026-02-02T00:00:00Z');
  await enter();
  await tile('Koofr');
  await press('Baixar tudo');
  await b.until('the browser to have them', async () => (await bringing()) === 'behind' && asked.length === 2);
  expect(await text()).toContain('Pode ler, sair do leitor ou desligar a tela.');
  for (const [name, width, height] of [['tablet', 1204, 612], ['standing', 360, 640], ['lying', 640, 340]] as const) {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true });
    await wait(200);
    await b.shot(`bringing-behind-${name}`);
  }
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1204, height: 612, deviceScaleFactor: 2.125, mobile: true });
  await go('about:blank');
  free();
  await wait(4000); // it ends with no page of the reader
  await go(address());
  await library();
  await b.until('both', async () => await shelved('Another Book') && await shelved('A Third Book'));
  expect(inParts()).toBe(0);
  expect(asked.length).toBe(2);
  expect((await stored('books')).every((o) => Number(o.packSize) > 0)).toBe(true);
  await press('A Third Book');
  await settled();
  fine();
});

test('what the browser does not bring, the page brings; and what was stopped in the notice of Android does not come back', async () => {
  const asked = await byItself();
  const name = await leave('Another Book', pdf(12, 5000), '2026-02-01T00:00:00Z');
  await enter();
  const whole = files.get(`${name}.pdf`)!;
  site.languages = async () => { asked.push('no'); return new Response('', { status: 404 }); };
  await tile('Koofr');
  await press('Baixar Another Book');
  await b.until('the book', () => shelved('Another Book'), 40000);
  expect(asked).toEqual(['no']);
  expect(inParts()).toBe(1);
  expect(whole.length).toBeGreaterThan(0);

  const { held, free } = gate();
  const before = await files_();
  site.languages = async () => { await held; return new Response('', { status: 404 }); };
  await leave('A Third Book', pdf(12, 9000), '2026-02-02T00:00:00Z');
  await press('Procurar de novo');
  await still();
  await press('Baixar A Third Book');
  await b.until('the browser to have it', async () => (await bringing()) === 'behind');
  // What the button of the notice does.
  await b.run('navigator.serviceWorker.getRegistration().then(async ({ backgroundFetch: f }) => { for (const id of await f.getIds()) await (await f.get(id)).abort(); })');
  await still();
  await b.until('it to be given up', async () => !(await b.run('!!document.querySelector("[data-coming]")')));
  free();
  await wait(500);
  expect(await files_()).toEqual(before);
  expect(await shelved('A Third Book')).toBe(false);
  expect(inParts()).toBe(1);
  fine();
});
