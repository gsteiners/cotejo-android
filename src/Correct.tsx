import { FormEvent, useEffect, useMemo, useState } from 'react';
import { Clear } from './icons';
import { useAsking } from './koofr';
import { many, tr } from './lang';
import { Cited, Listed, Option, Renoted, Request, Said, Wish, besideNote, citedOf, isOpen, sameCited, searcher } from './requests';
import { Note, SOURCE_KINDS, noteLabel } from './types';

const SOURCES: Record<Option['source'], string> = { acervo: tr`no acervo`, obra: tr`já citada nesta obra`, zotero: tr`no seu Zotero` };
const REVIEW = { '': '', confirmed: tr`Confirmada no Cotejo.`, corrected: tr`Corrigida no Cotejo.`, created: tr`Criada por você no Cotejo.` };
const DONE = { create: tr`Você criou esta citação`, confirm: tr`Você confirmou esta citação`, reject: tr`Você disse que não é citação`, update: tr`Você corrigiu a obra citada`, resize: tr`Você mudou o trecho`, note: tr`Você corrigiu a nota` };

/** What to do with a citation: it is right, it is of another work, or it is none. `same` is how many others are of the same work, as the program read it. */
export function Correct({ citation: c, same, citations, library, onWish }: { citation: Said; same: number; citations: Said[]; library: Listed[]; onWish: (want: Wish | null, everywhere: boolean) => void }) {
  const [editing, setEditing] = useState(false);
  if (!c.made && !c.origins?.length) return <p className="text-xs text-muted">{tr`Para corrigir citações aqui, gere de novo o pacote deste livro no computador.`}</p>;
  if (editing) return <Form name={tr`Corrigir a obra citada`} first={citedOf(c)} same={same} citations={citations} library={library} onCancel={() => setEditing(false)} onSave={(cited, everywhere) => { setEditing(false); onWish({ what: 'update', cited }, everywhere); }} />;
  const { request } = c;
  const places = request?.of.length ?? 0;
  return (
    <section className="space-y-2" aria-label={tr`Correção`}>
      {request ? <p className="text-sm" role="status">{places > 1 ? tr`${DONE[request.what]}, em ${places} lugares.` : `${DONE[request.what]}.`} <span className="text-muted">{request.theirs ? tr`Foi em outro aparelho.` : tr`O Cotejo ainda vai receber.`}</span></p> : !c.resized && c.review && <p className="text-xs text-muted">{REVIEW[c.review]}</p>}
      <div className="flex flex-wrap gap-2 [&_.btn]:!py-2.5 [&_.btn]:!text-sm">
        {isOpen(c) && <button className="btn btn-primary" onClick={() => onWish({ what: 'confirm' }, false)}>{tr`Confirmar`}</button>}
        {!c.gone && <button className="btn" onClick={() => setEditing(true)}>{tr`Corrigir…`}</button>}
        {!c.gone && <button className="btn btn-danger" onClick={() => onWish({ what: 'reject' }, false)}>{c.made ? tr`Excluir` : tr`Não é citação`}</button>}
        {request && !c.made && <button className="btn" onClick={() => onWish(null, places > 1)}>{places > 1 ? tr`Voltar atrás nas ${places}` : tr`Voltar atrás`}</button>}
      </div>
    </section>
  );
}

/** What can be said of a note in the panel; where it begins and ends is said on the page. */
export type NoteWish = Pick<Renoted, 'join' | 'number'>;
/**
 * A note that the program read wrong: cut in two, with the text of another or with another number. `c` is a citation of it, by which Cotejo finds it,
 * and what is said goes for all those it has. While it is `held`, its ends have handles on the page, and here is what they cannot do. A note that was
 * joined has to be as before to be corrected in another way.
 */
export function CorrectNote({ citation: c, note, notes, held, onHold, onWish }: { citation: Said; /** As it is now. */ note: Note; notes: Note[]; held: boolean; onHold: (on: boolean) => void; /** Null is as it was. */ onWish: (want: NoteWish | null) => void }) {
  const was = note.number === '?' ? '' : note.number;
  const [number, setNumber] = useState(was);
  useEffect(() => setNumber(was), [was, held]);
  const { renoted } = c;
  const joined = !!renoted?.note?.join;
  const changed = !!number.trim() && number.trim() !== was;
  const save = () => { if (changed) onWish({ number: number.trim() }); };
  const joins = ([['before', tr`Juntar com a nota anterior`], ['after', tr`Juntar com a nota seguinte`]] as const).filter(([join]) => !renoted && besideNote(notes, note, join));
  return (
    <div className="space-y-2 mt-2 [&_.btn]:!text-sm [&_.btn]:!py-2.5">
      {renoted && <p className="text-sm" role="status">{tr`Você corrigiu esta nota.`} <span className="text-muted">{renoted.theirs ? tr`Foi em outro aparelho.` : tr`O Cotejo ainda vai receber.`}</span></p>}
      {held && !joined && (
        <div className="space-y-2" role="group" aria-label={tr`Corrigir a nota`} data-working={changed || undefined}>
          <p className="text-xs text-muted">{tr`Para mudar onde a nota começa e acaba, arraste as alças na página. Vale para todas as citações dela.`}</p>
          {joins.length > 0 && <div className="flex flex-wrap gap-2">{joins.map(([join, name]) => <button key={join} className="btn" onClick={() => onWish({ join })}>{name}</button>)}</div>}
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-sm text-muted" htmlFor="numero-nota">{tr`Número`}</label>
            <input id="numero-nota" className="field !w-20 h-11 !text-base" maxLength={20} autoComplete="off" enterKeyHint="done" value={number} onChange={(e) => setNumber(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { save(); e.currentTarget.blur(); } }} />
            {changed && <button className="btn btn-primary" onClick={save}>{tr`Salvar`}</button>}
          </div>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {!joined && <button className="btn" onClick={() => onHold(!held)}>{held ? tr`Pronto` : tr`Corrigir a nota`}</button>}
        {renoted && <button className="btn" onClick={() => onWish(null)}>{tr`Voltar à nota de antes`}</button>}
      </div>
    </div>
  );
}

const NOTHING: Cited = { author: '', title: '', year: 0, kind: 'work', key: '', work: null };
/** Which work a passage cites, for a citation that the program did not find. */
export function Create({ text, note, citations, library, onCancel, onSave }: { /** What the passage says. */ text: string; /** The one called from it, which often says the work. */ note: Note | null; citations: Said[]; library: Listed[]; onCancel: () => void; onSave: (cited: Cited) => void }) {
  return (
    <section className="space-y-3">
      <h2 className="title">{tr`Nova citação`}</h2>
      <div>
        <p className="quote break-words line-clamp-4">{text}</p>
        <p className="text-xs text-muted mt-1">{tr`Para mudar o trecho, arraste as alças na página.`}</p>
      </div>
      {note && <p className="text-sm leading-relaxed whitespace-pre-line break-words"><span className="block text-xs text-muted">{noteLabel(note)}</span>{note.text}</p>}
      <Form name={tr`Obra citada no trecho`} first={NOTHING} same={0} citations={citations} library={library} onCancel={onCancel} onSave={onSave} />
    </section>
  );
}

function Form({ name, first, same, citations, library, onCancel, onSave }: { name: string; /** The work as it is now. */ first: Cited; same: number; citations: Said[]; library: Listed[]; onCancel: () => void; onSave: (cited: Cited, everywhere: boolean) => void }) {
  const [cited, setCited] = useState(first);
  const [everywhere, setEverywhere] = useState(false);
  const [q, setQ] = useState(`${first.author} ${first.title}`.trim());
  const search = useMemo(() => searcher(citations, library), [citations, library]);
  const found = useMemo(() => search(q), [search, q]);
  // Typing over the data of a work means it is not that work any more.
  const type = (change: Partial<Cited>) => setCited({ ...cited, key: '', work: null, ...change });
  const ready = !!cited.author.trim() && !!cited.title.trim() && !(sameCited(cited, first) && cited.key === first.key && cited.work === first.work);
  const save = (e: FormEvent) => { e.preventDefault(); if (ready) onSave({ ...cited, author: cited.author.trim(), title: cited.title.trim() }, everywhere); };
  return (
    <form className="space-y-3 [&_.field]:!text-base [&_.btn]:!text-sm [&_.btn]:!py-2.5" aria-label={name} onSubmit={save}>
      <div>
        <label className="label" htmlFor="procura">{tr`Procurar a obra citada`}</label>
        <div className="relative">
          <input id="procura" className="field !pr-11" value={q} enterKeyHint="search" autoComplete="off" placeholder={tr`Autor, título ou ano`} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />
          {q && <Clear onClick={() => setQ('')} />}
        </div>
        <ul className="mt-1" aria-label={tr`Obras encontradas`}>
          {found.map((o, i) => {
            const chosen = o.cited.title === cited.title && o.cited.key === cited.key && o.cited.work === cited.work;
            return (
              <li key={i}>
                <button type="button" className={`row block w-full min-h-11 text-left px-2 py-1.5 text-sm ${chosen ? 'bg-raised' : ''}`} aria-pressed={chosen} onClick={() => setCited({ ...o.cited, author: o.cited.author.split('; ')[0] })}>
                  <span className="block break-words">{o.cited.author || tr`Sem autor`}</span>
                  <span className="block break-words text-xs text-muted">{o.cited.title} ({o.cited.year || tr`s.d.`}) · {SOURCES[o.source]}</span>
                </button>
              </li>
            );
          })}
          {q.trim() && !found.length && <li className="text-xs text-muted py-1">{tr`Nenhuma parecida. Escreva abaixo os dados da obra.`}</li>}
        </ul>
      </div>
      <div><label className="label" htmlFor="autor">{tr`Autor`}</label><input id="autor" className="field" maxLength={300} autoComplete="off" value={cited.author} onChange={(e) => type({ author: e.target.value })} /></div>
      <div><label className="label" htmlFor="titulo">{tr`Título`}</label><textarea id="titulo" className="field" rows={2} maxLength={600} value={cited.title} onChange={(e) => type({ title: e.target.value.replace(/\n/g, ' ') })} /></div>
      <div className="flex gap-2">
        <div className="w-24 shrink-0"><label className="label" htmlFor="ano">{tr`Ano`}</label><input id="ano" className="field" inputMode="numeric" autoComplete="off" value={cited.year || ''} onChange={(e) => type({ year: Math.min(2100, Number(e.target.value.replace(/\D/g, ''))) })} /></div>
        <label className="flex-1 min-w-0"><span className="label">{tr`O que é citado`}</span>
          <select className="field" value={cited.kind} onChange={(e) => type({ kind: e.target.value })}>{Object.entries(SOURCE_KINDS).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}</select>
        </label>
      </div>
      {same > 0 && (
        <label className="flex items-center gap-3 min-h-10 text-sm"><input type="checkbox" className="w-5 h-5 shrink-0" checked={everywhere} onChange={(e) => setEverywhere(e.target.checked)} />
          <span>{same === 1 ? tr`Trocar também na outra citação desta mesma obra` : tr`Trocar também nas outras ${same} citações desta mesma obra`}</span></label>
      )}
      <div className="flex gap-2">
        <button className="btn btn-primary" disabled={!ready}>{tr`Salvar`}</button>
        <button type="button" className="btn" onClick={onCancel}>{tr`Cancelar`}</button>
      </div>
    </form>
  );
}

/** Where the requests are, in the library or in a book. */
export function Asked({ count, copy }: { count: number; /** What the safety copy is called where this is shown. */ copy: string }) {
  const { state, trouble } = useAsking();
  if (!count) return null;
  return (
    <p className="text-sm" data-asked={state}>
      <b>{many(count, tr`correção feita aqui.`, tr`correções feitas aqui.`)}</b>{' '}
      {state === 'sent' ? tr`O Koofr já tem: no Cotejo, abra “Livros no tablet” para aplicar.` : state === 'waiting' ? `${tr`Esperando para ir ao Koofr.`}${trouble ? ` ${trouble}` : ''}` : tr`Entre no Koofr, nas configurações da biblioteca, para enviar ao Cotejo; ou leve ${copy} ao computador.`}
    </p>
  );
}
