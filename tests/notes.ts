// What the tests of the reading note do in it.
import { wait } from './browser';
import { b, press } from './setup';
import { addPack, connectTo, panel, read, syncNow, zotero } from './zotero';

export const TAG = [{ tag: '_cotejo-nota' }];
export const notes = () => b.run<string>('document.querySelector("[data-notes]")?.innerText ?? ""');
export const written = () => b.run<string>('document.querySelector("#nota-de-leitura")?.innerHTML ?? ""');
export const plain = () => b.run<string>('document.querySelector("#nota-de-leitura")?.innerText ?? ""');
export const status = () => b.run<string>('document.querySelector("[data-note-status]")?.innerText ?? ""');
/** Writes where the cursor of the note is, and waits until it is kept in the device. */
export async function say(what: string) {
  await b.run('(() => { const n = document.querySelector("#nota-de-leitura"); n.focus(); getSelection().selectAllChildren(n.lastElementChild); getSelection().collapseToEnd(); })()'); // as with a finger, at the end
  await b.send('Input.insertText', { text: what });
  await wait(100);
  await b.until('the note to be kept', async () => (await status()).startsWith('Guardada'));
}
export const show = async () => { if (!(await b.run('!!document.querySelector("[data-notes]")'))) { if (!(await b.run('!!document.querySelector("[aria-label=\\"Listas do livro\\"]")'))) await press('Painel'); await press('Notas'); } await b.until('the notes', () => b.run('!!document.querySelector("[data-notes]")')); };
export const syncing = async () => { await panel(); await syncNow(); await show(); };
export async function start() { await press('Escrever a nota de leitura'); await b.until('the editor', () => b.run('!!document.querySelector("#nota-de-leitura")')); }
export const mine = () => zotero.notes.filter((n) => n.tags.some((t: { tag: string }) => t.tag === '_cotejo-nota'));
export async function reading(marks: Parameters<typeof addPack>[0] = [[1, 6, 0, 3]], sending = true) {
  await addPack(marks);
  await connectTo(sending);
  await read();
  await panel();
  await syncNow();
  await show();
}
