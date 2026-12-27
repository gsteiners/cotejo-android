import { ReactNode, useEffect, useMemo, useState } from 'react';
import { isEpub, openBook } from './book';
import { movedState, movesOf } from './edits';
import { completed } from './marks';
import { countToReview, reviewOf } from './old';
import { useConfirm } from './Confirm';
import { Connection } from './Connection';
import { Downloads, InKoofr, Wanted, useKoofr } from './Downloads';
import { Asked } from './Correct';
import { Koofr, packageOf, sendSoon, there, watchRequests } from './koofr';
import { many, mb, number, tr, trn, when } from './lang';
import { Field } from './Lists';
import { isNoteStuck } from './notes';
import { MarkLink, holding } from './links';
import { MANY, ORDERS, Order, arrange, progressOf, sizeOf } from './shelf';
import { Settings } from './Settings';
import { useSync } from './sync';
import { Conflicts, Synced } from './Zotero';
import { Shelved, allBooks, allChanges, allFigures, allKept, allRequests, allThere, allWritten, complete, dropFile, fileOf, forgetAnswered, forgetFigures, forgetKept, idOf, isStuck, isToSend, keepFile, kept, local, ours, putBook, removeBook, restore, safetyCopy, setSetting, setting, updateBook } from './store';

export const said = (e: unknown) => (e instanceof DOMException && e.name === 'QuotaExceededError' ? tr`não há espaço no aparelho` : e instanceof Error ? e.message : String(e));

interface Pack { file: File; title: string; authors: string; year: number; pages: number; epub: boolean; pdfSize: number; attachment?: string; made?: string; answered?: string[]; review?: Shelved['review']; adjusted?: Shelved['adjusted'] }

/** Why a package cannot take the place of the one of a book that is here. */
const refused = (old: Shelved | undefined, pack: Pack | null) =>
  !pack || old?.attachment === undefined ? '' : pack.attachment === undefined ? tr`O pacote de “${pack.title}” é mais antigo que o que já está aqui. Gere-o de novo no computador.`
    // Its highlights went to one library, and would seem to be lost in another.
    : old.attachment && old.attachment !== pack.attachment ? tr`“${pack.title}” está ligado a outro ${pack.epub ? 'EPUB' : 'PDF'} do Zotero, talvez de outra biblioteca. Se quiser mesmo trocar, exclua o livro do aparelho antes.` : '';

async function packOf(file: File): Promise<Pack> {
  const book = await openBook(file);
  return { file, title: book.work.title, authors: book.work.authors ?? '', year: book.work.year, pages: book.contents.length, epub: isEpub(book), pdfSize: book.file.size, attachment: book.file.attachment, made: book.made, answered: book.answered, review: reviewOf(book), adjusted: book.adjusted };
}
const aboutPack = (p: Pack) => ({ title: p.title, authors: p.authors, year: p.year, pages: p.pages, epub: p.epub, packSize: p.file.size, attachment: p.attachment, made: p.made, answered: p.answered ?? [], review: p.review, adjusted: p.adjusted });
const fresh = (id: string, title: string, pdfSize: number): Shelved => ({ id, title, authors: '', year: 0, pages: 0, pdfSize, packSize: 0, added: new Date().toISOString(), opened: '', place: null, zoom: 1 });

/** Puts a package in its place, and gives to what was done here before what this one has and the old one did not. */
async function keepPack(id: string, pack: Pack) {
  await keepFile(id, 'stacks', local(pack.file), () => {});
  await forgetAnswered(id, pack.answered);
  if (pack.review) await forgetKept(id, pack.review);
  if (pack.adjusted) await forgetFigures(id, { adjusted: pack.adjusted });
  sendSoon();
  if (pack.attachment !== undefined) await complete(id, completed((await openBook(pack.file)).contents, (await kept(id)).changes));
}

/** Puts files in the library, each package with its PDF: together, or a package alone for a book that is already there. */
async function add(files: File[], say: (text: string) => void): Promise<string[]> {
  const problems: string[] = [];
  const books: { file: File; epub: boolean }[] = [];
  const packs: Pack[] = [];
  let restored = 0;
  for (const file of files) { // by what is in them, as Android may change the names
    say(tr`Lendo “${file.name}”…`);
    try {
      const start = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
      if (start[0] === 0x1f && start[1] === 0x8b) packs.push(await packOf(file));
      else if (new TextDecoder('latin1').decode(start).includes('%PDF-')) books.push({ file, epub: false });
      else if (start[0] === 0x50 && start[1] === 0x4b && (/\.epub$/i.test(file.name) || new TextDecoder('latin1').decode(start).includes('application/epub+zip'))) books.push({ file, epub: true });
      else if (start[0] === 0x7b) {
        restored += await restore(file);
        sendSoon();
        problems.push(restored ? tr`Cópia de segurança: ${many(restored, tr`destaque, código, correção ou nota recuperado`, tr`destaques, códigos, correções e notas recuperados`)}.` : tr`O que há nesta cópia já estava aqui.`);
      } else problems.push(tr`“${file.name}” não é um PDF, um EPUB nem um pacote do Cotejo.`);
    } catch (e) {
      problems.push(tr`Não consegui ler “${file.name}”: ${said(e)}`);
    }
  }
  const take = ({ file, epub }: { file: File; epub: boolean }) => {
    const i = packs.findIndex((p) => p.epub === epub && p.pdfSize === file.size);
    // A single pair goes together even if the PDF is not the one Cotejo read: the reader warns about it.
    return i >= 0 ? packs.splice(i, 1)[0] : books.length === 1 && packs.length === 1 && packs[0].epub === epub ? packs.splice(0, 1)[0] : null;
  };
  for (const { file: pdf, epub } of books) {
    const pack = take({ file: pdf, epub });
    const title = pack?.title ?? pdf.name.replace(/\.(pdf|epub)$/i, '');
    try {
      const id = await idOf(pdf);
      const old = (await allBooks()).find((b) => b.id === id);
      const why = refused(old, pack);
      if (why) { problems.push(why); continue; }
      if (epub && !pack && !old) { problems.push(tr`“${title}” é um EPUB, e só abre com o pacote do Cotejo. Escolha os dois juntos.`); continue; }
      const progress = (part: number) => say(tr`Guardando “${title}”… ${Math.round(part * 100)}%`);
      if (!old) await keepFile(id, epub ? 'epub' : 'pdf', local(pdf), progress);
      if (pack) await keepPack(id, pack);
      await putBook({ ...fresh(id, title, pdf.size), ...old, ...(pack && aboutPack(pack)) });
    } catch (e) {
      problems.push(tr`Não consegui guardar “${title}”: ${said(e)}.`);
    }
  }
  for (const pack of packs) {
    const book = (await allBooks()).find((b) => b.pdfSize === pack.pdfSize);
    if (!book) { problems.push(pack.epub ? tr`Falta o EPUB de “${pack.title}”. Escolha o EPUB e o pacote juntos.` : tr`Falta o PDF de “${pack.title}”. Escolha o PDF e o pacote juntos.`); continue; }
    const why = refused(book, pack);
    if (why) { problems.push(why); continue; }
    try {
      await keepPack(book.id, pack);
      await updateBook(book.id, aboutPack(pack));
      problems.push(tr`Pacote de “${pack.title}” atualizado.`);
    } catch (e) {
      problems.push(tr`Não consegui guardar o pacote de “${pack.title}”: ${said(e)}.`);
    }
  }
  return problems;
}

/** Brings books from Koofr. The package comes first: it is small, and says whether the book may be here. */
async function download(from: Koofr, wanted: Wanted[], say: (text: string) => void): Promise<string[]> {
  const problems: string[] = [];
  const awake = await navigator.wakeLock?.request('screen').catch(() => null); // Android stops what is being downloaded when the screen goes off
  for (const w of wanted) {
    try {
      say(tr`Baixando “${w.title}”…`);
      const pack = await packOf(await packageOf(from, w));
      const old = (await allBooks()).find((b) => b.id === w.id);
      const why = refused(old, pack);
      if (why) { problems.push(why); continue; }
      const kind = pack.epub ? 'epub' : 'pdf';
      if (!old) {
        await keepFile(w.id, kind, there(from, w.pdf), (part) => say(tr`Baixando “${w.title}”… ${Math.round(part * 100)}%`));
        if (await idOf(await fileOf(w.id, kind)) !== w.id) throw new Error(tr`o ${pack.epub ? 'EPUB' : 'PDF'} não chegou como saiu do computador. Tente de novo.`);
      }
      await keepPack(w.id, pack);
      await putBook({ ...fresh(w.id, pack.title, w.pdf.size), ...(await allBooks()).find((b) => b.id === w.id), ...aboutPack(pack) });
    } catch (e) {
      problems.push(tr`Não consegui baixar “${w.title}”: ${said(e)}`);
      if (!(await allBooks()).some((b) => b.id === w.id)) for (const kind of ['pdf', 'epub', 'stacks'] as const) await dropFile(w.id, kind); // nothing is left of half a book
    }
  }
  await awake?.release().catch(() => {});
  return problems;
}

/** What was done in a book and is only here. */
interface Pending {
  /** Highlights made here that Zotero does not have, whether or not they may go there. */
  made: number;
  /** All the changes to highlights and to the reading note that go to Zotero, the next time or when the user lets them; without an account that takes them, none. */
  waiting: number;
  /** Those that did not go, and wait for the user to choose. */
  stuck: number;
  /** Corrections of citations that Cotejo has not answered. */
  asked: number;
  /** The same, made in another device. */
  theirs: number;
  /** Old highlights still to go over. */
  todo: number;
}
const NOTHING: Pending = { made: 0, waiting: 0, stuck: 0, asked: 0, theirs: 0, todo: 0 };
interface Shelf { books: Shelved[]; pending: Map<string, Pending>; /** The corrections of all the books, also of those that left. */ asked: number; order: Order; copied: string; since: number; total: number; used: number; free: number; safe: boolean }

async function look(): Promise<Shelf> {
  const [books, changes, requests, kept, figures, written, account, order, copied, edits = [], { usage = 0, quota = 0 }, safe] = await Promise.all([allBooks(), allChanges(), allRequests(), allKept(), allFigures(), allWritten(), setting('account'), setting('order'), setting('copied'), setting('edits'), navigator.storage.estimate(), navigator.storage.persisted()]);
  const pending = new Map(books.map((b) => [b.id, { ...NOTHING }]));
  const goes = new Set(books.filter((b) => b.attachment && account?.writes).map((b) => b.id));
  for (const c of changes) {
    const of = pending.get(c.book);
    if (!of) continue; // the book left, and what was done in it waits for it
    if (c.now && !c.was) of.made++;
    if (isStuck(c)) of.stuck++;
    else if (isToSend(c) && goes.has(c.book)) of.waiting++;
  }
  for (const w of written) {
    const of = pending.get(w.book);
    if (of && isNoteStuck(w)) of.stuck++; else if (of && goes.has(w.book)) of.waiting++;
  }
  const open = requests.filter((r) => !r.withdrawn);
  for (const r of open) { const of = pending.get(r.book); if (of) of[r.theirs ? 'theirs' : 'asked']++; }
  const reviewed = books.filter((b) => b.review?.old?.length);
  if (reviewed.length) {
    const [there, moves] = [await allThere(), movesOf(edits)];
    for (const b of reviewed) {
      const now = new Map(there.filter((t) => t.book === b.id).map((t) => [t.key, t.trashed ? null : movedState(t.state, moves)]));
      const whole = !!b.zotero?.at && (b.made ?? '') <= b.zotero.at; // what Zotero did not say then is not there any more: as `withZotero`
      for (const c of changes) if (c.book === b.id) now.set(c.key, c.now);
      pending.get(b.id)!.todo = countToReview(b.review!, kept.filter((m) => m.book === b.id), (key) => (whole && !now.has(key) ? null : now.get(key)));
    }
  }
  const done = [...changes, ...ours(requests), ...[...kept, ...figures].filter((m) => !m.theirs), ...[...edits, ...written].map((e) => ({ at: new Date(e.at).toISOString() }))];
  return { books, pending, asked: ours(open).length, order: order ?? 'opened', copied: copied ?? '', since: done.filter((c) => c.at > (copied ?? '')).length, total: done.length, used: usage, free: quota - usage, safe };
}

/** Something of a book that waits. The sign says which way it goes. */
const Badge = ({ name, sign, urgent, children }: { name: string; sign: string; urgent?: boolean; children: ReactNode }) =>
  <span data-badge={name} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 text-xs leading-6 ${urgent ? 'border-[#7f2d2d] bg-[#2a1416] text-[#ffb4b4]' : 'border-line bg-raised'}`}><span aria-hidden className={urgent ? 'font-bold' : 'text-accent'}>{sign}</span>{children}</span>;

function Card({ book: b, pending: { made, waiting, stuck, asked, theirs, todo }, news, busy, onOpen, onRemove }: { book: Shelved; pending: Pending; /** Koofr has a package that is newer than the one here. */ news: boolean; busy: boolean; onOpen: () => void; onRemove: () => void }) {
  const read = progressOf(b);
  const percent = read === null ? null : Math.round(read * 100);
  return (
    <li className="card flex items-center gap-2 pr-2" data-book={b.id}>
      <button className="row flex-1 min-w-0 text-left p-3" disabled={busy} onClick={onOpen}>
        <span className="block font-medium break-words">{b.title}</span>
        {(b.authors || b.year > 0) && <span className="block text-sm text-muted break-words">{[b.authors, b.year > 0 && b.year].filter(Boolean).join(', ')}</span>}
        <span className="block text-sm text-muted mt-1"><span className="tag mr-2">{b.epub ? 'EPUB' : 'PDF'}</span>{[
          !b.place ? tr`Ainda não aberto` : [b.epub ? tr`Parte ${b.place.page + 1}` : tr`Página ${b.place.page + 1}`, b.pages > 0 && tr`de ${b.pages}`].filter(Boolean).join(' '), percent !== null && `${percent}%`, mb(sizeOf(b)), !b.packSize && tr`sem o pacote`,
          // Where they go to Zotero, those that did not go are said below.
          made > 0 && !waiting && !stuck && many(made, tr`destaque feito aqui`, tr`destaques feitos aqui`),
        ].filter(Boolean).join(' · ')}</span>
        {(waiting > 0 || stuck > 0 || asked > 0 || theirs > 0 || todo > 0 || news) && (
          <span className="flex flex-wrap gap-1.5 mt-2">
            {stuck > 0 && <Badge name="stuck" sign="!" urgent>{many(stuck, tr`conflito com o Zotero`, tr`conflitos com o Zotero`)}</Badge>}
            {waiting > 0 && <Badge name="waiting" sign="↑">{many(waiting, tr`mudança a enviar ao Zotero`, tr`mudanças a enviar ao Zotero`)}</Badge>}
            {asked > 0 && <Badge name="asked" sign="↑">{many(asked, tr`correção para o Cotejo`, tr`correções para o Cotejo`)}</Badge>}
            {theirs > 0 && <Badge name="theirs" sign="↓">{many(theirs, tr`correção de outro aparelho`, tr`correções de outro aparelho`)}</Badge>}
            {todo > 0 && <Badge name="todo" sign="○">{tr`${number(todo)} a rever`}</Badge>}
            {news && <Badge name="news" sign="↓">{b.packSize ? tr`Pacote mais novo no Koofr` : tr`Pacote no Koofr`}</Badge>}
          </span>
        )}
        {percent !== null && <span className="block h-1 mt-2.5 rounded-full bg-line overflow-hidden" data-read={percent}><span className="block h-full rounded-full bg-accent/70" style={{ width: `${percent}%` }} /></span>}
      </button>
      <button className="btn btn-danger min-h-11" aria-label={tr`Excluir ${b.title}`} disabled={busy} onClick={onRemove}>{tr`Excluir`}</button>
    </li>
  );
}

const Gear = () => (
  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="3" />
    <path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.8l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.8v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z" />
  </svg>
);

/** Chrome offers to install by an event, which has no type yet. */
type Offer = Event & { prompt: () => Promise<unknown> };

/** The highlight of a link from outside, as that of a card, whose book is not here: which one it is, if Koofr has it, and how to bring it. */
function Sought({ link, koofr: { who, there, found, asking }, busy, onDownload, onSettings, onGiveUp }: { link: MarkLink; koofr: InKoofr; busy: boolean; onDownload: (from: Koofr, wanted: Wanted) => void; onSettings: () => void; onGiveUp: () => void }) {
  const book = found.find((w) => w.attachment === link.file);
  return (
    <section className="card p-3 space-y-3 text-sm" aria-label={tr`O destaque do link`} data-sought={link.file}>
      <p>{book ? (book.whole ? tr`O destaque deste link está em “${book.title}”, que não está neste aparelho.` : tr`O destaque deste link está em “${book.title}”, que aqui está sem o pacote.`)
        : who === null ? tr`O livro deste link não está neste aparelho. Para procurá-lo no Koofr, conecte a sua conta nas configurações.`
        : there ? tr`O livro deste link não está neste aparelho, nem no Koofr. Envie a obra ao tablet pelo Cotejo.`
        : who === undefined || asking ? tr`O livro deste link não está neste aparelho. Procurando no Koofr…`
        : tr`O livro deste link não está neste aparelho, e não consegui procurá-lo no Koofr.`}</p>
      <div className="flex flex-wrap gap-2">
        {book && who && <button className="btn btn-primary" disabled={busy || asking} onClick={() => onDownload(who, book)}>{tr`Baixar e abrir`} · {mb(book.package.size + (book.whole ? book.pdf.size : 0))}</button>}
        {who === null && <button className="btn" onClick={onSettings}>{tr`Abrir as configurações`}</button>}
        <button className="btn" disabled={busy} onClick={onGiveUp}>{tr`Agora não`}</button>
      </div>
    </section>
  );
}

export function Library({ problem, update, wanted, onGiveUp, onOpen }: { problem: string; update: (() => void) | null; /** What a link asks for, in a book that is not here. */ wanted: MarkLink | null; onGiveUp: () => void; onOpen: (book: Shelved, to?: MarkLink) => void }) {
  const [shelf, setShelf] = useState<Shelf | null>(null);
  const [busy, setBusy] = useState('');
  const [said_, setSaid] = useState<string[]>(problem ? [problem] : []);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [settings, setSettings] = useState(false);
  const koofr = useKoofr(shelf?.books);
  /** What is searched. The turn empties the field. */
  const [asked, setAsked] = useState({ said: '', turn: 0 });
  const [box, confirm] = useConfirm();
  const refresh = () => look().then(setShelf, (e) => setSaid([tr`Não consegui abrir a biblioteca: ${said(e)}. Abra o leitor pelo endereço dele, no Chrome.`]));
  const { turn } = useSync();
  useEffect(() => { refresh(); }, [turn]);
  useEffect(() => watchRequests(() => { refresh(); }), []);
  useEffect(() => {
    const offered = (e: Event) => { e.preventDefault(); setOffer(e as Offer); };
    addEventListener('beforeinstallprompt', offered);
    navigator.serviceWorker?.addEventListener('controllerchange', refresh); // from here on it opens without internet
    return () => { removeEventListener('beforeinstallprompt', offered); navigator.serviceWorker?.removeEventListener('controllerchange', refresh); };
  }, []);

  /** One thing at a time, with what it is doing and what went wrong. */
  const run = async (doing: string, what: () => Promise<string[]>) => {
    setBusy(doing);
    setSaid([]);
    try { setSaid(await what()); } catch (e) { setSaid([said(e)]); }
    setBusy('');
    await refresh();
  };
  /** All the books are shown again, or those that come could be hidden by a search. */
  const showAll = () => setAsked(({ turn }) => ({ said: '', turn: turn + 1 }));
  const choose = (files: File[]) => files.length > 0 && run(tr`Lendo…`, async () => {
    showAll();
    await navigator.storage.persist(); // or the browser may throw the books away when the tablet is full
    return add(files, setBusy);
  });
  const remove = async (b: Shelved, { made, waiting, stuck }: Pending) => {
    const unsent = waiting + stuck;
    const kept = unsent ? many(unsent, tr`mudança ainda não foi para o Zotero. Ela continua guardada, mas só vai se você adicionar o livro de novo.`, tr`mudanças ainda não foram para o Zotero. Elas continuam guardadas, mas só vão se você adicionar o livro de novo.`)
      : made ? many(made, tr`destaque feito aqui continua guardado, e volta se você adicionar o livro de novo.`, tr`destaques feitos aqui continuam guardados, e voltam se você adicionar o livro de novo.`) : '';
    if (await confirm({ title: tr`Excluir “${b.title}” do aparelho?`, said: [tr`Isto libera ${mb(sizeOf(b))}. No Zotero e no Cotejo, nada muda.`, ...(kept ? [kept] : [])], yes: tr`Excluir do aparelho`, danger: true })) run(tr`Excluindo…`, async () => { await removeBook(b.id); return []; });
  };
  const copy = () => run(tr`Preparando a cópia…`, async () => {
    const file = await safetyCopy();
    const url = URL.createObjectURL(file);
    Object.assign(document.createElement('a'), { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    await setSetting('copied', new Date().toISOString());
    return [tr`A cópia foi para os downloads do aparelho: ${file.name}`];
  });

  const bring = (from: Koofr, wanted: Wanted[]) => run(tr`Baixando…`, async () => { showAll(); await navigator.storage.persist(); return download(from, wanted, setBusy); });
  // However the book came, it is opened at the highlight.
  useEffect(() => {
    const book = wanted && !busy && shelf && holding(shelf.books, wanted.file);
    if (book) onOpen(book, wanted);
  }, [wanted, busy, shelf]);

  const news = useMemo(() => new Set(koofr.found.filter((w) => !w.whole).map((w) => w.id)), [koofr.found]);
  const crowded = !!shelf && shelf.books.length >= MANY;
  const shown = useMemo(() => (shelf ? arrange(shelf.books, crowded ? asked.said : '', crowded ? shelf.order : 'opened') : []), [shelf, asked.said]);
  const sort = (order: Order) => { setShelf({ ...shelf!, order }); setSetting('order', order).catch(() => {}); };

  return (
    <main className="min-h-dvh p-4 max-w-3xl mx-auto space-y-4 text-base [&_.btn]:!text-sm [&_.btn]:!px-4 [&_.btn]:!py-2.5">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="title !text-xl">{tr`Biblioteca`}</h1>
        <span className="flex-1 min-w-32 pl-2"><Connection /></span>
        <div className="flex flex-wrap gap-2">
          {offer && <button className="btn" onClick={() => { offer.prompt(); setOffer(null); }}>{tr`Instalar no aparelho`}</button>}
          <button className="btn" aria-label={tr`Configurações`} title={tr`Configurações`} aria-haspopup="dialog" onClick={() => setSettings(true)}><Gear /></button>
          <label className={`btn btn-primary cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : ''}`}>{tr`Adicionar livros`}
            <input type="file" multiple className="sr-only" disabled={!!busy} onChange={(e) => { choose([...e.target.files!]); e.target.value = ''; }} />
          </label>
        </div>
      </header>
      {update && <p className="card p-3 flex items-center gap-3 text-sm"><span className="flex-1">{tr`Há uma versão nova do leitor. Seus livros e destaques ficam como estão.`}</span><button className="btn" disabled={!!busy} onClick={update}>{tr`Atualizar`}</button></p>}
      {busy && <p className="card p-3 text-sm" role="status" data-working>{busy} {tr`Não feche o leitor.`}</p>}
      {said_.map((s, i) => <p key={i} className="card p-3 text-sm break-words" role="alert">{s}</p>)}
      {wanted && shelf && <Sought link={wanted} koofr={koofr} busy={!!busy} onDownload={(from, book) => bring(from, [book])} onSettings={() => setSettings(true)} onGiveUp={onGiveUp} />}
      {shelf && !shelf.books.length && !busy && (
        <div className="text-muted space-y-3">
          <p>{trn`Escolha o PDF ou EPUB e o pacote ${<b>.stacks</b>} de cada livro; pode ser vários de uma vez. Eles são copiados para o leitor, e não saem do aparelho. Sem o pacote, um PDF abre sem as citações, e não há como destacar.`}</p>
          {koofr.who === null && <p>{tr`Para baixar sem cabo os livros que o computador enviou, conecte o Koofr nas configurações.`} <button className="btn ml-1" onClick={() => setSettings(true)}>{tr`Abrir as configurações`}</button></p>}
        </div>
      )}
      <Conflicts />
      {crowded && (
        <div className="flex flex-wrap gap-2" role="search" data-said={asked.said}>
          <div className="flex-1 min-w-60"><Field key={asked.turn} name={tr`Buscar por título ou autor`} value={asked.said} onSay={(said) => setAsked((a) => ({ ...a, said }))} /></div>
          <select className="field !text-sm !w-auto h-11" aria-label={tr`Ordem dos livros`} value={shelf.order} onChange={(e) => sort(e.target.value as Order)}>{ORDERS.map(([o, name]) => <option key={o} value={o}>{name}</option>)}</select>
        </div>
      )}
      {crowded && !shown.length && <p className="text-muted" aria-live="polite">{tr`Nenhum livro com “${asked.said.trim()}” no título ou no autor.`}</p>}
      <ul className="space-y-2">
        {shown.map((b) => { const pending = shelf!.pending.get(b.id)!; return <Card key={b.id} book={b} pending={pending} news={news.has(b.id)} busy={!!busy} onOpen={() => onOpen(b)} onRemove={() => remove(b, pending)} />; })}
      </ul>
      {shelf && <Downloads koofr={koofr} busy={!!busy} onDownload={bring} />}
      {shelf && <Synced />}
      {shelf && shelf.asked > 0 && <section className="card p-3" aria-label={tr`Correções`}><Asked count={shelf.asked} copy={tr`a cópia de segurança, abaixo,`} /></section>}
      {shelf && shelf.total > 0 && (
        <section className="card p-3 flex flex-wrap items-center gap-3 text-sm">
          <p className="flex-1 min-w-60">
            <b>{tr`Cópia de segurança dos destaques, dos códigos e das correções.`}</b> {tr`O que ainda não foi para o Zotero ou para o Cotejo só existe neste aparelho.`} {shelf.copied ? tr`Última cópia em ${when(shelf.copied)}; ${shelf.since ? many(shelf.since, tr`mudança desde então`, tr`mudanças desde então`) : tr`nada mudou desde então`}.` : tr`Você ainda não fez nenhuma.`}
            <span className="block text-muted">{tr`Para recuperar, adicione o arquivo da cópia como se fosse um livro.`}</span>
          </p>
          <button className="btn" disabled={!!busy} onClick={copy}>{tr`Fazer uma cópia`}</button>
        </section>
      )}
      {shelf && (
        <footer className="text-xs text-muted space-y-1">
          <p>{tr`${mb(shelf.used)} usados; ${mb(shelf.free)} disponíveis para o leitor.`}</p>
          {shelf.books.length > 0 && !shelf.safe && <p>{tr`O Android pode apagar os livros e os destaques se faltar espaço. Instale o leitor no aparelho para que isso não aconteça.`}</p>}
          <p>{navigator.serviceWorker?.controller ? tr`Pronto para abrir sem internet` : tr`Ainda não abre sem internet: espere um pouco, com internet`} · {tr`versão ${document.documentElement.dataset.version}`}</p>
        </footer>
      )}
      {settings && <Settings koofr={koofr} busy={!!busy} onChanged={refresh} onClose={() => setSettings(false)} />}
      {box}
    </main>
  );
}
