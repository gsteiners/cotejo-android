// The figures whose caption is in a highlight or in a citation, to be shown beside its text. The package says where each one is and what its caption is
// (`pack/captions.py`, `pack/pictures.py`); whose it is, is said here, as `of` in `figures.py` of Cotejo does: a change to one goes to the other. A highlight
// has the figure when it has any part of the caption. A citation, only when half of its passage is there, as the passages that Cotejo finds may go through
// the caption of a figure that has nothing to do with them. It has no page, database or network.
import type { Book } from './book';
import type { Box, Crop } from './marks';
import type { Picture } from './pictures';
import { Range, onPage } from './text';

/** A figure of a PDF, as the package has it. */
export interface Figure {
  /** Where its caption is or, if it is `alone`, the passage for which the user drew it, as Cotejo knows of no caption there. */
  caption: Range;
  page: number;
  /** In points of the page as it is seen. Without one, the user took the figure off: the caption has none. */
  box?: Box;
  /** It lies on its side: 1 when it is read upwards, and -1 downwards. */
  turn?: 1 | -1;
  /** The user drew it, or took it off. */
  mine?: true;
  alone?: true;
}
/** What is shown: a part of a page of a PDF, or a picture of an EPUB, with its caption. */
export type Shown = { caption: Range } & ({ crop: Crop; picture?: undefined } | { picture: Picture; crop?: undefined });

/** The figures of a passage. `cited` is that it is of a citation, and not of a highlight. */
export function figuresOf({ contents, figures = [] }: Pick<Book, 'contents' | 'figures'>, passage: Range, cited: boolean): Shown[] {
  const common = (other: Range) => contents.slice(passage[0][0] - 1, passage[1][0]).reduce((sum, page) => {
    const [a, b] = [onPage(passage, page), onPage(other, page)];
    return sum + (a && b ? Math.max(0, Math.min(a[1], b[1]) - Math.max(a[0], b[0])) : 0);
  }, 0);
  const lengthOf = (range: Range) => contents.slice(range[0][0] - 1, range[1][0]).reduce((sum, page) => { const on = onPage(range, page); return sum + (on ? on[1] - on[0] : 0); }, 0);
  const whole = lengthOf(passage);
  /** By their captions, as one figure may have many parts, and one caption many pictures. */
  const [labelled, alone] = [new Map<string, { shared: number; shown: Shown[] }>(), [] as Shown[]];
  const put = (caption: Range, shown: Shown | null) => {
    const shared = common(caption);
    if (!shared) return;
    const key = caption.flat().join();
    if (!labelled.has(key)) labelled.set(key, { shared, shown: [] });
    if (shown) labelled.get(key)!.shown.push(shown);
  };
  for (const page of contents.slice(passage[0][0] - 1, passage[1][0])) for (const picture of page.pictures ?? []) if (picture.caption) {
    const caption: Range = [[page.page_num, picture.caption[0]], [page.page_num, picture.caption[1]]];
    put(caption, { caption, picture });
  }
  for (const { caption, page, box, turn, alone: stands } of figures) {
    const shown = box ? { caption, crop: { page, box, ...(turn && { turn }) } } : null;
    if (!stands) put(caption, shown);
    else if (shown && 2 * common(caption) > Math.max(whole, lengthOf(caption))) alone.push(shown);
  }
  const all = [...labelled.values()];
  return [...(cited && 2 * all.reduce((sum, { shared }) => sum + shared, 0) < whole ? [] : all.flatMap(({ shown }) => shown)), ...alone];
}
