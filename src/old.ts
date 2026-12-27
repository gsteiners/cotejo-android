// The highlights from before the readings of now, which the user goes over to say which of them still serve. The rules are those of `reviewing.py` of
// Cotejo, which says which ones are old: a change to one goes to the other. It has no page, database or network.
import { isCode, isEssential } from './codes';

/** What a package has of them: their keys; and of those that were said to stay as they are or, with 0, no longer, when that was. Only if the user chose the day. */
export interface Packed { old?: string[]; kept?: [key: string, kept: 0 | 1, at: string][] }
/** What the user said here of one of them. It goes to Cotejo by Koofr, and not to Zotero, which knows nothing of it. With `theirs`, it was in another device. */
export interface KeptMark { book: string; key: string; kept: boolean; at: string; theirs?: boolean }

/** Which ones are old, and which of those stay as they are. */
export interface Old { old: Set<string>; kept: Set<string> }
export type Standing = '' | 'new' | 'todo' | 'done';

type Seen = { tags: string[]; comment: string };
/** Whether what was done to it says that it was gone over. */
export const wentOver = ({ tags, comment }: Seen) => !!comment.trim() || tags.some(isCode) || isEssential(tags);
/** Where a highlight stands; nothing, if they are not told apart in this book. One inside the PDF cannot be gone over, and is of no kind. */
export const standing = (mark: Seen & { key: string; embedded?: boolean }, old: Old | null): Standing =>
  !old || mark.embedded ? '' : !old.old.has(mark.key) ? 'new' : old.kept.has(mark.key) || wentOver(mark) ? 'done' : 'todo';

/** What the library keeps of a package, so as not to open it to say how many there are: the old ones that are in its pages, and which of those were gone over. */
export function reviewOf({ contents, old, kept }: Packed & { contents: { highlights: (Seen & { key: string; embedded?: boolean })[] }[] }): (Packed & { over: string[] }) | undefined {
  if (!old) return undefined;
  const all = new Set(old);
  const here = new Map(contents.flatMap((p) => p.highlights).filter((m) => !m.embedded && all.has(m.key)).map((m) => [m.key, m]));
  return { old: [...here.keys()], kept, over: [...here.values()].filter(wentOver).map((m) => m.key) };
}
/** How many of a book are still to go over. `now` is how each highlight is known to be since the package was made, or null if it is gone. */
export function countToReview(review: Packed & { over: string[] }, said: KeptMark[], now: (key: string) => Seen | null | undefined): number {
  const [old, over] = [oldOf(review, said)!, new Set(review.over)];
  return [...old.old].filter((key) => {
    const seen = now(key);
    return seen !== null && !old.kept.has(key) && !(seen ? wentOver(seen) : over.has(key));
  }).length;
}

/** What the package answers of what was said here: nothing that was said before it knew of it counts any more. */
const answered = ({ kept = [] }: Packed) => { const at = new Map(kept.map(([key, , at]) => [key, at])); return (m: KeptMark) => m.at <= (at.get(m.key) ?? ''); };

/** Those of a book as they are now: what the package has, and over it what was said since. Null if the package does not tell them apart. */
export function oldOf(packed: Packed, said: KeptMark[]): Old | null {
  if (!packed.old) return null;
  const kept = new Set((packed.kept ?? []).filter(([, on]) => on).map(([key]) => key));
  const over = answered(packed);
  for (const m of said) if (!over(m)) { if (m.kept) kept.add(m.key); else kept.delete(m.key); }
  return { old: new Set(packed.old), kept };
}

/** What is known of the marks of a book with what another device says: of the same highlight the last word counts, and what the package answered goes. It gives the same in whatever order they are heard. */
export function joinedKept(old: KeptMark[], theirs: KeptMark[], packed: Packed): KeptMark[] {
  const last = new Map<string, KeptMark>();
  for (const m of [...old, ...theirs.map((t) => ({ ...t, theirs: true }))]) {
    const known = last.get(m.key);
    if (!known || m.at > known.at) last.set(m.key, m);
  }
  const over = answered(packed);
  return [...last.values()].filter((m) => !over(m));
}

/** Says of some that they stay as they are, or no longer. It is later than all that was said of them, also if the clock of another device is ahead. */
export function keeping(said: KeptMark[], packed: Packed, book: string, marks: { key: string; kept: boolean }[], now = Date.now()): KeptMark[] {
  const known = new Map((packed.kept ?? []).map(([key, , at]) => [key, at]));
  for (const m of said) if (m.at > (known.get(m.key) ?? '')) known.set(m.key, m.at);
  return marks.map(({ key, kept }) => ({ book, key, kept, at: new Date(Math.max(now, (Date.parse(known.get(key) ?? '') || 0) + 1)).toISOString() }));
}

/** The next one to go over after a place in the order of the book, and then from its beginning again, where those that were skipped are. */
export function nextToReview(order: string[], todo: Set<string>, from: string): string | null {
  const at = order.indexOf(from);
  return [...order.slice(at + 1), ...order.slice(0, Math.max(at, 0))].find((key) => todo.has(key)) ?? null;
}
