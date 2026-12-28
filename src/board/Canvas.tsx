// The part of Excalidraw, as `board/Canvas.tsx` of Cotejo: it knows nothing of what is kept, nor of books. It is built apart from the reader, with its own
// React (`board` in vite.config.ts), and only comes when a board is opened: nothing of the reader may import it but for its types.
import { CaptureUpdateAction, Excalidraw, MainMenu, getCommonBounds, hashElementsVersion, isElementLink, restoreElements, viewportCoordsToSceneCoords } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types';
import { PointerEvent as ReactPointerEvent, useEffect, useRef } from 'react';
import type { Drawn } from '../cards';
import type { MarkLink } from '../links';
import { paces } from './pace';

const BETWEEN = 24;
/** ms: what Excalidraw waits for the second of two taps, by which one writes in a card, and a little more. Leaving for another book before it would lose it. */
const TWICE = 330;
/** ms: with a finger that stays longer, Excalidraw opens its menu. */
const PRESS = 450;
/** Pixels: no finger or pen is quite still. Excalidraw takes the least of it for moving the card, and then nothing would lead to its passage. */
const STILL = 10;
/** Pixels: with less than this over the keyboard, there is no room for the bars and for what is being written. */
const LOW = 340;

/** What a card says of the highlight it is of: in all its boxes, and not in the text inside them. */
const markOf = (e: ExcalidrawElement): MarkLink | undefined => e.customData?.cotejo;

/** What is kept of a drawing. The pictures are apart, as they are large and seldom change. */
export interface Scene { elements: readonly object[]; view: { scrollX: number; scrollY: number; zoom: { value: number } } | null; background: string }
export type Pictures = Record<string, object>;

/** What the reader asks of the drawing. */
export interface Drawing {
  /** As it is now, and which pictures are in it. */
  take: () => { scene: Scene; pictures: Pictures };
  /** Puts cards in a free place of what is on the screen. They are chosen, to be moved at once, unless they are `many`. */
  put: (cards: Drawn, many?: boolean) => void;
  /** How long each frame of the last pinches took, in ms. */
  paces: () => readonly number[];
}
export interface Props {
  scene: Scene | null;
  pictures: Pictures;
  lang: 'pt' | 'en';
  /** When it is loaded. */
  onReady: (drawing: Drawing) => void;
  /** Something that is kept changed. */
  onChange: () => void;
  onMark: (mark: MarkLink) => void;
  /** Whether it is of the book beside the board, to which nothing is lost by going at once. */
  isHere: (mark: MarkLink) => boolean;
  /** The touch that led there was the first of two: what was wanted was to write in the card. */
  onUnmark: () => void;
  onAddress: (address: string) => void;
}

export function Canvas({ scene, pictures, lang, onReady, onChange, onMark, isHere, onUnmark, onAddress }: Props) {
  const api = useRef<ExcalidrawImperativeAPI>(null);
  const box = useRef<HTMLDivElement>(null);
  /** As it was last told, and null until it is loaded. The drawing empties itself when it goes away, and it may be asked for then. */
  const now = useRef<{ elements: readonly ExcalidrawElement[]; appState: AppState; files: BinaryFiles } | null>(null);
  const known = useRef('');
  const tall = useRef(0);
  const change = (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
    const first = !now.current;
    now.current = { elements, appState, files };
    const { scrollX, scrollY, zoom, viewBackgroundColor } = appState;
    const stamp = [hashElementsVersion(elements), scrollX, scrollY, zoom.value, viewBackgroundColor].join(' ');
    if (first) onReady(drawing.current);
    else if (stamp !== known.current) onChange();
    known.current = stamp;
    const height = appState.editingTextElement ? elements.find((e) => e.id === appState.editingTextElement!.id)?.height ?? 0 : 0;
    if (height && !tall.current && led.current && performance.now() - led.current < 2 * TWICE) onUnmark();
    if (height) led.current = 0;
    if (height > tall.current || !!height !== !!tall.current) look();
    tall.current = height;
  };

  /** Keeps what is being written over the keyboard, which makes the box of the drawing smaller, and between the bars, which leave if there is no room. Once in a frame, as the drawing only moves after it. */
  const frame = useRef(0);
  const look = () => { cancelAnimationFrame(frame.current); frame.current = requestAnimationFrame(reveal); };
  const reveal = () => {
    const state = api.current?.getAppState();
    box.current?.toggleAttribute('data-writing', !!state?.editingTextElement && box.current.clientHeight < LOW);
    const text = state?.editingTextElement && api.current!.getSceneElements().find((e) => e.id === state.editingTextElement!.id);
    if (!text || !box.current) return;
    const { value } = state!.zoom;
    const bars = box.current.hasAttribute('data-writing') ? 0 : 70;
    const [low, high] = [bars + 12, box.current.clientHeight - bars - 12];
    const [top, bottom] = [(text.y + state!.scrollY) * value, (text.y + text.height + state!.scrollY) * value];
    const by = bottom > high ? high - bottom : top < low ? Math.min(low - top, Math.max(0, high - bottom)) : 0;
    if (by) api.current!.updateScene({ appState: { scrollY: state!.scrollY + by / value }, captureUpdate: CaptureUpdateAction.NEVER });
  };
  useEffect(() => {
    const observer = new ResizeObserver(look);
    observer.observe(box.current!);
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);

  const drawing = useRef<Drawing>({
    paces,
    take: () => {
      const { elements, appState: { scrollX, scrollY, zoom, viewBackgroundColor }, files } = now.current!;
      const seen = elements.filter((e) => !e.isDeleted);
      const pictures = Object.fromEntries(seen.flatMap((e) => (e.type === 'image' && e.fileId && files[e.fileId] ? [[e.fileId, files[e.fileId]]] : [])));
      return { scene: { elements: seen, view: { scrollX, scrollY, zoom: { value: zoom.value } }, background: viewBackgroundColor }, pictures };
    },
    put: ({ elements: cards, files }, many = false) => {
      const { getAppState, getSceneElements, getSceneElementsIncludingDeleted, addFiles, updateScene, scrollToContent } = api.current!;
      const drawn = restoreElements(cards as unknown as ExcalidrawElement[], null);
      const [x0, y0, x1, y1] = getCommonBounds(drawn);
      const [width, height] = [x1 - x0, y1 - y0];
      const state = getAppState();
      const corner = viewportCoordsToSceneCoords({ clientX: state.offsetLeft, clientY: state.offsetTop }, state);
      const [seenX, seenY] = [state.width / state.zoom.value, state.height / state.zoom.value];
      const [left, top] = [corner.x + 2 * BETWEEN, corner.y + 80 / state.zoom.value]; // under the bar of tools
      const there = getSceneElements().map((e) => getCommonBounds([e]));
      const free = (x: number, y: number) => !there.some(([x0, y0, x1, y1]) => x0 < x + width + BETWEEN && x1 > x - BETWEEN && y0 < y + height + BETWEEN && y1 > y - BETWEEN);
      const steps = (from: number, to: number) => Array.from({ length: Math.min(40, Math.max(1, Math.ceil((to - from) / 40))) }, (_, i) => from + i * 40);
      const place = steps(left, corner.x + seenX - width).flatMap((x) => steps(top, corner.y + seenY - Math.min(height, seenY / 2)).map((y) => [x, y])).find(([x, y]) => free(x, y));
      const [x, y] = place ?? [left, Math.max(top, ...there.filter(([x0, , x1]) => x0 < left + width && x1 > left).map((b) => b[3] + BETWEEN))];
      // Here a touch on a card does what its links do, and their signs would cover a board seen from afar. What goes to a file needs them again.
      const placed = drawn.map((e) => ({ ...e, x: e.x + x - x0, y: e.y + y - y0, index: null, link: markOf(e) ? null : e.link }));
      addFiles(Object.values(files) as unknown as BinaryFileData[]);
      updateScene({
        elements: [...getSceneElementsIncludingDeleted(), ...placed],
        appState: many ? undefined : { selectedElementIds: Object.fromEntries(placed.filter((e) => !('containerId' in e && e.containerId)).map((e) => [e.id, true as const])), selectedGroupIds: Object.fromEntries(placed.flatMap((e) => e.groupIds.map((g) => [g, true]))) },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      if (!place || y + height > corner.y + seenY || x + width > corner.x + seenX) scrollToContent(placed, many ? { fitToContent: true } : { animate: true, fitToViewport: false });
    },
  });

  // A touch on a card goes to its passage, but not moving it, nor staying on it for the menu. Two of them write in it: in this book the first goes there at once, and the second comes back; another book, which takes the board away for a moment, waits for it.
  const following = useRef(0);
  const led = useRef(0);
  const pressed = useRef({ at: 0, x: 0, y: 0, fingers: new Set<number>(), more: false, moved: false });
  const down = (e: ReactPointerEvent) => {
    clearTimeout(following.current);
    const { fingers } = pressed.current;
    if (e.isPrimary) fingers.clear(); // no other of its kind is there: one whose end was not heard would count for ever, and a hand that rests is not a finger beside the pen
    fingers.add(e.pointerId);
    pressed.current = { at: e.timeStamp, x: e.clientX, y: e.clientY, fingers, more: fingers.size > 1, moved: false };
  };
  const goTo = (mark?: MarkLink) => {
    if (!mark || (led.current && performance.now() - led.current < TWICE)) return; // the second of two
    if (isHere(mark)) { led.current = performance.now(); onMark(mark); } else following.current = window.setTimeout(() => { if (!api.current?.getAppState().editingTextElement) onMark(mark); }, TWICE);
  };
  const click = (tool: AppState['activeTool'], { hit, origin }: Parameters<Parameters<ExcalidrawImperativeAPI['onPointerUp']>[0]>[1], e: PointerEvent) => {
    const { more, moved, at } = pressed.current;
    if (tool.type !== 'selection' || more || moved || e.timeStamp - at > PRESS || e.shiftKey || e.ctrlKey || e.altKey || e.button > 0) return;
    const all = api.current!.getSceneElements();
    // On a card seen from afar, once it is chosen, a finger is always on one of the handles that change its size, and then nothing is hit.
    const on = hit.element ?? all.findLast((x) => origin.x >= x.x && origin.x <= x.x + x.width && origin.y >= x.y && origin.y <= x.y + x.height);
    const { containerId } = (on ?? {}) as { containerId?: string | null };
    const box = containerId ? all.find((x) => x.id === containerId) : on;
    goTo(box && markOf(box));
  };
  useEffect(() => {
    // Before Excalidraw hears of it. Once it is moving, it goes to where the finger is, and nothing is lost.
    const move = (e: PointerEvent) => {
      const it = pressed.current;
      if (it.moved || it.more || !it.fingers.has(e.pointerId)) return;
      if (Math.hypot(e.clientX - it.x, e.clientY - it.y) > STILL) it.moved = true;
      else if (api.current?.getAppState().activeTool.type === 'selection' && (e.target as Element).matches?.('canvas')) e.stopImmediatePropagation();
    };
    addEventListener('pointermove', move, true);
    const up = (e: PointerEvent) => { pressed.current.fingers.delete(e.pointerId); };
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
    return () => { clearTimeout(following.current); removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); };
  }, []);

  const initial = useRef<ExcalidrawInitialDataState>({
    elements: (scene?.elements ?? []) as ExcalidrawElement[], files: pictures as BinaryFiles, scrollToContent: !scene?.view,
    appState: { ...(scene?.view as Partial<AppState>), ...(scene && { viewBackgroundColor: scene.background }) },
  });
  return (
    <div ref={box} style={{ height: '100%' }} onPointerDownCapture={down}>
      <Excalidraw initialData={initial.current} onChange={change} theme="light" langCode={lang === 'pt' ? 'pt-BR' : 'en'} validateEmbeddable={false} aiEnabled={false}
        excalidrawAPI={(it) => { api.current = it; it.onPointerUp(click); }}
        onLinkOpen={(element, e) => {
          e.preventDefault();
          clearTimeout(following.current);
          const link = element.link ?? '';
          if (isElementLink(link)) {
            const id = new URL(link).searchParams.get('element');
            const to = api.current!.getSceneElements().filter((x) => x.id === id || x.groupIds.includes(id ?? ''));
            if (to.length) api.current!.scrollToContent(to, { animate: true });
          } else onAddress(link);
        }}
        UIOptions={{ canvasActions: { export: false, loadScene: false, saveToActiveFile: false, toggleTheme: false, saveAsImage: false } }}>
        <MainMenu>
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
    </div>
  );
}
