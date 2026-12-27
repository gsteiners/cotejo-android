import { MouseEvent, ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { lift, toggleMark, wrapIn } from 'prosemirror-commands';
import { closeHistory, undo, undoDepth } from 'prosemirror-history';
import type { Node as Doc } from 'prosemirror-model';
import { liftListItem, wrapInList } from 'prosemirror-schema-list';
import { Command, EditorState, Transaction } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { useConfirm } from './Confirm';
import { when, tr, trn } from './lang';
import { said } from './Library';
import { clean, same, titleOf } from './noteHtml';
import { LONGEST, Written, isClash, isNoteStuck, readingNote, readingNotes } from './notes';
import { Brought, begin, blank, blockAt, bring, hasMark, isInside, linkAt, pasted, read, schema, setBlock, setLink, write } from './noteSchema';
import { Account, KeptNotes, decideNote, notesOf, writeNote } from './store';
import { noteSoon, sync, tell, useSync, watch } from './sync';

/**
 * The notes of a work in Zotero, and the reading note, the only one that is written here: its rules are in `notes.ts`.
 *
 * The Reader keeps what is being written (`ReadingNote`), as the panel shows other things meanwhile and the note must be found as it was, with its
 * cursor. It is kept in the device a moment after each change, over the text that was read. If that is not what is there any more, because of another
 * window or of Zotero, both texts are shown and the user chooses. Writing in it renders nothing of the pages.
 */

const WAIT = 500;
const NOTHING = { key: '', html: '' };

export class ReadingNote {
  kept: KeptNotes | null = null;
  /** The text in the editor; null while there is no note, or it cannot be changed here. `doc` counts the times it was changed from outside the editor. */
  state: EditorState | null = null;
  doc = 0;
  saved: 'yes' | 'no' | 'failed' = 'yes';
  error = '';
  /** The note has something the editor here does not know, and is only to be seen. */
  locked: string | null = null;
  /** The cursor goes to the note when it is shown: it was asked for, or was in it before. */
  focus = false;
  /** Somebody is writing in it now. */
  focused = false;
  /** The note as it was when what is in the editor began to be written. */
  private over = NOTHING;
  private dirty = false;
  private timer = 0;
  private last: Promise<unknown> = Promise.resolve();
  private turn = 0;
  private watching = new Set<() => void>();

  constructor(private readonly book: { id: string; attachment?: string }, private readonly title: string) {}

  watch = (f: () => void) => { this.watching.add(f); return () => { this.watching.delete(f); }; };
  version = () => this.turn;
  /** Which note this is; empty while there is none in Zotero nor kept here. */
  get key() { return this.over.key; }
  /** Of what the user is told in the bar: whether the note waits to be sent, or for them. */
  standing = (): 'waiting' | 'stuck' | '' => { const w = this.kept?.written; return !w ? '' : isNoteStuck(w) ? 'stuck' : 'waiting'; };
  private changed() { this.turn++; this.watching.forEach((f) => f()); }
  private put(state: EditorState | null) { this.state = state; this.doc++; }
  /** One thing at a time: an answer never finds that another one has already changed what it is about. */
  private queue<T>(work: () => Promise<T>): Promise<T> {
    const mine = this.last.then(work);
    this.last = mine.catch(() => {});
    return mine;
  }

  /** Begins to follow what is kept of the book. Gives what ends it. */
  open() {
    const leave = () => { if (document.hidden) this.save(); };
    const stop = watch((id) => { if (id === this.book.id) this.load(); });
    document.addEventListener('visibilitychange', leave);
    addEventListener('pagehide', leave);
    this.load();
    return () => {
      stop();
      document.removeEventListener('visibilitychange', leave);
      removeEventListener('pagehide', leave);
      this.save();
    };
  }
  load = () => this.queue(async () => {
    await this.keep();
    try { this.take(await notesOf(this.book.id)); } catch (e) { this.error = said(e); }
    this.changed();
  });
  save = () => this.queue(() => this.keep());

  private take(kept: KeptNotes) {
    this.kept = kept;
    if (this.dirty) return; // it could not be kept, and stays in the editor
    const { there, written } = kept;
    this.locked = null;
    if (written && isClash(written)) {
      this.over = NOTHING;
      if (this.state) this.put(null);
      return;
    }
    const now = readingNote(there, written, this.focused ? this.over.key : '');
    if (!now && this.state && !this.over.key) return; // it has just begun, with nothing written yet
    if (now && this.state && now.key === this.over.key && same(now.html, this.over.html)) { this.over = now; return; }
    this.over = now ?? NOTHING;
    const { html, whole } = clean(now?.html ?? '');
    if (now && !whole) this.locked = now.html;
    if (this.state || (now && whole)) this.put(now && whole ? begin(read(html)) : null);
  }

  private async keep(): Promise<void> {
    clearTimeout(this.timer);
    if (!this.dirty || !this.state) return;
    const { html } = clean(write(this.state.doc));
    if (!html && !this.over.key) return;
    this.dirty = false;
    const was = this.standing();
    try {
      const kept = await writeNote(this.book.id, this.over, html, html.length > LONGEST ? tr`A nota passou do tamanho que o Zotero sincroniza, de uns 240 mil caracteres. Divida-a em duas, no Zotero.` : '');
      this.error = '';
      this.over = { key: readingNote(kept.there, kept.written, this.over.key)?.key ?? '', html };
      if (kept.written && isClash(kept.written)) {
        if (this.dirty) return await this.keep(); // letters written at this very moment
        this.take(kept);
      }
      this.kept = kept;
      this.saved = this.dirty ? 'no' : 'yes';
      if (document.hidden) sync().catch(() => {}); else if (kept.written) noteSoon();
      if (this.standing() !== was) tell(''); // whoever counts what waits
    } catch (e) {
      this.dirty = true;
      this.saved = 'failed';
      this.error = tr`Não consegui guardar a nota: ${said(e)}. Tento de novo sozinho.`;
      this.timer = window.setTimeout(this.save, 5000);
    }
    this.changed();
  }
  apply(t: Transaction) {
    if (!this.state) return;
    this.state = this.state.apply(t);
    if (!t.docChanged) return;
    this.dirty = true;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(this.save, WAIT);
    if (this.saved === 'yes') { this.saved = 'no'; this.changed(); }
  }

  /** The note to write on, made if there is none. What stops it is thrown, for the user; false is that they gave up. `confirm` asks when there may be one in Zotero that is not known of. */
  async ready({ account, hidden, confirm }: { account: Account | undefined; hidden: boolean; confirm: () => Promise<boolean> }): Promise<boolean> {
    if (this.book.attachment === undefined) throw new Error(tr`O pacote é antigo e não diz onde o livro está no Zotero. Gere-o de novo no computador.`);
    if (!this.book.attachment) throw new Error(tr`As notas ficam no Zotero, e este livro não veio de lá.`);
    await this.load();
    // Before making one, Zotero is asked whether there is one already.
    if (!this.state && this.can() && account && navigator.onLine) { await sync().catch(() => {}); await this.load(); }
    if (!this.can()) throw new Error(this.locked !== null ? tr`A nota de leitura tem partes feitas no Zotero que o editor daqui não conhece. Leve o trecho por lá.` : tr`Escolha antes com qual das duas versões da nota ficar.`);
    if (this.state) return true;
    if (hidden) throw new Error(tr`Para escrever a nota, a sua chave precisa ler notas. Veja como resolver no painel Zotero.`);
    const { there } = this.kept!;
    if (there && !there.item) throw new Error(tr`O PDF deste livro não está dentro de uma obra no Zotero, e não há onde guardar a nota.`);
    if (!there && !(await confirm())) return false;
    if (!this.state) this.put(begin(blank(this.title)));
    this.changed();
    return true;
  }
  /** To write in it now. */
  goOn() { this.focus = true; if (this.state) this.doc++; this.changed(); }
  private can = () => this.locked === null && !(this.kept?.written && isClash(this.kept.written));

  /** Brings a passage to where the cursor is. Gives the text as it was left, by which it is known whether it can be taken back. */
  bring(brought: Brought): Doc {
    this.apply(closeHistory(bring(this.state!, brought)));
    this.doc++;
    this.changed();
    return this.state!.doc;
  }
  /** Takes back what was brought, unless something was written since. */
  takeBack(after: Doc): boolean {
    if (!this.state?.doc.eq(after) || !undo(this.state, (t) => this.apply(t))) return false;
    this.doc++;
    this.changed();
    return true;
  }
  decide = (side: 'mine' | 'theirs') => this.queue(async () => {
    this.over = NOTHING;
    this.dirty = false;
    if (this.state) this.put(null);
    this.take(await decideNote(this.book.id, side));
    this.saved = 'yes';
    this.changed();
    tell('');
    noteSoon(0);
  });
}

// --------------------------------------------------------------------------- the screen

const NOTE_AREA = 'nota-de-leitura';

/** The tab of the notes. `onStart` makes the reading note; `onFollow` opens an address of a note: one of a highlight, or any other. */
export function NotesPanel({ note, attachment, account, hidden, onStart, onFollow }: { note: ReadingNote; attachment: string | undefined; account: Account | undefined; /** The key does not read notes. */ hidden: boolean; onStart: () => void; onFollow: (address: string) => void }) {
  useSyncExternalStore(note.watch, note.version);
  const { busy } = useSync();
  const [problem, setProblem] = useState('');
  const [box, confirm] = useConfirm();
  if (attachment === undefined) return <p className="text-sm text-muted">{tr`O pacote é antigo e não diz onde o livro está no Zotero. Gere-o de novo no computador.`}</p>;
  if (!attachment) return <p className="text-sm text-muted">{tr`As notas ficam no Zotero, e este livro não veio de lá.`}</p>;
  if (!note.kept) return <p className="text-sm text-muted">{note.error || tr`Abrindo…`}</p>;
  const { there, written } = note.kept;
  const clash = written && isClash(written) ? written : null;
  const mine = written?.key ?? note.key;
  const others = (there?.all ?? []).filter((n) => n.key !== mine);
  const twice = readingNotes(there).filter((n) => n.key !== written?.key).length + (written ? 1 : 0) > 1;
  const decide = (side: 'mine' | 'theirs') => { setProblem(''); note.decide(side).catch((e) => setProblem(said(e))); };
  const drop = async (w: Written) => {
    if (await confirm(w.base !== null ? { title: tr`Voltar ao que está no Zotero?`, said: [tr`O que você escreveu aqui, e ele não recebeu, se perde.`], yes: tr`Voltar`, danger: true }
      : { title: tr`Excluir esta nota?`, said: [tr`Ela só existe neste aparelho.`], yes: tr`Excluir`, danger: true })) decide('theirs');
  };
  const status = note.saved === 'failed' ? '' : note.saved === 'no' ? tr`Guardando…` : !written ? (mine ? tr`Guardada no Zotero.` : '') : written.problem ? ''
    : !account ? tr`Guardada neste aparelho. Vai ao Zotero quando você conectar a sua conta.` : !account.writes ? tr`Guardada neste aparelho. A sua chave só lê, e a nota não vai ao Zotero.`
      : !account.sending ? tr`Guardada neste aparelho. Vai ao Zotero quando você ligar o envio, no painel Zotero.` : tr`Guardada neste aparelho. Vai ao Zotero quando você parar de escrever.`;
  return (
    <div className="space-y-4 text-sm [&>section:first-child>[role=toolbar]]:-mt-4" data-notes>
      {(note.error || problem) && <p className="error !my-0" role="alert">{note.error || problem}</p>}
      {hidden && <p>{trn`As notas não vieram: esta chave não lê notas. Em ${<b className="select-text">zotero.org/settings/keys</b>}, edite a chave, marque “Allow notes access” e sincronize de novo aqui.`}</p>}
      {!there && !hidden && <p className="text-muted">{account ? (busy ? tr`Buscando as notas no Zotero…` : tr`As notas desta obra ainda não vieram do Zotero. Elas vêm quando houver internet.`) : tr`Para ver as notas desta obra, conecte a sua conta no painel Zotero.`}</p>}
      {there && !there.item && <p>{tr`O PDF deste livro não está dentro de uma obra no Zotero, e não há onde guardar notas.`}</p>}
      {twice && <p className="border border-line rounded px-3 py-2">{tr`Esta obra tem mais de uma nota de leitura. Vale a primeira que foi criada, e as outras ficam só para ler. Junte-as no Zotero, se quiser.`}</p>}
      {clash?.other !== undefined ? (
        <Versions says={tr`A nota mudou em outra janela enquanto você escrevia aqui.`} mine={clash.other} mineName={tr`O que você escreveu aqui`} theirs={clash.mine} theirsName={tr`A outra versão`} onChoose={decide} onFollow={onFollow} />
      ) : clash ? (
        <Versions says={clash.theirs === null ? tr`Esta nota foi excluída no Zotero, e você a mudou aqui.` : tr`Esta nota mudou aqui e no Zotero.`} mine={clash.mine} mineName={tr`Aqui`} theirs={clash.theirs ?? null} theirsName={tr`No Zotero`} onChoose={decide} onFollow={onFollow} />
      ) : note.locked !== null ? (
        <section className="space-y-3">
          <p className="text-muted">{tr`Esta nota ganhou no Zotero algo que o editor daqui não conhece, como uma tabela ou uma imagem. Para não perder nada, ela continua a ser escrita lá.`}</p>
          <Shown html={note.locked} onFollow={onFollow} />
        </section>
      ) : note.state ? (
        <section>
          <Editor key={note.doc} note={note} onFollow={onFollow} />
          {written?.problem && (
            <div className="space-y-2 mt-2">
              <p className="error !my-0">{tr`A nota não foi ao Zotero: ${written.problem}`}</p>
              <div className="flex flex-wrap gap-2 [&_.btn]:min-h-10 [&_.btn]:!text-sm [&_.btn]:!px-3">
                <button className="btn" onClick={() => decide('mine')}>{tr`Tentar de novo`}</button>
                <button className="btn btn-danger" onClick={() => drop(written)}>{written.base !== null ? tr`Voltar ao que está no Zotero` : tr`Excluir a nota`}</button>
              </div>
            </div>
          )}
          <p className="text-xs text-muted pt-2" data-note-status>{status}</p>
        </section>
      ) : (!there || there.item) && !hidden && (
        <section>
          <button className="btn btn-primary min-h-11 !text-sm !px-4" onClick={onStart}>{tr`Escrever a nota de leitura`}</button>
          <p className="text-xs text-muted mt-2">{tr`Ela fica no Zotero, junto da obra, e continua lá, no Cotejo e nos seus outros aparelhos. Os trechos destacados vêm para ela com a referência e um link.`}</p>
        </section>
      )}
      {others.length > 0 && (
        <section>
          <h3 className="font-semibold">{tr`Notas feitas no Zotero`}</h3>
          <p className="text-xs text-muted mb-2">{tr`Só para ler. Para mudá-las, abra-as no Zotero.`}</p>
          {others.map((n) => (
            <details key={n.key} open={others.length === 1 && !mine && !note.state} className="border-t border-line">
              <summary className="py-2.5 break-words">{titleOf(n.html) || tr`Nota sem título`} {n.modified && <span className="text-xs text-muted">{when(n.modified)}</span>}</summary>
              <div className="pb-3"><Shown html={n.html} onFollow={onFollow} /></div>
            </details>
          ))}
        </section>
      )}
      {there?.item && !there.all.length && !note.state && !written && <p className="text-xs text-muted">{tr`Esta obra não tem notas no Zotero.`}</p>}
      {there && <p className="text-xs text-muted">{tr`Notas lidas no Zotero em ${when(there.at)}.`}</p>}
      {box}
    </div>
  );
}

const SEEN = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'ul', 'ol', 'li', 'hr', 'br', 'a', 'strong', 'em', 'u', 's', 'sub', 'sup', 'code', 'span', 'pre', 'table', 'tbody', 'tr', 'td', 'th']);
/** Makes again, one by one, what is known of a note. Nothing that came from Zotero is given to the browser as it came. */
function made(node: Node, n: number): ReactNode {
  if (node.nodeType === Node.TEXT_NODE) return node.nodeValue;
  const e = node as HTMLElement;
  const Tag = e.localName as 'span';
  if (node.nodeType !== Node.ELEMENT_NODE || !SEEN.has(Tag)) return null;
  if (e.localName === 'hr' || e.localName === 'br') return <Tag key={n} />;
  const about = e.localName === 'a' ? { href: e.getAttribute('href')!, rel: 'noopener noreferrer' }
    : e.localName === 'ol' ? { start: Number(e.getAttribute('start') ?? 1) }
      : e.localName === 'span' ? { style: { color: e.style.color || undefined, backgroundColor: e.style.backgroundColor || undefined } } : {};
  return <Tag key={n} {...about}>{[...e.childNodes].map(made)}</Tag>;
}

/** A note as it is, with nothing to change. */
function Shown({ html, onFollow }: { html: string; onFollow: (address: string) => void }) {
  const inside = useMemo(() => [...new DOMParser().parseFromString(clean(html, true).html, 'text/html').body.childNodes].map(made), [html]);
  const follow = (e: MouseEvent) => {
    const a = (e.target as HTMLElement).closest('a');
    if (a) { e.preventDefault(); onFollow(a.getAttribute('href')!); }
  };
  return inside.length ? <div className="note" data-note onClick={follow}>{inside}</div> : <p className="text-muted text-xs">{tr`Vazia`}</p>;
}

/** Two texts of the same note, between which only the user can choose. */
function Versions({ says, mine, mineName, theirs, theirsName, onChoose, onFollow }: { says: string; mine: string; mineName: string; /** null, it was deleted there. */ theirs: string | null; theirsName: string; onChoose: (side: 'mine' | 'theirs') => void; onFollow: (address: string) => void }) {
  return (
    <section className="space-y-3" data-versions>
      <p>{says} <span className="text-muted">{tr`Nada foi apagado ainda. Se quiser algo das duas, copie da que não vai ficar antes de escolher.`}</span></p>
      {([['mine', mineName, mine], ['theirs', theirsName, theirs]] as const).map(([side, name, html]) => (
        <article key={side} className="border border-line rounded p-3 select-text">
          <div className="flex items-center gap-2 mb-2">
            <h3 className="font-semibold flex-1">{name}</h3>
            <button className="btn min-h-10 !text-sm !px-3" onClick={() => onChoose(side)}>{html === null ? tr`Deixar excluída` : tr`Ficar com esta`}</button>
          </div>
          {html === null ? <p>{tr`Excluída`}</p> : <Shown html={html} onFollow={onFollow} />}
        </article>
      ))}
    </section>
  );
}

// --------------------------------------------------------------------------- the editor

function Editor({ note, onFollow }: { note: ReadingNote; onFollow: (address: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [, setTurn] = useState(0);
  /** The address being written; null when the field is closed. */
  const [link, setAddress] = useState<string | null>(null);
  const [problem, setProblem] = useState('');
  const field = useRef<HTMLInputElement>(null);
  /** How much of the foot of the screen the keyboard covers. The page does not shrink with it. */
  const [covered, setCovered] = useState(0);
  const follow = useRef(onFollow);
  follow.current = onFollow;

  useEffect(() => {
    const v = new EditorView(box.current!, {
      state: note.state!,
      attributes: { class: 'note', id: NOTE_AREA, role: 'textbox', 'aria-multiline': 'true', 'aria-label': tr`Nota de leitura`, spellcheck: 'true' },
      clipboardParser: pasted,
      // The buttons above it stay in sight.
      scrollThreshold: { top: 64, bottom: 32, left: 0, right: 0 },
      scrollMargin: { top: 72, bottom: 40, left: 0, right: 0 },
      dispatchTransaction(t) {
        note.apply(t);
        v.updateState(note.state!);
        setTurn((n) => n + 1);
      },
      handleDOMEvents: { focus: () => { note.focused = true; }, blur: () => { note.focused = false; } },
      handleClick(_, __, e) {
        const address = (e.target as HTMLElement).closest('a')?.getAttribute('href');
        if (!address || !(e.ctrlKey || e.metaKey || markOf(address))) return false; // any other is opened from the box of the link
        v.dom.blur(); // the keyboard would cover where it goes
        follow.current(address);
        return true;
      },
    });
    view.current = v;
    if (note.focus) {
      v.focus();
      v.dispatch(v.state.tr.scrollIntoView());
    }
    note.focus = false;
    const seen = window.visualViewport;
    const resized = () => {
      const now = Math.max(0, Math.round(innerHeight - seen!.height));
      setCovered(now > 80 ? now : 0);
      if (now > 80 && v.hasFocus()) requestAnimationFrame(() => { if (!v.isDestroyed) v.dispatch(v.state.tr.scrollIntoView()); });
    };
    seen?.addEventListener('resize', resized);
    return () => { seen?.removeEventListener('resize', resized); note.focus ||= v.hasFocus(); note.focused = false; v.destroy(); };
  }, []);

  const state = note.state!;
  const run = (command: Command) => { const v = view.current!; command(v.state, v.dispatch, v); v.focus(); };
  const list = (type: 'bullet_list' | 'ordered_list') => run(isInside(state, type) ? liftListItem(schema.nodes.list_item) : wrapInList(schema.nodes[type]));
  const at = link === null ? null : linkAt(state)?.href;
  const openLink = () => { setProblem(''); setAddress(linkAt(state)?.href ?? ''); setTimeout(() => field.current?.select(), 0); };
  const closeLink = () => { setAddress(null); view.current!.focus(); };
  const keepLink = () => {
    const { change, problem: wrong } = setLink(view.current!.state, link!);
    if (!change) { setProblem(wrong!); return; }
    view.current!.dispatch(change);
    closeLink();
  };
  const button = (name: string, picture: ReactNode, pressed: boolean | undefined, onClick: () => void, disabled = false) => (
    // The editor must not lose what is selected in it, nor the keyboard close.
    <button className="btn grow min-w-9 h-10 !px-1 !text-base flex items-center justify-center aria-pressed:!border-accent aria-pressed:!text-white" aria-label={name} title={name} aria-pressed={pressed} disabled={disabled} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={onClick}>{picture}</button>
  );
  const picture = (d: string) => <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>;
  const block = blockAt(state);
  return (
    <>
      <div className="sticky -top-4 z-10 -mx-4 px-2 py-2 bg-card border-b border-line" role="toolbar" aria-label={tr`Formatação`}>
        <div className="flex items-center gap-1">
          <select className="input h-10 !px-1 !text-sm min-w-0 w-20 grow" aria-label={tr`Tipo de parágrafo`} value={block} onChange={(e) => run(setBlock(Number(e.target.value)))}>
            <option value="0">{tr`Texto`}</option>
            <option value="1">{tr`Título`}</option>
            <option value="2">{tr`Seção`}</option>
            <option value="3">{tr`Subseção`}</option>
            {Number(block) > 3 && <option value={block}>{tr`Título ${block}`}</option>}
          </select>
          {button(tr`Negrito`, <b>{tr`N##negrito`}</b>, hasMark(state, 'strong'), () => run(toggleMark(schema.marks.strong)))}
          {button(tr`Itálico`, <i className="font-serif">I</i>, hasMark(state, 'em'), () => run(toggleMark(schema.marks.em)))}
          {button(tr`Lista`, picture('M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01'), isInside(state, 'bullet_list'), () => list('bullet_list'))}
          {button(tr`Lista numerada`, <span className="text-sm">1.</span>, isInside(state, 'ordered_list'), () => list('ordered_list'))}
          {button(tr`Citação em bloco`, '❝', isInside(state, 'blockquote'), () => run(isInside(state, 'blockquote') ? lift : wrapIn(schema.nodes.blockquote)))}
          {button(tr`Link`, picture('M10 13.5a4 4 0 0 0 5.7 0l3.5-3.5a4 4 0 0 0-5.7-5.7l-1 1M14 10.5a4 4 0 0 0-5.7 0L4.8 14a4 4 0 0 0 5.7 5.7l1-1'), link !== null || hasMark(state, 'link'), () => (link === null ? openLink() : closeLink()))}
          {button(tr`Desfazer na nota`, '↶', undefined, () => run(undo), !undoDepth(state))}
        </div>
        {link !== null && (
          <form className="flex gap-1.5 mt-2 [&_.btn]:min-h-10 [&_.btn]:!text-sm" onSubmit={(e) => { e.preventDefault(); keepLink(); }}>
            <input ref={field} className="field !text-base flex-1 min-w-0" aria-label={tr`Endereço do link`} placeholder="https://" inputMode="url" autoCapitalize="off" value={link} onChange={(e) => setAddress(e.target.value)} />
            {at && at === link && <button type="button" className="btn" onClick={() => { setAddress(null); onFollow(at); }}>{tr`Abrir`}</button>}
            <button className="btn">{link.trim() ? tr`Pôr##link` : tr`Tirar##link`}</button>
          </form>
        )}
        {link !== null && problem && <p className="error" role="alert">{problem}</p>}
      </div>
      <div ref={box} className="flex flex-col min-h-40 pt-3 text-base select-text" style={{ paddingBottom: covered }} />
    </>
  );
}

// --------------------------------------------------------------------------- the addresses in a note

/** The keys of the highlight an address is of, in Zotero or in Cotejo, and its page in the PDF, if it says it. */
export function markOf(address: string): { highlight: string; file: string; page: number } | null {
  const there = /^zotero:\/\/open-pdf\/library\/items\/([A-Z0-9]{8})(?:\?(.*))?$/.exec(address);
  if (there) {
    const asked = new URLSearchParams(there[2]);
    return { highlight: asked.get('annotation') ?? '', file: there[1], page: Number(asked.get('page')) || 0 };
  }
  const here = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/#\/leitor\?(.*)$/.exec(address);
  const asked = here && new URLSearchParams(here[1]);
  return asked?.has('destaque') ? { highlight: asked.get('destaque')!, file: asked.get('arquivo') ?? '', page: Number(asked.get('p')) || 0 } : null;
}
