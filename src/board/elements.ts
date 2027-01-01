// What is done to the elements of a board between where they are kept and the screen. The reader and the board, which are built apart, both use it: no
// page, database or network, and nothing of Excalidraw.
import type { Element, Scene } from '../boards';
import type { Drawn } from '../cards';
import { MarkLink, ofLink } from '../links';

/** What a card says of the highlight, or the citation, it is of: in all its boxes, and not in the text inside them. */
export const markOf = (e: Element): MarkLink | undefined => e.customData?.cotejo;
const keyOf = (mark?: MarkLink) => mark && ofLink(mark);

/**
 * An element as it goes to the screen. There a touch on a card does what the links of its boxes do, and their signs would cover a board seen from
 * afar, so the address waits beside the keys of the highlight: it goes along when the card is moved, copied or brought back. A link that the user
 * wrote stays in sight.
 */
export function bare(e: Element): Element {
  const mark = markOf(e);
  const ours = mark?.highlight || (mark?.citation && mark.file); // its name is written in another way in an address
  return ours && typeof e.link === 'string' && e.link.includes(ours) ? { ...e, link: null, customData: { ...e.customData, address: e.link } } : e;
}
/** As it is kept, and told to the others: with its link, by which Obsidian and Cotejo open the highlight. */
export function dressed(e: Element): Element {
  if (!e.customData?.address) return e;
  const { address, ...customData } = e.customData;
  return { ...e, link: e.link ?? address, customData };
}

/** What our Excalidraw draws, as `scene.ts` of Cotejo says it. It would throw away the rest, so a board with something else is only shown. */
const DRAWN = new Set(['rectangle', 'diamond', 'ellipse', 'line', 'draw', 'arrow', 'freedraw', 'text', 'image', 'frame', 'magicframe', 'iframe', 'embeddable']);
export const strange = (scene: Scene) => [...new Set(scene.elements.filter((e) => !e.isDeleted && !DRAWN.has(e.type)).map((e) => String(e.type)))];

/** Cards that went to a board: the elements they are, and what was written in them. */
export interface Put { board: string; ids: string[]; said: string }
const wordsIn = (elements: readonly Element[]) => elements.filter((e) => e.type === 'text').map((e) => `${e.id} ${e.originalText ?? e.text}`).sort().join('\n');
export const putIn = (board: string, elements: readonly Element[]): Put => ({ board, ids: elements.map((e) => e.id), said: wordsIn(elements) });
/** Cards that were taken off, as they were, with their pictures: what puts them back. */
export interface Taken { elements: Element[]; files: Record<string, { mimeType: string; dataURL: string }> }
/** What is left of those cards. If the user wrote in them since, or tied an arrow to them, they are not only what was put there. */
export function leftOf({ ids, said }: Put, elements: readonly Element[]): { left: Set<string>; changed: boolean } {
  const own = new Set(ids);
  const there = elements.filter((e) => !e.isDeleted && own.has(e.id));
  return { left: new Set(there.map((e) => e.id)), changed: there.length > 0 && (wordsIn(there) !== said || there.some((e) => e.boundElements?.some((b: Element) => b.type === 'arrow'))) };
}

/** The highlights that have a card, by their keys. */
export const cardsIn = (elements: readonly Element[]) => new Set(elements.flatMap((e) => (!e.isDeleted && keyOf(markOf(e))) || []));

const BETWEEN = 24, TALLEST = 2000;
/** Cards drawn apart, each at the same place, one under the other and in columns. */
export function piled(all: Drawn[]): Drawn {
  const out: Drawn = { elements: [], files: {} };
  let [x, y, wide] = [0, 0, 0];
  for (const { elements, files } of all) {
    const height = Math.max(...elements.map((e) => (e.y as number) + e.height));
    if (y > 0 && y + height > TALLEST) [x, y, wide] = [x + wide + BETWEEN, 0, 0];
    out.elements.push(...elements.map((e) => ({ ...e, x: (e.x as number) + x, y: (e.y as number) + y })));
    Object.assign(out.files, files);
    wide = Math.max(wide, ...elements.map((e) => (e.x as number) + (e.width as number)));
    y += height + BETWEEN;
  }
  return out;
}
