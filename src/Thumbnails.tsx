import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Book, Page } from './book';
import { IconButton } from './icons';
import { tr } from './lang';
import type { Turn } from './line';
import type { Thumbs } from './thumbs';
import { pageLabel } from './types';

const GAP = 10;
const LABEL = 24; // of the number under each page
const LEAST = 132; // the narrowest a page gets before there is one less in each row
const FEWEST = 3; // in a row, also on a phone that stands
const TALLEST = 2; // times its width: a taller page is made smaller, to fit
const DOTS = 4; // colours beside a number: there is no room for more

type Size = Book['sizes'][number];
const heightOf = (s: Size) => Math.min(TALLEST, s.height / s.width);

/** The colours of the highlights of each page that has some, each once. */
export function colorsOf(pages: Page[]): Map<number, string[]> {
  return new Map(pages.filter((p) => p.highlights.length).map((p) => [p.page_num, [...new Set(p.highlights.map((h) => h.color))]]));
}

/**
 * The pages of a PDF in small, over all of the screen, to find one by how it looks and go to it. Only those near what is seen exist. The numbers have
 * the colours of the highlights of each page, and the grid may show only the pages that have some.
 */
export function Thumbnails({ thumbs, sizes, colors, page: current, only, onOnly, onGo, onClose }: {
  thumbs: Thumbs;
  sizes: Size[];
  /** Those of the highlights, by page: null without a package, when nothing is known of them. */
  colors: Map<number, string[]> | null;
  /** The one being read. */
  page: number;
  /** Whether only the pages with highlights are shown. */
  only: boolean;
  onOnly: (only: boolean) => void;
  onGo: (page: number) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ width: 0, height: 0 });
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    dialog.current!.showModal();
    dialog.current!.focus();
    const observer = new ResizeObserver(() => setView({ width: box.current!.clientWidth, height: box.current!.clientHeight }));
    observer.observe(box.current!);
    return () => observer.disconnect();
  }, []);

  const filtered = only && !!colors?.size;
  const pages = useMemo(() => sizes.map((_, i) => i + 1).filter((p) => !filtered || colors!.has(p)), [sizes.length, filtered, colors]);
  const across = Math.max(FEWEST, Math.floor((view.width - GAP) / (LEAST + GAP)));
  const wide = Math.max(1, (view.width - GAP) / across - GAP);
  /** Where each row begins, and where the last one ends. */
  const starts = useMemo(() => {
    const all = [GAP];
    for (let i = 0; i < pages.length; i += across) all.push(all.at(-1)! + Math.max(...pages.slice(i, i + across).map((p) => heightOf(sizes[p - 1]))) * wide + LABEL + GAP);
    return all;
  }, [pages, sizes, across, wide]);
  const rows = starts.length - 1;
  const rowAt = (y: number) => Math.max(0, Math.min(rows - 1, starts.findLastIndex((s) => s <= y)));

  /** The page that stays on the screen when the rows change: the one being read, in the middle, until the grid is moved by hand, and then the first that is seen. */
  const held = useRef({ page: current, middle: true });
  /** Where the grid was put from here, as that is also told as a scroll; once it is moved by hand, nowhere. */
  const put = useRef(0);
  useLayoutEffect(() => {
    if (!view.width) return;
    const row = Math.floor(Math.max(0, pages.findLastIndex((p) => p <= held.current.page)) / across);
    box.current!.scrollTop = held.current.middle ? (starts[row] + starts[row + 1] - view.height) / 2 : starts[row] - GAP;
    setTop(put.current = box.current!.scrollTop);
  }, [starts, view.height]);
  const scrolled = () => {
    const at = box.current!.scrollTop;
    if (Math.abs(at - put.current) > 1) { put.current = Infinity; held.current = { page: pages[rowAt(at + GAP) * across], middle: false }; }
    setTop(at);
  };

  const seen = rowAt(top) * across;
  const first = rowAt(top - view.height / 2) * across;
  const last = (rowAt(top + 2 * view.height) + 1) * across;
  return (
    <dialog ref={dialog} tabIndex={-1} aria-label={tr`Miniaturas das páginas`} onClose={onClose} className="m-0 p-0 w-full h-dvh max-w-none max-h-none bg-page text-[#e8ecf3] text-base outline-none">
      <div className="h-full flex flex-col">
        <header className="flex items-center gap-2 p-2 small:p-1 border-b border-line bg-card [&_.btn]:min-h-10 [&_.btn]:!text-sm [&_.btn]:!px-3">
          <h2 className="title flex-1 min-w-0 truncate pl-1">{tr`Páginas`}</h2>
          {colors && (
            <div className="flex gap-1" role="group" aria-label={tr`Páginas a mostrar`}>
              <button className={`btn ${filtered ? '' : '!border-accent'}`} aria-pressed={!filtered} onClick={() => onOnly(false)}>{tr`Todas##páginas`}</button>
              <button className={`btn tabular-nums ${filtered ? '!border-accent' : ''}`} aria-pressed={filtered} disabled={!colors.size} onClick={() => onOnly(true)}>{tr`Anotadas · ${colors.size}`}</button>
            </div>
          )}
          <IconButton picture="close" name={tr`Fechar`} onClick={() => dialog.current!.close()} />
        </header>
        <div ref={box} data-thumbs className="flex-1 min-h-0 overflow-y-auto [overflow-anchor:none]" onScroll={scrolled}>
          <div className="relative" style={{ height: starts[rows] }}>
            {view.width > 0 && pages.slice(first, last).map((p, i) => {
              const at = first + i;
              const row = Math.floor(at / across);
              return <Thumb key={p} thumbs={thumbs} page={p} size={sizes[p - 1]} colors={colors?.get(p)} current={p === current} left={GAP + (at % across) * (wide + GAP)} top={starts[row]} width={wide}
                turn={{ onScreen: starts[row + 1] > top && starts[row] < top + view.height, after: at - seen }} onClick={() => onGo(p)} />;
            })}
          </div>
        </div>
      </div>
    </dialog>
  );
}

function Thumb({ thumbs, page, size, colors, current, left, top, width, turn, onClick }: {
  thumbs: Thumbs; page: number; size: Size; colors?: string[]; current: boolean; left: number; top: number; width: number; turn: Turn; onClick: () => void;
}) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  const asked = useRef<ReturnType<Thumbs['ask']> | null>(null);
  useEffect(() => {
    let url = '';
    const own = asked.current = thumbs.ask(page, turn, (picture) => setSrc(url = URL.createObjectURL(picture)), () => setFailed(true));
    return () => { own.leave(); URL.revokeObjectURL(url); };
  }, [thumbs, page]);
  useEffect(() => asked.current!.move(turn), [turn.onScreen, turn.after]);
  const name = pageLabel({ page_num: page, printed_page: size.label });
  return (
    <button data-thumb={page} aria-current={current ? 'page' : undefined} aria-label={colors ? tr`Ir para a ${name}, com destaques` : tr`Ir para a ${name}`} className="absolute block" style={{ left, top, width }} onClick={onClick}>
      <span className={`sheet drawn isolate block overflow-hidden ${current ? 'outline-3 outline-accent' : ''}`} style={{ height: heightOf(size) * width }}>
        {src && <img src={src} alt="" draggable={false} className="w-full h-full object-contain" />}
        {failed && <span className="h-full flex items-center justify-center" aria-hidden>?</span>}
      </span>
      <span className={`flex items-center justify-center gap-1 text-xs tabular-nums ${current ? 'text-white font-semibold' : 'text-muted'}`} style={{ height: LABEL }}>
        <span className="truncate">{size.label || page}</span>
        {colors?.slice(0, DOTS).map((c) => <span key={c} data-dot className="w-2 h-2 rounded-full shrink-0" style={{ background: c }} />)}
      </span>
    </button>
  );
}
