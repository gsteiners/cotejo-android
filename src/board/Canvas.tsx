// The part of Excalidraw, as `board/Canvas.tsx` of Cotejo: it knows nothing of what is kept, nor of books. It is built apart from the reader, with its own
// React (`board` in vite.config.ts), and only comes when a board is opened: nothing of the reader may import it but for its types.
import { CaptureUpdateAction, Excalidraw, MainMenu, getCommonBounds, hashElementsVersion, isElementLink, restoreElements, viewportCoordsToSceneCoords } from '@excalidraw/excalidraw';
import type { ExcalidrawElement } from '@excalidraw/excalidraw/element/types';
import type { AppState, BinaryFileData, BinaryFiles, ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types';
import { PointerEvent as ReactPointerEvent, useEffect, useRef } from 'react';
import type { Element } from '../boards';
import type { Drawn } from '../cards';
import { MarkLink, ofLink } from '../links';
import { Put, Taken, bare, cardsIn, leftOf, markOf, putIn } from './elements';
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

/** Where the board is looked at. It is of this device alone. */
export interface Seen { scrollX: number; scrollY: number; zoom: { value: number } }
/** Of what is kept of a drawing besides its elements, what may change here. */
export type Paper = Pick<AppState, 'viewBackgroundColor' | 'gridSize' | 'gridStep' | 'gridModeEnabled'>;
/** By their `fileId`. */
export type Pictures = Record<string, { mimeType: string; dataURL: string }>;

/** What the reader asks of the drawing. The elements are as they are on the screen (`bare`), and go on changing: who keeps them makes a copy. */
export interface Drawing {
  /** It is only to be seen. */
  locked: boolean;
  /** As it was last told, also when it is no longer on the screen. */
  take: () => { elements: readonly Element[]; paper: Paper; files: Pictures; seen: Seen };
  /** Tells one drawing from another, but not where it is looked at. */
  stamp: () => string;
  /** The user is in the middle of something, which another drawing in its place would spoil. */
  busy: () => boolean;
  /** Puts in its place what came from elsewhere. It is not a step of the undoing of here. */
  replace: (elements: Element[], paper: Partial<Paper>) => void;
  show: (pictures: Pictures) => void;
  /** Puts cards in a free place of what is on the screen. A single one is chosen, to be moved at once. */
  put: (board: string, cards: Drawn, many: boolean) => Put;
  /** Takes off cards that were put there, and gives them for `putBack`. Null is that they changed since, and stay. */
  takeOff: (put: Put) => Taken | null;
  /** Puts back what was taken off, where it was. False is that it is only to be seen. */
  putBack: (taken: Taken) => boolean;
  has: (key: string) => boolean;
  /** Goes to the card of a highlight. */
  find: (key: string) => void;
  /** It was moved to another place of the page. */
  moved: () => void;
  /** How long each frame of the last pinches took, in ms. */
  paces: () => readonly number[];
}
export interface Props {
  elements: Element[];
  paper: Partial<Paper>;
  /** Null is to look at all that there is. */
  seen: Seen | null;
  pictures: Pictures;
  locked: boolean;
  lang: 'pt' | 'en';
  /** When it is loaded. */
  onReady: (drawing: Drawing) => void;
  /** Something that is kept changed. */
  onChange: () => void;
  /** `said` is the reference that the card has written in it. */
  onMark: (mark: MarkLink, said: string) => void;
  /** Whether it is of the book beside the board, to which nothing is lost by going at once. */
  isHere: (mark: MarkLink) => boolean;
  /** The touch that led there was the first of two: what was wanted was to write in the card. */
  onUnmark: () => void;
  onAddress: (address: string) => void;
}

const paperOf = ({ viewBackgroundColor, gridSize, gridStep, gridModeEnabled }: AppState): Paper => ({ viewBackgroundColor, gridSize, gridStep, gridModeEnabled });
const ofScreen = (elements: Element[]) => elements as unknown as ExcalidrawElement[];
const filesOf = (pictures: Pictures) => Object.entries(pictures).map(([id, p]) => ({ id, mimeType: p.mimeType, dataURL: p.dataURL, created: Date.now() }) as BinaryFileData);
/** Deleted, as Excalidraw says it. */
const dropped = (e: ExcalidrawElement): ExcalidrawElement => ({ ...e, isDeleted: true, version: e.version + 1, versionNonce: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, updated: Date.now() });
/** Back again, over how it is there now. */
const alive = (e: ExcalidrawElement, over: ExcalidrawElement = e): ExcalidrawElement => ({ ...e, index: over.index, isDeleted: false, version: Math.max(e.version, over.version) + 1, versionNonce: crypto.getRandomValues(new Uint32Array(1))[0] >>> 1, updated: Date.now() });

export function Canvas({ elements: first, paper, seen, pictures, locked, lang, onReady, onChange, onMark, isHere, onUnmark, onAddress }: Props) {
  const api = useRef<ExcalidrawImperativeAPI>(null);
  const box = useRef<HTMLDivElement>(null);
  /** As it was last told, and null until it is loaded. The drawing empties itself when it goes away, and it may be asked for then. */
  const now = useRef<{ elements: readonly ExcalidrawElement[]; appState: AppState; files: BinaryFiles } | null>(null);
  const known = useRef('');
  const tall = useRef(0);
  const change = (elements: readonly ExcalidrawElement[], appState: AppState, files: BinaryFiles) => {
    const fresh = !now.current;
    now.current = { elements, appState, files };
    const { scrollX, scrollY, zoom } = appState;
    const stamp = [drawing.current.stamp(), scrollX, scrollY, zoom.value].join(' ');
    if (fresh) { onReady(drawing.current); if (!seen) requestAnimationFrame(() => api.current?.scrollToContent(undefined, { fitToContent: true, animate: false })); }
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
    const observer = new ResizeObserver(() => { look(); api.current?.refresh(); });
    observer.observe(box.current!);
    return () => { observer.disconnect(); cancelAnimationFrame(frame.current); };
  }, []);

  const drawing = useRef<Drawing>({
    paces,
    locked,
    take: () => {
      const { elements, appState, files } = now.current!;
      const { scrollX, scrollY, zoom } = appState;
      return { elements, paper: paperOf(appState), files: files as Pictures, seen: { scrollX, scrollY, zoom: { value: zoom.value } } };
    },
    stamp: () => [hashElementsVersion(now.current!.elements), ...Object.values(paperOf(now.current!.appState))].join(' '),
    busy: () => {
      const s = api.current!.getAppState();
      return pressed.current.fingers.size > 0 || !!(s.editingTextElement || s.newElement || s.multiElement || s.resizingElement || s.editingLinearElement || s.croppingElementId || s.selectedElementsAreBeingDragged || s.isResizing || s.isRotating);
    },
    replace: (elements, paper) => {
      const old = new Map(api.current!.getSceneElementsIncludingDeleted().map((e) => [e.id, e]));
      const next = new Set(elements.map((e) => e.id));
      // What did not change is the same object, or all of it would be drawn again. What is gone stays as deleted, for the undoing of here.
      const news = new Map(restoreElements(ofScreen(elements), null).map((e) => [e.id, e]));
      const same = (e: ExcalidrawElement) => { const was = old.get(e.id); return was && !was.isDeleted && was.version === e.version && was.versionNonce === e.versionNonce ? was : e; };
      update({
        elements: [...[...news.values()].map(same), ...[...old.values()].filter((e) => !next.has(e.id)).map((e) => (e.isDeleted ? e : dropped(e)))],
        appState: paper as AppState, captureUpdate: CaptureUpdateAction.NEVER,
      });
    },
    show: (pictures) => api.current!.addFiles(filesOf(pictures)),
    takeOff: (put) => {
      const all = api.current!.getSceneElementsIncludingDeleted();
      const { left, changed } = leftOf(put, all);
      if (changed) return null;
      const elements = structuredClone(all.filter((e) => left.has(e.id))) as unknown as Element[];
      const files = Object.fromEntries(elements.flatMap((e) => { const f = e.fileId && now.current!.files[e.fileId]; return f ? [[e.fileId, { mimeType: f.mimeType, dataURL: f.dataURL }]] : []; }));
      // Not a step of the undoing of here either, which would bring back a card whose highlight is gone.
      if (left.size) update({ elements: all.map((e) => (left.has(e.id) ? dropped(e) : e)), captureUpdate: CaptureUpdateAction.NEVER });
      return { elements, files };
    },
    putBack: ({ elements, files }) => {
      if (locked) return false;
      const all = api.current!.getSceneElementsIncludingDeleted();
      const old = new Map(all.map((e) => [e.id, e]));
      // Newer than the same one deleted, or the other devices would keep it so.
      const back = restoreElements(ofScreen(elements.map(bare)), null).filter((e) => old.get(e.id)?.isDeleted !== false).map((e) => alive(e, old.get(e.id)));
      const these = new Map(back.map((e) => [e.id, e]));
      api.current!.addFiles(filesOf(files));
      update({ elements: [...all.map((e) => these.get(e.id) ?? e), ...back.filter((e) => !old.has(e.id))], captureUpdate: CaptureUpdateAction.NEVER });
      return true;
    },
    has: (key) => cardsIn(now.current!.elements).has(key),
    find: (key) => {
      const boxes = api.current!.getSceneElements().filter((e) => !!markOf(e) && ofLink(markOf(e)!) === key);
      if (!boxes.length) return;
      const groups = new Set(boxes[0].groupIds);
      const card = boxes.filter((e) => !groups.size || e.groupIds.some((g) => groups.has(g))); // it may have more than one
      if (!locked) choose(card);
      api.current!.scrollToContent(card, { animate: true });
    },
    moved: () => api.current?.refresh(),
    put: (board, { elements: cards, files }, many) => {
      const { getAppState, getSceneElements, getSceneElementsIncludingDeleted, addFiles, scrollToContent } = api.current!;
      const drawn = restoreElements(ofScreen(cards.map(bare)), null);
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
      const placed = drawn.map((e) => ({ ...e, x: e.x + x - x0, y: e.y + y - y0, index: null }));
      addFiles(Object.values(files) as unknown as BinaryFileData[]);
      update({ elements: [...getSceneElementsIncludingDeleted(), ...placed], captureUpdate: CaptureUpdateAction.IMMEDIATELY });
      if (!many) choose(placed);
      if (!place || y + height > corner.y + seenY || x + width > corner.x + seenX) scrollToContent(placed, many ? { fitToContent: true } : { animate: true, fitToViewport: false });
      return putIn(board, placed);
    },
  });
  /** It says at once how the scene is, as Excalidraw only tells it when it draws. */
  const update = (what: Parameters<ExcalidrawImperativeAPI['updateScene']>[0]) => {
    api.current!.updateScene(what);
    now.current = { ...now.current!, elements: api.current!.getSceneElementsIncludingDeleted(), appState: { ...now.current!.appState, ...what.appState } };
  };
  const choose = (all: readonly ExcalidrawElement[]) => api.current!.updateScene({
    appState: { selectedElementIds: Object.fromEntries(all.filter((e) => !('containerId' in e && e.containerId)).map((e) => [e.id, true as const])), selectedGroupIds: Object.fromEntries(all.flatMap((e) => e.groupIds.map((g) => [g, true]))) },
    captureUpdate: CaptureUpdateAction.NEVER,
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
  /** The reference is the first line of the box that leads to Zotero. */
  const saidIn = (box: ExcalidrawElement) => {
    const all = api.current!.getSceneElements() as readonly Element[];
    const about = all.find((e) => (e.link ?? e.customData?.address)?.startsWith('zotero:') && e.groupIds.some((g: string) => box.groupIds.includes(g)));
    const words = about && all.find((e) => e.containerId === about.id);
    return String(words?.originalText ?? '').split('\n')[0];
  };
  const goTo = (box?: ExcalidrawElement) => {
    const mark = box && markOf(box);
    if (!mark || (led.current && performance.now() - led.current < TWICE)) return; // the second of two
    const said = saidIn(box!);
    if (isHere(mark)) { led.current = performance.now(); onMark(mark, said); } else following.current = window.setTimeout(() => { if (!api.current?.getAppState().editingTextElement) onMark(mark, said); }, locked ? 0 : TWICE);
  };
  const click = (tool: AppState['activeTool'], { hit, origin }: Parameters<Parameters<ExcalidrawImperativeAPI['onPointerUp']>[0]>[1], e: PointerEvent) => {
    const { more, moved, at } = pressed.current;
    if (tool.type !== 'selection' || more || moved || e.timeStamp - at > PRESS || e.shiftKey || e.ctrlKey || e.altKey || e.button > 0) return;
    const all = api.current!.getSceneElements();
    // On a card seen from afar, once it is chosen, a finger is always on one of the handles that change its size, and then nothing is hit.
    const on = hit.element ?? all.findLast((x) => origin.x >= x.x && origin.x <= x.x + x.width && origin.y >= x.y && origin.y <= x.y + x.height);
    const { containerId } = (on ?? {}) as { containerId?: string | null };
    const box = containerId ? all.find((x) => x.id === containerId) : on;
    goTo(box);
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
    const up = (e: PointerEvent) => {
      const { fingers, more, moved, at } = pressed.current;
      const own = fingers.delete(e.pointerId);
      // Excalidraw does not say what is touched in a drawing that is only to be seen.
      if (!locked || !own || more || moved || e.type !== 'pointerup' || e.button > 0 || e.timeStamp - at > PRESS || !(e.target as Element).matches?.('canvas')) return;
      const { x, y } = viewportCoordsToSceneCoords(e, api.current!.getAppState());
      goTo(api.current!.getSceneElements().findLast((b) => markOf(b) && x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height));
    };
    // While a finger is on the board, Excalidraw takes as its own what any other does in the window, as one that scrolls the page. After those of the
    // reader heard of it, and before Excalidraw does.
    const others = (e: PointerEvent) => { if (pressed.current.fingers.size && !pressed.current.fingers.has(e.pointerId) && !box.current?.contains(e.target as Node)) e.stopPropagation(); };
    document.addEventListener('pointermove', others);
    document.addEventListener('pointerup', others);
    // And it counts all the fingers that are on the screen.
    const touched = (e: TouchEvent) => { if ([...e.touches].some((t) => !box.current?.contains(t.target as Node))) e.stopPropagation(); };
    const own = box.current!;
    own.addEventListener('touchstart', touched, true);
    own.addEventListener('touchend', touched, true);
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
    return () => { clearTimeout(following.current); removeEventListener('pointermove', move, true); removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); document.removeEventListener('pointermove', others); document.removeEventListener('pointerup', others); own.removeEventListener('touchstart', touched, true); own.removeEventListener('touchend', touched, true); };
  }, []);

  const initial = useRef<ExcalidrawInitialDataState>({
    elements: ofScreen(first), files: Object.fromEntries(filesOf(pictures).map((f) => [f.id, f])), scrollToContent: !seen, appState: { ...paper, ...(seen as Partial<AppState>) },
  });
  return (
    <div ref={box} style={{ height: '100%' }} onPointerDownCapture={down}>
      <Excalidraw initialData={initial.current} onChange={change} theme="light" viewModeEnabled={locked} langCode={lang === 'pt' ? 'pt-BR' : 'en'} validateEmbeddable={false} aiEnabled={false}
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
