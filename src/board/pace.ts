// How often Excalidraw draws. At each step of a pinch it draws all that is on the screen, hundreds of small pictures, and when the fingers leave it makes
// every one of them again at the new size, at once: a tablet cannot keep up with either. Here a pinch only stretches what is drawn, as maps do, and the
// pictures are made again some at a time. `boardParts`, in vite.config.ts, puts these two in its code.

interface View { scrollX: number; scrollY: number; zoom: { value: number } }
/** What Excalidraw draws its scene from: more than this, but the rest is only passed on. */
export interface Config { canvas: HTMLCanvasElement | null; appState: View & { width: number; height: number; viewBackgroundColor: string; shouldCacheIgnoreZoom: boolean } }

const REST = 200; // ms between two drawings in a pinch, while little of the screen is without one
const BARE = 0.35; // how much of the screen may be without a drawing until then
const EDGE = 0.05; // and how much until the fingers leave
const ENOUGH = 16; // ms: what may be spent in one frame on making pictures again

/** Where what was drawn for one view goes in another, in pixels, and how much of the screen it leaves bare. */
export function stretched(was: View, now: View, width: number, height: number) {
  const scale = now.zoom.value / was.zoom.value;
  const [x, y] = [(now.scrollX - was.scrollX) * now.zoom.value, (now.scrollY - was.scrollY) * now.zoom.value];
  const seen = (from: number, size: number) => Math.max(0, Math.min(size, from + size * scale) - Math.max(0, from)) / size;
  return { x, y, scale, bare: 1 - seen(x, width) * seen(y, height) };
}

const drawn = new WeakMap<HTMLCanvasElement, { view: View; width: number; height: number; at: number }>();
let last: Config | null = null;
let drawing = false;
/** When the first picture of this drawing was made again. Not when the drawing began: with many of them, only showing the others would take all the time, and the last ones would never be made. */
let began = 0;
let left = false;

/** In the place of the drawing of the scene. */
export function paced<C extends Config>(config: C, draw: (config: C) => void) {
  last = config;
  const { canvas, appState } = config;
  if (!canvas) return;
  const { scrollX, scrollY, zoom, width, height, shouldCacheIgnoreZoom: moving } = appState;
  if (moving) watch();
  const was = drawn.get(canvas);
  if (moving && was && was.width === width && was.height === height) {
    const { x, y, scale, bare } = stretched(was.view, appState, width, height);
    if (bare < EDGE || (bare < BARE && performance.now() - was.at < REST)) {
      Object.assign(canvas.style, { transformOrigin: '0 0', transform: `translate(${x}px, ${y}px) scale(${scale})` });
      canvas.parentElement!.style.background = appState.viewBackgroundColor; // what is bare
      return;
    }
  }
  drawing = true;
  began = 0;
  left = false;
  try { draw(config); } finally { drawing = false; }
  canvas.style.transform = '';
  drawn.set(canvas, { view: { scrollX, scrollY, zoom: { value: zoom.value } }, width, height, at: performance.now() });
  if (left) requestAnimationFrame(() => { if (last === config && canvas.isConnected) paced(config, draw); });
}

/** Whether the picture of an element may be made again now, for the new zoom. Until it is, the one of before is shown, larger or smaller. */
export function mayRemake() {
  if (!drawing) return true;
  began ||= performance.now();
  if (performance.now() - began < ENOUGH) return true;
  left = true;
  return false;
}

/** How long each frame of the last pinches took, for the measures. */
const frames: number[] = [];
let watching = false;
function watch() {
  if (watching) return;
  watching = true;
  let before = 0;
  requestAnimationFrame(function next(now) {
    if (before) frames.push(now - before);
    if (frames.length > 600) frames.shift();
    before = now;
    watching = !!last?.appState.shouldCacheIgnoreZoom && !!last.canvas?.isConnected;
    if (watching) requestAnimationFrame(next);
  });
}
export const paces = (): readonly number[] => frames;
