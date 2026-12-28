// Brings the board, which is a file apart, beside the reader: it is asked for the first time a board is opened, and then it is kept with the program
// (`sw.js`), to open without internet. Only what has the SHA-256 that the reader was built with is run.
import { board } from 'virtual:board';
import { tr } from '../lang';

const AT = `./quadro/${board.file}`;
/** That of `sw.js`, which brings the file of the next version together with it if this one was ever used. */
const kept = async () => ('caches' in window ? caches.open(`stacks-leitor-${document.documentElement.dataset.version}`) : null);
const isWhole = async (body: ArrayBuffer) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', body))].map((b) => b.toString(16).padStart(2, '0')).join('') === board.hash;

export const size = board.size;
type Program = typeof import('./index');
let bringing: Promise<Program> | undefined;
export const bring = () => (bringing ??= load().catch((e) => { bringing = undefined; throw e; }));

async function load(): Promise<Program> {
  const cache = await kept().catch(() => null);
  let body = await cache?.match(AT).then((there) => there?.arrayBuffer());
  if (!body || !(await isWhole(body))) {
    await cache?.delete(AT); // or the service worker would give the same one again
    let answer: Response;
    try {
      answer = await fetch(AT, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(120_000) });
      body = await answer.arrayBuffer();
    } catch { throw new Error(tr`O quadro ainda não está neste aparelho, e não consegui baixá-lo. Veja a internet e tente de novo.`); }
    if (answer.status === 404) throw new Error(tr`O site já não tem o quadro desta versão do leitor. Veja se há uma versão nova na biblioteca.`);
    if (!answer.ok) throw new Error(tr`O site respondeu com um erro (${answer.status}). Tente de novo.`);
    if (!(await isWhole(body))) throw new Error(tr`O quadro chegou com defeito e foi descartado. Tente de novo.`);
    await cache?.put(AT, new Response(body, { headers: { 'content-type': 'text/javascript' } })).catch(() => {}); // it opens all the same, and comes again the next time
  }
  const address = URL.createObjectURL(new Blob([body], { type: 'text/javascript' }));
  try { return await import(/* @vite-ignore */ address); } finally { URL.revokeObjectURL(address); }
}
