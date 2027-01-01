// A Koofr of our own, which the browser is made to find in place of the real one, and what a test does with it.
import { createHash } from 'node:crypto';
import { FILE, PICTURE } from '../src/boards';
import type { FigureMark } from '../src/figures';
import type { Request } from '../src/requests';
import { idOf } from '../src/store';
import { pack } from './book';
import { wait } from './browser';
import { b, boxed, closeSettings, press } from './setup';

// As the real one answered to `bun run koofr`.
const [USER, PASSWORD] = ['leitora@exemplo.org', 'senha de aplicação'];
const FOLDER = '/Leitor do Stacks/';
export const files = new Map<string, Uint8Array>();
const nothing = () => ({
  /** What was asked. */
  asked: [] as { url: string; range?: string }[],
  /** What the tablet said that it has, the last time and how many times. */
  told: { times: 0, books: [] as { id: string; title: string; attachment: string; size: number; made: string }[] },
  /** What the user said there of the citations, the same way. */
  requests: { times: 0, all: [] as Request[] },
  /** What each device wrote, by the name of the file. */
  written: {} as Record<string, { books?: unknown[]; requests?: Request[]; renoted?: Request[]; figures?: FigureMark[]; moved?: boolean }>,
  /** The boards and the pictures that a device sent, in order. */
  sent: [] as string[],
  /** Does something in the middle: gives false for the answer to be lost, or a number to answer with that error. */
  /** Whether it gives addresses that open without the password, which the browser needs to bring a file by itself. */
  links: false,
  before: (() => {}) as (name: string, range?: string) => boolean | number | void | Promise<void>,
});
export const koofr = nothing();

/** Puts it in the place of the real one. */
export async function start() {
  files.clear();
  Object.assign(koofr, nothing());
  await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://app.koofr.net/*' }] });
  b.on('Fetch.requestPaused', async ({ requestId, networkId, request }) => {
    const headers = Object.fromEntries(Object.entries(request.headers as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const url = new URL(request.url);
    const name = url.searchParams.get('path')?.replace(FOLDER, '') ?? '';
    const answer = (responseCode: number, body: Uint8Array | string = '') => b.send('Fetch.fulfillRequest', {
      requestId, responseCode, body: Buffer.from(body).toString('base64'),
      responseHeaders: Object.entries({ 'Access-Control-Allow-Origin': headers.origin ?? '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Authorization, Range' }).map(([name, value]) => ({ name, value })),
    }).catch(() => {}); // the page was left
    if (request.method === 'OPTIONS') return answer(200);
    koofr.asked.push({ url: request.url, range: headers.range });
    if (headers.authorization !== `Basic ${Buffer.from(`${USER}:${PASSWORD}`).toString('base64')}`) return answer(401);
    const wrong = await koofr.before(url.searchParams.get('filename') ?? name, headers.range);
    if (wrong === false) return b.send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' }).catch(() => {});
    if (typeof wrong === 'number') return answer(wrong);
    if (url.pathname === '/api/v2.1/mounts') return answer(200, JSON.stringify({ mounts: [{ id: 'other', isPrimary: false }, { id: 'm-1', isPrimary: true }] }));
    if (request.method === 'POST') {
      const { filename, overwrite, autorename } = Object.fromEntries(url.searchParams);
      if (url.pathname !== '/content/api/v2.1/mounts/m-1/files/put' || !(/^(tablet|pedidos)-[0-9a-f]{8}\.json$/.test(filename) || FILE.test(filename) || PICTURE.test(filename)) || overwrite !== 'true' || autorename !== 'false') return answer(400);
      if (filename.endsWith('.stacks')) { // the text of the request would spoil it
        const bytes = Buffer.concat((request.postDataEntries ?? []).map((e: { bytes?: string }) => Buffer.from(e.bytes ?? '', 'base64')));
        const [from, to] = [bytes.indexOf('\r\n\r\n') + 4, bytes.lastIndexOf('\r\n--')];
        if (bytes[from] !== 0x1f || to < from) return answer(400);
        files.set(filename, new Uint8Array(bytes.subarray(from, to)));
        koofr.sent.push(filename);
        return answer(200, '{}');
      }
      const { postData } = request.postData ? request : await b.send('Network.getRequestPostData', { requestId: networkId });
      const said = JSON.parse(/\{.*\}/s.exec(postData)![0]);
      if (said.format !== 1 || !/^\d{4}-.*T[\d:]+Z$/.test(said.at)) return answer(400);
      koofr.written[filename] = said;
      if (filename.startsWith('tablet')) koofr.told = { times: koofr.told.times + 1, books: said.books };
      else koofr.requests = { times: koofr.requests.times + 1, all: [...said.requests, ...said.renoted ?? []] };
      return answer(200, '{}');
    }
    const wrote = new Map(Object.entries(koofr.written).map(([n, said]) => [n, new TextEncoder().encode(JSON.stringify(said))]));
    if (url.pathname === '/api/v2.1/mounts/m-1/files/list' && url.searchParams.get('path') === FOLDER.slice(0, -1)) {
      return answer(200, JSON.stringify({ files: [...files, ...wrote].map(([name, bytes]) => ({ name, type: 'file', size: bytes.length, modified: 0, hash: createHash('md5').update(bytes).digest('hex') })) }));
    }
    if (koofr.links && url.pathname === '/api/v2.1/mounts/m-1/files/download' && files.has(name)) return answer(200, JSON.stringify({ link: `https://app.koofr.net/content/files/get/${encodeURIComponent(name)}?base=token` }));
    const file = files.get(name) ?? wrote.get(name);
    if (url.pathname !== '/content/api/v2.1/mounts/m-1/files/get' || !file) return answer(404, '{"error":{"code":"NotFound"}}');
    const range = /^bytes=(\d+)-(\d+)$/.exec(headers.range ?? '');
    return range ? answer(206, file.slice(Number(range[1]), Number(range[2]) + 1)) : answer(200, file);
  });
}

/** Leaves a book there, as `pack/send.py` does. */
export const leave = (title: string, file: Uint8Array, made: string, marks: Parameters<typeof pack>[2] = [], more: Parameters<typeof pack>[6] = {}) =>
  put(title, file, made, pack(12, file.length, marks, title, 'ATTACH22', made, more));
export async function put(title: string, file: Uint8Array, made: string, package_: Uint8Array, kind = 'pdf') {
  const id = await idOf(new File([file as Uint8Array<ArrayBuffer>], 'x'));
  const name = `${title} [${id.slice(0, 6)}]`;
  files.set(`${name}.${kind}`, file);
  files.set(`${name}.stacks`, package_);
  const index = files.has('livros.json') ? JSON.parse(new TextDecoder().decode(files.get('livros.json'))) : { format: 1, books: [] };
  index.books = [...index.books.filter((o: { id: string }) => o.id !== id), {
    id, title, authors: 'Nobody', year: 2000, attachment: 'ATTACH22', made, content: made,
    pdf: { name: `${name}.${kind}`, size: file.length }, package: { name: `${name}.stacks`, size: package_.length, sha256: createHash('sha256').update(package_).digest('hex') },
  }];
  files.set('livros.json', new TextEncoder().encode(JSON.stringify(index)));
  return name;
}
/** Comes into Koofr, in the settings, which stay open if it is refused. */
export async function enter(password = PASSWORD) {
  if (!(await boxed())) await press('Configurações');
  await b.until('the form', () => b.run('!!document.querySelector("[aria-label^=E-mail]")'));
  for (const [label, typed] of [['E-mail do Koofr', USER], ['Senha de aplicativo do Koofr', password]]) {
    await b.run(`(() => { const i = document.querySelector('[aria-label="${label}"]'); i.focus(); i.select(); })()`);
    await b.send('Input.insertText', { text: typed });
  }
  await press('Entrar no Koofr');
  await still();
  if (!(await b.run('!!document.querySelector("[aria-label^=E-mail]")'))) await closeSettings();
}
/** Until it is neither looking nor downloading. */
export async function still(ms = 20000) {
  await wait(150);
  await b.until('Koofr', () => b.run('!document.querySelector("[role=status]") && !document.querySelector("[data-looking]")'), ms);
  await wait(150);
}
/** The same files, for the programs of the computer: `COTEJO_KOOFR_URL` is its address. */
export const serve = () => Bun.serve({
  port: 0, hostname: '127.0.0.1',
  async fetch(request) {
    const url = new URL(request.url);
    const asked = url.searchParams;
    const what = `${request.method} ${url.pathname.replace('/api/v2.1/mounts/m-1/files/', '')}`;
    if (what === 'GET /api/v2.1/mounts') return Response.json({ mounts: [{ id: 'm-1', isPrimary: true, spaceTotal: 10240, spaceUsed: 1 }] });
    if (what === 'GET list') return Response.json({ files: asked.get('path') === '/' ? [{ name: FOLDER.slice(1, -1), type: 'dir' }] : [...files].map(([name, bytes]) => ({ name, type: 'file', size: bytes.length, hash: createHash('md5').update(bytes).digest('hex') })) });
    if (what === 'POST /contentput') {
      files.set(asked.get('filename')!, new Uint8Array(await ((await request.formData()).get('file') as File).arrayBuffer()));
      return Response.json({});
    }
    const file = files.get(asked.get('path')!.replace(FOLDER, ''));
    const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.get('range') ?? '');
    if (what !== 'GET /contentget' || !file || !range) return new Response('{}', { status: 404 });
    return new Response(file.slice(Number(range[1]), Number(range[2]) + 1), { status: 206 });
  },
});
