// Where a pinch leaves what was drawn before it.
import { expect, test } from 'bun:test';
import { isIn, mayRemake, paced, stretched, wider } from '../src/board/pace';

const view = (scrollX: number, scrollY: number, zoom: number) => ({ scrollX, scrollY, zoom: { value: zoom } });
/** Where a point of the scene is on the screen, as Excalidraw says. */
const on = (v: ReturnType<typeof view>, x: number, y: number) => [(x + v.scrollX) * v.zoom.value, (y + v.scrollY) * v.zoom.value];

test('each point goes to where it would be drawn', () => {
  for (let i = 0; i < 500; i++) {
    const some = (from: number, to: number) => from + Math.random() * (to - from);
    const [was, now] = [0, 1].map(() => view(some(-900, 900), some(-900, 900), some(0.1, 5)));
    const { x, y, scale } = stretched(was, now, 600, 500);
    const point = [some(-2000, 2000), some(-2000, 2000)] as const;
    const [from, to] = [on(was, ...point), on(now, ...point)];
    expect(from[0] * scale + x).toBeCloseTo(to[0], 4);
    expect(from[1] * scale + y).toBeCloseTo(to[1], 4);
  }
});

test('how much of the screen is left bare', () => {
  expect(stretched(view(0, 0, 1), view(0, 0, 1), 600, 500).bare).toBe(0);
  expect(stretched(view(0, 0, 1), view(-100, -100, 2), 600, 500).bare).toBe(0); // closer, and the sides go out
  expect(stretched(view(0, 0, 1), view(0, 0, 0.5), 600, 500).bare).toBeCloseTo(0.75); // away, and it takes a quarter
  expect(stretched(view(0, 0, 1), view(300, 0, 1), 600, 500).bare).toBeCloseTo(0.5);
  expect(stretched(view(0, 0, 1), view(2000, 0, 1), 600, 500).bare).toBe(1);
});

test('in a pinch what is around the screen is drawn too, and the screen has it all', () => {
  const now = view(-200, 90, 0.8);
  const { x, y, scale, bare } = stretched(wider(now, 600, 500, 1.5), now, 600, 500);
  expect([x, y, scale, bare].map((n) => +n.toFixed(6))).toEqual([-150, -125, 1.5, 0]);
  // A little further away, or to the side, and nothing is bare yet.
  expect(stretched(wider(now, 600, 500, 1.5), view(-200 + 100 / 0.8, 90, 0.8), 600, 500).bare).toBe(0);
  const seen = (x: number, y: number) => isIn({ x, y, width: 100, height: 20 }, view(0, 0, 0.5), 600, 500);
  expect([seen(0, 0), seen(1190, 990), seen(-90, 0), seen(1300, 0), seen(0, -200)]).toEqual([true, true, true, false, false]);
});

test('every picture is made again in the end, however long the others take to be drawn, and then it stops', async () => {
  const canvas = { style: {}, isConnected: true, parentElement: { style: {} } } as unknown as HTMLCanvasElement;
  const waiting: (() => void)[] = [];
  globalThis.requestAnimationFrame = ((f: () => void) => waiting.push(f)) as unknown as typeof requestAnimationFrame;
  // A clock of its own: with the real one, the time that other programs take from this one would count as drawing.
  let clock = 1000;
  const { now } = performance;
  performance.now = () => clock;
  const busy = (ms: number) => { clock += ms; };
  const pictures = Array.from({ length: 120 }, () => 1);
  const appState = { scrollX: 0, scrollY: 0, zoom: { value: 2 }, width: 600, height: 500, viewBackgroundColor: '#fff', shouldCacheIgnoreZoom: false };
  let draws = 0;
  try {
    paced({ canvas, appState, elementsMap: new Map(), visibleElements: [] }, () => {
      draws++;
      pictures.forEach((zoom, i) => { busy(0.3); if (zoom !== 2 && mayRemake()) { busy(0.5); pictures[i] = 2; } });
    });
    expect(pictures).toContain(1); // not all at once
    while (waiting.length && draws < 100) waiting.shift()!();
  } finally { performance.now = now; }
  expect(pictures).not.toContain(1);
  expect(draws).toBeLessThan(15);
});
