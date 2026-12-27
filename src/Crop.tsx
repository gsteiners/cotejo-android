import { PointerEvent, ReactNode, RefObject, useEffect, useRef, useState } from 'react';
import { tr } from './lang';
import { Box, Crop, MIN_CROP } from './marks';
import { Geometry, Holding, isPalm, towards } from './Selection';

const HANDLE = 44;
const BESIDE = 8; // pixels that a handle may go out of the pages, which is what there always is beside them
const DRAWING = 40; // pixels: from there on it is a rectangle, and another finger does not make a pinch of it
const PEN = 400; // ms that a finger is taken for the hand that has the pen, after that was near

/** The sides that each corner moves: 0 is the left one, 1 the top, 2 the right and 3 the bottom. */
const CORNERS = { nw: [0, 1], ne: [2, 1], se: [2, 3], sw: [0, 3] } as const;
type Corner = keyof typeof CORNERS;
const NAMES: Record<Corner, string> = { nw: tr`Canto de cima, à esquerda`, ne: tr`Canto de cima, à direita`, se: tr`Canto de baixo, à direita`, sw: tr`Canto de baixo, à esquerda` };

interface Drag {
  id: number;
  sheet: number;
  /** Where on the sheet it began, in its units: it may be a little out of it. */
  from: [x: number, y: number];
  /** With a corner, the rectangle as it was. */
  corner: { sides: readonly number[]; was: Box } | null;
  box: Box | null;
  startX: number; startY: number;
  x: number; y: number;
}
interface Shown { sheet: number; box: Box }

/** What a finger or a pen does to a rectangle of a page, which never leaves that page. Near an edge of the screen it brings the rest of it. */
function useDrag(scroller: RefObject<HTMLDivElement | null>, holding: RefObject<Holding | null>, geometry: Geometry) {
  const [shown, setShown] = useState<Shown | null>(null);
  const drag = useRef<Drag | null>(null);
  const frame = useRef(0);
  const placeOn = (sheet: number, x: number, y: number): [number, number] => {
    const el = scroller.current!;
    const { left, top } = el.getBoundingClientRect();
    const scale = geometry.scaleOf(sheet);
    return [(x - left + el.scrollLeft - geometry.left) / scale, (y - top + el.scrollTop - geometry.tops[sheet]) / scale];
  };
  const follow = () => {
    const d = drag.current!;
    const to = placeOn(d.sheet, d.x, d.y);
    const { width, height } = geometry.pageOf(d.sheet).layout!;
    const inside = (at: number, axis: number) => Math.max(0, Math.min(axis ? height : width, at));
    if (d.corner) {
      const { sides, was } = d.corner;
      d.box = [...was];
      for (const side of sides) {
        const axis = side % 2;
        const at = was[side] + to[axis] - d.from[axis];
        d.box[side] = inside(side < 2 ? Math.min(was[side + 2] - MIN_CROP, at) : Math.max(was[side - 2] + MIN_CROP, at), axis);
      }
    } else {
      const [[x0, y0], [x1, y1]] = [d.from, to].map((p) => p.map(inside));
      d.box = [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)];
    }
    setShown({ sheet: d.sheet, box: d.box });
  };
  const now = useRef(follow);
  now.current = follow;
  const scroll = () => {
    const d = drag.current;
    if (!d) return;
    frame.current = requestAnimationFrame(scroll);
    const el = scroller.current!;
    const { left, top, right, bottom } = el.getBoundingClientRect();
    const [byX, byY] = [towards(d.x, d.startX, left, right), towards(d.y, d.startY, top, bottom)];
    if (!byX && !byY) return;
    const { scrollLeft, scrollTop } = el;
    el.scrollBy(byX, byY);
    if (el.scrollLeft !== scrollLeft || el.scrollTop !== scrollTop) now.current();
  };
  /** Gives the rectangle as it was left, or null if nothing moved. */
  const end = (): Shown | null => {
    const d = drag.current;
    if (!d) return null;
    cancelAnimationFrame(frame.current);
    drag.current = holding.current = null;
    setShown(null);
    return d.box && { sheet: d.sheet, box: d.box };
  };
  useEffect(() => () => { end(); }, []);
  return {
    shown, drag, end,
    begin: (e: PointerEvent, sheet: number, corner: Drag['corner'], on: boolean) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      drag.current = { id: e.pointerId, sheet, from: placeOn(sheet, e.clientX, e.clientY), corner, box: null, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY };
      holding.current = { on, pen: e.pointerType !== 'touch' };
      frame.current = requestAnimationFrame(scroll);
    },
    move: (e: PointerEvent) => {
      const d = drag.current;
      if (d?.id !== e.pointerId) return;
      [d.x, d.y] = [e.clientX, e.clientY];
      if (Math.hypot(d.x - d.startX, d.y - d.startY) >= DRAWING) holding.current!.on = true;
      follow();
    },
  };
}

const placed = (geometry: Geometry, { sheet, box: [x0, y0, x1, y1] }: Shown) => {
  const scale = geometry.scaleOf(sheet);
  return { left: geometry.left + x0 * scale, top: geometry.tops[sheet] + y0 * scale, width: (x1 - x0) * scale, height: (y1 - y0) * scale };
};
const Outline = ({ style }: { style: object }) => <div data-drawn className="absolute z-10 pointer-events-none border-2 border-dashed border-(--choice)" style={style} />;

/**
 * Drawing the rectangle of a crop, with one finger or a pen. It is over all of the pages, so that nothing under it is touched and the browser
 * scrolls nothing; two fingers are of `Scroller`, which makes the pages larger and moves them.
 */
export function Cropping({ box, holding, geometry, onBegin, onCrop }: {
  box: RefObject<HTMLDivElement | null>;
  holding: RefObject<Holding | null>;
  geometry: Geometry;
  onBegin: () => void;
  /** The rectangle in points of the page as it is seen, or null if this page cannot have any. */
  onCrop: (page: number, box: Box | null) => void;
}) {
  const { shown, drag, begin, move, end } = useDrag(box, holding, geometry);
  const touches = useRef(new Set<number>());
  const penSeen = useRef(-Infinity);
  const paper = useRef<HTMLDivElement>(null);
  useEffect(() => { // not through React, whose listener cannot refuse it: a quick stroke would be a throw of the pages, and the next tap would only stop it
    const el = paper.current!;
    const refuse = (e: TouchEvent) => { if (e.cancelable) e.preventDefault(); };
    el.addEventListener('touchmove', refuse, { passive: false });
    return () => el.removeEventListener('touchmove', refuse);
  }, []);
  const seePen = (e: PointerEvent) => { if (e.pointerType === 'pen') penSeen.current = performance.now(); };
  const down = (e: PointerEvent) => {
    seePen(e);
    if (e.button > 0) return;
    if (e.pointerType === 'touch') {
      touches.current.add(e.pointerId);
      if (holding.current?.pen) return;
      // Another finger: it is a pinch, unless the first one has already drawn something.
      if (touches.current.size > 1) { if (!holding.current?.on) end(); return; }
      if (isPalm(e) || performance.now() - penSeen.current < PEN) return;
    }
    end();
    const el = box.current!;
    const y = e.clientY - el.getBoundingClientRect().top + el.scrollTop;
    let sheet = geometry.sheetAt(y);
    // Between two pages, the one that is nearer.
    const below = geometry.tops[sheet + 1];
    if (below !== undefined && below - y < y - geometry.tops[sheet] - (geometry.pageOf(sheet).layout?.height ?? 0) * geometry.scaleOf(sheet)) sheet++;
    onBegin();
    const { layout, page_num } = geometry.pageOf(sheet);
    if (layout) begin(e, sheet, null, false); else onCrop(page_num, null);
  };
  const up = (e: PointerEvent) => {
    seePen(e);
    touches.current.delete(e.pointerId);
    if (drag.current?.id !== e.pointerId) return;
    const { page_num } = geometry.pageOf(drag.current.sheet);
    const drawn = end();
    if (e.type === 'pointerup') onCrop(page_num, drawn?.box ?? [0, 0, 0, 0]); // a tap is one that is too small
  };
  return (
    <>
      <div ref={paper} data-bar data-cropping className="absolute inset-0 z-10 touch-none cursor-crosshair" style={{ minHeight: geometry.view.height }}
        onPointerDown={down} onPointerMove={(e) => { seePen(e); move(e); }} onPointerUp={up} onPointerCancel={up} onContextMenu={(e) => e.preventDefault()} />
      {shown && <Outline style={placed(geometry, shown)} />}
    </>
  );
}

/** The handles of a crop that was touched, one at each corner and out of it, so that what it covers is seen. Only they move it: in the middle a finger scrolls. */
export function Corners({ box, holding, geometry, crop, framed = false, onBegin, onReshape }: {
  box: RefObject<HTMLDivElement | null>;
  holding: RefObject<Holding | null>;
  geometry: Geometry;
  crop: Crop;
  /** Its outline is shown also while nobody drags it, as that of a figure, which has no frame on the page. */
  framed?: boolean;
  onBegin: () => void;
  onReshape: (box: Box) => void;
}) {
  const { shown, drag, begin, move, end } = useDrag(box, holding, geometry);
  const own: Shown = { sheet: crop.page - 1, box: crop.box };
  const { left, top, width, height } = placed(geometry, shown ?? own);
  const last = geometry.tops.length - 1;
  // One that covers the page has them where they can be touched, and not out of what scrolls.
  const most = {
    x: geometry.left + geometry.pageOf(own.sheet).layout!.width * geometry.scaleOf(own.sheet) + BESIDE - HANDLE,
    y: geometry.tops[last] + (geometry.pageOf(last).layout?.height ?? 0) * geometry.scaleOf(last) + BESIDE - HANDLE,
  };
  const least = { x: geometry.left - BESIDE, y: 0 };
  const up = (e: PointerEvent) => {
    if (drag.current?.id !== e.pointerId) return;
    const now = end();
    if (now && now.box.join() !== crop.box.join()) onReshape(now.box);
  };
  return (
    <>
      {(shown || framed) && <Outline style={{ left, top, width, height }} />}
      {(Object.keys(CORNERS) as Corner[]).map((name) => {
        const [x, y] = CORNERS[name];
        const at = { left: x ? left + width : left - HANDLE, top: y === 3 ? top + height : top - HANDLE };
        return (
          <div key={name} data-bar data-corner={name} role="img" aria-label={NAMES[name]} className={`absolute z-10 touch-none flex ${x ? '' : 'justify-end'} ${y === 3 ? '' : 'items-end'}`}
            style={{ left: Math.max(least.x, Math.min(most.x, at.left)), top: Math.max(least.y, Math.min(most.y, at.top)), width: HANDLE, height: HANDLE }}
            onPointerDown={(e) => { if (e.button > 0 || holding.current || isPalm(e)) return; onBegin(); begin(e, own.sheet, { sides: CORNERS[name], was: crop.box }, true); }}
            onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
            <span className={`w-6 h-6 bg-(--choice) rounded-full shadow pointer-events-none ${{ nw: 'rounded-br-none', ne: 'rounded-bl-none', se: 'rounded-tl-none', sw: 'rounded-tr-none' }[name]}`} />
          </div>
        );
      })}
    </>
  );
}

/** What may be done to the figure of a caption while it is drawn, at the foot of the pages. Each button is there only when it does something. */
export function FrameBar({ at, of, onNext, onMore, onAutomatic, onRemove, onDone }: {
  /** Which of the figures it is, from 0. After the last one, it is another part of it, or the first that there will be. */
  at: number;
  of: number;
  onNext: () => void; onMore: () => void;
  /** Back to what Cotejo finds, if there is that and it is not what is there. */
  onAutomatic?: () => void;
  onRemove: () => void; onDone: () => void;
}) {
  const palm = useRef(false);
  const shown = at < of;
  return (
    // The hand that holds the pen rests about here, and says nothing.
    <div data-framebar role="group" aria-label={tr`Figura do trecho`} className="card max-w-full p-1.5 flex flex-wrap items-center justify-center gap-1.5 shadow-xl select-none [&_.btn]:pointer-events-auto [&_.btn]:h-11 [&_.btn]:!px-3.5 small:[&_.btn]:!px-2.5 [&_.btn]:!text-sm"
      onPointerDownCapture={(e) => { palm.current = isPalm(e); }} onClickCapture={(e) => { if (palm.current) e.stopPropagation(); }}>
      <p className="px-2 text-sm small:text-xs small:portrait:w-full small:portrait:text-center" role="status">{shown ? tr`Arraste os cantos, ou desenhe a figura de novo.` : of ? tr`Arraste para desenhar a outra parte.` : tr`Arraste para desenhar a figura.`}</p>
      {shown && of > 1 && <button className="btn" onClick={onNext}>{tr`Seguinte (${at + 1} de ${of})`}</button>}
      {shown && <button className="btn" onClick={onMore}>{tr`Juntar outra parte`}</button>}
      {onAutomatic && <button className="btn" onClick={onAutomatic}>{tr`Usar a automática`}</button>}
      {shown && <button className="btn" onClick={onRemove}>{of > 1 ? tr`Tirar esta` : tr`Tirar a figura`}</button>}
      <button className="btn btn-primary" onClick={onDone}>{tr`Pronto`}</button>
    </div>
  );
}

/** What the foot of the pages says meanwhile. Only its button takes touches, as a rectangle may begin under the rest. */
export const CropBar = ({ onCancel }: { onCancel: () => void }): ReactNode => (
  <div data-cropbar className="card max-w-full p-1.5 pl-4 flex items-center gap-3 shadow-xl select-none">
    <p className="min-w-0 text-sm">{tr`Arraste para desenhar o recorte.`}</p>
    <button className="btn h-11 !px-3.5 !text-sm pointer-events-auto" onClick={onCancel}>{tr`Cancelar`}</button>
  </div>
);
