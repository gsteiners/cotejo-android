// The cleaning of the notes of Zotero, in the browser, and the same as in Cotejo, whose code is run beside it.
import { beforeAll, expect, test } from 'bun:test';
import { existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { b, folder } from './setup';

const COTEJO = resolve(process.env.COTEJO_DIR ?? join(import.meta.dir, '../../cotejo'), 'backend');
let program = '';
beforeAll(async () => {
  const entry = join(folder, 'note.ts');
  writeFileSync(entry, `import * as note from ${JSON.stringify(resolve(import.meta.dir, '../src/noteHtml.ts').replaceAll('\\', '/'))};\nObject.assign(globalThis, { note });`);
  const built = await Bun.build({ entrypoints: [entry], target: 'browser', format: 'iife' });
  if (!built.success) throw new Error(String(built.logs));
  program = await built.outputs[0].text();
});
type Clean = { html: string; whole: boolean };
async function here(notes: string[]): Promise<{ plain: Clean; shown: Clean }[]> {
  await b.run(`${program};0`);
  return b.run(`${JSON.stringify(notes)}.map((n) => ({ plain: note.clean(n), shown: note.clean(n, true) }))`);
}
const same = async (x: string, y: string) => { await b.run(`${program};0`); return b.run<boolean>(`note.same(${JSON.stringify(x)}, ${JSON.stringify(y)})`); };
async function inCotejo(notes: string[]): Promise<{ plain: Clean; shown: Clean }[]> {
  const code = 'import json, sys\nfrom app.services.note_html import clean\nprint(json.dumps([{"plain": clean(n)._asdict(), "shown": clean(n, True)._asdict()} for n in json.loads(sys.stdin.buffer.read())]))';
  const child = Bun.spawn(['uv', 'run', '--frozen', '--project', COTEJO, 'python', '-c', code], { cwd: COTEJO, stdin: new Blob([JSON.stringify(notes)]), stdout: 'pipe', stderr: 'pipe' });
  const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  if (await child.exited) throw new Error(err);
  return JSON.parse(out);
}

const WRITTEN = [
  '', '<p></p>', 'solto', '<p>Um  palco\n vazio </p>\n<p></p>', '<div class="zotero-note znv1"><div data-schema-version="9"><h1>O palco</h1>\n<p>Texto &amp; <b>negrito <i>e itálico</i></b></p></div></div>',
  '<p><em>a</em><strong><em>b</em></strong> <strong>c</strong></p>', '<p>um<br>dois <br> três<br></p>', '<p>&nbsp;a&nbsp;b &nbsp; c</p>', '<p>"aspas" &lt;tag&gt; \'x\'</p>',
  '<ul><li>um</li><li><p>dois</p><ul><li>dentro</li></ul></li></ul>', '<ol start="3"><li>três</li></ol>', '<ol start="1"><li>um</li></ol>', '<ul>solto<li>a</ul>', '<li>sem lista</li>', '<ul></ul>',
  '<blockquote>direto</blockquote>', '<blockquote><p>“Fala” <a href="zotero://open-pdf/library/items/ATTACH22?page=1&amp;annotation=MARK0002">(Hale, 1990, p. 12)</a></p></blockquote>', '<blockquote></blockquote>',
  '<p><a href="javascript:alert(1)">mau</a> <a href=" https://exemplo.org/a?b=1&amp;c=\'2\' " title="x" rel="noopener">bom</a> <a>nada</a></p>', '<p><a href="mailto:a@b.c">correio</a><a href="ftp://x.y">não</a></p>',
  '<p style="text-align: center">ao centro</p>', '<p dir="ltr">ltr</p><p dir="rtl">rtl</p>', '<h7>?</h7>', '<h2 id="x">com id</h2>',
  '<p><span style="color: #F00">vermelho</span><span style="color: rgb(255,0,0)">igual</span><span style="background-color: #ffd40080">fundo</span><span style="color: red">nome</span></p>',
  '<p><span style="font-weight: 700; font-style: italic; text-decoration: underline">tudo</span><span style="text-decoration: line-through">risco</span><span>nu</span></p>',
  '<p><span class="citation" data-citation="%7B%7D">(<span class="citation-item">Hale, 1990</span>)</span></p>', '<p><span class="highlight" data-annotation="%7B%7D">“dentro”</span></p>', '<p><img alt="" data-attachment-key="PICT2222" width="10"> depois</p>',
  '<script>window.ran = 1</script><p>a</p>', '<p>a</p><script>window.ran = 1</script>', '<style>p{}</style>', '<p onclick="window.ran = 1">a</p>', '<img src="x" onerror="window.ran = 1">', '<svg onload="window.ran = 1"><text>s</text></svg><p>b</p>', '<iframe src="https://exemplo.org"></iframe><p>c</p>',
  '<table><tbody><tr><th>a</th><td><p>b</p><p>c</p></td></tr></tbody></table><p>fim</p>', '<pre>um\n  dois</pre>', '<p>um<p>dois', '<div>solto<p>p</p>solto</div>', '<b><p>dentro de marca</p></b>', '<section><header>x</header></section>',
  '<p>a<!-- nada -->b</p>', '<hr><p>x</p><hr/>', '<p>H<sub>2</sub>O<sup>3</sup> <code>x &lt; y</code> <del>d</del><strike>e</strike><s>f</s><u>g</u><cite>h</cite></p>', '<p>Cafe\u0301 \u0007sino</p>', '<dl><dt>t</dt><dd>d</dd></dl>',
];

/** Notes made at random, of the pieces that the editor of Zotero writes and of some that it does not. */
function invented(count: number): string[] {
  let seed = 7;
  const n = (of: number) => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return Math.floor((seed / 2 ** 31) * of); };
  const one = <T>(of: T[]) => of[n(of.length)];
  const line = (deep = 0): string => Array.from({ length: 1 + n(4) }, () => {
    const inside = deep > 2 || n(3) ? one(['luz', ' palco ', 'a  b', '&amp;', ' ', 'é', '\n', '<br>', '&nbsp;', 'fim.']) : line(deep + 1);
    return one([(t: string) => t, (t: string) => t, (t: string) => `<strong>${t}</strong>`, (t: string) => `<em>${t}</em>`, (t: string) => `<b>${t}</b>`, (t: string) => `<u>${t}</u>`, (t: string) => `<sup>${t}</sup>`,
      (t: string) => `<span style="color: ${one(['#aabbcc', '#abc', 'rgb(1, 2, 3)', 'blue'])}">${t}</span>`, (t: string) => `<span style="background-color: #5fb23680;">${t}</span>`,
      (t: string) => (t.includes('<a') ? t : `<a href="${one(['https://exemplo.org/x', 'zotero://select/library/items/ABCD2345', '#aqui'])}">${t}</a>`), (t: string) => `<span class="x">${t}</span>`])(inside);
  }).join('');
  const block = (deep = 0): string => one([() => `<p>${line()}</p>`, () => `<p>${line()}</p>`, () => `<h${1 + n(6)}>${line()}</h${0}>`.replace(/^<h(\d)>(.*)<\/h0>$/s, '<h$1>$2</h$1>'), () => line(),
    () => (deep > 2 ? '' : `<blockquote>\n${blocks(deep + 1)}</blockquote>`), () => (deep > 2 ? '' : `<${'ul'}>${Array.from({ length: 1 + n(3) }, () => `<li>${n(2) ? line() : blocks(deep + 1)}</li>\n`).join('')}</ul>`),
    () => (deep > 2 ? '' : `<ol start="${n(3)}"><li>${blocks(deep + 1)}</li></ol>`), () => (deep > 2 ? '' : `<div>${blocks(deep + 1)}</div>`), () => '<hr>', () => '<p></p>', () => (deep || n(4) ? '' : `<table><tr><td>${line()}</td><td>x</td></tr></table>`)])();
  const blocks = (deep = 0): string => Array.from({ length: 1 + n(4) }, () => block(deep)).join(one(['', '\n']));
  return Array.from({ length: count }, () => (n(2) ? `<div data-schema-version="9">${blocks()}</div>` : blocks()));
}

test('a note keeps what is known, says when there is more, and nothing in it runs', async () => {
  const all = await here(WRITTEN);
  const of = (html: string) => all[WRITTEN.indexOf(html)];
  expect(of('<p>Um  palco\n vazio </p>\n<p></p>').plain).toEqual({ html: '<p>Um palco vazio</p>', whole: true });
  expect(of(WRITTEN[4]).plain).toEqual({ html: '<h1>O palco</h1>\n<p>Texto &amp; <strong>negrito <em>e itálico</em></strong></p>', whole: true });
  expect(of('<script>window.ran = 1</script><p>a</p>').shown).toEqual({ html: '<p>a</p>', whole: false });
  expect(of('<p onclick="window.ran = 1">a</p>').shown).toEqual({ html: '<p>a</p>', whole: false });
  expect(of(WRITTEN.find((n) => n.includes('javascript:'))!).plain.html).not.toContain('javascript');
  expect(of(WRITTEN.find((n) => n.includes('PICT2222'))!).shown).toEqual({ html: '<p>[imagem] depois</p>', whole: false });
  expect(of(WRITTEN.find((n) => n.startsWith('<table'))!).shown.html).toContain('<td><p>b</p>\n<p>c</p></td>');
  expect(await b.run('window.ran')).toBeUndefined();
  expect(await same('<p>a <b>b</b></p>', '<div data-schema-version="9"><p>a  <strong>b</strong></p>\n<p></p></div>')).toBe(true);
  expect(await same('<p>a</p>', '<p>b</p>')).toBe(false);
  expect(await same('<p>a</p>', '<p>a</p><table><tr><td></td></tr></table>')).toBe(false);
});

test.if(existsSync(COTEJO))('it is the same as in Cotejo', async () => {
  const notes = [...WRITTEN, ...invented(1500)];
  const [ours, theirs] = await Promise.all([here(notes), inCotejo(notes)]);
  const other = notes.flatMap((n, i) => (JSON.stringify(ours[i]) === JSON.stringify(theirs[i]) ? [] : [{ note: n, ours: ours[i], theirs: theirs[i] }]));
  expect(other.slice(0, 3)).toEqual([]);
  expect(ours.filter((c) => c.plain.whole).length).toBeGreaterThan(200); // and not only what is locked
});
