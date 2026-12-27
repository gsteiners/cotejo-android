// The addresses that lead to a highlight from outside, as the links of a card in a drawing. They go by the keys of Zotero, as those of Cotejo
// (`frontend/src/reader/links.ts` there). Such links are in the drawings of the user: never change their shape. No page, database or network.

/** The page is for when the highlight is gone; 0 when it has none, as in an EPUB. */
export interface MarkLink { highlight: string; file: string; page: number }

const asked = ({ highlight, file, page }: MarkLink) => new URLSearchParams({ destaque: highlight, arquivo: file, ...(page ? { p: String(page) } : {}) });

/** Here. What comes after the `#` is not sent to the site. */
export const inReader = (l: MarkLink, reader: string) => `${reader}#${asked(l)}`;
/** In Cotejo, at the address where `start.ps1` opens it. */
export const inCotejo = (l: MarkLink) => `http://127.0.0.1:8000/#/leitor?${asked(l)}`;

const KEY = /^[A-Z0-9]{8}$/;
/** What the address of the page asks for, or null if it is nothing of this. */
export function linkIn(hash: string): MarkLink | null {
  const said = new URLSearchParams(hash.replace(/^#/, ''));
  const [highlight, file] = [said.get('destaque') ?? '', said.get('arquivo') ?? ''];
  return KEY.test(highlight) && KEY.test(file) ? { highlight, file, page: Math.max(0, Math.trunc(Number(said.get('p')) || 0)) } : null;
}

/** The book of a file of Zotero among those here: the last one opened, if there are two. */
export const holding = <B extends { attachment?: string; opened: string }>(books: B[], file: string): B | undefined => books.filter((b) => b.attachment === file).sort((a, b) => (a.opened < b.opened ? 1 : -1))[0];
