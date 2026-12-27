import { RefObject, useEffect, useMemo, useRef } from 'react';
import type { Book, Mark, Page } from './book';
import { tr } from './lang';
import { boxesIn } from './marks';
import { Geometry, isPalm, settle } from './Selection';

const TALL = 40; // pixels: what a finger needs, and so how near two signs may be
const [WIDE, SLIM] = [36, 24]; // how much of the margin takes a touch, with the whole sheet on the screen or without it
const OUT = 8; // of it, what is beyond the sheet: what `Scroller` leaves there

/** The comments that were touched: those of one sign, on one sheet. */
export interface Remarked { sheet: number; keys: string[] }

const boxesOn = (content: Page, h: Mark) => h.boxes ?? (h.start == null ? [] : boxesIn(content, [[content.page_num, h.start], [content.page_num, h.end!]]));

/** Signs that would be under the same finger are one. Each stays inside its sheet, so that those of two sheets never meet. */
export function gathered(spots: { y: number; mark: Mark }[], height: number) {
  const groups: { top: number; marks: Mark[] }[] = [];
  for (const { y, mark } of [...spots].sort((a, b) => a.y - b.y)) {
    const top = Math.max(0, Math.min(height - TALL, y - TALL / 2));
    const last = groups.at(-1);
    if (last && top < last.top + TALL) last.marks.push(mark); else groups.push({ top, marks: [mark] });
  }
  return groups;
}

/**
 * A sign in the margin of a sheet beside each highlight that has a comment. It takes no space, so nothing is measured or drawn because of it. It is
 * at the side of the sheet or, when that is not on the screen, at the side of what is seen. Over text, holding a finger on one, or beginning a
 * stroke of the pen there, is still choosing that text: so it has no `data-bar`, and `Selection` keeps from it the taps that are not meant.
 */
export function Remarks({ content, book, sheet, scale, height, slim, onOpen }: { content: Page; book: Book; sheet: number; scale: number; height: number; /** The sheet is wider than what is seen of it: there is almost no margin. */ slim: boolean; onOpen: (of: Remarked) => void }) {
  const groups = useMemo(() => gathered(content.highlights.flatMap((mark) => {
    if (!mark.comment.trim()) return [];
    const [first] = boxesOn(content, mark);
    if (!first) return [];
    // Only where the highlight begins, on the first of two pages or of two stretches of a chapter.
    const began = content.format ? !!content.text.slice(mark.start, content.words[0][0]).trim() : book.contents[content.page_num - 2]?.highlights.some((m) => m.key === mark.key);
    return began ? [] : [{ y: first[1] * scale + Math.min(24, (first[3] - first[1]) * scale) / 2, mark }];
  }), height), [content, book, scale, height]);
  /** Where the finger was, if that was beside the sign: the browser gives a button also the taps that fall near it, and moves them to it. */
  const meant = useRef<{ clientX: number; clientY: number } | null>(null);
  if (!groups.length) return null;
  return (
    <div className="absolute inset-y-0 left-0 flex justify-end pointer-events-none" style={{ right: slim ? 0 : -OUT }}>
      <div className="sticky right-0" style={{ width: slim ? SLIM : WIDE }}>
        {groups.map(({ top, marks }) => {
          const [{ color }] = marks;
          const own = marks.every((m) => m.color === color);
          return (
            <button key={marks[0].key} data-remark={marks.map((m) => m.key).join(' ')} className={`absolute inset-x-0 flex items-center pointer-events-auto ${slim ? 'justify-end' : 'justify-center'}`} style={{ top, height: TALL }}
              aria-label={marks.length === 1 ? tr`Comentário: ${marks[0].comment.trim()}` : tr`${marks.length} comentários`}
              onPointerDown={({ clientX, clientY, currentTarget }) => {
                const { left, right, top, bottom } = currentTarget.getBoundingClientRect();
                meant.current = clientX >= left && clientX <= right && clientY >= top && clientY <= bottom ? null : { clientX, clientY };
              }} onClick={(e) => {
                e.stopPropagation();
                const at = meant.current;
                meant.current = null;
                if (at) { document.elementFromPoint(at.clientX, at.clientY)?.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...at })); return; } // it is of what is there
                onOpen({ sheet, keys: marks.map((m) => m.key) });
              }}>
              <span className={`flex items-center justify-center font-sans font-semibold leading-none border border-black/40 ${slim ? 'w-3 h-6 rounded-l text-[9px]' : 'w-5 h-5 rounded-sm text-xs'}`}
                style={{ background: own ? color : 'var(--frame)', color: own ? '#111' : 'var(--ink)', opacity: 'var(--strength)' }}>
                {marks.length > 1 ? marks.length : !slim && <svg className="w-3.5 h-3.5" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden><path d="M1.5 2h9v6h-5L3 10.5V8H1.5z" /></svg>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** What the comments say, beside their passage, inside what scrolls. A touch anywhere else closes it. */
export function Remark({ box, geometry, of: { sheet, keys }, onEdit }: { box: RefObject<HTMLDivElement | null>; geometry: Geometry; of: Remarked; onEdit: (key: string) => void }) {
  const card = useRef<HTMLDivElement>(null);
  const palm = useRef(false);
  const content = geometry.pageOf(sheet);
  const marks = keys.flatMap((key) => content.highlights.find((m) => m.key === key && m.comment.trim()) ?? []); // one may have gone meanwhile
  const shown = marks.map((m) => m.key + m.comment).join('\n');
  useEffect(() => {
    if (!card.current) return;
    const scale = geometry.scaleOf(sheet);
    const boxes = marks.flatMap((m) => boxesOn(content, m));
    const [left, right] = [Math.min(...boxes.map((b) => b[0])), Math.max(...boxes.map((b) => b[2]))];
    settle(box.current!, card.current, {
      under: geometry.tops[sheet] + Math.max(...boxes.map((b) => b[3])) * scale + 8, over: geometry.tops[sheet] + Math.min(...boxes.map((b) => b[1])) * scale - 8,
      middle: geometry.left + ((left + right) / 2) * scale,
    });
  }, [sheet, shown, geometry.tops, geometry.view]);
  if (!marks.length) return null;
  const { width, height } = geometry.view;
  return (
    <div ref={card} data-bar data-remarks role="region" aria-label={marks.length === 1 ? tr`Comentário` : tr`Comentários`} className="card absolute z-10 p-3 space-y-3 overflow-y-auto overscroll-contain shadow-xl invisible"
      style={{ width: Math.min(400, width - 16), maxHeight: Math.min(height - 16, Math.max(180, height * 0.55)) }}
      onPointerDown={(e) => { palm.current = isPalm(e); }} onClickCapture={(e) => { if (palm.current) e.stopPropagation(); }}>
      {marks.map((m) => (
        <div key={m.key} className="flex items-start gap-2 border-l-4 pl-3" style={{ borderColor: m.color }}>
          <div className="flex-1 min-w-0">
            {marks.length > 1 && m.text && <p className="truncate text-xs text-muted">{m.text}</p>}
            <p className="text-sm leading-relaxed whitespace-pre-line break-words">{m.comment.trim()}</p>
          </div>
          <button className="btn !text-sm min-h-10 !px-3 shrink-0" onClick={() => onEdit(m.key)}>{m.embedded ? tr`Abrir` : tr`Editar`}</button>
        </div>
      ))}
    </div>
  );
}
