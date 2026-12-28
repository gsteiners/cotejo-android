// Joins the versions of a board that were changed apart, and says what the computer and the devices tell each other of it. The first half does as
// `board_merge.py` of Cotejo and the second as its `board_share.py`, whose first lines say why each thing is so: a change to one goes to the
// other, and `boards.test.ts` compares them over drawn boards. It has no page, database, network or clock.

export type Element = Record<string, any>;
/** Of a file of Excalidraw, or as it is told (`lean`): then `files` has the names of the pictures, and `appState` only what is of the drawing. */
export interface Scene { elements: Element[]; appState?: Record<string, any>; files?: Record<string, any>; [key: string]: any }
type Elements = Map<string, Element>;
type Sides = [Elements, Elements];
type Pair = [number, number];

const STAMP = ['version', 'versionNonce', 'updated'];
const PLACE = ['x', 'y'];
const SIZE = ['width', 'height', 'baseHeight', 'scale', 'crop', 'points', 'pressures', 'simulatePressure'];
const LINE = ['x', 'y', 'width', 'height', 'points', 'startBinding', 'endBinding', 'fixedSegments', 'startIsSpecial', 'endIsSpecial', 'elbowed', 'lastCommittedPoint'];
const TRACE = ['x', 'y', 'width', 'height', 'points'];
const WORDS = ['originalText', 'rawText', 'text', 'width', 'height', 'autoResize'];
const LETTERS = ['fontSize', 'fontFamily', 'lineHeight', 'baseFontSize'];
const BINDINGS = ['startBinding', 'endBinding'];
const RESTATED = new Set([...STAMP, 'index', 'boundElements', 'seed', 'lastCommittedPoint']);
const RESTATED_IN_TEXT = new Set(['text', 'rawText', 'width', 'height', 'lineHeight', 'baseFontSize', 'autoResize']);
const PAD = 5;
const BESIDE = 24;

export interface Joined { scene: Scene; twice: string[]; kept: string[] }

// --------------------------------------------------------------------------- values

const quoted = (s: string) => JSON.stringify(s).replace(/[\x7f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
/** The same text for the same value, whatever the order of its keys. All in ASCII, as in Python. */
export function textOf(value: any): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return quoted(value);
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(textOf).join(',')}]`;
  return `{${Object.keys(value).sort().map((k) => `${quoted(k)}:${textOf(value[k])}`).join(',')}}`;
}
/** FNV-1a, twice. */
function copyId(id: string, words: string) {
  const data = new TextEncoder().encode(`${id}\n${words}`);
  return [0x811c9dc5, 0x01000193].map((seed) => {
    let h = seed;
    for (const byte of data) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  }).join('');
}

function equal(x: any, y: any): boolean {
  if (x === y) return true;
  if (typeof x !== 'object' || typeof y !== 'object' || !x || !y || Array.isArray(x) !== Array.isArray(y)) return false;
  const keys = Object.keys(x);
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && equal(x[k], y[k]));
}
/** Which of two lists of values is the greater: over 0, the first. */
function order(x: (number | string)[], y: (number | string)[]) {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
  return 0;
}
/** The greatest by what `by` gives, and the first of those that are equal. */
const most = <T>(all: T[], by: (one: T) => (number | string)[]) => all.reduce((best, one) => (order(by(one), by(best)) > 0 ? one : best));
const sorted = (all: Iterable<string>) => [...new Set(all)].sort();

/** The greater is the newer. */
const stamp = (e: Element): Pair => [e.version || 0, -(e.versionNonce || 0) || 0];
const wordsOf = (e: Element): string => (typeof e.originalText === 'string' ? e.originalText : String(e.text || ''));
const isLine = (e: Element) => 'points' in e && e.type !== 'freedraw';
const num = (e: Element, key: string): number => (typeof e[key] === 'number' ? e[key] : 0);

// --------------------------------------------------------------------------- what changed

function sameKey(key: string, x: any, y: any) {
  if (BINDINGS.includes(key) && x && y && typeof x === 'object' && typeof y === 'object' && !equal(Object.keys(x).sort(), Object.keys(y).sort())) return x.elementId === y.elementId;
  return equal(x, y);
}
const differ = (x: Element, y: Element, keys: string[]) => keys.some((k) => !sameKey(k, x[k], y[k]));

/** Whether somebody changed an element, and did not only write it in another way. */
export function changed(before: Element, now: Element): boolean {
  if (order(stamp(before), stamp(now))) return true;
  const inText = now.type === 'text' && wordsOf(before) === wordsOf(now);
  return Object.keys(before).some((k) => k in now && !RESTATED.has(k) && !(inText && RESTATED_IN_TEXT.has(k)) && !sameKey(k, before[k], now[k]));
}
const alike = (x: Element, y: Element) => sorted([...Object.keys(x), ...Object.keys(y)]).every((k) => STAMP.includes(k) || k === 'index' || k === 'boundElements' || equal(x[k] ?? null, y[k] ?? null));
/** Those that were not deleted, by their ids. */
export const elementsOf = (scene: Scene | null | undefined): Elements => new Map((scene?.elements ?? []).filter((e) => !e.isDeleted).map((e) => [String(e.id || textOf(e)), e]));

// --------------------------------------------------------------------------- what goes together

function unitsOf(...sides: Elements[]): Map<string, string> {
  const above = new Map<string, string>();
  const top = (x: string) => {
    for (;;) {
      const up = above.get(x);
      if (up === undefined) above.set(x, x);
      if (up === undefined || up === x) return x;
      x = up;
    }
  };
  for (const side of sides) for (const [i, e] of side) for (const other of [...(e.groupIds ?? []).map((g: string) => `group ${g}`), ...(e.containerId ? [`id ${e.containerId}`] : [])]) {
    const [one, two] = [top(`id ${i}`), top(other)];
    above.set(one > two ? one : two, one > two ? two : one);
  }
  return new Map(sides.flatMap((side) => [...side.keys()].map((i): [string, string] => [i, top(`id ${i}`)])));
}

function setsOf(base: Elements): Set<string>[] {
  const found = new Map<string, Set<string>>();
  const add = (name: string, ...ids: string[]) => { const set = found.get(name) ?? new Set(); ids.forEach((i) => set.add(i)); found.set(name, set); };
  for (const [i, e] of base) {
    if (base.has(e.containerId)) add(`id ${e.containerId}`, e.containerId, i);
    for (const g of e.groupIds ?? []) add(`group ${g}`, i);
  }
  return [...found.values()];
}

function staying(base: Elements, a: Elements, b: Elements): [Set<string>, string[]] {
  const stay = new Set([...a.keys(), ...b.keys()].filter((i) => (a.has(i) && b.has(i)) || !base.has(i) || changed(base.get(i)!, (a.get(i) ?? b.get(i))!)));
  const sets = setsOf(base);
  for (;;) {
    const more = new Set<string>();
    for (const one of sets) for (const [lost, other] of [[a, b], [b, a]]) {
      const ids = [...one];
      if (!ids.some((i) => lost.has(i)) && ids.some((i) => stay.has(i))) ids.filter((i) => other.has(i)).forEach((i) => more.add(i));
    }
    for (const i of stay) for (const side of [a, b]) {
      const box = side.get(i)?.containerId;
      if ((a.has(box) || b.has(box)) && box !== base.get(i)?.containerId) more.add(box);
    }
    const before = stay.size;
    more.forEach((i) => stay.add(i));
    if (stay.size === before) return [stay, sorted([...stay].filter((i) => base.has(i) && !(a.has(i) && b.has(i))))];
  }
}

// --------------------------------------------------------------------------- one element

/** An element on both sides, how it was, and over 0 when the unit it belongs to is newer in `a`. */
interface Both { base: Element; a: Element; b: Element; unit: number }

function pick({ base, a, b, unit }: Both, keys: string[], byUnit = false): Element {
  if (keys.every((k) => equal(a[k], b[k]))) return a;
  const [inA, inB] = [differ(base, a, keys), differ(base, b, keys)];
  if (inA !== inB) return inA ? a : b;
  if (inA && byUnit && unit) return unit > 0 ? a : b;
  const newer = order(stamp(a), stamp(b));
  if (inA && newer) return newer > 0 ? a : b;
  return most([a, b], (e) => [keys.filter((k) => k in e).length, textOf(keys.map((k) => e[k] ?? null))]);
}
const take = (out: Element, side: Element, keys: string[]) => { for (const k of keys) if (k in side) out[k] = side[k]; else delete out[k]; };

function joinOne(s: Both): [Element, Element | null] {
  const { base, a, b } = s;
  if (Object.keys(base).length) {
    const [inA, inB] = [changed(base, a), changed(base, b)];
    if (inA !== inB) return [{ ...(inA ? a : b) }, null];
    if (!inA) return [{ ...most([a, b], (e) => [Object.keys(e).length, textOf(e)]) }, null];
  }
  if (a.type !== b.type) return [{ ...pick(s, ['type']) }, null];

  const out: Element = {};
  let beside: Element | null = null;
  let groups = isLine(a) || isLine(b) ? [LINE] : [PLACE, SIZE];
  const isText = a.type === 'text';
  if (isText) {
    groups = [PLACE];
    if (wordsOf(a) === wordsOf(b)) groups.push([...WORDS, ...LETTERS]);
    else {
      const [inA, inB] = [wordsOf(a) !== wordsOf(base), wordsOf(b) !== wordsOf(base)];
      let said = inA ? a : b;
      if ((inA && inB) || !Object.keys(base).length) {
        const first = order([...stamp(a), textOf(wordsOf(a))], [...stamp(b), textOf(wordsOf(b))]) > 0;
        [said, beside] = first ? [a, b] : [b, a];
      }
      const letters = pick(s, LETTERS);
      take(out, said, WORDS);
      take(out, letters, LETTERS);
      if (num(said, 'fontSize') && letters.fontSize !== said.fontSize) {
        const larger = num(letters, 'fontSize') / num(said, 'fontSize');
        Object.assign(out, { width: num(said, 'width') * larger, height: num(said, 'height') * larger });
      }
    }
  }
  for (const keys of groups) take(out, pick(s, keys, true), keys);
  const done = new Set([...STAMP, 'index', ...groups.flat(), ...(isText ? [...WORDS, ...LETTERS] : [])]);
  for (const k of sorted([...Object.keys(a), ...Object.keys(b)])) if (!done.has(k)) take(out, pick(s, [k], k === 'angle'), [k]);
  return [out, beside];
}

function unitNewer(base: Elements, a: Elements, b: Elements, units: Map<string, string>): Map<string, number> {
  const newest = new Map<string, [Pair, Pair]>();
  const later = (x: Pair, y: Pair) => (order(x, y) >= 0 ? x : y);
  for (const [i, x] of a) {
    const [y, was] = [b.get(i), base.get(i)];
    if (!y || (was && !(changed(was, x) && changed(was, y)))) continue;
    const at = newest.get(units.get(i)!) ?? [stamp(x), stamp(y)];
    newest.set(units.get(i)!, [later(at[0], stamp(x)), later(at[1], stamp(y))]);
  }
  return new Map([...newest].map(([u, [x, y]]) => [u, order(x, y)]));
}

// --------------------------------------------------------------------------- what is over what

type Rank = [string, number];
function ranksOf(side: Elements): Map<string, Rank> {
  const ranks = new Map<string, Rank>();
  let [last, after] = ['', 0];
  for (const [i, { index }] of side) {
    [last, after] = typeof index === 'string' && index > last ? [index, 0] : [last, after + 1];
    ranks.set(i, [last, after]);
  }
  return ranks;
}
function pileOf(out: Elements, base: Elements, a: Elements, b: Elements): Element[] {
  const [was, inA, inB] = [ranksOf(base), ranksOf(a), ranksOf(b)];
  const ranks = new Map<string, Rank>();
  const as = (x: Rank, y: Rank | undefined) => !!y && !order(x, y);
  for (const [i, e] of out) {
    const [x, y, before] = [inA.get(i), inB.get(i), was.get(i)];
    let [side, rank] = x ? [a, x] : [b, y!];
    if (x && y) {
      if (as(x, before) !== as(y, before)) [side, rank] = as(x, before) ? [b, y] : [a, x];
      else [side, rank] = most<[Elements, Rank]>([[a, x], [b, y]], ([s, r]) => [...stamp(s.get(i)!), ...r, textOf(s.get(i)!.index ?? null)]);
    }
    ranks.set(i, rank);
    take(e, side.get(i)!, ['index']);
  }
  return [...out.keys()].sort((i, j) => order([...ranks.get(i)!, i], [...ranks.get(j)!, j])).map((i) => out.get(i)!);
}

// --------------------------------------------------------------------------- the pieces together again

/** The sides that have an element, the newer first; with `also`, that of the box it is tied to tells apart those where it is the same. */
function byAge(i: string, sides: Sides, also?: string): Elements[] {
  const have = sides.filter((s) => s.has(i));
  if (have.length === 2) for (const one of [i, also ?? '']) {
    const [x, y] = have.map((s) => s.get(one));
    if (!equal(x, y)) return order([...stamp(x ?? {}), textOf(x ?? null)], [...stamp(y ?? {}), textOf(y ?? null)]) > 0 ? have : have.reverse();
  }
  return have;
}

function putText(text: Element, i: string, out: Elements, sides: Sides) {
  const at: string = text.containerId;
  const box = out.get(at)!;
  const line = isLine(box);
  const together = byAge(i, sides, at).filter((s) => s.has(at) && s.get(i)!.containerId === at);
  const found: [boolean, number, number][] = [];
  for (const s of together) {
    const [t, was] = [s.get(i)!, s.get(at)!];
    if (differ(t, text, ['width', 'height', 'textAlign', 'verticalAlign']) || differ(was, box, line ? TRACE : ['width', 'height', 'angle', 'type'])) continue;
    const [right, down] = [num(box, 'x') - num(was, 'x'), num(box, 'y') - num(was, 'y')];
    found.push([!right && !down, num(t, 'x') + right, num(t, 'y') + down]);
  }
  if (found.length) {
    [, text.x, text.y] = found.find((f) => f[0]) ?? found[0];
    return;
  }
  const [width, height] = [num(text, 'width'), num(text, 'height')];
  if (line) {
    const points: number[][] = box.points?.length ? box.points : [[0, 0]];
    const half = Math.floor(points.length / 2);
    const middle = points.length % 2 ? points[half] : [0, 1].map((n) => (points[half - 1][n] + points[half][n]) / 2);
    [text.x, text.y] = [num(box, 'x') + middle[0] - width / 2, num(box, 'y') + middle[1] - height / 2];
    return;
  }
  const same = together.find((s) => !differ(s.get(at)!, box, ['width', 'height']));
  if (same) {
    const more = height - num(same.get(i)!, 'height');
    if (more > 0) box.height = num(box, 'height') + more * (box.type === 'ellipse' ? Math.sqrt(2) : box.type === 'diamond' ? 2 : 1);
  }
  const [wide, high] = [num(box, 'width'), num(box, 'height')];
  const edge = box.type === 'ellipse' ? (1 - Math.sqrt(0.5)) / 2 : box.type === 'diamond' ? 0.25 : 0;
  const [left, top] = [num(box, 'x') + PAD + wide * edge, num(box, 'y') + PAD + high * edge];
  const [room, tall] = [wide * (1 - 2 * edge) - 2 * PAD - width, high * (1 - 2 * edge) - 2 * PAD - height];
  text.x = left + room * (text.textAlign === 'left' ? 0 : text.textAlign === 'right' ? 1 : 0.5);
  text.y = top + tall * (text.verticalAlign === 'top' ? 0 : text.verticalAlign === 'bottom' ? 1 : 0.5);
}

function follow(arrow: Element, i: string, out: Elements, sides: Sides) {
  const { points } = arrow;
  if (arrow.elbowed || arrow.angle || !Array.isArray(points) || points.length < 2) return;
  const moves = ([['startBinding', 0], ['endBinding', points.length - 1]] as [string, number][]).map(([key, n]): Pair => {
    const tied: string | undefined = arrow[key]?.elementId;
    const box = out.get(tied!);
    if (!box) return [0, 0];
    const found: Pair[] = [];
    for (const s of byAge(i, sides, tied)) {
      const was = s.get(tied!);
      if (!was || differ(s.get(i)!, arrow, TRACE)) continue;
      found.push([['x', 'width'], ['y', 'height']].map(([x, size], k) => {
        const grew = num(box, size) - num(was, size);
        const share = grew && num(was, size) ? (num(arrow, x) + points[n][k] - num(was, x)) / num(was, size) : 0;
        return num(box, x) - num(was, x) + share * grew;
      }) as Pair);
    }
    return !found.length || found.some(([x, y]) => !x && !y) ? [0, 0] : found[0];
  });
  const [[sx, sy], [ex, ey]] = moves;
  if (!sx && !sy && !ex && !ey) return;
  Object.assign(arrow, { x: num(arrow, 'x') + sx, y: num(arrow, 'y') + sy });
  const last = points.at(-1);
  const now: number[][] = [points[0], ...points.slice(1, -1).map((p: number[]) => [p[0] - sx, p[1] - sy, ...p.slice(2)]), [last[0] - sx + ex, last[1] - sy + ey, ...last.slice(2)]];
  arrow.points = now;
  ['width', 'height'].forEach((size, k) => { arrow[size] = Math.max(...now.map((p) => p[k])) - Math.min(...now.map((p) => p[k])); });
}

/** What each element says that is tied to it: the same that those say of it. */
function bound(out: Elements, sides: Sides) {
  const tied = new Map<string, Map<string, string>>();
  for (const [i, e] of out) for (const other of new Set<string>([e.type === 'text' ? e.containerId : null, ...BINDINGS.map((k) => e[k]?.elementId)])) {
    if (other === null || other === undefined) continue;
    if (!tied.has(other)) tied.set(other, new Map());
    tied.get(other)!.set(i, e.type === 'text' ? 'text' : 'arrow');
  }
  for (const [i, e] of out) {
    const wanted = tied.get(i) ?? new Map<string, string>();
    const before = byAge(i, sides).map((s) => (s.get(i)!.boundElements ?? []).filter((r: Element) => wanted.has(r.id)) as Element[]);
    const whole = before.find((refs) => refs.length === wanted.size && new Set(refs.map((r) => r.id)).size === refs.length) ?? sorted(wanted.keys()).map((id) => ({ id, type: wanted.get(id) }));
    if (whole.length || e.boundElements?.length) e.boundElements = whole;
  }
}

/** A text out of its box, and beside it. */
function loose(text: Element, box: Element) {
  const near = isLine(box) ? text : box;
  Object.assign(text, { x: num(near, 'x') + num(near, 'width') + BESIDE, containerId: null, autoResize: false });
}

function mend(out: Elements, base: Elements, sides: Sides) {
  const inside = new Map<string, string[]>();
  const boxes = new Set([...out].filter(([, e]) => e.type !== 'text').map(([i]) => i));
  for (const [i, e] of out) {
    for (const [k, fit] of [['frameId', out], ['containerId', boxes]] as [string, { has: (i: string) => boolean }][]) if (e[k] && !fit.has(e[k])) e[k] = byAge(i, sides).find((s) => fit.has(s.get(i)![k]))?.get(i)![k] ?? null;
    for (const k of BINDINGS) if (e[k] && !out.has(e[k].elementId)) e[k] = null;
    if (e.containerId) inside.set(e.containerId, [...(inside.get(e.containerId) ?? []), i]);
  }
  for (const [at, texts] of inside) {
    const first = most(texts, (i) => [base.has(i) ? 1 : 0, ...most(sides.filter((s) => s.has(i)).map((s) => stamp(s.get(i)!)), (x) => x), i]);
    for (const i of texts) if (i !== first) loose(out.get(i)!, out.get(at)!); // each side wrote in the same empty box
    inside.set(at, [first]);
  }
  for (const line of [false, true]) {
    for (const [at, [i]] of inside) if (isLine(out.get(at)!) === line) putText(out.get(i)!, i, out, sides);
    if (!line) for (const [i, e] of out) if (e.type === 'arrow') follow(e, i, out, sides);
  }
}

/** The words that were changed on both sides and are not in the drawing go beside those that are. Gives of which text each one is. */
function putBeside(out: Elements, older: Map<string, Element>): [string, string][] {
  const made: [string, string][] = [];
  for (const i of sorted(older.keys())) {
    const said = older.get(i)!;
    const id = copyId(i, wordsOf(said));
    if (out.has(id)) continue;
    const now = out.get(i)!;
    let near = out.get(now.containerId || '') ?? now;
    if (isLine(near)) near = now;
    const copy: Element = { ...said, id, x: num(near, 'x') + num(near, 'width') + BESIDE, y: num(now, 'y'), groupIds: [], boundElements: null, containerId: null };
    if (said.containerId) copy.autoResize = false;
    if (!out.has(copy.frameId)) copy.frameId = null;
    copy.index = typeof now.index === 'string' ? `${now.index}V` : null;
    out.set(id, copy);
    made.push([id, i]);
  }
  return made;
}

// --------------------------------------------------------------------------- the whole

/** What is not of the elements has no version: when both changed it, any of the two will do, but always the same. */
function keysOf(base: Record<string, any> | null | undefined, a: Record<string, any>, b: Record<string, any>, leave: string[] = []) {
  const out: Record<string, any> = {};
  for (const k of sorted([...Object.keys(a), ...Object.keys(b)])) {
    if (leave.includes(k)) continue;
    const was = base && k in base;
    if (k in a && k in b) out[k] = equal(a[k], b[k]) || (was && equal(b[k], base[k])) ? a[k] : was && equal(a[k], base[k]) ? b[k] : most([a[k], b[k]], (v) => [textOf(v)]);
    else {
      const now = k in a ? a[k] : b[k];
      if (!was || !equal(now, base[k])) out[k] = now;
    }
  }
  return out;
}

function date(e: Element, from: Element[]) {
  const newest = most(from, (s) => [...stamp(s), textOf(s)]);
  take(e, newest, STAMP);
  if (alike(e, newest)) return;
  const same = from.find((s) => !order(stamp(s), stamp(newest)) && alike(e, s));
  if (same) take(e, same, STAMP); else e.version = stamp(newest)[0] + 1;
}

export function merge(base: Scene | null, a: Scene, b: Scene): Joined {
  const [was, inA, inB] = [base, a, b].map(elementsOf);
  const sides: Sides = [inA, inB];
  const [stay, kept] = staying(was, inA, inB);
  const units = unitsOf(was, inA, inB);
  const newer = unitNewer(was, inA, inB, units);
  const out: Elements = new Map();
  const older = new Map<string, Element>();
  for (const i of sorted(stay)) {
    const [x, y] = [inA.get(i), inB.get(i)];
    if (!x || !y) { out.set(i, { ...(x ?? y) }); continue; }
    const [e, beside] = joinOne({ base: was.get(i) ?? {}, a: x, b: y, unit: newer.get(units.get(i)!) ?? 0 });
    out.set(i, e);
    if (beside) older.set(i, beside);
  }
  mend(out, was, sides);
  const pile = pileOf(out, was, inA, inB);
  bound(out, sides);
  for (const [i, e] of out) date(e, sides.flatMap((s) => s.get(i) ?? []));
  const twice = putBeside(out, older);
  for (const [id, of] of twice) pile.splice(pile.indexOf(out.get(of)!) + 1, 0, out.get(id)!);
  const scene = keysOf(base, a, b, ['elements', 'files', 'appState']) as Scene;
  scene.elements = pile;
  scene.appState = keysOf(base?.appState ?? {}, a.appState ?? {}, b.appState ?? {});
  const [shown, known] = [new Set(pile.map((e) => e.fileId)), new Set([...a.elements, ...b.elements].map((e) => e.fileId))];
  scene.files = Object.fromEntries(Object.entries(keysOf(null, a.files ?? {}, b.files ?? {})).filter(([k]) => shown.has(k) || !known.has(k)));
  return { scene, twice: twice.map(([id]) => id), kept };
}

// --------------------------------------------------------------------------- the drawing, as it is told

const FORMAT = 1;
const STATE = ['viewBackgroundColor', 'gridSize', 'gridStep', 'gridModeEnabled'];
export const FILE = /^quadro-([0-9a-f]{32})-([0-9a-f]{8})\.stacks$/;
export const PICTURE = /^imagem-[0-9a-f]{32}\.stacks$/;
export const fileName = (key: string, who: string) => `quadro-${key}-${who}.stacks`;

export interface Picture { mimeType: string; dataURL: string }
/** What a drawing is told as. */
export interface Lean extends Scene { appState: Record<string, any>; /** The name of each picture, by its `fileId`. */ files: Record<string, string> }

export async function pictureName({ mimeType, dataURL }: Picture) {
  const said = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${mimeType}\n${dataURL}`)));
  return `imagem-${Array.from(said.slice(0, 16), (n) => n.toString(16).padStart(2, '0')).join('')}.stacks`;
}
/** A drawing as it is told, and its pictures by their names. One that did not come yet goes on with the name it had `before`. */
export async function lean(scene: Scene, before?: Lean): Promise<{ scene: Lean; pictures: Map<string, Picture> }> {
  const elements = scene.elements.filter((e) => !e.isDeleted);
  const [files, pictures] = [{} as Record<string, string>, new Map<string, Picture>()];
  for (const i of sorted(elements.flatMap((e) => (e.fileId ? [String(e.fileId)] : [])))) {
    const f = scene.files?.[i];
    if (typeof f?.dataURL === 'string' && typeof f.mimeType === 'string') {
      const picture = { mimeType: f.mimeType, dataURL: f.dataURL };
      files[i] = await pictureName(picture);
      pictures.set(files[i], picture);
    } else if (before?.files[i]) files[i] = before.files[i];
  }
  const state = scene.appState ?? {};
  return { scene: { elements, appState: Object.fromEntries(STATE.flatMap((k) => (state[k] === null || state[k] === undefined ? [] : [[k, state[k]]]))), files }, pictures };
}

// --------------------------------------------------------------------------- versions

/** How many changes made in each device are in a version. */
export type Clock = Record<string, number>;
export interface Version { clock: Clock; at: string; name: string; /** The board was deleted: the drawing is that of then. */ gone: boolean; scene: Lean }

export const within = (a: Clock, b: Clock) => Object.entries(a).every(([k, n]) => (b[k] ?? 0) >= n);
/** Tells one version from another. */
export const saidOf = (v: Version) => copyId('', textOf(v));

/** Whether nobody drew anything from one to the other. */
export function same(a: Version, b: Version) {
  const [x, y] = [elementsOf(a.scene), elementsOf(b.scene)];
  return a.name === b.name && a.gone === b.gone && x.size === y.size && [...x].every(([i, e]) => y.has(i) && !changed(e, y.get(i)!)) && equal(a.scene.appState, b.scene.appState) && equal(a.scene.files, b.scene.files);
}
/** What `who` made of the newest version. */
export const drawn = (head: Version | undefined, who: string, at: string, name: string, scene: Lean, gone = false): Version =>
  ({ clock: { ...head?.clock, [who]: (head?.clock[who] ?? 0) + 1 }, at, name, gone, scene });

function common(a: Clock, b: Clock, known: Version[]): Version[] {
  const found = new Map(known.filter((v) => within(v.clock, a) && within(v.clock, b)).map((v) => [textOf(v), v]));
  return sorted(found.keys()).filter((k) => ![...found].some(([o, v]) => o !== k && within(found.get(k)!.clock, v.clock) && (!equal(found.get(k)!.clock, v.clock) || o > k))).map((k) => found.get(k)!);
}

/** Two versions as one. The order does not count. */
export function join(a: Version, b: Version, known: Version[]): Version {
  if (equal(a.clock, b.clock)) return most([a, b], (v) => [textOf(v)]);
  if (within(a.clock, b.clock)) return b;
  if (within(b.clock, a.clock)) return a;
  const base = common(a.clock, b.clock, known).reduce<Version | undefined>((all, v) => (all ? join(all, v, known) : v), undefined);
  return {
    clock: Object.fromEntries(sorted([...Object.keys(a.clock), ...Object.keys(b.clock)]).map((k) => [k, Math.max(a.clock[k] ?? 0, b.clock[k] ?? 0)])),
    at: a.at > b.at ? a.at : b.at, name: keysOf(base && { name: base.name }, { name: a.name }, { name: b.name }).name, gone: a.gone && b.gone,
    scene: merge(base?.scene ?? null, a.scene, b.scene).scene as Lean,
  };
}
/** The newest version, with those of the others in it. `known` is all that anybody said, `heads` too. */
export const heard = (head: Version | undefined, known: Version[], heads: Version[]): Version | undefined =>
  heads.map((v): [string, Version] => [textOf(v), v]).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)).reduce((all, [, v]) => (all ? join(all, v, known) : v), head);

/** The newest version, and then those from which somebody whose last known clock is one of `clocks` may have gone on. */
export function pruned(head: Version, known: Version[], clocks: Clock[]): Version[] {
  const kept = new Map([head, ...clocks.flatMap((clock) => common(head.clock, clock, known))].map((v) => [textOf(v), v]));
  return [...kept.values()];
}

// --------------------------------------------------------------------------- files

interface Told { format: number; board: string; by: string; elements: Element[]; versions: (Omit<Version, 'scene'> & Pick<Lean, 'appState' | 'files'> & { of: number[] })[] }

/** The newest is the first. Each different element is there once. */
export function packed(board: string, by: string, versions: Version[]): Told {
  const pool = new Map<string, number>();
  const elements: Element[] = [];
  return {
    format: FORMAT, board, by, elements,
    versions: versions.map(({ clock, at, name, gone, scene }) => ({
      clock, at, name, gone, appState: scene.appState, files: scene.files,
      of: scene.elements.map((e) => {
        const text = textOf(e);
        if (!pool.has(text)) pool.set(text, elements.push(e) - 1);
        return pool.get(text)!;
      }),
    })),
  };
}
/** Fails when it is not a board, or is of a later program. */
export function unpacked(data: unknown): Version[] {
  const { format, elements, versions } = (data ?? {}) as Told;
  if (format !== FORMAT || !Array.isArray(elements) || !Array.isArray(versions) || !versions.length) throw new Error('format');
  return versions.map(({ clock, at, name, gone, of, appState, files }) => {
    const counts = Object.values(clock);
    const scene = { elements: of.map((n) => elements[n]), appState: { ...appState }, files: Object.fromEntries(Object.entries(files).filter(([, f]) => PICTURE.test(f))) };
    if (!counts.length || !counts.every((n) => Number.isInteger(n) && n > 0) || !scene.elements.every((e) => e && typeof e === 'object' && !Array.isArray(e))) throw new Error('version');
    return { clock: { ...clock }, at: String(at), name: String(name), gone: !!gone, scene };
  });
}
/** All in ASCII, as half of a letter that a drawing may have cannot be written otherwise. */
export const toFile = (data: unknown): Promise<Blob> => new Response(new Blob([JSON.stringify(data).replace(/[\x7f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
export const fromFile = async (data: ArrayBuffer): Promise<unknown> => JSON.parse(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
