// What a package says of its book, and how it takes its place, whether it came in a file (`Library.tsx`) or from Koofr (`bring.ts`).
import { isEpub, openBook } from './book';
import { sendSoon } from './koofr';
import { tr } from './lang';
import { completed } from './marks';
import { reviewOf } from './old';
import { Shelved, complete, forgetAnswered, forgetFigures, forgetKept, keepFile, kept, local } from './store';

export const said = (e: unknown) => (e instanceof DOMException && e.name === 'QuotaExceededError' ? tr`não há espaço no aparelho` : e instanceof Error ? e.message : String(e));

export interface Pack { file: File; title: string; authors: string; year: number; pages: number; epub: boolean; pdfSize: number; attachment?: string; made?: string; answered?: string[]; review?: Shelved['review']; adjusted?: Shelved['adjusted'] }

/** Why a package cannot take the place of the one of a book that is here. */
export const refused = (old: Shelved | undefined, pack: Pack | null) =>
  !pack || old?.attachment === undefined ? '' : pack.attachment === undefined ? tr`O pacote de “${pack.title}” é mais antigo que o que já está aqui. Gere-o de novo no computador.`
    // Its highlights went to one library, and would seem to be lost in another.
    : old.attachment && old.attachment !== pack.attachment ? tr`“${pack.title}” está ligado a outro ${pack.epub ? 'EPUB' : 'PDF'} do Zotero, talvez de outra biblioteca. Se quiser mesmo trocar, exclua o livro do aparelho antes.` : '';

export async function packOf(file: File): Promise<Pack> {
  const book = await openBook(file);
  return { file, title: book.work.title, authors: book.work.authors ?? '', year: book.work.year, pages: book.contents.length, epub: isEpub(book), pdfSize: book.file.size, attachment: book.file.attachment, made: book.made, answered: book.answered, review: reviewOf(book), adjusted: book.adjusted };
}
export const aboutPack = (p: Pack) => ({ title: p.title, authors: p.authors, year: p.year, pages: p.pages, epub: p.epub, packSize: p.file.size, attachment: p.attachment, made: p.made, answered: p.answered ?? [], review: p.review, adjusted: p.adjusted });
export const fresh = (id: string, title: string, pdfSize: number): Shelved => ({ id, title, authors: '', year: 0, pages: 0, pdfSize, packSize: 0, added: new Date().toISOString(), opened: '', place: null, zoom: 1 });

/** Puts a package in its place, and gives to what was done here before what this one has and the old one did not. */
export async function keepPack(id: string, pack: Pack) {
  await keepFile(id, 'stacks', local(pack.file), () => {});
  await settlePack(id, pack);
}
/** The second half of it, for a package that is in its place already. */
export async function settlePack(id: string, pack: Pack) {
  await forgetAnswered(id, pack.answered);
  if (pack.review) await forgetKept(id, pack.review);
  if (pack.adjusted) await forgetFigures(id, { adjusted: pack.adjusted });
  sendSoon();
  if (pack.attachment !== undefined) await complete(id, completed((await openBook(pack.file)).contents, (await kept(id)).changes));
}
