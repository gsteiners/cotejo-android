import { ComponentProps, PointerEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Book, Page, Touched, hasBoth, linkAt, touch } from './book';
import { Chapters } from './Chapters';
import { IconButton } from './icons';
import { tr } from './lang';
import type { Line } from './line';
import { Pages, Target, snug } from './Pages';
import type { PDFDocumentProxy } from './pdf';
import { calledFrom, onPage, wordAt } from './text';
import type { Note } from './types';

/** What the second view shows: a new `target` goes there. The note is marked in both views. */
export interface Beside { target: Target; note: Note | null }

const nothing = () => {};
const none = () => null;
const LEAD = 24; // pixels over what was gone to

/**
 * A second view of the book, to read its notes without leaving the text. It only shows: nothing is selected in it, and neither where it is nor its
 * zoom is kept. A touch on the number of a note, or on a passage, goes to the note here, and where there is a highlight too, who shows this opens
 * both; what is touched in the text is up to it.
 */
export function Division({ file, doc, book, sizes, line, beside, covered, second, onBeside, onText, onCited, onBoth, onTwice, onClose }: {
  file: File; doc: PDFDocumentProxy | null; book: Book; sizes: Book['sizes'];
  /** That of the first view, as the pages of both are drawn by the same worker. */
  line: Line;
  beside: Beside;
  /** The panel is over it. */
  covered: boolean;
  onBeside: (beside: Beside) => void;
  /** To what the note is about, in the first view. */
  onText: (page: number, offset: number) => void;
  /** Opens the citations of the note. */
  onCited: (note: Note) => void;
  /** A highlight was touched, and a note or what cites it in the same place. */
  onBoth: (touched: Touched) => void;
  /** Tells the second of two taps, which may fall on what the first one opened. */
  second: ComponentProps<typeof Pages>['second'];
  /** Two taps at once: lets go of what the first one opened. */
  onTwice: () => void;
  onClose: () => void;
}) {
  const { note, target } = beside;
  const box = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(doc ? 0 : 1);
  // The column of a PDF begins as wide as there is room for: a whole page in half of a phone could not be read.
  useLayoutEffect(() => { if (doc) setZoom(snug(book.contents[target.page - 1], sizes[target.page - 1].width, target.offset, box.current!.clientWidth)); }, []);
  const [seen, setSeen] = useState<[page: number, offset: number]>([target.page, target.offset ?? 0]);
  const touched = useMemo((): Touched | null => note && { citations: [], note, mark: null }, [note]);
  const cited = note ? book.citations.filter((c) => c.note_id === note.id) : [];
  const from = note && calledFrom(note, cited);
  const outline = useMemo(() => book.outline.filter((o) => o.level <= 2), [book]);
  const tap = (content: Page | null, x: number, y: number, scale: number) => {
    const t = content && touch(book, content, x, y, 18 / scale);
    if (t?.note) {
      const at = wordAt(content!, x, y, 6)?.[0] ?? -1;
      const written = t.note.parts.some((p) => { const part = onPage(p, content!); return !!part && part[0] <= at && at < part[1]; });
      onBeside({ note: t.note, target: written ? target : { page: t.note.start_page, offset: t.note.start_pos, top: true } });
      if (hasBoth(t)) onBoth({ ...t, held: false }); // the handles would be in the first view, which may not show the note
      return;
    }
    const to = content && !t ? linkAt(content, x, y) : null;
    if (to) onBeside({ note: null, target: { page: to[0], offset: to[1], top: true } });
  };
  const common = { book, zoom, target, touched, found: null, start: null, room: 0, second, onPlace: nothing, onZoom: setZoom, onDrawn: nothing, onTouch: tap, over: none };
  return (
    <section aria-label={tr`Segunda vista`} inert={covered} className="absolute inset-0 flex flex-col">
      <div className="flex items-center gap-1 p-1 border-b border-line shrink-0 [&_.btn]:min-h-10 [&_.btn]:!px-2.5 [&_.btn]:!text-sm">
        {outline.length > 0 ? (
          <select className="field flex-1 min-w-0 h-10 !px-1.5 truncate" aria-label={tr`Capítulo na segunda vista`} value={outline.findLastIndex((o) => o.page_num < seen[0] || (o.page_num === seen[0] && (o.offset ?? 0) <= seen[1]))}
            onChange={(e) => { const o = outline[Number(e.target.value)]; if (o) onBeside({ note: null, target: { page: o.page_num, offset: o.offset ?? null, top: true } }); }}>
            <option value={-1}>{tr`Início`}</option>
            {outline.map((o, i) => <option key={i} value={i}>{'\u2003'.repeat(o.level - 1)}{o.title}</option>)}
          </select>
        ) : <p className="flex-1 min-w-0 truncate px-1.5 text-sm text-muted">{tr`Segunda vista`}</p>}
        {from && <IconButton picture="show" name={tr`Ver no texto`} onClick={() => onText(...from.at)} />}
        {cited.length > 0 && <IconButton picture="quotes" name={cited.length === 1 ? tr`Citação` : tr`Citações`} onClick={() => onCited(note!)} />}
        <IconButton picture="close" name={tr`Fechar a divisão`} onClick={onClose} />
      </div>
      <div ref={box} className="flex-1 min-h-0 flex">
        {!doc ? <Chapters {...common} file={file} onPlaceSeen={(page, _, to) => setSeen([page, to])} onPrinted={nothing} />
          : zoom > 0 && <Pages {...common} doc={doc} line={line} lead={LEAD} sizes={sizes} onTwice={() => { onTwice(); return false; }} onSize={nothing} onPage={(page) => setSeen([page, Infinity])} />}
      </div>
    </section>
  );
}

export const [LEAST, MOST] = [0.25, 0.75];
export const EDGE = 16; // pixels: `w-4` and `h-4` below
/** The edge between the two views, to be dragged. Only a line follows the finger: with the views themselves, their pages would be drawn at each step. */
export function Divider({ share, onShare }: { /** How much of the screen the second view has. */ share: number; onShare: (share: number) => void }) {
  const [at, setAt] = useState<{ share: number; line: { left: number; top: number; width: number; height: number } } | null>(null);
  const follow = (e: PointerEvent<HTMLElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const all = e.currentTarget.closest('[data-divided]')!.getBoundingClientRect();
    const lying = innerWidth > innerHeight;
    const share = Math.min(MOST, Math.max(LEAST, lying ? (all.right - e.clientX) / all.width : (all.bottom - e.clientY) / all.height));
    setAt({ share, line: lying ? { left: all.right - share * all.width - 2, top: all.top, width: 4, height: all.height } : { left: all.left, top: all.bottom - share * all.height - 2, width: all.width, height: 4 } });
  };
  const end = () => { if (at) onShare(at.share); setAt(null); };
  return (
    <div role="separator" aria-label={tr`Mudar o tamanho das vistas`} aria-valuemin={LEAST * 100} aria-valuemax={MOST * 100} aria-valuenow={Math.round(share * 100)}
      className="relative z-20 shrink-0 touch-none bg-raised flex items-center justify-center landscape:w-4 portrait:h-4"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={follow} onPointerUp={end} onPointerCancel={() => setAt(null)}>
      {/* In the middle it goes over the text beside it, so that a finger finds it. */}
      <span className="absolute landscape:right-0 landscape:w-10 landscape:h-24 portrait:bottom-0 portrait:h-10 portrait:w-24" />
      <span className="rounded-full bg-muted landscape:w-1 landscape:h-9 portrait:h-1 portrait:w-9" />
      {at && <span data-moving className="fixed z-30 bg-accent pointer-events-none" style={at.line} />}
    </div>
  );
}
