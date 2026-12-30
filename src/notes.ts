// The notes of a work, and the reading note, as data: which one it is, and what is done when it changed here and in Zotero. No page, database or network.
//
// It does as `reading_notes.py` of Cotejo, and a change to one goes to the other. The text cannot be joined by itself: what only one side changed is
// taken, and when both did, nothing is sent until the user chooses. Two notes are the same by what they say (`same`), as the editor of Zotero, and its
// server, write each one again in their own way.
import { same } from './noteHtml';

/** The tag of the reading note, by which Cotejo and the other devices know it. Any other note is of the user, and is only shown. */
export const TAG = '_cotejo-nota';
/** For how long, in ms, nobody writes before a note is sent, as each one sent is a version for Zotero to synchronise. */
export const PAUSE = 8000;
/** Letters. Zotero refuses, or does not synchronise, a note of more than 250 thousand. */
export const LONGEST = 240_000;

export interface NoteThere {
  key: string;
  /** As Zotero gives it: it is cleaned to be shown. */
  html: string;
  /** Of the note itself, for Zotero to refuse what is over another one. */
  version: number;
  added: string;
  modified: string;
  tags: { tag: string; type?: number }[];
}
/** What Zotero has of the notes of a book, when it was last asked. */
export interface NotesThere { book: string; library: string; /** Of the library. */ version: number; at: string; /** The work above the PDF; empty when it has none, and then there is nowhere to keep notes. */ item: string; all: NoteThere[] }

/** What was written here and Zotero does not have. */
export interface Written {
  book: string;
  key: string;
  /** How Zotero last had it, or null if it never did. */
  base: string | null;
  mine: string;
  /** When it was last changed; 0 to go at once. */
  at: number;
  /** What was sent and had no answer yet: Zotero may have it. */
  sent?: string;
  /** How it became in Zotero while it was changed here; null, it was deleted there. The user chooses. */
  theirs?: string | null;
  /** What was being written here when `mine` was changed in another window. The user chooses. */
  other?: string;
  /** Why Zotero refused it, or why it cannot go. */
  problem?: string;
}

export const isReading = (n: Pick<NoteThere, 'tags'>) => n.tags.some((t) => t.tag === TAG);
/** The user has to choose between two texts. */
export const isClash = (w: Written) => w.theirs !== undefined || w.other !== undefined;
export const isNoteStuck = (w: Written) => isClash(w) || !!w.problem;
/** It may go to Zotero, after the pause. */
export const isNoteWaiting = (w: Written) => !isNoteStuck(w);

/** The reading notes that Zotero has, in the order in which they count: the first is the one of the work. */
export const readingNotes = (there: NotesThere | undefined) => (there?.all ?? []).filter(isReading).sort((a, b) => (a.added < b.added ? -1 : a.added > b.added ? 1 : a.key < b.key ? -1 : 1));

/**
 * The reading note of a work: what is written here and waits, or the first that Zotero has. `on` is the one in which somebody is writing now, which stays
 * under their hands also if another one turns out to come before it.
 */
export function readingNote(there: NotesThere | undefined, written: Written | undefined, on = ''): { key: string; html: string } | null {
  if (written) return { key: written.key, html: written.mine };
  const found = readingNotes(there);
  return found.find((n) => n.key === on) ?? found[0] ?? null;
}

const without = (w: Written, ...names: ('sent' | 'theirs' | 'other' | 'problem')[]) => { const rest = { ...w }; names.forEach((n) => delete rest[n]); return rest; };

/**
 * Compares what is written here with how Zotero has it now: null when it does not, and `trashed` when it is in its trash. Gives how it stays, or null when
 * there is nothing left to send.
 */
export function meet(w: Written, theirs: string | null, trashed = false): Written | null {
  if (theirs === null) {
    if (w.base === null && !trashed) return without(w, 'theirs'); // it never got there
    return { ...w, theirs: null };
  }
  if (same(theirs, w.mine)) return w.other === undefined ? null : { ...without(w, 'theirs', 'sent'), base: theirs };
  // What was sent and had no answer may have arrived.
  if (same(theirs, w.base) || (w.sent !== undefined && same(theirs, w.sent))) return { ...without(w, 'theirs'), base: theirs };
  return { ...w, theirs };
}

/** Zotero has what was sent, as `there` has it. Whoever wrote may have gone on meanwhile. */
export const arrived = (latest: Written, sent: Written, there: string): Written | null => (latest.mine === sent.mine && latest.other === undefined ? null : { ...without(latest, 'sent', 'problem'), base: there });

/** What the user wrote, over the note as it was when they began: `over`. Gives what is to be kept, or null when it is again as Zotero has it. */
export function writing({ book, there, written, over, html, key, now }: { book: string; there: NotesThere | undefined; written: Written | undefined; over: { key: string; html: string }; html: string; /** For a new one. */ key: string; now: number }): Written | null {
  if (written) {
    // Another window wrote in it, or it is another note.
    if (written.key !== over.key || !same(written.mine, over.html)) return { ...written, other: html };
    const next = { ...without(written, 'problem'), mine: html, at: now };
    return next.sent === undefined && next.theirs === undefined && next.base !== null && same(next.base, html) ? null : next;
  }
  const found = over.key ? there?.all.find((n) => n.key === over.key) : readingNotes(there)[0];
  if (!found) return { book, key: over.key || key, base: over.key ? over.html : null, mine: html, at: now, ...(over.key ? { theirs: null } : {}) };
  if (same(found.html, html)) return null;
  // It changed in Zotero while somebody was writing here, or one arrived that was not known of.
  const met = { book, key: found.key, base: found.html, mine: html, at: now };
  return over.key && same(found.html, over.html) ? met : { ...met, theirs: found.html };
}

/** What the user chose, between the text of here and the other. `theirs` null is that there is nothing more to send. */
export function settledNote(w: Written, side: 'mine' | 'theirs', newKey: () => string): Written | null {
  if (w.other !== undefined) return { ...without(w, 'other'), mine: side === 'mine' ? w.other : w.mine, at: 0 };
  if (side === 'theirs') return null;
  if (w.theirs === undefined) return without(w, 'problem'); // to try again
  // What is in the trash of Zotero stays there, and this one begins again with another key.
  if (w.theirs === null) return { book: w.book, key: newKey(), base: null, mine: w.mine, at: 0 };
  return { ...without(w, 'theirs', 'sent', 'problem'), base: w.theirs, at: 0 };
}

// --------------------------------------------------------------------------- a passage brought to the note

/** The citation of a work with the page in it, as `abnt.citation` of Cotejo writes it: `(Hale, 1990, p. 12)`. A package of before this has no `said`, and it is made of what there is. */
export function citedAs(said: string | undefined, work: { title: string; authors: string | null; year: number }, page: string): string {
  const names = (work.authors ?? '').split(';').map((n) => n.trim()).filter(Boolean).map((n) => (n.includes(',') ? n.slice(0, n.indexOf(',')) : n.split(' ').at(-1)!));
  const who = names.length > 3 ? `${names[0]} et al.` : names.join('; ') || work.title;
  const whole = said || `(${who}, ${work.year || '[s. d.]'})`;
  return page ? whole.replace(/\)$/, `, ${page})`) : whole;
}
/** A text to go between quotation marks, where those it has become single: `_inside`, in `excerpts.py`. */
export const insideMarks = (text: string) => /^“([^“”]*)”$/.exec(text)?.[1] ?? text.replace(/“/g, '‘').replace(/”/g, '’');
/** The address that opens a highlight in Zotero, which also Cotejo and the reader follow. An EPUB has no pages to go to. */
export const inZotero = (attachment: string, key: string, page: number | null) => {
  const said = [page && `page=${page}`, key && `annotation=${key}`].filter(Boolean).join('&'); // of a citation there is only the page
  return `zotero://open-pdf/library/items/${attachment}${said && `?${said}`}`;
};
