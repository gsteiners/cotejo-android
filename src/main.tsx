import { CSSProperties, ComponentProps, ReactNode, RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Node as Doc } from 'prosemirror-model';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist/wght-italic.css';
import '@fontsource-variable/source-serif-4/opsz.css';
import '@fontsource-variable/source-serif-4/opsz-italic.css';
import './index.css';
import { LANG, LOCALE, many, mb, tr } from './lang';
import { tellAndroid } from './theme';
import { Note, noteLabel, pageLabel } from './types';
import { useConfirm } from './Confirm';
import { NotesPanel, ReadingNote, markOf } from './ReadingNote';
import { citedAs, inZotero, insideMarks } from './notes';
import { Range, beginningOf, calledFrom, citedKey, passageOf, wordAt } from './text';
import { useAwake } from './awake';
import { Board, Halves, Place, Trouble, measured } from './board/Board';
import { Boards } from './board/Boards';
import type { Drawing } from './board/Canvas';
import { Put, Taken, piled } from './board/elements';
import { putBack, takeOff } from './board/keep';
import { Book, Mark, Page, Touched, hasBoth, isEpub, linkAt, markIn, openBook, touch, turned } from './book';
import { Catalogue, CodeBox, OnEdit, Opened as OpenedCode, reveal } from './Catalogue';
import { codesOf, isCode, isEssential, keyOf, nameOf, otherTags, pathOf, withCode, withEssential, withoutCode } from './codes';
import { Connection } from './Connection';
import { Move, NewEdit, NO_CODES, applied, hasUnder, movedKey, movedState, movesOf } from './edits';
import { Correct, CorrectNote, Create, NoteWish } from './Correct';
import { LONGEST_NOTE, corrected, endsOf, partsBetween, sameEnds, stretched, withNotes } from './ends';
import { Corners, CropBar, Cropping, FrameBar } from './Crop';
import { CaptionedFigures } from './Captioned';
import { CropPicture } from './CropPicture';
import { Crops } from './crops';
import { FigureMark, Framed, automaticOf, captionedBy, framedNow, withFigures } from './figures';
import { Enlarged } from './Enlarged';
import { Act, IconButton, Legend, Picture } from './icons';
import { Coding, MarkCodes, Picker, Star } from './Picker';
import { Remark, Remarked } from './Remarks';
import { exchange, sendSoon, startAsking, watchRequests } from './koofr';
import { Before, Cited as CitedWork, Making, Name, Passage, Renoted, Request, Said, Wish, backTo, changedSince, citedOf, doubtful, make, makingOf, namedBy, namesOf, noteOf, sameCited, wish, wishes, withRequests } from './requests';
import { openIs, startBringing } from './bring';
import { Library } from './Library';
import { said } from './packs';
import { MarkLink, holding, linkIn, nameOf as citationName, named } from './links';
import { giveWay, takeOver } from './tabs';
import { MOST, asCopied, cardOf, cardOfCited, draw as drawCards, pictureOf, saysSomething, withPicture } from './cards';
import { Cited, CitedList, Kept, KINDS, MarkList, MarkViews, SOME, Views, Search, nothingAsked } from './Lists';
import { Box, COLORS, Crop, Kind, MIN_CROP, completed, cropAt, cropOf, findMark, isCrop, lostFrom, newKey, newMark, onText, placesOf, printedAt, rangeOfMark, statesOf, textOf, withChanges, withMoves, withZotero } from './marks';
import { Chapters } from './Chapters';
import { Beside, Divider, Division, EDGE } from './Division';
import { Line } from './line';
import { Counting, Goto } from './Goto';
import { EMPTY, Over, Pages, Target, snug } from './Pages';
import { useKeyboard, usePhone } from './phone';
import { Selected, Selection } from './Selection';
import { Thumbnails, colorsOf } from './Thumbnails';
import { Thumbs } from './thumbs';
import { Toast } from './Toast';
import { Translation } from './Translation';
import { restHidden } from './translator';
import { Box as Sheet, LARGEST, SMALLEST, Theme, View } from './View';
import { watchVersions } from './pwa';
import { KeptMark, Standing, nextToReview, oldOf, reviewOf, standing } from './old';
import { ReviewBar } from './Review';
import { ALL_MARKS, Listed, NO_CODE, finder, marksOf } from './search';
import { readUntil } from './shelf';
import { merge, nextChange } from './states';
import { nowReading, startSync, syncSoon, watch } from './sync';
import { Stuck, Zotero } from './Zotero';
import { BoardOpen, Change, KeptCodes, Saved, Shelved, There, addEdits, allBooks, allChanges, changeRequests, complete, figuresSaid, fileOf, forgetAnswered, forgetFigures, forgetKept, isStuck, isToSend, keepAsIs, keepMarks, kept, keptCodes, keptOf, marksWith, ours, requestsOf, sayFigure, setSetting, setting, takeBack, updateBook } from './store';
import { PDFDocumentProxy, openPdf } from './pdf';

/** `doc` is null in an EPUB, whose text comes in the package. */
interface Opened { file: File; doc: PDFDocumentProxy | null; count: number; book: Book | null; changes: Change[]; there: There[]; requests: Request[]; said: KeptMark[]; drawn: FigureMark[]; library: KeptCodes; shelved: Shelved; theme: Theme; hideEmpty: boolean; remarks: boolean; awake: boolean; warning: string; bytesRead: () => number; ms: number }

/** The clipboard proper may be refused. */
async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.body.appendChild(Object.assign(document.createElement('textarea'), { value: text, className: 'fixed top-0 opacity-0' }));
    area.select();
    const done = document.execCommand('copy');
    area.remove();
    return done;
  }
}

async function openShelved(shelved: Shelved): Promise<Opened> {
  const start = performance.now();
  const [file, pack] = await Promise.all([fileOf(shelved.id, shelved.epub ? 'epub' : 'pdf'), shelved.packSize ? fileOf(shelved.id, 'stacks') : null]);
  const book = pack && await openBook(pack);
  // A safety copy may have brought back changes from before the package had what Zotero needs.
  if (book?.made) await complete(shelved.id, completed(book.contents, (await kept(shelved.id)).changes));
  // The same with requests that Cotejo had answered.
  const requests = await forgetAnswered(shelved.id, book?.answered);
  const marks = book?.old ? await forgetKept(shelved.id, book) : await keptOf(shelved.id);
  const drawn = await forgetFigures(shelved.id, book ?? {});
  const { changes, there } = await kept(shelved.id);
  const { doc, bytesRead } = shelved.epub ? { doc: null, bytesRead: () => 0 } : await openPdf(file, (e) => alert(tr`Não consegui ler o PDF: ${said(e)}. Feche o livro e abra-o de novo.`));
  if (doc && book && book.sizes.length !== doc.numPages) {
    doc.loadingTask.destroy();
    throw new Error(tr`O pacote é de outro arquivo: tem ${book.sizes.length} páginas, e o PDF tem ${doc.numPages}.`);
  }
  const lost = book ? lostFrom(book.contents, new Map(changes.map((c) => [c.key, c]))).size : 0;
  const warning = [
    book && book.file.size !== file.size && (doc ? tr`O PDF não é igual ao que o Cotejo leu. As marcas podem estar fora do lugar.` : tr`O EPUB não é igual ao que o Cotejo leu. Os destaques podem sair do lugar no Zotero.`),
    lost > 0 && (lost === 1 ? tr`Você mudou um destaque que não está mais neste pacote. O que você fez continua guardado, mas não aparece.` : tr`Você mudou ${lost} destaques que não estão mais neste pacote. O que você fez continua guardado, mas não aparece.`),
  ].filter(Boolean).join(' ');
  return { file, doc, count: doc?.numPages ?? book!.contents.length, book, changes, there, requests, said: marks, drawn, library: await keptCodes(), shelved, theme: (await setting('theme')) ?? 'white', hideEmpty: !!(await setting('hideEmpty')), remarks: (await setting('remarks')) ?? true, awake: !!(await setting('awake')), bytesRead, warning, ms: performance.now() - start };
}

/** How many times in a row a book is opened again by itself without getting there. */
const TRIES = 3;

function App() {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [wait, setWait] = useState(true);
  const [problem, setProblem] = useState('');
  const [update, setUpdate] = useState<(() => void) | null>(null);
  /** The highlight that a link led to: in the book that is open, or in one that is not here, which the library then says. */
  const [arriving, setArriving] = useState<MarkLink | null>(null);
  const [wanted, setWanted] = useState<MarkLink | null>(null);
  const [share, setShare] = useState(0.5);
  /** The board is of the program, and not of a book: it goes on being there when the book is another, or none. */
  const [board, setBoard] = useState<BoardOpen | null>(null);
  /** Whether the list of the boards is shown. */
  const [boards, setBoards] = useState(false);
  const [trouble, setTrouble] = useState<Trouble | null>(null);
  const drawing = useRef<Drawing | null>(null);
  /** Where the board is drawn. It is put in one place or another, and nothing of it is loaded again. */
  const [host] = useState(() => Object.assign(document.createElement('div'), { className: 'absolute inset-0' }));
  /** What of the book beside the board is asked from here: to come back from where a card led. */
  const unled = useRef(() => {});
  const phone = usePhone();
  const shown = useRef<Opened | null>(null);
  shown.current = opened;
  const close = () => { shown.current?.doc?.loadingTask.destroy(); setOpened(null); openIs(''); };
  const open = async (book: Shelved, to: MarkLink | null = null) => {
    setWait(true);
    setProblem('');
    setWanted(null);
    setArriving(to);
    try {
      await openIs(book.id);
      const o = await openShelved(book);
      setOpened(o);
      // Only a book that did open is opened again by itself, or a broken one would close the way to the others.
      await updateBook(book.id, { opened: new Date().toISOString(), pages: o.count, ...(o.book?.old && !book.review && { review: reviewOf(o.book) }), ...(o.book?.adjusted && !book.adjusted && { adjusted: o.book.adjusted }) }); // the package may have come before the reader kept this
      await Promise.all([setSetting('reading', book.id), setSetting('tries', 0)]);
    } catch (e) {
      openIs('');
      await setSetting('reading', '').catch(() => {});
      setProblem(tr`Não consegui abrir “${book.title}”: ${said(e)}`);
    }
    setWait(false);
  };
  /** Goes to what the address asks for, and takes it from there, or the page would go to it again whenever it is opened. */
  const following = useRef(false);
  const follow = async () => {
    if (following.current) return; // it is seen at the end
    following.current = true;
    try {
      for (let to = linkIn(location.hash); to; to = linkIn(location.hash)) {
        const { hash } = location;
        const book = holding(await allBooks(), to.file);
        setBoard((board) => board && { ...board, full: false }); // it would be over what is gone to
        if (book && shown.current?.shelved.id === book.id) setArriving(to);
        else {
          if (shown.current) close();
          if (book) await open(book, to); else { setWait(false); setWanted(to); }
        }
        if (location.hash === hash) history.replaceState(null, '', location.pathname + location.search);
      }
    } finally { following.current = false; }
  };
  const turnTo = (to: BoardOpen | null) => {
    setBoard(to);
    setTrouble(null);
    setSetting('boardOpen', to ?? undefined).catch(() => {});
  };
  /** Only what was asked for, also on a phone: from one book to another there is none for a moment, and the library is where the next one is chosen. */
  const full = !!board?.full;
  /** To what a card of the board is of, which then has to be seen. */
  const lead = async (to: MarkLink, said: string) => {
    setTrouble(null);
    const beside = () => { if (board?.full) turnTo({ ...board, full: false }); };
    if (shown.current?.shelved.attachment === to.file) { setArriving({ ...to }); beside(); return; }
    const book = holding(await allBooks(), to.file);
    if (book) { close(); beside(); await open(book, to); return; }
    setTrouble({
      said: said ? tr`O livro deste cartão não está neste aparelho: ${said}` : tr`O livro deste cartão não está neste aparelho.`,
      // The library says whether Koofr has it, and brings it. Then it opens at the highlight, with the board where it is.
      act: { name: tr`Procurar o livro`, onClick: () => { close(); setSetting('reading', '').catch(() => {}); beside(); setTrouble(null); setWanted(to); } },
    });
  };
  /** A link in the drawing, which somebody wrote or brought with a card. */
  const followBoard = (address: string) => {
    const to = markOf(address) ?? (address.startsWith(location.origin + location.pathname) ? linkIn(new URL(address).hash) : null);
    if (to) lead(to, '').catch((e) => setTrouble({ said: said(e) }));
    else if (/^(https?|mailto):/i.test(address)) Object.assign(document.createElement('a'), { href: address, target: '_blank', rel: 'noopener noreferrer' }).click();
    else setTrouble({ said: tr`Este link só abre no computador` });
  };
  useEffect(() => {
    watchVersions((apply) => setUpdate(() => apply));
    startSync();
    startAsking();
    startBringing();
    const asked = () => { follow().catch(() => setWait(false)); };
    setting('share').then((kept) => { if (kept) setShare(kept); }, () => {});
    addEventListener('hashchange', asked);
    giveWay();
    if (linkIn(location.hash)) {
      takeOver(); // now, so that there are not two books in the memory of the tablet
      asked();
    } else (async () => {
      const last = await setting('boardOpen');
      if (last) { // as a book, below: one that never gets there is let go of
        const tries = (await setting('boardTries')) ?? 0;
        await setSetting('boardTries', tries < TRIES ? tries + 1 : 0);
        if (tries < TRIES) setBoard(last); else await setSetting('boardOpen', undefined);
      }
      const id = await setting('reading');
      const book = id && (await allBooks()).find((b) => b.id === id);
      if (!book) return setWait(false);
      // The page may be lost while the book opens, and the one after it goes on with it. But one that never gets there would close the way to the others.
      const tries = (await setting('tries')) ?? 0;
      await setSetting('tries', tries < TRIES ? tries + 1 : 0);
      if (tries >= TRIES) { await setSetting('reading', ''); return setWait(false); }
      await open(book);
    })().catch(() => setWait(false)); // the library says what is wrong
    return () => removeEventListener('hashchange', asked);
  }, []);
  const divided = (to: number) => { setShare(to); setSetting('share', to).catch(() => {}); };
  const place = (covered = false) => <Place host={host} covered={covered} onPlaced={() => drawing.current?.moved()} />;
  /** What the board is beside, or over. */
  const rest = opened ? (
    <Reader key={opened.shelved.id} opened={opened} arriving={arriving} share={share} onShare={divided} boarding={!!board} board={board && !full ? place : null} drawing={drawing} unled={unled} boardKey={board?.key ?? ''}
      onBoards={() => setBoards(true)} onClose={() => { close(); setSetting('reading', '').catch(() => {}); }} />
  ) : (
    <Halves share={share} edge={<Divider share={share} onShare={divided} />} second={board && !full && <Place host={host} alone onPlaced={() => drawing.current?.moved()} />}>
      {wait ? <p className={`${board && !full ? 'h-full' : 'min-h-dvh'} flex items-center justify-center text-muted text-base`}>{tr`Abrindo…`}</p>
        : <Library problem={problem} update={update} wanted={wanted} onGiveUp={() => setWanted(null)} onOpen={open} onBoards={() => setBoards(true)} />}
    </Halves>
  );
  return (
    <>
      <div className="contents" inert={full}>{rest}</div>
      {full && <div className="fixed inset-0 z-40 bg-card" data-full><Place host={host} alone onPlaced={() => drawing.current?.moved()} /></div>}
      {board && createPortal(
        <Board key={board.key} board={board.key} drawing={drawing} full={full} whole={opened ? tr`Mostrar o livro ao lado` : tr`Mostrar a biblioteca ao lado`} onFull={() => turnTo({ ...board, full: !full })}
          trouble={trouble} onTrouble={setTrouble} onBoards={() => setBoards(true)} onClose={() => turnTo(null)} onAddress={followBoard}
          // Over all of the screen a touch waits for the second of two, as going to the passage takes the board from there.
          isHere={(to) => !full && to.file === shown.current?.shelved.attachment} onUnmark={() => unled.current()} onMark={(to, said_) => { lead(to, said_).catch((e) => setTrouble({ said: said(e) })); }} />, host)}
      {boards && <Boards open={board?.key ?? ''} onOpen={(key) => { setBoards(false); if (key !== board?.key) turnTo({ key, full: board ? full : !opened || !!phone }); }} onDeleted={(key) => { if (key === board?.key) turnTo(null); }} onClose={() => setBoards(false)} />}
    </>
  );
}

/** What the foot of the pages says of a highlight that was made, or of one that was there and was deleted. */
const saidOf = (now: Saved | null, before: Saved | undefined) => {
  if (now) return isCrop(now) ? tr`Recorte criado` : now.kind === 'underline' ? tr`Sublinhado##feito` : tr`Destacado`;
  return before && isCrop(before) ? tr`Recorte excluído` : tr`Destaque excluído`;
};
const NO_PLACE = tr`Não dá para destacar neste capítulo`;
const MAX_RECENT = 8;
/** Less than this between the bar and the keyboard is all for the note, in pixels. */
const LITTLE = 480;
const MAX_PASSAGE = 6000; // characters: that of a citation in Cotejo
/**
 * What was done, to be undone: to a highlight, or to some of them at once, to what was wanted of some citations, to one that was made here (`was` is how it was, or null if it
 * was not there), or to the codes themselves. Of the citations it also says how it was left, as another device may have changed it since. Of this last, `back` is what does
 * the contrary when Zotero already has it, `again` what does it again, and `past` the steps before it, with the codes as they were called then.
 * Once undone, a step waits to be done again. What could not be undone of it, as a card that was written in since, is then no longer of it.
 */
type Step = { marks: { key: string; before: Saved | null; after: Saved | null }[]; what: string; /** The reading note after the highlight that was made went to it. */ brought?: Doc; /** Its card, if it went to a board. */ carded?: Put; /** That card, once it was taken off. */ off?: Taken } | { of: Before; after: Before } | { made: number; was: Making | null; now: Making | null } | { edits: string[]; back: Parameters<OnEdit>[2]; again: NewEdit[]; past: Step[] }
  /** Some old highlights that stay as they are, or no longer. */
  | { kept: string[]; on: boolean }
  /** Where the figure of a caption is: how it was said to be, and how it was left. */
  | { framed: Framed; left: Framed }
  /** A highlight that was there already went to the reading note, which is as it was left. */
  | { noted: Doc }
  /** Highlights that were there already went to a board. */
  | { carded: Put; off?: Taken };
/** Steps with the codes as they are called after some moves. */
const renamedSteps = (steps: Step[], moves: Move[]) => steps.map((s) => ('marks' in s ? { ...s, marks: s.marks.map((m) => ({ ...m, before: movedState(m.before, moves), after: movedState(m.after, moves) })) } : s));
const movesIn = (edits: NewEdit[]) => edits.filter((e): e is Move => e.what === 'move');
/** The codes that some edits make, or give another place, to be seen in the list. */
const madeBy = (edits: NewEdit[]) => edits.flatMap((e) => (e.what === 'create' ? keyOf(e.tag) : e.what === 'move' && e.to !== null ? movedKey(e.from, [e]) : []));
/** What the panel shows: the lists of the book, each in its tab, or something else that a button of the bar opens. What is touched goes over any of them. */
type Side = 'lists' | 'search' | 'zotero' | 'measures' | null;
type Tab = 'cited' | 'marks' | 'notes' | /** Those same highlights, by their codes: it has no tab of its own. */ 'codes' | 'outline';
const TABS: [Tab, string][] = [['cited', tr`Citações`], ['marks', tr`Destaques`], ['notes', tr`Notas`], ['outline', tr`Sumário`]];
const reason = said; // where the name is taken by what a step says
const LONGER = 8000; // ms before the new name of a code goes to all that Zotero has: enough to undo it
const NEAR = 1500; // characters: about a screen of an EPUB

/** Letters: a notice with more than this goes to the foot of the pages, as the bar would cut it. */
const LONG = 60;

interface Reading {
  opened: Opened;
  /** The highlight that a link outside, or a card of the board, led to; a new object means going there again. */
  arriving: MarkLink | null;
  /** How much of the screen the second view or the board has. */
  share: number;
  onShare: (share: number) => void;
  /** Whether a board is open. It is of the program, which gives its `board`: what shows it here, unless it is over all of the screen. */
  boarding: boolean;
  board: ((covered: boolean) => ReactNode) | null;
  boardKey: string;
  /** What is asked of it, once it is there. */
  drawing: { current: Drawing | null };
  /** Set here: comes back from where a card led, as the touch was the first of two, which write in the card. */
  unled: { current: () => void };
  /** Shows the boards there are. */
  onBoards: () => void;
  onClose: () => void;
}
function Reader({ opened, arriving, share, onShare, boarding, board, boardKey, drawing, unled, onBoards, onClose }: Reading) {
  const { doc, count, shelved } = opened;
  useAwake(opened.awake);
  const epub = isEpub(opened.book);
  /** The codes of the library as Zotero had them, what was done to them here, the last ones used, and those that wait to be sent, in any book. */
  const [library, setLibrary] = useState<KeptCodes & { recent: string[]; waiting: string[] }>({ ...opened.library, recent: [], waiting: [] });
  const [changes, setChanges] = useState(() => new Map(opened.changes.map((c) => [c.key, c])));
  /** What Zotero had when it was last asked, or null if it never was: then the highlights are those of the package. */
  const [there, setThere] = useState(() => (shelved.zotero?.at ? { marks: opened.there, at: shelved.zotero.at } : null));
  const base = useMemo(() => {
    const contents = opened.book?.contents ?? [];
    // Until Zotero has the new names of the codes, what comes from it has the old ones.
    return withMoves(there ? withZotero(contents, there.marks, (opened.book?.made ?? '') > there.at) : contents, movesOf(library.edits));
  }, [opened, there, library.edits]);
  const marked = useMemo(() => withChanges(base, changes), [base, changes]);
  const states = useMemo(() => statesOf(marked), [marked]);
  const [requests, setRequests] = useState(opened.requests);
  const names = useMemo(() => namesOf(opened.book?.citations ?? []), [opened]);
  const { citations, lost, late } = useMemo(() => {
    const { citations = [], notes, contents = [] } = opened.book ?? {};
    return withRequests(citations, names, requests, notes, (p) => textOf(contents, [p.start, p.end]) === p.text);
  }, [opened, names, requests]);
  /** The notes as the user said that they are, in the list and on the pages. */
  const notes = useMemo(() => corrected(opened.book?.contents ?? NONE, opened.book?.notes ?? NONE, citations), [opened, citations]);
  const pages = useMemo(() => withNotes(marked, opened.book?.notes ?? NONE, notes), [marked, opened, notes]);
  /** What was said of the old highlights, here and in the other devices, over what the package has of them. */
  const [saidKept, setSaidKept] = useState(opened.said);
  const old = useMemo(() => oldOf(opened.book ?? {}, saidKept), [opened, saidKept]);
  /** The same of the figures: where the user drew them, here and in the other devices. */
  const [saidFigures, setSaidFigures] = useState(opened.drawn);
  const figures = useMemo(() => opened.book && withFigures(opened.book, saidFigures), [opened, saidFigures]);
  const book = useMemo(() => opened.book && { ...opened.book, contents: pages, notes, citations, review: old, figures: figures ?? undefined }, [opened, pages, notes, citations, old, figures]);
  const tags = useMemo(() => [...new Set([...states.values()].flatMap((s) => s.tags))].filter(isCode).sort().join('\n'), [states]);
  const codes = useMemo(() => codesOf({ library: '', version: 0, at: '', hidden: false, ...applied(library.book ?? NO_CODES, library.edits) }, [...library.waiting, ...tags.split('\n')]), [library, tags]);
  /** The box of a code, or of a new one. */
  const [coded, setCoded] = useState<OpenedCode | null>(null);
  const [hideEmpty, setHideEmpty] = useState(opened.hideEmpty);
  /** How each highlight was before and after it was changed, since the book was opened. */
  const [past, setPast] = useState<Step[]>([]);
  /** What was undone, the last one at the end. It can be done again until something else is done. */
  const [future, setFuture] = useState<Step[]>([]);
  /** How many steps were made, and whether one is being undone or done again, which may take a moment. */
  const turn = useRef({ made: 0, busy: false });
  const did = (step: Step, before = (past: Step[]) => past) => {
    turn.current.made++;
    setFuture([]);
    setPast((past) => [...before(past), step]);
  };
  /** What the foot of the pages says of a step, and the highlight that was made in it. Only while it is the last one, or its *Desfazer* would undo something else. */
  const [told, setTold] = useState<{ step: Step; said: string; made?: string; noted?: boolean } | null>(null);
  const toast = told && past.at(-1) === told.step ? told : null;
  /** The reading note, which goes on as it is while the panel shows something else. */
  const [readingNote] = useState(() => new ReadingNote(shelved, opened.book?.work.title ?? shelved.title));
  const noteStands = useSyncExternalStore(readingNote.watch, readingNote.standing);
  useEffect(() => readingNote.open(), []);
  const [asked, confirm] = useConfirm();
  /** Whether the margin says where there are comments, and those that were touched there. */
  const [remarks, setRemarks] = useState(opened.remarks);
  const [remarked, setRemarked] = useState<Remarked | null>(null);
  const onRemark = useCallback((of: Remarked) => setRemarked((old) => (old?.keys.join() === of.keys.join() ? null : of)), []);
  /** The highlight whose codes are chosen straight from there. */
  const [picking, setPicking] = useState('');
  /** The one whose comment takes the focus when it is shown. */
  const writing = useRef('');
  const [trouble, setTrouble] = useState('');
  const [color, setColor] = useState(COLORS[0][0]);
  const [notice, setNotice] = useState('');
  const [sizes, setSizes] = useState(() => book?.sizes ?? Array.from({ length: count }, () => ({ width: 595, height: 842, label: '' })));
  const [zoom, setZoom] = useState(shelved.zoom);
  const [page, setPage] = useState((shelved.place?.page ?? 0) + 1);
  /** In an EPUB, what is being read of the page, which is a whole chapter. */
  const [stretch, setStretch] = useState<[number, number] | null>(null);
  const [printed, setPrinted] = useState('');
  const [target, setTarget] = useState<Target | null>(null);
  const [back, setBack] = useState<Target[]>([]);
  const [theme, setTheme] = useState(opened.theme);
  const [box, setBox] = useState<'view' | 'goto' | 'thumbs' | 'icons' | null>(null);
  const [counting, setCounting] = useState<Counting>('printed');
  /** Whether the pages in small are only those with highlights. */
  const [onlyMarked, setOnlyMarked] = useState(false);
  const colored = useMemo(() => (opened.book ? colorsOf(pages) : null), [opened, pages]);
  /** Only the pages, without the bar or the panel, except for what is touched. */
  const [alone, setAlone] = useState(false);
  /** On a small screen the pages have all of it until something is asked for. */
  const phone = usePhone();
  const [side, setSide] = useState<Side>(book && !phone && !boarding ? 'lists' : null);
  const [tab, setTab] = useState<Tab>('cited');
  /** What each list was asked and how far it was scrolled, for when it comes back. The lists change it by themselves, so that writing in one does not render the pages. */
  const lists = useRef<Kept>(null as never);
  lists.current ??= nothingAsked();
  const search = useMemo(() => finder(opened.book?.contents ?? []), [opened]);
  /** What the search found and was gone to: it is marked on the page while the search is open. */
  const [found, setFound] = useState<Range | null>(null);
  const [touchedThen, setTouched] = useState<Touched | null>(null);
  /** The note as it is now, which may not be how it was when it was touched. */
  const live = (note: Note | null) => note && (notes.find((n) => n.id === note.id) ?? note);
  /** The same of the citations. One made here may be gone. */
  const touched = useMemo(() => {
    if (!touchedThen) return null;
    const now = touchedThen.citations.flatMap((c) => citations.find((o) => o.id === c.id) ?? (c.made ? [] : [c]));
    return touchedThen.citations.length && !now.length && touchedThen.mark === null ? null : { ...touchedThen, citations: now, note: live(touchedThen.note) };
  }, [touchedThen, citations, notes]);
  /** The doubtful citations being checked, one after the other, and which one it is. */
  const [queue, setQueue] = useState<{ ids: number[]; at: number } | null>(null);
  /** The old highlights being gone over, one after the other: those there were when it began, the one of now, whether the panel shows it, and what was beside the pages. */
  const [review, setReview] = useState<{ among: Set<string>; at: string; open: boolean; side: Side } | null>(null);
  const drawn = useRef<{ page: number; ms: number }[]>([]);
  /** Remembers where the reading is, to come back. */
  const spot = (): { page: number; offset: number | null } => {
    const { place } = reading.current;
    return epub && place ? { page: place.page + 1, offset: Math.round(place.part * pages[place.page].text.length) } : { page, offset: null };
  };
  /** Where the last thing gone to from a list is. */
  const landed = useRef<{ page: number; offset: number | null } | null>(null);
  const leave = () => { const from = spot(); landed.current = null; setBack((b) => [...b.slice(-19), from]); };
  const go = (to: number, offset: number | null = null, top = false) => {
    if (!(to >= 1 && to <= count)) return;
    leave();
    setTarget({ page: to, offset, top });
  };
  /** To something of a list. Going from one to the next is leaving only once, unless one reads on from there: then one comes back also to that. */
  const visit = (to: number, offset: number | null, box?: Target['box']) => {
    const [from, last] = [spot(), landed.current];
    if (!last || from.page !== last.page || Math.abs((from.offset ?? 0) - (epub ? last.offset ?? 0 : 0)) > NEAR) leave();
    landed.current = { page: to, offset };
    setTarget({ page: to, offset, box });
  };
  /** Where the pages were before a touch on a card led away: the second of two, which writes in the card, brings them back. */
  const beforeCard = useRef<{ top: number; left: number; back: typeof back } | null>(null);
  const undoCard = () => {
    const was = beforeCard.current;
    beforeCard.current = null;
    if (!was) return;
    landed.current = null;
    setBack(was.back);
    setFound(null);
    body.current!.querySelector('[data-scroll]')!.scrollTo({ top: was.top, left: was.left, behavior: 'instant' });
  };
  unled.current = undoCard;
  const comeBack = () => { landed.current = null; setTarget({ ...back[back.length - 1] }); setBack(back.slice(0, -1)); };
  /** However many places are looked at with `Goto` open, one comes back from it to where one was. */
  const left = useRef(false);
  const look = (to: number, offset: number | null) => {
    if (!left.current) leave();
    left.current = true;
    setTarget({ page: to, offset });
  };
  /** The second view, when the screen is divided. It has the place of the panel, which goes over it when it is asked for. */
  const [besideThen, setBeside] = useState<Beside | null>(null);
  const beside = useMemo(() => besideThen && { ...besideThen, note: live(besideThen.note) }, [besideThen, notes]);
  /** The board has that same place, under the second view when there are both. */
  const split = !!beside || boarding;
  const [line] = useState(() => new Line());
  const [crops] = useState(() => (doc && book ? new Crops(doc, line, book.sizes) : null));
  const [thumbs] = useState(() => (doc ? new Thumbs(doc, line) : null));
  /** How things were before the screen was divided. */
  const whole = useRef<{ side: Side; zoom: number; own: number } | null>(boarding ? { side: book && !phone ? 'lists' : null, zoom, own: zoom } : null);
  /** Shows something in the second view, dividing the screen if it is not divided yet; then `at` is what must still be seen in the first one. */
  const divide = (to: Beside, at: Target | null) => {
    setBeside(to);
    setTouched(null);
    setQueue(null);
    setBox(null);
    if (beside) return;
    if (boarding) { setSide(null); return; }
    let own = zoom;
    // Half of a phone that lies down is too narrow for a whole page: its column takes it.
    if (doc && phone && innerWidth > innerHeight) {
      const { page: on, offset } = at ?? { page, offset: null };
      setZoom(own = snug(pages[on - 1], sizes[on - 1].width, offset, innerWidth * (1 - share) - EDGE));
    }
    whole.current = { side, zoom, own };
    setSide(null);
    if (at) requestAnimationFrame(() => requestAnimationFrame(() => setTarget({ ...at }))); // when the pages have the size they will have
  };
  /** All of the screen for the pages again. */
  const join = () => {
    const { side, zoom: was, own } = whole.current!;
    whole.current = null;
    setSide(side);
    if (zoom === own) setZoom(was);
  };
  const unite = () => {
    setBeside(null);
    setBox(null);
    if (!boarding) join();
  };
  // The board comes and goes by what is outside: its own bar, the list of the boards, a card.
  const boarded = useRef(boardKey);
  useLayoutEffect(() => {
    const was = boarded.current;
    if (was === boardKey) return;
    boarded.current = boardKey;
    if (!boardKey) { if (!beside) join(); return; }
    if (!split || !was) whole.current ??= { side, zoom, own: zoom };
    seeBoard();
  }, [boardKey]);
  const besideOf = (n: Note): Beside => ({ note: n, target: { page: n.start_page, offset: n.start_pos, top: true } });
  const noteBeside = (n: Note) => divide(besideOf(n), targetOf(calledFrom(n, citations)?.at));
  /** The next rectangle that is drawn on a page is a crop. What is opened meanwhile, as from a list, ends it. */
  const [cropping, setCropping] = useState(false);
  if (cropping && touched) setCropping(false);
  /** Not in an EPUB, where Zotero has no areas, nor without a package, which is what says where things are in the file. */
  const mayCrop = !!doc && pages.some((p) => p.layout);
  /** The passage whose figures are shown: that of the highlight or, without one, of the only citation. */
  const captioned = useMemo((): { key: string; passage: Range; cited: boolean } | null => {
    const mark = touched && markIn(touched);
    const [c, other] = touched?.citations ?? [];
    const passage = !mayCrop || !touched || touched.making ? null : mark ? rangeOfMark(pages, mark) : c && !other && !c.gone ? passageOf(c) : null;
    return passage && pages[passage[0][0] - 1]?.layout ? { key: `${mark ? 'h' : 'c'}${passage.flat().join('.')}`, passage, cited: !mark } : null;
  }, [touched, pages, mayCrop]);
  const figured = useMemo(() => (captioned && book ? captionedBy(book, captioned.passage, captioned.cited) : null), [book, captioned]);
  /** Which of those figures is being drawn. After the last one comes another part of it, or the first there will be. It is of one passage: what is opened meanwhile ends it. */
  const [framingThen, setFraming] = useState<{ of: string; at: number } | null>(null);
  const framing = framingThen?.of === captioned?.key && !cropping ? framingThen : null;
  if (framingThen && !framing) setFraming(null);
  const framed = framing && figured ? figured.shown[framing.at] ?? null : null;
  const reviewing = !!review && markIn(touched) === review.at;
  // On a small screen the panel leaves too little of the page to draw on, and comes back at the end.
  const panel = framing && phone ? null : touched && !(reviewing && !review.open) ? 'detail' : alone ? null : side;
  const show = (which: Side) => { setSide(side === which ? null : which); setTouched(null); setQueue(null); };
  const showSearch = () => { lists.current.fresh = true; show('search'); };
  /** On a screen that stands, what is written in is at the top, as the keyboard covers the bottom. */
  const onTop = panel === 'search';
  /** The notes are at the foot, as the other lists, and go up while the keyboard is there. */
  const noting = panel === 'lists' && tab === 'notes';
  const keyboard = useKeyboard(noting || (!!board && !panel && !beside));
  const body = useRef<HTMLDivElement>(null);
  const place = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = place.current;
    if (!el) return;
    Object.assign(el.style, { height: '', marginTop: '', paddingTop: '', paddingBottom: '', position: '', zIndex: '' });
    /** The padding is for what is in the panel, and these for the board, which is laid over it. */
    const inside = (above: number, under: number) => { el.style.setProperty('--above', `${above}px`); el.style.setProperty('--under', `${under}px`); };
    inside(0, 0);
    if (!keyboard) return;
    const [all, own] = [body.current!.getBoundingClientRect(), el.getBoundingClientRect()];
    const [from, to] = [Math.max(keyboard[0], all.top), Math.min(keyboard[1], all.bottom)];
    const under = all.bottom - to;
    inside(own.width < all.width ? from - all.top : 0, under);
    if (own.width < all.width) { Object.assign(el.style, { paddingTop: `${from - all.top}px`, paddingBottom: `${under}px` }); return; }
    // On a screen that stands it goes over the pages, which keep their size and are not drawn again. What is left on a phone is all for the note.
    const height = under + (to - from < LITTLE ? to - from : Math.min(to - from, own.height));
    Object.assign(el.style, { height: `${height}px`, marginTop: `${own.height - height}px`, paddingBottom: `${under}px`, position: 'relative', zIndex: '30' });
  }, [keyboard?.[0], keyboard?.[1], phone, panel, beside, boarding]);
  // What is read stays where it is on the glass when what is over it comes or goes: the bar or, on a screen that stands, the search.
  const pagesTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (pagesTop.current === null) return; // it has just opened
    const pages = body.current!.querySelector('[data-scroll]')!;
    pages.scrollTop += Math.min(pages.getBoundingClientRect().top - pagesTop.current, pages.scrollTop); // the beginning of the book stays at the top
  }, [alone, onTop]);
  useLayoutEffect(() => { pagesTop.current = body.current!.querySelector('[data-scroll]')!.getBoundingClientRect().top; });
  // On a small screen the panel leaves little of the pages, which keep their size: what was touched is brought to what is seen of them, and goes back when the panel does.
  const tapped = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef<{ from: [number, number]; to: [number, number] } | null>(null);
  useLayoutEffect(() => {
    const el = body.current!.querySelector('[data-scroll]')!;
    if (panel === 'detail' && phone && !split) {
      const at = tapped.current ?? el.querySelector('[data-selected]')?.getBoundingClientRect();
      const { left, top, width, height } = el.getBoundingClientRect();
      const from: [number, number] = [el.scrollLeft, el.scrollTop];
      if (at && at.x > left + width - 48) el.scrollLeft += at.x - left - width * 0.6;
      if (at && at.y > top + height - 64) el.scrollTop += at.y - top - height / 2;
      moved.current = { from, to: [el.scrollLeft, el.scrollTop] };
    } else if (!panel && moved.current) {
      const { from, to } = moved.current;
      moved.current = null;
      // With more to be seen, the browser may have moved it by itself.
      if (Math.abs(el.scrollTop - to[1]) < 2 && Math.abs(el.scrollLeft - Math.min(to[0], el.scrollWidth - el.clientWidth)) < 2) el.scrollTo(...from);
    }
  }, [!panel]);
  const turnAlone = () => setAlone(!alone);
  // Each list comes back as far down as it was.
  const list = useRef<HTMLDivElement>(null);
  const listed = panel === 'lists' ? tab : panel;
  useLayoutEffect(() => { if (list.current && listed) list.current.scrollTop = lists.current.scrolled[listed] ?? 0; }, [listed, panel === 'detail' && markIn(touched)]);
  const here = useMemo(() => {
    const [from, to] = stretch ?? [0, Infinity];
    const before = ([a, x]: [number, number], [b, y]: [number, number]) => a < b || (a === b && x < y);
    return (book?.citations ?? []).filter((c) => (c.start_page ? before([c.start_page, c.start_pos], [page, to]) && before([page, from], [c.end_page, c.end_pos]) : !stretch && c.page_num === page));
  }, [book, page, stretch]);
  const label = epub ? printed : sizes[page - 1]?.label;

  /** What is seen and what is kept change together. */
  const written = useRef(0);
  const put = (states: Map<string, Saved | null>) => {
    const was = statesOf(base);
    const trashed = new Set(there?.marks.filter((t) => t.trashed).map((t) => t.key));
    const marks = [...states].map(([key, now]) => ({ about: { book: shelved.id, key, was: was.get(key) ?? null, trashed: trashed.has(key) }, now }));
    const next = new Map(changes);
    for (const { about, now } of marks) {
      const change = nextChange(changes.get(about.key), about, now);
      if (change) next.set(about.key, change); else next.delete(about.key);
    }
    setChanges(next);
    written.current++;
    keepMarks(marks).then(() => { setTrouble(''); syncSoon(); }, (e) => setTrouble(marks.length === 1 ? tr`Não consegui guardar o destaque: ${said(e)}. Ele vai se perder se você fechar o livro.` : tr`Não consegui guardar os destaques: ${said(e)}. O que você fez neles vai se perder se você fechar o livro.`));
  };
  /** A highlight becomes this, or goes away. Writing a comment is one step for undoing, however many letters it has. */
  const change = (key: string, now: Saved | null, what: string, brought?: Doc, carded?: Put) => {
    const last = past.at(-1);
    const step: Step = { marks: [{ key, before: states.get(key) ?? null, after: now }], what, brought, carded };
    if (what === 'comment' && last && 'marks' in last && last.what === what && last.marks[0].key === key) did({ ...last, marks: [{ ...last.marks[0], after: now }] }, (past) => past.slice(0, -1));
    else did(step);
    put(new Map([[key, now]]));
    if (what === 'add' || !now) setTold(carded ? { step, said: tr`Destacado e posto no quadro`, made: key } : brought ? { step, said: tr`Destacado e levado para a nota`, noted: true } : { step, said: saidOf(now, states.get(key)), made: now ? key : undefined });
  };
  /** Puts a code on some highlights, or takes it off. It is one step, and only of those where it changes something. */
  const code = (keys: string[], tag: string, on: boolean) => {
    const marks = keys.flatMap((key) => {
      const before = states.get(key);
      const tags = before && (on ? withCode(before.tags, tag) : withoutCode(before.tags, keyOf(tag)));
      return tags && tags.length !== before.tags.length ? [{ key, before, after: { ...before, tags } }] : [];
    });
    if (!marks.length) return;
    const step: Step = { marks, what: 'code' };
    did(step);
    put(new Map(marks.map((m) => [m.key, m.after])));
    if (keys.length > 1) {
      const [name, where] = [nameOf(pathOf(tag)), many(marks.length, tr`destaque`, tr`destaques`)];
      setTold({ step, said: on ? tr`“${name}” posto em ${where}` : tr`“${name}” tirado de ${where}` });
    }
    if (!on) return;
    const recent = [keyOf(tag), ...library.recent.filter((k) => k !== keyOf(tag))].slice(0, MAX_RECENT);
    setLibrary({ ...library, recent });
    setSetting('recent', recent).catch(() => {}); // the codes themselves are kept with the highlight
  };
  /** Marks some highlights as essential, or no longer, or deletes them. It is one step, and only of those where it changes something. */
  const star = (keys: string[], on: boolean) => {
    const marks = keys.flatMap((key) => {
      const before = states.get(key);
      const tags = before && withEssential(before.tags, on);
      return tags && tags !== before.tags ? [{ key, before, after: { ...before, tags } }] : [];
    });
    if (marks.length) changeMany(marks, 'essential', on ? many(marks.length, tr`destaque agora é essencial`, tr`destaques agora são essenciais`) : many(marks.length, tr`destaque deixou de ser essencial`, tr`destaques deixaram de ser essenciais`));
  };
  const removeMany = (keys: string[]) => {
    const marks = keys.flatMap((key) => (states.has(key) ? [{ key, before: states.get(key)!, after: null }] : []));
    if (marks.length) changeMany(marks, 'delete', many(marks.length, tr`destaque excluído`, tr`destaques excluídos`));
  };
  const changeMany = (marks: { key: string; before: Saved; after: Saved | null }[], what: string, said: string) => {
    const step: Step = { marks, what };
    did(step);
    put(new Map(marks.map((m) => [m.key, m.after])));
    setTold({ step, said });
  };
  const sayKept = async (keys: string[], on: boolean) => {
    try {
      setSaidKept(await keepAsIs(shelved.id, opened.book!, keys.map((key) => ({ key, kept: on }))));
      setTrouble('');
      sendSoon();
      return true;
    } catch (e) {
      setTrouble(tr`Não consegui guardar o que você disse do destaque: ${said(e)}. Tente de novo.`);
      return false;
    }
  };
  /** Old highlights stay as they are, or are to be gone over again. It goes to Cotejo, and not to Zotero. */
  const keep = async (keys: string[], on = true) => {
    if (!keys.length || !await sayKept(keys, on)) return false;
    const step: Step = { kept: keys, on };
    did(step);
    setTold({ step, said: on ? many(keys.length, tr`destaque fica como está`, tr`destaques ficam como estão`) : tr`De novo a rever` });
    return true;
  };
  /** Changes the codes themselves. It is of all the library: what each highlight had goes with it. */
  const editCodes: OnEdit = async (edits, said, back) => {
    const moves = movesIn(edits);
    try {
      const made = await addEdits(edits);
      const step: Step = { edits: made.map((e) => e.id), back, again: edits, past };
      did(step, () => renamedSteps(past, moves));
      setTold({ step, said });
      await follow(moves, madeBy(edits));
      return true;
    } catch (e) {
      setTrouble(tr`Não consegui guardar a mudança nos códigos: ${reason(e)}. Tente de novo.`);
      return false;
    }
  };
  /** What the lists were asked, and the last codes used, go by the new names; and what is seen comes from what was kept. */
  const follow = async (moves: Move[], seen: string[] = []) => {
    const { marks, codes } = lists.current;
    const renamed = (keys: Iterable<string>) => [...new Set([...keys].map((k) => (k === NO_CODE ? k : movedKey(k, moves))).filter(Boolean))];
    marks.codes = renamed(marks.codes);
    codes.open = new Set(renamed(codes.open));
    codes.made = renamed(codes.made);
    seen.forEach((key) => reveal(lists.current, key));
    if (moves.length) await setSetting('recent', [...new Set(library.recent.map((k) => movedKey(k, moves)).filter(Boolean))]);
    await Promise.all([reload(), loadCodes()]);
    setTrouble('');
    syncSoon(moves.length ? LONGER : undefined);
  };
  /** Only one at a time, or two touches would do the same step twice. */
  const inTurnOnly = async (work: () => Promise<void>) => {
    if (turn.current.busy) return;
    turn.current.busy = true;
    try { await work(); } finally { turn.current.busy = false; }
  };
  /** True is that it can be done again. */
  const undoCodes = async ({ edits, back, past: before }: Extract<Step, { edits: string[] }>) => {
    try {
      const moves = library.edits.filter((e) => edits.includes(e.id) && e.what === 'move') as Move[];
      if (await takeBack(edits)) setPast(before);
      else if (back) { await addEdits(back); setPast(before); } else {
        setPast((past) => past.slice(0, -1));
        setNotice(tr`Isto já foi ao Zotero, e não dá para desfazer aqui`);
        return false;
      }
      // Two that became one do not come apart in what was asked: that one is asked no more.
      lists.current.marks.codes = lists.current.marks.codes.filter((code) => code === NO_CODE || !moves.some((m) => m.to === null || hasUnder([`cod:${code}`], m.to.toLowerCase())));
      await follow(back ? movesIn(back) : []);
      return true;
    } catch (e) {
      setTrouble(tr`Não consegui desfazer: ${reason(e)}. Tente de novo.`);
      return false;
    }
  };
  /** What was written in a card since stays, as in the reading note, and so does what is tied to it. Gives what was taken off, if anything was. */
  const uncard = async (put: Put) => {
    try {
      const off = await takeOff(put);
      if (!off) setNotice(tr`O cartão mudou depois, e continua no quadro`);
      return off?.elements.length ? off : undefined;
    } catch (e) {
      setTrouble(tr`Não consegui tirar o cartão do quadro: ${said(e)}.`);
    }
  };
  const recard = async (put: Put, off: Taken) => {
    const done = await putBack(put.board, off).catch(() => false);
    if (!done) setNotice(tr`O quadro não aceita mais o cartão`);
    return done;
  };
  /** Takes back what a change did, and only that: what came later from Zotero to the same highlight stays. */
  const undo = () => inTurnOnly(async () => {
    const last = past.at(-1);
    if (!last) return;
    const { made } = turn.current;
    const leaves = () => setPast((past) => past.filter((s) => s !== last));
    /** It can be done again, unless something else was done while it was being undone. */
    const waits = (as: Step = last) => { if (turn.current.made === made) setFuture((future) => [...future, as]); };
    const undone = () => { leaves(); waits(); };
    const late = () => { leaves(); setNotice(tr`Isto mudou depois em outro aparelho, e não dá para desfazer aqui`); };
    setTold(null);
    if ('framed' in last) {
      const { caption, alone, areas } = last.left;
      const now = framedNow(book!, caption, !!alone);
      if (JSON.stringify(now.areas) !== JSON.stringify(areas)) late();
      else if (await keepFigure(last.framed)) undone();
      return;
    }
    if ('edits' in last) { if (await undoCodes(last)) waits(); return; }
    const noted = 'noted' in last ? last.noted : 'marks' in last ? last.brought : undefined;
    // What was written since stays, and then so does the passage.
    const unnoted = !!noted && readingNote.takeBack(noted);
    if (noted && !unnoted) setNotice(tr`A nota mudou depois, e o trecho continua nela`);
    if ('noted' in last) { leaves(); if (unnoted) waits(); return; }
    if (!('marks' in last) && 'carded' in last) {
      leaves();
      const off = await uncard(last.carded);
      if (off) waits({ ...last, off });
      return;
    }
    if ('kept' in last) {
      if (last.kept.some((key) => old!.kept.has(key) !== last.on)) { late(); return; }
      if (!await sayKept(last.kept, !last.on)) return;
      undone();
      if (review && last.kept.length === 1) setReturning(last.kept[0]);
      return;
    }
    if ('of' in last) {
      if (changedSince(requests, last.after)) late();
      else if (await ask((old) => backTo(old, about, last.of, newKey))) undone();
      return;
    }
    if ('made' in last) {
      if (JSON.stringify(makingOf(requests, last.made)) !== JSON.stringify(last.now)) late();
      else if (await ask((old) => make(old, about, last.made, last.was, newKey))) undone();
      return;
    }
    put(new Map(last.marks.flatMap(({ key, before, after }): [string, Saved | null][] => {
      const now = states.get(key);
      if (before && after && !now && last.marks.length > 1) return []; // deleted meanwhile in Zotero: a code taken off many is no reason to bring one back
      return [[key, before && after && now ? merge(after, before, now)[0] : before]];
    })));
    leaves();
    if (review && last.marks.length === 1) setReturning(last.marks[0].key);
    const off = last.carded && await uncard(last.carded);
    waits({ ...last, brought: unnoted ? noted : undefined, carded: off && last.carded, off });
  });
  /** Does again the last thing that was undone, and only that, as `undo`. */
  const redo = () => inTurnOnly(async () => {
    const next = future.at(-1);
    if (!next) return;
    const leaves = () => setFuture((future) => future.filter((s) => s !== next));
    const redone = (as: Step = next) => { leaves(); setPast((past) => [...past, as]); };
    const late = () => { leaves(); setNotice(tr`Isto mudou depois em outro aparelho, e não dá para refazer aqui`); };
    /** Going over the old ones, it is seen to, as when it was done. */
    const goesOn = (keys: string[]) => { if (review && keys.length === 1 && keys[0] === review.at) onward(true); };
    setTold(null);
    if ('framed' in next) {
      const { caption, alone, areas } = next.framed;
      if (JSON.stringify(framedNow(book!, caption, !!alone).areas) !== JSON.stringify(areas)) late();
      else if (await keepFigure(next.left)) redone();
      return;
    }
    if ('edits' in next) {
      try {
        const moves = movesIn(next.again);
        const edits = (await addEdits(next.again)).map((e) => e.id);
        leaves();
        setPast((past) => [...renamedSteps(past, moves), { ...next, edits, past }]);
        await follow(moves, madeBy(next.again));
      } catch (e) {
        setTrouble(tr`Não consegui refazer: ${reason(e)}. Tente de novo.`);
      }
      return;
    }
    if ('kept' in next) {
      if (next.kept.some((key) => old!.kept.has(key) === next.on)) late();
      else if (await sayKept(next.kept, next.on)) { redone(); if (next.on) goesOn(next.kept); }
      return;
    }
    if ('of' in next) {
      if (changedSince(requests, next.of)) late();
      else if (await ask((old) => backTo(old, about, next.after, newKey))) redone();
      return;
    }
    if ('made' in next) {
      if (JSON.stringify(makingOf(requests, next.made)) !== JSON.stringify(next.was)) late();
      else if (await ask((old) => make(old, about, next.made, next.now, newKey))) redone();
      return;
    }
    if (!('marks' in next) && 'carded' in next) { if (await recard(next.carded, next.off!)) redone(); else leaves(); return; }
    let again: [string, Saved | null][] = [];
    if ('marks' in next) {
      again = next.marks.flatMap(({ key, before, after }): [string, Saved | null][] => {
        const now = states.get(key);
        if (before && !now) return []; // deleted meanwhile, which a colour or a code is no reason to take back
        return [[key, before && after && now ? merge(before, after, now)[0] : after]];
      });
      if (!again.length) { leaves(); setNotice(tr`O destaque foi excluído depois, e não dá para refazer aqui`); return; }
    }
    const noted = 'noted' in next ? next.noted : next.brought;
    const renoted = !!noted && readingNote.putBack(noted);
    if (noted && !renoted) setNotice(tr`A nota mudou depois, e o trecho não volta para ela`);
    if ('noted' in next) { if (renoted) redone(); else leaves(); return; }
    put(new Map(again));
    leaves();
    goesOn(again.flatMap(([key, now]) => (now ? [] : [key])));
    const carded = next.carded && await recard(next.carded, next.off!) ? next.carded : undefined;
    redone({ ...next, brought: renoted ? noted : undefined, carded, off: undefined });
  });
  const turns = useRef({ undo, redo });
  turns.current = { undo, redo };
  // The fields, the note and the board have an undoing of their own.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const letter = e.key.toLowerCase();
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented || !(letter === 'z' || (letter === 'y' && !e.shiftKey))) return;
      if ((e.target as Element).closest?.('input, textarea, select, [contenteditable=true], .excalidraw') || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      if (letter === 'y' || e.shiftKey) turns.current.redo(); else turns.current.undo();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  const about = { book: shelved.id, about: { title: opened.book?.work.title ?? shelved.title, attachment: opened.book?.file.attachment ?? '', size: shelved.pdfSize } };
  /** The figure of a caption is this from now on. What is seen comes from what was kept. */
  const keepFigure = async (now: Framed) => {
    try {
      const all = await sayFigure(about, opened.book!, now);
      setSaidFigures(all);
      setTrouble('');
      sendSoon();
      return all;
    } catch (e) {
      setTrouble(tr`Não consegui guardar a figura: ${said(e)}. Tente de novo.`);
      return null;
    }
  };
  /** What is seen comes from what was kept. */
  const ask = async (work: (old: Request[]) => Request[]) => {
    try {
      const now = await changeRequests(shelved.id, work);
      setRequests(now);
      setTrouble('');
      sendSoon();
      return now;
    } catch (e) {
      setTrouble(tr`Não consegui guardar a correção: ${said(e)}. Tente de novo.`);
      return null;
    }
  };
  /** The other citations of the same work, as the program read it, of which the user has said nothing. */
  const alike = (c: Said) => { const own = names.get(c.id); return own ? citations.filter((o) => o.id !== c.id && !o.request && names.has(o.id) && sameCited(names.get(o.id)!.cited, own.cited)) : []; };
  /** What a passage says, as Cotejo takes it, or null if it cannot be that of a citation. */
  const passageAt = (range: Range, was = ''): Passage | null => {
    const text = textOf(pages, range);
    if (!text || text.length > MAX_PASSAGE) { setNotice(text ? tr`O trecho é grande demais` : tr`O trecho está vazio`); return null; }
    return { start: range[0], end: range[1], text, was, printed: printedAt(pages[range[1][0] - 1], range[1][1] - 1) };
  };
  /** Makes a citation, changes one that was made here, or takes it away. */
  const makeOne = async (made: number, want: Making | null) => {
    const old = makingOf(requests, made);
    const now = await ask((all) => make(all, about, made, want, newKey));
    if (!now) return;
    const step: Step = { made, was: old, now: makingOf(now, made) };
    did(step);
    if (!old || !want) { setTouched(null); setTold({ step, said: want ? tr`Citação criada` : tr`Citação excluída` }); }
  };
  /** Asks which work a passage cites. The panel stays with that until it is said or given up. */
  const cite = (range: Range) => {
    if (!passageAt(range)) return;
    setTold(null);
    tapped.current = null; // it was on the bar, and what has to be seen is the passage
    setTouched({ citations: [], note: null, mark: null, making: range });
    setQueue(null);
  };
  const say = async (c: Said, want: Wish | null, everywhere: boolean) => {
    if (c.made) { makeOne(c.made, want?.what === 'update' ? { cited: want.cited!, passage: c.request!.passage! } : null); return; }
    const these = [c, ...(everywhere ? alike(c) : [])];
    const of: Name[] = !want && c.request ? c.request.of : these.flatMap((o) => names.get(o.id) ?? []);
    const before = wishes(requests, of);
    const now = await ask((old) => wish(old, about, of, want, newKey));
    if (!now) return;
    const step: Step = { of: before, after: wishes(now, of) };
    did(step);
    if (want?.what === 'reject') setTold({ step, said: tr`Não é citação` });
    if (!want || !queue) return;
    const next = queue.ids.findIndex((id, i) => i > queue.at && !these.some((o) => o.id === id) && citations.some((o) => o.id === id && doubtful(o)));
    if (next >= 0) check(queue.ids, next);
    else { setQueue(null); setTouched(null); setNotice(tr`Fim das duvidosas`); }
  };
  /** Puts the passage of a citation somewhere else; null is where it was in the package. It says nothing of the work, so the queue stays where it is. */
  const resize = async (c: Said, range: Range | null) => {
    if (c.made) {
      const passage = range && passageAt(range);
      if (passage) makeOne(c.made, { cited: citedOf(c), passage });
      return;
    }
    const own = names.get(c.id);
    const as = opened.book!.citations.find((o) => o.id === c.id)!;
    if (!own) return;
    if (range?.flat().join() === passageOf(as)?.flat().join()) range = null;
    const passage = range && passageAt(range, as.quote_passage);
    if (range && !passage) return;
    const want: Wish | null = passage && { what: 'resize', passage };
    const before = wishes(requests, [own], 'passage');
    const now = await ask((old) => wish(old, about, [own], want, newKey, 'passage'));
    if (now) did({ of: before, after: wishes(now, [own], 'passage') });
  };
  /** Corrects the note of a citation, which goes for the others it has; null is as it was in the package. It says nothing of the work, as `resize`. */
  const renote = async (c: Said, note: Omit<Renoted, 'was'> | null) => {
    const own = names.get(c.id);
    const of = c.renoted?.of ?? (own && [own]);
    if (!of || (!note && !c.renoted)) return;
    const was = c.renoted?.note!.was ?? opened.book!.citations.find((o) => o.id === c.id)!.note_text;
    const before = wishes(requests, of, 'note');
    const now = await ask((old) => wish(old, about, of, note && { what: 'note', note: { ...note, was } }, newKey, 'note'));
    if (now) did({ of: before, after: wishes(now, of, 'note') });
  };
  /** A note as the package has it, from which each correction of it begins, as in Cotejo. */
  const asRead = (note: Note) => opened.book!.notes.find((n) => n.id === note.id)!;
  /** The note with this number and with what is between these ends, or as it was if they are its own. */
  const renoteAs = (c: Said, note: Note, number: string, text: string, [start, end]: Range) => {
    const was = asRead(note);
    const own = sameEnds([start, end], endsOf(was));
    return renote(c, !own ? { number, text, start, end } : number !== was.number ? { number, text: was.text } : null);
  };
  /** What the panel says of a note. Its number leaves its ends where they are. */
  const correctNote = (c: Said, note: Note, want: NoteWish | null) => (want?.number ? renoteAs(c, note, want.number, note.text, endsOf(note)!) : renote(c, want));
  /** One of the ends of the note was dragged. */
  const pullNote = (note: Note, range: Range) => {
    const now = stretched(pages, opened.book!.notes, asRead(note), range);
    if (!now || now.text.length > LONGEST_NOTE) { setNotice(now ? tr`O trecho é grande demais` : tr`O trecho está vazio`); return; }
    const to: Range = [now.start, now.end];
    if (!sameEnds(to, endsOf(note)) || (now.number ?? note.number) !== note.number) renoteAs(namedBy(note, touched!.citations)!, note, now.number ?? note.number, now.text, to);
  };
  /** What has handles: the highlight that was touched or, without one, the note whose text was, or the only citation. */
  const selected = useMemo((): Selected | null => {
    if (!touched) return null;
    if (touched.making) return { mark: null, range: touched.making, making: true };
    const key = markIn(touched);
    if (key) {
      const range = findMark(pages, key)?.embedded ? null : rangeOfMark(pages, key);
      return range && { mark: key, range };
    }
    const { note } = touched;
    const named = touched.held && note && namedBy(note, touched.citations);
    const ends = named && !named.renoted?.note?.join && endsOf(note);
    if (ends) return { mark: null, range: ends, parts: (range) => partsBetween(pages, asRead(note), range) };
    const [c, other] = touched.citations;
    const range = c && !other && !c.gone && (c.made || names.has(c.id)) ? passageOf(c) : null;
    return range && { mark: null, range };
  }, [touched, pages, names]);
  const adjust = ({ mark: key, making, parts }: Selected, range: Range) => {
    if (parts) { pullNote(touched!.note!, range); return; }
    if (making) { if (passageAt(range)) setTouched((t) => (t?.making ? { ...t, making: range } : t)); return; }
    if (!key) { resize(touched!.citations[0], range); return; }
    const made = newMark(pages, range, 'highlight', color);
    if (!made) { setNotice(NO_PLACE); return; }
    const { text, label, sort, position, places } = made;
    change(key, { ...states.get(key)!, text, label, sort, position, places }, 'adjust');
  };
  const mark = (range: Range, kind: Kind, color: string) => {
    const made = newMark(pages, range, kind, color);
    if (!made) { setNotice(NO_PLACE); return; }
    change(newKey(), made, 'add');
    setColor(color);
    setTouched((t) => (t?.mark ? null : t));
  };
  const showNote = () => {
    setTold(null);
    setTouched(null);
    setQueue(null);
    setAlone(false);
    setSide('lists');
    setTab('notes');
  };
  /** Whether there is a note to write on: it is made, if there is none. */
  const noteReady = async () => {
    try {
      return await readingNote.ready({
        account: library.account, hidden: !!library.book?.hidden,
        confirm: () => confirm({ title: tr`Começar a nota de leitura?`, said: [tr`Ainda não perguntei ao Zotero se esta obra já tem uma, porque falta a internet ou a conta. Se tiver, as duas ficam lá, e você as junta depois.`], yes: tr`Começar` }),
      });
    } catch (e) {
      setNotice(said(e));
      showNote(); // where it is said at length, and what to do
      return false;
    }
  };
  /** What of a highlight goes to the note, as in Cotejo: its text, its reference and its address. */
  const broughtAs = (key: string, now: Pick<Saved, 'text'>, page: number, printed: string) => ({ text: insideMarks(now.text), said: citedAs(opened.book!.said, opened.book!.work, pageLabel({ page_num: page, printed_page: printed })), href: inZotero(shelved.attachment!, key, epub ? null : page) });
  /** Takes a passage to the reading note, highlighting it first, as what is there goes by the highlight; or a highlight that is there already. */
  const toNote = useRef((_: Range | string) => {});
  toNote.current = (what) => {
    if (typeof what !== 'string') {
      const made = newMark(pages, what, 'highlight', color);
      if (!made) { setNotice(NO_PLACE); return; }
      const [key, [page, offset]] = [newKey(), what[0]];
      change(key, made, 'add', readingNote.bring(broughtAs(key, made, page, printedAt(pages[page - 1], offset))));
      return;
    }
    const mark = findMark(pages, what);
    if (!mark) return;
    const [page, offset] = rangeOfMark(pages, what)?.[0] ?? [cropOf(pages, what)?.page ?? pages.find((p) => p.highlights.includes(mark))!.page_num, 0];
    const step: Step = { noted: readingNote.bring(broughtAs(what, mark, page, printedAt(pages[page - 1], offset))) };
    did(step);
    setTold({ step, said: tr`Trecho levado para a nota`, noted: true });
    if (mark.embedded) setNotice(tr`Quando as anotações do PDF forem importadas no Zotero, o link passa a abrir só a página`);
  };
  const takeToNote = async (what: Range | string) => {
    if (typeof what !== 'string' && !newMark(pages, what, 'highlight', color)) { setNotice(NO_PLACE); return; }
    if (typeof what === 'string' && !findMark(pages, what)?.text && !findMark(pages, what)?.comment) { setNotice(tr`Um recorte só vai para a nota quando tem um comentário`); return; }
    if (await noteReady()) toNote.current(what); // things may have changed while it was asked
  };
  /** An address in a note. A highlight of this book is shown without leaving the note. */
  const followNote = (address: string) => {
    const to = markOf(address);
    if (!to) {
      if (/^(https?|mailto):/i.test(address)) Object.assign(document.createElement('a'), { href: address, target: '_blank', rel: 'noopener noreferrer' }).click();
      else setNotice(tr`Este link só abre no computador`);
      return;
    }
    const cited = to.citation && to.file === shelved.attachment ? named(citations, to.citation) : undefined;
    if (cited) {
      setFound(passageOf(cited));
      visit(...placeOf(cited));
      return;
    }
    const listed = marksOf(pages).find((l) => l.mark.key === to.highlight);
    if (listed) {
      setFound(rangeOfMark(pages, to.highlight));
      visit(listed.page, listed.offset, isCrop(listed.mark) ? listed.mark.boxes?.[0] : undefined);
    } else if (to.file !== shelved.attachment) setNotice(tr`Este link é de outro livro`);
    else {
      setFound(null);
      if (to.page && to.page <= count) visit(to.page, null);
      setNotice(to.citation ? NO_CITATION : to.highlight ? tr`Este destaque não existe mais` : '');
    }
  };
  /** From a link outside, as that of a card: the highlight is opened as from a list. Where there is none, only its page. */
  useEffect(() => {
    if (!arriving) return;
    const listed = marksOf(pages).find((l) => l.mark.key === arriving.highlight);
    const cited = arriving.citation ? named(citations, arriving.citation) : undefined;
    setBox(null);
    setReview(null);
    setQueue(null);
    tapped.current = null;
    if ((listed || cited) && boarding) { // the panel would go over the board
      const { scrollTop: top, scrollLeft: left } = body.current!.querySelector('[data-scroll]')!;
      beforeCard.current = { top, left, back };
      setTouched(null);
      setFound(cited ? passageOf(cited) : rangeOfMark(pages, listed!.mark.key));
      if (cited) visit(...placeOf(cited)); else visit(listed!.page, listed!.offset, isCrop(listed!.mark) ? listed!.mark.boxes?.[0] : undefined);
      return;
    }
    if (cited) {
      setTouched(ofCitation(opened.book!, cited));
      visit(...placeOf(cited));
      return;
    }
    if (listed) {
      setTouched({ citations: [], note: null, mark: listed.mark.key });
      visit(listed.page, listed.offset, isCrop(listed.mark) ? listed.mark.boxes?.[0] : undefined);
      return;
    }
    setTouched(null);
    if (arriving.page && arriving.page <= count) visit(arriving.page, null);
    setFound(null);
    if (arriving.citation) setNotice(NO_CITATION);
    else if (arriving.highlight) setNotice(tr`Este destaque não está aqui: foi excluído, ou ainda não veio do Zotero.`); // the invented cards have none
  }, [arriving]);
  /** Copies highlights as cards for Excalidraw. Each goes by its key, which is of here until Zotero has it, so this waits for nothing. */
  const card = async (marks: { mark: Pick<Mark, 'key' | 'kind' | 'text' | 'comment' | 'color' | 'tags' | 'label' | 'embedded'>; page: number }[]) => {
    const { attachment: file } = shelved;
    if (!file) { setNotice(file === undefined ? tr`O pacote é antigo e não diz onde o livro está no Zotero. Gere-o de novo no computador.` : tr`O cartão leva ao destaque pelo Zotero, e este livro não veio de lá.`); return; }
    const said = marks.filter((m) => saysSomething(m.mark));
    if (!said.length) { setNotice(tr`Um destaque sem texto nem comentário não vira cartão.`); return; }
    if (said.length > MOST) { setNotice(tr`São muitos para um desenho só. Escolha até ${MOST}, por um código, por exemplo.`); return; }
    const areas = said.map(({ mark }) => (isCrop(mark) ? cropOf(pages, mark.key) : null));
    const cards = said.map(({ mark, page }, i) => cardOf(opened.book!, file, mark, page, areas[i]?.box));
    const [title, here] = [opened.book!.work.title, location.origin + location.pathname];
    let whole: string | null = null;
    if (cards.length === 1 && areas[0] && crops) {
      setNotice(tr`Preparando o cartão…`);
      whole = await withPicture(cards[0], title, here, crops, areas[0]);
      if (gone.current) return;
    }
    // One that Android refuses for its size may go without the picture.
    const pictured = !!whole && await copy(whole);
    if (!pictured && !await copy(asCopied(drawCards(cards, title, here)))) { setNotice(cards.length === 1 ? tr`Não consegui copiar o cartão` : tr`Não consegui copiar os cartões`); return; }
    const without = pictured ? 0 : areas.filter(Boolean).length;
    setNotice([
      cards.length === 1 ? tr`Cartão copiado.` : tr`${cards.length} cartões copiados.`, tr`No Excalidraw, segure em um ponto vazio e escolha Paste.`,
      without > 0 && (cards.length > 1 ? tr`Os recortes foram sem a imagem: ela só vai com um de cada vez.` : tr`O recorte foi sem a imagem, que não coube ou não pôde ser desenhada.`),
      said.some((m) => m.mark.embedded) && tr`Quando as anotações do PDF forem importadas no Zotero, os links passam a abrir só a página.`,
      marks.length > said.length && (marks.length - said.length === 1 ? tr`Um destaque sem texto nem comentário ficou de fora.` : tr`${marks.length - said.length} destaques sem texto nem comentário ficaram de fora.`),
    ].filter(Boolean).join(' '));
  };
  const cardOfMark = (key: string) => { const listed = marksOf(pages).find((l) => l.mark.key === key); if (listed) card([listed]); };
  /** A passage is highlighted first, as it is by the highlight that a card leads to it. */
  const cardOfPassage = (range: Range) => {
    const made = newMark(pages, range, 'highlight', color);
    if (!made) { setNotice(NO_PLACE); return; }
    if (!shelved.attachment) { card([]); return; } // which says why
    const key = newKey();
    change(key, made, 'add');
    card([{ mark: { ...made, key, embedded: false }, page: placesOf(pages, made)[0]?.page ?? range[0][0] }]);
  };
  /** The card of a citation, or null after saying why there is none. */
  const cardOfCitation = (c: Said) => {
    if (!shelved.attachment) { card([]); return null; } // which says why
    const made = cardOfCited(opened.book!, shelved.attachment, c);
    return made && drawCards([made], opened.book!.work.title, location.origin + location.pathname);
  };
  const copyCitation = async (c: Said) => {
    const made = cardOfCitation(c);
    if (made) setNotice(await copy(asCopied(made)) ? `${tr`Cartão copiado.`} ${tr`No Excalidraw, segure em um ponto vazio e escolha Paste.`}` : tr`Não consegui copiar o cartão`);
  };
  /** Puts highlights on the board that is open, which has then to be seen, and gives what was put. A crop takes its picture along. */
  type Carded = Pick<Mark, 'key' | 'kind' | 'text' | 'comment' | 'color' | 'tags' | 'label'>;
  const mayBoard = () => {
    if (!shelved.attachment) card([]); // which says why
    else if (!drawing.current) setNotice(tr`O quadro ainda não está aberto`);
    else if (drawing.current.locked) setNotice(tr`Este quadro só pode ser visto aqui`);
    else return true;
    return false;
  };
  const cardsOf = async (marks: { mark: Carded; page: number }[]) => {
    const all = [];
    let without = 0;
    for (const { mark, page } of marks) {
      const area = isCrop(mark) ? cropOf(pages, mark.key) : null;
      const picture = area && crops ? await pictureOf(crops, area) : undefined;
      if (area && !picture) without++;
      if (gone.current) return null;
      all.push(drawCards([cardOf(opened.book!, shelved.attachment!, mark, page, area?.box)], opened.book!.work.title, location.origin + location.pathname, picture));
    }
    return { cards: piled(all), without };
  };
  const seeBoard = () => {
    setTouched(null);
    setQueue(null);
    setSide(null);
    setBeside(null);
  };
  /** Those that are there already do not go again. */
  const putOnBoard = async (marks: { mark: Carded; page: number }[]) => {
    if (!mayBoard()) return;
    const said = marks.filter((m) => saysSomething(m.mark));
    if (!said.length) { setNotice(tr`Um destaque sem texto nem comentário não vira cartão.`); return; }
    const news = said.filter((m) => !drawing.current!.has(m.mark.key));
    if (!news.length) { setNotice(tr`Já está tudo no quadro`); return; }
    if (news.length > MOST) { setNotice(tr`São muitos para um desenho só. Escolha até ${MOST}, por um código, por exemplo.`); return; }
    const on = boardKey;
    if (news.some((m) => isCrop(m.mark))) setNotice(news.length === 1 ? tr`Preparando o cartão…` : tr`Preparando os cartões…`);
    const made = await cardsOf(news);
    if (!made || boardNow.current !== on || !mayBoard()) return; // another one may be there by now
    seeBoard();
    const step: Step = { carded: drawing.current!.put(on, made.cards, news.length > 1) };
    did(step);
    setTold({ step, said: news.length === 1 ? tr`Posto no quadro` : tr`${news.length} cartões postos no quadro` });
    setNotice([
      made.without > 0 && (news.length === 1 ? tr`Posto no quadro sem a imagem, que não pôde ser desenhada` : tr`Alguns recortes foram sem a imagem, que não pôde ser desenhada`),
      said.length > news.length && (said.length - news.length === 1 ? tr`Um já estava no quadro` : tr`${said.length - news.length} já estavam no quadro`),
      marks.length > said.length && (marks.length - said.length === 1 ? tr`Um destaque sem texto nem comentário ficou de fora.` : tr`${marks.length - said.length} destaques sem texto nem comentário ficaram de fora.`),
    ].filter(Boolean).join('. '));
  };
  const boardOfCitation = (c: Said) => {
    const made = mayBoard() && cardOfCitation(c);
    if (!made) return;
    seeBoard();
    const step: Step = { carded: drawing.current!.put(boardKey, made, false) };
    did(step);
    setTold({ step, said: tr`Posto no quadro` });
  };
  const boardNow = useRef(boardKey);
  boardNow.current = boardKey;
  const boardOfMark = (key: string) => { const listed = marksOf(pages).find((l) => l.mark.key === key); if (listed) putOnBoard([listed]); };
  /** A passage is highlighted first, as with the cards that are copied, and both are one step. */
  const boardOfPassage = (range: Range) => {
    const made = newMark(pages, range, 'highlight', color);
    if (!made) { setNotice(NO_PLACE); return; }
    if (!mayBoard()) return;
    const key = newKey();
    const cards = drawCards([cardOf(opened.book!, shelved.attachment!, { ...made, key }, placesOf(pages, made)[0]?.page ?? range[0][0])], opened.book!.work.title, location.origin + location.pathname);
    seeBoard();
    change(key, made, 'add', undefined, drawing.current!.put(boardKey, cards, false));
  };
  /** From a highlight to its card. */
  const findOnBoard = (key: string) => { seeBoard(); drawing.current?.find(key); };
  const turnCropping = () => {
    setCropping(!cropping);
    setTold(null);
    setTouched(null);
    setQueue(null);
    if (phone && !cropping) setSide(null); // it leaves too little of the page to draw on
  };
  /** A crop at a rectangle that was drawn, or null after saying why there cannot be one. */
  const placeCrop = (page: number, box: Box | null) => {
    const place = box && cropAt(pages[page - 1], box);
    if (!place) setNotice(box ? tr`O recorte é pequeno demais. Desenhe um retângulo maior.` : tr`Não dá para recortar nesta página`);
    return place;
  };
  const crop = (page: number, box: Box | null) => {
    const place = placeCrop(page, box);
    if (!place) return;
    setCropping(false);
    change(newKey(), { kind: 'image', color, comment: '', tags: [], ...place }, 'add');
  };
  /** The crop that was touched, if its corners can be dragged. */
  const cornered = useMemo(() => {
    const key = markIn(touched);
    const at = key !== null && doc && !findMark(pages, key)?.embedded ? cropOf(pages, key) : null;
    return at && pages[at.page - 1].layout ? { key: key!, at } : null;
  }, [touched, pages]);
  const reshape = (box: Box) => {
    const { key, at } = cornered!;
    const place = placeCrop(at.page, box);
    if (place) change(key, { ...states.get(key)!, ...place }, 'adjust');
  };
  /** Shows where one of the figures of what is open is, to be drawn, or the passage, if there is none there yet. */
  const showFrame = (at: number, from = figured!) => {
    setCropping(false);
    setTold(null);
    setBox(null);
    setFraming({ of: captioned!.key, at });
    const figure = from.shown[at]?.crop;
    const to: Target = figure ? { page: figure.page, offset: null, box: figure.box } : { page: captioned!.passage[0][0], offset: captioned!.passage[0][1] };
    if (to.page !== page) leave();
    setTarget(to);
  };
  const endFraming = () => {
    tapped.current = null; // it was on the bar, and what the panel must leave to be seen is the passage
    setFraming(null);
  };
  /** Says where the figure that is being drawn is now, by its caption: that of the figure, of one that was taken off or, without any, the passage itself. */
  const frame = async (change: (areas: NonNullable<Framed['areas']>, at: number) => Framed['areas']) => {
    const { shown, leftOut } = figured!;
    const one = framed ?? shown.at(-1);
    const caption = one?.caption ?? leftOut ?? captioned!.passage;
    const alone = one ? !!one.alone : !leftOut;
    const was = framedNow(book!, caption, alone);
    if (was.text.length > MAX_PASSAGE) { setNotice(tr`O trecho é grande demais`); return; }
    const parts = shown.filter((s) => s.crop && s.caption.flat().join() === caption.flat().join());
    const now: Framed = { ...was, areas: change(parts.map(({ crop }) => ({ page: crop!.page, box: crop!.box })), framed ? parts.indexOf(framed) : parts.length) };
    const all = await keepFigure(now);
    if (!all || gone.current) return;
    did({ framed: was, left: now });
    return captionedBy({ contents: pages, figures: withFigures(opened.book!, all) }, captioned!.passage, captioned!.cited).shown;
  };
  const drawFigure = async (num: number, box: Box | null) => {
    if (!box || Math.min(box[2] - box[0], box[3] - box[1]) < MIN_CROP) { setNotice(box ? tr`A área é pequena demais. Desenhe um retângulo maior.` : tr`Não dá para desenhar nesta página`); return; }
    const area = { page: num, box: box.map((v) => Math.round(v * 10) / 10) as Box }; // as Cotejo keeps it
    const shown = await frame((areas, at) => areas.toSpliced(at, 1, area));
    const at = shown?.findIndex(({ crop }) => crop?.page === num && crop.box.join() === area.box.join()) ?? -1;
    if (at >= 0) setFraming((f) => f && { ...f, at });
  };
  const removeFigure = async () => { if (await frame((areas, at) => areas.toSpliced(at, 1))) setFraming((f) => f && { ...f, at: 0 }); };
  const automatic = !framing ? [] : framed ? (framed.mine ? automaticOf(opened.book!, framed.caption) : []) : !figured!.shown.length && figured!.leftOut ? automaticOf(opened.book!, figured!.leftOut) : [];
  const goAutomatic = async () => {
    const shown = await frame(() => null);
    if (shown) showFrame(0, { shown, leftOut: null });
  };
  const over: Over = (box, gesture, geometry) => book && (framing ? <>
    <Cropping box={box} holding={gesture} geometry={geometry} onBegin={() => setNotice('')} onCrop={drawFigure} />
    {framed?.crop && <Corners key={framing.at} framed box={box} holding={gesture} geometry={geometry} crop={framed.crop} onBegin={() => setNotice('')} onReshape={(to) => drawFigure(framed.crop!.page, to)} />}
  </> : cropping ? <Cropping box={box} holding={gesture} geometry={geometry} onBegin={() => setNotice('')} onCrop={crop} /> : <>
    <Selection box={box} gesture={gesture} geometry={geometry} color={color} selected={selected} onBegin={() => { setTold(null); setRemarked(null); }} onAdjust={adjust} onMark={mark} onCite={cite} onNote={takeToNote} onBoard={board ? boardOfPassage : undefined} onCard={cardOfPassage}
      onCopy={(range) => copy(textOf(pages, range)).then((done) => setNotice(done ? tr`Trecho copiado` : tr`Não consegui copiar o trecho`))}
      translation={(range, onClose) => <Translation key={range.flat().join()} pages={pages} range={range} epub={epub} onClose={onClose}
        onCopy={(text) => copy(text).then((done) => setNotice(done ? tr`Tradução copiada` : tr`Não consegui copiar a tradução`))} />}>
      {cornered && <Corners key={cornered.key} box={box} holding={gesture} geometry={geometry} crop={cornered.at} onBegin={() => setTold(null)} onReshape={reshape} />}
    </Selection>
    {remarks && remarked && !touched?.making && <Remark box={box} geometry={geometry} of={remarked} onEdit={comment} />}
  </>);
  // The comments are let go of when something is gone to or opened.
  useEffect(() => setRemarked(null), [target, touchedThen, cropping, !framing]);
  /** What the panel had before a tap, for when another one follows it at once. */
  const had = useRef({ side, tab });
  const second = useRef(null) as NonNullable<ComponentProps<typeof Pages>['second']>;
  /** The same of the second view. */
  const secondBeside = useRef(null) as typeof second;
  const twice = () => {
    if (touched?.making) return true;
    setTouched(null);
    setQueue(null);
    setSide(had.current.side);
    setTab(had.current.tab);
    return !alone && !!had.current.side;
  };
  /** The note that is seen in the second view is marked in the text too: its number or, if it has none, the passage it is about. */
  const painted = useMemo((): Touched | null => {
    const note = beside?.note;
    if (touched || !note) return touched;
    const about = note.marker_page ? undefined : citations.find((c) => c.note_id === note.id && c.start_page && !c.gone);
    return { citations: about ? [about] : [], note, mark: null };
  }, [touched, beside?.note, citations]);
  const touchedAt = (content: Page | null, x: number, y: number, scale: number) => {
    if (touched?.making || cropping || framing) return; // a slip of the finger must not lose what was written
    if (boarding) setFound(null); // where a card led
    had.current = { side, tab };
    setRemarked(null);
    const found = content && touch(book!, content, x, y, 18 / scale);
    const t = found && turned(touched, found);
    // With the screen divided, what comes from a note goes to it there. The panel still opens over it for a highlight, for what is under one, as touching
    // again goes from one to the other, and for the text of a note, which has its handles here.
    if (beside && t?.note && markIn(t) === null) {
      if (!hasBoth(t) && !t.held) return noteBeside(t.note);
      setBeside(besideOf(t.note));
    }
    if (reviewing && !t) return; // nor take from the screen the highlight that is being gone over
    const to = content && !t ? linkAt(content, x, y) : null;
    if (to) go(...to, true);
    // Where there is nothing at all. If something was touched before, this only lets go of it.
    else if (!t && !touched && !remarked && !(content && wordAt(content, x, y, EMPTY / scale))) turnAlone();
    setTouched(t);
    pointed(t && markIn(t));
    setQueue(null);
    writing.current = '';
    if (!t || alone || side === 'search' || ((phone || split) && !side)) return;
    setSide('lists');
    if (tab === 'outline') setTab('cited');
  };
  /** Opens the highlight that was just made at its comment. When it is let go of, what was there before comes back, also if it was only the pages. */
  const comment = (key: string) => {
    setTold(null);
    writing.current = key;
    tapped.current = null;
    setTouched({ citations: [], note: null, mark: key });
    setQueue(null);
    if (!side || side === 'search') return;
    setSide('lists');
    if (tab === 'outline') setTab('cited');
  };
  /** Why the codes cannot be changed now. Their colours and memos have to be known, or a new name would lose them. */
  const blocked = !library.account ? '' : !library.book ? tr`Para mudar os códigos, sincronize antes uma vez com o Zotero.` : library.book.hidden ? tr`Para mudar os códigos, a sua chave precisa ler notas, onde estão as cores e os memos. Veja como resolver no painel Zotero.` : '';
  const coding: Coding = { codes, recent: library.recent, hidden: !!library.book?.hidden, onCode: code };
  const doubts = useMemo(() => citations.filter(doubtful), [citations]);
  /** Where the highlights are, in the order of the book, while the old ones are gone over. One that was deleted is still there, for when that is undone. */
  const inBook = useMemo(() => (review ? marksOf(pages, old) : []), [!review, pages, old]);
  const places = useRef(new Map<string, Listed>());
  for (const l of inBook) places.current.set(l.mark.key, l);
  const todo = useMemo(() => new Set(inBook.filter((l) => l.standing === 'todo' && review!.among.has(l.mark.key)).map((l) => l.mark.key)), [inBook, review?.among]);
  const goOver = (key: string, from = review!) => {
    const { mark, page, offset } = places.current.get(key)!;
    tapped.current = null;
    writing.current = '';
    setReview({ ...from, at: key, open: phone ? false : from.open });
    setTouched({ citations: [], note: null, mark: key });
    setQueue(null);
    setTarget({ page, offset, box: isCrop(mark) ? mark.boxes?.[0] : undefined });
  };
  const beginReview = (keys: string[]) => {
    const among = new Set(keys);
    const order = marksOf(pages, old).filter((l) => among.has(l.mark.key));
    for (const l of order) places.current.set(l.mark.key, l);
    const first = order.find((l) => l.page >= page) ?? order[0]; // from where one is, as this may take many days
    if (!first) return;
    leave();
    setTold(null);
    goOver(first.mark.key, { among, at: '', open: !phone, side });
    if (phone) setSide(null);
  };
  /** Another one was touched, or chosen in the list: if it is also to be gone over, it is the one of now. */
  const pointed = (key: string | null) => { if (review && key && (key === review.at || todo.has(key))) setReview({ ...review, at: key, open: true }); };
  const endReview = (said = '') => {
    if (phone) setSide(review!.side);
    setReview(null);
    setTouched(null);
    setPicking('');
    if (said) setNotice(said);
  };
  /** The next one, when something was `done` to the one of now or it was left for later. */
  const onward = (done: boolean) => {
    const at = review!.at;
    const next = nextToReview([...places.current.keys()].filter((k) => k === at || todo.has(k)).sort((a, b) => before(places.current.get(a)!, places.current.get(b)!)), todo, at);
    if (next) goOver(next);
    else endReview(done || !todo.has(at) ? tr`Não há mais nada a rever aqui` : tr`Só ficou este, que você pulou`);
  };
  /** The one that was brought back by undoing is seen again, when the pages have it. */
  const [returning, setReturning] = useState('');
  useEffect(() => {
    if (!returning || !places.current.has(returning)) return;
    setReturning('');
    if (review && states.has(returning)) goOver(returning);
  }, [returning, states, old]);
  const check = (ids: number[], at: number) => {
    const c = citations.find((o) => o.id === ids[at])!;
    if (!queue) leave();
    setReview(null);
    setQueue({ ids, at });
    setTouched(ofCitation(book!, c));
    setTarget({ page: c.start_page || c.page_num, offset: c.start_page ? c.start_pos : null });
  };
  const gone = useRef(false);
  const known = useRef<KeptCodes | null>(null);
  const asking = useRef(0);
  const reload = async () => {
    for (;;) {
      const turn = written.current;
      const [{ changes, there }, book] = [await kept(shelved.id), (await allBooks()).find((b) => b.id === shelved.id)];
      if (gone.current) return;
      if (turn !== written.current) continue; // the user did something meanwhile, which this does not have
      setChanges(new Map(changes.map((c) => [c.key, c])));
      if (book?.zotero?.at) setThere({ marks: there, at: book.zotero.at });
      return;
    }
  };
  const loadCodes = async () => {
    const turn = ++asking.current;
    const [codes, recent = [], changes] = await Promise.all([keptCodes(), setting('recent'), allChanges()]);
    const stamp = ({ library, account, book, edits }: KeptCodes) => JSON.stringify([library, !!account, book?.at, edits.map((e) => [e.id, e.what === 'move' && e.stage])]);
    if (gone.current || (known.current?.book && stamp(known.current) === stamp(codes))) return;
    // Zotero has other names of the codes, and so has what is kept of it. That comes first, or the old ones would be seen for a moment.
    if (known.current && movesOf(known.current.edits).length > movesOf(codes.edits).length) await reload();
    if (turn !== asking.current) return; // it was asked again meanwhile, and that has what is newer
    known.current = codes;
    if (!gone.current) setLibrary({ ...codes, recent, waiting: changes.flatMap((c) => c.now?.tags ?? []) });
  };
  /** What was said of the citations, of the old highlights and of the figures, here or in another device. Each is shown as soon as it is read, so that what is read later, and is newer, stays. */
  const hear = async () => {
    const show = <T,>(set: (now: (old: T) => T) => void) => (now: T) => { if (!gone.current) set((old) => (JSON.stringify(old) === JSON.stringify(now) ? old : now)); };
    await Promise.all([requestsOf(shelved.id).then(show(setRequests)), keptOf(shelved.id).then(show(setSaidKept)), figuresSaid(shelved.id).then(show(setSaidFigures))]);
  };
  // A link opens the reader in a tab, and it may be open in its own window too. What was done in the other one is taken from what is kept, or a change
  // made here over how things were before would undo it.
  const seen = useRef({ changes, there });
  seen.current = { changes, there };
  /** Takes from what is kept whatever is not on the screen yet. */
  const newer = async () => {
    const said = (changes: Iterable<Change>) => JSON.stringify([...changes].sort((a, b) => (a.key < b.key ? -1 : 1)));
    const [now, book] = [await kept(shelved.id), (await allBooks()).find((b) => b.id === shelved.id)];
    if (gone.current) return;
    if (said(now.changes) !== said(seen.current.changes.values()) || (book?.zotero?.at ?? '') !== (seen.current.there?.at ?? '')) await reload();
    await hear();
  };
  useEffect(() => {
    gone.current = false;
    const stop = watch((id) => { if (id === shelved.id) reload().catch(() => {}); else if (!id) loadCodes().catch(() => {}); });
    const deaf = watchRequests((books) => { if (books.includes(shelved.id)) hear().catch(() => {}); });
    newer().catch(() => {}); // what came between the reading of the book and here, as while its PDF was opened, had nobody to tell
    loadCodes().catch(() => {});
    nowReading(shelved.id);
    exchange().catch(() => {});
    return () => { gone.current = true; stop(); deaf(); nowReading(''); };
  }, []);
  useEffect(() => {
    const back = async () => {
      if (document.hidden) return;
      await newer();
      await loadCodes();
    };
    const look = () => { back().catch(() => {}); };
    document.addEventListener('visibilitychange', look);
    return () => document.removeEventListener('visibilitychange', look);
  }, []);
  useEffect(restHidden, []);
  const views: Views = (more) => <MarkViews codes={tab === 'codes'} onCodes={(on) => setTab(on ? 'codes' : 'marks')}>{more}</MarkViews>;
  const enlarge = (to: number) => setZoom(Math.min(LARGEST, Math.max(SMALLEST, to)));
  const waiting = useMemo(() => [...changes.values()].filter(isToSend).length + library.edits.length + (noteStands === 'waiting' ? 1 : 0), [changes, library.edits, noteStands]);
  const stuck = useMemo(() => [...changes.values()].filter(isStuck).length + (noteStands === 'stuck' ? 1 : 0), [changes, noteStands]);

  // Where the reading is, kept a little after it changes, and at once when the program leaves the screen: Android may close it there.
  const reading = useRef({ place: shelved.place, zoom: shelved.zoom, timer: 0 });
  const keepPlace = () => {
    clearTimeout(reading.current.timer);
    const { place, zoom } = reading.current;
    updateBook(shelved.id, { place, zoom, ...(epub && place && { read: readUntil(place, pages.map((p) => p.text.length)) }) }).catch(() => {});
  };
  const later = (what: Partial<Pick<Shelved, 'place' | 'zoom'>>) => {
    clearTimeout(reading.current.timer);
    Object.assign(reading.current, what, { timer: setTimeout(keepPlace, 600) });
  };
  useEffect(() => { later({ zoom: whole.current?.own === zoom ? whole.current.zoom : zoom }); }, [zoom]);
  useEffect(() => {
    const leave = () => { if (document.hidden) keepPlace(); };
    document.addEventListener('visibilitychange', leave);
    return () => { document.removeEventListener('visibilitychange', leave); keepPlace(); };
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setNotice(''), Math.max(2500, notice.length * 60)); // enough to read it
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <div className="h-dvh flex flex-col text-base" data-theme={theme}>
      {!alone && <header className="flex flex-wrap small:flex-nowrap items-center gap-2 small:gap-1 small:portrait:gap-0.5 p-2 small:p-1 border-b border-line bg-card [&_[aria-pressed=true]]:!border-accent [&_.btn]:min-h-10 [&_.btn]:!py-2 [&_.btn]:!px-3 small:portrait:[&_.btn]:!px-1.5 small:portrait:[&_.btn]:!min-w-9 [&_.btn]:!text-sm">
        <IconButton picture="close" name={tr`Fechar`} onClick={onClose} />
        {back.length > 0 && <button className="btn btn-primary inline-flex items-center gap-1.5" onClick={comeBack}><Picture name="back" /><span className="small:sr-only">{tr`Voltar`}</span></button>}
        {/* The board has an undoing of its own, on its side: with both there, this one says of what it is. */}
        {past.length > 0 && (boarding ? <IconButton picture="undo" name={tr`Desfazer no livro`} onClick={undo}><span className="small:sr-only">{tr`Livro`}</span></IconButton> : <IconButton picture="undo" name={tr`Desfazer a última mudança`} onClick={undo} />)}
        {future.length > 0 && <IconButton picture="redo" name={boarding ? tr`Refazer no livro` : tr`Refazer o que você desfez`} onClick={redo} />}
        {/* On a phone that stands there is no room for the name of the book beside these two. */}
        <p className={`flex-1 min-w-24 small:min-w-0 truncate text-sm text-muted ${back.length || past.length || future.length ? 'small:portrait:invisible' : ''}`} role="status">{(!phone && notice.length <= LONG && notice) || (book?.work.title ?? shelved.title)}</p>
        <button className="btn tabular-nums" onClick={() => { left.current = false; setBox('goto'); }}>{label ? <>{tr`p. ${label}`}<span className="small:portrait:hidden"> · {page}/{count}</span></> : <><span className="small:portrait:hidden">{epub ? tr`Parte` : 'PDF'} · </span>{page}/{count}</>}</button>
        {book && <IconButton picture="search" name={tr`Buscar no livro`} pressed={side === 'search'} onClick={showSearch} />}
        {mayCrop && <IconButton picture="crop" name={tr`Recortar`} pressed={cropping} className="small:portrait:!hidden" onClick={turnCropping} />}
        {book && !phone && <IconButton picture="board" name={tr`Quadros`} pressed={boarding} aria-haspopup="dialog" onClick={onBoards} />}
        {book && <button className="btn inline-flex items-center gap-1.5" aria-pressed={side === 'lists'} onClick={() => show('lists')}><Picture name="panel" /><span className="small:sr-only">{tr`Painel`}</span></button>}
        {book && <button className="btn relative inline-flex items-center gap-1.5" aria-pressed={side === 'zotero'} onClick={() => show('zotero')}><Picture name="zotero" /><span><span className="small:sr-only">Zotero</span>{waiting > 0 && <><span className="small:sr-only"> · </span>{waiting}</>}{stuck > 0 && <span className="text-bad"> · {stuck}<span className="small:sr-only"> {tr`para escolher`}</span></span>}</span><Connection small /></button>}
        {/* A phone that stands has no room for all nine: what is seldom changed waits until one is back, or something else is done. */}
        <button className={`btn ${back.length && past.length && future.length ? 'small:portrait:!hidden' : ''}`} aria-label={tr`Aparência`} aria-haspopup="dialog" onClick={() => setBox('view')}>Aa</button>
      </header>}
      {opened.warning && <p className="error !my-0 !rounded-none">{opened.warning}</p>}
      {trouble && <p className="error !my-0 !rounded-none" role="alert">{trouble}</p>}
      <div ref={body} data-divided={split ? '' : undefined} className="relative flex-1 min-h-0 flex landscape:flex-row portrait:flex-col">
        {/* Apart from the panel, so that what is at the foot of the pages is never over it, nor under it. */}
        <div className="relative flex-1 min-w-0 min-h-0 flex" onClickCapture={(e) => { tapped.current = { x: e.clientX, y: e.clientY }; }}>
          {!doc ? <Chapters room={split ? 0 : phone} second={second} file={opened.file} book={book!} zoom={zoom} target={target} touched={painted} found={side === 'search' || noting || boarding ? found : null} start={shelved.place} onPlace={(place) => later({ place })} onZoom={setZoom} onPlaceSeen={(page, from, to) => { setPage(page); setStretch([from, to]); }} onPrinted={setPrinted}
            onDrawn={(n, ms) => { drawn.current.push({ page: n, ms }); }} onTouch={touchedAt} over={over} onRemark={remarks ? onRemark : undefined} />
          : <Pages line={line} carried={cropping || !!framing} room={split ? 0 : phone} second={second} onTwice={twice} doc={doc} book={book} sizes={sizes} zoom={zoom} target={target} touched={painted} found={side === 'search' || noting || boarding ? found : null} start={shelved.place} onPlace={(place) => later({ place })} onZoom={setZoom} onPage={setPage}
            onSize={(n, s) => setSizes((all) => (all[n - 1].width === s.width && all[n - 1].height === s.height ? all : all.with(n - 1, { ...s, label: '' })))}
            onDrawn={(n, ms) => { drawn.current.push({ page: n, ms }); }}
            onTouch={touchedAt} over={over} onRemark={remarks ? onRemark : undefined} />}
          {/* Neither is inside what scrolls, so a touch on them begins no selection. */}
          {alone && <button className="absolute left-0 top-0 z-20 w-11 h-11 flex items-center justify-center" aria-label={tr`Mostrar a barra`} onClick={turnAlone}><span className="w-8 h-8 rounded-full bg-raised border border-muted text-strong text-sm leading-[30px] text-center opacity-60">▾</span></button>}
          <div className="absolute inset-x-2 bottom-4 z-20 flex flex-col items-center gap-2 pointer-events-none">
            {(alone || phone > 0 || notice.length > LONG) && notice && <p className="card px-4 py-2 text-sm shadow-xl" role="status">{notice}</p>}
            {cropping && <CropBar onCancel={() => setCropping(false)} />}
            {framing && <FrameBar at={framing.at} of={figured!.shown.length} onNext={() => showFrame((framing.at + 1) % figured!.shown.length)} onMore={() => setFraming({ ...framing, at: figured!.shown.length })}
              onAutomatic={automatic.length ? goAutomatic : undefined} onRemove={removeFigure} onDone={endFraming} />}
            {toast && !cropping && !framing && <Toast key={past.length} said={toast.said} onUndo={undo} onGone={() => setTold(null)}
              onCodes={toast.made ? () => { setTold(null); setPicking(toast.made!); } : undefined} onComment={toast.made ? () => comment(toast.made!) : undefined} onNote={toast.noted ? showNote : undefined} />}
            {review && !cropping && !framing && !touched?.making && <ReviewBar left={todo.size} away={!reviewing} done={!todo.has(review.at)}
              onCodes={() => setPicking(review.at)} onEssential={() => { star([review.at], true); onward(true); }} onKeep={async () => { if (await keep([review.at])) onward(true); }}
              onComment={() => { setReview({ ...review, open: true }); comment(review.at); }} onDelete={() => { removeMany([review.at]); onward(true); }}
              onNext={() => onward(false)} onResume={() => (todo.has(review.at) ? goOver(review.at) : onward(true))} onEnd={() => endReview()} />}
          </div>
        </div>
        {split && !panel && <Divider share={share} onShare={onShare} />}
        {(panel || split) && (
          <aside ref={place} onClickCapture={(e) => { if (second.current?.(e) != null || (panel && secondBeside.current?.(e) != null)) e.stopPropagation(); /* the second of two taps, on what the first one opened */ }}
            style={split ? { '--share': `${share * 100}%` } as CSSProperties : undefined}
            className={`${split ? 'relative landscape:w-(--share) portrait:h-(--share)' : 'landscape:w-[360px] small:landscape:w-[46%] portrait:h-[38%] small:portrait:h-1/2'} landscape:border-l ${onTop ? 'portrait:-order-1 portrait:border-b' : 'portrait:border-t'} border-line bg-card shrink-0 flex flex-col`}>
            {board?.(!!panel || !!beside)}
            {beside && <Division file={opened.file} doc={doc} book={book!} sizes={sizes} line={line} beside={beside} covered={!!panel} second={secondBeside} onTwice={() => setTouched(null)} onBeside={setBeside} onClose={unite} onText={(page, offset) => go(page, offset)}
              onBoth={(t) => { tapped.current = null; writing.current = ''; setTouched(t); pointed(markIn(t)); setQueue(null); }}
              onCited={(note) => { tapped.current = null; setTouched({ citations: citations.filter((c) => c.note_id === note.id && !c.gone), note, mark: null }); }} />}
            {panel === 'lists' && (
              <div className="relative z-10 bg-card flex gap-1 p-2 border-b border-line shrink-0" role="group" aria-label={tr`Listas do livro`}>
                {TABS.filter(([t]) => t !== 'outline' || book!.outline.length).map(([t, name]) => <button key={t} className={`tab grow min-h-10 !px-1.5 text-sm ${(tab === 'codes' ? 'marks' : tab) === t ? 'bg-raised !text-strong' : ''}`} aria-pressed={(tab === 'codes' ? 'marks' : tab) === t} onClick={() => setTab(t)}>{name}</button>)}
              </div>
            )}
            {panel && <div key={listed} ref={list} data-panel className="relative z-10 bg-card flex-1 min-h-0 overflow-y-auto p-4" onScroll={(e) => { if (panel !== 'detail') lists.current.scrolled[listed!] = e.currentTarget.scrollTop; }}>
              {touched?.making ? <Create text={textOf(pages, touched.making)} note={noteOf(book!.notes, touched.making)} citations={citations} library={book!.library ?? NONE} onCancel={() => setTouched(null)}
                  onSave={(cited: CitedWork) => { const passage = passageAt(touched.making!); if (passage) makeOne(-Date.now(), { cited, passage }); }} />
              : touched ? <Detail book={book!} file={opened.file} crops={crops} touched={touched} changes={changes} coding={coding} writing={writing}
                  onMark={(key, what) => { change(key, what && { ...states.get(key)!, ...what }, what?.comment === undefined ? 'change' : 'comment'); if (what?.color) setColor(what.color); }}
                  same={touched.citations.length === 1 ? alike(touched.citations[0]).length : 0} onWish={say} onResize={resize} onRenote={correctNote} onHold={(on) => { setTouched({ ...touched, held: on }); if (on) go(...beginningOf(touched.note!)); }} onCite={{
                    card: copyCitation, ...(board && { board: (c) => (drawing.current?.has(citationName(c)!) ? findOnBoard(citationName(c)!) : boardOfCitation(c)), onIt: (c) => !!drawing.current?.has(citationName(c)!) }),
                  }}
                  queue={queue && { ...queue, of: queue.ids.length, onStep: (by) => check(queue.ids, queue.at + by) }}
                  onGo={go} onChoose={(c, here) => { setTouched({ ...ofCitation(book!, c), ...(here && { mark: touched.mark, under: true }) }); setQueue(null); }}
                  onTurn={(under) => setTouched({ ...touched, under })} onNote={noteBeside} divided={!!beside}
                  close={beside && !side ? tr`← Segunda vista` : boarding && !side ? tr`← Quadro` : alone || !side ? tr`Fechar` : side === 'search' ? tr`← Busca` : tab === 'marks' ? tr`← Destaques` : tab === 'codes' ? tr`← Códigos` : tab === 'notes' ? tr`← Notas` : lists.current.cited.everywhere ? tr`← Citações do livro` : tr`← Citações da página`} onClose={() => { if (reviewing) { setReview({ ...review, open: false }); return; } setTouched(null); setQueue(null); }}
                  onKeep={(key, on) => keep([key], on)} onNoted={takeToNote} onCard={cardOfMark} onBoard={board ? (key) => (drawing.current?.has(key) ? findOnBoard(key) : boardOfMark(key)) : undefined} onIt={board ? (key) => !!drawing.current?.has(key) : undefined}
                  figure={captioned && { name: figured!.shown.length ? tr`Ajustar a figura` : tr`Juntar uma figura`, on: !!framing, onClick: () => (framing ? endFraming() : showFrame(0)) }} />
              : panel === 'search' ? <Search book={book!} finder={search} kept={lists} current={found} onGo={(range) => { setFound(range); visit(...range[0]); }} />
              : panel === 'zotero' ? <Zotero book={shelved.id} />
              : panel === 'measures' ? <Measures opened={opened} drawn={drawn.current} onClose={() => setSide(null)} />
              : tab === 'outline' ? book!.outline.map((o, i) => <button key={i} className="row block w-full text-left py-2 text-sm" style={{ paddingLeft: o.level * 12 }} onClick={() => go(o.page_num, o.offset ?? null, true)}>{o.title}</button>)
              : tab === 'notes' ? <NotesPanel note={readingNote} attachment={shelved.attachment} account={library.account} hidden={!!library.book?.hidden} onFollow={followNote} onStart={() => { noteReady().then((done) => { if (done) readingNote.goOn(); }); }} />
              : tab === 'marks' || tab === 'codes' ? (
                <>
                  {tab === 'marks' ? <MarkList views={views} book={book!} file={opened.file} crops={crops} codes={codes} coding={coding} kept={lists} onChoose={(key, page, offset, box) => { setTouched({ citations: [], note: null, mark: key }); pointed(key); visit(page, offset, box); }}
                      onReview={beginReview} onCards={card} onBoard={board ? putOnBoard : undefined} onEssential={star} onKeep={keep} onDelete={removeMany}
                      onCode={blocked ? undefined : (key) => setCoded({ key })} onCopy={(text) => copy(text).then((done) => setNotice(done ? tr`Destaques copiados` : tr`Não consegui copiar os destaques`))} />
                    : <Catalogue views={views} book={book!} codes={codes} kept={lists} hide={hideEmpty} blocked={blocked} waiting={library.edits.length} onOpen={setCoded}
                      onHide={(hide) => { setHideEmpty(hide); setSetting('hideEmpty', hide).catch(() => {}); }}
                      onChoose={(codes) => { Object.assign(lists.current.marks, ALL_MARKS, { codes, shown: SOME }); lists.current.scrolled.marks = 0; setTab('marks'); }} />}
                </>
              )
              : <CitedList here={here} title={epub ? tr`Neste trecho` : tr`Nesta página`} citations={citations} kept={lists} doubts={doubts.length} asked={ours(requests).filter((r) => !r.withdrawn).length} lost={lost} late={late} onCheck={() => check(doubts.map((c) => c.id), 0)}
                  onChoose={(c, going) => { setTouched(ofCitation(book!, c)); if (going) visit(c.start_page || c.page_num, c.start_page ? c.start_pos : null); }} />}
            </div>}
          </aside>
        )}
      </div>
      {asked}
      {states.has(picking) && <Picker marks={[{ key: picking, tags: states.get(picking)!.tags }]} coding={coding} onClose={() => { setPicking(''); if (reviewing && picking === review.at && states.get(picking)!.tags.some(isCode)) onward(true); }} />}
      {coded && <CodeBox key={JSON.stringify(coded)} of={coded} codes={codes} onOpen={setCoded} onClose={() => setCoded(null)}
        uses={async (key) => new Set([...(await marksWith(key)), ...[...states].filter(([, s]) => hasUnder(s.tags, key)).map(([k]) => `${shelved.id}/${k}`)]).size}
        onEdit={editCodes} />}
      {box === 'view' && <View epub={epub} theme={theme} zoom={zoom} onTheme={(t) => { setTheme(t); setSetting('theme', t).catch(() => {}); }} onZoom={enlarge} onClose={() => setBox(null)}
        remarks={remarks} onRemarks={book ? (on) => { setRemarks(on); setRemarked(null); setSetting('remarks', on).catch(() => {}); } : undefined}
        onBoard={book ? () => { setBox(null); onBoards(); } : undefined}
        onCrop={mayCrop && !cropping ? () => { setBox(null); turnCropping(); } : undefined}
        divided={!!beside} onDivide={book ? () => (beside ? unite() : divide({ note: null, target: spot() }, null)) : undefined}
        onFocus={() => { setBox(null); turnAlone(); setNotice(tr`A barra volta com um toque fora do texto`); }} onIcons={() => setBox('icons')} onMeasures={() => { setBox(null); show('measures'); }} />}
      {box === 'icons' && (
        <Sheet name={tr`Ícones`} className="inset-x-0 mx-auto w-[640px]" onClose={() => setBox(null)}>
          <div className="flex items-center gap-2"><h2 className="title flex-1">{tr`Ícones`}</h2><IconButton picture="close" name={tr`Fechar`} onClick={() => setBox(null)} /></div>
          <Legend />
        </Sheet>
      )}
      {box === 'goto' && <Goto book={book} epub={epub} count={count} from={spot()} counting={counting} zoom={zoom} onCounting={setCounting} onGo={look} onZoom={enlarge} onThumbs={thumbs ? () => setBox('thumbs') : undefined} onClose={() => setBox(null)} />}
      {box === 'thumbs' && <Thumbnails thumbs={thumbs!} sizes={sizes} colors={colored} page={page} only={onlyMarked} onOnly={setOnlyMarked} onGo={(to) => { setBox(null); if (to !== page) look(to, null); }} onClose={() => setBox(null)} />}
    </div>
  );
}

/** The order of the book, of two highlights in it. */
const before = (a: Listed, b: Listed) => a.page - b.page || (a.offset ?? 1e9) - (b.offset ?? 1e9);
const targetOf = (at: [page: number, offset: number] | undefined): Target | null => (at ? { page: at[0], offset: at[1] } : null);
/** Where a citation is seen: its passage or, if it was not found, its page. */
const placeOf = (c: Said): [page: number, offset: number | null] => (c.start_page ? [c.start_page, c.start_pos] : [c.page_num, null]);
const NO_CITATION = tr`Esta citação não está neste pacote. Envie a obra de novo pelo Cotejo.`;
const ofCitation = (book: Book, c: Said): Touched => ({ citations: [c], note: book.notes.find((n) => n.id === c.note_id) ?? null, mark: null });

type MarkChange = Partial<Pick<Mark, 'kind' | 'color' | 'comment' | 'tags'>> | null;

/** Says where the figure of what is dealt with is. */
type FigureTool = { name: string; on: boolean; onClick: () => void } | null | false;
type Stands = Standing | 'kept';

/** What a highlight is, in the first line of the panel, and whether it is essential: there it is seen also on a phone that lies down. */
function MarkState({ mark, standing, onChange }: { mark: Mark; standing: Stands; onChange: (change: MarkChange) => void }) {
  const essential = isEssential(mark.tags);
  const said = mark.embedded ? [KINDS[mark.kind], tr`dentro do PDF`] : [isCrop(mark) ? tr`Seu recorte` : tr`Seu destaque`, standing === 'todo' && tr`a rever`, standing === 'kept' && tr`mantido na revisão`, otherTags(mark.tags).join(', ')];
  return (
    <div className="flex-1 min-w-0 flex items-center gap-2">
      <p className="flex-1 min-w-0 break-words text-xs text-muted">{said.filter(Boolean).join(' · ')}</p>
      {!mark.embedded && <button className={`btn !text-sm min-h-10 !px-3 shrink-0 inline-flex items-center gap-1.5 ${essential ? '!border-accent !text-strong' : ''}`} aria-pressed={essential} onClick={() => onChange({ tags: withEssential(mark.tags, !essential) })}><Star full={essential} />{tr`Essencial`}</button>}
    </div>
  );
}

function MarkForm({ mark, picture, figures, figure, stuck, coding, writing, standing, onKeep, onNoted, onCard, onBoard, onIt, onChange }: { mark: Mark; /** It goes to the board that is open or, if it is there already (`onIt`), one goes to its card. */ onBoard?: () => void; onIt: boolean; /** It goes to the reading note. */ onNoted: () => void; /** It is copied as a card for Excalidraw. */ onCard: () => void; /** Whether it is an old one still to go over, or one that was said to stay as it is. */ standing: Stands; onKeep: (on: boolean) => void; /** That of a crop. */ picture: ReactNode; /** Those whose caption it has. */ figures: ReactNode; figure: FigureTool; stuck: Change | undefined; coding: Coding; writing: RefObject<string>; onChange: (change: MarkChange) => void }) {
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { // each time, as it may be open already
    if (writing.current !== mark.key) return;
    writing.current = '';
    field.current?.focus();
    field.current?.setSelectionRange(mark.comment.length, mark.comment.length); // to go on with what is there
  });
  const common = (
    <>
      <Act picture="note" name={tr`Nota`} label={tr`Levar para a nota`} onClick={onNoted} />
      {onBoard && (onIt ? <Act picture="board" name={tr`No quadro`} label={tr`Ver no quadro`} on onClick={onBoard} /> : <Act picture="board" name={tr`Quadro`} label={tr`Pôr no quadro`} onClick={onBoard} />)}
      <Act picture="card" name={tr`Cartão`} label={tr`Copiar como cartão`} onClick={onCard} />
      {figure && <Act picture="figure" name={tr`Figura`} label={figure.name} on={figure.on} pressed={figure.on} onClick={figure.onClick} />}
    </>
  );
  if (mark.embedded) return (
    <section className="border-l-4 pl-3 space-y-2" style={{ borderColor: mark.color }}>
      {picture ?? <p className="quote">{mark.text}</p>}
      {figures}
      {mark.comment && <p className="text-sm whitespace-pre-line break-words">{mark.comment}</p>}
      <p className="text-xs text-muted">{tr`Este destaque está dentro do arquivo PDF, feito em outro programa, e não pode ser mudado aqui. No Zotero do computador, abra o PDF e use Arquivo → Importar anotações.`}</p>
      <div className="flex flex-wrap">{common}</div>
    </section>
  );
  return (
    <section className="border-l-4 pl-3 space-y-2" style={{ borderColor: mark.color }}>
      {picture}
      {stuck ? <Stuck change={stuck} /> : mark.text && <p className="quote">{mark.text}</p>}
      {figures}
      <div className="flex flex-wrap" role="group" aria-label={tr`Cor`}>
        {COLORS.map(([c, name]) => (
          <button key={c} className="w-1/8 h-10 flex items-center justify-center" aria-label={tr`Mudar para ${name}`} aria-pressed={mark.color === c} onClick={() => mark.color !== c && onChange({ color: c })}>
            <span className={`w-6 h-6 rounded-full ${mark.color === c ? 'outline-2 outline-offset-2 outline-strong' : ''}`} style={{ background: c }} />
          </button>
        ))}
      </div>
      <MarkCodes mark={mark.key} tags={mark.tags} coding={coding} />
      <textarea ref={field} className="field !text-base" rows={2} aria-label={tr`Comentário`} placeholder={tr`Comentário`} value={mark.comment} onChange={(e) => onChange({ comment: e.target.value })} />
      <div className="flex flex-wrap">
        {(standing === 'todo' || standing === 'kept') && <Act picture="keep" name={standing === 'todo' ? tr`Manter` : tr`Rever`} label={standing === 'todo' ? tr`Manter assim` : tr`Pôr a rever`} onClick={() => onKeep(standing === 'todo')} />}
        {onText(mark) && (mark.kind === 'underline' ? <Act picture="marker" name={tr`Destacar`} label={tr`Trocar por destaque`} onClick={() => onChange({ kind: 'highlight' })} /> : <Act picture="underline" name={tr`Sublinhar`} label={tr`Trocar por sublinhado`} onClick={() => onChange({ kind: 'underline' })} />)}
        {common}
        <Act picture="trash" name={tr`Excluir`} danger onClick={() => onChange(null)} />
      </div>
    </section>
  );
}

/** The picture of a crop in the panel. A touch shows it alone, to be made larger. */
function CropShown({ crops, crop }: { crops: Crops; crop: Crop }) {
  const [enlarged, setEnlarged] = useState(false);
  const sides = crops.sidesOf(crop);
  if (!sides) return <CropPicture crops={crops} crop={crop} />; // it says so
  return (
    <>
      <button className="block w-full" aria-label={tr`Ampliar o recorte`} onClick={() => setEnlarged(true)}><CropPicture crops={crops} crop={crop} tall="30vh" /></button>
      {enlarged && <Enlarged name={tr`Recorte da página`} picture={sides} onClose={() => setEnlarged(false)}>{(style) => <CropPicture crops={crops} crop={crop} style={style} />}</Enlarged>}
    </>
  );
}

const NONE: never[] = [];
function Detail({ book, file, crops, figure, touched, changes, coding, writing, same: alike, queue, onWish, onResize, onRenote, onHold, onCite, onMark, onKeep, onNoted, onCard, onBoard, onIt, onGo, onChoose, onTurn, onNote, divided, close, onClose }: { /** To the highlight, or to what is under it. */ onTurn: (under: boolean) => void; /** Shows the note in the second view. */ onNote: (note: Note) => void; divided: boolean; /** What the button that lets go of it says. */ close: string; same: number; queue: { at: number; of: number; onStep: (by: number) => void } | null; onWish: (c: Said, want: Wish | null, everywhere: boolean) => void; onResize: (c: Said, range: null) => void; onRenote: (c: Said, note: Note, want: NoteWish | null) => void; /** Puts the handles in the note, and goes to it, or takes them from there. */ onHold: (on: boolean) => void; /** A citation as a card: copied, or on the board that is open, if there is one. */ onCite: { card: (c: Said) => void; board?: (c: Said) => void; onIt?: (c: Said) => boolean }; book: Book; /** An EPUB has the pictures. */ file: Blob; /** None in an EPUB. */ crops: Crops | null; figure: FigureTool; touched: Touched; changes: Map<string, Change>; coding: Coding; /** The highlight whose comment takes the focus. */ writing: RefObject<string>; onMark: (key: string, change: MarkChange) => void; onKeep: (key: string, on: boolean) => void; onNoted: (key: string) => void; onCard: (key: string) => void; onBoard?: (key: string) => void; /** Whether it has a card there. */ onIt?: (key: string) => boolean; onGo: (page: number, offset: number | null) => void; onChoose: (c: Said, /** It is one of those that were touched. */ here: boolean) => void; onClose: () => void }) {
  const { citations, note, mark: markKey } = touched;
  const [both, marked] = [hasBoth(touched), markIn(touched) !== null];
  const mark = markKey === null ? null : findMark(book.contents, markKey);
  const change = markKey === null ? undefined : changes.get(markKey);
  const crop = markKey === null || !crops ? null : cropOf(book.contents, markKey);
  const one = citations.length === 1 ? citations[0] : null;
  const same = one ? book.citations.filter((c) => c.id !== one.id && !c.gone && citedKey(c) === citedKey(one)) : [];
  const passage = one && passageOf(one);
  const from = note && calledFrom(note, citations);
  const noting = note && note.start_page > 0 && namedBy(note, citations);
  /** The handles on the page are those of the note, and not of the passage. */
  const holding = !!touched.held && !!noting && !noting.renoted?.note?.join;
  const stands = mark && (book.review?.kept.has(mark.key) ? 'kept' : standing(mark, book.review ?? null));
  const state = mark && <MarkState mark={mark} standing={stands!} onChange={(what) => onMark(mark.key, what)} />;
  /** With only one thing there, what it is goes in the first line, beside the button that lets go of it. */
  const alone = !both && !queue;
  return (
    <div className="space-y-4">
      <div className={`flex items-center gap-2 [&_.btn]:!py-2 [&_.btn]:!text-sm ${both ? 'sticky -top-4 z-10 -mx-4 -mt-4 px-4 py-2 bg-card border-b border-line' : ''}`}>
        <IconButton picture={close.startsWith('←') ? 'back' : 'close'} name={close} className="shrink-0 self-start" onClick={onClose} />
        {alone && (marked ? state : one ? <div className="flex-1 min-w-0"><Cited c={one} /></div> : <p className="flex-1 min-w-0 text-xs text-muted">{citations.length ? tr`${citations.length} citações` : note && noteLabel(note)}</p>)}
        {both && (
          <div className="flex-1 min-w-0 flex gap-1" role="group" aria-label={tr`O que há neste lugar`}>
            {[false, true].map((under) => (
              <button key={String(under)} className={`tab flex-1 min-w-0 min-h-10 !px-2 text-sm flex items-center justify-center gap-2 border border-line ${under === marked ? '' : 'bg-raised !text-strong !border-accent'}`} aria-pressed={under !== marked} onClick={() => onTurn(under)}>
                <span aria-hidden className={`w-3 shrink-0 ${under ? 'border-b-2 border-[#338ced]' : 'h-3 rounded-full'}`} style={under ? undefined : { background: mark?.color }} />
                <span className="truncate">{!under ? (mark && isCrop(mark) ? tr`Recorte` : tr`Destaque`) : !citations.length ? tr`Nota` : citations.length === 1 ? tr`Citação` : tr`${citations.length} citações`}</span>
              </button>
            ))}
          </div>
        )}
        {queue && (
          <>
            <span className="flex-1 text-center text-xs text-muted tabular-nums" data-queue>{tr`${queue.at + 1} de ${queue.of}`}</span>
            <IconButton picture="up" name={tr`Duvidosa anterior`} disabled={!queue.at} onClick={() => queue.onStep(-1)} />
            <IconButton picture="down" name={tr`Próxima duvidosa`} disabled={queue.at + 1 === queue.of} onClick={() => queue.onStep(1)} />
          </>
        )}
      </div>
      {/* What is not seen stays as it is, also what was being written in it. */}
      {markKey !== null && <div hidden={!marked}>
        {!alone && state && <div className="flex mb-2">{state}</div>}
        {mark ? <MarkForm key={mark.key} mark={mark} picture={crop && <CropShown key={[crop.page, ...crop.box].join('|')} crops={crops!} crop={crop} />} figures={<CaptionedFigures key={mark.key} book={book} file={file} crops={crops} passage={rangeOfMark(book.contents, mark.key)} />} figure={marked && figure} stuck={change && isStuck(change) ? change : undefined} coding={coding} writing={writing} onChange={(what) => onMark(mark.key, what)}
            standing={stands!} onKeep={(on) => onKeep(mark.key, on)} onNoted={() => onNoted(mark.key)} onCard={() => onCard(mark.key)} onBoard={onBoard && (() => onBoard(mark.key))} onIt={!!onIt?.(mark.key)} />
          : <p className="text-sm text-muted">{tr`Destaque excluído.`}</p>}
      </div>}
      <div className="space-y-4" hidden={marked}>
      {one ? !alone && <Cited c={one} /> : citations.map((c) => <button key={c.id} className="row block w-full text-left" onClick={() => onChoose(c, true)}><Cited c={c} /></button>)}
      {one && <Correct key={one.id} citation={one} same={alike} citations={book.citations} library={book.library ?? NONE} onWish={(want, everywhere) => onWish(one, want, everywhere)} />}
      {note && (
        <section>
          {(citations.length > 0 || !alone) && <p className="text-xs text-muted">{noteLabel(note)}</p>}
          <p className="text-sm leading-relaxed whitespace-pre-line break-words">{note.text}</p>
          {!citations.length && <p className="text-xs text-muted mt-1">{tr`Nenhuma citação reconhecida nesta nota. Para corrigi-la, use o Cotejo, no computador.`}</p>}
          {(!from || from.guessed) && <p className="text-xs text-muted mt-1">{from ? tr`Esta nota não tem chamada no texto. O Cotejo deduziu o trecho pelo que ela diz e pela ordem das notas.` : tr`Não se sabe a que lugar do texto esta nota se refere: a chamada dela não foi encontrada.`}</p>}
          <div className="flex flex-wrap gap-2 mt-2 [&_.btn]:!py-2 [&_.btn]:!text-sm">
            {from && <button className="btn" onClick={() => onGo(...from.at)}>{from.guessed ? tr`Ver o trecho` : tr`Ver a chamada`}</button>}
            <button className="btn" onClick={() => (divided ? onNote(note) : onGo(...beginningOf(note)))}>{tr`Ver a nota`}</button>
            {!divided && <IconButton picture="beside" name={tr`Dividir a tela`} onClick={() => onNote(note)} />}
          </div>
          {noting && <CorrectNote key={note.id} citation={noting} note={note} notes={book.notes} held={!!touched.held} onHold={onHold} onWish={(want) => onRenote(noting, note, want)} />}
        </section>
      )}
      {one?.quote_passage && (
        <section>
          <p className="text-xs text-muted">{tr`Trecho`}</p>
          <p className="quote">{one.quote_passage}</p>
          <div className="mt-2 empty:hidden"><CaptionedFigures key={one.id} cited book={book} file={file} crops={crops} passage={passage} /></div>
          {one.resized && <p className="text-sm mt-1" role="status">{tr`Você mudou este trecho.`} <span className="text-muted">{one.resized.theirs ? tr`Foi em outro aparelho.` : tr`O Cotejo ainda vai receber.`}</span></p>}
          {passage && !holding && !one.gone && (one.made || !!one.origins?.length) && <p className="text-xs text-muted mt-1">{tr`Para mudar o trecho, arraste as alças na página.`}</p>}
          <div className="flex flex-wrap gap-2 mt-2 [&_.btn]:!py-2 [&_.btn]:!text-sm">
            {passage && !from?.guessed && <button className="btn" onClick={() => onGo(...passage[0])}>{tr`Ver o trecho`}</button>}
            {one.resized && <button className="btn" onClick={() => onResize(one, null)}>{tr`Voltar ao trecho de antes`}</button>}
            {!marked && figure && <button className="btn inline-flex items-center gap-1.5" aria-pressed={figure.on} onClick={figure.onClick}><Picture name="figure" />{figure.name}</button>}
          </div>
        </section>
      )}
      {one && !one.gone && citationName(one) && ( // only two, which would be far apart in a line of `Act`: they are as the buttons over them
        <div className="flex flex-wrap gap-2 -mt-2 [&_.btn]:!py-2 [&_.btn]:!text-sm [&_.btn]:inline-flex [&_.btn]:items-center [&_.btn]:gap-1.5">
          {onCite.board && (onCite.onIt!(one) ? <button className="btn !text-accent" aria-label={tr`Ver no quadro`} onClick={() => onCite.board!(one)}><Picture name="board" />{tr`No quadro`}</button>
            : <button className="btn" aria-label={tr`Pôr no quadro`} onClick={() => onCite.board!(one)}><Picture name="board" />{tr`Quadro`}</button>)}
          <button className="btn" aria-label={tr`Copiar como cartão`} onClick={() => onCite.card(one)}><Picture name="card" />{tr`Cartão`}</button>
        </div>
      )}
      {same.length > 0 && (
        <section>
          <p className="text-xs text-muted mb-1">{same.length === 1 ? tr`A mesma obra, mais uma vez` : tr`A mesma obra, mais ${same.length} vezes`}</p>
          <div className="flex flex-wrap gap-2">
            {same.slice(0, 40).map((c) => <button key={c.id} className="btn !py-2 !text-sm" onClick={() => { onChoose(c, false); onGo(...placeOf(c)); }}>{pageLabel(c)}</button>)}
          </div>
        </section>
      )}
      </div>
    </div>
  );
}

/** What the test is for: whether the tablet copes with the book. */
function Measures({ opened, drawn, onClose }: { opened: Opened; drawn: { page: number; ms: number }[]; onClose: () => void }) {
  const [copied, setCopied] = useState('');
  const times = drawn.map((d) => d.ms).sort((a, b) => a - b);
  const slowest = drawn.reduce((a, b) => (b.ms > a.ms ? b : a), { page: 0, ms: 0 });
  const text = [
    tr`Arquivo: ${[mb(opened.shelved.pdfSize), opened.doc ? tr`${opened.count} páginas` : tr`${opened.count} partes`, opened.book ? tr`${opened.book.citations.length} citações` : tr`sem pacote`].join(', ')}`,
    opened.book?.made ? tr`Pacote feito em ${new Date(opened.book.made).toLocaleString(LOCALE)}, leitura ${opened.book.reading! + 1} do Cotejo` : '',
    tr`Abrir: ${(opened.ms / 1000).toFixed(1)} s`,
    opened.doc ? tr`Lido do arquivo até agora: ${mb(opened.bytesRead())}` : '',
    times.length ? (opened.doc ? tr`Desenhar uma página: ${Math.round(times[times.length >> 1])} ms no meio, ${Math.round(slowest.ms)} ms na mais lenta (${slowest.page}); ${times.length} desenhadas` : tr`Medir um trecho do texto: ${Math.round(times[times.length >> 1])} ms no meio, ${Math.round(slowest.ms)} ms no mais lento (${slowest.page}); ${times.length} medidos`) : '',
    measured.ms ? tr`Quadro: ${(measured.ms / 1000).toFixed(1)} s para abrir, ${measured.elements} elementos` : '',
    measured.paces.length ? tr`Pinça no quadro: ${Math.round(measured.paces.toSorted((a, b) => a - b)[measured.paces.length >> 1])} ms por imagem no meio, ${Math.round(Math.max(...measured.paces))} ms na mais lenta` : '',
    tr`Tela: ${innerWidth} × ${innerHeight}, densidade ${devicePixelRatio}`,
    navigator.userAgent,
  ].filter(Boolean).join('\n');
  return (
    <>
      <div className="flex items-center mb-2"><h2 className="title flex-1">{tr`Medidas`}</h2><IconButton picture="close" name={tr`Fechar as medidas`} onClick={onClose} /></div>
      <p className="text-sm whitespace-pre-line break-words select-text">{text}</p>
      <button className="btn !py-2 !text-sm mt-3" onClick={() => copy(text).then((done) => setCopied(done ? tr`Copiado` : tr`Selecione o texto e copie`))}>{copied || tr`Copiar`}</button>
    </>
  );
}

document.documentElement.lang = LANG === 'pt' ? 'pt-BR' : 'en';
document.title = tr`Leitor do Cotejo`;
// What Android calls it when it is installed.
if (LANG === 'en') document.querySelector<HTMLLinkElement>('link[rel=manifest]')!.href = './manifest.en.webmanifest';
tellAndroid();
// The letters are in the page, but the browser reads them only when asked. The text of an EPUB is measured once (paper.ts): with the letters coming after that, every place in it would be wrong.
Promise.allSettled([...document.fonts].map((f) => f.load())).then(() => createRoot(document.getElementById('root')!).render(<App />));
