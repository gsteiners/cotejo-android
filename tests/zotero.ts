// A zotero.org of our own. What it accepts and answers was taken from the code of the real one (github.com/zotero/dataserver).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { codebook, inZotero, pack } from './book';
import { wait } from './browser';
import { add, agree, at, b, boxed, closeSettings, folder, inSettings, press, settled, text, tile } from './setup';

export const KEY = 'aTestKey0123456789abcdef';
export const ATTACHMENT = 'ATTACH22';
export const WORK = 'WORKAA22';
export type Data = Record<string, any>;

class Zotero {
  version = 10;
  items = new Map<string, Data>();
  /** The notes of the library, which a key may not be allowed to read. */
  notes: Data[] = [];
  readsNotes = true;
  /** What was asked, without the headers. */
  asked: { method: string; url: string; body: any }[] = [];
  key = KEY;
  writes = true;
  attachment = ATTACHMENT;
  /** What the attachment is in; empty when it is alone in the library. */
  work = WORK;
  /** Whether the attachment is an EPUB, whose highlights have another kind of place. */
  epub = false;
  /** The real one writes notes again in its own way, with what it does not allow taken away. */
  cleans = (html: string) => html;
  /** Does something in the middle: gives false for the answer to be lost. */
  before = async (_: string): Promise<boolean | void> => {};
  after = async (_: string): Promise<boolean | void> => {};

  /** A change made in the computer. */
  edit(key: string, what: Data) { this.items.set(key, { ...this.items.get(key), ...what, key, version: ++this.version }); }
  /** A note under the work, made or changed in the computer. */
  note(key: string, what: Data) {
    const old = this.notes.find((n) => n.key === key);
    const note = { itemType: 'note', parentItem: this.work, note: '', dateAdded: '2026-02-01T00:00:00Z', dateModified: '2026-02-01T00:00:00Z', tags: [], ...old, ...what, key, version: ++this.version };
    this.notes = [...this.notes.filter((n) => n !== old), note];
  }
  noteOf = (key: string) => this.notes.find((n) => n.key === key);
  posts() { return this.asked.filter((a) => a.method === 'POST'); }

  answer(method: string, url: URL, headers: Record<string, string>, body: any): { status: number; body?: unknown; headers?: Record<string, string> } {
    const versions = () => ({ 'Last-Modified-Version': String(this.version) });
    if (headers['zotero-api-key'] !== this.key) return { status: 403, body: 'Forbidden' };
    if (url.pathname === '/keys/current') return { status: 200, body: { key: this.key, userID: 77, username: 'leitora de teste', access: { user: { library: true, ...(this.readsNotes && { notes: true }), write: this.writes } } } };
    if (method === 'GET') {
      const asked = url.searchParams;
      const list = (all: Data[]) => {
        if (Number(headers['if-modified-since-version'] ?? -1) >= this.version) return { status: 304, headers: versions() };
        const start = Number(asked.get('start'));
        return { status: 200, headers: { ...versions(), 'Total-Results': String(all.length) }, body: all.slice(start, start + Number(asked.get('limit'))) };
      };
      const whole = (all: Data[]) => all.map((data) => ({ key: data.key, version: data.version, data }));
      if (url.pathname === '/users/77/tags') { // also of what is in the trash; one tag comes once for each type
        if (asked.get('qmode')?.toLowerCase() !== 'startswith') return { status: 400, body: "Invalid 'qmode' value" };
        const tags = new Map([...this.items.values()].flatMap((d) => (d.tags ?? []) as Data[]).map((t) => [`${t.tag}|${t.type ?? 0}`, { tag: t.tag, meta: { type: t.type ?? 0 } }]));
        return list([...tags.values()].filter((t) => t.tag.toLowerCase().startsWith(asked.get('q')!)));
      }
      // By tag, one of some: of any kind of item, highlights too, and with no difference between capitals or accents.
      if (url.pathname === '/users/77/items' && !asked.has('itemType')) {
        const plain = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
        const wanted = asked.get('tag')!.split(/\s+\|\|\s+/).map(plain);
        return list(whole([...this.items.values()].filter((d) => (asked.get('includeTrashed') === '1' || !d.deleted) && d.tags?.some((t: Data) => wanted.includes(plain(t.tag))))));
      }
      // The notes are left out, without a word, when the key does not read them.
      if (url.pathname === '/users/77/items' && asked.get('itemType') === 'note') return list(whole(this.readsNotes ? this.notes.filter((n) => !n.deleted && n.tags.some((t: Data) => t.tag === asked.get('tag'))) : []));
      const [, one, children] = /^\/users\/77\/items\/([A-Z0-9]{8})(\/children)?$/.exec(url.pathname) ?? [];
      const of = (item: string) => (item && asked.get('itemType') === 'note' ? list(whole(this.readsNotes ? this.notes.filter((n) => n.parentItem === item && !n.deleted) : [])) : null);
      if (children && one !== this.attachment) return (one === this.work && of(one)) || { status: 404, body: 'Item not found' };
      if (one && !children) {
        const data = one === this.attachment ? { key: one, version: 1, itemType: 'attachment', ...(this.work && { parentItem: this.work }) } : this.items.get(one) ?? (this.readsNotes ? this.noteOf(one) : undefined);
        return data ? { status: 200, headers: { 'Last-Modified-Version': String(data.version) }, body: { key: one, version: data.version, data } } : { status: 404, body: 'Item does not exist' };
      }
      if (url.pathname !== `/users/77/items/${this.attachment}/children`) return { status: 404, body: 'Item not found' };
      return list(whole([...this.items.values()].filter((d) => (d.parentItem ?? this.attachment) === this.attachment && (asked.get('includeTrashed') === '1' || !d.deleted))));
    }
    if (!this.writes) return { status: 403, body: 'Write access denied' };
    if (headers['content-type'] !== 'application/json' || body.length > 50) return { status: 400, body: 'Invalid' };
    const report = { successful: {} as Data, success: {} as Data, unchanged: {} as Data, failed: {} as Data };
    body.forEach((sent: Data, n: number) => {
      const note = this.notes.find((o) => o.key === sent.key);
      const old = note ?? this.items.get(sent.key);
      const fail = (code: number, message: string) => { report.failed[n] = { key: sent.key, code, message }; };
      if (old && old.version > sent.version) return fail(412, `Item has been modified since specified version (expected ${sent.version}, found ${old.version})`);
      if (!old && sent.version > 0) return fail(404, "Item doesn't exist");
      if (!old && sent.itemType !== 'note' && (sent.itemType !== 'annotation' || sent.parentItem !== this.attachment)) return fail(400, 'Annotation must have a parent item');
      if (sent.itemType === 'note' && sent.parentItem && sent.parentItem !== this.work) return fail(409, `Parent item ${sent.parentItem} not found`);
      if (sent.note?.length > 250000) return fail(413, 'Note is too long');
      const kind = sent.annotationType ?? old?.annotationType;
      if ('annotationText' in sent && !['highlight', 'underline'].includes(kind)) return fail(400, "Field 'annotationText' can only be set for highlight and underline annotations");
      if (kind === 'image' && this.epub) return fail(400, 'Image annotations are only for PDFs');
      if ('annotationSortIndex' in sent && !(this.epub ? /^\d{5}\|\d{8}$/ : /^\d{5}\|\d{6}\|\d{5}$/).test(sent.annotationSortIndex)) return fail(400, `Invalid sortIndex '${sent.annotationSortIndex}'`);
      if (sent.annotationColor && !/^#[0-9a-f]{6}$/.test(sent.annotationColor)) return fail(400, 'annotationColor must be a hex color');
      if (sent.tags?.some((t: Data) => !t.tag || [...t.tag].length > 255)) return fail(413, 'Tag too long');
      if ('deleted' in sent && ![0, 1, true, false].includes(sent.deleted)) return fail(400, "'deleted' must be a boolean");
      const data = { ...(!old && sent.itemType === 'note' && { dateAdded: '2026-12-24T00:00:00Z' }), ...old, ...sent };
      if ('note' in sent) data.note = this.cleans(sent.note);
      if (data.deleted) data.deleted = true; else delete data.deleted;
      if (old && JSON.stringify({ ...data, version: 0 }) === JSON.stringify({ ...old, version: 0 })) { report.unchanged[n] = sent.key; return; }
      data.version = ++this.version;
      if (data.itemType === 'note') this.notes = [...this.notes.filter((o) => o !== note), data];
      else this.items.set(sent.key, data);
      report.successful[n] = { key: sent.key, version: data.version, data };
    });
    return { status: 200, headers: versions(), body: report };
  }
}
export let zotero = new Zotero();

/** Makes a new one, and puts it where the browser of this test looks for the real one. */
export async function open() {
  zotero = new Zotero();
  await b.send('Fetch.enable', { patterns: [{ urlPattern: 'https://api.zotero.org/*' }] });
  b.on('Fetch.requestPaused', async ({ requestId, request }) => {
    const headers = Object.fromEntries(Object.entries(request.headers as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v]));
    const body = request.postData ? JSON.parse(request.postData) : undefined;
    const own = zotero;
    const lost = () => b.send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' }).catch(() => {});
    if (request.method !== 'OPTIONS') {
      own.asked.push({ method: request.method, url: request.url, body });
      if (await own.before(request.method) === false) return lost();
    }
    const answer = request.method === 'OPTIONS' ? { status: 200, body: '' } : own.answer(request.method, new URL(request.url), headers, body);
    if (request.method !== 'OPTIONS' && await own.after(request.method) === false) return lost();
    await b.send('Fetch.fulfillRequest', {
      requestId, responseCode: answer.status, body: btoa(unescape(encodeURIComponent(answer.body === undefined ? '' : JSON.stringify(answer.body)))),
      responseHeaders: Object.entries({
        'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type, If-Modified-Since-Version, Zotero-API-Key, Zotero-API-Version',
        'Access-Control-Expose-Headers': 'Backoff, Last-Modified-Version, Retry-After, Total-Results', 'Content-Type': 'application/json', ...answer.headers,
      }).map(([name, value]) => ({ name, value: String(value) })),
    }).catch(() => {}); // the page was left
  });
}

// --------------------------------------------------------------------------- what the tests of it do

type Marks = Parameters<typeof pack>[2];
/** Puts in the library a package that knows Zotero, and in Zotero the highlights that it has. */
export async function addPack(marks: Marks = [], { made, attachment = ATTACHMENT }: { made?: string; attachment?: string } = {}) {
  const size = readFileSync(join(folder, 'book.pdf')).length;
  writeFileSync(join(folder, 'zotero.stacks'), pack(12, size, marks, 'An Invented Book', attachment, made));
  await add('zotero.stacks');
}
export const inTheComputer = (key: string, where: Parameters<typeof inZotero>, more: Data = {}) =>
  zotero.edit(key, { itemType: 'annotation', parentItem: ATTACHMENT, annotationType: 'highlight', annotationComment: '', annotationColor: '#ffd400', tags: [], ...inZotero(...where), ...more });

/** Connects the account, in the settings when it is in the library. */
export const connectTo = (sending = true) => inSettings(async () => {
  await b.run('document.querySelector("[aria-label^=Chave]").focus()');
  await b.send('Input.insertText', { text: zotero.key });
  await press('Conectar');
  await b.until('the account', async () => (await text()).includes('leitora de teste'));
  if (sending) { await b.run('document.querySelector("[aria-label=Zotero] input[type=checkbox]").click()'); await agree(); }
  await still();
});
/** Until there is nothing going on with Zotero. */
export async function still() {
  await b.until('Zotero', () => b.run(`(() => {
    const button = [...document.querySelectorAll('button')].find((e) => /^Sincroniza(r agora|ndo…)$/.test(e.innerText));
    return button ? !button.disabled : !document.querySelector('[data-connection=busy]');
  })()`));
  await wait(150);
}
/** In the library, its box is opened for that, and closed after it. */
export async function syncNow() {
  const outside = !(await boxed()) && await b.run<boolean>('!!document.querySelector("input[type=file]")');
  if (outside) await tile('Zotero');
  await b.until('the account', () => b.run('document.body.innerText.includes("Sincronizar agora")'));
  await press('Sincronizar agora');
  await wait(100);
  await still();
  if (outside) await closeSettings();
}
/** The book, opened from the library, with the panel of Zotero on the side. */
export async function read() { await press('An Invented Book'); await settled(); }
export const panel = async () => { if (!(await b.run('!!document.querySelector("[aria-label=Zotero]")'))) await press('Zotero'); await still(); };
export const marks = (color: string) => b.run<number>(`[...document.querySelectorAll('[data-page] > .cover')].filter((e) => e.style.background === "${color}").length`);
export const [RED, YELLOW, BLUE] = ['rgb(255, 102, 102)', 'rgb(255, 212, 0)', 'rgb(46, 168, 229)'];
export async function mark(line: number) { await b.drag(await at(line, 0), [await at(line, 3)], { hold: 600 }); await press('Destacar em vermelho'); }
export async function write(comment: string) {
  await b.run('(() => { const t = document.querySelector("textarea"); t.focus(); t.setSelectionRange(9999, 9999); })()');
  await b.send('Input.insertText', { text: comment });
  await wait(100);
}
/** Waits for something in Zotero, asking the page meanwhile: a browser without a window that nobody asks anything may sleep, and its timers with it. */
export const arrives = (what: string, get: () => unknown) => b.until(what, async () => { await b.run('0'); return get(); }, 20000);
/** The next thing sent arrives in Zotero, but its answer comes late, when it is let `go`, or never comes. */
export function unanswered(how: 'late' | 'lost') {
  let [came, go] = [false, () => {}];
  const held = new Promise<void>((r) => { go = r; });
  zotero.after = async (method) => {
    if (method !== 'POST' || came) return;
    came = true;
    if (how === 'lost') return false;
    await held;
  };
  return { arrived: async () => { await arrives('it to arrive', () => came); await wait(150); }, go };
}
export const only = () => { if (zotero.items.size !== 1) throw new Error(`${zotero.items.size} highlights in Zotero`); return [...zotero.items.values()][0]; };

/** Puts the codebook in the library, in place of the one there. */
export function noteOfCodes(codes: string[], meta: Data = {}) {
  zotero.notes = [{ key: 'CODEBK22', version: ++zotero.version, itemType: 'note', dateAdded: '2026-01-01T00:00:00Z', note: codebook(codes, meta), tags: [{ tag: '_qda-codes-codebook' }] }];
}
