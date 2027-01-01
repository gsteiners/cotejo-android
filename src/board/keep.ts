// What is between a board that is open and the one that is kept. What is drawn is kept by itself, a little after, as Android may close the page at any
// moment; and what comes from another device, through Koofr, goes to the screen as soon as it would not be in the way of a finger.
import { Lean, Version, lean, same, saidOf } from '../boards';
import type { Element } from '../boards';
import { boardsChanged, sendSoon } from '../koofr';
import { Board, allBoards, boardOf, keepLean, pictureOf, setSetting, setting } from '../store';
import type { Drawing, Paper, Pictures } from './Canvas';
import { Put, Taken, bare, dressed, leftOf, strange } from './elements';

const PAUSE = 800; // ms: what is lost, at most, if the page is lost
const LONGEST = 5000; // ms: the same, while a finger draws or something is written
const AGAIN = 400; // ms

export interface Told {
  /** What went wrong with keeping it, or nothing. */
  onTrouble: (what: unknown) => void;
  onName: (name: string) => void;
  /** Somebody deleted it elsewhere. What is drawn after that brings it back. */
  onGone: (gone: boolean) => void;
  /** It has to be opened again: it can no longer be drawn on, or it can now. */
  onOther: () => void;
}

const picturesOf = async (scene: Lean, but: ReadonlySet<string> = new Set()): Promise<Pictures> => {
  const all = await Promise.all(Object.entries(scene.files).filter(([id]) => !but.has(id)).map(async ([id, name]) => [id, await pictureOf(name)] as const));
  return Object.fromEntries(all.flatMap(([id, p]) => (p ? [[id, { mimeType: p.mimeType, dataURL: p.dataURL }]] : [])));
};
const copyOf = <T>(what: T): T => structuredClone(what);
/** For the screen, which changes what it is given. */
const forScreen = (scene: Lean) => copyOf(scene.elements.map(bare));

let current: Keeper | null = null;
let last: Promise<unknown> = Promise.resolve();

export class Keeper {
  private drawing: Drawing | null = null;
  /** What the drawing on the screen was made over. */
  private over: Version;
  /** That of the drawing when it was last kept. */
  private stamp = '';
  private paper: Partial<Paper> = {};
  /** What our Excalidraw does not take to the screen, as a line without length, and so nobody deleted there. */
  private unseen: Element[] = [];
  /** The pictures that are there. */
  private shown = new Set<string>();
  private timer = 0;
  private since = 0;
  private seen = '';
  private closed = false;
  readonly strange: string[];

  private constructor(readonly key: string, board: Board, private readonly told: Told) {
    [this.over] = board.versions;
    this.strange = strange(this.over.scene);
  }
  /** Null is that there is no such board. */
  static async open(key: string, told: Told) {
    await last; // the same one may have been closed a moment ago
    const board = await boardOf(key);
    if (!board) return null;
    const pictures = await picturesOf(board.versions[0].scene);
    const keeper = new Keeper(key, board, told);
    keeper.shown = new Set(Object.keys(pictures));
    return { keeper, name: board.versions[0].name, elements: forScreen(keeper.over.scene), paper: keeper.over.scene.appState as Partial<Paper>, pictures, seen: (await setting('seen'))?.[key] ?? null };
  }

  ready(drawing: Drawing) {
    this.drawing = drawing;
    current = this;
    this.taken();
    this.settle(); // something may have come while it was being opened
  }
  /** The drawing is now as `over`. */
  private taken() {
    const { elements, paper } = this.drawing!.take();
    this.stamp = this.drawing!.stamp();
    this.paper = paper;
    const there = new Set(elements.map((e) => e.id));
    this.unseen = this.over.scene.elements.filter((e) => !there.has(e.id));
  }

  /** The drawing changed, or where it is looked at. */
  changed() {
    this.since ||= performance.now();
    this.timer ||= window.setTimeout(this.due, PAUSE);
  }
  private due = () => {
    this.timer = 0;
    // To keep a large board takes some time, in which the finger would wait.
    if (!this.closed && this.drawing?.busy() && performance.now() - this.since < LONGEST) { this.timer = window.setTimeout(this.due, AGAIN); return; }
    this.settle();
  };
  private later() { if (!this.closed) this.timer ||= window.setTimeout(this.due, AGAIN); }
  /** At once, as the page may be closed. */
  now() { clearTimeout(this.timer); this.timer = 0; return this.settle(); }
  close() {
    this.closed = true;
    if (current === this) current = null;
    return this.now();
  }

  /** One at a time: keeps what was drawn, and brings what others did. */
  settle(): Promise<void> {
    const work = last.then(() => this.round()).then(() => this.told.onTrouble(null), (e) => { this.told.onTrouble(e); });
    last = work;
    return work;
  }
  private async round(): Promise<void> {
    const { drawing } = this;
    if (!drawing) return;
    this.since = 0;
    await this.keepSeen();
    let head: Version;
    if (!drawing.locked && drawing.stamp() !== this.stamp) head = await this.keepDrawn(drawing);
    else {
      const board = await boardOf(this.key);
      if (!board) return;
      [head] = board.versions;
    }
    this.told.onGone(head.gone);
    if (this.closed) return;
    if (head === this.over || saidOf(head) === saidOf(this.over)) return this.showLate();
    if (head.gone) return;
    if (drawing.locked || strange(head.scene).length) return this.told.onOther();
    const pictures = await picturesOf(head.scene, this.shown);
    if (this.closed) return;
    // The user goes first: what they are doing is kept over what was there, and then it all comes together.
    if (drawing.busy() || drawing.stamp() !== this.stamp) return this.later();
    drawing.show(pictures);
    Object.keys(pictures).forEach((id) => this.shown.add(id));
    drawing.replace(forScreen(head.scene), copyOf(head.scene.appState));
    this.over = head;
    this.taken();
    this.told.onName(head.name);
  }
  private async keepDrawn(drawing: Drawing): Promise<Version> {
    const { elements, paper, files } = drawing.take();
    const stamp = drawing.stamp();
    const was = new Map(this.over.scene.elements.map((e) => [e.id, e]));
    // What nobody changed stays to the letter. The rest is copied now, as it goes on changing there.
    const ours = elements.filter((e) => !e.isDeleted).map((e) => { const old = was.get(e.id); return old && old.version === e.version && old.versionNonce === e.versionNonce ? old : copyOf(dressed(e)); });
    const known = this.over.scene.files;
    const news = Object.fromEntries(ours.flatMap((e) => (e.fileId && !known[e.fileId] && files[e.fileId] ? [[e.fileId, files[e.fileId]]] : [])));
    const paperNow = Object.fromEntries(Object.entries(paper).filter(([k, v]) => v !== this.paper[k as keyof Paper]));
    const { scene, pictures } = await lean({ elements: [...ours, ...this.unseen], appState: { ...this.over.scene.appState, ...paperNow }, files: news }, this.over.scene);
    const [head] = (await keepLean(this.key, this.over, this.over.name, scene, pictures)).versions;
    // If something else was there, what is on the screen is still without it.
    const mine = { ...head, scene };
    this.over = same(head, mine) ? head : mine;
    this.stamp = stamp;
    this.paper = paper;
    Object.keys(news).forEach((id) => this.shown.add(id));
    sendSoon();
    return head;
  }
  /** The board comes before its pictures. */
  private async showLate() {
    if (Object.keys(this.over.scene.files).every((id) => this.shown.has(id))) return;
    const pictures = await picturesOf(this.over.scene, this.shown);
    if (this.closed || !Object.keys(pictures).length) return;
    this.drawing!.show(pictures);
    Object.keys(pictures).forEach((id) => this.shown.add(id));
  }
  private async keepSeen() {
    const { seen } = this.drawing!.take();
    const said = JSON.stringify(seen);
    if (said === this.seen) return;
    await setSetting('seen', { ...await setting('seen'), [this.key]: seen });
    this.seen = said;
  }
  /** Takes cards off, unless they changed since. */
  takeOff(put: Put): Taken | null {
    const taken = this.drawing!.takeOff(put);
    this.changed();
    return taken;
  }
  putBack(taken: Taken): boolean {
    const done = this.drawing!.putBack(taken);
    this.changed();
    return done;
  }
}

// --------------------------------------------------------------------------- the boards that are not on the screen

/** Changes one as it is kept, after what is being kept. */
const change = (key: string, work: (head: Version) => Promise<unknown>) => {
  const done = last.then(async () => {
    const board = await boardOf(key);
    if (!board) return;
    await work(board.versions[0]);
    sendSoon();
    boardsChanged([key]);
  });
  last = done.catch(() => {});
  return done;
};
export const renameBoard = (key: string, name: string) => change(key, (head) => keepLean(key, head, name, head.scene, undefined, head.gone));
/** It is told to the others too. */
export async function deleteBoard(key: string) {
  if (current?.key === key) await current.close(); // or what was not kept yet would bring it back
  await change(key, (head) => keepLean(key, head, head.name, head.scene, undefined, true));
}
export const bringBack = (key: string) => change(key, (head) => keepLean(key, head, head.name, head.scene));

export async function newBoard(name: string): Promise<string> {
  const { key } = await keepLean(null, undefined, name, { elements: [], appState: {}, files: {} });
  sendSoon();
  boardsChanged([key]);
  return key;
}
/** Those there are, the last one that changed first. */
export const boardsHere = async () => (await allBoards()).filter((b) => !b.versions[0].gone).sort((a, b) => (a.versions[0].at < b.versions[0].at ? 1 : -1));

/** Takes back cards that were put on a board, which may not be the one that is open, and gives them for `putBack`. Null is that they changed since, and stay. */
export async function takeOff(put: Put): Promise<Taken | null> {
  if (current?.key === put.board) return current.takeOff(put);
  let taken: Taken | null = { elements: [], files: {} };
  await change(put.board, async (head) => {
    const { left, changed } = leftOf(put, head.scene.elements);
    if (changed) taken = null;
    if (!left.size || changed || head.gone) return;
    const elements = copyOf(head.scene.elements.filter((e) => left.has(e.id)));
    const files = Object.fromEntries(Object.entries(head.scene.files).filter(([id]) => elements.some((e) => e.fileId === id)));
    taken = { elements, files: await picturesOf({ ...head.scene, files }) };
    const { scene } = await lean({ ...head.scene, files: {}, elements: head.scene.elements.filter((e) => !left.has(e.id)) }, head.scene);
    await keepLean(put.board, head, head.name, scene);
  });
  return taken;
}
/** Puts back on a board what `takeOff` gave. False is that it is not there any more, or is only to be seen. */
export async function putBack(key: string, taken: Taken): Promise<boolean> {
  if (current?.key === key) return current.putBack(taken);
  let done = false;
  await change(key, async (head) => {
    if (head.gone || strange(head.scene).length) return;
    const there = new Set(head.scene.elements.map((e) => e.id));
    // Newer than when they were taken off, which a device may have heard of.
    const back = taken.elements.filter((e) => !there.has(e.id)).map((e) => ({ ...dressed(copyOf(e)), version: e.version + 2, updated: Date.now() }));
    const { scene, pictures } = await lean({ ...head.scene, files: taken.files, elements: [...head.scene.elements, ...back] }, head.scene);
    await keepLean(key, head, head.name, scene, pictures);
    done = true;
  });
  return done;
}
